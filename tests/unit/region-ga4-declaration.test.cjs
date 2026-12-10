'use strict';

// region-ga4-declaration.test.cjs
//
// Défaut prouvé (2026-12-10) : `regions/mq.json` et `regions/gp.json` ne
// déclaraient AUCUN `ga4Id`, alors que les deux domaines servent réellement GA4
// en production (mesuré : sargasses-martinique.com → G-V8JGMDZZ2Y,
// sargasses-guadeloupe.com → G-Q31VV3LLM9). Conséquence : post-deploy-verify
// (scripts/autopilot/post-deploy-verify.cjs, resolveGa4Id) rendait
// `analytics_region_param = NOT_VERIFIED` sur les deux domaines FR cœur,
// aveuglant la mesure funnel MQ/GP au moment même où elle sert à décider.
//
// Ce verrou empêche la régression : les 6 régions commerciales doivent déclarer
// un ID GA4 réel (jamais TODO_GA4_ID), et l'ID déclaré doit être celui réellement
// câblé dans le build servi.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const loadRegion = (id) => JSON.parse(read(`regions/${id}.json`));

const COMMERCIAL_REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum'];

// Miroir EXACT de resolveGa4Id (scripts/autopilot/post-deploy-verify.cjs:141-145) :
// TODO_GA4_ID, absent ou vide => null => contrôle NOT_VERIFIED.
function resolveGa4Id(region) {
  const raw = (region && region.ga4Id) || (region && region.ga4) || null;
  if (typeof raw !== 'string' || !raw.trim() || raw.trim() === 'TODO_GA4_ID') return null;
  return raw.trim();
}

const mq = loadRegion('mq');
const gp = loadRegion('gp');

for (const id of COMMERCIAL_REGIONS) {
  const region = loadRegion(id);
  assert.match(
    String(region.ga4Id || ''),
    /^G-[A-Z0-9]{6,}$/,
    `${id} doit déclarer un ID GA4 réel (mesure funnel)`
  );
  assert.notEqual(
    resolveGa4Id(region),
    null,
    `${id} ne doit plus être NOT_VERIFIED pour analytics_region_param`
  );
}

assert.notEqual(mq.ga4Id, gp.ga4Id, 'MQ et GP sont deux propriétés GA4 distinctes');

// L'ID déclaré doit être celui réellement servi : MQ est le shell par défaut
// (index.html), GP est ré-ancré par le patcher miroir de vite.config.js.
assert.ok(read('index.html').includes(mq.ga4Id), `index.html doit servir ${mq.ga4Id} (MQ)`);
assert.ok(read('vite.config.js').includes(gp.ga4Id), `vite.config.js doit ré-ancrer ${gp.ga4Id} (GP)`);

console.log('REGION_GA4_DECLARATION PASS');
