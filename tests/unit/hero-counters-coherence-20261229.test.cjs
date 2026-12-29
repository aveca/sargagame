'use strict';
/** Hero MQ/GP : texte destination lisible sur photo + compteurs cohérents
 * accueil (direct + interpolé) vs /plages/ (direct seulement, par île). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '../..');
const hero = fs.readFileSync(path.join(ROOT, 'src/HomeHeroV2.jsx'), 'utf8');
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');

// Panneau papier opaque + wrap : jamais noir direct sur photo, jamais coupé.
assert.match(hero, /\.hh-dest\{[^}]*background:rgba\(253,252,247,\.95\)/);
assert.match(hero, /\.hh-dest\{[^}]*max-width:100%/);
assert.match(hero, /\.hh-dest-name\{[\s\S]*?overflow-wrap:anywhere/);
assert.match(hero, /\.hh-dest-sub\{[\s\S]*?overflow-wrap:anywhere/);

// Provenance du compteur hero : direct (_src live) vs estimé (interpolated).
assert.match(hero, /b\._src === "live"/);
assert.match(hero, /b\._src === "interpolated"/);
for (const s of ['lectures directes propres', 'estimées propres', 'direct readings clean', 'estimated clean', 'lecturas directas limpias', 'estimadas limpias'])
  assert.ok(hero.includes(s), 'libellé provenance: ' + s);

// Hub /plages/ : résumé par île, jamais le total MQ+GP sur chaque page.
assert.match(vite, /const indexStatusSummaryFor = \(islandBeaches\)/);
assert.match(vite, /const indexStatusSummary = indexStatusSummaryFor\(islandBeaches\)/);
assert.match(vite, /statuts satellite directs/);
assert.match(vite, /les autres sont estimées dans l'app et restent à vérifier sur cette liste/);
assert.doesNotMatch(vite, /\$\{legacyIndexStatus\.validCount\} statuts datés/);

console.log('hero-counters-coherence-20261229: PASS');
