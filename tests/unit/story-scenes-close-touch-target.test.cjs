#!/usr/bin/env node
'use strict'

/**
 * story-scenes-close-touch-target.test.cjs - cible tactile des fermetures des
 * StoryScenes (DiscoveryStory, StationStory, SolutionsStory).
 *
 * DÉFAUT MESURÉ (Playwright, iPhone 12 390x844, build local, 2026-12-13) :
 *   fermeture DiscoveryStory -> 42 x 42 px
 *   fermeture StationStory   -> 42 x 42 px
 *   fermeture SolutionsStory -> 42 x 42 px
 * Sous la convention du dépôt (44 px, cf. tests/unit/home-hero-close-touch-target.test.cjs
 * et tests/unit/pay-error-retry-touch-targets.test.cjs), sous Apple HIG 44 pt et
 * sous WCAG 2.5.5 (AAA, 44 px) - seul le plancher AA 2.5.8 (24 px) est tenu.
 *
 * Contrat : chaque fermeture de StoryScene doit être >= 44 x 44 px, rester
 * circulaire (borderRadius = moitié de la taille), garder son action
 * (onClose / onExit) et son nom accessible (aria-label Fermer/Close/Cerrar).
 *
 * Mutation testée : repasser width:44,height:44 à width:42,height:42 -> ce test
 * échoue ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/StoryScenes.jsx'), 'utf8')

const MIN = 44

// Chaque bouton de fermeture : <button onClick={onClose|onExit} aria-label={...Fermer...} style={{...}}>
const re = /<button onClick=\{(onClose|onExit)\} aria-label=\{[^}]*"Fermer"[^}]*\} style=\{\{([^}]*)\}\}>/g
const closes = []
let m
while ((m = re.exec(src))) {
  const css = m[2]
  const w = /(?:^|,)width:([\d.]+)/.exec(css)
  const h = /(?:^|,)height:([\d.]+)/.exec(css)
  const br = /(?:^|,)borderRadius:([\d.]+)/.exec(css)
  closes.push({
    action: m[1],
    w: w ? Number(w[1]) : 0,
    h: h ? Number(h[1]) : 0,
    r: br ? Number(br[1]) : 0,
  })
}

assert.equal(closes.length, 3, `les 3 fermetures StoryScenes sont scannées (vues=${closes.length})`)

for (const [i, c] of closes.entries()) {
  const name = `fermeture #${i + 1} (${c.action})`
  assert.ok(c.w > 0 && c.h > 0, `${name} : taille explicite déclarée`)
  assert.ok(c.w >= MIN && c.h >= MIN, `${name} : >= ${MIN}x${MIN} px (déclaré ${c.w}x${c.h})`)
  assert.equal(c.r, c.w / 2, `${name} : reste circulaire (borderRadius ${c.r} = ${c.w}/2)`)
}

// Comportement préservé : les deux actions de fermeture existent toujours.
assert.ok(closes.some((c) => c.action === 'onClose'), 'au moins une fermeture appelle onClose')
assert.ok(closes.some((c) => c.action === 'onExit'), 'au moins une fermeture appelle onExit')

console.log(`OK - 3 fermetures StoryScenes >= ${MIN}x${MIN} px (${closes.map((c) => `${c.w}x${c.h}`).join(', ')})`)
