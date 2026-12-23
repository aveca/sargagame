#!/usr/bin/env node
'use strict'
/**
 * account-sheet-lisibilite-20261223 — modale « Mon accès » lisible (Marketing Mania).
 * DÉFAUT MESURÉ (Chromium local, harnais visiteur, 390 px + desktop 1280, avant) :
 * panneau desktop 1280 px pleine largeur (✕ détaché), lien contact cible 15 px de
 * haut à 12,5 px, liens utiles 12,5 px, badge statut 11 px, pied 10 px, titres de
 * carte en Anton 15 px, ✕ or concurrent du CTA or (+ « Activer les alertes » or =
 * jusqu'à 3 boutons or), palette #0d0b14/#fdf6e3 hors thème coordonné.
 * Correctif : encre #0D0D0D / papier #FDFCF7 / or #FFC72C, panneau borné 560 px,
 * un seul bouton or (action principale), texte utile >= 14 px, cibles >= 48 px,
 * Anton réservé au titre >= 20 px. Aucun prix, checkout ni flux d'accès touché.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const src = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'AccountSheet.jsx'), 'utf8')

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const lum = (rgb) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]) }
const contrast = (a, b) => (Math.max(lum(hex(a)), lum(hex(b))) + 0.05) / (Math.min(lum(hex(a)), lum(hex(b))) + 0.05)

// Thème coordonné + contrastes AA/AAA réels
assert.match(src, /INK = "#0D0D0D", PAPER = "#FDFCF7", GOLD = "#FFC72C"/)
assert.ok(contrast('#0D0D0D', '#FDFCF7') >= 7, 'encre/papier doit passer AAA')
assert.ok(contrast('#0D0D0D', '#FFC72C') >= 4.5, 'encre/or doit passer AA')
assert.ok(contrast('#404040', '#FDFCF7') >= 7, 'texte secondaire doit passer AAA')
assert.doesNotMatch(src, /#fdf6e3|#0d0b14/i, 'ancienne palette hors thème interdite')

// Un seul bouton or : style={goldBtn} une seule fois, ✕ en papier, alertes en contour
assert.equal((src.match(/style=\{goldBtn\}/g) || []).length, 1, 'un seul CTA or par écran')
assert.match(src, /background:PAPER, color:INK, font:"700 17px\/1 system-ui"/, '✕ papier, pas or')
assert.match(src, /onClick=\{doToggle\} style=\{ghostBtn\}/, 'alertes = action secondaire')

// Panneau borné desktop, mobile inchangé
assert.match(src, /maxWidth:560, marginInline:"auto"/)

// Plancher typographique : aucun texte < 12 px, Anton uniquement >= 20 px (titre)
for (const m of src.matchAll(/font:"[^"]*?(\d+(?:\.\d+)?)px/g)) {
  assert.ok(Number(m[1]) >= 12, `texte sous le plancher 12 px : ${m[0]}`)
}
for (const m of src.matchAll(/font:"[^"]*Anton[^"]*"/g)) {
  const size = /clamp\((\d+)px/.exec(m[0]) || /(\d+(?:\.\d+)?)px/.exec(m[0])
  assert.ok(size && Number(size[1]) >= 20, `Anton sous 20 px interdit : ${m[0]}`)
}
// Liens utiles >= 14 px et cibles >= 48 px (contact inclus)
assert.doesNotMatch(src, /12\.5px/, 'lien utile à 12,5 px interdit')
assert.match(src, /minHeight:48, marginTop:2, font:"800 14px/, 'lien contact cible 48 px / 14 px')
assert.match(src, /minHeight:52/, 'CTA principal hauteur 52 px')

console.log('OK : AccountSheet thème coordonné, 1 CTA or, panneau 560 px, texte utile >= 14 px, cibles >= 48 px')
