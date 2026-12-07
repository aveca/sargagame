#!/usr/bin/env node
'use strict'
// SARG-8H-O3 — Hit-slop WCAG 2.5.8 (plancher AA : 24px) sur les liens de
// NAVIGATION mesurés sous le plancher au navigateur (preview local MQ,
// 2026-12-07, mobile 320/390) :
//   - /fiabilite/ .foot-nav a        : 21px (legal : 20px)
//   - hero .hh-foot a                : 14px
//   - article SSR .sg-sr-art nav a   : 19px (/conditions/, /plages/)
// Technique : padding-block X + margin-block -X ⇒ boîte tappée +2X,
// layout inchangé (vérifié au navigateur : positions Y identiques).
// Exemptions (NE PAS toucher) : liens inline de paragraphes —
// .foot-co a (texte légal) et .sg-sr-art a hors <nav> (exception WCAG 2.5.8
// "inline") : ce verrou échoue si un hit-slop leur est appliqué par erreur.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const reliability = fs.readFileSync(path.join(root, 'scripts/lib/reliability-page.cjs'), 'utf8')
const hero = fs.readFileSync(path.join(root, 'src/HomeHeroV2.jsx'), 'utf8')
const boost = fs.readFileSync(path.join(root, 'src/sg-a11y-boost.css'), 'utf8')

function ruleBlock(css, selectorRe) {
  const m = css.match(selectorRe)
  assert.ok(m, 'règle introuvable : ' + selectorRe)
  return m[0]
}
function padValue(block) {
  const m = block.match(/padding-block:\s*(\d+(?:\.\d+)?)px/)
  assert.ok(m, 'padding-block absent dans : ' + block.slice(0, 120))
  return Number(m[1])
}

// 1) Footer fiabilité : 21px (et legal 20px via la même règle .foot-nav a)
const footBlock = ruleBlock(reliability, /\.foot-nav a\{[^}]*padding-block:2px;margin-block:-2px[^}]*\}/)
assert.equal(padValue(footBlock), 2)
assert.ok(21 + 2 * 2 >= 24, 'foot-nav : 21 + 2*2 = 25 ≥ 24 attendu')
assert.ok(20 + 2 * 2 >= 24, 'foot-nav legal : 20 + 2*2 = 24 ≥ 24 attendu')
assert.ok(!/\.foot-co a\{[^}]*padding-block/.test(reliability),
  '.foot-co a (inline légal) doit rester exempté : aucun padding-block')

// 2) Hero : 14px mesurés → +5px de chaque côté = 24px exactement
const heroBlock = ruleBlock(hero, /\.hh-foot a\{[^}]*padding-block:5px;margin-block:-5px[^}]*\}/)
assert.equal(padValue(heroBlock), 5)
assert.ok(14 + 2 * 5 >= 24, 'hh-foot : 14 + 2*5 = 24 ≥ 24 attendu')

// 3) Nav article SSR : 19px mesurés → +3px = 25px ; paragraphes intacts
const artBlock = ruleBlock(boost, /\.sg-sr-art nav a\s*\{[^}]*padding-block:\s*3px;[^}]*margin-block:\s*-3px[^}]*\}/)
assert.equal(padValue(artBlock), 3)
assert.ok(19 + 2 * 3 >= 24, 'sg-sr-art nav : 19 + 2*3 = 25 ≥ 24 attendu')
assert.ok(!/\.sg-sr-art a\s*\{[^}]*padding-block/.test(boost),
  '.sg-sr-art a (liens de paragraphes) doit rester exempté : aucun padding-block hors nav')

console.log('TOUCH_TARGETS_HIT_SLOP PASS (foot-nav 21→25, legal 20→24, hh-foot 14→24, sr-art nav 19→25 ; exemptions inline intactes)')
