'use strict';

// Non-regression contract (PR #1616) : la release Pages « code-only » ne doit
// publier un payload régional qu'après DEUX lectures indépendantes du même
// endpoint public et une comparaison de signature scientifique.
//
// Ce que ce test verrouille :
//   1. deux GET réels : lecture normale (as-served) puis lecture cache-bustée
//      (`_sg_verify`, `cache: no-store`, en-têtes no-cache) ;
//   2. seuls `dataAgeMinutes` et `stale` peuvent diverger entre les deux
//      lectures — une observation, un score, une confiance, une prévision, un
//      `erddapTimestamp` ou un `updatedAt` différent bloque la préparation ;
//   3. échec réseau, HTTP non-2xx, JSON invalide ou corps non-objet : refus dur
//      (fail-closed), aucun payload « vide » ne peut être publié ;
//   4. les six régions de la matrice de release + le payload racine de chaque
//      artefact (`<ftpDir>/api/copernicus/sargassum.json`) sont bien couverts ;
//   5. le script CLI sort en erreur sans `--region` et sur une région inconnue.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'scripts', 'automation', 'prepare-pages-code-only-payload.cjs');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'pages-code-only-release.yml');

const {
  fetchVerifiedLivePayload,
  livePayloadUrl,
  preparePayload,
  assertPayloadObject,
} = require(SCRIPT);
const { getAllRegions } = require(path.join(ROOT, 'regions', 'index.cjs'));

const URL_UNDER_TEST = 'https://sargasses-martinique.com/api/copernicus/sargassum.json';
const NOW = 12345;

const base = {
  source: 'erddap-live',
  updatedAt: '2026-12-03T03:00:00.000Z',
  erddapTimestamp: '2026-12-02T12:00:00.000Z',
  dataAgeMinutes: 900,
  stale: false,
  levels: [{ id: 'beach-1', status: 'watch', score: 42, confidence: 3 }],
  weekly: {
    'beach-1': {
      forecast: [
        { date: '2026-12-03', status: 'watch', afai: 0.4, confidence: 60, type: 'observation' },
        { date: '2026-12-04', status: 'clean', afai: 0.2, confidence: 55, type: 'tendance' },
      ],
    },
  },
};

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => payload };
}

function payloadFor(options, payload) {
  return options && options.cache === 'no-store' ? payload.cacheBusted : payload.normal;
}

function pair(normal, cacheBusted = normal) {
  return (url, options) => response(payloadFor(options, { normal, cacheBusted }));
}

let passed = 0;
function ok(label, condition) {
  assert.ok(condition, label);
  passed += 1;
  console.log('  ✓ ' + label);
}

async function rejectsWith(fetchImpl, pattern, label) {
  await assert.rejects(
    () => fetchVerifiedLivePayload(URL_UNDER_TEST, fetchImpl, NOW),
    pattern,
    label,
  );
  passed += 1;
  console.log('  ✓ ' + label);
}

(async () => {
  console.log('PAGES-CODE-ONLY-DOUBLE-READ — contrat de release\n');

  // ── 1. Deux lectures indépendantes, seule la seconde est retenue ──────────
  console.log('Lecture normale + lecture cache-bustée');
  {
    const calls = [];
    const normal = { ...structuredClone(base), dataAgeMinutes: 899 };
    const cacheBusted = { ...structuredClone(base), dataAgeMinutes: 900 };
    const payload = await fetchVerifiedLivePayload(URL_UNDER_TEST, async (url, options) => {
      calls.push({ url: String(url), options });
      return response(calls.length === 1 ? normal : cacheBusted);
    }, NOW);

    ok('exactement deux GET sont effectués', calls.length === 2);
    ok('le premier GET est la lecture normale (URL inchangée)', calls[0].url === URL_UNDER_TEST);
    ok('le premier GET ne force pas no-store', calls[0].options.cache === undefined);
    ok('le second GET est cache-busté (_sg_verify)', /_sg_verify=12345/.test(calls[1].url));
    ok('le second GET force cache: no-store', calls[1].options.cache === 'no-store');
    ok('le second GET envoie cache-control no-cache, no-store',
      calls[1].options.headers['cache-control'] === 'no-cache, no-store');
    ok('le second GET envoie pragma: no-cache', calls[1].options.headers.pragma === 'no-cache');
    ok('les deux GET demandent application/json',
      calls[0].options.headers.accept === 'application/json'
      && calls[1].options.headers.accept === 'application/json');
    ok('les deux GET sont bornés par un AbortSignal',
      calls.every((call) => call.options.signal instanceof AbortSignal));
    ok('le payload retenu est la lecture cache-bustée', payload.dataAgeMinutes === 900);
    ok('la lecture normale n\'est pas mutée', normal.dataAgeMinutes === 899);
  }

  // ── 2. Seules les métadonnées de fraîcheur peuvent diverger ──────────────
  console.log('Divergences tolérées : dataAgeMinutes / stale uniquement');
  {
    const normal = { ...structuredClone(base), dataAgeMinutes: 1200, stale: true };
    const cacheBusted = { ...structuredClone(base), dataAgeMinutes: 30, stale: false };
    const payload = await fetchVerifiedLivePayload(URL_UNDER_TEST, pair(normal, cacheBusted), NOW);
    ok('un âge différent entre lectures est accepté', payload.dataAgeMinutes === 30);
    ok('un marqueur stale différent entre lectures est accepté', payload.stale === false);
  }

  // ── 3. Toute divergence scientifique bloque (fail-closed) ────────────────
  console.log('Divergences scientifiques refusées');
  const divergences = [
    ['score de plage', (p) => { p.levels[0].score = 43; }],
    ['statut de plage', (p) => { p.levels[0].status = 'clean'; }],
    ['confiance de plage', (p) => { p.levels[0].confidence = 4; }],
    ['prévision J+1 (weekly)', (p) => { p.weekly['beach-1'].forecast[1].status = 'watch'; }],
    ['afai de prévision', (p) => { p.weekly['beach-1'].forecast[0].afai = 0.41; }],
    ['erddapTimestamp (observation)', (p) => { p.erddapTimestamp = '2026-12-02T13:00:00.000Z'; }],
    ['updatedAt (publication)', (p) => { p.updatedAt = '2026-12-03T04:00:00.000Z'; }],
    ['source scientifique', (p) => { p.source = 'reference-fallback'; }],
  ];
  for (const [label, mutate] of divergences) {
    const normal = structuredClone(base);
    const cacheBusted = structuredClone(base);
    mutate(cacheBusted);
    await rejectsWith(pair(normal, cacheBusted), /payloads differ outside freshness metadata/,
      'une divergence de ' + label + ' bloque la préparation');
  }

  // ── 4. Échecs HTTP et réseau ─────────────────────────────────────────────
  console.log('Échecs HTTP et réseau');
  await rejectsWith(async (_url, options) => response(base, options.cache === 'no-store' ? 503 : 200),
    /cache-busted live payload fetch failed: HTTP 503/,
    'HTTP 503 sur la lecture cache-bustée bloque');
  await rejectsWith(async () => response(base, 503),
    /normal live payload fetch failed: HTTP 503/,
    'HTTP 503 sur la lecture normale bloque');
  await rejectsWith(async () => { throw new TypeError('fetch failed'); },
    /fetch failed/,
    'une erreur réseau sur la lecture normale bloque');
  await rejectsWith(async (_url, options) => {
    if (options.cache === 'no-store') throw new TypeError('fetch failed');
    return response(base);
  }, /fetch failed/, 'une erreur réseau sur la lecture cache-bustée bloque');

  // ── 5. JSON invalide ─────────────────────────────────────────────────────
  console.log('Corps JSON invalide');
  await rejectsWith(async (_url, options) => ({
    ok: true,
    status: 200,
    json: async () => {
      if (options.cache === 'no-store') throw new SyntaxError('invalid JSON');
      return base;
    },
  }), /cache-busted live payload response is not valid JSON/,
  'un JSON invalide sur la lecture cache-bustée bloque');
  await rejectsWith(async () => ({
    ok: true,
    status: 200,
    json: async () => { throw new SyntaxError('invalid JSON'); },
  }), /normal live payload response is not valid JSON/,
  'un JSON invalide sur la lecture normale bloque');

  // ── 6. Corps non-objet (données absentes / enveloppe d'erreur) ───────────
  console.log('Corps non-objet et enveloppes sans données');
  for (const [label, body] of [['null', null], ['tableau', []], ['chaîne', 'error']]) {
    await rejectsWith(pair(body), /is not a JSON object/,
      'un corps ' + label + ' est refusé sur les deux lectures');
  }
  await rejectsWith(async () => response({ ok: false, error: 'upstream unavailable' }),
    /carries no beach observation data/,
    'une enveloppe d\'erreur JSON n\'est jamais publiée comme observation');
  await rejectsWith(async () => response({ source: 'erddap-live', levels: [], weekly: {} }),
    /carries no beach observation data/,
    'un shell vide (levels/weekly vides) est refusé');
  {
    // Une source de repli qui porte de vraies plages reste copiable : elle sera
    // marquée stale/unknown par preparePayload, jamais présentée comme fraîche.
    const fallback = { source: 'reference-fallback', levels: base.levels, weekly: base.weekly };
    const payload = await fetchVerifiedLivePayload(URL_UNDER_TEST, pair(fallback), NOW);
    const prepared = preparePayload(payload, NOW);
    ok('une source de repli PORTANT des plages passe la lecture', payload.source === 'reference-fallback');
    ok('cette source de repli reste marquée stale/unknown',
      prepared.stale === true && prepared.dataAgeMinutes === null);
  }
  ok('assertPayloadObject refuse null', (() => {
    try { assertPayloadObject(null, 'test'); return false; } catch { return true; }
  })());
  ok('preparePayload refuse un tableau', (() => {
    try { preparePayload([]); return false; } catch { return true; }
  })());

  // ── 7. Six régions + payload racine de chaque artefact ───────────────────
  console.log('Couverture des six régions et de l\'artefact racine');
  const workflow = fs.readFileSync(WORKFLOW, 'utf8');
  const matrixPairs = [...workflow.matchAll(/-\s*region:\s*([a-z]+)\s*\n\s*ftp_dir:\s*([\w-]+)/g)]
    .map((match) => ({ region: match[1], ftpDir: match[2] }));
  const uniqueMatrix = [...new Map(matrixPairs.map((item) => [item.region, item])).values()];
  const liveRegions = getAllRegions().filter((region) => region.live !== false);

  ok('la matrice de release couvre exactement les six régions live',
    uniqueMatrix.length === 6
    && liveRegions.length === 6
    && liveRegions.every((region) => uniqueMatrix.some((item) => item.region === region.id)));
  for (const region of liveRegions) {
    const matrix = uniqueMatrix.find((item) => item.region === region.id);
    ok('ftp_dir de la matrice = ftpDir de la région ' + region.id,
      Boolean(matrix) && matrix.ftpDir === region.ftpDir);
    ok('URL publique exacte pour ' + region.id,
      livePayloadUrl(region) === 'https://' + region.domain + '/api/copernicus/sargassum.json');
  }
  ok('livePayloadUrl refuse une région sans domaine', (() => {
    try { livePayloadUrl({ id: 'x' }); return false; } catch { return true; }
  })());
  ok('le script écrit le payload racine de l\'artefact régional',
    /path\.join\(ROOT, region\.ftpDir, 'api', 'copernicus', 'sargassum\.json'\)/.test(fs.readFileSync(SCRIPT, 'utf8')));
  ok('le workflow exécute le script pour chaque région de la matrice',
    /prepare-pages-code-only-payload\.cjs --region \$\{\{ matrix\.region \}\}/.test(workflow));
  ok('le workflow n\'a qu\'une seule étape de préparation du payload',
    (workflow.match(/run: node scripts\/automation\/prepare-pages-code-only-payload\.cjs/g) || []).length === 1);

  // ── 8. Contrat de sortie : le succès atteste la double lecture ───────────
  const scriptSource = fs.readFileSync(SCRIPT, 'utf8');
  ok('le script utilise fetchVerifiedLivePayload dans main',
    /const livePayload = await fetchVerifiedLivePayload\(livePayloadUrl\(region\)\)/.test(scriptSource));
  ok('la sortie succès atteste dualReadVerified', /dualReadVerified: true/.test(scriptSource));
  ok('chaque lecture est bornée à 20 s',
    (scriptSource.match(/AbortSignal\.timeout\(20000\)/g) || []).length === 2);

  // ── 9. CLI fail-closed (aucun réseau requis) ─────────────────────────────
  console.log('CLI fail-closed');
  const noArgsProcess = spawnSync(process.execPath, [SCRIPT], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, VITE_REGION: '', REGION: '' },
  });
  ok('sans --region, le script sort en erreur', noArgsProcess.status !== 0);
  ok('sans --region, le script échoue avant tout fetch',
    /PAGES_CODE_ONLY_PAYLOAD_FAIL: Usage:/.test(noArgsProcess.stderr));

  const badRegionProcess = spawnSync(process.execPath, [SCRIPT, '--region', 'bogus'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  });
  ok('une région inconnue sort en erreur', badRegionProcess.status !== 0);
  ok('une région inconnue échoue avant tout fetch',
    /PAGES_CODE_ONLY_PAYLOAD_FAIL: .*région inconnue/.test(badRegionProcess.stderr));

  console.log('\nPASS: ' + passed
    + ' assertions — deux lectures indépendantes, seule la fraîcheur peut diverger,'
    + ' six régions couvertes, échecs fail-closed.\n');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
