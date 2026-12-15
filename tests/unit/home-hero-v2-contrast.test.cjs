#!/usr/bin/env node
'use strict'
// Gardien de contraste des rangées de plages du hero HomeHeroV2 (.hh-rail-card).
// Mesuré réel (Chromium 390x844, styles calculés, 2026-12-14) avant correction :
//   · puce « Propre » blanc sur #22C55E                          → 2.28:1
//   · ligne afai/score #1EC8B0 sur fond clair                    → 2.11:1
//   · puces « Modéré » (3.61) et « À éviter » (3.70) échouaient aussi
// Seuil WCAG AA texte normal = 4,5:1 (les puces sont 10-11 px). Après
// correction : encre #0D0D0D sur les trois fonds de statut (8.53 / 5.39 /
// 5.25) et teal encre #00786C pour afai/score (5.45 sur blanc).
// Ce fichier verrouille le CONTRASTE CALCULÉ, pas une couleur littérale :
// remettre du blanc (ou un teal clair) sous le seuil échoue ici.
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(ROOT, 'src', 'HomeHeroV2.jsx'), 'utf8')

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

// ── Constantes du composant (le CSS est un template literal) ─────────────────
const ink = (/const INK = "(#[0-9a-f]{6})"/i.exec(src) || [])[1]
check(!!ink, `INK resolves (${ink || '?'})`)
const paper = (/const PAPER = "(#[0-9a-f]{6})"/i.exec(src) || [])[1]

// Résout une valeur CSS : hex littéral ou interpolation ${INK} / ${PAPER}.
const resolve = v => {
  if (!v) return null
  let out = v.trim()
  out = out.replace(/\$\{INK\}/g, ink || '').replace(/\$\{PAPER\}/g, paper || '')
  return hexToRgb(out)
}

// ── Puces de statut : texte sur fond plein ───────────────────────────────────
const COLOR = '(\\$\\{[A-Z]+\\}|#[0-9a-f]{6})'
for (const state of ['clean', 'moderate', 'avoid']) {
  const m = new RegExp(`\\.hh-rail-card \\.chip\\.${state}\\{background:(#[0-9a-f]{6});color:${COLOR}\\}`, 'i').exec(src)
  check(!!m, `.chip.${state} declares background + color`)
  if (!m) continue
  const bg = hexToRgb(m[1])
  const fg = resolve(m[2])
  check(!!fg, `.chip.${state} text color resolves (${m[2]})`)
  if (!bg || !fg) continue
  const ratio = contrast(fg, bg)
  check(ratio >= 4.5, `.chip.${state}: ${m[2]} on ${m[1]} = ${ratio.toFixed(2)}:1 >= 4.5:1`)
}

// ── Ligne afai/score : texte fin 10 px sur fond de carte clair ───────────────
const metaRule = new RegExp(`\\.hh-rail-card \\.meta b\\{color:${COLOR}\\}`, 'i').exec(src)
check(!!metaRule, '.meta b declares its color')
const metaFg = metaRule && resolve(metaRule[1])
check(!!metaFg, `.meta b color resolves (${metaRule ? metaRule[1] : '?'})`)
for (const [name, bgHex] of [['blanc de carte', '#FFFFFF'], ['paper', paper]]) {
  const bg = bgHex && hexToRgb(bgHex)
  if (!metaFg || !bg) { check(false, `meta b: background ${name} resolves (${bgHex || '?'})`); continue }
  const ratio = contrast(metaFg, bg)
  check(ratio >= 4.5, `meta b on ${name} (${bgHex}) = ${ratio.toFixed(2)}:1 >= 4.5:1`)
}

// ── Puce du verdict AHA (.hh-now-chip) : texte sur fond de statut ────────────
// Mesuré 2026-12-16 : blanc sur #22C55E = 2,28:1 (échec AA). L'encre passe.
const nowChipFgM = new RegExp(`\\.hh-now-chip\\{[^}]*color:${COLOR}`, 'i').exec(src)
check(!!nowChipFgM, '.hh-now-chip declares its text color')
const nowChipFg = nowChipFgM && resolve(nowChipFgM[1])
check(!!nowChipFg, `.hh-now-chip text color resolves (${nowChipFgM ? nowChipFgM[1] : '?'})`)
for (const state of ['clean', 'moderate', 'avoid']) {
  const m = new RegExp(`\\.hh-now-chip\\.${state}\\{background:(#[0-9a-f]{6})\\}`, 'i').exec(src)
  check(!!m, `.hh-now-chip.${state} declares its background`)
  if (!m || !nowChipFg) continue
  const bg = hexToRgb(m[1])
  const ratio = contrast(nowChipFg, bg)
  check(ratio >= 4.5, `.hh-now-chip.${state}: ${nowChipFgM[1]} on ${m[1]} = ${ratio.toFixed(2)}:1 >= 4.5:1`)
}

// ── Badge N°1 du rail : l'or sur papier échouait (1,52:1) ────────────────────
const n1M = new RegExp(`\\.hh-rail-title \\.n1\\{color:${COLOR};background:(#[0-9a-f]{6})`, 'i').exec(src)
check(!!n1M, '.n1 declares text color + background')
if (n1M) {
  const fg = resolve(n1M[1]), bg = hexToRgb(n1M[2])
  if (fg && bg) {
    const ratio = contrast(fg, bg)
    check(ratio >= 4.5, `.n1: ${n1M[1]} on ${n1M[2]} = ${ratio.toFixed(2)}:1 >= 4.5:1`)
  } else check(false, '.n1 colors resolve')
}

// ── Garde-fou : le seuil n'est pas vide (l'ancien blanc échouait) ────────────
const grn = hexToRgb('#22C55E')
check(contrast([255, 255, 255], grn) < 4.5, `sanity: white on #22C55E would fail (${contrast([255, 255, 255], grn).toFixed(2)}:1)`)

console.log('\nHOME_HERO_V2_CONTRAST_TESTS', failures === 0 ? 'PASS' : 'FAIL')
process.exit(failures ? 1 : 0)
