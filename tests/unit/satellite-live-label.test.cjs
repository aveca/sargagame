#!/usr/bin/env node
/**
 * satellite-live-label.test.cjs — auto-découvert par scripts/run-tests.cjs.
 * Verrou : le bandeau « LIVE · satellite HH:MM UTC » du hero noscript se lit sur
 * l'OBSERVATION (erddapTimestamp), jamais sur updatedAt (republication), et se
 * tait au-delà de 12 h. Mutation-testé : repasser la source à updatedAt fait
 * échouer l'assertion source.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { MAX_AGE_MINUTES, satelliteLiveLabel } = require('../../scripts/lib/satellite-live-label.cjs');

let n = 0;
function test(name, fn) {
  n++;
  try { fn(); console.log(`  ✓ ${name}`); } catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
}

const NOW = Date.parse('2026-12-14T22:30:00Z');
const hoursAgo = h => new Date(NOW - h * 3_600_000).toISOString();

test('observation fraîche (2 h) → heure UTC de l’observation', () => {
  assert.strictEqual(satelliteLiveLabel(hoursAgo(2), NOW), '20:30');
});

test('observation à exactement 12 h → encore affichée (borne incluse)', () => {
  assert.strictEqual(satelliteLiveLabel(hoursAgo(12), NOW), '10:30');
});

test('observation au-delà de 12 h → aucune heure (pas de faux « live »)', () => {
  assert.strictEqual(MAX_AGE_MINUTES, 720);
  assert.strictEqual(satelliteLiveLabel(hoursAgo(12.01), NOW), '');
  assert.strictEqual(satelliteLiveLabel(hoursAgo(34), NOW), '');
});

test('timestamp absent, invalide ou futur → aucune heure (fail closed)', () => {
  assert.strictEqual(satelliteLiveLabel(undefined, NOW), '');
  assert.strictEqual(satelliteLiveLabel('pas-une-date', NOW), '');
  assert.strictEqual(satelliteLiveLabel('2026-12-15T00:00:00Z', NOW), '');
});

test('la source du hero noscript n’utilise QUE erddapTimestamp pour cette heure', () => {
  // Depuis S1 (2026-12-20), le bandeau est calculé dans
  // fr-beach-hero-verdict.cjs (même prédicat que EN/ES) ; vite.config.js
  // lui passe le payload _heroLive et rend decision.verdictHtml tel quel.
  const lib = fs.readFileSync(path.join(__dirname, '../../scripts/lib/fr-beach-hero-verdict.cjs'), 'utf8');
  assert.ok(lib.includes('satelliteLiveLabel(data && data.erddapTimestamp'), 'le label doit venir de erddapTimestamp');
  assert.ok(!lib.includes('satelliteLiveLabel(data.updatedAt'), 'updatedAt ne doit pas dater le bandeau satellite');
  const vite = fs.readFileSync(path.join(__dirname, '../../vite.config.js'), 'utf8');
  assert.ok(vite.includes('data: _heroLive'), 'vite passe le payload satellite à la décision datée');
  assert.ok(!vite.includes('buildHeroSvg(b, _lv, { updatedAt: _heroLive.updatedAt }'), 'le badge SVG ne doit plus lire updatedAt de republication');
});

console.log(`SATELLITE_LIVE_LABEL_TESTS ${process.exitCode ? 'FAIL' : 'PASS'} (${n} cas)`);
