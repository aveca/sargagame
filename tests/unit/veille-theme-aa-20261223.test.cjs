#!/usr/bin/env node
'use strict'

/**
 * veille-theme-aa-20261223.test.cjs — front design C (2026-12-23).
 *
 * Audit corrigé : /veille/ avait son propre thème (dégradé coucher de
 * soleil, texte blanc) avec des contrastes mesurés 3,2–3,6:1 (échecs AA) :
 * succès #16A34A 3,22:1, lien micro et étape « maintenant » #B87A00
 * 3,52:1, étapes #9A8252 3,61:1, lien bas de page blanc 85 % sur
 * l'orange du dégradé ~2,76:1 ; micro-textes 10,5–11,5 px.
 *
 * Verrous :
 *  1. Thème unique : papier #FDFCF7, encre #0D0D0D, CTA or #FFC72C, Anton.
 *  2. Chaque paire texte/fond de la page ≥ 4,5:1 (AA texte normal),
 *     calculée ici, pas déclarée.
 *  3. Aucun font-size < 12 px sur /veille/.
 *  4. Anciennes couleurs fautives absentes.
 *  5. Encadré /offres/ localisé : plus de « Honesty: » sur la page FR.
 *  6. Prix Pass 7 jours inchangé (7,99 €), formulaire conservé.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const veille = fs.readFileSync(path.join(root, 'public', 'veille', 'index.html'), 'utf8')
const offres = fs.readFileSync(path.join(root, 'public', 'offres', 'index.html'), 'utf8')

function lum(hex) {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  const f = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
function contrast(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// 1. Thème unique
for (const token of ['--paper:#FDFCF7', '--ink:#0D0D0D', '--gold:#FFC72C', "'Anton'"]) {
  assert.ok(veille.includes(token), `thème unique : ${token} présent sur /veille/`)
}
assert.ok(!veille.includes('linear-gradient(178deg,#0B2230'), 'ancien dégradé coucher de soleil retiré')

// 2. Paires AA (texte normal ≥ 4,5:1)
const pairs = [
  ['encre sur papier', '#0D0D0D', '#FDFCF7'],
  ['encre sur carte blanche', '#0D0D0D', '#FFFFFF'],
  ['encre sur CTA or', '#0D0D0D', '#FFC72C'],
  ['or foncé eyebrow/lien sur papier', '#7A4D00', '#FDFCF7'],
  ['or foncé sur carte blanche', '#7A4D00', '#FFFFFF'],
  ['sous-titre sur papier', '#2A2418', '#FDFCF7'],
  ['micro sur carte blanche', '#4A4234', '#FFFFFF'],
  ['étapes sur carte blanche', '#5C4A22', '#FFFFFF'],
  ['succès sur carte blanche', '#146C2E', '#FFFFFF'],
  ['erreur formulaire', '#8A2A1E', '#FDECEA'],
]
for (const [label, fg, bg] of pairs) {
  const ratio = contrast(fg, bg)
  assert.ok(ratio >= 4.5, `${label} : ${ratio.toFixed(2)}:1 < 4,5:1 (AA)`)
  // la couleur de texte verrouillée doit exister dans la page
  assert.ok(veille.toUpperCase().includes(fg), `${label} : ${fg} utilisé sur /veille/`)
}

// 3. Plancher 12 px
const sizes = [...veille.matchAll(/font-size:([\d.]+)px/g)].map((m) => Number(m[1]))
assert.ok(sizes.length > 0, 'font-size présents')
assert.ok(Math.min(...sizes) >= 12, `plus petit texte ${Math.min(...sizes)} px < 12 px`)

// 4. Anciennes couleurs fautives absentes
for (const bad of ['#16A34A', '#B87A00', '#9A8252', 'rgba(255,255,255,.85)']) {
  assert.ok(!veille.includes(bad), `ancienne couleur fautive ${bad} retirée de /veille/`)
}

// 5. Encadré /offres/ localisé
assert.ok(!offres.includes('Honesty:'), '/offres/ FR : plus de « Honesty: » anglais')
assert.ok(offres.includes('En toute honnêteté :'), '/offres/ FR : encadré localisé')

// 6. Prix et formulaire inchangés
assert.ok(veille.includes('7,99'), 'prix Pass 7 jours inchangé sur /veille/')
assert.ok(veille.includes('id="f"') && veille.includes('sg_email_submit'), 'formulaire de capture conservé')
assert.ok(veille.includes('jamais présenté comme du direct'), 'honnêteté datée conservée')

console.log('veille-theme-aa-20261223: OK (thème unique, AA ≥4,5:1, ≥12 px, Honesty localisé)')
