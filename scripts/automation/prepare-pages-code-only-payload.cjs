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
 * Double lecture de concordance (issue #1616) : une lecture normale puis une
 * lecture cache-bustée (_sg_verify + no-store). Les deux réponses doivent
 * porter la même signature de données (hors dataAgeMinutes/stale) ; toute
 * divergence scientifique, HTTP non-2xx ou JSON invalide fait échouer la
 * préparation — aucun fichier n'est écrit. La réponse cache-bustée concordante
 * sert ensuite de base au payload préparé.
 */
async function fetchLivePayload(region, fetchImpl = fetch) {
  const base = 'https://' + region.domain + '/api/copernicus/sargassum.json';
  const headers = { accept: 'application/json', 'cache-control': 'no-cache', pragma: 'no-cache', 'user-agent': 'Sargagame-Pages-Code-Only-Release/1.0' };
  const get = async (url, bust) => {
    const opts = { headers, signal: AbortSignal.timeout(20000) };
    if (bust) opts.cache = 'no-store';
    const res = await fetchImpl(url, opts);
    if (!res.ok) throw new Error('live payload fetch failed for ' + region.id + ': HTTP ' + res.status + ' (' + (bust ? 'cache-busted' : 'normal') + ')');
    const payload = await res.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('live payload is not a JSON object for ' + region.id + ' (' + (bust ? 'cache-busted' : 'normal') + ')');
    }
    return payload;
  };
  const normal = await get(base, false);
  const busted = await get(base + '?_sg_verify=' + Date.now(), true);
  if (dataSignature(normal) !== dataSignature(busted)) {
    throw new Error('live payload divergence between normal and cache-busted reads for ' + region.id);
  }
  return busted;
}

async function main() {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--region');
  const regionId = idx >= 0 ? args[idx + 1] : process.env.VITE_REGION || process.env.REGION;
  if (!regionId) throw new Error('Usage: node scripts/automation/prepare-pages-code-only-payload.cjs --region <id>');

  const region = getRegion(regionId);
  if (!region.domain || !region.ftpDir) throw new Error('region domain/ftpDir missing: ' + regionId);

  const livePayload = await fetchLivePayload(region);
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
    output: path.relative(ROOT, output),
  }));
}

if (require.main === module) {
  main().catch(error => {
    console.error('PAGES_CODE_ONLY_PAYLOAD_FAIL: ' + error.message);
    process.exitCode = 1;
  });
}

module.exports = { METADATA_FIELDS, dataSignature, preparePayload, fetchLivePayload };
