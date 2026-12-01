'use strict';

// Read-only ERDDAP capture-window probe.
// It samples the same Martinique sentinel bbox used by the production fetcher,
// reads the 7D and 1D observation timestamps, and NEVER writes forecast payloads.
const { getRegion } = require('../regions/index.cjs');

const SLA_MINUTES = 900;
const TIMEOUT_MS = 45000;
const DATASETS = [
  {
    id: 'AFAI_7D',
    url: 'https://cwcgom.aoml.noaa.gov/erddap/griddap/noaa_aoml_atlantic_oceanwatch_AFAI_7D.json',
  },
  {
    id: 'AFAI_1D',
    url: 'https://cwcgom.aoml.noaa.gov/erddap/griddap/noaa_aoml_atlantic_oceanwatch_AFAI_1D.json',
  },
];

function dataBboxFor(region) {
  if (!Array.isArray(region?.bbox) || region.bbox.length !== 4) {
    throw new Error('region bbox must be [lngMin, latMin, lngMax, latMax]');
  }
  const [lngMin, latMin, lngMax, latMax] = region.bbox;
  const round = (value) => Math.round(value * 100) / 100;
  return {
    latMin: round(latMin - 0.8),
    latMax: round(latMax + 0.8),
    lngMin: round(lngMin - 0.7),
    lngMax: round(lngMax + 1.2),
  };
}

function buildErddapUrl(datasetUrl, bbox) {
  return datasetUrl + '?AFAI[(last)][(' + bbox.latMin + '):(' + bbox.latMax + ')][(' + bbox.lngMin + '):(' + bbox.lngMax + ')]';
}

function parseErddapTable(payload) {
  const table = payload?.table;
  if (!table || !Array.isArray(table.columnNames) || !Array.isArray(table.rows)) {
    return { ok: false, reason: 'missing-table' };
  }

  const timeIndex = table.columnNames.indexOf('time');
  if (timeIndex < 0) return { ok: false, reason: 'missing-time-column' };

  for (const row of table.rows) {
    if (!Array.isArray(row)) continue;
    const raw = row[timeIndex];
    if (raw === null || raw === undefined || String(raw).trim() === '') continue;
    const timestampMs = Date.parse(String(raw));
    if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
      return { ok: false, reason: 'invalid-time-value' };
    }
    return { ok: true, timestamp: String(raw), timestampMs };
  }

  return { ok: false, reason: 'missing-time-value' };
}

// PROVEN source cadence (committed payload history 2026-11-19 -> 2026-12-01):
// NOAA AOML serves ONE AFAI composite per day. The grid labeled (N-1)T12:00:00Z
// becomes ERDDAP-readable shortly after 00:00Z on day N (observed landing latency
// L+12h to L+19h30m). The observation age therefore exceeds the 900-minute SLA from
// ~03:00Z until the next landing: a structural window of the source, never an
// incident. The probe must judge the source on its own cadence, not on the SLA
// alone, or it cannot tell an overnight age from a missing daily publication.
const PUBLICATION_LABEL_HOUR_UTC = 12; // every observation label is 12:00:00Z
const PUBLICATION_DEADLINE_MINUTES = 20 * 60; // (N-1)T12:00Z must be live by 08:00Z on day N

/**
 * Judge the observation against the source's own daily cadence.
 * Returns ON_CADENCE when the freshest observation is the latest label whose
 * publication deadline (label + PUBLICATION_DEADLINE_MINUTES) has passed,
 * PUBLICATION_OVERDUE when at least one expected daily publication is missing,
 * PENDING inside the landing window (no label is due yet), UNKNOWN on invalid input.
 */
function evaluatePublicationCadence(timestamp, nowMs = Date.now(), options = {}) {
  const deadlineMinutes = Number.isFinite(options.deadlineMinutes)
    ? options.deadlineMinutes
    : PUBLICATION_DEADLINE_MINUTES;
  const labelHour = Number.isInteger(options.labelHourUtc) ? options.labelHourUtc : PUBLICATION_LABEL_HOUR_UTC;

  const timestampMs = typeof timestamp === 'number'
    ? timestamp
    : Date.parse(String(timestamp ?? ''));

  if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
    return { ok: false, status: 'UNKNOWN', reason: 'invalid-or-missing-timestamp', missedPublications: null, minutesPastDeadline: null, latestDueLabel: null };
  }
  if (!Number.isFinite(nowMs) || nowMs <= 0 || timestampMs > nowMs) {
    return { ok: false, status: 'UNKNOWN', reason: 'invalid-clock-or-future-timestamp', missedPublications: null, minutesPastDeadline: null, latestDueLabel: null };
  }

  const nowDate = new Date(nowMs);
  const boundaryToday = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate(),
    labelHour,
    0,
    0,
    0,
  );

  let latestDueLabel = null;
  for (let step = 0; step < 2; step += 1) {
    const candidate = boundaryToday - step * 86400000;
    if (candidate + deadlineMinutes * 60000 <= nowMs) {
      latestDueLabel = candidate;
      break;
    }
  }

  if (latestDueLabel === null) {
    return { ok: true, status: 'PENDING', missedPublications: 0, minutesPastDeadline: null, latestDueLabel: null };
  }

  const missedPublications = Math.floor((latestDueLabel - timestampMs) / 86400000);
  const latestDueLabelIso = new Date(latestDueLabel).toISOString();
  if (missedPublications >= 1) {
    return {
      ok: true,
      status: 'PUBLICATION_OVERDUE',
      missedPublications,
      minutesPastDeadline: Math.floor((nowMs - (timestampMs + deadlineMinutes * 60000)) / 60000),
      latestDueLabel: latestDueLabelIso,
    };
  }

  return {
    ok: true,
    status: 'ON_CADENCE',
    missedPublications: 0,
    minutesPastDeadline: null,
    latestDueLabel: latestDueLabelIso,
  };
}

function evaluateObservation(timestamp, nowMs = Date.now()) {
  const timestampMs = typeof timestamp === 'number'
    ? timestamp
    : Date.parse(String(timestamp ?? ''));

  if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
    return { ok: false, reason: 'invalid-or-missing-timestamp', ageMinutes: null, status: 'UNKNOWN' };
  }
  if (!Number.isFinite(nowMs) || nowMs <= 0 || timestampMs > nowMs) {
    return { ok: false, reason: 'invalid-clock-or-future-timestamp', ageMinutes: null, status: 'UNKNOWN' };
  }

  const ageMs = nowMs - timestampMs;
  const ageMinutes = Math.floor(ageMs / 60000);
  const withinSla = ageMs <= SLA_MINUTES * 60000;
  return {
    ok: true,
    ageMinutes,
    withinSla,
    status: withinSla ? 'WITHIN_SLA' : 'OUTSIDE_SLA',
  };
}

async function probeDataset(dataset, region, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const nowMs = options.nowMs ?? Date.now();
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  const bbox = dataBboxFor(region);
  const url = buildErddapUrl(dataset.url, bbox);

  if (typeof fetchImpl !== 'function') {
    return { ok: false, dataset: dataset.id, region: region.id, reason: 'fetch-unavailable' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response?.ok) {
      return {
        ok: false,
        dataset: dataset.id,
        region: region.id,
        reason: 'http-' + (response?.status ?? 'unknown'),
      };
    }

    const parsed = parseErddapTable(await response.json());
    if (!parsed.ok) {
      return { ok: false, dataset: dataset.id, region: region.id, reason: parsed.reason };
    }

    return {
      dataset: dataset.id,
      region: region.id,
      timestamp: parsed.timestamp,
      nowMs,
      ...evaluateObservation(parsed.timestamp, nowMs),
    };
  } catch (error) {
    return {
      ok: false,
      dataset: dataset.id,
      region: region.id,
      reason: error?.name === 'AbortError' ? 'timeout' : 'request-failed: ' + (error?.message || 'unknown'),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pure alert classification over probe results.
 * - UNKNOWN (fetch/parse failure)  -> error annotation, exit 1.
 * - PUBLICATION_OVERDUE           -> error annotation, exit 1 (actionable: a daily
 *                                    NOAA publication expected by 08:00Z is missing).
 * - OUTSIDE_SLA but ON_CADENCE    -> warning only, exit 0 (the structural overnight
 *                                    age of a once-per-day source: expected, not an
 *                                    incident).
 * - WITHIN_SLA                    -> plain log line.
 */
function classifyProbeOutcome(results, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const errors = [];
  const warnings = [];
  const notes = [];

  for (const result of Array.isArray(results) ? results : []) {
    if (!result || typeof result !== 'object') continue;
    if (!result.ok) {
      errors.push(result.dataset + ': UNKNOWN (' + result.reason + ')');
      continue;
    }

    const cadence = evaluatePublicationCadence(result.timestamp, result.nowMs ?? nowMs);
    const line = result.dataset + ': ' + result.timestamp + ' | age=' + result.ageMinutes + 'm | ' + result.status + ' | cadence=' + cadence.status;

    if (cadence.status === 'PUBLICATION_OVERDUE') {
      errors.push(
        result.dataset + ': PUBLICATION_OVERDUE | freshest observation ' + result.timestamp
        + ' | age=' + result.ageMinutes + 'm | missed daily publications=' + cadence.missedPublications
        + ' | the label due since ' + cadence.latestDueLabel + ' never landed (NOAA AOML AFAI publishes (N-1)T12:00Z shortly after 00:00Z on day N)',
      );
    } else if (!result.withinSla) {
      warnings.push(line + ' | structural overnight age of a once-per-day source, not a publication failure');
    } else {
      notes.push(line);
    }
  }

  return { exitCode: errors.length > 0 ? 1 : 0, errors, warnings, notes };
}

async function main() {
  const region = getRegion('mq');
  const checkedAt = new Date().toISOString();
  const nowMs = Date.now();
  const results = await Promise.all(DATASETS.map((dataset) => probeDataset(dataset, region, { nowMs })));

  console.log('ERDDAP capture-window monitor | checkedAt=' + checkedAt + ' | sentinel=' + region.id + ' | SLA=' + SLA_MINUTES + 'm');
  console.log('Read-only: GET requests only; no payload writes, commits, FTP, Pages, Worker, or production dispatch.');

  const outcome = classifyProbeOutcome(results, { nowMs });
  for (const note of outcome.notes) console.log(note);
  for (const warning of outcome.warnings) console.log('::warning title=ERDDAP outside SLA::' + warning);
  for (const error of outcome.errors) console.error('::error title=ERDDAP freshness::' + error);

  process.exitCode = outcome.exitCode;
}

if (require.main === module) {
  main().catch((error) => {
    console.error('ERDDAP probe failed: ' + (error?.message || error));
    process.exitCode = 1;
  });
}

module.exports = {
  SLA_MINUTES,
  DATASETS,
  PUBLICATION_LABEL_HOUR_UTC,
  PUBLICATION_DEADLINE_MINUTES,
  dataBboxFor,
  buildErddapUrl,
  parseErddapTable,
  evaluateObservation,
  evaluatePublicationCadence,
  classifyProbeOutcome,
  probeDataset,
};
