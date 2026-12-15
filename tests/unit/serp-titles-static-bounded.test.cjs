#!/usr/bin/env node
/**
 * Verrou (SARG-PE2027-ACQ-SEO-20261216-01, cycle 3) : aucun <title> indexable du
 * site statique (public/** + index.html racine) ne dépasse 65 ch.
 *
 * Mesuré 2026-12-16 sur le build MQ : 36 pages statiques > 65 ch, max 111
 * (« Widget sargasses gratuit… · Sargasses Pro »), après bornage des
 * générateurs. Les pages noindex sont exclues (pas une surface SERP).
 *
 * MUTATION : un fichier réel est copié en dossier temporaire avec un titre
 * long injecté ; l'audit DOIT le détecter, sinon ce test ne prouverait rien.
 * Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { auditSerpTitles } = require('../../scripts/lib/serp-title-audit.cjs')

const ROOT = path.resolve(__dirname, '../..')
const MAX = 65

let failures = 0
function assert (cond, msg) {
  if (cond) console.log('  ok   ' + msg)
  else { failures++; console.error('  FAIL ' + msg) }
}

// 1. Le site statique complet (public/ copié tel quel dans dist + shell racine).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-static-titles-'))
try {
  fs.cpSync(path.join(ROOT, 'public'), dir, { recursive: true })
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(dir, 'index.html'))
  const over = auditSerpTitles(dir, { max: MAX })
  assert(over.length === 0, `${MAX} ch : 0 titre statique au-delà (vu : ${over.length}${over.length ? ' → ' + over.slice(0, 3).map(o => o.length + ' ' + path.relative(dir, o.file)).join(', ') : ''})`)

  // 2. Mutation : le même audit sur un fichier réel muté doit détecter.
  const victim = path.join(dir, 'pro', 'widget-sargasses-hotel', 'index.html')
  const html = fs.readFileSync(victim, 'utf8')
  const mutated = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${'Titre volontairement trop long '.repeat(4)}</title>`)
  assert(mutated !== html, 'la mutation change réellement le titre du fichier réel')
  fs.writeFileSync(victim, mutated)
  const after = auditSerpTitles(dir, { max: MAX })
  assert(after.length === 1 && after[0].file === victim, `mutation détectée (vu : ${after.length} dépassement)`)
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}

if (failures) {
  console.error(`\n${failures} assertion(s) en échec`)
  process.exit(1)
}
console.log(`\nOK — tous les titres statiques indexables ≤ ${MAX} ch (mutation-testé)`)
