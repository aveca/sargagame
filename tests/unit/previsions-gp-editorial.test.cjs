#!/usr/bin/env node
'use strict';

// /previsions/ Guadeloupe : l'article éditorial GP doit être dédié, pas un
// copier-coller de la Martinique passé par le swap aveugle du miroir GP.
// Modèle : tests/unit/commune-seo-pages-freshness-copy.test.cjs — le test lit
// vite.config.js en source (convention du repo pour le contenu statique) et
// échoue sur l'ancien contenu (pas d'editorialContentGP), passe sur le nouveau.
// La preuve de bout en bout (dist/_gp/previsions/index.html après build) est
// vérifiée manuellement dans la PR, pas ici (le build est trop lent pour un test
// unitaire).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const vite = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf-8');

// --- 1. L'override GP existe ---------------------------------------------
const gpStart = vite.indexOf('editorialContentGP');
assert.ok(gpStart !== -1, 'editorialContentGP doit exister dans vite.config.js');

const gpBlock = vite.slice(gpStart, vite.indexOf('const faqSchemas', gpStart));
assert.ok(gpBlock.includes("'previsions'"), "editorialContentGP doit contenir l'article 'previsions'");

const gpArticle = gpBlock.slice(
  gpBlock.indexOf("'previsions': `") + "'previsions': `".length,
  gpBlock.indexOf('`,', gpBlock.indexOf("'previsions': `")),
);

// --- 2. Contenu GP : vraies plages guadeloupéennes, pas de Martinique -----
assert.match(gpArticle, /<h1>Prévisions sargasses Guadeloupe — 7 jours par plage<\/h1>/, 'GP: H1 dédié Guadeloupe');
assert.match(gpArticle, /href="\/plages\/plage-de-malendure\//, 'GP: lien Plage de Malendure (Bouillante)');
assert.match(gpArticle, /href="\/plages\/la-grande-anse-deshaies\//, 'GP: lien La Grande Anse (Deshaies)');
assert.match(gpArticle, /href="\/plages\/plage-de-la-perle\//, 'GP: lien Plage de la Perle (Deshaies)');
assert.match(gpArticle, /Malendure/, 'GP: Malendure nommée');
assert.match(gpArticle, /La Grande Anse/, 'GP: La Grande Anse nommée');
assert.match(gpArticle, /Plage de la Perle/, 'GP: Plage de la Perle nommée');
assert.doesNotMatch(gpArticle, /Martinique/, 'GP: aucune mention de la Martinique');
assert.doesNotMatch(gpArticle, /Grande Anse d'Arlet|Anse Dufour|Anse Mitan/, 'GP: aucune plage martiniquaise');
assert.doesNotMatch(gpArticle, /meilleures-plages-martinique|saison-sargasses-martinique/, 'GP: aucun lien vers les pages MQ');

// --- 3. Structure reprise (méthode, niveaux, fiabilité) -------------------
assert.match(gpArticle, /<h2>Comment fonctionnent les prévisions 7 jours \?<\/h2>/, 'GP: section méthode');
assert.match(gpArticle, /<h2>Que signifient les niveaux \?<\/h2>/, 'GP: section niveaux');
assert.match(gpArticle, /<h2>Fiabilité des prévisions<\/h2>/, 'GP: section fiabilité');
assert.match(gpArticle, /href="\/meilleures-plages-guadeloupe-sargasses\//, 'GP: lien meilleures plages GP');
assert.match(gpArticle, /href="\/previsions-methode\//, 'GP: lien méthode');
// Fiabilité : aucun taux figé contradictoire (80 % GP vs 76-79 % MQ) dans
// l'éditorial ; renvoi au registre daté /fiabilite/ (échantillon + fenêtre).
assert.match(gpArticle, /Aucun taux figé/, 'GP: aucun taux de fiabilité figé promis');
assert.match(gpArticle, /registre|page fiabilité/, 'GP: renvoi au registre fiabilité daté');
assert.doesNotMatch(gpArticle, /80 ?% à J\+1|76% à 79%/, 'GP: pas de taux figé contradictoire');

// --- 4. L'article MQ est inchangé -----------------------------------------
const mqStart = vite.indexOf("'previsions': `<article><h1>Prévisions sargasses Martinique et Guadeloupe");
assert.ok(mqStart !== -1, 'MQ: article previsions partagé toujours présent');
const mqArticle = vite.slice(mqStart, vite.indexOf('`,', mqStart));
assert.match(mqArticle, /Grande Anse d'Arlet, Anse Dufour, Anse Mitan/, 'MQ: plages Caraïbe toujours citées');

// --- 5. Le miroir GP utilise l'override au lieu du swap aveugle ----------
assert.match(
  vite,
  /editorialContentGP\[p\] \? `<noscript>\$\{editorialContentGP\[p\]\}<\/noscript>`/,
  'miroir éditorial: override GP si présent, sinon swap aveugle',
);
// Le swap est ciblé sur le bloc <article> injecté : un swap sur tous les
// <noscript> partait du commentaire « <noscript> SEO » (index.html) jusqu'à
// la fermeture du bloc éditorial et réécrivait tout le corps de la page.
assert.match(
  vite,
  /\(<noscript><article>\[\\s\\S\]\*\?<\\\/article><\\\/noscript>\)/,
  'miroir éditorial: swap ciblé sur le bloc <article> injecté',
);
assert.doesNotMatch(
  vite,
  /\(\<noscript\>\[\\s\\S\]\*\?\<\\\/noscript\>\)\/g, \(m\) => m\.replace\(\/Martinique\/g, 'Guadeloupe'\)/,
  'miroir éditorial: plus de swap aveugle sur tous les <noscript>',
);

// --- 6. FAQPage héritée : swap île dans ce bloc uniquement ----------------
// (les FAQ injectées par faqSchemas sont déjà régionales et peuvent citer
// légitimement l'autre île — on ne les touche pas).
assert.match(
  vite,
  /Quelle plage de Martinique/,
  'miroir éditorial: swap FAQPage héritée ciblé sur la question MQ',
);

// --- 7. Compteur 53 → 83 ---------------------------------------------------
assert.match(
  vite,
  /Scores de 53 plages en Guadeloupe\/g, 'Scores de 83 plages en Guadeloupe'/,
  'miroir éditorial: compteur WebApplication 53 → 83 plages GP',
);
const gpMirrorStart = vite.indexOf('const toGpMirror');
assert.ok(gpMirrorStart !== -1, 'toGpMirror doit exister');
const gpMirrorBlock = vite.slice(gpMirrorStart, vite.indexOf('const scriptMatch', gpMirrorStart));
assert.match(
  gpMirrorBlock,
  /Scores de 53 plages en Martinique\/g, 'Scores de 83 plages en Guadeloupe'/,
  'toGpMirror: compteur 53 plages MQ → 83 plages GP (corrige /plages/ GP)',
);

// --- 8. Métadonnées héritées : mêmes swaps que toGpMirror ----------------
// (geo, nom WebApplication, phrase du premier paint injectée avec REGION=mq).
const editorialMirrorStart = vite.indexOf("gpPageHtml = gpPageHtml");
assert.ok(editorialMirrorStart !== -1, 'miroir éditorial GP doit exister');
const editorialMirrorBlock = vite.slice(editorialMirrorStart, vite.indexOf('const gpMirrorEditorialDir', editorialMirrorStart));
assert.match(
  editorialMirrorBlock,
  /\(<meta name="geo\\\.region" content="\)MQ\("\)/,
  'miroir éditorial: geo.region MQ → GP',
);
assert.match(
  editorialMirrorBlock,
  /\(<meta name="geo\\\.placename" content="\)Martinique\("\)/,
  'miroir éditorial: geo.placename Martinique → Guadeloupe',
);
assert.match(
  editorialMirrorBlock,
  /\("name":"Plages \)Martinique/,
  'miroir éditorial: nom WebApplication Plages Martinique → Guadeloupe',
);
assert.match(
  editorialMirrorBlock,
  /L'état de chaque plage de Martinique\/g, "L'état de chaque plage de Guadeloupe"/,
  'miroir éditorial: phrase du premier paint Martinique → Guadeloupe',
);

console.log('PREVISIONS_GP_EDITORIAL PASS');
