#!/usr/bin/env node
'use strict'

/**
 * for-hotels-contrast.test.cjs
 *
 * DÉFAUT RÉEL (mesuré au navigateur, Playwright 390×844 sur le build prod) :
 *   public/for-hotels/index.html (landing B2B EN) posait les accents CLAIRS
 *   comme couleur de TEXTE sur fonds clairs :
 *     - .lead (13 px, 800) et « FOR HOTELS » : --teal #009E8E sur crème #FDFCF7 = 3,25:1
 *     - .sample-tag (10,5 px, 800) : --amber #B87A00 sur crème = 3,51:1
 *     - « None on shore » (14 px, 900) : --green #22C55E sur blanc = 2,28:1
 *     - puce « ● » (11,5 px) et .check : --teal sur #FAF7EE = 3,12:1
 *     - .wcard .top : blanc sur dégradé vert #22C55E→#16a34a = 2,28:1 (13 px)
 *   Tous < 4,5:1 (WCAG 2.x AA, texte normal).
 *
 * CORRECTIF VERROUILLÉ ICI :
 *   1. des jetons d'ENCRE --teal-ink/--green-ink/--amber-ink gardent ≥ 4,5:1
 *      sur les fonds réels de la page ;
 *   2. les accents clairs restent réservés aux points/bordures/fonds, plus
 *      jamais au texte sur fond clair ;
 *   3. le bandeau du widget utilise un vert assez sombre pour du blanc.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const HTML_PATH = path.join(ROOT, 'public', 'for-hotels', 'index.html')
const html = fs.readFileSync(HTML_PATH, 'utf8')

const CREAM = '#FDFCF7'
const RECESSED = '#FAF7EE'
const WHITE = '#FFFFFF'

function parseHex(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex).trim())
  assert.ok(m, `couleur hex attendue, reçu : ${hex}`)
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function contrast(a, b) {
  const l1 = luminance(parseHex(a))
  const l2 = luminance(parseHex(b))
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

// --- jetons :root de la page ---
const rootBlock = /:root\s*\{([\s\S]*?)\}/.exec(html)
assert.ok(rootBlock, 'for-hotels/index.html doit exposer un bloc :root')
const vars = {}
for (const decl of rootBlock[1].replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
  const m = /^\s*(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*$/.exec(decl)
  if (m) vars[m[1]] = m[2]
}

const rule = (selector) => {
  const m = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(html)
  assert.ok(m, `règle CSS introuvable : ${selector}`)
  return m[1]
}
const colorOf = (selector) => {
  const m = /color\s*:\s*(var\(--[\w-]+\)|#[0-9a-fA-F]{6})/.exec(rule(selector))
  assert.ok(m, `${selector} doit déclarer une couleur de texte`)
  return resolveColor(m[1])
}
const resolveColor = (value) => {
  const v = /var\((--[\w-]+)\)/.exec(value)
  if (!v) return value
  assert.ok(vars[v[1]], `jeton manquant : ${v[1]}`)
  return vars[v[1]]
}

// --- 1. encre des accents : AA sur les fonds réels ---
const INK_ON_LIGHT = {
  '--teal-ink': [CREAM, RECESSED, WHITE],
  '--green-ink': [WHITE, CREAM],
  '--amber-ink': [CREAM, '#F6EFDE'], // pastille rgba(184,122,0,.1) composée sur crème
}
for (const [token, surfaces] of Object.entries(INK_ON_LIGHT)) {
  assert.ok(vars[token], `${token} doit être défini dans :root`)
  for (const bg of surfaces) {
    const cr = contrast(vars[token], bg)
    assert.ok(cr >= 4.5, `${token} ${vars[token]} sur ${bg} = ${cr.toFixed(2)}:1 < 4,5:1`)
  }
}

// --- 2. les accents clairs restent des accents, pas du texte ---
for (const token of ['--teal', '--green', '--amber']) {
  assert.ok(vars[token], `${token} doit rester défini (points, bordures, fonds)`)
}
assert.ok(contrast(vars['--teal'], CREAM) < 4.5, 'documente le défaut : --teal est trop clair pour du texte sur crème')
assert.ok(contrast(vars['--green'], WHITE) < 4.5, 'documente le défaut : --green est trop clair pour du texte sur blanc')

// --- 3. règles CSS portant du texte ---
assert.equal(colorOf('.lead'), vars['--teal-ink'], '.lead doit utiliser l\'encre, pas --teal')
assert.equal(colorOf('.sample-tag'), vars['--amber-ink'], '.sample-tag doit utiliser l\'encre, pas --amber')
assert.equal(colorOf('.check'), vars['--teal-ink'], '.check doit utiliser l\'encre, pas --teal')
assert.ok(contrast(colorOf('.lead'), CREAM) >= 4.5, '.lead >= 4,5:1 sur crème')
assert.ok(contrast(colorOf('.sample-tag'), CREAM) >= 4.5, '.sample-tag >= 4,5:1 sur crème')
assert.ok(contrast(colorOf('.check'), RECESSED) >= 4.5, '.check >= 4,5:1 sur #FAF7EE')

// --- 4. bandeau du widget : blanc lisible sur chaque arrêt du dégradé ---
const topRule = rule('.wcard .top')
const stops = [...topRule.matchAll(/#[0-9a-fA-F]{6}/g)].map(m => m[0])
assert.ok(stops.length >= 2, '.wcard .top doit garder un dégradé à au moins deux arrêts')
for (const stop of stops) {
  const cr = contrast(WHITE, stop)
  assert.ok(cr >= 4.5, `blanc sur arrêt ${stop} = ${cr.toFixed(2)}:1 < 4,5:1 (nom de plage 13 px)`)
}
assert.ok(!/opacity\s*:\s*\.9/.test(rule('.wcard .top .nm')), '.nm ne doit pas réduire son opacité sous AA')

// --- 5. couleurs inline de texte : plus d'accent clair ---
const inlineCases = [
  [/color:var\(--teal\)[^>]*>FOR HOTELS/, 'le libellé « FOR HOTELS »'],
  [/color:var\(--green\)[^>]*>None on shore/, 'le statut « None on shore »'],
  [/color:var\(--teal\)[^>]*>●/, 'la puce « ● » du widget'],
]
for (const [re, label] of inlineCases) {
  assert.ok(!re.test(html), `${label} ne doit plus utiliser l'accent clair comme couleur de texte`)
}
assert.ok(/color:var\(--teal-ink\)[^>]*>FOR HOTELS/.test(html), '« FOR HOTELS » doit utiliser --teal-ink')
assert.ok(/color:var\(--green-ink\)[^>]*>None on shore/.test(html), '« None on shore » doit utiliser --green-ink')
assert.ok(/color:var\(--teal-ink\)[^>]*>●/.test(html), 'la puce « ● » doit utiliser --teal-ink')

console.log('for-hotels-contrast: OK')
