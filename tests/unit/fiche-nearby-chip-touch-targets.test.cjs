#!/usr/bin/env node
'use strict'
// SARG-A11Y-TOUCH-REMAINING-20261213-01
// Verrou de non-régression : les chips du comparateur « à côté » de la fiche plage
// doivent rester des cibles tactiles ≥ 44 px (mesuré 36 px avant ce correctif,
// navigateur 390×844). WCAG 2.5.8 AA n'en exige que 24, 44 est le plancher
// d'ergonomie tactile (AAA) visé par la mission.
// Mutation-testé : repasser min-height à 36px fait échouer ce fichier.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/ChasseHome.jsx'), 'utf8')

function ruleBlock(css, selector) {
  const m = css.match(new RegExp(selector.replace('.', '\\.') + '\\{[^}]*\\}'))
  assert.ok(m, 'règle introuvable : ' + selector)
  return m[0]
}

// 1) La cible tactile des chips est ≥ 44 px.
const chip = ruleBlock(src, '.lc-nr-chip')
const minH = chip.match(/min-height:(\d+(?:\.\d+)?)px/)
assert.ok(minH, 'min-height absent de .lc-nr-chip')
assert.ok(Number(minH[1]) >= 44, `.lc-nr-chip min-height = ${minH[1]}px, attendu ≥ 44px`)

// 2) Aucune régression de mise en page : la rangée wrappe et le chip reste borné.
const chips = ruleBlock(src, '.lc-nr-chips')
assert.match(chips, /flex-wrap:wrap/, '.lc-nr-chips doit continuer à wrapper (pas de débordement horizontal)')
assert.match(chip, /max-width:100%/, '.lc-nr-chip doit rester borné à la largeur du conteneur')
assert.match(chip, /align-items:center/, '.lc-nr-chip doit garder son contenu centré verticalement')

// 3) Aucune suppression de fonctionnalité : les deux rangées (datée + courante)
//    rendent toujours des <button type="button"> avec un aria-label complet.
const chipButtons = src.match(/className=\{"lc-nr-chip s-"\+bv\.st\}[\s\S]*?aria-label=/g) || []
assert.ok(chipButtons.length >= 2, `attendu ≥ 2 chips boutons (datée + courante), trouvé ${chipButtons.length}`)
assert.equal((src.match(/<button type="button" key=\{b\.id\} className=\{"lc-nr-chip s-"\+bv\.st\}/g) || []).length, 2,
  'les deux chips doivent rester des <button type="button"> (clavier + lecteur d’écran)')

// 4) Le style ne doit pas être écrasé ailleurs par une hauteur plus petite.
for (const css of ['src/app-runtime.css', 'src/Themes.css', 'src/sg-a11y-boost.css']) {
  const other = fs.readFileSync(path.join(root, css), 'utf8')
  assert.ok(!/\.lc-nr-chip[^{]*\{[^}]*min-height:\s*(?:[0-3]\d|4[0-3])px/.test(other),
    `.lc-nr-chip ne doit pas être réduit dans ${css}`)
}

console.log('FICHE_NEARBY_CHIP_TOUCH_TARGETS PASS (.lc-nr-chip ≥ 44px, wrap + aria conservés)')
