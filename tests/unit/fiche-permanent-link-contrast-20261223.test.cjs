#!/usr/bin/env node
'use strict'
// Garde AA du lien permanent de la fiche plage (mesure live 2026-12-23) :
// COMIC.blue #009E8E sur le papier #FDF6E3 ne donnait que 3,1:1 a 12,5 px.
// Le lien doit utiliser un teal encre >= 4,5:1 sur le papier.
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

let failures = 0
const check = (ok, label) => {
  if (ok) console.log(`  ok   ${label}`)
  else { failures += 1; console.error(`  FAIL ${label}`) }
}

const line = (src.match(/beach-sheet-permanent-link[^\n]*/) || [''])[0]
check(line.length > 0, 'lien permanent localisable')
check(!/color:COMIC\.blue/.test(line), 'n’utilise plus COMIC.blue (3,1:1 sur papier)')
const color = (line.match(/color:"(#[0-9A-Fa-f]{6})"/) || [])[1]
check(!!color, `couleur explicite (${color})`)
const PAPER = '#FDF6E3'
check(color && ratio(color, PAPER) >= 4.5, `contraste sur papier >= 4,5:1 (${color ? ratio(color, PAPER).toFixed(2) : '?'}:1)`)
// Preuve négative de la mesure : l'ancienne couleur échoue bien.
check(ratio('#009E8E', PAPER) < 4.5, `ancienne couleur measurée sous AA (${ratio('#009E8E', PAPER).toFixed(2)}:1)`)

console.log(failures ? `FICHE PERMALINK : ${failures} ECHEC(S)` : 'FICHE PERMALINK : OK')
process.exit(failures ? 1 : 0)
