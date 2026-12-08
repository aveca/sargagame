'use strict'
// Agent C — MUSE-SARGAGAME-REPRISE-COHERENCE-UX-20261207 (P1 navigation/lisibilité).
// Régressions statiques des correctifs, prouvées par reproduction Playwright locale :
//  (1) pastille « Tape une plage » en haut d'écran (bottom max(env()+N) mal évalué),
//  (2) pied collant « Partager / Fiche complète » masquant le bas des fiches,
//  (3) bouton « Fiche complète » sans garde onFull,
//  (4) « Explorer toutes les plages » fermant la modale sans rien ouvrir.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const read = (p) => fs.readFileSync(path.resolve(__dirname, '../..', p), 'utf8')
const prod = read('src/Sargasses_PROD.jsx')
const css = read('src/app-runtime.css')
const chasse = read('src/ChasseHome.jsx')
const trouve = read('src/TrouvePlage.jsx')

// (1) Pastille « Tape une plage » : position BASSE, jamais en haut.
// Cause prouvée : `max(20px,env(safe-area-inset-bottom,0px)+8px)` — une somme nue
// en argument de max() — est évaluée à 801px par Chromium (pastille en top:0,
// chevauchant recherche + badge de fraîcheur). Seule une somme enveloppée dans
// calc() (ou un calc() simple) est correcte.
const tipIdx = prod.indexOf('_t(lang,"Tape une plage","Tap a beach","Toca una playa")')
assert.ok(tipIdx > 0, 'map tip exists')
const tipBlock = prod.slice(Math.max(0, tipIdx - 1700), tipIdx + 100)
assert.doesNotMatch(tipBlock, /bottom:"max\(20px,env\(safe-area-inset-bottom,0px\)\+8px\)"/,
  'map tip must not use the broken bare-sum max(env()+N) bottom')
assert.match(tipBlock, /bottom:"calc\(172px \+ env\(safe-area-inset-bottom,0px\) \+ var\(--sg-consent-h, 0px\)\)"/,
  'map tip sits above the bottom chrome (search top 159px + 13px), raised while the cookie banner shows')
// Aucune autre somme nue env()+N en argument de max()/min() dans src (même piège).
for (const [name, src] of [['Sargasses_PROD.jsx', prod], ['app-runtime.css', css], ['ChasseHome.jsx', chasse]]) {
  const bad = src.match(/(?:max|min)\([^)]*env\([^)]*\)\s*\+[^)]*\)/g) || []
  const legit = bad.filter((m) => /calc\(/.test(m))
  assert.equal(bad.length, legit.length, `${name}: no bare env()+N sum inside max()/min() (${bad.join(' | ')})`)
}

// (2) Pied collant v2 : le bas de la fiche ne doit plus être masqué.
// La marge négative -52px tirait le contenu suivant sous le pied et annulait la
// réserve basse du corps ; la réserve doit couvrir la hauteur du pied (68px +
// safe-area) + 16px de marge.
const actionsIdx = css.indexOf('.sg-v2-comic-detail .lc-detail-actions{')
assert.ok(actionsIdx > 0, 'v2 sticky actions rule exists')
const actionsBlock = css.slice(actionsIdx, css.indexOf('}', actionsIdx) + 1)
assert.match(actionsBlock, /position:sticky/, 'actions stay sticky (action always reachable)')
assert.doesNotMatch(actionsBlock, /margin:14px -18px -52px/, 'no negative bottom margin on the sticky actions')
assert.match(actionsBlock, /margin:14px -18px 0/, 'sticky actions margin-bottom is 0')
const bodyIdx = css.indexOf('.sg-v2-comic-detail .lc-detail-body{')
assert.ok(bodyIdx > 0, 'v2 detail body rule exists')
const bodyBlock = css.slice(bodyIdx, css.indexOf('}', bodyIdx) + 1)
assert.match(bodyBlock, /padding:14px 18px calc\(84px \+ env\(safe-area-inset-bottom\)\)/,
  'detail body bottom reserve covers the 68px sticky bar + 16px')
assert.doesNotMatch(css, /\.sg-v2-comic-detail \.lc-detail-body\{\s*padding-bottom:60px/,
  'desktop media query must not restore the 60px reserve (bar is 68px tall)')

// (3) « Fiche complète » : rendu uniquement si onFull est fourni.
const goIdx = chasse.indexOf('lc-detail-go')
assert.ok(goIdx > 0, 'lc-detail-go button exists')
const goBlock = chasse.slice(Math.max(0, goIdx - 400), goIdx + 400)
assert.match(goBlock, /\{onFull&&<button type="button" className="lc-detail-full lc-detail-go" onClick=\{onFull\}>/,
  'Fiche complète button is guarded by onFull&& (no silent dead click)')

// (4) « Explorer toutes les plages » ouvre la liste des plages.
assert.match(trouve, /onExplore = null/,
  'TrouvePlage accepts an onExplore prop')
assert.match(trouve, /const explore = \(\) => \{/,
  'TrouvePlage defines explore()')
assert.match(trouve, /onClick=\{explore\}>\{t\.map\}<\/button>/,
  'empty-state Explorer button calls explore()')
assert.match(trouve, /onClick=\{explore\}>\{t\.map\} →<\/button>/,
  'bottom-links Explorer button calls explore()')
assert.doesNotMatch(trouve, /onClick=\{close\}>\{t\.map\}/,
  'no Explorer button still just closes the modal')
assert.match(prod, /onExplore=\{\(\)=>\{setShowRecommend\(false\);setShowCleanList\(true\)\}\}/,
  'host wires Explorer to the in-app clean-beaches list')

console.log('agent-c-ux-reprise: OK (4 correctifs verrouillés)')
