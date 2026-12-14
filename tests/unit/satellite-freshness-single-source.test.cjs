'use strict';

// Non-regression: the operational freshness contract (900-minute SLA and
// 36-hour public stale marker) has exactly ONE owner:
// scripts/lib/satellite-freshness.cjs. This test MUTATES that owner and proves
// the deployment gate follows. A consumer that recopies the numbers as
// literals instead of importing them keeps 900/2160 and fails here.
const assert = require('node:assert/strict');
const Module = require('node:module');

const LIB = require.resolve('../../scripts/lib/satellite-freshness.cjs');
const GATE = require.resolve('../../scripts/autopilot/check-predeploy-satellite-freshness.cjs');
const PROBE = require.resolve('../../scripts/probe-erddap-capture-window.cjs');

const realLib = require(LIB);
const realGate = require(GATE);
const realProbe = require(PROBE);

assert.equal(realGate.MAX_AGE_MINUTES, realLib.OPERATIONAL_SLA_MINUTES,
  'deployment gate SLA is the shared contract value');
assert.equal(realGate.PUBLIC_STALE_MINUTES, realLib.SAT_STALE_HOURS * 60,
  'deployment gate public stale window is the shared contract value');
assert.equal(realProbe.SLA_MINUTES, realLib.OPERATIONAL_SLA_MINUTES,
  'ERDDAP probe SLA is the shared contract value');

// Mutation: pretend the shared contract changed. An importing consumer follows;
// a recopied literal cannot.
const MUTATED_SLA_MINUTES = 1234;
const MUTATED_STALE_HOURS = 7;
const stub = new Module(LIB);
stub.filename = LIB;
stub.loaded = true;
stub.exports = {
  ...realLib,
  OPERATIONAL_SLA_MINUTES: MUTATED_SLA_MINUTES,
  SAT_STALE_HOURS: MUTATED_STALE_HOURS,
};

const savedLib = require.cache[LIB];
const savedGate = require.cache[GATE];
const savedProbe = require.cache[PROBE];
require.cache[LIB] = stub;
delete require.cache[GATE];
delete require.cache[PROBE];
try {
  const mutatedGate = require(GATE);
  assert.equal(mutatedGate.MAX_AGE_MINUTES, MUTATED_SLA_MINUTES,
    'gate must consume the shared operational SLA, not a private copy');
  assert.equal(mutatedGate.PUBLIC_STALE_MINUTES, MUTATED_STALE_HOURS * 60,
    'gate must consume the shared stale window, not a private copy');

  const now = Date.parse('2026-12-11T12:00:00.000Z');
  const inside = mutatedGate.evaluateObservation(
    new Date(now - (MUTATED_SLA_MINUTES - 1) * 60000).toISOString(), now);
  assert.equal(inside.ok, true, 'mutated SLA is actually enforced by the gate logic');
  const outside = mutatedGate.evaluateObservation(
    new Date(now - (MUTATED_SLA_MINUTES + 1) * 60000).toISOString(), now);
  assert.equal(outside.ok, false, 'mutated SLA is actually enforced by the gate logic');

  const mutatedProbe = require(PROBE);
  assert.equal(mutatedProbe.SLA_MINUTES, MUTATED_SLA_MINUTES,
    'probe must consume the shared operational SLA, not a private copy');
  const probeInside = mutatedProbe.evaluateObservation(
    new Date(now - (MUTATED_SLA_MINUTES - 1) * 60000).toISOString(), now);
  assert.equal(probeInside.withinSla, true, 'mutated SLA is actually enforced by the probe logic');
  const probeOutside = mutatedProbe.evaluateObservation(
    new Date(now - (MUTATED_SLA_MINUTES + 1) * 60000).toISOString(), now);
  assert.equal(probeOutside.withinSla, false, 'mutated SLA is actually enforced by the probe logic');
} finally {
  if (savedLib) require.cache[LIB] = savedLib; else delete require.cache[LIB];
  if (savedGate) require.cache[GATE] = savedGate; else delete require.cache[GATE];
  if (savedProbe) require.cache[PROBE] = savedProbe; else delete require.cache[PROBE];
}

console.log('SATELLITE_FRESHNESS_SINGLE_SOURCE PASS');
