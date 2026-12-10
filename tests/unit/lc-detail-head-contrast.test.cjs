#!/usr/bin/env node
'use strict'
// Gardien de contraste du verdict de fiche plage (.lc-detail-head).
// Mesure réelle (Playwright, iPhone 12, 2026-12-10) avant correction :
//   · « À VÉRIFIER » 22 px / 400, texte BLANC sur orange --org  → 2.35:1
//   · même règle en s-ok (vert)                                   → 2.28:1
//   · même règle en s-bad (rouge)                                 → 4.27:1
// Toutes sous le minimum WCAG AA 4,5:1 du texte normal (< 24 px, non gras).
// Le texte est passé à l'encre --ink : 8.29 / 8.51 / 4.55.
// Ce fichier verrouille le CONTRASTE CALCULÉ (pas une couleur littérale) :
// changer une des deux couleurs d'un état sous le seuil échoue ici.
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(ROOT, 'src', 'ChasseHome.jsx'), 'utf8')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

// ── WCAG 2.x relative luminance / contrast ratio ─────────────────────────────
const hexToRgb = h => {
  const m = /^#([0-9a-f]{6})$/i.exec(h.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const luminance = rgb => {
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
}
const contrast = (a, b) => {
  const l1 = luminance(a), l2 = luminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

// ── Palette du module (.lc-root) et règle du verdict ────────────────────────
const rootRule = /\.lc-root\{([^}]*)\}/.exec(src)
check(!!rootRule, '.lc-root palette is locatable')
const vars = {}
if (rootRule) for (const m of rootRule[1].matchAll(/--([\w-]+):(#[0-9a-f]{6})/gi)) vars[m[1].toLowerCase()] = m[2]

const headRule = /\.lc-detail-head\{([^}]*)\}/.exec(src)
check(!!headRule, '.lc-detail-head rule is locatable')
const headCss = headRule ? headRule[1] : ''
const colorVar = /color:var\(--([\w-]+)\)/.exec(headCss)
check(!!colorVar, '.lc-detail-head color comes from a palette variable')
const fontSize = parseFloat((/font-size:([\d.]+)px/.exec(headCss) || [])[1] || '0')
const fontWeight = (/font-weight:(\d+)/.exec(headCss) || [])[1] || '400'
// Texte « normal » au sens WCAG → seuil 4,5:1 (large = >=24px, ou >=18.66px gras)
const isLarge = fontSize >= 24 || (fontSize >= 18.66 && +fontWeight >= 700)
const minRatio = isLarge ? 3 : 4.5
check(fontSize > 0 && !isLarge, `22px non-gras = texte normal (seuil ${minRatio}:1, taille lue ${fontSize}px)`)

const stateBg = {}
for (const m of src.matchAll(/\.lc-detail-head\.s-(\w+)\{background:var\(--([\w-]+)\)\}/g)) stateBg[m[1]] = m[2]
check(['ok', 'mod', 'bad'].every(k => stateBg[k]), 'the three verdict states declare their background')

// ── Contraste calculé pour chaque état rendu ────────────────────────────────
const fgHex = colorVar && vars[colorVar[1].toLowerCase()]
const fg = fgHex && hexToRgb(fgHex)
check(!!fg, `text color resolves to hex (${colorVar ? colorVar[1] : '?'} = ${fgHex || '?'})`)
for (const [state, varName] of Object.entries(stateBg)) {
  const bgHex = vars[varName.toLowerCase()]
  const bg = bgHex && hexToRgb(bgHex)
  if (!fg || !bg) { check(false, `s-${state}: colors resolve (${varName} = ${bgHex || '?'})`); continue }
  const ratio = contrast(fg, bg)
  check(ratio >= minRatio, `s-${state}: ${fgHex} on ${bgHex} = ${ratio.toFixed(2)}:1 >= ${minRatio}:1`)
}

console.log('\nLC_DETAIL_HEAD_CONTRAST_TESTS', failures === 0 ? 'PASS' : 'FAIL')
process.exit(failures ? 1 : 0)
