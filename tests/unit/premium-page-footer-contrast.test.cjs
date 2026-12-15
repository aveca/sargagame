#!/usr/bin/env node
'use strict'

/**
 * premium-page-footer-contrast.test.cjs
 *
 * DÉFAUT RÉEL (page /premium/ générée par scripts/lib/premium-page.cjs,
 * livrée aux 6 régions par prepare-ftp → writeCommercialPages) :
 *   le footer pose `color:var(--accent)` (#00786C) sur le fond de page
 *   sombre --bg (#0b1015) → contraste mesuré 3,55:1 < 4,5:1 (WCAG 2.x AA,
 *   texte normal 13,6 px). Les deux liens du footer (« Offres et tarifs »,
 *   « Retour à la carte ») étaient sous le seuil.
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. tout lien du footer dont la couleur est une variable CSS resolve
 *      vers un contraste ≥ 4,5:1 contre --bg (le seuil AA texte normal) ;
 *   2. le texte du footer lui-même (--muted) reste ≥ 4,5:1 ;
 *   3. le footer garde ses deux liens (sanity : le test ne passe pas
 *      parce que le footer aurait disparu).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']
const readRegion = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', `${id}.json`), 'utf8'))

function parseRootVars(html) {
  const block = /:root\{([^}]*)\}/.exec(html)
  assert.ok(block, 'la page doit exposer un bloc :root avec ses variables')
  const vars = {}
  for (const decl of block[1].split(';')) {
    const m = /^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/.exec(decl)
    if (m) vars[m[1]] = m[2]
  }
  return vars
}

function resolveVar(vars, name, seen = new Set()) {
  assert.ok(!seen.has(name), `référence circulaire sur ${name}`)
  seen.add(name)
  const raw = vars[name]
  assert.ok(raw, `variable ${name} absente du :root`)
  const ref = /^var\((--[\w-]+)\)$/.exec(raw.trim())
  return ref ? resolveVar(vars, ref[1], seen) : raw.trim()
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
  const vars = parseRootVars(html)
  const bg = parseHex(resolveVar(vars, '--bg'))

  const footer = /<footer>([\s\S]*?)<\/footer>/.exec(html)
  assert.ok(footer, `${id} : le footer doit exister`)
  const anchors = [...footer[1].matchAll(/<a\b[^>]*style="([^"]*)"/g)]
  assert.equal(anchors.length, 2, `${id} : le footer garde ses deux liens`)

  for (const [, style] of anchors) {
    const colorDecl = /color:\s*var\((--[\w-]+)\)/.exec(style)
    assert.ok(colorDecl, `${id} : lien du footer avec une couleur en variable CSS`)
    const fg = parseHex(resolveVar(vars, colorDecl[1]))
    const ratio = contrast(fg, bg)
    assert.ok(ratio >= 4.5, `${id} : contraste lien footer ${ratio.toFixed(2)}:1 < 4,5:1 (${colorDecl[1]} sur --bg)`)
    linksChecked++
  }

  const footerText = /footer\{[^}]*color:var\((--[\w-]+)\)/.exec(html)
  assert.ok(footerText, `${id} : le texte du footer a une couleur explicite`)
  const textRatio = contrast(parseHex(resolveVar(vars, footerText[1])), bg)
  assert.ok(textRatio >= 4.5, `${id} : contraste texte footer ${textRatio.toFixed(2)}:1 < 4,5:1`)
}

assert.equal(linksChecked, REGIONS.length * 2, 'deux liens vérifiés par région')
console.log(`PASS premium-page-footer-contrast : ${linksChecked} liens AA sur ${REGIONS.length} régions`)
