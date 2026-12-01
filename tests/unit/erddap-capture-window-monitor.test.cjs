'use strict';

// Read-only ERDDAP capture-window monitor contract tests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  SLA_MINUTES,
  PUBLICATION_LABEL_HOUR_UTC,
  PUBLICATION_DEADLINE_MINUTES,
  dataBboxFor,
  buildErddapUrl,
  parseErddapTable,
  evaluateObservation,
  evaluatePublicationCadence,
  classifyProbeOutcome,
  probeDataset,
} = require('../../scripts/probe-erddap-capture-window.cjs');

const ROOT = path.resolve(__dirname, '../..');

function pathsIgnore(source) {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((line) => /^\s*paths-ignore:\s*$/.test(line));
  if (start < 0) return [];
  const keyIndent = lines[start].match(/^\s*/)[0].length;
  const itemIndent = keyIndent + 2;
  const entries = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.trim()) continue;
    const indent = line.match(/^\s*/)[0].length;
    if (indent < itemIndent) break;
    const value = line.trim();
    if (value.startsWith('#')) continue;
    const match = value.match(/^-\s*(.+)$/);
    if (!match) break;
    entries.push(match[1].trim().replace(/^['"]|['"]$/g, ''));
  }
  return entries;
}

assert.equal(SLA_MINUTES, 900, 'the probe must keep the operational SLA at 900 minutes');

const mq = { id: 'mq', bbox: [-61.3, 14.3, -60.7, 14.9] };
assert.deepEqual(dataBboxFor(mq), {
  latMin: 13.5,
  latMax: 15.7,
  lngMin: -62,
  lngMax: -59.5,
});

const url = buildErddapUrl('https://example.test/dataset.json', dataBboxFor(mq));
assert.match(url, /AFAI\[\(last\)\]/);
assert.match(url, /\(13\.5\):\(15\.7\)/);
assert.match(url, /\(-62\):\(-59\.5\)/);

const table = {
  table: {
    columnNames: ['time', 'latitude', 'longitude', 'AFAI'],
    rows: [['2026-11-05T12:00:00Z', 14.5, -60.5, 0.01]],
  },
};
assert.deepEqual(parseErddapTable(table), {
  ok: true,
  timestamp: '2026-11-05T12:00:00Z',
  timestampMs: Date.parse('2026-11-05T12:00:00Z'),
});
assert.equal(parseErddapTable({ table: { columnNames: ['latitude'], rows: [[14.5]] } }).reason, 'missing-time-column');
assert.equal(parseErddapTable({ table: { columnNames: ['time'], rows: [] } }).reason, 'missing-time-value');
assert.equal(parseErddapTable({ table: { columnNames: ['time'], rows: [['not-a-date']] } }).reason, 'invalid-time-value');

const boundaryNow = Date.parse('2026-11-06T03:00:00Z');
assert.deepEqual(evaluateObservation('2026-11-05T12:00:00Z', boundaryNow), {
  ok: true,
  ageMinutes: 900,
  withinSla: true,
  status: 'WITHIN_SLA',
});
assert.equal(evaluateObservation('2026-11-05T12:00:00Z', boundaryNow + 1).status, 'OUTSIDE_SLA');
assert.equal(evaluateObservation('not-a-date', boundaryNow).status, 'UNKNOWN');
assert.equal(evaluateObservation('2026-11-06T04:00:00Z', boundaryNow).status, 'UNKNOWN');

// --- Source cadence: proven daily publication (N-1)T12:00Z lands after 00:00Z ---
assert.equal(PUBLICATION_LABEL_HOUR_UTC, 12, 'observation labels are always 12:00:00Z');
assert.equal(PUBLICATION_DEADLINE_MINUTES, 1200, 'a daily publication is expected by label+20h (08:00Z)');
assert.ok(PUBLICATION_DEADLINE_MINUTES > SLA_MINUTES, 'the cadence deadline must outlive the structural 900-minute SLA window');

// Inside the landing window no label is due yet: never alert before 08:00Z.
assert.equal(evaluatePublicationCadence('2026-11-30T12:00:00Z', Date.parse('2026-12-01T05:00:00Z')).status, 'PENDING');
assert.equal(evaluatePublicationCadence('2026-11-30T12:00:00Z', Date.parse('2026-12-01T07:59:00Z')).status, 'PENDING');

// Healthy day: the expected label landed before its 08:00Z deadline.
const healthyCadence = evaluatePublicationCadence('2026-11-30T12:00:00Z', Date.parse('2026-12-01T09:00:00Z'));
assert.equal(healthyCadence.status, 'ON_CADENCE');
assert.equal(healthyCadence.missedPublications, 0);
assert.equal(healthyCadence.latestDueLabel, '2026-11-30T12:00:00.000Z');

// A landing inside the deadline (observed latency label+12h to label+19h30m) stays ON_CADENCE.
assert.equal(evaluatePublicationCadence('2026-11-30T12:00:00Z', Date.parse('2026-12-01T08:30:00Z')).status, 'ON_CADENCE');

// An early publication (fresher than the latest due label) is not a breach.
assert.equal(evaluatePublicationCadence('2026-12-01T12:00:00Z', Date.parse('2026-12-01T13:00:00Z')).status, 'ON_CADENCE');

// One missed daily publication: today's expected label never landed.
const overdueOne = evaluatePublicationCadence('2026-11-30T12:00:00Z', Date.parse('2026-12-02T09:00:00Z'));
assert.equal(overdueOne.status, 'PUBLICATION_OVERDUE');
assert.equal(overdueOne.missedPublications, 1);
assert.equal(overdueOne.minutesPastDeadline, 1500);
assert.equal(overdueOne.latestDueLabel, '2026-12-01T12:00:00.000Z');

// Two missed daily publications.
const overdueTwo = evaluatePublicationCadence('2026-11-29T12:00:00Z', Date.parse('2026-12-02T09:00:00Z'));
assert.equal(overdueTwo.status, 'PUBLICATION_OVERDUE');
assert.equal(overdueTwo.missedPublications, 2);

// Invalid input stays fail-closed.
assert.equal(evaluatePublicationCadence('not-a-date', Date.parse('2026-12-01T09:00:00Z')).status, 'UNKNOWN');
assert.equal(evaluatePublicationCadence('2026-12-02T12:00:00Z', Date.parse('2026-12-01T09:00:00Z')).status, 'UNKNOWN');

// --- Alert classification: only a missing publication is actionable (exit 1) ---
const healthyResult = { ok: true, dataset: 'AFAI_7D', timestamp: '2026-11-30T12:00:00Z', ageMinutes: 60, withinSla: true, status: 'WITHIN_SLA' };
const structuralResult = { ok: true, dataset: 'AFAI_7D', timestamp: '2026-11-30T12:00:00Z', ageMinutes: 1832, withinSla: false, status: 'OUTSIDE_SLA' };
const unknownResult = { ok: false, dataset: 'AFAI_7D', reason: 'http-404' };

const healthyOutcome = classifyProbeOutcome([healthyResult], { nowMs: Date.parse('2026-12-01T01:00:00Z') });
assert.equal(healthyOutcome.exitCode, 0);
assert.deepEqual(healthyOutcome.errors, []);
assert.deepEqual(healthyOutcome.warnings, []);

// OUTSIDE_SLA but ON_CADENCE: the structural overnight age must warn, never fail.
const structuralOutcome = classifyProbeOutcome([structuralResult], { nowMs: Date.parse('2026-12-01T09:00:00Z') });
assert.equal(structuralOutcome.exitCode, 0);
assert.equal(structuralOutcome.warnings.length, 1);
assert.match(structuralOutcome.warnings[0], /structural overnight age/);
assert.deepEqual(structuralOutcome.errors, []);

// A missing daily publication must fail with an actionable error annotation.
const overdueOutcome = classifyProbeOutcome([structuralResult], { nowMs: Date.parse('2026-12-02T09:00:00Z') });
assert.equal(overdueOutcome.exitCode, 1);
assert.equal(overdueOutcome.errors.length, 1);
assert.match(overdueOutcome.errors[0], /PUBLICATION_OVERDUE/);
assert.match(overdueOutcome.errors[0], /missed daily publications=1/);

// A fetch/parse failure must fail the run.
const unknownOutcome = classifyProbeOutcome([unknownResult], { nowMs: Date.parse('2026-12-01T09:00:00Z') });
assert.equal(unknownOutcome.exitCode, 1);
assert.match(unknownOutcome.errors[0], /UNKNOWN \(http-404\)/);

(async () => {
  let requestedUrl = '';
  const mocked = await probeDataset(
    { id: 'AFAI_7D', url: 'https://example.test/afai.json' },
    mq,
    {
      nowMs: boundaryNow,
      fetchImpl: async (requestUrl, options) => {
        requestedUrl = requestUrl;
        assert.equal(options.method, 'GET');
        return { ok: true, status: 200, json: async () => table };
      },
    },
  );
  assert.equal(mocked.status, 'WITHIN_SLA');
  assert.match(requestedUrl, /AFAI\[\(last\)\]/);

  const workflow = fs.readFileSync(
    path.join(ROOT, '.github/workflows/erddap-capture-window-monitor.yml'),
    'utf8',
  );
  const daily = fs.readFileSync(
    path.join(ROOT, '.github/workflows/daily-copernicus.yml'),
    'utf8',
  );
  const production = fs.readFileSync(
    path.join(ROOT, '.github/workflows/cloudflare-production.yml'),
    'utf8',
  );
  const probeSource = fs.readFileSync(
    path.join(ROOT, 'scripts/probe-erddap-capture-window.cjs'),
    'utf8',
  );

  // The probe must run inside the post-deadline window (08:00Z onward), the only
  // window where a missing daily NOAA publication is distinguishable from the
  // structural overnight age of a once-per-day source.
  assert.match(workflow, /cron:\s*['"]\*\/15 8-10 \* \* \*['"]/);
  const cronMatch = workflow.match(/cron:\s*['"]([^'"]+)['"]/);
  assert.ok(cronMatch, 'the probe workflow must keep a schedule');
  const cronFields = cronMatch[1].trim().split(/\s+/);
  assert.equal(cronFields.length, 5, 'the probe cron must stay a 5-field schedule');
  assert.equal(cronFields[0], '*/15');
  const windowHours = cronFields[1];
  assert.match(windowHours, /^\d+-\d+$/, 'the probe window must be an explicit hour range');
  const [windowStart, windowEnd] = windowHours.split('-').map(Number);
  const deadlineHourUtc = (PUBLICATION_LABEL_HOUR_UTC + PUBLICATION_DEADLINE_MINUTES / 60) % 24;
  assert.equal(windowStart, deadlineHourUtc, 'the window must start at the publication deadline hour (08:00Z)');
  assert.ok(windowEnd >= windowStart && windowEnd <= 23, 'the window must end at a valid UTC hour');
  assert.match(workflow, /permissions:\s*\n\s+contents:\s+read/);
  assert.doesNotMatch(workflow, /secrets\.|workflow_run|cloudflare-production|trigger-production-deploy|manual-ftp-deploy/);
  assert.doesNotMatch(probeSource, /writeFileSync|appendFileSync|git push|trigger-production-deploy|manual-ftp-deploy/);

  const probeWorkflowPath = '.github/workflows/erddap-capture-window-monitor.yml';
  const probeTestPath = 'tests/unit/erddap-capture-window-monitor.test.cjs';
  const probeScriptPath = 'scripts/probe-erddap-capture-window.cjs';
  for (const [name, source] of [['daily-copernicus.yml', daily], ['cloudflare-production.yml', production]]) {
    const ignored = pathsIgnore(source);
    assert.ok(ignored.includes(probeWorkflowPath), name + ' must ignore the read-only monitor workflow on push');
    assert.ok(ignored.includes(probeTestPath), name + ' must ignore the monitor guard test on push');
    assert.ok(ignored.includes(probeScriptPath), name + ' must ignore the read-only probe script on push');
  }

  console.log('PASS: ERDDAP probe is read-only, keeps the 900-minute SLA, and cannot trigger production deployment.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
