#!/usr/bin/env node
/**
 * offline-banks.test.cjs — auto-découvert par scripts/run-tests.cjs (npm test).
 * Garde-fou de l'entrée « bancs » des outils offline (backtest-forecast
 * --reforecast, beached-calibrate) : jamais de positions d'âge invérifiable,
 * jamais un fichier illisible assimilé à « aucun bancs » (mutation-testé :
 * retirer le recalcul d'observation fait échouer le cas stale:false périmé).
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadBanksForOfflineTool } = require('./offline-banks.cjs');

let n = 0;
function test(name, fn) {
  n++;
  try { fn(); console.log(`  ✓ ${name}`); } catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
}

const NOW = Date.parse('2026-12-11T02:00:00Z');
const hoursAgo = h => new Date(NOW - h * 3_600_000).toISOString();
const banks = [{ id: 1, centroid: [14.6, -61.0], mass: 0.2 }];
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offline-banks-'));
function fixture(name, value) {
  const p = path.join(dir, name);
  fs.writeFileSync(p, typeof value === 'string' ? value : JSON.stringify(value));
  return p;
}

// ── Lecture fail-closed du fichier ────────────────────────────────────────────
test('fichier absent → refusé (jamais assimilé à « aucun bancs »)', () => {
  const r = loadBanksForOfflineTool(path.join(dir, 'missing.json'), NOW);
  assert.strictEqual(r.usable, false);
  assert.strictEqual(r.reason, 'unreadable');
  assert.deepStrictEqual(r.banks, []);
});

test('fichier illisible (JSON corrompu) → refusé', () => {
  const r = loadBanksForOfflineTool(fixture('broken.json', '{ pas du json'), NOW);
  assert.strictEqual(r.usable, false);
  assert.strictEqual(r.reason, 'unreadable');
});

test('forme invalide (banks absent ou non tableau) → refusé', () => {
  assert.strictEqual(loadBanksForOfflineTool(fixture('shape1.json', { updatedAt: hoursAgo(1) }), NOW).reason, 'invalid-shape');
  assert.strictEqual(loadBanksForOfflineTool(fixture('shape2.json', { banks: 'x' }), NOW).reason, 'invalid-shape');
  assert.strictEqual(loadBanksForOfflineTool(fixture('shape3.json', [1, 2]), NOW).reason, 'invalid-shape');
});

// ── Bancs vides : état légitime, pas une péremption ──────────────────────────
test('aucun banc flottant → utilisable avec banks=[] (signal vide, pas périmé)', () => {
  const r = loadBanksForOfflineTool(fixture('empty.json', payload({ banks: [] })), NOW);
  assert.strictEqual(r.usable, true);
  assert.strictEqual(r.reason, 'empty');
  assert.deepStrictEqual(r.banks, []);
});

// ── Contrat de fraîcheur (36 h observation / MAX_BANKS_AGE_HOURS génération) ─
test('payload frais (observation 20 h, fichier 1 h) → utilisable, bancs conservés', () => {
  const r = loadBanksForOfflineTool(fixture('fresh.json', payload()), NOW);
  assert.strictEqual(r.usable, true);
  assert.strictEqual(r.reason, 'fresh');
  assert.deepStrictEqual(r.banks, banks);
  assert.strictEqual(r.ageMinutes, 60);
});

test('stale:false sérialisé mais observation vieille de 40 h → refusé (recalcul, pas confiance au booléen)', () => {
  const r = loadBanksForOfflineTool(fixture('contradictory.json', payload({ erddapTimestamp: hoursAgo(40), stale: false })), NOW);
  assert.strictEqual(r.usable, false);
  assert.strictEqual(r.reason, 'satellite-stale-or-unverified');
  assert.deepStrictEqual(r.banks, []);
});

test('observation future, invalide ou absente → refusé', () => {
  assert.strictEqual(loadBanksForOfflineTool(fixture('future.json', payload({ erddapTimestamp: hoursAgo(-2) })), NOW).reason, 'satellite-stale-or-unverified');
  assert.strictEqual(loadBanksForOfflineTool(fixture('invalid.json', payload({ erddapTimestamp: 'pas-une-date' })), NOW).reason, 'satellite-stale-or-unverified');
  assert.strictEqual(loadBanksForOfflineTool(fixture('absent.json', payload({ erddapTimestamp: undefined })), NOW).reason, 'satellite-stale-or-unverified');
});

test('stale:true sérialisé avec observation fraîche → refusé (conservateur)', () => {
  const r = loadBanksForOfflineTool(fixture('flagged.json', payload({ stale: true })), NOW);
  assert.strictEqual(r.usable, false);
  assert.strictEqual(r.reason, 'satellite-stale-or-unverified');
});

test('fichier généré il y a plus de MAX_BANKS_AGE_HOURS → refusé', () => {
  const r = loadBanksForOfflineTool(fixture('old.json', payload({ updatedAt: hoursAgo(13) })), NOW);
  assert.strictEqual(r.usable, false);
  assert.strictEqual(r.reason, 'generation-too-old');
});

test('updatedAt absent/invalide → refusé (âge de génération invérifiable)', () => {
  assert.strictEqual(loadBanksForOfflineTool(fixture('nogenerated.json', payload({ updatedAt: undefined })), NOW).reason, 'unverified-generation-age');
  assert.strictEqual(loadBanksForOfflineTool(fixture('badgenerated.json', payload({ updatedAt: 'x' })), NOW).reason, 'unverified-generation-age');
});

test('updatedAt très futur → refusé ; léger décalage d’horloge toléré', () => {
  assert.strictEqual(loadBanksForOfflineTool(fixture('genfuture.json', payload({ updatedAt: hoursAgo(-2) })), NOW).reason, 'generation-in-future');
  assert.strictEqual(loadBanksForOfflineTool(fixture('clock.json', payload({ updatedAt: hoursAgo(-0.02) })), NOW).usable, true);
});

// ── Câblage : les deux outils offline passent par cette garde ────────────────
test('backtest-forecast et beached-calibrate utilisent la garde, plus loadJSON(BANKS_PATH)', () => {
  const root = path.join(__dirname, '..', '..');
  for (const rel of ['scripts/automation/backtest-forecast.cjs', 'scripts/automation/beached-calibrate.cjs']) {
    const src = fs.readFileSync(path.join(root, rel), 'utf-8');
    assert.match(src, /loadBanksForOfflineTool\(BANKS_PATH\)/, `${rel} doit passer par la garde`);
    assert.doesNotMatch(src, /loadJSON\(BANKS_PATH/, `${rel} ne doit plus lire les bancs sans garde`);
  }
});

console.log(`OFFLINE_BANKS_TESTS ${process.exitCode ? 'FAIL' : 'PASS'} (${n} cas)`);
