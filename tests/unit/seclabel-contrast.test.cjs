#!/usr/bin/env node
'use strict'

/**
 * seclabel-contrast.test.cjs — les micro-libellés `.seclabel` des pages
 * /recherche/ /research/ /investigacion/ doivent rester lisibles (AA 4,5:1).
 *
 * DÉFAUT MESURÉ (2026-12-16, calcul WCAG sur les tokens réels) :
 * `.seclabel` utilisait `var(--sg-teal)` = #009E8E sur le fond crème
 * `--sg-bg` #FDFCF7 → 3,25:1, sous le seuil AA de 4,5:1 pour du texte
 * normal (10 px, même en gras 800).
 *
 * Correctif : `var(--sg-teal-on-light)` = #007A6E, le token prévu pour le
 * texte sur fond clair (documenté 4,80:1 min sur blanc, 5,10:1 sur crème).
 *
 * Le test résout les tokens depuis colors_and_type.css et recalcule le
 * ratio : il échoue si la couleur repasse sous 4,5:1 (mutation-testé).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const tokensCss = fs.readFileSync(path.join(root, 'public', 'a-propos', 'colors_and_type.css'), 'utf8')

// ── Résolution des tokens (bloc :root clair uniquement) ────────────────────
const lightBlock = tokensCss.slice(0, tokensCss.indexOf('html.theme-dark'))
const token = (name) => {
  const m = new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{3,8})`).exec(lightBlock)
  assert.ok(m, `token ${name} introuvable dans colors_and_type.css (bloc clair)`)
  let hex = m[1].slice(1)
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('')
  assert.strictEqual(hex.length, 6, `token ${name} doit être un hex #RRGGBB`)
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
}

const lum = (rgb) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
}
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)

const pages = ['recherche', 'research', 'investigacion']
const bg = token('--sg-bg')

for (const page of pages) {
  const file = path.join(root, 'public', page, 'index.html')
  const src = fs.readFileSync(file, 'utf8')

  // ── 1. La règle .seclabel existe et garde son rôle de micro-libellé ──────
  const rule = /\.seclabel\{([^}]*)\}/.exec(src)
  assert.ok(rule, `${page} : règle .seclabel introuvable`)
  assert.match(rule[1], /font-size:10px/, `${page} : .seclabel doit rester un micro-libellé 10px`)
  assert.match(rule[1], /font-weight:800/, `${page} : .seclabel doit rester en gras 800`)

  // ── 2. Sa couleur est un token qui passe AA sur le fond de page ─────────
  const colorTok = /color:var\((--sg-[a-z-]+)\)/.exec(rule[1])
  assert.ok(colorTok, `${page} : .seclabel doit utiliser un token de couleur`)
  const fg = token(colorTok[1])
  const cr = contrast(fg, bg)
  assert.ok(cr >= 4.5,
    `${page} : .seclabel ${colorTok[1]} sur --sg-bg = ${cr.toFixed(2)}:1 < 4,5:1 (AA texte normal)`)
}

console.log('OK Test 1: .seclabel existe et reste un micro-libellé 10px/800 sur les 3 pages')
console.log('OK Test 2: couleur en token résolu, contraste AA >= 4,5:1 sur --sg-bg (recalcul WCAG réel)')
