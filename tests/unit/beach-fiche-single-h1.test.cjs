#!/usr/bin/env node
/**
 * Régression P1 (SARG-BEACH-FICHE-SINGLE-H1-20261214-01) : les fiches plage
 * portaient DEUX <h1> (mesuré live 2026-12-14 :
 * https://sargasses-martinique.com/plages/bourg-de-case-pilote/ → 2 h1) :
 *   1. le bandeau verdict du hero noscript (<h1>Nom de la plage</h1>),
 *   2. l'<h1> de l'article (titre SEO aligné sur <title>).
 * Deux <h1> = anti-pattern SEO/a11y déjà tranché par BUG-2026-021 (un seul
 * h1 par page). Le bandeau verdict est une légende visuelle → <p>, l'<h1>
 * sémantique reste celui de l'article.
 *
 * Deux générateurs portent le même bandeau :
 *   - MQ/GP : vite.config.js (boucle des plages, noscript hero) → verrou de
 *     source (le plugin vite n'est pas requis-able hors build) ;
 *   - régions à plages inline : scripts/lib/region-seo-pages.cjs → le VRAI
 *     générateur est appelé sur 2 régions et le HTML écrit est inspecté.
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

function walkHtml(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkHtml(full))
    else if (entry.name.endsWith('.html')) out.push(full)
  }
  return out
}

// ── A. Générateur régional (plages inline) : le HTML réellement écrit ──
for (const id of ['tulum', 'florida']) {
  const region = loadRegion(id)
  console.log(`\n${id} (${region.domain}, ${region.beaches.length} plages)`)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-beach-h1-'))
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(dir, 'index.html'))
  try {
    generateRegionSeoPages(region, dir, { data: fixture(region), now: NOW, trackRecord: null })
    const pages = walkHtml(dir)
    const withVerdict = pages.filter(f => fs.readFileSync(f, 'utf8').includes('class="sg-verdict"'))
    assert(withVerdict.length > 0, `le bandeau verdict est bien généré (${withVerdict.length} fiche(s) hero)`)
    let nonConforming = new Set()
    let h1InVerdict = 0
    for (const f of withVerdict) {
      const html = fs.readFileSync(f, 'utf8')
      const h1 = (html.match(/<h1[\s>]/g) || []).length
      if (h1 !== 1) { nonConforming.add(f); console.error(`       ${path.relative(dir, f)} → ${h1} h1`) }
      if (/<div class="sg-verdict"><h1[\s>]/.test(html)) h1InVerdict++
      if (!/class="sg-verdict-name"/.test(html)) { nonConforming.add(f); console.error(`       ${path.relative(dir, f)} → bandeau verdict absent`) }
    }
    assert(nonConforming.size === 0, `chaque fiche hero a exactement 1 <h1> (vu : ${withVerdict.length - nonConforming.size}/${withVerdict.length} conformes)`)
    assert(h1InVerdict === 0, `aucun <h1> dans le bandeau verdict (vu : ${h1InVerdict})`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// ── B. Générateur MQ/GP (vite.config.js, hors build non requêtable) : verrou de source ──
console.log('\nvite.config.js (fiches MQ/GP)')
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
const verdictMatch = vite.match(/const _verdict = `([^`]*)`/)
assert(!!verdictMatch, 'le bandeau verdict MQ/GP est bien localisé dans vite.config.js')
if (verdictMatch) {
  assert(!/<h1[\s>]/.test(verdictMatch[1]), 'aucun <h1> dans le bandeau verdict MQ/GP')
  assert(/class="sg-verdict-name"/.test(verdictMatch[1]), 'le bandeau verdict MQ/GP garde son nom en <p class="sg-verdict-name">')
}
const css = fs.readFileSync(path.join(ROOT, 'scripts/lib/scene-svg.cjs'), 'utf8')
assert(/\.sg-hero \.sg-verdict \.sg-verdict-name\{/.test(css), 'le CSS cible .sg-verdict-name (le nom reste stylé)')

if (failures) {
  console.error(`\n${failures} assertion(s) en échec`)
  process.exit(1)
}
console.log('\nOK — un seul <h1> par fiche plage (bandeau verdict en <p>)')
