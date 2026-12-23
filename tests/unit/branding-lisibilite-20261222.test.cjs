#!/usr/bin/env node
'use strict'
/**
 * branding-lisibilite-20261222.test.cjs — retour fondateur 2026-12-22 :
 * « les couleurs et typo sont pas coordonnées (branding) et elles doivent
 * être lisibles en priorité ».
 * Verrouille : une seule typo display (Anton) app + commercial clair,
 * micro-texte >= 12 px, encre/papier/or alignés, JetBrains Mono déclarée,
 * labels hero accueil >= 12 px.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

const css = read('src/design-system/ocean-intelligence.css')
const light = css.split(':root[data-oi-theme="light"]')[1].split('}')[0]
// 1. Le thème clair ne remplace plus la typo display (Anton partout).
assert.ok(!light.includes('--oi-font-display'), 'light theme must not override display font')
assert.match(css, /--oi-font-display: 'Anton'/)
assert.match(css, /--oi-font-body: 'Bricolage Grotesque'/)
assert.match(css, /--oi-font-mono: 'JetBrains Mono'/)
// 2. Lisibilité : micro-texte >= 12 px dans les deux thèmes, aucun libellé
//    du design system sous 12 px.
for (const m of css.matchAll(/--oi-t-(?:micro|small):\s*([\d.]+)px/g)) {
  assert.ok(parseFloat(m[1]) >= 12, `token ${m[0]} < 12px`)
}
for (const m of css.matchAll(/font-size:\s*([\d.]+)px/g)) {
  assert.ok(parseFloat(m[1]) >= 12, `font-size ${m[1]}px < 12px in design system`)
}
// 3. Couleurs de marque alignées app/commercial.
for (const token of ['--oi-bg: #FDFCF7', '--oi-ink: #0D0D0D', '--oi-gold-bg: #FFC72C', '--oi-gold-ink: #0D0D0D']) {
  assert.ok(light.includes(token), `light token missing: ${token}`)
}
// 4. JetBrains Mono réellement déclarée (fichier auto-hébergé existant).
const fonts = read('public/fonts/fonts.css')
assert.match(fonts, /font-family: 'JetBrains Mono'/)
assert.ok(fs.existsSync(path.join(root, 'public/fonts/jetbrainsmono-latin-500.woff2')))
// 5. Labels hero accueil >= 12 px.
const hero = read('src/HomeHeroV2.jsx')
for (const cls of ['hh-brand-sub', 'hh-stamp', 'hh-now-chip', 'hh-legend-t', 'hh-foot']) {
  const m = hero.match(new RegExp('\\.' + cls + '\\{[^}]*font-size:([\\d.]+)px'))
  assert.ok(m && parseFloat(m[1]) >= 12, `${cls} < 12px`)
}
console.log('branding-lisibilite-20261222: OK')
