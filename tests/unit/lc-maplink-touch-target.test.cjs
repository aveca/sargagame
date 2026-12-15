#!/usr/bin/env node
'use strict'
// Gardien de cible tactile du lien `.lc-maplink` (La Chasse, ?hero=1).
// Mesure réelle (Playwright Chromium 390x844, build local, payload sargassum.json
// réel re-daté par interception, 2026-12-15) avant correction :
//   bouton « Ouvrir la carte satellite » = 146,6 x 16 px, padding 0, sans fond :
//   hauteur 16 px < 24 px (WCAG 2.5.8 AA) et < 44 px (convention produit).
// Après correction : 44 px de haut, texte à la même position verticale
// (margin-top 2 + 44/2 = 24 = ancien 16 + 16/2).
// Ce fichier verrouille la CAUSE dans la source (le token de hit-area réel est
// mesuré côté navigateur par la sonde du cycle).
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(ROOT, 'src', 'ChasseHome.jsx'), 'utf8')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

const rule = /(?:^|\n)\.lc-maplink\{([^}]*)\}/.exec(src)
check(!!rule, '.lc-maplink rule is locatable')
const css = rule ? rule[1] : ''

const decl = name => {
  const m = new RegExp('(?:^|[;{])\\s*' + name + '\\s*:\\s*([^;}]+)').exec(css)
  return m ? m[1].trim() : null
}

const display = decl('display')
check(display === 'inline-flex' || display === 'flex', `display is flex (${display})`)
check(decl('align-items') === 'center', `align-items centers the text (${decl('align-items')})`)

const minHeight = decl('min-height')
const minHeightPx = minHeight && /^(\d+(?:\.\d+)?)px$/.exec(minHeight)
check(!!minHeightPx && +minHeightPx[1] >= 44, `min-height >= 44px (${minHeight})`)

const padding = decl('padding')
const padX = padding && /^0(?:px)?\s+(\d+(?:\.\d+)?)px/.exec(padding)
check(!!padX && +padX[1] > 0, `horizontal padding widens the target (${padding})`)

// Position visuelle inchangée : centre du texte = margin-top + min-height/2 = 24px
const marginTop = decl('margin-top')
const marginPx = marginTop && /^(\d+(?:\.\d+)?)px$/.exec(marginTop)
if (minHeightPx && marginPx) {
  const center = +marginPx[1] + +minHeightPx[1] / 2
  check(center === 24, `text center stays at the original 24px (${center})`)
} else {
  check(false, 'margin-top and min-height are both in px')
}

// L'override de spécificité ne doit pas annuler l'extension.
const override = /\.lc-root \.lc-maplink\{([^}]*)\}/.exec(src)
check(!!override, '.lc-root .lc-maplink override is locatable')
if (override) {
  const o = override[1]
  check(!/(min-height|display|padding)\s*:/.test(o), 'override does not reset min-height/display/padding')
}

if (failures) {
  console.error(`\n${failures} garde(s) de cible tactile en échec`)
  process.exit(1)
}
console.log('\nlc-maplink touch target OK')
