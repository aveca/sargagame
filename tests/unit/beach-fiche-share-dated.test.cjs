// Front 2 (2026-12-22) : partage daté + rituel + CTA pass bénéfice sur la
// fiche plage statique EN/ES (article noscript, liens directs sans JS).
// Honnêteté : étiquette d'observation toujours dans le texte partagé ;
// verdict suspendu = aucun statut revendiqué. Cibles ≥44px.
const assert = require('node:assert');
const { buildBeachShareBlock, haversineKm } = require('../../scripts/lib/region-seo-pages.cjs');

const base = {
  beachName: 'South Beach',
  observationLabel: 'Latest satellite observation: 2026-12-21 12:00 UTC · dated verdict',
  pageUrl: 'https://sargassummiami.com/beaches/south-beach/',
  lang: 'en',
};

// Verdict montrable : statut + score + date d'observation dans le texte partagé.
let html = buildBeachShareBlock({ ...base, available: true, statusWord: 'Clean', score: 85 });
const wa = decodeURIComponent(html.match(/wa\.me\/\?text=([^"]+)/)[1]);
assert.match(wa, /South Beach: Clean \(Beach Score 85\/100\)/);
assert.match(wa, /2026-12-21 12:00 UTC · dated verdict/);
assert.match(wa, /utm_source=share&utm_medium=beach_fiche&utm_campaign=dated_verdict/);
assert.match(html, /twitter\.com\/intent\/tweet/);
assert.match(html, /mailto:\?subject=/);
assert.match(html, /\/offres\/\?utm_source=beach_fiche/);
assert.match(html, /one-time pass/);
assert.match(html, /published daily/); // rituel prochaine mesure
assert.ok((html.match(/min-height:44px/g) || []).length >= 4, 'cibles tactiles ≥44px');
assert.match(html, /:focus-visible/);

// Verdict suspendu : aucun statut/score revendiqué, date toujours présente.
html = buildBeachShareBlock({ ...base, available: false, statusWord: null, score: null });
const wa2 = decodeURIComponent(html.match(/wa\.me\/\?text=([^"]+)/)[1]);
assert.match(wa2, /paused until a fresh satellite observation/);
assert.doesNotMatch(wa2, /Clean|Beach Score/);
assert.match(wa2, /2026-12-21 12:00 UTC/);

// ES : libellés localisés, même contrat daté.
html = buildBeachShareBlock({
  ...base, lang: 'es', available: true, statusWord: 'Limpia', score: 85,
  observationLabel: 'Última observación satelital: 2026-12-21 12:00 UTC · veredicto fechado',
  pageUrl: 'https://sargassummiami.com/es/playas/south-beach/',
});
assert.match(html, /Comparte el veredicto fechado/);
assert.match(html, /pase único/);
assert.match(decodeURIComponent(html.match(/wa\.me\/\?text=([^"]+)/)[1]), /veredicto fechado/);

// Voisines : distance réelle, jamais NaN.
assert.ok(Math.abs(haversineKm(25.78, -80.13, 25.79, -80.12) - 1.48) < 0.1);
assert.equal(haversineKm(null, -80.13, 25.79, -80.12), null);

console.log('beach-fiche-share-dated: OK');
