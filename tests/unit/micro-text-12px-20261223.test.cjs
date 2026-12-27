#!/usr/bin/env node
'use strict'
// Garde plancher typographique des micro-textes (2026-12-23).
// Inventaire : 22 occurrences de 11.5px dans 5 composants d'écrans principaux
// (chip, libellé, meta, lien, disclaimer) sous le plancher de lisibilité de
// 12 px. Chaque occurrence a été portée à 12 px ; badges capitales déjà
// protégés par tests/unit/paywall-legibility-tap-targets.test.cjs (plancher
// 11 px en font shorthand) non concernés.
// Ce test échoue sur le code d'origine (preuve négative vérifiée en stashant).
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')

const FILES = [
  'src/WeekHub.jsx',
  'src/ChasseHome.jsx',
  'src/PremiumModalBody.jsx',
  'src/BeachSheet.jsx',
  'src/BriefMatin.jsx',
]

// Hors commentaires : blocs /* … */ (y compris {/* … */} JSX) d'abord, puis
// commentaires de ligne // (sauf après « : » pour ne pas tronquer les URL).
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, '$1'))
    .join('\n')
}

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

console.log('Micro-textes écrans principaux — plancher 12 px')

for (const rel of FILES) {
  const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8')
  const code = stripComments(raw)
  check(raw.length > 1000, `${rel} : fichier lu (non vide)`)
  const hits = []
  code.split('\n').forEach((line, i) => { if (/11\.5px/.test(line)) hits.push(i + 1) })
  check(hits.length === 0, `${rel} : aucun 11.5px hors commentaires${hits.length ? ` (restants lignes ${hits.join(', ')})` : ''}`)
  // Sanity : le fichier contient bien du 12px (le scan porte sur le bon fichier).
  check(code.includes('12px'), `${rel} : contient du 12px après correction`)
}

if (failures) { console.error(`${failures} échec(s)`); process.exit(1) }
console.log('micro-text-12px: OK')
