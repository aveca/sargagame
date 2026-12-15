#!/usr/bin/env node
/**
 * Régression P1 (SARG-PE2027-ACQ-SEO-20261216-01) : les <title> des pages SEO
 * régionales ne dépassent plus la zone d'affichage SERP.
 *
 * Mesuré 2026-12-16 sur le VRAI générateur (5 régions EN/ES, fixture fraîche) :
 * 120 titres > 62 ch, max 70, surtout les pages hôtels (« Sargassum at <hôtel
 * long> Today — Live Beach Status & Forecast »). Google tronque au milieu d'un
 * segment. La borne est scripts/lib/serp-title.cjs (même contrat que les fiches
 * plage MQ/GP, ≤ 62 ch).
 *
 * MUTATION : le module serp-title est remplacé en cache par une version sans
 * borne, le générateur est rechargé, et le test EXIGE des dépassements. Si la
 * mutation ne casse plus rien, ce test ne prouverait plus rien → échec.
 * Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const NOW = Date.parse('2026-12-15T12:00:00Z')
const REGIONS = ['florida', 'puntacana', 'rivieramaya', 'tulum', 'barbados']
const SERP_TITLE_MAX = require(path.join(ROOT, 'scripts/lib/serp-title.cjs')).SERP_TITLE_MAX

const serpPath = require.resolve(path.join(ROOT, 'scripts/lib/serp-title.cjs'))
const genPath = require.resolve(path.join(ROOT, 'scripts/lib/region-seo-pages.cjs'))
const serp = require(serpPath)
const { generateRegionSeoPages } = require(genPath)

let failures = 0
function assert (cond, msg) {
  if (cond) console.log('  ok   ' + msg)
  else { failures++; console.error('  FAIL ' + msg) }
}

function loadRegion (id) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
}
function fixture (region) {
  return {
    source: 'erddap-live',
    erddapTimestamp: new Date(NOW).toISOString(),
    updatedAt: new Date(NOW).toISOString(),
    levels: region.beaches.map(beach => ({ id: beach.id, status: 'clean', score: 80, afai: 0.01, confidence: 90 })),
    weekly: {},
  }
}
function walkHtml (dir) {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...walkHtml(full))
    else if (e.name.endsWith('.html')) out.push(full)
  }
  return out
}
function titles (dir) {
  const out = []
  for (const f of walkHtml(dir)) {
    const h = fs.readFileSync(f, 'utf8')
    const m = h.match(/<title>([\s\S]*?)<\/title>/)
    if (!m) continue
    const t = m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    out.push({ file: path.relative(dir, f).split(path.sep).join('/'), title: t })
  }
  return out
}
function generate (fn, region) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-seo-title-'))
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(dir, 'index.html'))
  try {
    fn(region, dir, { data: fixture(region), now: NOW, trackRecord: null })
    return titles(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

// ── 1. Le générateur réel borne TOUTES les pages des 5 régions ──────────────
let total = 0
for (const id of REGIONS) {
  const region = loadRegion(id)
  const all = generate(generateRegionSeoPages, region)
  const over = all.filter(p => p.title.length > SERP_TITLE_MAX)
  total += all.length
  assert(over.length === 0, `${id} (${region.domain}) : ${all.length} pages, 0 titre > ${SERP_TITLE_MAX} (vu : ${over.length}${over.length ? ' → ' + over.slice(0, 3).map(p => p.title.length + ' ' + p.file).join(', ') : ''})`)
  const dangling = all.filter(p => /[\s—–·,;:&|-]$/.test(p.title))
  assert(dangling.length === 0, `${id} : aucun titre avec ponctuation pendante (vu : ${dangling.length})`)
}

// ── 2. MUTATION : sans la borne, les mêmes pages dépassent ──────────────────
// serp-title est muté en cache (identity), region-seo-pages rechargé : c'est
// exactement l'ancien comportement, sans toucher au fichier source.
const original = { trimAtWord: serp.trimAtWord, firstBounded: serp.firstBounded }
serp.trimAtWord = s => String(s ?? '')
serp.firstBounded = list => (list.filter(Boolean)[0] || '')
delete require.cache[genPath]
let mutantOver = -1
try {
  const mutant = require(genPath)
  const all = generate(mutant.generateRegionSeoPages, loadRegion('florida'))
  mutantOver = all.filter(p => p.title.length > SERP_TITLE_MAX).length
} finally {
  Object.assign(serp, original)
  delete require.cache[genPath]
  require(genPath)
}
assert(mutantOver > 0, `mutation (borne retirée) : le test détecte ${mutantOver} dépassements sur florida`)
assert(total > 200, `couverture : ${total} pages HTML générées analysées sur 5 régions`)

if (failures) {
  console.error(`\n${failures} assertion(s) en échec`)
  process.exit(1)
}
console.log(`\nOK — titres régionaux bornés à ${SERP_TITLE_MAX} ch sur 5 régions (mutation-testé)`)
