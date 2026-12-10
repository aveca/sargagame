'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sentinel = require('../../scripts/autopilot/live-production-sentinel.cjs');

const originalFetch = global.fetch;
let assertions = 0;
function check(condition, message) {
  assertions++;
  assert.ok(condition, message);
}


const workflowPath = path.resolve(__dirname, '../../.github/workflows/live-production-sentinel.yml');
const workflowSource = fs.readFileSync(workflowPath, 'utf8');
check(workflowSource.includes('wrangler@latest tail'), 'Sentinel still captures bounded Wrangler tail sessions');
check(workflowSource.includes('--status=error'), 'Sentinel keeps the error-only tail filter');
check(!workflowSource.includes('--sampling-rate=1'), 'Sentinel never passes the invalid explicit sampling-rate=1 argument');


(async () => {
  // Horloge déterministe (mission SG-P1-002) : 2026-12-01T19:40:00Z.
  // Les libellés NOAA AOML sont (N-1)T12:00:00Z, publiables jusqu'à 08:00Z le
  // lendemain — les fixtures sont alignés sur ces libellés pour que la
  // classification de cadence soit stable, quel que soit l'heure d'exécution.
  const NOW_MS = Date.parse('2026-12-01T19:40:00.000Z');
  const LABEL_TODAY = '2026-11-30T12:00:00.000Z';   // dernière publication de la source (age 1900 min)
  const LABEL_TWO_DAYS_AGO = '2026-11-29T12:00:00.000Z'; // une publication manquée (age 3340 min)
  const payload = {
    source: 'erddap-live',
    updatedAt: new Date(NOW_MS - 2 * 60 * 1000).toISOString(),
    erddapTimestamp: LABEL_TWO_DAYS_AGO,
    dataAgeMinutes: 3340,
    stale: true,
  };

  global.fetch = async (url) => ({
    status: 200,
    text: async () => String(url).endsWith('/api/copernicus/sargassum.json')
      ? JSON.stringify(payload)
      : 'ok',
  });

  try {
    // (a) Publication RÉELLEMENT manquée : deux libellés de retard, deadline
    //     08:00Z dépassée => vraie alerte (fail-closed conservé).
    const overdue = await sentinel.checkDomain('example.test', { nowMs: NOW_MS });
    check(overdue.publicationAgeMinutes === 2, 'fresh updatedAt is reported as publication age only');
    check(overdue.satelliteAgeMinutes >= 36 * 60, 'satellite age is recalculated from erddapTimestamp');
    check(overdue.operationalFreshness.status === 'OPERATIONAL_SLA_BREACHED', 'fresh publication cannot hide a satellite observation beyond the 900-minute SLA');
    check(overdue.operationalFreshness.cause === 'PUBLICATION_OVERDUE', 'a missing daily publication is classified PUBLICATION_OVERDUE');
    check(overdue.errors.length === 0, 'stale satellite data is not misclassified as an HTTP error');
    check(overdue.httpOk === true, 'HTTP and JSON health remain true when the endpoint responds with valid JSON');
    check(overdue.ok === false, 'overall domain status is degraded when the publication is actually overdue');

    // (b) Âge OVERNIGHT structurel : la dernière publication de la source est
    //     en ligne (ON_CADENCE), l'âge dépasse le SLA 900 min — qui n'est PAS
    //     abaissé. Le domaine reste sain, le dépassement reste compté.
    payload.erddapTimestamp = LABEL_TODAY;
    const structural = await sentinel.checkDomain('example.test', { nowMs: NOW_MS });
    check(structural.satelliteAgeMinutes === 1900, 'overnight age is measured exactly from the label (31h40)');
    check(structural.operationalFreshness.status === 'OPERATIONAL_SLA_BREACHED', 'the 900-minute SLA breach stays explicit for an overnight age');
    check(structural.operationalFreshness.ok === false, 'the breach itself is never hidden (only its cause is named)');
    check(structural.operationalFreshness.cause === 'STRUCTURAL_CADENCE', 'overnight age is classified STRUCTURAL_CADENCE (one composite per day)');
    check(structural.ok === true, 'a domain serving the latest source publication is healthy');

    // (c) Fenêtre d'atterrissage (04:00Z) + observation de plusieurs jours : le
    //     libellé de la veille n'est pas encore dû, mais celui d'avant-hier l'est
    //     depuis 20 h. Une panne réelle ne doit JAMAIS être excusée
    //     STRUCTURAL_CADENCE avant 08:00Z (régression : PENDING par construction).
    const WINDOW_NOW_MS = Date.parse('2026-12-01T04:00:00.000Z');
    payload.updatedAt = new Date(WINDOW_NOW_MS - 2 * 60 * 1000).toISOString();
    payload.erddapTimestamp = '2026-11-26T12:00:00.000Z'; // plusieurs libellés de retard
    const windowGap = await sentinel.checkDomain('example.test', { nowMs: WINDOW_NOW_MS });
    check(windowGap.operationalFreshness.status === 'OPERATIONAL_SLA_BREACHED', 'the 900-minute SLA stays breached inside the landing window');
    check(windowGap.operationalFreshness.cause === 'PUBLICATION_OVERDUE', 'a multi-day gap is never excused as structural inside the landing window');
    check(windowGap.ok === false, 'a domain missing several daily publications is unhealthy even before 08:00Z');

    // (c2) Même fenêtre, retard structurel d'un seul libellé : PENDING reste
    //      structurel et n'alerte pas avant la deadline 08:00Z.
    payload.erddapTimestamp = LABEL_TODAY;
    const windowStructural = await sentinel.checkDomain('example.test', { nowMs: WINDOW_NOW_MS });
    check(windowStructural.operationalFreshness.cause === 'STRUCTURAL_CADENCE', 'the single overnight lag stays structural inside the landing window');
    check(windowStructural.ok === true, 'the landing window still does not raise a false alert');

    payload.updatedAt = new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString();
    payload.erddapTimestamp = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const fresh = await sentinel.checkDomain('example.test');
    check(fresh.publicationAgeMinutes >= 20 * 60, 'old publication time remains visible for diagnosis');
    check(fresh.satelliteAgeMinutes < 12 * 60, 'recent satellite timestamp remains fresh');
    check(fresh.operationalFreshness.status === 'WITHIN_SLA', 'fresh observation is explicitly within the operational SLA');
    check(fresh.errors.length === 0 && fresh.httpOk === true, 'old updatedAt alone does not make HTTP health fail');
    check(fresh.ok === true, 'old publication time does not block a genuinely fresh satellite observation');

    global.fetch = async (url) => ({
      status: 200,
      text: async () => String(url).endsWith('/api/copernicus/sargassum.json') ? '{"source":' : 'ok',
    });
    const malformed = await sentinel.checkDomain('example.test');
    check(malformed.ok === false, 'HTTP 200 with malformed JSON fails closed');
    check(malformed.errors.some(error => error.startsWith('sargassum.json JSON invalide')), 'malformed JSON has an explicit error');

    const tailDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-sentinel-tail-'));
    try {
      fs.writeFileSync(path.join(tailDir, 'tail-status.txt'),
        sentinel.EXPECTED_TAIL_WORKERS.map(worker => worker + '=1').join('\n') + '\n');
      fs.writeFileSync(path.join(tailDir, 'tail-errors.txt'),
        sentinel.EXPECTED_TAIL_WORKERS.map(worker => 'TAIL_COMMAND_ERROR=' + worker + ' exit=1').join('\n') + '\n');
      for (const worker of sentinel.EXPECTED_TAIL_WORKERS) {
        fs.writeFileSync(path.join(tailDir, worker + '.jsonl'), 'wrangler tail failed: unauthorized\n');
      }

      const failedTail = sentinel.parseTailDir(tailDir);
      check(failedTail.commandErrors.length === 6, 'non-zero Wrangler tail exits are recorded for all six workers');
      check(failedTail.missing.length === 0, 'failed commands are distinct from missing evidence files');
      const report = sentinel.buildReport({
        domains: [{ domain: 'example.test', ok: true, errors: [], ts: '2026-10-28T00:00:00.000Z' }],
        ciFailures: { ok: true, failures: [] },
        tail: failedTail,
        localErrors: [],
        at: '2026-10-28T00:00:00.000Z',
      });
      check(report.sensor.ok === false, 'failed Wrangler commands cannot produce a healthy sensor');
      check(report.sensor.status === 'NOT_PROVEN', 'failed sensor capture is explicitly NOT_PROVEN');
      check(report.ok === true, 'sensor permission/CLI failure does not fabricate a live incident');
      check(report.incidents.length === 0, 'sensor failure is not misclassified as a Worker exception');

      fs.writeFileSync(path.join(tailDir, 'tail-status.txt'),
        sentinel.EXPECTED_TAIL_WORKERS.map(worker => worker + '=124').join('\n') + '\n');
      fs.writeFileSync(path.join(tailDir, 'tail-errors.txt'), '');
      for (const worker of sentinel.EXPECTED_TAIL_WORKERS) {
        fs.writeFileSync(path.join(tailDir, worker + '.jsonl'), '');
      }
      const boundedTail = sentinel.parseTailDir(tailDir);
      check(boundedTail.commandErrors.length === 0, 'expected bounded timeout exit 124 is not treated as command failure');
      check(boundedTail.missing.length === 0, 'empty bounded no-event captures remain valid when status proves completion');
      check(sentinel.buildReport({
        domains: [{ domain: 'example.test', ok: true, errors: [], ts: '2026-10-28T00:00:00.000Z' }],
        ciFailures: { ok: true, failures: [] },
        tail: boundedTail,
        localErrors: [],
        at: '2026-10-28T00:00:00.000Z',
      }).sensor.ok === true, 'bounded successful tail window can prove the sensor');

      fs.writeFileSync(path.join(tailDir, 'tail-status.txt'),
        sentinel.EXPECTED_TAIL_WORKERS.slice(1).map(worker => worker + '=124').join('\n') + '\n');
      const missingStatus = sentinel.parseTailDir(tailDir);
      check(missingStatus.missing.includes('status:' + sentinel.EXPECTED_TAIL_WORKERS[0]),
        'missing per-worker exit status leaves sensor NOT_PROVEN');
    } finally {
      fs.rmSync(tailDir, { recursive: true, force: true });
    }

    console.log(`LIVE_SATELLITE_FRESHNESS_SENTINEL_TESTS PASS (${assertions} assertions)`);
  } finally {
    global.fetch = originalFetch;
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
