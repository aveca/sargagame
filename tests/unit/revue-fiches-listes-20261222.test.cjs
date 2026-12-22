// Garde revue interface 2026-12-22 — front fiches/listess/aujourd'hui.
// Défauts prouvés en navigateur réel (390 px + desktop, 6 domaines,
// captures ~/workspace/revue-interface-20261222/fiches-listes/) :
// 1. Titres des articles SSR illisibles : Anton (graisse unique 400) +
//    text-shadow noir + font-weight 800/700 inline = faux gras synthétisé,
//    glyphes écrasés sur listes propres / aujourd'hui / prévisions.
// 2. Listes propres FR sans hero ni CTA au-dessus de la flottaison
//    (1er CTA pass = lien 19 px à ~1 500 px) vs carte + CTA EN/ES ~350 px.
// 3. Miroir GP : swap Martinique→Guadeloupe aveugle sur les pages bi-îles,
//    section Martinique renommée Guadeloupe au-dessus de plages MQ.
// KPI J+7 (lecture 2026-12-29) : clics /offres/ depuis plages-sans-sargasses
// + sargasses-aujourdhui MQ/GP et modal→CTA vs baseline 0,54 %.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const css = fs.readFileSync(path.join(root, 'src/sg-a11y-boost.css'), 'utf8');
const vite = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8');
const { renderCleanBeachIndex, renderTodayIndex } = require('../../scripts/lib/seo-clean-beach-index.cjs');

// 1. Titres SSR : Anton en graisse réelle, sans ombre, h1 dégagé du ✕.
assert.match(css, /\.theme-comic \.sg-sr-art h1,[\s\S]*?font-weight: 400;[\s\S]*?text-shadow: none;/);
assert.match(css, /\.sg-sr-art h1 \{ padding-right: 52px; \}/);

// 2. Hero FR daté + CTA pass pleine largeur, prix existants inchangés.
const NOW = Date.parse('2026-12-22T20:00:00.000Z');
const args = {
  payload: {
    source: 'erddap-live',
    erddapTimestamp: '2026-12-21T12:00:00.000Z',
    stale: false,
    levels: [
      { id: 'anse-madame', status: 'clean', score: 86 },
      { id: 'plage-de-grande-anse', status: 'clean', score: 89 },
    ],
  },
  beaches: [
    { id: 'mq1', name: 'Anse Madame', commune: 'Schoelcher', island: 'mq' },
    { id: 'gp1', name: 'Plage de Grande Anse', commune: 'Trois-Rivières', island: 'gp' },
  ],
  beachToSarg: { mq1: 'anse-madame', gp1: 'plage-de-grande-anse' },
  slugify: (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  now: NOW,
};
for (const html of [renderCleanBeachIndex(args), renderTodayIndex(args)]) {
  assert.match(html, /Aujourd'hui, commence par la mieux notée/);
  assert.match(html, /Martinique :<\/strong> commence par <a href="\/plages\/anse-madame\/"/);
  assert.match(html, /Guadeloupe :<\/strong> commence par <a href="\/plages\/plage-de-grande-anse\/"/);
  assert.match(html, /Pass 7 jours 7,99&nbsp;€ une fois · 30 jours 14,99&nbsp;€/);
  // Le hero précède les listes (au-dessus de la ligne de flottaison).
  assert.ok(html.indexOf('commence par la mieux notée') < html.indexOf('Plages classées propres'));
  // Honnêteté datée conservée, aucune promesse nouvelle.
  assert.match(html, /verdict daté, pas en retard/);
  assert.doesNotMatch(html, /en direct|garanti|650\+/);
}
// Observation hors fenêtre 36 h : hero et sélection disparaissent ensemble.
const suspended = renderCleanBeachIndex({
  ...args,
  payload: { ...args.payload, erddapTimestamp: '2026-12-20T00:00:00.000Z' },
});
assert.doesNotMatch(suspended, /commence par la mieux notée/);
assert.doesNotMatch(suspended, /Anse Madame/);

// 3. Pages bi-îles exclues du swap aveugle du miroir GP.
assert.match(vite, /p === 'plages-sans-sargasses' \|\| p === 'sargasses-aujourdhui'\) \? m : m\.replace\(\/Martinique\/g, 'Guadeloupe'\)/);

console.log('revue-fiches-listes-20261222 OK');
