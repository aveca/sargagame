'use strict';

const assert = require('node:assert/strict');
const { fetchVerifiedLivePayload } = require('../../scripts/automation/prepare-pages-code-only-payload.cjs');

const base = {
  source: 'erddap-live',
  updatedAt: '2026-12-03T03:00:00.000Z',
  erddapTimestamp: '2026-12-02T12:00:00.000Z',
  dataAgeMinutes: 900,
  stale: false,
  levels: [{ id: 'beach-1', status: 'watch', score: 42, confidence: 3 }],
  weekly: { 'beach-1': [{ date: '2026-12-03', status: 'watch' }] },
};

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

async function rejectsWith(fetchImpl, pattern) {
  await assert.rejects(
    () => fetchVerifiedLivePayload('https://example.test/api/copernicus/sargassum.json', fetchImpl, 12345),
    pattern,
  );
}

(async () => {
  // Deux lectures indépendantes : la seconde est cache-bustée et no-store.
  // Les seuls champs tolérés à diverger sont les métadonnées de fraîcheur.
  {
    const calls = [];
    const normal = { ...base, dataAgeMinutes: 899, stale: false };
    const cacheBusted = { ...base, dataAgeMinutes: 900, stale: false };
    const payload = await fetchVerifiedLivePayload(
      'https://example.test/api/copernicus/sargassum.json',
      async (url, options) => {
        calls.push({ url: String(url), options });
        return response(calls.length === 1 ? normal : cacheBusted);
      },
      12345,
    );
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://example.test/api/copernicus/sargassum.json');
    assert.match(calls[1].url, /_sg_verify=12345/);
    assert.equal(calls[1].options.cache, 'no-store');
    assert.equal(calls[1].options.headers['cache-control'], 'no-cache, no-store');
    assert.deepEqual(payload, cacheBusted);
  }

  // Toute divergence scientifique (niveaux, scores, prévisions, timestamp…) bloque.
  await rejectsWith(async (_url, options) => response(
    options.cache === 'no-store'
      ? { ...base, levels: [{ ...base.levels[0], score: 43 }] }
      : base,
  ), /payloads differ/);

  // Une lecture HTTP manquante ou refusée bloque la préparation.
  await rejectsWith(async (_url, options) => response(base, options.cache === 'no-store' ? 503 : 200),
    /cache-busted live payload fetch failed/);
  await rejectsWith(async () => response(base, 503), /normal live payload fetch failed/);

  // Un JSON invalide sur l'une ou l'autre lecture bloque également.
  await rejectsWith(async (_url, options) => ({
    ok: true,
    status: 200,
    json: async () => {
      if (options.cache === 'no-store') throw new SyntaxError('invalid JSON');
      return base;
    },
  }), /cache-busted live payload response is not valid JSON/);

  await rejectsWith(async () => ({
    ok: true,
    status: 200,
    json: async () => { throw new SyntaxError('invalid JSON'); },
  }), /normal live payload response is not valid JSON/);

  console.log('PASS: Pages-only payload requires matching normal and cache-busted scientific reads');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
