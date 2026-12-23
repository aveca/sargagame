'use strict';

// Partage daté + rituel sur le hub today/hoy EN/ES (2026-12-23) :
// baseline live = 0 partage sur Miami/Cancún/Tulum/Punta Cana today,
// miroir FR déjà couvert. Honnêteté : étiquette d'observation toujours
// dans le texte partagé ; suspendu = aucune plage revendiquée propre.
// Aucun prix/checkout dans le bloc. Cibles >=44px.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { buildTodayShareBlock } = require('../../scripts/lib/region-seo-pages.cjs');

const base = {
  regionName: 'Florida',
  observationLabel: 'Latest satellite observation: 2026-12-22 12:00 UTC · dated verdict',
  pageUrl: 'https://sargassummiami.com/beaches-without-sargassum-today/',
  lang: 'en',
};

let html = buildTodayShareBlock({ ...base, available: true, bestName: 'South Beach', bestScore: 85, cleanCount: 4, totalCount: 12 });
const wa = decodeURIComponent(html.match(/wa\.me\/\?text=([^"]+)/)[1]);
assert.match(wa, /Clean beaches in Florida today \(dated verdict\): start with South Beach \(Beach Score 85\/100\), 4 of 12 clean/);
assert.match(wa, /2026-12-22 12:00 UTC · dated verdict/);
assert.match(wa, /utm_source=share&utm_medium=today_hub&utm_campaign=dated_verdict/);
assert.match(html, /twitter\.com\/intent\/tweet/);
assert.match(html, /mailto:\?subject=/);
assert.match(html, /published daily/); // rituel prochaine mesure
assert.match(html, /recheck tomorrow morning/);
assert.doesNotMatch(html, /\$8\.99|premium|offres/); // aucun prix/checkout
assert.ok((html.match(/min-height:44px/g) || []).length >= 3, 'cibles tactiles >=44px');
assert.match(html, /:focus-visible/);

html = buildTodayShareBlock({ ...base, available: false, bestName: null, bestScore: null, cleanCount: 0, totalCount: 0 });
const wa2 = decodeURIComponent(html.match(/wa\.me\/\?text=([^"]+)/)[1]);
assert.match(wa2, /paused until a fresh satellite observation/);
assert.doesNotMatch(wa2, /start with|Beach Score|clean\./);
assert.match(wa2, /2026-12-22 12:00 UTC/);

html = buildTodayShareBlock({
  ...base, lang: 'es', regionName: 'Tulum', available: true, bestName: 'Playa Paraíso', bestScore: 90,
  cleanCount: 3, totalCount: 9,
  observationLabel: 'Última observación satelital: 2026-12-22 12:00 UTC · veredicto fechado',
  pageUrl: 'https://sargazotulum.com/playas-sin-sargazo-hoy-tulum/',
});
assert.match(html, /Comparte el veredicto fechado/);
assert.match(html, /mañana por la mañana/);
assert.match(decodeURIComponent(html.match(/wa\.me\/\?text=([^"]+)/)[1]), /veredicto fechado/);

// Câblage : le hub today émet le bloc avec l'URL canonique du domaine.
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts/lib/region-seo-pages.cjs'), 'utf8');
assert.match(src, /buildTodayShareBlock\(\{ regionName: region\.name/);
assert.match(src, /pageUrl: 'https:\/\/' \+ domain \+ prefix \+ '\/' \+ p\.today\.slug/);

console.log('today-hub-share-dated: OK');
