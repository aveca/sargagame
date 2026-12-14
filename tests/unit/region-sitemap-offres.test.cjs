#!/usr/bin/env node
/**
 * Régression P1 (SARG-USD-OFFRES-SITEMAP-20261214-01) : /offres/ doit être
 * annoncée dans le sitemap régional des 4 domaines USD.
 *
 * Constat live 2026-12-14 (curl) : /offres/ répond 200, auto-canonique et
 * indexable sur sargassummiami.com, sargassumpuntacana.com,
 * sargassumcancun.com et sargazotulum.com, mais AUCUN de ces sitemaps ne la
 * liste (92 / 78 / 96 / 53 URLs). MQ/GP la listent (vite.config.js,
 * buildSitemap) : parité manquante côté USD. Cause : region-seo-pages.cjs
 * écrit le sitemap régional sans l'y pousser et prepare-ftp le copie tel quel.
 *
 * Ce verrou appelle le vrai générateur sur 2 régions (primaire EN et ES) et
 * inspecte le sitemap réellement écrit : une seule entrée /offres/, sur le
 * domaine de la région, à la racine (jamais /<lang>/offres/).
 *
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-offres-sitemap-'))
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
    const offres = locs.filter(u => /\/offres\/$/.test(u))
    assert(locs.some(u => u === `https://${region.domain}/`), 'la home est toujours dans le sitemap')
    assert(offres.length === 1, `/offres/ listée exactement une fois (vu : ${offres.length})`)
    assert(offres[0] === `https://${region.domain}/offres/`, `/offres/ sur le domaine de la région (vu : ${offres[0]})`)
    assert(!locs.some(u => /\/(en|es)\/offres\/$/.test(u)), 'aucune variante localisée /<lang>/offres/ (route inexistante)')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

if (failures) {
  console.error(`\n${failures} assertion(s) en échec`)
  process.exit(1)
}
console.log('\nOK — /offres/ annoncée dans le sitemap régional USD')
