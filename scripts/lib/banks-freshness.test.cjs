#!/usr/bin/env node
/**
 * banks-freshness.test.cjs — auto-découvert par scripts/run-tests.cjs (npm test).
 * Garde-fou du contrat d'horodatage de sargassum-banks.json : le signal
 * d'arrivée du forecast ne doit JAMAIS réutiliser des bancs d'âge invérifiable
 * ou périmé (mutation-testé : retirer un garde fait échouer la suite).
 */
const assert = require('assert');
const {
  MAX_BANKS_AGE_HOURS,
  banksFreshnessFields,
  banksUsableForArrival,
} = require('./banks-freshness.cjs');

let n = 0;
function test(name, fn) {
  n++;
  try { fn(); console.log(`  ✓ ${name}`); } catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
}

const NOW = Date.parse('2026-12-10T23:00:00Z');
const hoursAgo = h => new Date(NOW - h * 3_600_000).toISOString();
const banks = [{ id: 1, centroid: [14.6, -61.0], mass: 0.2 }];

// ── Champs de fraîcheur publiés (même contrat que sargassum.json) ────────────
test('observation de 20 h → stale false, âge en minutes exact', () => {
  const f = banksFreshnessFields(hoursAgo(20), NOW);
  assert.strictEqual(f.stale, false);
  assert.strictEqual(f.dataAgeMinutes, 20 * 60);
  assert.strictEqual(f.erddapTimestamp, hoursAgo(20));
  assert.strictEqual(f.source, 'erddap-live');
});

test('observation de 40 h → stale true (seuil public 36 h)', () => {
  const f = banksFreshnessFields(hoursAgo(40), NOW);
  assert.strictEqual(f.stale, true);
  assert.strictEqual(f.dataAgeMinutes, 40 * 60);
});

test('timestamp absent → stale true, âge null, source unknown (fail-closed)', () => {
  const f = banksFreshnessFields(null, NOW);
  assert.strictEqual(f.stale, true);
  assert.strictEqual(f.dataAgeMinutes, null);
  assert.strictEqual(f.erddapTimestamp, null);
  assert.strictEqual(f.source, 'unknown');
});

test('timestamp futur ou invalide → stale true (jamais frais par défaut)', () => {
  assert.strictEqual(banksFreshnessFields('2026-12-11T00:00:00Z', NOW).stale, true);
  assert.strictEqual(banksFreshnessFields('pas-une-date', NOW).stale, true);
});

// ── Garde d'usage pour le signal d'arrivée ───────────────────────────────────
const payload = (over = {}) => ({
  source: 'erddap-live',
  erddapTimestamp: hoursAgo(20),
  dataAgeMinutes: 20 * 60,
  stale: false,
  updatedAt: hoursAgo(1),
  bankCount: banks.length,
  banks,
  ...over,
});

test('bancs vides ou absents → refusé', () => {
  assert.strictEqual(banksUsableForArrival(null, NOW).reason, 'empty');
  assert.strictEqual(banksUsableForArrival({ banks: [] }, NOW).reason, 'empty');
});

test('payload frais (observation 20 h, fichier 1 h) → utilisable', () => {
  const u = banksUsableForArrival(payload(), NOW);
  assert.strictEqual(u.usable, true);
  assert.strictEqual(u.ageMinutes, 60);
});

test('observation marquée stale → refusé même si le fichier est récent', () => {
  assert.strictEqual(banksUsableForArrival(payload({ stale: true }), NOW).reason, 'satellite-stale-or-unverified');
});

test('ancien fichier sans erddapTimestamp ni stale → refusé (fail-closed)', () => {
  const legacy = { updatedAt: hoursAgo(1), banks };
  assert.strictEqual(banksUsableForArrival(legacy, NOW).reason, 'satellite-stale-or-unverified');
});

test('fichier généré il y a plus de MAX_BANKS_AGE_HOURS → refusé', () => {
  const old = payload({ updatedAt: hoursAgo(MAX_BANKS_AGE_HOURS + 1) });
  assert.strictEqual(banksUsableForArrival(old, NOW).reason, 'generation-too-old');
});

test('updatedAt absent/invalide → refusé (âge invérifiable)', () => {
  assert.strictEqual(banksUsableForArrival(payload({ updatedAt: undefined }), NOW).reason, 'unverified-generation-age');
  assert.strictEqual(banksUsableForArrival(payload({ updatedAt: 'x' }), NOW).reason, 'unverified-generation-age');
});

test('updatedAt très futur → refusé ; léger décalage d’horloge toléré', () => {
  assert.strictEqual(banksUsableForArrival(payload({ updatedAt: hoursAgo(-2) }), NOW).reason, 'generation-in-future');
  assert.strictEqual(banksUsableForArrival(payload({ updatedAt: hoursAgo(-0.05) }), NOW).usable, true);
});

test('stale absent mais erddapTimestamp vieux de 40 h → refusé par recalcul', () => {
  const partial = payload({ stale: undefined, erddapTimestamp: hoursAgo(40), dataAgeMinutes: undefined });
  assert.strictEqual(banksUsableForArrival(partial, NOW).reason, 'satellite-stale-or-unverified');
});

// Contradictions explicites : le booléen sérialisé ne peut jamais annuler
// un timestamp ERDDAP périmé ou impossible à vérifier.
test('stale:false + observation ancienne (40 h) → refusé', () => {
  const result = banksUsableForArrival(payload({ stale: false, erddapTimestamp: hoursAgo(40) }), NOW);
  assert.strictEqual(result.usable, false);
  assert.strictEqual(result.reason, 'satellite-stale-or-unverified');
});

test('stale:false + timestamp futur → refusé', () => {
  const result = banksUsableForArrival(payload({ stale: false, erddapTimestamp: '2026-12-11T01:00:00Z' }), NOW);
  assert.strictEqual(result.usable, false);
  assert.strictEqual(result.reason, 'satellite-stale-or-unverified');
});

test('stale:false + timestamp invalide → refusé', () => {
  const result = banksUsableForArrival(payload({ stale: false, erddapTimestamp: 'pas-une-date' }), NOW);
  assert.strictEqual(result.usable, false);
  assert.strictEqual(result.reason, 'satellite-stale-or-unverified');
});

test('stale:false + timestamp absent → refusé', () => {
  const result = banksUsableForArrival(payload({ stale: false, erddapTimestamp: undefined }), NOW);
  assert.strictEqual(result.usable, false);
  assert.strictEqual(result.reason, 'satellite-stale-or-unverified');
});

console.log(`BANKS_FRESHNESS_TESTS ${process.exitCode ? 'FAIL' : 'PASS'} (${n} cas)`);
