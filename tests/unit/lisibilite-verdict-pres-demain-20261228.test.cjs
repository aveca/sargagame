#!/usr/bin/env node
'use strict'
// Garde lisibilité verdict / près de moi / demain / offre (2026-12-28).
// Mesuré avant : kicker CleanList #156a96 sur dégradé sombre = 3,21:1,
// .pb-live #1c7fb0 = 4,27:1, .bdist.nodist #B87A00 sur blanc = 3,61:1,
// score PlanBRail #22C55E sur blanc = 2,28:1, kicker PlanBRail #E8522A
// sur clair = 3,70:1, liens BriefMatin #009E8E sur crème = 3,25:1 —
// tous sous AA 4,5:1 pour du texte < 18,66 px gras. Micro-textes de
// texte courant (commune, distance, confiance, météo, date/fraîcheur,
// méta près-de-moi, confiance paiement) à 10–11,5 px relevés à 12 px.
// Badges capitales / dénominateur /100 inchangés (planchers établis).
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}
function lum(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
function ratio(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const DARK = '#07120f' // bas du dégradé #planb (rgba(7,18,15,.92))

console.log('Lisibilité verdict/près/demain/offre — AA + plancher 12 px')
// Sanity : les anciennes couleurs échouent bien (preuve que le test mord).
check(ratio('#156a96', DARK) < 4.5, `sanity ancienne kicker ${ratio('#156a96', DARK).toFixed(2)}:1 < 4,5`)
check(ratio('#22c55e', '#ffffff') < 4.5, `sanity ancien score ${ratio('#22c55e', '#ffffff').toFixed(2)}:1 < 4,5`)
// Nouvelles paires AA.
for (const [fg, bg, label] of [
  ['#8fd8f5', DARK, 'kicker/live sur sombre'],
  ['#8a5a00', '#ffffff', 'distance sans position sur blanc'],
  ['#15803d', '#ffffff', 'score plan B sur blanc'],
  ['#c2410c', '#ffffff', 'kicker plan B sur clair'],
  ['#007a6e', '#fdfcf7', 'liens brief matin sur crème'],
]) check(ratio(fg, bg) >= 4.5, `${label} ${ratio(fg, bg).toFixed(2)}:1 >= 4,5`)

const clean = read('src/CleanList.jsx')
const cond = read('src/Conditions.jsx')
const brief = read('src/BriefMatin.jsx')
const planb = read('src/PlanBRail.jsx')
const pass = read('src/PassOffer.jsx')
const around = read('src/world/AroundMeController.jsx') + read('src/world/AroundMeSortPanel.jsx')

check(clean.includes('color:#8FD8F5') && !clean.includes('.pb-kicker{font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#156a96'),
  'CleanList : kicker claire sur sombre')
for (const [src, name] of [[clean, 'CleanList'], [cond, 'Conditions']]) {
  check(src.includes('.bplace{font-size:12px;') && src.includes('.bdist{font-size:12px;'),
    `${name} : commune + distance 12 px`)
  check(src.includes('.bdist.nodist{color:#8A5A00}') && src.includes('.pb-live{display:inline-flex;align-items:center;gap:5px;color:#8FD8F5'),
    `${name} : nodist + live AA`)
  check(src.includes('.card.more span{font-size:12px;'), `${name} : carte « plus » 12 px`)
}
check(clean.includes('.conf{font-size:12px;'), 'CleanList : confiance datée 12 px')
check(cond.includes('.bweather{font-size:12px;'), 'Conditions : météo 12 px')
check(brief.includes('.bm-rel{font-size:12px;') && brief.includes('font-size:12px;color:#5A5A5A;letter-spacing:.02em'),
  'BriefMatin : date + relation 12 px')
check(brief.includes('.bm-rel a{color:#007A6E;') && brief.includes('#bm-rowPlanb .bm-v em{color:#007A6E}'),
  'BriefMatin : liens AA')
check(planb.includes('color:"#C2410C"') && planb.includes('color:"#15803D",fontSize:13'),
  'PlanBRail : kicker + score AA')
check(planb.includes('b.commune||({mq:"Martinique"') && planb.includes('<div style={{fontSize:12,') && planb.includes('<span style={{fontSize:12,fontWeight:700,'),
  'PlanBRail : commune + distance 12 px')
check(pass.includes('fontSize: 12, fontWeight: 700, color: "rgba(234,247,244,.78)"'),
  'PassOffer : confiance paiement 12 px alpha .78')
check(!/fontSize: 11/.test(around) && around.includes('rgba(255,255,255,.78)'),
  'Près de moi : aucun fontSize 11, méta alpha .78')

if (failures) { console.error(`${failures} échec(s)`); process.exit(1) }
console.log('lisibilite-verdict-pres-demain: OK')
