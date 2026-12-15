#!/usr/bin/env node
'use strict'

/**
 * trouveplage-close-touch-target.test.cjs - cibles tactiles des fermetures de
 * l'overlay « Trouve ta plage » (CTA du premier écran).
 *
 * DÉFAUT MESURÉ (Playwright, iPhone 12 390x844, build local, 2026-12-13) :
 *   .sg-tp__close (bouton ×)                -> 42 x 42 px
 *   .sg-tp__brand (lien = revenir à la carte) -> 131.3 x 34 px
 * Sous la convention du dépôt (44 px, cf. tests/unit/home-hero-close-touch-target.test.cjs,
 * tests/unit/story-scenes-close-touch-target.test.cjs), sous Apple HIG 44 pt et
 * sous WCAG 2.5.5 (AAA, 44 px) - seul le plancher AA 2.5.8 (24 px) est tenu.
 *
 * Contrat : les deux fermetures doivent être >= 44 px de haut (et >= 44 de large
 * pour le bouton ×), le bouton × reste circulaire, et le comportement (close au
 * clic, aria-label) est verrouillé.
 *
 * Mutation testée : repasser .sg-tp__close à 42x42 et retirer min-height du
 * .sg-tp__brand -> ce test échoue ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const css = fs.readFileSync(path.join(root, 'src/TrouvePlage.css'), 'utf8')
const jsx = fs.readFileSync(path.join(root, 'src/TrouvePlage.jsx'), 'utf8')

const MIN = 44

/** Corps d'une règle CSS { } à partir du sélecteur exact (première occurrence). */
function ruleBody(src, selector) {
  const i = src.indexOf(selector + '{')
  if (i === -1) return ''
  const j = src.indexOf('}', i)
  return src.slice(i + selector.length + 1, j)
}

const num = (css, prop) => {
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([\\d.]+)px`).exec(css)
  return m ? Number(m[1]) : 0
}

const close = ruleBody(css, '.sg-tp__close')
const brand = ruleBody(css, '.sg-tp__brand')

const cw = num(close, 'width')
const ch = num(close, 'height')
assert.ok(cw >= MIN && ch >= MIN, `.sg-tp__close >= ${MIN}x${MIN} px (déclaré ${cw}x${ch})`)
assert.ok(/border-radius:\s*50%/.test(close), '.sg-tp__close reste circulaire (border-radius 50%)')

const bh = Math.max(num(brand, 'min-height'), num(brand, 'height'))
assert.ok(bh >= MIN, `.sg-tp__brand >= ${MIN} px de haut (déclaré ${bh})`)

// Comportement préservé : les deux fermetures ferment l'overlay et sont nommées.
assert.ok(/<a className="sg-tp__brand" href="\/" onClick=\{e => \{ e\.preventDefault\(\); close\(\) \}\} aria-label=\{t\.close\}/.test(jsx),
  '.sg-tp__brand ferme toujours l\'overlay et garde son aria-label')
assert.ok(/<button className="sg-tp__close" type="button" onClick=\{close\} aria-label=\{t\.close\}/.test(jsx),
  '.sg-tp__close ferme toujours l\'overlay et garde son aria-label')

console.log(`OK - fermetures Trouve ta plage : close ${cw}x${ch}, brand h=${bh} (>= ${MIN})`)
