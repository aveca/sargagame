#!/usr/bin/env node
'use strict'
// Gardien de contraste du badge de puissance `.lc-pow b` (La Chasse, carte TCG).
// Mesure réelle (Playwright iPhone 12 + payload sargassum.json réel re-daté par
// interception, 2026-12-11) avant correction :
//   blanc #fff sur vert --grn #27c46b → 2.28:1 calculé, 2.23:1 mesuré au pixel.
// Seuil WCAG AA texte normal = 4,5:1. Après correction : encre --ink plein pot
// (8.51 sur vert, 8.29 sur orange, 4.55 sur rouge).
// Ce fichier verrouille le CONTRASTE CALCULÉ (pas une couleur littérale), opacités
// effectives comprises : remettre du blanc ou ré-atténuer le badge échoue ici.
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
  const m = /^#([0-9a-f]{6})$/i.exec((h || '').trim())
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
const blend = (fg, bg, a) => fg.map((v, i) => v * a + bg[i] * (1 - a))
const opacityOf = css => {
  const m = /(?:^|[;{])\s*opacity:\s*([\d.]+)/.exec(css || '')
  return m ? +m[1] : null
}

// ── Palette du module (.lc-root) ─────────────────────────────────────────────
const rootRule = /\.lc-root\{([^}]*)\}/.exec(src)
check(!!rootRule, '.lc-root palette is locatable')
const vars = {}
if (rootRule) for (const m of rootRule[1].matchAll(/--([\w-]+):(#[0-9a-f]{6})/gi)) vars[m[1].toLowerCase()] = m[2]

// ── Règle du badge : couleur de texte et opacités ────────────────────────────
const powRule = /(?:^|\n)\.lc-pow\{([^}]*)\}/.exec(src)
check(!!powRule, '.lc-pow rule is locatable')
const bRule = /\.lc-pow b\{([^}]*)\}/.exec(src)
check(!!bRule, '.lc-pow b rule is locatable')

const colorVar = bRule && /color:var\(--([\w-]+)\)/.exec(bRule[1])
check(!!colorVar, '.lc-pow b color comes from a palette variable')
const fgHex = colorVar && vars[colorVar[1].toLowerCase()]
const fg = fgHex && hexToRgb(fgHex)
check(!!fg, `text color resolves to hex (${colorVar ? colorVar[1] : '?'} = ${fgHex || '?'})`)

const powOpacity = opacityOf(powRule && powRule[1])
const bOpacity = opacityOf(bRule && bRule[1])
check((powOpacity == null ? 1 : powOpacity) === 1, `.lc-pow has no text attenuation (opacity ${powOpacity == null ? 'default 1' : powOpacity})`)
check((bOpacity == null ? 1 : bOpacity) === 1, `.lc-pow b has no text attenuation (opacity ${bOpacity == null ? 'default 1' : bOpacity})`)
const effectiveOpacity = (powOpacity == null ? 1 : powOpacity) * (bOpacity == null ? 1 : bOpacity)

// ── Fonds de statut du badge ─────────────────────────────────────────────────
const stateBg = {}
for (const m of src.matchAll(/\.lc-pow\.s-(\w+) b\{background:var\(--([\w-]+)\)\}/g)) stateBg[m[1]] = m[2]
check(['ok', 'mod', 'bad'].every(k => stateBg[k]), 'the three status states declare their background')

// ── Contraste du texte pour chaque état rendu ───────────────────────────────
for (const [state, varName] of Object.entries(stateBg)) {
  const bgHex = vars[varName.toLowerCase()]
  const bg = bgHex && hexToRgb(bgHex)
  if (!fg || !bg) { check(false, `s-${state}: colors resolve (${varName} = ${bgHex || '?'})`); continue }
  const ratio = contrast(fg, bg)
  check(ratio >= 4.5, `s-${state}: ${fgHex} on ${bgHex} = ${ratio.toFixed(2)}:1 >= 4.5:1`)
  const effRatio = contrast(blend(fg, bg, effectiveOpacity), bg)
  check(effRatio >= 4.5, `s-${state}: effective opacity ${effectiveOpacity} = ${effRatio.toFixed(2)}:1 >= 4.5:1`)
}

if (failures) {
  console.error(`\n${failures} contraste(s) de badge en échec`)
  process.exit(1)
}
console.log('\nlc-pow badge contrast OK')
