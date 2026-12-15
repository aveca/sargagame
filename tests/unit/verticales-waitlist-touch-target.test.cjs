#!/usr/bin/env node
'use strict'

/**
 * verticales-waitlist-touch-target.test.cjs - cible tactile du CTA waitlist de
 * la carte des verticales (VerticalesMap, `?verticals=1`).
 *
 * DÉFAUT MESURÉ (Playwright, iPhone 12 390x844, build local, 2026-12-13) :
 *   .vm-send (« Prévenez-moi → », 2 instances) -> 148 x 41 px
 * Sous la convention du dépôt (44 px, cf. tests/unit/home-hero-close-touch-target.test.cjs),
 * sous Apple HIG 44 pt et sous WCAG 2.5.5 (AAA, 44 px).
 *
 * Contrat : le CTA waitlist >= 44 px de haut (min-height + box-sizing),
 * padding/rayon/ombre conservés, submit préservé.
 *
 * Mutation testée : retirer min-height:44px -> ce test échoue ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/VerticalesMap.jsx'), 'utf8')

const MIN = 44
const sel = '.vm-root button.vm-send.vm-send'
const i = src.indexOf(sel + '{')
assert.ok(i !== -1, 'règle .vm-send présente')
const body = src.slice(i + sel.length + 1, src.indexOf('}', i))

const m = /min-height:\s*(\d+)px/.exec(body)
const h = m ? Number(m[1]) : 0
// Le .vm-card inactif porte scale(.985) : la cible RENDUE doit rester >= 44 px
// (45 déclarés -> 44.3 rendus ; 44 déclarés -> 43.3 rendus, mesuré 2026-12-13).
const RENDERED_SCALE = 0.985
assert.ok(h * RENDERED_SCALE >= MIN, `CTA waitlist rendu >= ${MIN}px (déclaré ${h} x ${RENDERED_SCALE} = ${(h * RENDERED_SCALE).toFixed(1)})`)
assert.ok(/box-sizing:\s*border-box/.test(body), 'box-sizing:border-box (le padding ne rogne pas la cible)')
assert.ok(/padding:12px 15px/.test(body), 'padding visuel conservé (12px 15px)')
assert.ok(/border-radius:11px/.test(body), 'rayon conservé (11px)')

// Comportement préservé : toujours un submit du formulaire waitlist.
assert.ok(/<button type="submit" className="vm-send vm-send">/.test(src), 'le CTA reste un submit')

console.log(`OK - CTA waitlist verticales >= ${MIN}px (déclaré ${h})`)
