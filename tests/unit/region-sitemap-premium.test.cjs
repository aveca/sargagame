#!/usr/bin/env node
/**
 * Régression : /premium/ doit être annoncée dans les sitemaps des 6 domaines.
 * Constat live 2026-12-24 : /premium/ répond, auto-canonique, sans noindex,
 * mais 0 occurrence dans les 6 sitemaps (vs /offres/ 1/6). Ce verrou appelle
 * le vrai générateur régional (florida EN + tulum ES) : une seule entrée
 * /premium/ racine sur le domaine de la région, et vérifie la ligne MQ/GP
 * dans vite.config.js (buildSitemap).
 * Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { generateRegionSeoPages } = require('../../scripts/lib/region-seo-pages.cjs')

const ROOT = path.resolve(__dirname, '../..')
const NOW = Date.parse('2026-12-14T17:30:00Z')

let failures = 0
function assert(cond, msg) {
  if (cond) console.log('  ok   ' + msg)
  else { failures++; console.error('  FAIL ' + msg) }
}

function loadRegion(id) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
}

function fixture(region) {
  return {
    source: 'erddap-live',
    erddapTimestamp: new Date(NOW).toISOString(),
    updatedAt: new Date(NOW).toISOString(),
    levels: region.beaches.map(beach => ({
      id: beach.id, status: 'clean', score: 80, afai: 0.01, confidence: 90,
    })),
    weekly: {},
  }
}

function render(region) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-premium-sitemap-'))
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(dir, 'index.html'))
  try {
    generateRegionSeoPages(region, dir, { data: fixture(region), now: NOW, trackRecord: null })
    return { dir, xml: fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8') }
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true })
    throw error
  }
}

// Primaire EN (florida) et primaire ES (tulum) : la langue primaire est servie
// à la racine dans les deux cas.
for (const id of ['florida', 'tulum']) {
  const region = loadRegion(id)
  console.log(`\n${id} (${region.domain}, primaire ${region.primaryLang})`)
  const { dir, xml } = render(region)
  try {
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim())
    const premium = locs.filter(u => /\/premium\/$/.test(u))
    assert(locs.some(u => u === `https://${region.domain}/`), 'la home est toujours dans le sitemap')
    assert(premium.length === 1, `/premium/ listée exactement une fois (vu : ${premium.length})`)
    assert(premium[0] === `https://${region.domain}/premium/`, `/premium/ sur le domaine de la région (vu : ${premium[0]})`)
    assert(!locs.some(u => /\/(en|es)\/premium\/$/.test(u)), 'aucune variante localisée /<lang>/premium/ (route inexistante)')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

if (failures) {
  console.error(`\n${failures} assertion(s) en échec`)
  process.exit(1)
}
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
assert((vite.match(/\$\{d\}\/premium\//g) || []).length === 1, 'vite.config.js buildSitemap (MQ/GP) liste /premium/ exactement une fois')
if (failures) { console.error(`\n${failures} assertion(s) en échec`); process.exit(1) }
console.log('\nOK — /premium/ annoncée dans les sitemaps (régional USD + MQ/GP)')
