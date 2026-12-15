#!/usr/bin/env node
'use strict'

/**
 * pro-eyebrow-contrast.test.cjs
 *
 * DÉFAUT RÉEL (mesuré au navigateur, Playwright 390×844, pixels rendus) :
 *   sur les pages statiques /pro/, `.sec-eyebrow` (10 px, 800) posait
 *   `color: var(--sg-teal)` (#009E8E) sur les fonds clairs de la charte →
 *   contraste 3,25:1 (crème #FDFCF7), 3,07:1 (fond recessed #F7F5EF) et
 *   3,34:1 (blanc) < 4,5:1 (WCAG 2.x AA, texte normal). Les eyebrows inline
 *   `var(--sg-gold)` sur fond clair tombaient à 1,94:1.
 *
 * CORRECTIF VERROUILLÉ ICI :
 *   1. `--sg-teal-on-light` et `--sg-gold-on-light` (colors_and_type.css) gardent un
 *      contraste ≥ 4,5:1 sur tous les fonds clairs utilisés par /pro/ ;
 *   2. la règle de base `.sec-eyebrow` des pages /pro/ n'utilise plus
 *      l'accent clair `var(--sg-teal)` mais l'encre `var(--sg-teal-on-light)` ;
 *   3. plus aucun eyebrow inline `color:var(--sg-teal)` (3,34:1 sur blanc).
 *
 * Les pages /pro/ réservées par une PR ouverte (#1636 index, #1637/#1480
 * pricing, espace) sont hors périmètre et listées explicitement.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const PRO = path.join(ROOT, 'public', 'pro')
const CSS = path.join(ROOT, 'public', 'a-propos', 'colors_and_type.css')

// Fonds clairs réellement utilisés par les sections /pro/ (mesurés au rendu).
const LIGHT_SURFACES = ['#FDFCF7', '#F7F5EF', '#FFFFFF', '#FFFDF6', '#FFF6DE', '#F1FBF8']
const RESERVED = new Set(['index.html', path.join('pricing', 'index.html'), path.join('en', 'pricing', 'index.html'), path.join('es', 'pricing', 'index.html'), path.join('espace', 'index.html')])

function parseRootVars(css) {
  const block = /:root\s*\{([\s\S]*?)\}/.exec(css)
  assert.ok(block, 'colors_and_type.css doit exposer un bloc :root')
  const vars = {}
  for (const decl of block[1].replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
    const m = /^\s*(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*$/.exec(decl)
    if (m) vars[m[1]] = m[2]
  }
  return vars
}

function parseHex(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  assert.ok(m, `couleur hex attendue, reçu : ${hex}`)
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function contrast(a, b) {
  const l1 = luminance(a)
  const l2 = luminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function listProPages(dir, rel = '') {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relPath = rel ? path.join(rel, entry.name) : entry.name
    if (entry.isDirectory()) out.push(...listProPages(path.join(dir, entry.name), relPath))
    else if (entry.name === 'index.html') out.push(relPath)
  }
  return out
}

// --- 1. tokens d'encre : AA sur tous les fonds clairs de /pro/ ---
const vars = parseRootVars(fs.readFileSync(CSS, 'utf8'))
for (const token of ['--sg-teal-on-light', '--sg-gold-on-light']) {
  assert.ok(vars[token], `${token} doit être défini dans :root`)
  const fg = parseHex(vars[token])
  for (const surface of LIGHT_SURFACES) {
    const ratio = contrast(fg, parseHex(surface))
    assert.ok(ratio >= 4.5, `${token} ${vars[token]} sur ${surface} : ${ratio.toFixed(2)}:1 < 4,5:1`)
  }
}
// l'accent d'origine reste disponible pour les fonds/icônes/grands titres
assert.ok(vars['--sg-teal'], '--sg-teal doit rester défini (accent de fond)')

// --- 2. pages /pro/ : règle de base et inline en encre AA ---
let pagesChecked = 0
let eyebrowsSeen = 0
for (const rel of listProPages(PRO)) {
  if (RESERVED.has(rel)) continue
  const html = fs.readFileSync(path.join(PRO, rel), 'utf8')
  const n = (html.match(/class="sec-eyebrow"/g) || []).length
  if (!n) continue
  eyebrowsSeen += n
  pagesChecked++

  const baseRules = [...html.matchAll(/^[ \t]*\.sec-eyebrow\{([^}]*)\}/gm)]
  assert.equal(baseRules.length, 1, `${rel} : une seule règle de base .sec-eyebrow attendue`)
  const baseColor = /color:\s*var\((--[\w-]+)\)/.exec(baseRules[0][1])
  assert.ok(baseColor, `${rel} : la règle de base doit poser une couleur en variable`)
  assert.equal(baseColor[1], '--sg-teal-on-light', `${rel} : la règle de base doit utiliser --sg-teal-on-light (AA), pas ${baseColor[1]}`)

  const inlineTeal = [...html.matchAll(/class="sec-eyebrow"[^>]*style="[^"]*color:var\(--sg-teal\)/g)]
  assert.equal(inlineTeal.length, 0, `${rel} : ${inlineTeal.length} eyebrow(s) inline var(--sg-teal) (3,34:1 sur blanc)`)
}

assert.ok(pagesChecked >= 26, `au moins 26 pages /pro/ avec eyebrows vérifiées, ${pagesChecked} trouvées`)
assert.ok(eyebrowsSeen >= 100, `au moins 100 eyebrows vérifiées, ${eyebrowsSeen} trouvées`)

console.log(`PASS pro-eyebrow-contrast : ${pagesChecked} pages /pro/, ${eyebrowsSeen} eyebrows, tokens AA sur ${LIGHT_SURFACES.length} fonds clairs`)
