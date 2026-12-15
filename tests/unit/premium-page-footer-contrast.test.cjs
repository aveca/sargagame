#!/usr/bin/env node
'use strict'

/**
 * premium-page-footer-contrast.test.cjs
 *
 * DÉFAUT RÉEL (page /premium/ générée par scripts/lib/premium-page.cjs,
 * livrée aux 6 régions par prepare-ftp → writeCommercialPages) :
 *   le footer posait `color:var(--accent)` (#00786C) sur le fond de page
 *   sombre --bg (#0b1015) → contraste mesuré 3,55:1 < 4,5:1 (WCAG 2.x AA,
 *   texte normal 13,6 px). Les deux liens du footer (« Offres et tarifs »,
 *   « Retour à la carte ») étaient sous le seuil.
 *
 * MIGRATION OCEAN INTELLIGENCE (D6) : la page consomme désormais les tokens du
 * design system (thème Light des surfaces commerciales). La source de vérité
 * des couleurs n'est plus un bloc :root local mais
 * src/design-system/ocean-intelligence.css ; le contrat, lui, ne change pas.
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. tout lien du footer déclare sa couleur en var(--oi-*) et le token
 *      résolu donne un contraste ≥ 4,5:1 contre --oi-bg (seuil AA texte) ;
 *   2. le texte du footer lui-même reste ≥ 4,5:1 contre --oi-bg ;
 *   3. le footer garde ses deux liens (sanity : le test ne passe pas parce
 *      que le footer aurait disparu).
 *
 * MUTATION (rouge attendu) : remplacer un lien par var(--oi-line) → échec.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']
const readRegion = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', `${id}.json`), 'utf8'))

// ── Tokens du design system (source unique) ─────────────────────────────────
const OI_CSS = fs.readFileSync(path.join(ROOT, 'src', 'design-system', 'ocean-intelligence.css'), 'utf8')

function parseTokenBlock(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(OI_CSS)
  assert.ok(m, `bloc de tokens ${selector} introuvable dans ocean-intelligence.css`)
  const vars = {}
  for (const decl of m[1].split(';')) {
    const d = /^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/.exec(decl)
    if (d) vars[d[1]] = d[2]
  }
  return vars
}

const DARK = parseTokenBlock(':root')
const LIGHT = parseTokenBlock(':root[data-oi-theme="light"]')

function resolveToken(name, theme) {
  const table = theme === 'light' ? LIGHT : DARK
  const value = table[name] || DARK[name]
  assert.ok(value, `token ${name} absent du design system`)
  const ref = /^var\((--[\w-]+)\)$/.exec(value.trim())
  return ref ? resolveToken(ref[1], theme) : value.trim()
}

function parseHex(color) {
  const m = /^#([0-9a-f]{6})$/i.exec(color)
  assert.ok(m, `couleur hex attendue, reçu : ${color}`)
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

let linksChecked = 0
for (const id of REGIONS) {
  const html = buildPage(readRegion(id))
  // Les surfaces commerciales servent le thème Light du design system.
  assert.match(html, /<html[^>]*data-oi-theme="light"/, `${id} : la page commerciale doit servir le thème Light`)
  const bg = parseHex(resolveToken('--oi-bg', 'light'))

  const footer = /<footer[^>]*>([\s\S]*?)<\/footer>/.exec(html)
  assert.ok(footer, `${id} : le footer doit exister`)
  const anchors = [...footer[1].matchAll(/<a\b[^>]*style="([^"]*)"/g)]
  assert.equal(anchors.length, 2, `${id} : le footer garde ses deux liens`)

  for (const [, style] of anchors) {
    const colorDecl = /color:\s*var\((--oi-[\w-]+)\)/.exec(style)
    assert.ok(colorDecl, `${id} : lien du footer avec une couleur en var(--oi-*)`)
    const fg = parseHex(resolveToken(colorDecl[1], 'light'))
    const ratio = contrast(fg, bg)
    assert.ok(ratio >= 4.5, `${id} : contraste lien footer ${ratio.toFixed(2)}:1 < 4,5:1 (${colorDecl[1]} sur --oi-bg)`)
    linksChecked++
  }

  // Texte du footer : couleur déclarée par la règle .oi-foot (CSS partagé).
  const footerText = /\.oi-foot\{[^}]*color:var\((--oi-[\w-]+)\)/.exec(html)
  assert.ok(footerText, `${id} : le texte du footer a une couleur explicite en var(--oi-*)`)
  const textRatio = contrast(parseHex(resolveToken(footerText[1], 'light')), bg)
  assert.ok(textRatio >= 4.5, `${id} : contraste texte footer ${textRatio.toFixed(2)}:1 < 4,5:1`)

  // Sanity : les deux liens restent les entrées commerciales réelles.
  assert.ok(footer[1].includes('href="/offres/"'), `${id} : lien vers /offres/ conservé`)
  assert.ok(footer[1].includes('href="/"'), `${id} : lien retour carte conservé`)
}

assert.equal(linksChecked, REGIONS.length * 2, 'deux liens vérifiés par région')
console.log(`PASS premium-page-footer-contrast : ${linksChecked} liens AA sur ${REGIONS.length} régions (tokens Ocean Intelligence, thème Light)`)
