// Verrous scale conversion 2026-12-28 : #2188 CI rouge (hh-hero-photo
// reintroduit, interdit par scene-atlas), release refusee (.gitignore hors
// perimetre), preselection pass visuelle, intro pass devise correcte (#2201
// en EUR dur), distance pres de moi + plan B, score verdict premier paint.
const fs = require('fs'); const path = require('path'); const assert = require('assert');
const R = path.resolve(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(R, p), 'utf8');
let n = 0; const ok = (c, l) => { assert.ok(c, l); n++; console.log('OK', l); };

ok(!/\.hh-hero-photo\{/.test(read('src/HomeHeroV2.jsx')), 'hero sans photo overlay (CI #2188)');
const gen = read('scripts/gen-beach-webp.cjs');
ok(!/^const sharp = require/m.test(gen) && gen.includes("try { sharpMod = require('sharp') }"), 'gen-beach-webp: sharp absent = echec doux, pas crash');
ok(read('src/lib/beach-photo.js').includes('decodeURIComponent(base)'), 'webp accents: pas de double encodage');
const gate = require(path.join(R, 'scripts/automation/verify-pages-code-only-change.cjs'));
ok(gate.validateChangedFiles(['.gitignore', 'src/ChasseHome.jsx']).ok, '.gitignore ne refuse plus la release Pages');
const { buildPage } = require(path.join(R, 'scripts/lib/premium-page.cjs'));
const fr = buildPage({ id: 'mq', name: 'Martinique', currency: 'EUR', primaryLang: 'fr' });
const us = buildPage({ id: 'florida', name: 'Miami', currency: 'USD', primaryLang: 'en' });
ok(fr.includes('7 jours — 7,99 €') && fr.includes('210 jours — 24,99 €'), 'intro pass FR depuis catalogue');
const usIntro = (us.match(/<p class="sg-pass-intro">([^<]*)/) || [])[1] || '';
ok(usIntro.includes('7 days — $8.99') && !usIntro.includes('€'), 'intro pass USD sans EUR en dur (#2201 corrige)');
ok(fr.includes('.offer.selected{') && fr.includes("closest('.offer').classList.add('selected')"), 'preselection visuelle carte + bouton');
ok(read('src/TrouvePlage.jsx').includes('t.distance(Math.max(1, Math.round(selected._distanceKm)))'), 'distance choix affichee');
ok(read('src/TrouvePlage.jsx').includes('result.alt._distanceKm'), 'distance plan B affichee');
ok(!read('src/Sargasses_PROD.jsx').includes('opacity:"var(--p0)"'), 'score verdict visible au premier paint');

(async () => {
  const { getBeachRecommendation } = await import(path.join(R, 'src/lib/trouve-plage-recommendation.js'));
  const now = Date.now(); const obs = new Date(now - 3600e3).toISOString();
  const beaches = [
    { id: 'mq001', island: 'mq', name: 'Loin', status: 'clean', score: 92, lat: 14.85, lng: -61.0 },
    { id: 'mq002', island: 'mq', name: 'Pres', status: 'clean', score: 90, lat: 14.60, lng: -61.0 },
  ];
  const r = getBeachRecommendation({ beaches, observationAt: obs, now, regionId: 'mq', position: { latitude: 14.60, longitude: -61.0 } });
  ok(r.chosen.name === 'Pres' && r.alt.name === 'Loin', 'pres de moi: proximite pese a statut egal, plan B conserve');
  ok(Number.isFinite(r.chosen._distanceKm) && Number.isFinite(r.alt._distanceKm), 'distances choix/plan B calculees');
  console.log('scale-conversion-20261228 OK', n, 'assertions');
})().catch((e) => { console.error(e); process.exit(1); });
