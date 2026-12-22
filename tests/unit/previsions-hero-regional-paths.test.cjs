#!/usr/bin/env node
'use strict'

/**
 * previsions-hero-regional-paths.test.cjs — lien mort /previsions/ du hero accueil.
 *
 * Défaut prouvé live 2026-12-22 (revue interface, 6 domaines) : le pied du
 * hero « How it works » / « Cómo funciona » pointait vers /previsions/ sur
 * Miami, Punta Cana, Cancún et Tulum → 404 (le slug FR n'existe que sur
 * MQ/GP). Les cibles régionales réelles répondent 200 sur les 6 domaines.
 *
 * Ce test verrouille : table FORECAST_PATHS complète (6 régions), aucun
 * href="/previsions/" en dur rendu dans HomeHeroV2, lien branché sur la table.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const hero = fs.readFileSync(path.join(ROOT, 'src', 'HomeHeroV2.jsx'), 'utf8')

const EXPECTED = {
  mq: '/previsions/',
  gp: '/previsions/',
  florida: '/sargassum-forecast/',
  puntacana: '/sargassum-forecast/',
  rivieramaya: '/pronostico-sargazo/',
  tulum: '/pronostico-sargazo-tulum/',
}

for (const [island, href] of Object.entries(EXPECTED)) {
  assert.match(
    hero,
    new RegExp(`${island}:\\s*"${href.replace(/\//g, '\\/')}"`),
    `${island} doit pointer vers ${href}`,
  )
}

assert.ok(
  !hero.includes('<a href="/previsions/">'),
  'aucun href /previsions/ en dur : 404 sur les 4 domaines EN/ES',
)
assert.ok(
  hero.includes('href={FORECAST_PATHS[island]'),
  'le lien prévisions du hero doit passer par FORECAST_PATHS[island]',
)

console.log('previsions-hero-regional-paths: OK (6 régions, aucun lien mort)')
