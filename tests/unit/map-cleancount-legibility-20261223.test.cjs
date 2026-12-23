#!/usr/bin/env node
'use strict'
// Garde lisibilité du compteur carte « propres / à éviter » (WorldMapView).
// Mesure réelle sur le site LIVE MQ le 2026-12-23 (Chromium, 390 px) :
// le libellé « à éviter » était le seul texte visible sous le plancher
// de 12 px de la refonte zéro (11,5 px en font shorthand), alors que le
// chip voisin « plages propres » était déjà à 12 px. Ce test verrouille
// l'alignement des deux chips du compteur et le plancher 12 px.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

console.log('Map cleancount — lisibilité des chips propres/à éviter')

// Bloc du compteur : du conteneur wmShowable au chip « à éviter ».
const end = src.indexOf('_t(lang,"à éviter","to avoid","a evitar")')
const start = src.lastIndexOf('wmShowable && <div', end)
check(start > 0 && end > start, 'cleancount block is locatable')
const block = src.slice(start, end + 60)

// Toutes les tailles explicites du bloc >= 12px (le compteur Anton 22/26px inclus).
const sizes = [...block.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => parseFloat(m[1]))
  .filter((n) => n < 100) // hors paddings/borders > 100px éventuels, on garde la zone texte
const fontSizes = [...block.matchAll(/font:"[^"]*?(\d+(?:\.\d+)?)px/g)].map((m) => parseFloat(m[1]))
check(fontSizes.length >= 2, `chip font shorthands locatable (found ${fontSizes.length})`)
check(fontSizes.every((n) => n >= 12), `no chip label below 12px (found ${fontSizes.join(', ')})`)

// Les deux libellés ont la même taille (12px) : propres et à éviter alignés.
check(fontSizes.length >= 2 && fontSizes[0] === fontSizes[1],
  `propres/à éviter labels aligned at same size (found ${fontSizes.join(', ')})`)
check(!/11\.5px/.test(block), 'no 11.5px left in the cleancount block')

if (failures) { console.error(`${failures} échec(s)`); process.exit(1) }
console.log('map-cleancount-legibility: OK')
