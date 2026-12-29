#!/usr/bin/env node
'use strict';

// Verrou confiance/SEO FR (2026-12-28) :
//  1. FAQ Guadeloupe dédiée (éditorial + schéma), jamais la copie Martinique
//     passée au swap aveugle (plages MQ sous un titre GP).
//  2. Pages SEO FR : aucune promesse temps réel / 3 h / plusieurs fois par
//     jour / mise à jour quotidienne, aucun taux de fiabilité figé
//     contradictoire ; contrat honnête = verdict daté, suspendu >= 36 h,
//     renvoi au registre daté /fiabilite/.
//  3. /offres/ : plus de boîte morte alerte@ ; contact = formulaire existant
//     confirmé par le serveur.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf-8');
const vite = read('vite.config.js');

// Bloc SEO FR de vite.config.js : pages + éditoriaux + schémas FAQ.
const frStart = vite.indexOf("{ path: 'carte-sargasses'");
const frEnd = vite.indexOf('// Per-island slug allowlists', frStart);
assert.ok(frStart !== -1 && frEnd > frStart, 'bloc SEO FR localisé dans vite.config.js');
const frBlock = vite.slice(frStart, frEnd);

const forbidden = /temps réel|en direct|toutes les 3 ?h|plusieurs fois par jour|mise à jour quotidienne|quotidiennement|4 fois par jour|76 ?%|79 ?%|80 ?% à J\+1|55-60 ?%/i;
assert.doesNotMatch(frBlock, forbidden, 'SEO FR: aucune promesse temps réel/3h/fiabilité figée');
assert.match(frBlock, /suspendu au-delà de 36 h/, 'SEO FR: suspension 36 h énoncée');
assert.match(frBlock, /Aucun taux figé/, 'SEO FR: fiabilité renvoyée au registre daté');

// FAQ Guadeloupe dédiée.
const gpStart = vite.indexOf('const editorialContentGP');
const gpBlock = vite.slice(gpStart, vite.indexOf('const faqSchemas', gpStart));
assert.ok(gpBlock.includes("'faq':"), "editorialContentGP contient l'article 'faq'");
const gpFaq = gpBlock.slice(gpBlock.indexOf("'faq': `"), gpBlock.indexOf('`,', gpBlock.indexOf("'faq': `")));
assert.match(gpFaq, /<h1>FAQ Sargasses Guadeloupe/, 'GP FAQ: H1 Guadeloupe');
assert.match(gpFaq, /Malendure/, 'GP FAQ: Malendure nommée');
assert.match(gpFaq, /Grande-Terre/, 'GP FAQ: Grande-Terre nommée');
assert.doesNotMatch(gpFaq, /Grande Anse d'Arlet|Anse Dufour|Anse Mitan|Pelée/, 'GP FAQ: aucune plage martiniquaise');
assert.match(vite, /const faqSchemasGP/, 'faqSchemasGP dédié présent');
assert.match(vite, /faqSchemasGP\[p\]/, 'miroir GP: schéma FAQ Guadeloupe câblé');

// Autres sources SEO FR.
for (const rel of ['scripts/prepare-ftp.cjs', 'index.html', 'scripts/automation/generate-seo-pages.cjs']) {
  const src = read(rel);
  assert.doesNotMatch(src, /Fiabilité : 80%|carte en temps réel|prévisions en temps réel|recalculé chaque jour/i, rel + ': promesses alignées');
}

// Fiche plage SEO FR (noscript) : pas de cadence 4 fois par jour.
assert.doesNotMatch(vite, /croise l'image 4 fois par jour/, 'fiche SEO FR: pas de cadence 4 fois par jour');

// Offres : boîte morte retirée, formulaire confirmé serveur conservé.
const offers = read('scripts/lib/offers-page.cjs');
assert.doesNotMatch(offers, /mailto:|alerte@sargasses-martinique\.com|Support uniquement par e-mail/, 'offres: plus de boîte morte ni promesse e-mail');
assert.match(offers, /id="pro-question"/, 'offres: formulaire contact existant conservé');
const publicOffers = read('public/offres/index.html');
assert.doesNotMatch(publicOffers, /mailto:alerte@|carte en temps réel|réponse rapide/, 'public/offres: contact et promesses alignés');

console.log('SEO_FR_CONFIANCE PASS');
