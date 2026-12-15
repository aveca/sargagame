'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PDV = require('../../scripts/autopilot/post-deploy-verify.cjs');
const { satelliteFreshness } = require('../../scripts/lib/satellite-freshness.cjs');

const source = fs.readFileSync(path.join(__dirname, '../../scripts/autopilot/post-deploy-verify.cjs'), 'utf8');
let assertions = 0;
function check(condition, message) {
  assertions++;
  assert.ok(condition, message);
}

const now = Date.parse('2026-10-27T00:33:49.000Z');
const payload = {
  source: 'erddap-live',
  updatedAt: '2026-10-26T22:45:47.765Z',
  erddapTimestamp: '2026-10-25T12:00:00.000Z',
  dataAgeMinutes: 2086,
  stale: false,
};
const stale = PDV.checkSatelliteFreshness(payload, now);
check(stale.status === 'FAILED', 'âge hors SLA en cadence structurelle (PENDING, aucun libellé échu) → FAILED (SLA réel reporté, jamais masqué), non bloquant au stade domaine car cause STRUCTURAL_CADENCE');
check(stale.ageMinutes === 2193, 'satellite age is recomputed in exact ms from erddapTimestamp (floor diagnostic), not the frozen rounded dataAgeMinutes field');
check(stale.cadenceCause === 'STRUCTURAL_CADENCE', 'cause de dépassement nommée : STRUCTURAL_CADENCE');
check(/périmée/.test(stale.detail), 'stale observation reports an explicit reason');
check(/STRUCTURAL_CADENCE/.test(stale.detail), 'détail mentionne la cause STRUCTURAL_CADENCE');

const fresh = PDV.checkSatelliteFreshness({
  ...payload,
  erddapTimestamp: '2026-10-26T12:33:49.000Z',
}, now);
check(fresh.status === 'VERIFIED' && fresh.ageMinutes === 720, 'a 12-hour observation passes the 900-minute operational SLA');

const boundary = PDV.checkSatelliteFreshness({
  ...payload,
  erddapTimestamp: '2026-10-25T12:33:49.000Z',
}, now);
check(boundary.status === 'FAILED', '36h observation hors SLA en PENDING (libellé non encore échu) → FAILED (SLA réel reporté, jamais masqué), non bloquant au stade domaine car cause STRUCTURAL_CADENCE');
check(boundary.ageMinutes === 2160, 'satellite age recomputed at 36h floor');
check(boundary.cadenceCause === 'STRUCTURAL_CADENCE', 'cause nommée STRUCTURAL_CADENCE pour âge structurel');
check(boundary.detail.includes('> 900min') && !boundary.detail.includes('>= 900min'), 'post-deploy freshness reports the exact-ms boundary (900min exact is fresh, strictly greater fails)');

check(PDV.checkSatelliteFreshness({ ...payload, erddapTimestamp: null }, now).status === 'FAILED', 'missing satellite timestamp fails closed');
check(PDV.checkSatelliteFreshness({ ...payload, erddapTimestamp: 'not-a-date' }, now).status === 'FAILED', 'invalid satellite timestamp fails closed');
check(PDV.checkSatelliteFreshness({ ...payload, erddapTimestamp: '2026-10-27T01:00:00.000Z' }, now).status === 'FAILED', 'future satellite timestamp fails closed');
check(PDV.checkSatelliteFreshness({ source: 'reference', updatedAt: payload.updatedAt }, now).status === 'NOT_VERIFIED', 'non-live reference payload is not falsely certified as satellite-fresh');
check(source.includes("set('satellite_freshness', satelliteCheck.status, satelliteCheck.detail)"), 'post-deploy verifier wires satellite freshness into the per-domain gate');
check(PDV.describeHttpProbe({ ok: true, status: 200 }) === '', 'HTTP 200 with successful curl is accepted');
check(PDV.describeHttpProbe({ ok: true, status: 404 }) === 'HTTP 404', 'a completed HTTP 404 is reported as an HTTP response');
check(PDV.describeHttpProbe({ ok: false, status: 200, error: 'Operation timed out\nextra detail' }) === 'curl exited non-zero after HTTP 200: Operation timed out', 'curl transport failure is not mislabeled as an unavailable HTTP asset when a status was printed');
check(PDV.describeHttpProbe({ ok: false, status: 0, error: 'Could not resolve host\nextra detail' }) === 'curl exited non-zero: Could not resolve host', 'transport failure without an HTTP status preserves the curl error');
check(source.includes('referenced asset probe failed:'), 'asset verification reports transport failure separately from HTTP status');

// Frontières exactes en millisecondes (revue PR #1645) : la décision
// opérationnelle ne doit jamais dépendre d'un âge arrondi en minutes.
const boundaryNow = Date.parse('2026-10-27T12:00:00.000Z');
const atAgeMs = (ageMs) => ({ source: 'erddap-live', erddapTimestamp: new Date(boundaryNow - ageMs).toISOString() });
check(PDV.checkSatelliteFreshness(atAgeMs(899 * 60000 + 59999), boundaryNow).status === 'VERIFIED', '899min 59.999s is within the exact-ms operational SLA');
const exact900 = PDV.checkSatelliteFreshness(atAgeMs(900 * 60000), boundaryNow);
check(exact900.status === 'VERIFIED' && exact900.ageMinutes === 900, 'exactly 900min is within the operational SLA (exact-ms decision, not rounded >=)');
const over900 = PDV.checkSatelliteFreshness(atAgeMs(900 * 60000 + 1), boundaryNow);
check(over900.status === 'FAILED' && over900.ageMinutes === 900, '900min + 1ms hors SLA mais cadence ON_CADENCE → FAILED (SLA réel reporté, jamais masqué), non bloquant car cause STRUCTURAL_CADENCE');
check(over900.cadenceCause === 'STRUCTURAL_CADENCE', 'cause nommée STRUCTURAL_CADENCE pour 900min+1ms en cadence');
// Marqueur public stale (2160 min) : indépendant, inchangé.
check(satelliteFreshness(new Date(boundaryNow - 2159 * 60000).toISOString(), boundaryNow).stale === false, '2159min is not publicly stale');
check(satelliteFreshness(new Date(boundaryNow - 2160 * 60000).toISOString(), boundaryNow).stale === true, '2160min exactly is publicly stale');
check(satelliteFreshness(new Date(boundaryNow - 2161 * 60000).toISOString(), boundaryNow).stale === true, '2161min is publicly stale');

console.log(`POST_DEPLOY_SATELLITE_FRESHNESS_TESTS PASS (${assertions} assertions)`);
