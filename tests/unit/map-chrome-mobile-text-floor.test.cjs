#!/usr/bin/env node
'use strict'

/**
 * map-chrome-mobile-text-floor.test.cjs
 * SARG-MAP-CHROME-20261216-01 (décision fondateur : texte >= 14 px mobile).
 *
 * DÉFAUT MESURÉ (Chromium 390x844, build local) : 12 textes de la chrome carte
 * sous 14 px — pastille de fraîcheur 11 px (libellé « MESURE SATELLITE »
 * tronqué à 44 px), segment MQ/GP 12 px, langue 13 px, panneau stale 10-12,5 px,
 * légende AFAI 10,5 px, chip hôtel 11,31 px.
 *
 * CE QUE CE TEST VERROUILLE (mobile) :
 *   1. pastille de fraîcheur : libellé et âge >= 14 px ; le libellé long est
 *      masqué <= 640 px (la pastille garde point + âge + aria-label) ;
 *   2. panneau stale (wm-stale-offer) : toutes ses déclarations font >= 14 px ;
 *   3. segment îles et langue >= 14 px ;
 *   4. chip hôtel : media query mobile 14 px (desktop inchangé).
 *
 * Mutation : remettre 11px sur un de ces textes => échec.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')
const css = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.css'), 'utf8')
const runtime = fs.readFileSync(path.join(ROOT, 'src', 'app-runtime.css'), 'utf8')

const size = (re, label) => {
  const m = re.exec(src)
  assert.ok(m, `déclaration introuvable : ${label}`)
  const px = Number(m[1])
  assert.ok(px >= 14, `${label} : ${px}px < plancher mobile 14px`)
}

// 1. Pastille de fraîcheur
size(/className="sg-freshlbl"[^>]*font:"800 (\d+(?:\.\d+)?)px/, 'libellé fraîcheur')
size(/className="sg-freshage"[^>]*font:"700 (\d+(?:\.\d+)?)px/, 'âge de fraîcheur')
assert.match(css, /@media \(max-width:640px\)\{\s*\.sg-freshlbl\{display:none\}/,
  'le libellé long de la pastille doit être masqué sur mobile (sinon tronqué)')

// 2. Panneau stale : toutes ses tailles de police
const a = src.indexOf('data-testid="wm-stale-offer"')
const b = src.indexOf('wm-stale-offer-cta')
assert.ok(a > 0 && b > a, 'panneau stale introuvable')
const panel = src.slice(a, b)
const sizes = [...panel.matchAll(/font:\s*"\d+\s+(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]))
assert.ok(sizes.length >= 3, `tailles de police du panneau stale trouvées : ${sizes.length}`)
for (const px of sizes) assert.ok(px >= 14, `panneau stale : ${px}px < plancher mobile 14px`)

// 3. Segment îles + langue
assert.ok(src.includes('font:"800 14px/1 \'Bricolage Grotesque\',system-ui,sans-serif",letterSpacing:".04em"'),
  'segment îles MQ/GP : doit être >= 14 px')
assert.ok(src.includes('font:"800 14px/1 \'Bricolage Grotesque\',system-ui,sans-serif",letterSpacing:".03em"'),
  'bouton langue : doit être >= 14 px')

// 4. Chip hôtel : plancher mobile (le clamp 11-12 px reste sur desktop)
assert.match(runtime, /@media \(max-width:640px\)\{\.sg-mapchip\.sg-mapchip\.sg-mapchip\{font-size:14px !important\}\}/,
  'chip hôtel : plancher 14 px mobile absent')

console.log('PASS map chrome mobile text floor (>= 14px)')
