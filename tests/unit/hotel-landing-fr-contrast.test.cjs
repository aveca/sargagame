#!/usr/bin/env node
'use strict'

/**
 * hotel-landing-fr-contrast.test.cjs — les textes secondaires de la landing
 * /sargasses-pour-hotels/ doivent rester lisibles (WCAG AA 4,5:1).
 *
 * DÉFAUT MESURÉ (2026-12-16, calcul WCAG sur les couleurs réelles du module) :
 *   .formnote #8a857c sur #FAF8F1 → 3,45:1
 *   .ft       #8a857c sur #ffffff → 3,67:1
 *   .cov .n small #7a756c sur #FAF8F1 → 4,31:1
 * tous sous le seuil AA de 4,5:1 pour du texte normal (11,5–12,5 px).
 *
 * Correctif : gris chaud unique #5D584F (6,64:1 sur #FAF8F1, 7,06:1 sur blanc).
 * Le test recalcule le ratio depuis le CSS réellement généré : il échoue si un
 * gris repasse sous 4,5:1 (mutation-testé).
 */

const assert = require('node:assert/strict')
const { buildHotelLandingFr } = require('../../scripts/lib/hotel-landing-fr.cjs')

// ── WCAG 2.x ────────────────────────────────────────────────────────────────
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const lum = (rgb) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
}
const contrast = (a, b) => {
  const l1 = lum(hex(a)), l2 = lum(hex(b))
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

// Rendu avec une couverture non vide → les lignes `.cov .n small` existent.
const html = buildHotelLandingFr({
  islandId: 'mq',
  islandName: 'Martinique',
  domain: 'sargasses-martinique.com',
  coverage: [{ name: 'Plage test', commune: 'Commune test', status: 'clean', score: 88 }],
  reliability: null,
  updatedRel: '',
  freshnessStatus: 'unknown',
})
const style = /<style>([\s\S]*?)<\/style>/.exec(html)
assert.ok(style, 'la page doit embarquer son <style> inline')
const css = style[1]

const colorOf = (ruleRe, label) => {
  const m = ruleRe.exec(css)
  assert.ok(m, `règle CSS introuvable : ${label}`)
  const c = /color:(#[0-9a-fA-F]{6})/.exec(m[0])
  assert.ok(c, `${label} doit déclarer une couleur hex`)
  return c[1]
}

const cases = [
  // [règle, surface réelle derrière le texte, seuil attendu, libellé]
  [/\.cov \.n small\{[^}]*\}/, '#FAF8F1', 4.5, '.cov .n small (fond .cov)'],
  [/\.formnote\{[^}]*\}/, '#FAF8F1', 4.5, '.formnote (fond .formbox)'],
  [/\.ft\{[^}]*\}/, '#ffffff', 4.5, '.ft (fond .wrap)'],
]

for (const [re, bg, need, label] of cases) {
  const fg = colorOf(re, label)
  const cr = contrast(fg, bg)
  assert.ok(cr >= need, `${label} : ${fg} sur ${bg} = ${cr.toFixed(2)}:1 < ${need}:1 (AA)`)
}

// ── Dégradé du header : le texte blanc doit rester sur la zone sombre ────────
// DÉFAUT MESURÉ (2026-12-16, pixel réel 390x844) : le paragraphe du header
// « Mesuré au satellite, pas deviné. » tombait à 4,08:1 parce que les arrêts
// chauds clairs du dégradé (#C97E3A 88%, #F2B05E 100%) passaient sous le texte.
// Contrat : tout arrêt dont le contraste avec blanc < 4,5:1 est confiné aux
// 4 % du bas (aucun texte n'y est rendu).
const grad = /linear-gradient\(158deg,([^)]*#[0-9a-fA-F]{6}[^)]*)\)/.exec(css)
assert.ok(grad, 'dégradé du header introuvable')
const stops = grad[1].split(',').map((s) => {
  const m = /(#[0-9a-fA-F]{6})(?:\s+(\d+)%)?/.exec(s.trim())
  return { color: m[1], pos: m[2] === undefined ? 100 : Number(m[2]) }
})
assert.ok(stops.length >= 3, 'dégradé du header : au moins 3 arrêts')
for (const s of stops) {
  const cr = contrast('#ffffff', s.color)
  if (cr < 4.5) {
    assert.ok(s.pos >= 96, `arrêt clair ${s.color} (${cr.toFixed(2)}:1 avec blanc) à ${s.pos}% : il doit rester sous 4 % (≥ 96%)`)
  }
}

console.log('OK : textes secondaires de /sargasses-pour-hotels/ >= 4,5:1 sur leur fond réel')
console.log('OK : arrêts clairs du dégradé du header confinés au bas (texte blanc toujours >= 4,5:1)')
