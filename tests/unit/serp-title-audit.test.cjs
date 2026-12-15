#!/usr/bin/env node
/**
 * Verrou (SARG-PE2027-ACQ-SEO-20261216-01) : l'audit des <title> SERP mesure le
 * HTML réel, décode les entités AVANT de compter, et ignore les pages noindex
 * (pas une surface SERP). Campagne 2026-12-16 : build MQ 93 pages > 65 ch,
 * max 111, avant bornage des générateurs.
 *
 * Mutation : avec une borne plus large, les mêmes pages passent (la détection
 * dépend bien de la borne) ; une page non-noindex ajoutée est vue.
 * Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { auditSerpTitles, titleOf, isNoindex, decodeTitleEntities } = require('../../scripts/lib/serp-title-audit.cjs')

let failures = 0
function assert (cond, msg) {
  if (cond) console.log('  ok   ' + msg)
  else { failures++; console.error('  FAIL ' + msg) }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-serp-audit-'))
function page (rel, title, { robots = null } = {}) {
  const p = path.join(dir, rel)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, `<!doctype html><html><head><title>${title}</title>${robots ? `<meta name="robots" content="${robots}">` : ''}</head><body></body></html>`)
}
const LONG = 'Sargasses Martinique ' + 'x'.repeat(55)
const LONG_AMP = 'Sargasses &amp; plages ' + 'y'.repeat(48)

try {
  page('court/index.html', 'Court')
  page('long/index.html', LONG)
  page('noindex/index.html', LONG, { robots: 'noindex,follow' })
  page('entites/index.html', LONG_AMP)

  // ── 1. Mesure réelle
  const found = auditSerpTitles(dir)
  const files = found.map(f => f.file.replace(/\\/g, '/').replace(dir.replace(/\\/g, '/') + '/', ''))
  assert(found.length === 2, `2 pages indexables au-delà de 65 ch (vu : ${found.length})`)
  assert(files.includes('long/index.html') && files.includes('entites/index.html'),
    `les longues pages indexables sont détectées (${files.join(', ')})`)
  assert(!files.includes('noindex/index.html'), 'une page noindex est exclue (pas une surface SERP)')
  assert(found[0].length >= found[1].length, 'tri du plus long au plus court')
  const ent = found.find(f => f.file.includes('entites'))
  assert(ent && ent.length === 'Sargasses & plages '.length + 48, `entités décodées avant mesure (&amp; = 1 ch, vu ${ent && ent.length})`)

  // ── 2. Mutation : la borne gouverne la détection
  const loose = auditSerpTitles(dir, { max: 200 })
  assert(loose.length === 0, `borne 200 → 0 dépassement (vu : ${loose.length})`)
  const strict = auditSerpTitles(dir, { max: 20 })
  assert(strict.length === 2, `borne 20 → seules les 2 longues pages indexables sont détectées (vu : ${strict.length})`)

  // ── 3. Contrat de lecture
  assert(decodeTitleEntities('a &amp; b &quot;c&quot;') === 'a & b "c"', 'décodage des entités HTML')
  assert(titleOf('<title>  A \n B </title>') === 'A B', 'espaces normalisés dans le titre')
  assert(isNoindex('<meta name="robots" content="NOINDEX, follow">'), 'noindex insensible à la casse')
  assert(!isNoindex('<meta name="robots" content="index,follow">'), 'index n’est pas noindex')
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}

if (failures) {
  console.error(`\n${failures} assertion(s) en échec`)
  process.exit(1)
}
console.log('\nOK — audit des titres SERP fiable, borné et noindex-aware')
