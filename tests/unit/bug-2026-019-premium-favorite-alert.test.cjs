'use strict';

/**
 * Verrou BUG-2026-019 — alerte « ta plage bascule » vendue au PREMIUM.
 *
 * Symptôme d'origine : le seul déclenchement automatique en production est
 * `--morning-brief` (workflow morning-brief.yml, cron 11h57 UTC). Ce mode
 * faisait `return` AVANT `detectChanges`, donc `sendAllFavoriteAlerts` n'était
 * JAMAIS appelé : l'alerte ciblée par plage — celle que le paywall vend comme
 * bénéfice Premium (tag OneSignal `sg_premium`, posé par le front) — n'était
 * envoyée à PERSONNE. Le gratuit, lui, continuait de recevoir le broadcast.
 *
 * Ce test prouve, SANS réseau et SANS fichier réel :
 *   1. `--morning-brief` déclenche bien les alertes ciblées par plage ;
 *   2. une région à l'observation périmée (hors SLA 900 min) n'envoie RIEN
 *      (moat = honnêteté : pas d'alerte calculée sur une observation périmée) ;
 *   3. un second run le même jour ne renvoie PAS les mêmes pushes (dédup) ;
 *   4. le workflow persiste cette dédup via le cache Actions et ne pousse
 *      JAMAIS sur `main` (un commit bot déclencherait un déploiement de
 *      production complet — cf. paths-ignore de cloudflare-production.yml).
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../..');
const senderPath = path.join(ROOT, 'scripts/automation/send-notifications.cjs');
const workflowPath = path.join(ROOT, '.github/workflows/morning-brief.yml');

const rawSource = fs.readFileSync(senderPath, 'utf8');
const mainCall = rawSource.lastIndexOf('\nmain().catch(');
assert.ok(mainCall > 0, 'sender CLI entry point must be present');
const source = rawSource.slice(0, mainCall) + '\nmodule.exports = { main, sendFavoriteChangeAlerts };\n';

// ── Fixtures ──────────────────────────────────────────────────
const now = Date.now();
const yesterday = new Date(now - 864e5).toISOString().slice(0, 10);

const freshPayload = (id) => ({
  source: 'erddap-live',
  erddapTimestamp: new Date(now - 10 * 60 * 1000).toISOString(), // 10 min → dans le SLA
  updatedAt: new Date(now).toISOString(),
  levels: [{ id, name: 'Fixture beach ' + id, status: 'moderate', score: 40, afai: 0.2 }],
  weekly: {},
});
const stalePayload = () => ({
  source: 'erddap-live',
  erddapTimestamp: new Date(now - 5000 * 60 * 1000).toISOString(), // ~3,5 jours → hors SLA
  updatedAt: new Date(now).toISOString(),
  levels: [{ id: 'fl001', name: 'Fixture beach FL', status: 'moderate', score: 40, afai: 0.2 }],
  weekly: {},
});
// Fichier racine legacy : il porte les plages MQ *et* GP (comme en production),
// et il est lu tel quel par les deux régions mq et gp.
const rootLevels = [
  { id: 'mq001', name: 'Fixture beach MQ', status: 'moderate', score: 40, afai: 0.2 },
  { id: 'gp-gosier', name: 'Fixture beach GP', status: 'moderate', score: 40, afai: 0.2 },
];
const rootPayload = () => ({
  source: 'erddap-live',
  erddapTimestamp: new Date(now - 10 * 60 * 1000).toISOString(),
  updatedAt: new Date(now).toISOString(),
  levels: rootLevels,
  weekly: {},
});
const historyPayload = () => ({
  history: [{ date: yesterday, levels: [
    { id: 'mq001', status: 'clean' },
    { id: 'gp-gosier', status: 'clean' },
    { id: 'pc001', status: 'clean' },
    { id: 'rm001', status: 'clean' },
    { id: 'fl001', status: 'clean' },
  ] }],
});

const regions = [
  { id: 'florida', name: 'Florida', primaryLang: 'en', onesignalAppId: 'test-florida', domain: 'florida.invalid', beaches: [{ id: 'fl001', name: 'Fixture FL' }] },
  { id: 'puntacana', name: 'Punta Cana', primaryLang: 'en', onesignalAppId: 'test-puntacana', domain: 'puntacana.invalid', beaches: [{ id: 'pc001', name: 'Fixture PC' }] },
  { id: 'rivieramaya', name: 'Riviera Maya', primaryLang: 'es', onesignalAppId: 'test-rivieramaya', domain: 'rivieramaya.invalid', beaches: [{ id: 'rm001', name: 'Fixture RM' }] },
  { id: 'tulum', name: 'Tulum', primaryLang: 'es', onesignalAppId: 'test-tulum', domain: 'tulum.invalid', beaches: [{ id: 'tu001', name: 'Fixture TU' }] },
];
const env = {
  ONESIGNAL_API_KEY_MQ: 'test-key-mq',
  ONESIGNAL_API_KEY_GP: 'test-key-gp',
  ONESIGNAL_API_KEY_FLORIDA: 'test-key-florida',
  ONESIGNAL_API_KEY_PUNTACANA: 'test-key-puntacana',
  ONESIGNAL_API_KEY_RIVIERAMAYA: 'test-key-rivieramaya',
  // Pas de clé TULUM → région exclue de la notification (comportement voulu).
};

// État partagé entre les « runs » : même runner, même système de fichiers.
const store = new Map();
let networkCalls = 0;
let logs = [];

function makeContext() {
  const fakeFs = {
    readFileSync(filePath) {
      const p = String(filePath).replace(/\\/g, '/');
      if (p.endsWith('/scripts/automation/data/notifications-sent.json')) {
        return store.has('dedup') ? store.get('dedup') : JSON.stringify({});
      }
      if (p.endsWith('/scripts/automation/data/automation-log.json')) return JSON.stringify({ runs: [] });
      if (p.endsWith('/copernicus/sargassum.json')) return JSON.stringify(rootPayload()); // racine mq/gp
      if (p.includes('/copernicus/florida/sargassum.json')) return JSON.stringify(stalePayload());
      // Toute région dynamique (mq/gp lisent le fichier racine passé en argument).
      if (/\/copernicus\/[^/]+\/sargassum\.json$/.test(p)) {
        const regionId = /\/copernicus\/([^/]+)\/sargassum\.json$/.exec(p)[1];
        return JSON.stringify(freshPayload(regionId === 'puntacana' ? 'pc001' : 'rm001'));
      }
      if (p.endsWith('/history.json')) return JSON.stringify(historyPayload());
      throw Object.assign(new Error('Unexpected file read: ' + filePath), { code: 'ENOENT' });
    },
    writeFileSync(filePath, data) {
      const p = String(filePath).replace(/\\/g, '/');
      if (p.endsWith('/scripts/automation/data/notifications-sent.json')) {
        store.set('dedup', String(data));
        return;
      }
      if (p.endsWith('/scripts/automation/data/automation-log.json')) return;
      throw new Error('Unexpected file write: ' + filePath);
    },
    mkdirSync() {},
  };
  const fakeHttps = {
    request() {
      networkCalls += 1;
      // httpsPost attrape les exceptions et résout { status: 0 } → le send est
      // « tenté puis échoué », ce qui prouve l'appel sans jamais sortir.
      throw new Error('Network access is forbidden in this test');
    },
  };
  const fakeRequire = (specifier) => {
    if (specifier === 'fs') return fakeFs;
    if (specifier === 'path') return path;
    if (specifier === 'https') return fakeHttps;
    if (specifier === '../lib/satellite-freshness.cjs') {
      return require('../../scripts/lib/satellite-freshness.cjs');
    }
    if (String(specifier).endsWith(path.join('regions', 'index.cjs'))) {
      return { getAllRegions: () => regions };
    }
    return require(specifier);
  };
  const moduleObject = { exports: {} };
  const context = {
    require: fakeRequire,
    module: moduleObject,
    exports: moduleObject.exports,
    __dirname: path.dirname(senderPath),
    process: {
      env,
      argv: ['node', 'send-notifications.cjs', '--morning-brief'],
      stdout: { write() {} },
    },
    console: {
      log: (...args) => logs.push(args.join(' ')),
      warn: (...args) => logs.push(args.join(' ')),
      error: (...args) => logs.push(args.join(' ')),
    },
    URL,
    Buffer,
    setTimeout,
  };
  vm.runInNewContext(source, context, { filename: senderPath, timeout: 5000 });
  return moduleObject.exports;
}

function favDoneLine() {
  return logs.find((l) => l.includes('[FAV-CHANGE] Done.'));
}

(async () => {
  // ── Run 1 : le brief part, et l'alerte par plage AUSSI ───────
  networkCalls = 0;
  logs = [];
  const first = makeContext();
  await first.main();

  assert.ok(
    logs.some((l) => l.includes('Mode: --morning-brief')),
    'the CLI must run in morning brief mode',
  );
  assert.ok(favDoneLine(), 'the morning brief run must also evaluate favorite change alerts');
  // 5 régions notifiables (mq, gp, florida, puntacana, rivieramaya), dont
  // florida est hors SLA. mq et gp lisent le même fichier racine (2 plages
  // chacune), puntacana et rivieramaya en ont 1 → 6 changements évalués.
  assert.ok(
    /\b6 changement\(s\) évalué\(s\)/.test(favDoneLine()),
    'six changes must be reported (florida is stale): ' + favDoneLine(),
  );
  assert.ok(
    logs.some((l) => l.includes('[FAV-CHANGE] FLORIDA: skipped')),
    'the stale region must be explicitly skipped',
  );
  assert.ok(
    logs.some((l) => l.includes('observation-outside-operational-sla') || l.includes('observation-not-operationally-fresh')),
    'the stale region must report the freshness reason',
  );
  assert.ok(
    logs.some((l) => l.includes('[MORNING-BRIEF] Done.')),
    'the existing morning brief behaviour must be preserved',
  );
  // Une ligne de dispatch par push (les lignes de résultat portent « OK/Failed »).
  assert.equal(
    logs.filter((l) => l.includes('[FAV-ALERT]') && l.includes('fav_')).length,
    6,
    'six targeted favorite-change pushes must be attempted (one per detected change)',
  );
  // 6 favoris + 4 broadcasts de brief (une par région notifiable hors florida).
  assert.equal(networkCalls, 10, 'the brief broadcast must still be sent, got ' + networkCalls);
  assert.ok(store.has('dedup'), 'the dedup trace must be persisted');
  const persisted = JSON.parse(store.get('dedup'));
  const persistedKeys = Object.values(persisted).flat();
  // mq et gp détectent les DEUX plages du fichier racine, mais la clé de dédup
  // porte l'île de la plage → 4 clés distinctes, pas 6 (mq/gp se recouvrent).
  assert.equal(
    persistedKeys.length,
    4,
    'the four distinct changes must be recorded for deduplication, got ' + persistedKeys.join(', '),
  );

  // ── Run 2 : même jour, second déclenchement → AUCUN renvoi ───
  const sentAfterFirst = networkCalls;
  networkCalls = 0;
  logs = [];
  const second = makeContext();
  await second.main();

  assert.equal(
    logs.filter((l) => l.includes('[FAV-ALERT]') && l.includes('fav_')).length,
    0,
    'a second run on the same day must not resend the same targeted pushes',
  );
  // Le brief, lui, n'est PAS dédupiqué (broadcast quotidien) : 4 envois, à
  // l'identique du comportement d'avant le correctif — c'est voulu.
  assert.equal(networkCalls, 4, 'the daily brief broadcast must still be sent, got ' + networkCalls);
  assert.ok(
    /\b0 changement\(s\) évalué\(s\)/.test(favDoneLine() || ''),
    'the second run must detect zero change to notify after deduplication: ' + favDoneLine(),
  );

  // ── Le garde-fou fraîcheur reste actif même sans dédup ───────
  store.clear(); // plus aucune trace d'envoi
  networkCalls = 0;
  logs = [];
  const third = makeContext();
  await third.main();
  assert.ok(
    /\b6 changement\(s\) évalué\(s\)/.test(favDoneLine() || ''),
    'without a dedup trace the alerts must be evaluated again (the honesty gate is freshness, not the dedup)',
  );

  // ── Contrat du workflow : cache Actions, jamais de push main ─
  const workflow = fs.readFileSync(workflowPath, 'utf8');
  const cacheSteps = workflow.split('\n').filter((l) => l.includes('actions/cache')).length;
  assert.ok(cacheSteps >= 2, 'morning-brief.yml must restore and save the dedup trace via actions/cache');
  assert.ok(
    workflow.includes('path: scripts/automation/data/notifications-sent.json'),
    'the cached path must be the dedup trace file',
  );
  assert.ok(
    workflow.includes('restore-keys:'),
    'the cache restore must declare restore-keys so the latest cache wins',
  );
  assert.ok(
    !/git\s+(push|commit)/.test(workflow),
    'morning-brief.yml must never push to main: a bot commit would trigger a full production deploy',
  );
  assert.ok(
    /permissions:\s*\n\s*contents:\s*read/.test(workflow),
    'the workflow must keep read-only permissions (no push capability granted)',
  );

  console.log('BUG_2026_019_PREMIUM_FAVORITE_ALERT_TESTS PASS (alerts wired; stale region skipped; second run deduplicated; no git push)');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});