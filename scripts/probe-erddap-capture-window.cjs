'use strict';

// Read-only ERDDAP capture-window probe.
// It samples the same Martinique sentinel bbox used by the production fetcher,
// reads the 7D and 1D observation timestamps, and NEVER writes forecast payloads.
const { getRegion } = require('../regions/index.cjs');
// Source-cadence vocabulary is shared with the production Sentinel
// (scripts/lib/publication-cadence.cjs) — single source of truth, never a copy.
const {
  PUBLICATION_LABEL_HOUR_UTC,
  PUBLICATION_DEADLINE_MINUTES,
  evaluatePublicationCadence,
} = require('./lib/publication-cadence.cjs');
// The operational SLA (900 min) is owned by scripts/lib/satellite-freshness.cjs,
// the same contract the production fetcher, the Sentinel and the deployment gate
// consume. Never recopy the value: an importing consumer follows the shared
// contract, a literal copy silently diverges.
const { OPERATIONAL_SLA_MINUTES } = require('./lib/satellite-freshness.cjs');

const SLA_MINUTES = OPERATIONAL_SLA_MINUTES;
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

// Source-cadence rationale and evaluatePublicationCadence() live in the shared
// vocabulary (scripts/lib/publication-cadence.cjs): NOAA AOML publishes ONE AFAI
// composite per day, so the 900-minute SLA is structurally exceeded overnight —
// the probe must judge the source on its own cadence, not on the SLA alone, or
// it cannot tell an overnight age from a missing daily publication.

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
