#!/usr/bin/env node
'use strict'
// SARG-8H-O6 — Le noscript des homes SECONDAIRES (region-seo-pages, branche
// else / préfixe non vide) doit porter un <h1> localisé + l'intro + les liens
// plages dans la même langue. Mesuré avant correctif sur build Riviera Maya :
// dist/en/index.html h1=0, 34 hrefs (FAQ+hubs seuls) contre racine h1=1/48.
// Les textes viennent de homeTitle/homeDesc déjà générés (zéro copie
// inventée) ; les liens utilisent le motif existant des pages plages
// (${prefix}/${t.beachesDir}/${slug}/, cf. beachLink l.819).
// NB : les shells MQ/GP /en|es/ sont produits par vite.config.js (verrouillé
// #1643) — ce verrou ne couvre que la branche secondaire libre.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const src = fs.readFileSync(path.join(__dirname, '../../scripts/lib/region-seo-pages.cjs'), 'utf8')

// Le bloc homeIntro doit exister dans la branche secondaire (else).
const introIdx = src.indexOf('const homeIntro')
assert.ok(introIdx >= 0, 'bloc homeIntro du noscript secondaire introuvable')
const introBlock = src.slice(introIdx, introIdx + 700)
assert.match(introBlock, /<h1>\$\{esc\(homeTitle\)\}<\/h1>/,
  'le noscript secondaire doit porter un <h1> localisé (homeTitle échappé)');
assert.match(introBlock, /<p>\$\{esc\(homeDesc\)\}<\/p>/,
  'l intro du noscript secondaire doit réutiliser homeDesc (échappé)');
assert.match(introBlock, /href="\$\{prefix\}\/\$\{t\.beachesDir\}\/\$\{b\.slug\}\/"/,
  'les liens plages du noscript secondaire doivent suivre le motif des pages plages de la langue');
assert.match(introBlock, /esc\(t\.allBeaches\)/,
  'le libellé de la liste plages doit venir du template de langue (t.allBeaches)');
// Insertion avant #root, dans le MÊME noscript que la FAQ existante.
assert.match(src, /<noscript>\$\{homeIntro\}\$\{faqHtml\}<\/noscript>/,
  'homeIntro doit précéder la FAQ dans le noscript secondaire');

// La branche primaire (racine) reste inchangée : injection FAQ avant </noscript>.
assert.match(src, /home\.replace\('<\/noscript>', `\$\{faqHtml\}<\/noscript>`\)/,
  'la branche primaire doit conserver son injection FAQ avant </noscript> (inchangée)');

console.log('SECONDARY_HOME_NOSCRIPT PASS (h1+intro+liens plages localisés dans les shells secondaires ; racine inchangée)')
