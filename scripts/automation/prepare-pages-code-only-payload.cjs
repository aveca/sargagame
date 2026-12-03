#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getRegion } = require('../../regions/index.cjs');
const { refreshSatellitePayload, satelliteFreshness } = require('../lib/satellite-freshness.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const METADATA_FIELDS = new Set(['dataAgeMinutes', 'stale']);

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}

function dataSignature(payload) {
  const copy = { ...payload };
  for (const key of METADATA_FIELDS) delete copy[key];
  return JSON.stringify(canonical(copy));
}

/**
 * Build a code-only payload from the exact currently served production payload.
 * Only dataAgeMinutes/stale may change. Observation values, forecasts, source,
 * erddapTimestamp and updatedAt are copied byte-for-byte at the JSON value level.
 */
function preparePayload(livePayload, now = Date.now()) {
  if (!livePayload || typeof livePayload !== 'object' || Array.isArray(livePayload)) {
    throw new Error('live payload must be a JSON object');
  }
  const payload = structuredClone(livePayload);
  if (payload.source === 'erddap-live') {
    refreshSatellitePayload(payload, now);
  } else {
    // Unknown/fallback sources can never be presented as current.
    payload.dataAgeMinutes = null;
    payload.stale = true;
  }
  if (dataSignature(payload) !== dataSignature(livePayload)) {
    throw new Error('code-only payload changed a non-metadata field');
  }
  return payload;
}

/**
 * Fail closed on anything that is not a real satellite payload object.
 * `null`, an array, a bare string or an error envelope of the wrong shape must
 * never reach the artifact: the release gate must not publish "no data" as if
 * it were an observation.
 */
function assertPayloadObject(payload, label) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(label + ' live payload is not a JSON object');
  }
  return payload;
}

/**
 * A 200 response can still be an error envelope (`{"ok":false,...}`) or an
 * empty shell. Publishing it would replace a working regional payload with
 * "no data", so the release refuses instead of deploying a degraded artifact.
 * A fallback source is still allowed as long as it carries real beach data.
 */
function assertSatellitePayload(payload, label) {
  const levels = Array.isArray(payload.levels) && payload.levels.length > 0;
  const beaches = Array.isArray(payload.beaches) && payload.beaches.length > 0;
  const weekly = payload.weekly
    && typeof payload.weekly === 'object'
    && !Array.isArray(payload.weekly)
    && Object.keys(payload.weekly).length > 0;
  if (!levels && !beaches && !weekly) {
    throw new Error(label + ' live payload carries no beach observation data');
  }
  return payload;
}

/** Exact public URL for a region; the six domains serve the payload at `/api/copernicus/sargassum.json`. */
function livePayloadUrl(region) {
  if (!region || !region.domain) throw new Error('region domain missing');
  return 'https://' + region.domain + '/api/copernicus/sargassum.json';
}

async function fetchVerifiedLivePayload(url, fetchImpl = fetch, now = Date.now()) {
  const headers = {
    accept: 'application/json',
    'user-agent': 'Sargagame-Pages-Code-Only-Release/1.0',
  };
  const normalResponse = await fetchImpl(url, {
    headers,
    signal: AbortSignal.timeout(20000),
  });
  if (!normalResponse.ok) {
    throw new Error('normal live payload fetch failed: HTTP ' + normalResponse.status);
  }

  let normalPayload;
  try {
    normalPayload = await normalResponse.json();
  } catch {
    throw new Error('normal live payload response is not valid JSON');
  }
  assertPayloadObject(normalPayload, 'normal');
  assertSatellitePayload(normalPayload, 'normal');

  const cacheBustUrl = new URL(url);
  cacheBustUrl.searchParams.set('_sg_verify', String(now));
  const cacheBustResponse = await fetchImpl(cacheBustUrl.toString(), {
    headers: {
      ...headers,
      'cache-control': 'no-cache, no-store',
      pragma: 'no-cache',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
  });
  if (!cacheBustResponse.ok) {
    throw new Error('cache-busted live payload fetch failed: HTTP ' + cacheBustResponse.status);
  }

  let cacheBustPayload;
  try {
    cacheBustPayload = await cacheBustResponse.json();
  } catch {
    throw new Error('cache-busted live payload response is not valid JSON');
  }
  assertPayloadObject(cacheBustPayload, 'cache-busted');
  assertSatellitePayload(cacheBustPayload, 'cache-busted');

  if (dataSignature(normalPayload) !== dataSignature(cacheBustPayload)) {
    throw new Error('normal and cache-busted live payloads differ outside freshness metadata');
  }
  return cacheBustPayload;
}

async function main() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--region');
  const regionId = idx >= 0 ? args[idx + 1] : process.env.VITE_REGION || process.env.REGION;
  if (!regionId) throw new Error('Usage: node scripts/automation/prepare-pages-code-only-payload.cjs --region <id>');

  const region = getRegion(regionId);
  if (!region.domain || !region.ftpDir) throw new Error('region domain/ftpDir missing: ' + regionId);

  const livePayload = await fetchVerifiedLivePayload(livePayloadUrl(region));
  const payload = preparePayload(livePayload);

  const output = path.join(ROOT, region.ftpDir, 'api', 'copernicus', 'sargassum.json');
  if (!fs.existsSync(path.dirname(output))) {
    throw new Error('prepared regional API directory missing: ' + path.dirname(output));
  }
  fs.writeFileSync(output, JSON.stringify(payload), 'utf8');

  const written = JSON.parse(fs.readFileSync(output, 'utf8'));
  if (dataSignature(written) !== dataSignature(livePayload)) {
    throw new Error('prepared payload differs from current production data for ' + regionId);
  }
  if (written.source === 'erddap-live') {
    const expected = satelliteFreshness(written.erddapTimestamp);
    if (written.dataAgeMinutes !== expected.dataAgeMinutes) throw new Error('dataAgeMinutes not recomputed for ' + regionId);
    if (written.stale !== expected.stale) throw new Error('stale marker not recomputed for ' + regionId);
  } else if (written.stale !== true || written.dataAgeMinutes !== null) {
    throw new Error('non-live source must be marked stale/unknown for ' + regionId);
  }

  console.log(JSON.stringify({
    region: regionId,
    domain: region.domain,
    source: written.source || 'unknown',
    erddapTimestamp: written.erddapTimestamp || null,
    dataAgeMinutes: written.dataAgeMinutes,
    stale: written.stale,
    nonMetadataFieldsPreserved: true,
    dualReadVerified: true,
    output: path.relative(ROOT, output),
  }));
}
if (require.main === module) {
  main().catch(error => {
    console.error('PAGES_CODE_ONLY_PAYLOAD_FAIL: ' + error.message);
    process.exitCode = 1;
  });
}

module.exports = { METADATA_FIELDS, dataSignature, preparePayload, fetchVerifiedLivePayload, livePayloadUrl, assertPayloadObject, assertSatellitePayload };
