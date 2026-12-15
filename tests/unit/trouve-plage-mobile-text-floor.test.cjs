#!/usr/bin/env node
'use strict'

/**
 * trouve-plage-mobile-text-floor.test.cjs — verrou SARG-FRONT-LOOP-20261216-01 (itération 2).
 *
 * DÉFAUT MESURÉ (build local, Chromium headless 390x844, parcours « Trouve ta plage »
 * ouvert depuis le CTA primaire de la carte) : 18 textes distincts sous le plancher
 * de lisibilité mobile de 14 px — marque 11 px, eyebrow 10 px, trust-line 12 px,
 * privacy 12 px, label de formulaire 12 px, statut 10 px, note photo 10 px,
 * score 9–11 px, « Pourquoi ce choix » 13 px, plan B 10–12 px, liens bas 12 px,
 * footer 10 px.
 *
 * CE QUE CE TEST VERROUILLE : toute déclaration `font-size` du CSS de TrouvePlage
 * est ≥ 14 px. Seule exception documentée : le HUD du hero (`.sg-tp__hud-*`),
 * `display:none` à ≤ 900 px (`@media(max-width:900px){.sg-tp__hero-hud{display:none}}`),
 * donc hors du plancher MOBILE ; sa micro-typographie desktop garde sa densité.
 *
 * Mutation : remettre un `font-size:10px` sur une règle visible → le test échoue.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const css = fs.readFileSync(path.join(ROOT, 'src', 'TrouvePlage.css'), 'utf8').replace(/\r\n/g, '\n')

// Retire les commentaires pour ne pas lire des exemples en commentaire.
const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')

// Parseur minimal : un bloc = sélecteurs { déclarations }.
// Les @media n'emboîtent qu'un niveau : on parse tous les blocs `sélecteur{...}`.
const findings = []
const ruleRe = /([^{}]+)\{([^{}]*)\}/g
let m
while ((m = ruleRe.exec(clean))) {
  const selector = m[1].trim().replace(/\s+/g, ' ')
  const body = m[2]
  const fsRe = /font-size:\s*(\d+(?:\.\d+)?)px/g
  let f
  while ((f = fsRe.exec(body))) {
    const size = Number(f[1])
    if (size < 14) findings.push({ selector, size })
  }
}

// Exception documentée : HUD du hero, masqué sur mobile (≤ 900 px).
const isDesktopOnlyHud = s => /^\.sg-tp__hud-/.test(s)

const violations = findings.filter(x => !isDesktopOnlyHud(x.selector))
assert.deepEqual(violations, [],
  `texte mobile sous 14 px dans TrouvePlage.css : ${violations.map(v => v.selector + ' ' + v.size + 'px').join(', ')}`)

// L'exception HUD n'est légitime que si le HUD est réellement masqué sur mobile :
// le fichier doit porter `@media(max-width:900px)` avec `.sg-tp__hero-hud{display:none}`.
assert.match(clean.replace(/\s+/g, ''),
  /@media\(max-width:900px\)\{[^}]*\.sg-tp__hero-hud\{display:none\}/,
  'le HUD est l\'exception au plancher 14 px : il doit être masqué sur mobile (≤ 900 px)')

console.log('OK — TrouvePlage : aucun texte mobile sous 14 px (HUD desktop-only excepté, masqué ≤ 900 px).')
