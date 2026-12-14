'use strict';

// Mutation-tested contract of the cadence-aware pre-deploy gate.
//
// PROVEN source cadence: NOAA AOML publishes ONE AFAI composite per day, so the
// observation age structurally exceeds the 900-minute operational SLA between
// two publications. The gate must distinguish that structural age from a real
// publication incident WITHOUT lowering the 900-minute SLA:
//   - 32h, cadence ON_CADENCE            -> PASS (structural, cause named)
//   - 18h, cadence PENDING (landing)    -> PASS (structural, cause named)
//   - PUBLICATION_OVERDUE              -> FAIL
//   - invalid / future / missing ts    -> FAIL
//   - age beyond the public 36h window -> FAIL, even when cadence is structural
//   - age < 900                        -> PASS (within SLA)
// Mutations prove the gate consumes the shared classifier and the shared
// thresholds instead of a private heuristic.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');

const GATE = require.resolve('../../scripts/autopilot/check-predeploy-satellite-freshness.cjs');
const CADENCE = require.resolve('../../scripts/lib/publication-cadence.cjs');
const FRESHNESS = require.resolve('../../scripts/lib/satellite-freshness.cjs');

const gate = require(GATE);
const { MAX_AGE_MINUTES, PUBLIC_STALE_MINUTES, evaluateCadenceAwarePublicationEligibility } = gate;
const { OPERATIONAL_SLA_MINUTES } = require(FRESHNESS);

let assertions = 0;
function check(condition, message) {
  assertions++;
  assert.ok(condition, message);
}

// The SLA contract is untouched: cadence-awareness lives in the GATE, never in
// the 900-minute constant.
check(MAX_AGE_MINUTES === 900, 'operational SLA remains exactly 900 minutes');
check(OPERATIONAL_SLA_MINUTES === 900, 'shared operational SLA remains exactly 900 minutes');
check(PUBLIC_STALE_MINUTES === 2160, 'public stale window remains exactly 36 hours');

const now = Date.parse('2026-12-14T20:00:00.000Z');
const at = (ageMinutes) => new Date(now - ageMinutes * 60000).toISOString();

// 1. The proven structural case: 32h old, latest daily composite is online.
const structural = evaluateCadenceAwarePublicationEligibility('2026-12-13T12:00:00.000Z', { now });
check(structural.publishable === true, '32h observation with normal daily cadence is deployable');
check(structural.withinOperationalSla === false, 'the 900-minute SLA is still reported as exceeded (never lowered)');
check(structural.structuralCadence === true, 'the over-SLA age is classified as structural cadence');
check(structural.cadence === 'ON_CADENCE', 'cadence status is ON_CADENCE');
check(/structurel|AFAI\/jour/.test(structural.reason), 'the pass reason explicitly names the 1x/day source cadence');
check(/900/.test(structural.reason), 'the pass reason states the SLA is not lowered');

// 2. Just above the SLA boundary: cadence, not a lowered threshold, explains it.
const at901 = evaluateCadenceAwarePublicationEligibility(at(901), { now });
check(at901.publishable === true && at901.structuralCadence === true, '901 minutes passes only through structural cadence');
check(at901.withinOperationalSla === false, '901 minutes is still outside the operational SLA');

// 3. PENDING landing window: the previous composite may still land; documented.
const pendingNow = Date.parse('2026-12-14T06:00:00.000Z');
const pending = evaluateCadenceAwarePublicationEligibility('2026-12-13T12:00:00.000Z', { now: pendingNow });
check(pending.cadence === 'PENDING', 'inside the landing window the cadence is PENDING');
check(pending.publishable === true && pending.structuralCadence === true, 'PENDING with 18h age is deployable and documented');
check(/PENDING/.test(pending.reason), 'the PENDING cause is named in the pass reason');

// 4. Real publication incident: at least one daily composite is missing.
const overdue = evaluateCadenceAwarePublicationEligibility('2026-12-12T12:00:00.000Z', { now });
check(overdue.cadence === 'PUBLICATION_OVERDUE', 'a missing daily publication is classified PUBLICATION_OVERDUE');
check(overdue.publishable === false, 'PUBLICATION_OVERDUE always blocks the deployment');
check(/publication manquante/.test(overdue.reason) && /PUBLICATION_OVERDUE/.test(overdue.cadence), 'the failure names the missing publication');

// 5. Fail-closed timestamps.
check(!evaluateCadenceAwarePublicationEligibility(null, { now }).publishable, 'missing timestamp fails closed');
check(!evaluateCadenceAwarePublicationEligibility('not-a-date', { now }).publishable, 'invalid timestamp fails closed');
check(!evaluateCadenceAwarePublicationEligibility(new Date(now + 3600000).toISOString(), { now }).publishable, 'future timestamp fails closed');
check(!evaluateCadenceAwarePublicationEligibility('2026-12-13T12:00:00.000Z', { now: Number.NaN }).publishable, 'invalid control clock fails closed');

// 6. Beyond the public 36h window: blocked even when the cadence is structural
//    (PENDING at 42h: the landing window is still open, but the public marker
//    is already stale). This proves the public threshold is checked BEFORE the
//    structural pass.
const beyondPublic = evaluateCadenceAwarePublicationEligibility('2026-12-12T12:00:00.000Z', { now: pendingNow });
check(beyondPublic.cadence === 'PENDING', '42h inside the landing window is PENDING');
check(beyondPublic.ageMinutes > 2160, 'the 42h observation is beyond the public 36h window');
check(beyondPublic.publishable === false, 'beyond the public stale window the gate fails even for PENDING');
check(/seuil public/.test(beyondPublic.reason), 'the failure names the public stale threshold');

// 7. Within the SLA: unchanged behavior.
const fresh = evaluateCadenceAwarePublicationEligibility(at(600), { now });
check(fresh.publishable === true && fresh.withinOperationalSla === true, '10h observation remains publishable within the SLA');
check(fresh.structuralCadence === false, 'a within-SLA observation is not labeled structural');

// 8. A regression versus the live reference is never excused by cadence, but
//    an EQUAL timestamp is a no-op deploy, not a regression.
const equal = evaluateCadenceAwarePublicationEligibility('2026-12-13T12:00:00.000Z', {
  now,
  previousTimestamp: '2026-12-13T12:00:00.000Z'
});
check(equal.publishable === true && equal.structuralCadence === true, 'the same observation already live is deployable as a no-op');
const regression = evaluateCadenceAwarePublicationEligibility('2026-12-13T12:00:00.000Z', {
  now,
  previousTimestamp: '2026-12-14T00:00:00.000Z'
});
check(!regression.publishable && regression.isNewerThanPrevious === false, 'an observation older than the live reference is rejected');

// 9. Mutation: if the shared classifier reports OVERDUE for the 32h case, the
//    gate must block. A gate with a private always-structural heuristic fails here.
const realCadence = require(CADENCE);
const stub = new Module(CADENCE);
stub.filename = CADENCE;
stub.loaded = true;
stub.exports = {
  ...realCadence,
  evaluatePublicationCadence: () => ({
    ok: true,
    status: 'PUBLICATION_OVERDUE',
    missedPublications: 1,
    minutesPastDeadline: 90,
    latestDueLabel: '2026-12-13T12:00:00.000Z',
  }),
};
const savedCadence = require.cache[CADENCE];
const savedGate = require.cache[GATE];
require.cache[CADENCE] = stub;
delete require.cache[GATE];
try {
  const mutatedGate = require(GATE);
  const mutated = mutatedGate.evaluateCadenceAwarePublicationEligibility('2026-12-13T12:00:00.000Z', { now });
  check(mutated.publishable === false, 'mutation: the gate follows the shared cadence classifier (OVERDUE blocks a 32h observation)');
} finally {
  if (savedCadence) require.cache[CADENCE] = savedCadence; else delete require.cache[CADENCE];
  if (savedGate) require.cache[GATE] = savedGate; else delete require.cache[GATE];
}

// 10. Mutation: the public window is really consumed from the shared contract.
const realFreshness = require(FRESHNESS);
const freshnessStub = new Module(FRESHNESS);
freshnessStub.filename = FRESHNESS;
freshnessStub.loaded = true;
freshnessStub.exports = { ...realFreshness, SAT_STALE_HOURS: 7 };
const savedFreshness = require.cache[FRESHNESS];
const savedGate2 = require.cache[GATE];
require.cache[FRESHNESS] = freshnessStub;
delete require.cache[GATE];
try {
  const mutatedGate = require(GATE);
  const mutated = mutatedGate.evaluateCadenceAwarePublicationEligibility('2026-12-13T12:00:00.000Z', { now });
  check(mutated.publishable === false, 'mutation: a narrowed public window blocks the 32h observation (threshold is enforced)');
} finally {
  if (savedFreshness) require.cache[FRESHNESS] = savedFreshness; else delete require.cache[FRESHNESS];
  if (savedGate2) require.cache[GATE] = savedGate2; else delete require.cache[GATE];
}

// 11. Source contract: the CLI path uses the cadence-aware decision and always
//     names a structural cause; it never recopies a lowered SLA literal.
const root = path.resolve(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'scripts/autopilot/check-predeploy-satellite-freshness.cjs'), 'utf8');
check(source.includes('evaluateCadenceAwarePublicationEligibility(payload'), 'the CLI decision is cadence-aware');
check(source.includes('STRUCTURAL_CADENCE:'), 'the CLI pass message names the structural cadence cause');
check(!/MAX_AGE_MINUTES\s*=\s*2160/.test(source), 'the gate never replaces the SLA with the public stale window');
check(!/allowLabeledStale:\s*true/.test(source.slice(source.indexOf('async function main'))), 'the CLI no longer excuses overdue publications through the stale label');

console.log(`PREDEPLOY_CADENCE_GATE_TESTS PASS (${assertions} assertions)`);
