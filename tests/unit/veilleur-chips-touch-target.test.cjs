#!/usr/bin/env node
'use strict'

/**
 * veilleur-chips-touch-target.test.cjs - cibles tactiles des chips du Veilleur
 * (suggestions de la barre de saisie + boutons de réponse rebondis).
 *
 * DÉFAUT MESURÉ (Playwright, iPhone 12 390x844, build local, 2026-12-13) :
 *   .vr-chip (4 suggestions) -> hauteur 34 px (largeurs 151-281 px)
 *   .vr-rbtn (source)       -> min-height:34px (même règle de défaut)
 * Sous la convention du dépôt (44 px, cf. tests/unit/home-hero-close-touch-target.test.cjs),
 * sous Apple HIG 44 pt et sous WCAG 2.5.5 (AAA, 44 px).
 *
 * Contrat : chips et boutons de réponse >= 44 px de haut, pilule et padding
 * conservés, clic préservé (ask(s)).
 *
 * Mutation testée : repasser min-height:44px à 34px -> ce test échoue ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/VeilleurRepond.jsx'), 'utf8')

const MIN = 44

function ruleBody(s, selector) {
  const i = s.indexOf(selector + '{')
  if (i === -1) return ''
  const j = s.indexOf('}', i)
  return s.slice(i + selector.length + 1, j)
}

const checks = [
  ['.vr-root button.vr-chip.vr-chip', 'chip de suggestion'],
  ['.vr-root button.vr-rbtn.vr-rbtn', 'bouton de réponse'],
]
for (const [sel, name] of checks) {
  const body = ruleBody(src, sel)
  assert.ok(body, `${name} : règle ${sel} présente`)
  const m = /min-height:\s*(\d+)px/.exec(body)
  const h = m ? Number(m[1]) : 0
  assert.ok(h >= MIN, `${name} : >= ${MIN}px (déclaré ${h})`)
  assert.ok(/border-radius:\s*999px/.test(body), `${name} : forme pilule conservée`)
}

// Comportement préservé : les suggestions déclenchent toujours ask(s).
assert.ok(/className="vr-chip" onClick=\{\(\)=>ask\(s\)\}/.test(src), 'les chips déclenchent toujours ask(s)')

console.log(`OK - chips du Veilleur >= ${MIN}px (vr-chip + vr-rbtn)`)
