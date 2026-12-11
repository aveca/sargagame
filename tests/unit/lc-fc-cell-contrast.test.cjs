#!/usr/bin/env node
'use strict'
// Gardien de contraste du strip « 7 prochains jours » de la fiche plage (.lc-fc-cell).
// Mesure réelle (Playwright iPhone 12 + échantillonnage pixel, 2026-12-11) avant correction :
//   · J0 libellé « AUJ » 9 px, blanc opacité .8 sur vert --grn          → 1.92:1
//   · J0 score 14 px, blanc sur vert --grn                              → 2.28:1
//   · jours premium/horizon, blanc sur vert (cellule .82)               → 2.00:1
//   · aperçu horizon gratuit (cellule .62), encre sur pastel            → 3.06 à 4.14:1
// Seuil WCAG AA texte normal = 4,5:1. Après correction : encre --ink plein pot
// (8.51 vert, 8.29 orange, 4.55 rouge).
// Ce fichier verrouille le CONTRASTE CALCULÉ (pas une couleur littérale), opacités
// effectives comprises : ré-atténuer le texte sous le seuil échoue ici.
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
  const m = /opacity:\s*([\d.]+)/.exec(css || '')
  return m ? +m[1] : null
}

// ── Palette du module (.lc-root) ─────────────────────────────────────────────
const rootRule = /\.lc-root\{([^}]*)\}/.exec(src)
check(!!rootRule, '.lc-root palette is locatable')
const vars = {}
if (rootRule) for (const m of rootRule[1].matchAll(/--([\w-]+):(#[0-9a-f]{6})/gi)) vars[m[1].toLowerCase()] = m[2]
const paper = vars.paper && hexToRgb(vars.paper)
check(!!paper, `--paper resolves (${vars.paper || '?'})`)

// ── Règle du J0 : couleur de texte et fonds de statut ───────────────────────
const nowRule = /\.lc-fc-cell\.now\{([^}]*)\}/.exec(src)
check(!!nowRule, '.lc-fc-cell.now rule is locatable')
const colorVar = nowRule && /color:var\(--([\w-]+)\)/.exec(nowRule[1])
check(!!colorVar, '.lc-fc-cell.now color comes from a palette variable')
const fgHex = colorVar && vars[colorVar[1].toLowerCase()]
const fg = fgHex && hexToRgb(fgHex)
check(!!fg, `text color resolves to hex (${colorVar ? colorVar[1] : '?'} = ${fgHex || '?'})`)

const stateBg = {}
for (const m of src.matchAll(/\.lc-fc-cell\.now\.s-(\w+)\{background:var\(--([\w-]+)\)\}/g)) stateBg[m[1]] = m[2]
check(['ok', 'mod', 'bad'].every(k => stateBg[k]), 'the three status states declare their background')

// ── Opacités effectives : rien ne doit ré-atténuer le texte des cellules ────
const dayOverride = opacityOf((/\.lc-fc-cell\.now \.lc-fc-day[^{}]*\{([^}]*)\}/.exec(src) || [])[1])
const dotOverride = opacityOf((/\.lc-fc-cell\.now \.lc-fc-dot[^{}]*\{([^}]*)\}/.exec(src) || [])[1])
const farOpacity = opacityOf((/\.lc-fc-cell\.now\.far\{([^}]*)\}/.exec(src) || [])[1])
const estimatedOpacity = opacityOf((/\.lc-fc-cell\.estimated\{([^}]*)\}/.exec(src) || [])[1])
const estimatedDotOpacity = opacityOf((/\.lc-fc-cell\.estimated \.lc-fc-dot\{([^}]*)\}/.exec(src) || [])[1])
const teaserFarOpacity = opacityOf((/\.lc-fc-cell\.teaser\.far\{([^}]*)\}/.exec(src) || [])[1])
const defaultDayOpacity = opacityOf((/\.lc-fc-day\{([^}]*)\}/.exec(src) || [])[1])
const teaserDotOpacity = opacityOf((/\.lc-fc-cell\.teaser \.lc-fc-dot\{([^}]*)\}/.exec(src) || [])[1])
const confOpacity = opacityOf((/\.lc-fc-conf\{([^}]*)\}/.exec(src) || [])[1])

check(dayOverride === 1, `day label in J0 cells is full opacity (override ${dayOverride}, default ${defaultDayOpacity})`)
check(dotOverride === 1, `score in J0 cells is full opacity (override ${dotOverride})`)
check(farOpacity === 1, `horizon cells keep full opacity (${farOpacity})`)
check(estimatedOpacity === 1, `estimated cells keep full opacity (${estimatedOpacity})`)
check(estimatedDotOpacity === 1, `estimated score keeps full opacity (${estimatedDotOpacity})`)
check(teaserFarOpacity === 1, `horizon teaser cells keep full opacity (${teaserFarOpacity})`)

// ── Contraste J0 pour chaque état rendu ──────────────────────────────────────
for (const [state, varName] of Object.entries(stateBg)) {
  const bgHex = vars[varName.toLowerCase()]
  const bg = bgHex && hexToRgb(bgHex)
  if (!fg || !bg) { check(false, `s-${state}: colors resolve (${varName} = ${bgHex || '?'})`); continue }
  const ratio = contrast(fg, bg)
  check(ratio >= 4.5, `s-${state}: ${fgHex} on ${bgHex} = ${ratio.toFixed(2)}:1 >= 4.5:1`)
  const dayRatio = contrast(blend(fg, bg, dayOverride == null ? defaultDayOpacity : dayOverride), bg)
  check(dayRatio >= 4.5, `s-${state}: day label (opacity ${dayOverride}) = ${dayRatio.toFixed(2)}:1 >= 4.5:1`)
}

// ── Cellules atténuées (.far / .estimated) : opacité de cellule comprise ────
for (const [state, varName] of Object.entries(stateBg)) {
  const bgHex = vars[varName.toLowerCase()]
  const bg = bgHex && hexToRgb(bgHex)
  if (!fg || !bg || !paper) continue
  for (const [name, cellOpacity] of [['far', farOpacity], ['estimated', estimatedOpacity]]) {
    const effBg = blend(bg, paper, cellOpacity)
    const effFg = blend(fg, paper, cellOpacity)
    const ratio = contrast(effFg, effBg)
    check(ratio >= 4.5, `s-${state} ${name}: effective ${ratio.toFixed(2)}:1 >= 4.5:1 (cell opacity ${cellOpacity})`)
  }
}

// ── Aperçu horizon gratuit (.teaser.far) : fonds pastel + opacités enfants ──
const teaserBg = {}
for (const m of src.matchAll(/\.lc-fc-cell\.teaser\.s-(\w+)\{background:(#[0-9a-f]{6})\}/gi)) teaserBg[m[1]] = m[2]
check(['ok', 'mod', 'bad'].every(k => teaserBg[k]), 'the three teaser states declare their background')
for (const [state, bgHex] of Object.entries(teaserBg)) {
  const bg = hexToRgb(bgHex)
  if (!fg || !bg || !paper) continue
  const effBg = blend(bg, paper, teaserFarOpacity)
  for (const [name, childOpacity] of [['day', defaultDayOpacity], ['dot', teaserDotOpacity], ['conf', confOpacity]]) {
    const effFg = blend(blend(fg, bg, childOpacity), paper, teaserFarOpacity)
    const ratio = contrast(effFg, effBg)
    check(ratio >= 4.5, `teaser s-${state} ${name}: effective ${ratio.toFixed(2)}:1 >= 4.5:1 (child ${childOpacity}, cell ${teaserFarOpacity})`)
  }
}

// ── Garde-fou : le seuil n'est pas vide (l'ancien blanc échouait) ────────────
const grn = vars.grn && hexToRgb(vars.grn)
if (grn) check(contrast([255, 255, 255], grn) < 4.5, `sanity: white on ${vars.grn} would fail (${contrast([255, 255, 255], grn).toFixed(2)}:1)`)

console.log('\nLC_FC_CELL_CONTRAST_TESTS', failures === 0 ? 'PASS' : 'FAIL')
process.exit(failures ? 1 : 0)
