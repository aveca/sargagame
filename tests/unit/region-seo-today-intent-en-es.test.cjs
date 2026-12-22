'use strict';

// Lot SEO intention EN/ES 2026-12-21 : les pages today/hoy (Miami EN,
// Punta Cana/Cancún/Tulum ES) répondent d'abord — plage du jour datée,
// liste propre, plages à éviter, prévision — puis CTA Pass prix existants.
// Fail-closed : observation >36 h = aucun verdict, aucun score, titre honnête.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { generateRegionSeoPages } = require('../../scripts/lib/region-seo-pages.cjs');
const RL = require('../../scripts/lib/region-langs.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const NOW = Date.parse('2026-12-21T20:00:00Z');
const CASES = [
  { id: 'florida', lang: 'en', slug: 'beaches-without-sargassum-today', title: /Clean beaches in Florida today — dated verdict/, answer: /Today, start with/, cleanH2: /Clean beaches in the latest observation/ },
  { id: 'puntacana', lang: 'es', slug: 'playas-sin-sargazo-hoy', title: /Playas limpias en Punta Cana hoy — veredicto fechado/, answer: /Hoy, empieza por/, cleanH2: /Playas limpias en la última observación/ },
  { id: 'rivieramaya', lang: 'es', slug: 'playas-sin-sargazo-hoy', title: /Playas limpias en Riviera Maya hoy — veredicto fechado/, answer: /Hoy, empieza por/, cleanH2: /Playas limpias en la última observación/ },
  { id: 'tulum', lang: 'es', slug: 'playas-sin-sargazo-hoy-tulum', title: /Playas limpias en Tulum hoy — veredicto fechado/, answer: /Hoy, empieza por/, cleanH2: /Playas limpias en la última observación/ },
];

function fixture(region, ageHours) {
  return {
    source: 'erddap-live',
    erddapTimestamp: new Date(NOW - ageHours * 3600_000).toISOString(),
    stale: false,
    levels: region.beaches.map((beach, i) => ({
      id: beach.id,
      status: i === 0 ? 'clean' : i === 1 ? 'avoid' : 'moderate',
      score: i === 0 ? 93 : 40,
      afai: 0.01,
    })),
    weekly: Object.fromEntries(region.beaches.map(beach => [beach.id, {
      forecast: Array.from({ length: 7 }, (_, d) => ({
        date: new Date(NOW + (d + 1) * 86400000).toISOString().slice(0, 10),
        status: 'clean',
      })),
    }])),
  };
}

function renderToday(region, data, lang, slug) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarg-today-intent-'));
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(dir, 'index.html'));
  try {
    generateRegionSeoPages(region, dir, { data, now: NOW, trackRecord: null });
    const prefix = RL.langPrefix(region, lang).replace(/^\//, '');
    const file = path.join(dir, ...[prefix, slug].filter(Boolean), 'index.html');
    const sitemap = fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8');
    return { html: fs.readFileSync(file, 'utf8'), sitemap, prefix };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

for (const c of CASES) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', c.id + '.json'), 'utf8'));

  const fresh = renderToday(region, fixture(region, 8), c.lang, c.slug);
  assert.match(fresh.html, new RegExp('<title>' + c.title.source), c.id + ' titre intention honnête');
  assert.match(fresh.html, c.answer, c.id + ' réponse immédiate (plage du jour)');
  assert.match(fresh.html, c.cleanH2, c.id + ' liste propre datée');
  assert.match(fresh.html, /\$8\.99/, c.id + ' CTA Pass 7 jours prix existant');
  assert.match(fresh.html, /\$16\.99/, c.id + ' CTA Pass 30 jours prix existant');
  assert.match(fresh.html, /href="\/premium\/"/, c.id + ' CTA vers /premium/');
  const article = (fresh.html.match(/<noscript>(<article>[\s\S]*?<\/article>)<\/noscript>/) || [])[1] || '';
  assert.ok(article, c.id + ' article noscript présent');
  assert.doesNotMatch(article, /Live List|Lista en Vivo|en vivo|right now/i, c.id + ' jamais live mensonger');
  const todayUrl = 'https://' + region.domain + (fresh.prefix ? '/' + fresh.prefix : '') + '/' + c.slug + '/';
  assert.ok(fresh.sitemap.includes('<loc>' + todayUrl + '</loc>'), c.id + ' today au sitemap: ' + todayUrl);

  const stale = renderToday(region, fixture(region, 40), c.lang, c.slug);
  assert.doesNotMatch(stale.html, /93\/100/, c.id + ' périmé: aucun score publié');
  assert.doesNotMatch(stale.html, c.answer, c.id + ' périmé: aucune plage recommandée');
  assert.match(stale.html, /no disponible|unavailable/i, c.id + ' périmé: titre fail-closed');
  assert.match(stale.html, /\$8\.99/, c.id + ' périmé: CTA honnête conservé (prévision/alerte)');
}

console.log('PASS: today/hoy EN-ES intention pages — dated answer, clean list, pass CTA, fail-closed');
