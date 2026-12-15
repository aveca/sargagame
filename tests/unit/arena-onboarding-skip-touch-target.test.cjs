#!/usr/bin/env node
'use strict'

/**
 * arena-onboarding-skip-touch-target.test.cjs - cible tactile du « Passer › »
 * de l'onboarding arène (ArenaOnboarding, dormant derrière ?onb=1).
 *
 * DÉFAUT MESURÉ (Playwright, iPhone 12 390x844, build local, 2026-12-13) :
 *   .arena-onb .skip -> 68 x 31 px
 * Sous la convention du dépôt (44 px), Apple HIG 44 pt et WCAG 2.5.5 (AAA).
 *
 * Surface DORMANTE (le jeu n'est plus accessible depuis l'UX, cf. commentaire
 * « JEU RETIRÉ DU PRODUIT » dans Sargasses_PROD.jsx) : la correction est faite
 * pour que le code ne reintroduise pas le défaut s'il est réactivé.
 *
 * Mutation testée : retirer min-height/min-width -> ce test échoue ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/ArenaOnboarding.jsx'), 'utf8')

const MIN = 44
const i = src.indexOf('.arena-onb .skip{')
assert.ok(i !== -1, 'règle .arena-onb .skip présente')
const body = src.slice(i + '.arena-onb .skip'.length + 1, src.indexOf('}', i))

const mh = /min-height:\s*(\d+)px/.exec(body)
const mw = /min-width:\s*(\d+)px/.exec(body)
const h = mh ? Number(mh[1]) : 0
const w = mw ? Number(mw[1]) : 0
assert.ok(h >= MIN, `skip >= ${MIN}px de haut (déclaré ${h})`)
assert.ok(w >= MIN, `skip >= ${MIN}px de large (déclaré ${w})`)
assert.ok(/box-sizing:\s*border-box/.test(body), 'box-sizing:border-box (le padding ne rogne pas la cible)')
assert.ok(/padding:6px/.test(body), 'padding visuel conservé (6px)')

// Comportement préservé : le skip termine toujours l'onboarding.
assert.ok(/<button className="skip" onClick=\{skip\}>/.test(src), 'le skip appelle toujours skip')

console.log(`OK - skip arène ${w}x${h} (>= ${MIN})`)
