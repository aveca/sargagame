#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { renderCleanBeachIndex, renderTodayIndex } = require('../../scripts/lib/seo-clean-beach-index.cjs');

const root = path.resolve(__dirname, '../..');
const viteConfig = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8');
const now = Date.parse('2026-11-01T14:40:00.000Z');
const beaches = [
  { id: 'mq-beach', name: 'Anse Mitan', commune: 'Les Trois-Îlets', island: 'mq' },
  { id: 'gp-beach', name: 'Malendure', commune: 'Bouillante', island: 'gp' },
];
const beachToSarg = { 'mq-beach': 'mq001', 'gp-beach': 'gp001' };
const slugify = value => String(value).toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

function payload(overrides = {}) {
  return {
    source: 'erddap-live',
    erddapTimestamp: new Date(now - 60 * 60_000).toISOString(),
    updatedAt: new Date(now).toISOString(),
    dataAgeMinutes: 1,
    stale: false,
    levels: [
      { id: 'mq001', status: 'clean', score: 82 },
      { id: 'gp001', status: 'clean', score: 88 },
    ],
    ...overrides,
  };
}

function render(input) {
  return renderCleanBeachIndex({
    payload: input,
    beaches,
    beachToSarg,
    slugify,
    now,
  });
}

// Fresh ERDDAP timestamp authorizes the actual list; stale publication metadata
// cannot override the scientific observation clock.
const freshHtml = render(payload({
  erddapTimestamp: new Date(now - 900 * 60_000).toISOString(),
  updatedAt: new Date(now).toISOString(),
  dataAgeMinutes: 999999,
}));
assert.match(freshHtml, /Dernière observation satellite/);
assert.match(freshHtml, /Anse Mitan/);
assert.match(freshHtml, /Malendure/);
assert.match(freshHtml, /score 82\/100/);
assert.match(freshHtml, /score 88\/100/);

// At 901 minutes, a recent updatedAt/dataAgeMinutes must not publish verdicts.
const staleHtml = render(payload({
  erddapTimestamp: new Date(now - 2161 * 60_000).toISOString(),
  updatedAt: new Date(now).toISOString(),
  dataAgeMinutes: 1,
}));
assert.match(staleHtml, /Observation satellite en retard/);
assert.match(staleHtml, /sélection des plages propres est suspendue/);
assert.doesNotMatch(staleHtml, /Anse Mitan|Malendure|score 82\/100|score 88\/100/);

// Non-live, missing, invalid, future, and explicit stale states all fail closed.
for (const [label, overrides] of [
  ['non-live source', { source: 'reference' }],
  ['missing timestamp', { erddapTimestamp: null }],
  ['invalid timestamp', { erddapTimestamp: 'not-a-date' }],
  ['future timestamp', { erddapTimestamp: new Date(now + 60_000).toISOString() }],
  ['explicit stale flag', { stale: true }],
]) {
  const html = render(payload(overrides));
  assert.match(html, /suspendue/, label);
  assert.doesNotMatch(html, /Anse Mitan|Malendure|score 82\/100|score 88\/100/, label);
}

// The Vite route must use the tested renderer, not its former inline stale list.
const start = viteConfig.indexOf("'plages-sans-sargasses': (() => {");
const end = viteConfig.indexOf("'danger-sargasses-h2s':", start);
assert.ok(start >= 0 && end > start, 'plages-sans-sargasses generator block remains present');
const pageBlock = viteConfig.slice(start, end);
assert.match(pageBlock, /renderCleanBeachIndex/);
assert.doesNotMatch(pageBlock, /surveille en temps réel|plages propres aujourd'hui|aujourd'hui, <strong>/i);

for (const copy of [
  'Dernière observation satellite disponible pour la Martinique et la Guadeloupe.',
  'Latest available satellite observation for Martinique and Guadeloupe.',
  'Última observación satelital disponible para Martinica y Guadalupe.',
]) {
  assert.ok(viteConfig.includes(copy), 'localized metadata copy preserved: ' + copy);
}

// /sargasses-aujourdhui/ high-intent page: same dated contract + pass CTA.
function renderToday(input) {
  return renderTodayIndex({ payload: input, beaches, beachToSarg, slugify, now });
}
const todayFresh = renderToday(payload());
assert.match(todayFresh, /Sargasses aujourd'hui en Martinique et Guadeloupe/);
assert.match(todayFresh, /Dernière observation satellite/);
assert.match(todayFresh, /Anse Mitan/);
assert.match(todayFresh, /Pass 7 jours à 7,99/);
assert.match(todayFresh, /href="\/offres\//);
assert.match(todayFresh, /href="\/plages-sans-sargasses\//);
assert.doesNotMatch(todayFresh, /chaque matin|en direct|temps réel|24 à 48h d'avance/);
const todayStale = renderToday(payload({
  erddapTimestamp: new Date(now - 2161 * 60_000).toISOString(),
}));
assert.match(todayStale, /suspendue/);
assert.doesNotMatch(todayStale, /Anse Mitan|Malendure|score 82\/100|score 88\/100/);
// Clean index now carries the intent H1, pass CTA and today cross-link.
assert.match(freshHtml, /où se baigner aujourd'hui/);
assert.match(freshHtml, /Pass 7 jours à 7,99/);
assert.match(freshHtml, /href="\/sargasses-aujourdhui\//);
// Vite wiring: today route uses the tested renderer, honest title, sitemap.
assert.match(viteConfig, /renderTodayIndex/);
assert.doesNotMatch(viteConfig, /État des plages en direct/);
assert.ok(viteConfig.includes('/sargasses-aujourdhui/</loc>'), 'today page in sitemap');
assert.ok(viteConfig.includes('/sargasses-pres-de-moi/</loc>'), 'near-me page in sitemap');


// Partage daté + rituel (2026-12-22) : présent sur les 2 pages intent,
// texte partagé toujours daté, suspendu = aucune plage revendiquée.
for (const [label, html, medium] of [
  ['today', todayFresh, 'today_index'],
  ['clean', freshHtml, 'clean_index'],
]) {
  assert.match(html, /Partage le verdict daté/, label);
  assert.match(html, /revérifie demain matin/, label);
  assert.match(html, /https:\/\/wa\.me\/\?text=/, label);
  assert.ok(html.includes('utm_medium%3D' + medium), label + ' utm medium');
  const wa = decodeURIComponent(html.match(/wa\.me\/\?text=([^"]+)/)[1]);
  assert.match(wa, /Dernière observation satellite/, label + ' share dated');
  assert.match(wa, /Anse Mitan/, label + ' share best mq');
  assert.match(wa, /Malendure/, label + ' share best gp');
}
const todayStaleWa = decodeURIComponent(todayStale.match(/wa\.me\/\?text=([^"]+)/)[1]);
assert.match(todayStaleWa, /suspendue/);
assert.doesNotMatch(todayStaleWa, /Anse Mitan|Malendure|score/);

console.log('SEO_CLEAN_BEACH_INDEX_FRESHNESS PASS');
