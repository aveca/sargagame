#!/usr/bin/env node
'use strict'

/**
 * home-hero-close-touch-target.test.cjs - cible tactile de la fermeture du
 * bandeau hero (premier écran de la home) alignée sur les autres surfaces.
 *
 * DÉFAUT MESURÉ (Playwright, iPhone 12 390x844, build local, 2026-12-11) :
 *   .hh-close (fermer le bandeau hero)      -> bounding box 34 x 34 px
 *   .lc-detail-x (fermer la fiche plage)    -> bounding box 44 x 44 px
 * Même affordance (fermer la surface courante), deux tailles : la plus petite
 * est sur le PREMIER écran. 34 px est sous la convention du dépôt (44 px,
 * cf. tests/unit/pay-error-retry-touch-targets.test.cjs), sous Apple HIG 44 pt
 * et sous WCAG 2.5.5 (AAA, 44 px) - seul le plancher AA 2.5.8 (24 px) est tenu.
 *
 * Contrat : la fermeture du hero doit être >= 44 px ET au moins aussi grande
 * que la fermeture de la fiche (équivalence entre surfaces). Le comportement
 * (onClick de fermeture + aria-label) reste verrouillé au passage.
 *
 * Mutation testée : repasser .hh-close à width:34px;height:34px -> ce test
 * échoue (les deux assertions de taille), restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const hero = fs.readFileSync(path.join(root, 'src/HomeHeroV2.jsx'), 'utf8')
const chasse = fs.readFileSync(path.join(root, 'src/ChasseHome.jsx'), 'utf8')

/** Corps d'une règle CSS { } à partir du sélecteur exact. */
function ruleBody(src, selector) {
  const i = src.indexOf(selector + '{')
  if (i === -1) return ''
  const j = src.indexOf('}', i)
  return src.slice(i + selector.length + 1, j)
}

/** width/height explicites (px) d'un corps de règle - 0 si absents. */
function box(css) {
  const w = /(?:^|;)width:([\d.]+)px/.exec(css)
  const h = /(?:^|;)height:([\d.]+)px/.exec(css)
  return { w: w ? Number(w[1]) : 0, h: h ? Number(h[1]) : 0 }
}

const MIN = 44
const heroClose = box(ruleBody(hero, '.hh-close'))
const ficheClose = box(ruleBody(chasse, '.lc-detail-x'))

assert.ok(heroClose.w > 0 && heroClose.h > 0, '.hh-close déclare une taille explicite')
assert.ok(ficheClose.w > 0 && ficheClose.h > 0, '.lc-detail-x déclare une taille explicite (référence)')

assert.ok(
  heroClose.w >= MIN && heroClose.h >= MIN,
  `.hh-close >= ${MIN}x${MIN} px (mesuré ${heroClose.w}x${heroClose.h})`,
)
assert.ok(
  heroClose.w >= ficheClose.w && heroClose.h >= ficheClose.h,
  `équivalence des fermetures : hero ${heroClose.w}x${heroClose.h} >= fiche ${ficheClose.w}x${ficheClose.h}`,
)

// Comportement préservé : le bouton ferme toujours le bandeau et reste nommé.
const btn = hero.slice(hero.indexOf('<button className="hh-close"'), hero.indexOf('>', hero.indexOf('<button className="hh-close"')) + 1)
assert.ok(btn.includes('onClick={handleDismiss}'), '.hh-close ferme toujours le bandeau (onClick={handleDismiss})')
assert.ok(btn.includes('aria-label={t.close}'), '.hh-close garde son nom accessible (aria-label)')
assert.ok(/\.hh-close:active\{/.test(hero), 'l\'état pressé .hh-close:active est conservé')

console.log(`OK - fermeture hero ${heroClose.w}x${heroClose.h} px (>= ${MIN} et >= fiche ${ficheClose.w}x${ficheClose.h})`)
