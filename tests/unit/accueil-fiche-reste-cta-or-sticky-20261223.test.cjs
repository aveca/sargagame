#!/usr/bin/env node
'use strict'
/** Restants accueil/fiche 2026-12-23 (après #2122 CTA prix, #2123 socle,
 *  front B bénéfice/rail) — mesures Playwright 390x844 avant correctif :
 *  1. second CTA or concurrent : « Trouve ta plage » (.sg-mapfind) en
 *     dégradé or pleine largeur sous le CTA or du hero ; badge PREMIUM or
 *     dans la fiche à côté du CTA or collant. L'or = CTA premium unique.
 *  2. prévisions masquées : barre collante fiche 230 px (CTA + bénéfice +
 *     prix/jour + preuve sociale + preuve) recouvrant 54 px des barres
 *     « 7 prochains jours » au premier écran mobile.
 *  3. cible tactile 39 px : « Voir la preuve » (minHeight 36).
 *  Prix/checkout/secrets/DNS inchangés ; honnêteté datée 36 h et Veilleur
 *  conservés (garde B). */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..', '..')
const css = fs.readFileSync(path.join(root, 'src/app-runtime.css'), 'utf8')
const map = fs.readFileSync(path.join(root, 'src/WorldMapView.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }

// 1. Un seul CTA or : mapfind dégradé crème, badge PREMIUM neutre
const mapfind = css.slice(css.indexOf('.sg-mapfind.sg-mapfind.sg-mapfind{'))
t(mapfind.startsWith('.sg-mapfind.sg-mapfind.sg-mapfind{background:#fdf6e3'),
  'Trouve ta plage : fond crème secondaire, plus de dégradé or')
t(!/\.sg-mapfind[^{]*\{[^}]*FFC72C/.test(css), 'aucun or dans la règle .sg-mapfind')
t(map.includes('data-testid="cta-trouve-ta-plage"'), 'action Trouve ta plage conservée (dégradée, pas supprimée)')
t(/height:48,boxSizing:"border-box",\s*\n\s*bottom:"calc\(76px/.test(map),
  'Trouve ta plage : cible 48 px (socle)')
t(!prod.includes('background:COMIC.gold,border:`2px solid ${COMIC.ink}`'),
  'badge PREMIUM fiche : plus de fond or concurrent')
t(prod.includes('.bsc-gobtn{') && prod.includes('background:${COMIC.gold}'),
  'CTA collant fiche : or conservé (unique)')

// 2. Sticky compact : bénéfice/preuve en flux avant la barre collante
const iProof = prod.indexOf('sg_beach_proof')
const iSticky = prod.indexOf('CTA collant — décision unique, or. Barre opaque')
const iBenefit = prod.indexOf('Ne découvre plus les algues')
t(iBenefit > -1 && iBenefit < iSticky, 'bénéfice en flux avant le CTA collant')
t(iProof > -1 && iProof < iSticky, 'bouton preuve en flux avant le CTA collant')
const sticky = prod.slice(iSticky, prod.indexOf('function BeachSheet(', iSticky))
t(sticky.includes('bsc-gobtn') && sticky.includes('Pass Saison (210 j)'),
  'barre collante = CTA + ligne prix/jour')
t(!sticky.includes('Ne découvre plus') && !sticky.includes('Voir la preuve') &&
  !sticky.includes('qui suivent leurs plages'),
  'barre collante sans bénéfice/preuve/preuve sociale (hauteur bornée)')

// 3. Cible preuve 39 -> 48 px
t(prod.includes('padding:"12px 16px",minHeight:48'), 'Voir la preuve : minHeight 48')
t(!prod.includes('minHeight:36'), 'plus de minHeight 36 sur la fiche')

t(prod.includes('bsc-fc-gate') && prod.includes('.bsc-sheet .bsc-fc-gate{background:transparent!important'),
  'overlay prévisions verrouillées transparent (pas de rectangle blanc)')

// Conservés : prix au point de décision (#2122), daté honnête
t(prod.includes('Activer mon alerte · dès'), 'CTA fiche prix conservé')
t(prod.includes('verdict daté, pas en direct'), 'honnêteté datée 12-36 h conservée')

console.log(`\n${n}/${n} checks OK`)
