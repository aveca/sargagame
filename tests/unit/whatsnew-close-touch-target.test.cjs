#!/usr/bin/env node
'use strict'

/**
 * whatsnew-close-touch-target.test.cjs - cible tactile de la fermeture du
 * journal « Nouveautés » (WhatsNewJournal), overlay du premier écran.
 *
 * DÉFAUT MESURÉ (Playwright, iPhone 12 390x844, build local, 2026-12-13) :
 *   fermeture du journal Nouveautés -> 42 x 42 px
 * Sous la convention du dépôt (44 px, cf. tests/unit/home-hero-close-touch-target.test.cjs
 * et tests/unit/story-scenes-close-touch-target.test.cjs), sous Apple HIG 44 pt
 * et sous WCAG 2.5.5 (AAA, 44 px) - seul le plancher AA 2.5.8 (24 px) est tenu.
 *
 * Contrat : la fermeture doit être >= 44 x 44 px, rester circulaire
 * (borderRadius = moitié de la taille), garder son action (onClose), son nom
 * accessible (aria-label) et la fermeture par swipe (useSwipeClose).
 *
 * Mutation testée : repasser width:44,height:44 à width:42,height:42 -> ce test
 * échoue ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/WhatsNewJournal.jsx'), 'utf8')

const MIN = 44

const i = src.indexOf('<button onClick={onClose} aria-label={_t(lang,"Fermer","Close","Cerrar")}')
assert.ok(i !== -1, 'le bouton de fermeture du journal est présent')
const seg = src.slice(i, src.indexOf('</button>', i))

const w = /(?:^|,)width:([\d.]+)/.exec(seg)
const h = /(?:^|,)height:([\d.]+)/.exec(seg)
const br = /(?:^|,)borderRadius:([\d.]+)/.exec(seg)
const W = w ? Number(w[1]) : 0
const H = h ? Number(h[1]) : 0
const R = br ? Number(br[1]) : 0

assert.ok(W > 0 && H > 0, 'taille explicite déclarée')
assert.ok(W >= MIN && H >= MIN, `fermeture >= ${MIN}x${MIN} px (déclaré ${W}x${H})`)
assert.equal(R, W / 2, `reste circulaire (borderRadius ${R} = ${W}/2)`)

// Comportement préservé : fermeture au clic et au swipe, nom accessible.
assert.ok(seg.includes('onClick={onClose}'), 'ferme toujours au clic (onClick={onClose})')
assert.ok(src.includes('const swipe=useSwipeClose(onClose)'), 'ferme toujours au swipe (useSwipeClose)')

console.log(`OK - fermeture Nouveautés ${W}x${H} px (>= ${MIN}, circulaire)`)
