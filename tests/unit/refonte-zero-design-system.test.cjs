#!/usr/bin/env node
'use strict'

/**
 * refonte-zero-design-system.test.cjs — socle refonte depuis zéro (2026-12-23).
 *
 * Le fondateur a jugé le design illisible depuis la création malgré le
 * branding (#2107) et le contraste (#2109) : la palette passait, l'échelle
 * non (corps 15/16 px selon le thème, micro 12 px, CTA 15 px, cibles
 * 44 px, Anton capitales sur les H2 et titres de carte).
 *
 * Ce garde verrouille le socle unique consommé par l'app (main.jsx) et par
 * les pages commerciales générées (/offres/, /premium/, /pro/… via
 * scripts/lib/oi-commercial.cjs) :
 *  1. UNE échelle typo pour les deux thèmes — le clair n'écrase plus la
 *     taille du corps : lead 18, corps 17, secondaire 15, micro 13.
 *  2. Plancher absolu : aucun font-size < 13 px dans le design system.
 *  3. Cibles tactiles 48 px, CTA 56 px de haut et 17 px de texte,
 *     gouttière mobile 20 px.
 *  4. Anton réservé au display/H1 : H2 et titres de carte en grotesque
 *     bas-de-casse (la condensée en capitales casse la silhouette des mots).
 * Prix, checkout, verdict daté 36 h : hors périmètre, inchangés.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const css = fs.readFileSync(
  path.join(root, 'src', 'design-system', 'ocean-intelligence.css'),
  'utf8',
)
const bare = css.replace(/\/\*[\s\S]*?\*\//g, '')

function block(selector) {
  const i = bare.indexOf(selector)
  assert.ok(i !== -1, `bloc introuvable : ${selector}`)
  const open = bare.indexOf('{', i)
  const close = bare.indexOf('}', open)
  return bare.slice(open + 1, close)
}
function token(body, name) {
  const m = new RegExp(`${name}:\\s*([^;]+);`).exec(body)
  return m ? m[1].trim() : null
}

const dark = block(':root {')
const light = block(':root[data-oi-theme="light"] {')

// 1. Échelle typo unique, lisible plein soleil (contexte plage).
assert.equal(token(dark, '--oi-t-lead'), '18px', 'lead = 18 px')
assert.equal(token(dark, '--oi-t-body'), '17px', 'corps = 17 px (jamais 15/16)')
assert.equal(token(dark, '--oi-t-small'), '15px', 'secondaire utile = 15 px')
assert.equal(token(dark, '--oi-t-micro'), '13px', 'micro = 13 px, plancher absolu')
assert.equal(token(dark, '--oi-lh-body'), '1.6', 'interlignage corps = 1.6')
for (const name of ['--oi-t-lead', '--oi-t-body', '--oi-t-small', '--oi-t-micro', '--oi-lh-body']) {
  assert.equal(token(light, name), null, `le thème clair ne doit pas écraser ${name} (une seule échelle)`)
}

// 2. Aucun texte sous le plancher dans tout le design system.
for (const m of bare.matchAll(/font-size:\s*([0-9.]+)px/g)) {
  assert.ok(parseFloat(m[1]) >= 13, `font-size ${m[1]}px < 13px dans le design system`)
}

// 3. Cibles, CTA, gouttière.
assert.equal(token(dark, '--oi-target'), '48px', 'cible tactile = 48 px')
assert.equal(token(dark, '--oi-ctl-h'), '56px', 'hauteur CTA = 56 px')
assert.equal(token(dark, '--oi-input-h'), '56px', 'hauteur champ = 56 px')
assert.equal(token(dark, '--oi-gutter'), '20px', 'gouttière mobile = 20 px')
const btn = block('.oi-btn {')
assert.match(btn, /font-size:\s*17px/, 'texte CTA = 17 px (prix lisible dans le bouton)')
assert.match(btn, /min-height:\s*var\(--oi-ctl-h\)/, 'CTA = hauteur token 56 px')
assert.match(block('.oi-btn--sm {'), /font-size:\s*15px/, 'petit bouton = 15 px, jamais 13,5')
assert.match(block('.oi-pill {'), /font-size:\s*14px/, 'pastille statut (info de décision) = 14 px')

// 4. Anton = display/H1 seulement.
for (const sel of ['.oi-h2 {', '.oi-card__title {']) {
  const body = block(sel)
  assert.match(body, /font-family:\s*var\(--oi-font-body\)/, `${sel} en grotesque de texte`)
  assert.doesNotMatch(body, /text-transform:\s*uppercase/, `${sel} en bas-de-casse`)
}
assert.match(block('.oi-display {'), /var\(--oi-font-display\)/, 'display reste Anton')
assert.match(block('.oi-h1 {'), /var\(--oi-font-display\)/, 'H1 reste Anton')

console.log('refonte-zero-design-system: OK (échelle 18/17/15/13, cibles 48, CTA 17/56, Anton display/H1)')
