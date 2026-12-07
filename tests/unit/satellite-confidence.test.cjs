#!/usr/bin/env node
'use strict'
// Régression SARG-8H : les méthodes 'shore-*' des nouvelles régions tombaient
// dans le défaut de satelliteConfidence (base 8 − pénalité d'âge → plancher 5
// pour TOUTES les plages FL/PC/CUN/TUL, mesuré en prod le 2026-12-07 alors que
// les scores valent 75-96). La bande côtière doit suivre la famille combined
// (nearbyPts inclut déjà shore+nearby côté appelant, cf. extractBeachAfai).
const assert = require('node:assert/strict')
const { satelliteConfidence } = require('../../scripts/lib/confidence.cjs')

let n = 0
const eq = (actual, expected, msg) => { assert.equal(actual, expected, msg); n++ }

// Méthode shore bien couverte, fraîche : parité avec combined.
eq(satelliteConfidence('shore-12sh-4near-3off', 16, 3, 2), 90, 'shore bien couvert frais = 90 (comme combined)');
eq(satelliteConfidence('shore-6sh-1near-2off', 7, 2, 2), 82, 'shore moyen frais = 82');
eq(satelliteConfidence('shore-2sh-0near-1off', 2, 1, 2), 72, 'shore sparse frais = 72');

// Âge : même pénalité que combined (−2/h au-delà de 6h, plafond −30).
eq(satelliteConfidence('shore-12sh-4near-3off', 16, 3, 20.5), 61, 'shore à 20h terrain : 90 − 29 = 61 (zone MQ/GP mesurée 60)');
eq(satelliteConfidence('shore-12sh-4near-3off', 16, 3, 100), 60, 'shore très âgé : pénalité plafonnée −30 → 60');

// Non-régressions des branches historiques.
eq(satelliteConfidence('combined-12near-3off', 16, 3, 2), 90, 'combined inchangé');
eq(satelliteConfidence('nearby-12pts', 12, 0, 2), 80, 'nearby inchangé');
eq(satelliteConfidence('offshore-only-12pts', 0, 12, 2), 55, 'offshore-only inchangé');
eq(satelliteConfidence('no-grid', 0, 0, 2), 8, 'no-grid inchangé (8)');

// Méthode inconnue : défaut historique conservé (jamais gonflé).
eq(satelliteConfidence('methode-inconnue', 50, 50, 2), 8, 'méthode inconnue = base 8 (défaut inchangé)');

console.log(`SATELLITE_CONFIDENCE PASS (${n} assertions)`)
