#!/usr/bin/env node
'use strict'

/**
 * apropos-footer-contrast.test.cjs — le footer de /a-propos/ doit rester lisible.
 *
 * DÉFAUT MESURÉ (2026-12-16, sonde contraste DOM 390x844, fonds solides only) :
 * `.footer` avait `background:var(--sg-bg-d)` = crème #F7F5EF alors que TOUT son
 * contenu est écrit pour un fond sombre (liens or #FFC72C, texte
 * rgba(255,255,255,.5-.72)) → 1,04 à 1,43:1, illisible. La section CTA juste
 * au-dessus est sombre (`--sg-night`) : le footer devait en être la continuité.
 *
 * Correctif : `background:var(--sg-night)` + couleur de base lisible sur sombre.
 * Le test recalcule les ratios WCAG réels depuis le HTML/CSS publiés
 * (mutation-testé : revenir à --sg-bg-d échoue).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const page = fs.readFileSync(path.join(root, 'public', 'a-propos', 'index.html'), 'utf8')
const tokens = fs.readFileSync(path.join(root, 'public', 'a-propos', 'colors_and_type.css'), 'utf8')
const light = tokens.slice(0, tokens.indexOf('html.theme-dark'))

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const resolve = (name) => {
  const m = new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})`).exec(light)
  assert.ok(m, `token ${name} introuvable`)
  return m[1]
}
const lum = (rgb) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
}
const blend = (fg, a, bg) => fg.map((c, i) => c * a + bg[i] * (1 - a))
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)

// ── 1. Le footer et le CTA au-dessus partagent le même fond sombre ──────────
const footerRule = /\.footer\{([^}]*)\}/.exec(page)
assert.ok(footerRule, 'règle .footer introuvable')
const footerBgTok = /background:var\((--sg-[a-z-]+)\)/.exec(footerRule[1])
assert.ok(footerBgTok, '.footer doit déclarer un background en token')
const ctaBgTok = /\.cta-sec\{[^}]*background:var\((--sg-[a-z-]+)\)/.exec(page)
assert.ok(ctaBgTok, '.cta-sec doit déclarer son background en token')
assert.equal(footerBgTok[1], ctaBgTok[1], 'le footer doit continuer le fond du CTA (cohérence de design)')

const bgHex = resolve(footerBgTok[1])
const bg = hex(bgHex)
assert.ok(lum(bg) < 0.05, `le footer doit rester sombre (reçu ${bgHex}, luminance ${lum(bg).toFixed(3)})`)

// ── 2. Chaque couleur de texte du footer passe AA sur ce fond ───────────────
const footerBlock = page.slice(page.indexOf('<footer'), page.indexOf('</footer>') + '</footer>'.length)
const colors = new Set()
for (const m of footerBlock.matchAll(/color:(#[0-9a-fA-F]{6}|rgba\(255,255,255,([\d.]+)\))/g)) colors.add(m[0].slice(6))
assert.ok(colors.size >= 4, 'couleurs de texte attendues dans le footer (trouvées : ' + [...colors].join(', ') + ')')
for (const c of colors) {
  let fg, label = c
  if (c.startsWith('#')) fg = hex(c)
  else {
    const a = Number(/rgba\(255,255,255,([\d.]+)\)/.exec(c)[1])
    fg = blend([255, 255, 255], a, bg)
    label = `blanc ${Math.round(a * 100)} %`
  }
  const cr = contrast(fg, bg)
  assert.ok(cr >= 4.5, `texte du footer ${label} sur ${bgHex} = ${cr.toFixed(2)}:1 < 4,5:1 (AA)`)
}

console.log('OK : footer /a-propos/ sombre et continuité du CTA, toutes ses couleurs de texte >= 4,5:1')

// ── 3. Fenêtre de période des stats réelles : AA sur la carte sombre ───────
// DÉFAUT MESURÉ : rgba(255,255,255,.45) sur #10231E = 4,36:1 à 11 px.
const statsBgHex = /\.real-stats \{[^}]*background:\s*(#[0-9a-fA-F]{6})/.exec(page)[1]
const statsBg = hex(statsBgHex)
const winAlpha = Number(/\.real-stats-window \{[^}]*color: rgba\(255,255,255,([\d.]+)\)/.exec(page)[1])
const winFg = blend([255, 255, 255], winAlpha, statsBg)
const winCr = contrast(winFg, statsBg)
assert.ok(winCr >= 4.5, `.real-stats-window blanc ${Math.round(winAlpha * 100)} % sur ${statsBgHex} = ${winCr.toFixed(2)}:1 < 4,5:1`)
console.log('OK : période des stats réelles >= 4,5:1 sur la carte sombre')
