#!/usr/bin/env node
/**
 * public-pages-cadence-honesty.test.cjs
 *
 * Verrou d'honnêteté (#1117) sur les pages statiques SERVIES du dossier
 * public/ : aucune surface ne doit promettre une mise à jour satellite
 * « 4×/jour » (ou 4 fois par jour, 4× a day, 4 veces al día, 4×/j…).
 *
 * POURQUOI : NOAA AOML publie UN composite AFAI par jour (AGENTS.md § SLA
 * cadence-aware). La fraîcheur réelle se lit depuis erddapTimestamp
 * (scripts/lib/satellite-freshness.cjs) ; une cadence quadru-quotidienne
 * affichée est une promesse non fondée - même quand le pipeline tourne
 * plusieurs fois par jour, une nouvelle observation n'est pas garantie.
 *
 * Complète les verrous existants par surface (homepages, B2B, chat,
 * sargasses-aujourdhui…) qui ne couvrent pas les pages de public/.
 * Le chantier app est couvert séparément par la PR #1712.
 *
 * Mutation-testé : réintroduire « 4×/jour » dans une page fait échouer.
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '../..');
const PUBLIC = path.join(ROOT, 'public');

// 4×/jour · 4x/jour · 4 fois par jour · quatre fois par jour · 4× a day ·
// four times a day · 4 veces al día · 4×/día · 4×/j (abréviation affichée)
const FORBIDDEN = /(?:4\s*(?:×|x|fois|veces)|quatre\s+fois|four\s+times)\s*(?:\/\s*|por\s*|par\s*|per\s*|a\s*|al\s*)?(?:jour|day|día|dia|daily|diario|j\b)/gi;

// Seule exception admise : un avertissement qui dit l'INVERSE de la promesse.
// Il est vérifié présent (l'exception ne peut pas pourrir en silence) puis retiré
// avant le scan - le reste du fichier reste contrôlé.
const ALLOWED_DISCLAIMERS = [
  { file: 'public/recherche/index.html', phrase: 'pas comme un flux quatre fois par jour' },
];

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(html|js|json)$/.test(entry.name)) out.push(full);
  }
  return out;
}

let assertions = 0;
function check(cond, msg) {
  assertions++;
  assert.ok(cond, msg);
}

for (const allowed of ALLOWED_DISCLAIMERS) {
  const src = fs.readFileSync(path.join(ROOT, allowed.file), 'utf8');
  check(src.includes(allowed.phrase), `${allowed.file} : l'avertissement honnête « ${allowed.phrase} » doit rester présent`);
}

const files = walk(PUBLIC, []);
check(files.length > 100, `public/ doit être scanné en entier (${files.length} fichiers)`);

const violations = [];
for (const file of files) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  let src = fs.readFileSync(file, 'utf8');
  for (const allowed of ALLOWED_DISCLAIMERS) {
    if (rel === allowed.file) src = src.split(allowed.phrase).join('');
  }
  src.split(/\r?\n/).forEach((line, i) => {
    const matches = line.match(FORBIDDEN);
    if (matches) violations.push(`${rel}:${i + 1} → ${matches.join(', ')}`);
  });
}
check(
  violations.length === 0,
  `aucune promesse de cadence satellite 4×/jour sur les pages servies :\n    ${violations.slice(0, 10).join('\n    ')}`,
);

// Ancres positives : le remplacement nomme la vraie source de fraîcheur au lieu
// de vider la phrase (une suppression silencieuse ne satisferait pas ce test).
const onboarding = fs.readFileSync(path.join(PUBLIC, 'onboarding.html'), 'utf8');
check(onboarding.includes('<strong>136 plages</strong>'), 'onboarding : la preuve sociale garde le nombre de plages');
check(!/136 plages[^<]*4/.test(onboarding), "onboarding : le nombre de plages n'est plus accroché à une cadence");
const apiDocs = fs.readFileSync(path.join(PUBLIC, 'api/index.html'), 'utf8');
check(/plusieurs fois par jour, mais une nouvelle observation AFAI n[’']est pas garantie/.test(apiDocs), 'API docs : cadence de vérification non chiffrée + garantie explicitement absente');

console.log(`PUBLIC_PAGES_CADENCE_HONESTY PASS (${assertions} assertions, ${files.length} fichiers scannés)`);
