#!/usr/bin/env node
'use strict';
/**
 * Garde lot 2 SEO commercial (2026-12-21) : les pages mois (intent
 * « sargasses en <mois> », voyageurs qui préparent un séjour) n'avaient
 * aucun lien /offres/ ni /premium/ — CTA carte seulement. On verrouille le
 * maillage commercial localisé + prix catalogue inchangés, sans promesse
 * de fraîcheur nouvelle.
 */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.resolve(__dirname, '../../scripts/lib/month-pages.cjs'), 'utf8');

assert.match(src, /href="\/offres\/"/, 'lien offres');
assert.match(src, /href="\/premium\/"/, 'lien premium');
assert.match(src, /comparatif|comparison|comparativa/, 'lien comparatif localisé');
assert.ok(src.includes('7,99 €'), 'prix FR inchangé');
assert.ok(src.includes('$8.99'), 'prix USD inchangé');
assert.doesNotMatch(src, /temps réel|real-time|tiempo real/i, 'aucun faux temps réel ajouté');
console.log('SEO_MOIS_COMMERCIAL_20261221 PASS');
