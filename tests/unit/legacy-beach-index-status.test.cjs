'use strict';

const assert = require('node:assert/strict');
const { buildLegacyBeachIndexStatus } = require('../../scripts/lib/legacy-beach-index-status.cjs');

const NOW = Date.parse('2026-11-06T06:00:00.000Z');
const map = {
  'grande-anse': 'mq014',
  'gp-grande-anse': 'gp021',
};

function payload(timestamp, overrides = {}) {
  return {
    source: 'erddap-live',
    erddapTimestamp: timestamp,
    // Cached fields are deliberately misleading in several tests.
    dataAgeMinutes: 0,
    stale: false,
    levels: [
      { id: 'grande-anse', status: 'clean', score: 81 },
      { id: 'gp-grande-anse', status: 'moderate', score: 54 },
      { id: 'unknown-beach', status: 'clean', score: 99 },
    ],
    ...overrides,
  };
}

{
  const result = buildLegacyBeachIndexStatus(
    payload(new Date(NOW - 899 * 60_000).toISOString(), { stale: true, dataAgeMinutes: 9999 }),
    map,
    NOW,
  );
  assert.equal(result.available, true, 'timestamp is authoritative over cached stale/age fields');
  assert.equal(result.statusByBeachId.mq014, 'clean');
  assert.equal(result.statusByBeachId.gp021, 'moderate');
  assert.equal(result.validCount, 2);
  assert.equal(result.cleanCount, 1);
  assert.equal(result.statusByBeachId['unknown-beach'], undefined);
}

{
  // Fenêtre publique DATÉE 12–36 h (contrat 2026-12-21) : 901 min (> SLA
  // pipeline 900) reste affichable daté sur le hub — jamais tout « À vérifier »
  // pendant que fiche/accueil montrent le verdict daté (revue 2026-12-22).
  const result = buildLegacyBeachIndexStatus(
    payload(new Date(NOW - 901 * 60_000).toISOString()),
    map,
    NOW,
  );
  assert.equal(result.available, true, 'dated window must publish dated statuses on the hub');
  assert.equal(result.dated, true);
  assert.equal(result.statusByBeachId.mq014, 'clean');
  assert.equal(result.reason, 'dated-observation-with-valid-levels');
}

{
  // 32 h : toujours daté affichable ; 36 h pile : suspension honnête.
  const dated32 = buildLegacyBeachIndexStatus(
    payload(new Date(NOW - 32 * 60 * 60_000).toISOString()), map, NOW);
  assert.equal(dated32.available, true, '32h = verdict daté affichable');
  assert.equal(dated32.dated, true);
  const suspended36 = buildLegacyBeachIndexStatus(
    payload(new Date(NOW - 36 * 60 * 60_000).toISOString()), map, NOW);
  assert.equal(suspended36.available, false, '36h = suspension honnête');
  assert.deepEqual(suspended36.statusByBeachId, {});
  assert.equal(suspended36.reason, 'observation-beyond-public-window');
}

for (const [label, timestamp] of [
  ['missing', null],
  ['invalid', 'not-a-date'],
  ['future', new Date(NOW + 60_000).toISOString()],
]) {
  const result = buildLegacyBeachIndexStatus(payload(timestamp), map, NOW);
  assert.equal(result.available, false, `${label} timestamp must fail closed`);
  assert.deepEqual(result.statusByBeachId, {});
}

{
  const result = buildLegacyBeachIndexStatus(
    payload(new Date(NOW - 5 * 60_000).toISOString(), { source: 'fixture' }),
    map,
    NOW,
  );
  assert.equal(result.available, false, 'non-live source must not publish statuses');
  assert.deepEqual(result.statusByBeachId, {});
}

{
  const result = buildLegacyBeachIndexStatus(
    payload(new Date(NOW - 5 * 60_000).toISOString(), { levels: [{ id: 'grande-anse', status: 'unknown' }] }),
    map,
    NOW,
  );
  assert.equal(result.available, false, 'unknown statuses must not be rendered as a verdict');
  assert.deepEqual(result.statusByBeachId, {});
}

console.log('legacy-beach-index-status: PASS (fresh, dated 901min/32h, suspended 36h, missing, invalid, future, non-live, unknown)');
