#!/usr/bin/env node
'use strict'

/**
 * oi-design-system.test.cjs — verrou du design system partagé Ocean Intelligence.
 *
 * Contrat verrouillé (mutation-testé, cf. PR) :
 *  1. SOURCE UNIQUE : un seul fichier de tokens, consommé par main.jsx, aucune
 *     copie de palette ailleurs dans src/.
 *  2. THÈMES : sombre par défaut sur :root, clair via [data-oi-theme="light"],
 *     parité des tokens de couleur entre les deux.
 *  3. CONTRASTES WCAG AA calculés sur les vraies valeurs des tokens
 *     (texte ≥ 4,5:1, UI/bordures/focus ≥ 3:1), dans les deux thèmes.
 *  4. COHÉRENCE : aucun var() non défini, aucune couleur brute hors tokens,
 *     rayon/ombre/police toujours via tokens, tout scopé sous .oi.
 *  5. RESPONSIVE : 390 / 768 / 920+ (références 390×844, 768×1024, 1440×900),
 *     cibles tactiles ≥ 44 px, reduced-motion neutralisé.
 *  6. PÉRIMÈTRE : le design system ne touche jamais au paywall ni au paiement.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const DS_DIR = path.join(root, 'src', 'design-system')
const CSS_PATH = path.join(DS_DIR, 'ocean-intelligence.css')
const css = fs.readFileSync(CSS_PATH, 'utf8')

// ── Parsing CSS minimal (règles + media, sans dépendance) ────────────────────
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')

function parseRules(source, media = null, out = []) {
  const text = source
  let i = 0
  while (i < text.length) {
    const open = text.indexOf('{', i)
    if (open === -1) break
    const prelude = text.slice(i, open).trim()
    let depth = 1
    let j = open + 1
    while (j < text.length && depth > 0) {
      if (text[j] === '{') depth++
      else if (text[j] === '}') depth--
      j++
    }
    const body = text.slice(open + 1, j - 1)
    if (/^@(media|supports)/.test(prelude)) parseRules(body, prelude, out)
    else if (/^@keyframes/.test(prelude)) { /* ignoré */ }
    else out.push({ selector: prelude, body, media })
    i = j
  }
  return out
}

function parseDecls(body) {
  return body.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const k = d.indexOf(':')
    return { prop: d.slice(0, k).trim(), value: d.slice(k + 1).trim() }
  })
}

const rules = parseRules(stripComments(css))
const tokenRule = (selector) => rules.find((r) => r.selector === selector)
const dark = tokenRule(':root')
const light = tokenRule(':root[data-oi-theme="light"]')
assert.ok(dark, 'bloc :root (tokens sombres par défaut) introuvable')
assert.ok(light, 'bloc :root[data-oi-theme="light"] introuvable')

function tokensOf(rule) {
  const out = {}
  for (const { prop, value } of parseDecls(rule.body)) {
    if (prop.startsWith('--oi-')) out[prop.slice('--oi-'.length)] = value
  }
  return out
}
const D = tokensOf(dark)
const L = tokensOf(light)

// ── 1. SOURCE UNIQUE ────────────────────────────────────────────────────────
const mainSrc = fs.readFileSync(path.join(root, 'src', 'main.jsx'), 'utf8')
const imports = mainSrc.split('\n').filter((l) => /^import\s/.test(l) && l.includes('design-system/ocean-intelligence.css'))
assert.equal(imports.length, 1, 'main.jsx doit importer le design system exactement une fois')

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}
const srcFiles = walk(path.join(root, 'src'))
for (const file of srcFiles) {
  if (file === CSS_PATH) continue
  const text = fs.readFileSync(file, 'utf8')
  const tokenDef = /--oi-[a-z0-9-]+\s*:/.exec(text)
  assert.ok(!tokenDef, `token --oi-* dupliqué hors du fichier partagé : ${path.relative(root, file)} (${tokenDef && tokenDef[0]})`)
}
// Aucune copie des tokens : tout `--oi-*` hors du fichier partagé est refusé
// (les couleurs historiques de l'app restent dans leurs fichiers legacy, la
// migration les remplacera écran par écran).

// ── 2. THÈMES & PARITÉ ─────────────────────────────────────────────────────
const isColorToken = (name) => /^(bg|bg-deep|surface|surface-2|surface-3|glass|overlay|line|line-strong|control-line|ink|ink-2|ink-3|ink-invert|accent|accent-2|accent-dim|action|action-2|on-action|gold|gold-deep|gold-bg|gold-soft|gold-ink|ok|ok-bg|ok-line|warn|warn-bg|warn-line|bad|bad-bg|bad-line|dated|dated-bg|dated-line|focus|shadow-1|shadow-2|glow|glow-gold)$/.test(name)

for (const name of Object.keys(L)) {
  assert.ok(name in D, `token clair orphelin (absent du sombre) : --oi-${name}`)
}
for (const name of Object.keys(D)) {
  if (isColorToken(name)) assert.ok(name in L, `token de couleur non surchargé en clair : --oi-${name}`)
}
// Le thème clair n'est jamais le défaut : il exige l'attribut.
assert.ok(!/:root\s*\{[^}]*--oi-bg:\s*#FAF8F1/i.test(stripComments(css)), 'le clair ne doit pas être le défaut')
// color-scheme natif par thème, scopé à .oi (jamais global).
assert.ok(/\.oi\s*\{[^}]*color-scheme:\s*dark/.test(css), 'color-scheme dark attendu sur .oi')
assert.ok(/:root\[data-oi-theme="light"\]\s+\.oi\s*\{\s*color-scheme:\s*light/.test(css), 'color-scheme light attendu sur .oi en thème clair')

// ── 3. CONTRASTES WCAG AA (calculés) ───────────────────────────────────────
function parseColor(v) {
  v = String(v).trim()
  let m = /^#([0-9a-f]{6})$/i.exec(v)
  if (m) { const n = parseInt(m[1], 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 } }
  m = /^#([0-9a-f]{3})$/i.exec(v)
  if (m) { const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16)); return { r, g, b, a: 1 } }
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(v)
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] }
  return null
}
const lum = ({ r, g, b }) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)

function resolveToken(tokens, name, base = 'surface') {
  const c = parseColor(tokens[name])
  assert.ok(c, `token --oi-${name} introuvable ou non couleur (reçu : ${tokens[name]})`)
  if (c.a >= 1) return c
  const b = parseColor(tokens[base])
  assert.ok(b && b.a >= 1, `fond de référence --oi-${base} doit être opaque`)
  return { r: c.r * c.a + b.r * (1 - c.a), g: c.g * c.a + b.g * (1 - c.a), b: c.b * c.a + b.b * (1 - c.a), a: 1 }
}

// [texte, fond, seuil] — paires réelles des composants (AA : 4,5 texte, 3 UI).
const PAIRS = [
  ['ink', 'surface', 4.5], ['ink', 'bg', 4.5],
  ['ink-2', 'surface', 4.5], ['ink-2', 'bg', 4.5],
  ['ink-3', 'surface', 4.5], ['ink-3', 'bg', 4.5], ['ink-3', 'surface-2', 4.5],
  ['accent', 'surface', 4.5], ['accent', 'bg', 4.5],
  ['on-action', 'action', 4.5],
  ['gold-ink', 'gold-bg', 4.5],
  ['ink-invert', 'accent', 4.5],
  ['ok', 'surface', 4.5], ['warn', 'surface', 4.5], ['bad', 'surface', 4.5], ['dated', 'surface', 4.5],
  ['ok', 'ok-bg', 4.5], ['warn', 'warn-bg', 4.5], ['bad', 'bad-bg', 4.5], ['dated', 'dated-bg', 4.5],
  ['ink-2', 'accent-dim', 4.5], ['ink-2', 'dated-bg', 4.5], ['ink-2', 'bad-bg', 4.5], ['ink-2', 'gold-soft', 4.5],
  ['ink', 'dated-bg', 4.5], ['dated', 'dated-bg', 4.5],
  ['control-line', 'surface', 3], ['focus', 'bg', 3],
]

const contrastReport = []
for (const [themeName, tokens] of [['sombre', D], ['clair', L]]) {
  for (const [fg, bg, min] of PAIRS) {
    const cr = ratio(resolveToken(tokens, fg), resolveToken(tokens, bg))
    assert.ok(
      cr >= min,
      `[${themeName}] ${fg} sur ${bg} = ${cr.toFixed(2)}:1 < ${min}:1 (WCAG AA)`
    )
    contrastReport.push(`${themeName}:${fg}/${bg}=${cr.toFixed(2)}`)
  }
}

// ── 4. COHÉRENCE DES TOKENS ────────────────────────────────────────────────
const declared = new Set(Object.keys(D))
const COLOR_PROPS = /^(color|background|background-color|background-image|border|border-(top|right|bottom|left)|border-color|border-(top|right|bottom|left)-color|outline|outline-color|box-shadow|fill|stroke|text-decoration-color)$/
const RAW_COLOR = /(#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\()/i
const NAMED_COLOR = /\b(white|black|red|blue|green|yellow|orange|gray|grey|teal|navy|gold|ivory|sand|cream)\b/i
const rulesOutsideTokens = rules.filter((r) => r.selector !== ':root' && r.selector !== ':root[data-oi-theme="light"]')
assert.ok(rulesOutsideTokens.length > 40, 'règles de composants attendues')

for (const rule of rulesOutsideTokens) {
  const sel = rule.selector
  if (!/^\d+%$/.test(sel)) {
    assert.ok(
      /^\.oi\b/.test(sel) || /^:root\[data-oi-theme="light"\]\s+\.oi\b/.test(sel),
      `sélecteur non scopé sous .oi : ${sel}`
    )
  }
  for (const { prop, value } of parseDecls(rule.body)) {
    // var() toujours défini
    for (const m of value.matchAll(/var\(--oi-([a-z0-9-]+)/g)) {
      assert.ok(declared.has(m[1]), `var(--oi-${m[1]}) utilisé mais non défini (${sel})`)
    }
    if (COLOR_PROPS.test(prop)) {
      const stripped = value.replace(/var\(--oi-[a-z0-9-]+\)/g, '').replace(/var\(--sg-[a-z0-9-]+\)/g, '')
      assert.ok(!RAW_COLOR.test(stripped), `couleur brute hors tokens (${prop}: ${value}) dans ${sel}`)
      assert.ok(!NAMED_COLOR.test(stripped), `couleur nommée hors tokens (${prop}: ${value}) dans ${sel}`)
    }
    if (prop === 'border-radius') {
      assert.ok(/var\(--oi-r-/.test(value), `border-radius hors tokens (${value}) dans ${sel}`)
    }
    if (prop === 'box-shadow' && value !== 'none') {
      assert.ok(/var\(--oi-(shadow|glow)/.test(value), `box-shadow hors tokens (${value}) dans ${sel}`)
    }
    if (prop === 'font-family') {
      assert.ok(/var\(--oi-font-/.test(value), `font-family hors tokens (${value}) dans ${sel}`)
    }
    if (prop === 'z-index') {
      assert.ok(/var\(--oi-z-/.test(value), `z-index nu (${value}) dans ${sel}`)
    }
    if (prop === '!important' || /!important/.test(value)) {
      assert.ok(/prefers-reduced-motion/.test(rule.media || ''), `!important interdit hors reduced-motion (${sel})`)
    }
  }
}

// ── 5. RESPONSIVE & ACCESSIBILITÉ ──────────────────────────────────────────
const medias = rules.filter((r) => r.media).map((r) => r.media)
assert.ok(medias.some((m) => /min-width:\s*768px/.test(m)), 'breakpoint tablette 768 px manquant')
assert.ok(medias.some((m) => /min-width:\s*920px/.test(m)), 'breakpoint desktop 920 px manquant')
assert.ok(medias.some((m) => /prefers-reduced-motion/.test(m)), 'bloc reduced-motion manquant')

const desktopRules = rules.filter((r) => r.media && /min-width:\s*920px/.test(r.media))
assert.ok(desktopRules.some((r) => r.selector === '.oi-tabbar' && /display:\s*none/.test(r.body)), 'la tabbar mobile doit disparaître en desktop')
assert.ok(desktopRules.some((r) => r.selector === '.oi-page' && /--oi-gutter-lg/.test(r.body)), 'la gouttière desktop doit venir de --oi-gutter-lg')
assert.ok(desktopRules.some((r) => r.selector === '.oi-modal' && /max-width/.test(r.body)), 'la modale doit être bornée en desktop')
const pageBase = rules.find((r) => r.selector === '.oi-page' && !r.media)
assert.ok(pageBase && /padding:[^;]*var\(--oi-gutter\)/.test(pageBase.body), 'la gouttière mobile doit venir de --oi-gutter')

assert.equal(D['target'], '48px', '--oi-target doit valoir 48 px (cible tactile, refonte zéro 2026-12-23)')
for (const rule of rulesOutsideTokens) {
  if (!/oi-(btn|tab|icon-btn|input|search|region-switch|segmented|modal__close|field)/.test(rule.selector)) continue
  for (const { prop, value } of parseDecls(rule.body)) {
    if (prop !== 'min-height') continue
    const tok = /var\(--oi-(target|ctl-h|input-h)\)/.exec(value)
    const px = /^(\d+)px$/.exec(value)
    const ok = tok || (px && Number(px[1]) >= 44)
    assert.ok(ok, `cible tactile < 44 px ou hors tokens (${value}) dans ${rule.selector}`)
  }
}
// reduced-motion neutralise animations et transitions.
const rm = rules.filter((r) => r.media && /prefers-reduced-motion/.test(r.media))
assert.ok(rm.some((r) => /animation-duration/.test(r.body) && /transition-duration/.test(r.body)), 'reduced-motion doit neutraliser durées d\'animation et de transition')

// ── 6. PÉRIMÈTRE : jamais le paywall ni le paiement ───────────────────────
const FORBIDDEN = ['sg-modal-panel', 'mollie', 'stripe', 'paypal', 'checkout', 'webhook', 'grant', 'price', 'prix', '€', 'PremiumModal']
for (const word of FORBIDDEN) {
  assert.ok(!css.toLowerCase().includes(word.toLowerCase()), `le design system ne doit pas référencer « ${word} » (périmètre paywall/paiement)`)
}
// La modale de démonstration n'est pas le paywall : aucun sélecteur du tunnel.
assert.ok(!/\.sg-/.test(css), 'aucune classe sg-* de l\'app ne doit être repeinte par le design system')

// ── 7. APERÇU QA ──────────────────────────────────────────────────────────
const preview = fs.readFileSync(path.join(root, 'design', 'oi-preview.html'), 'utf8')
assert.ok(preview.includes('/src/design-system/ocean-intelligence.css'), 'l\'aperçu doit consommer le CSS partagé')
assert.ok(!/--oi-[a-z0-9-]+\s*:/.test(preview), 'l\'aperçu ne doit pas redéfinir de tokens (pas de duplication)')
for (const family of ['oi-btn', 'oi-card', 'oi-pill', 'oi-alert', 'oi-skeleton', 'oi-modal', 'oi-tabbar', 'oi-search']) {
  assert.ok(preview.includes(family), `l'aperçu doit montrer ${family}`)
}

console.log('OK — Ocean Intelligence design system (source unique, 2 thèmes, ' + contrastReport.length + ' paires AA, tokens verrouillés)')
