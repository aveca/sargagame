'use strict';

// Régression #1117 : la cadence « 4×/jour » n'est PAS une preuve de fraîcheur.
// NOAA AOML publie un composite AFAI par jour ; promettre une mise à jour
// quadru-quotidienne sur les surfaces servies est une affirmation non fondée
// (elle l'était déjà quand la source ne publiait qu'une fois). La fraîcheur
// réelle se lit depuis erddapTimestamp (scripts/lib/satellite-freshness.cjs).
//
// Ce verrou couvre les surfaces HTML/JS servies au visiteur : app, pages 404,
// moteur de la fiche plongée. Les emails et gabarits SEO gardent leur propre
// chantier (diff limité aux fichiers nécessaires).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '../..');
let assertions = 0;
function check(cond, msg) {
  assertions++;
  assert.ok(cond, msg);
}

// 4×/jour · 4x/day · 4×/día · 4 fois par jour · 4 veces al día …
const FORBIDDEN = /4\s*(?:×|x|fois|veces)\s*(?:\/\s*|por\s*|par\s*)?(?:jour|day|día|dia)/i;

const SURFACES = [
  'src/Sargasses_PROD.jsx',
  'scripts/lib/legacy-404-localize.cjs',
  'scripts/lib/fiche-dive-assets.cjs',
];

for (const rel of SURFACES) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const matches = src.split(/\r?\n/).filter((l) => FORBIDDEN.test(l));
  check(matches.length === 0, `${rel} : aucune promesse de cadence 4×/jour (lignes : ${matches.slice(0, 3).join(' | ')})`);
}

// La copie honnête remplace la cadence : on nomme l'image satellite, pas une fréquence.
const app = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8');
check(app.includes('Score 0-100 · dernière image satellite'), 'app : libellé score sans cadence inventée (FR)');
check(app.includes('0-100 score · latest satellite image'), 'app : libellé score sans cadence inventée (EN)');
check(app.includes('Score 0-100 · última imagen satelital'), 'app : libellé score sans cadence inventée (ES)');

const notFound = fs.readFileSync(path.join(ROOT, 'scripts/lib/legacy-404-localize.cjs'), 'utf8');
check(/Le Veilleur la regarde, baie par baie\./.test(notFound), '404 FR : le Veilleur regarde la mer sans cadence promise');
check(/El Vigía la observa, bahía por bahía\./.test(notFound), '404 ES : el Vigía observa el mar sin cadencia prometida');

// La fraîcheur reste calculable depuis l'observation (aucun seuil modifié ici).
const freshness = require(path.join(ROOT, 'scripts/lib/satellite-freshness.cjs'));
const now = Date.parse('2026-12-09T18:56:00Z');
const old = freshness.satelliteFreshness('2026-12-08T12:00:00Z', now);
check(old.dataAgeMinutes === 1856, 'âge recalculé depuis erddapTimestamp (1856 min)');
check(old.stale === false, 'sous 2160 min : pas stale');
check(freshness.satelliteFreshness('2026-12-08T12:00:00Z', Date.parse('2026-12-10T00:00:00Z')).stale === true, 'à 2160 min exactement : stale=true');

console.log(`UNSUPPORTED_DAILY_CADENCE_TESTS PASS (${assertions} assertions)`);
