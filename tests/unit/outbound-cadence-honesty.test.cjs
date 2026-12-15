#!/usr/bin/env node
/**
 * outbound-cadence-honesty.test.cjs
 *
 * Verrou d'honnêteté (#1117) sur les copies SORTANTES : emails de bienvenue,
 * brief quotidien, relances de panier, posts sociaux, outreach SEO, cartes
 * partagées. Même contrat que les surfaces servies
 * (tests/unit/public-pages-cadence-honesty.test.cjs ; tests/unit/
 * no-unsupported-daily-cadence-claims.test.cjs de la PR #1712) : NOAA AOML
 * publie UN composite AFAI par jour, donc une cadence « 4×/jour » promise
 * dans un email est une affirmation non fondée. La fraîcheur réelle se lit
 * depuis erddapTimestamp (scripts/lib/satellite-freshness.cjs).
 *
 * Périmètre : uniquement des fichiers LIBRES (aucune PR ouverte ne les
 * touche). Les fichiers réservés par une PR en cours restent listés dans
 * KNOWN_PENDING avec leur PR : le prochain merge les fera tomber du lot.
 *
 * Mutation-testé : réintroduire « 4×/jour » dans welcome-email.cjs fait échouer.
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '../..');

let assertions = 0;
function check(cond, msg) {
  assertions++;
  assert.ok(cond, msg);
}

// 4×/jour · 4x/day · 4×/día · 4 fois par jour · 4 veces al día ·
// four times a day · 4×/j
const FORBIDDEN = /(?:4|quatre|four|cuatro)\s*(?:×|x|fois|veces|times)\s*(?:\/\s*|por\s*|par\s*|per\s*|a\s*|al\s*)?(?:jour|day|día|dia|daily|diario|j\b)/i;

const OUTBOUND = [
  'scripts/automation/welcome-email.cjs',
  'scripts/automation/daily-brief.cjs',
  'scripts/automation/recover-abandoned-cart.cjs',
  'scripts/automation/gen-verdict-veilleur.cjs',
  'scripts/automation/seo-outreach-curated.cjs',
  'scripts/automation/data/email-ab-variants.json',
  'scripts/automation/data/social-posts.json',
  'scripts/automation/data/seo-growth/backlink-prospects.json',
  'scripts/automation/lib/share-card.cjs',
  'scripts/generate-social-image.cjs',
];

// Réservés par une PR ouverte : ne pas créer de doublon de chantier, ne pas
// forcer leur merge. Liste informative : quand ces PR fusionnent, l'entrée
// devient inutile mais ne casse rien.
const KNOWN_PENDING = [
  { file: 'scripts/automation/auto-outreach.cjs', pr: 1200 },
  { file: 'scripts/automation/b2b-cold-outreach.cjs', pr: 1310 },
  { file: 'scripts/automation/b2b-us-enrich.cjs', pr: 1225 },
  { file: 'scripts/automation/blast-mollie-offer.cjs', pr: 875 },
  { file: 'scripts/automation/email-weekend.cjs', pr: 1200 },
  { file: 'src/Sargasses_PROD.jsx', pr: 1712 },
  { file: 'scripts/lib/fiche-dive-assets.cjs', pr: 1712 },
  { file: 'scripts/lib/legacy-404-localize.cjs', pr: 1712 },
  { file: 'src/StoryScenes.jsx', pr: 1236 },
];

for (const rel of OUTBOUND) {
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const matches = src
    .split(/\r?\n/)
    .map((line, i) => [line, i + 1])
    .filter(([line]) => FORBIDDEN.test(line));
  check(
    matches.length === 0,
    `${rel} : aucune promesse de cadence 4×/jour (lignes : ${matches.slice(0, 3).map(([line, n]) => `${n}:${line.trim().slice(0, 80)}`).join(' | ')})`,
  );
}

for (const { file, pr } of KNOWN_PENDING) {
  check(fs.existsSync(path.join(ROOT, file)), `${file} existe encore`);
  check(!OUTBOUND.includes(file), `${file} n'est pas scanné deux fois`);
  check(Number.isInteger(pr), `${file} : PR de rattachement documentée`);
}

// Ancres positives : la cadence est remplacée par la vraie source de fraîcheur,
// pas supprimée en silence (une suppression muette ne satisfait pas ce test).
const welcome = fs.readFileSync(path.join(ROOT, 'scripts/automation/welcome-email.cjs'), 'utf8');
check(welcome.includes('à chaque observation'), 'welcome-email FR : observation nommée');
check(welcome.includes('with each new observation'), 'welcome-email EN : observation nommée');
check(welcome.includes('con cada nueva observación'), 'welcome-email ES : observation nommée');
const variants = fs.readFileSync(path.join(ROOT, 'scripts/automation/data/email-ab-variants.json'), 'utf8');
check(
  variants.includes('à chaque observation') && variants.includes('con cada nueva observación'),
  'variantes A/B : observation nommée en FR et ES',
);
const social = fs.readFileSync(path.join(ROOT, 'scripts/automation/data/social-posts.json'), 'utf8');
check(social.includes('à chaque observation'), 'posts sociaux : observation nommée');

// Les copies JSON restent des données valides.
for (const rel of OUTBOUND.filter((f) => f.endsWith('.json'))) {
  check(!!JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')), `${rel} : JSON valide`);
}

console.log(`OUTBOUND_CADENCE_HONESTY PASS (${assertions} assertions, ${OUTBOUND.length} fichiers sortants)`);
