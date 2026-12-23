#!/usr/bin/env node
'use strict';

/**
 * veilleur-pass-cta.test.cjs — CTA pass sur la page /veilleur/.
 *
 * DÉFAUT MESURÉ (2026-12-22, HTML live des 6 domaines + source
 * public/veilleur/index.html) : la carte B2C « SABLE/SAND/ARENA »
 * affichait un prix mais son CTA renvoyait vers l'accueil Martinique
 * (« Voir ma plage — gratuit »), aucun lien /offres/ sur la page ;
 * et le prix ES était faux : « 5,99 $ » alors que le catalogue
 * trip7 USD vaut $8.99. Page storytelling qui prouve la mesure,
 * sans chemin d'achat grand public (fuite avant le clic, tunnel
 * 7 j : modal_open 1605 → pass_cta 34 → sg_conversion 0).
 *
 * Correctif : le CTA de la carte B2C (3 langues) mène en relatif
 * (domaine courant préservé) à /offres/ avec utm traçable, prix
 * d'entrée trip7 du catalogue avant le clic, honnêteté datée
 * (« verdict date, jamais invente »). Le verdict gratuit reste
 * annoncé et les CTA hero/sortie gratuits sont inchangés.
 * Aucun prix modifié, aucun checkout touché. Cette garde lie les
 * montants statiques au catalogue : si le catalogue change,
 * ce test rougit.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const { B2C } = require(path.join(root, 'scripts', 'lib', 'commercial-catalog.cjs'));
const eur7 = B2C.eur.find(o => o.pass === 'trip7');
const usd7 = B2C.usd.find(o => o.pass === 'trip7');
assert.ok(eur7 && usd7 && eur7.days === 7 && usd7.days === 7, 'catalogue trip7 7 jours requis');

const html = fs.readFileSync(path.join(root, 'public', 'veilleur', 'index.html'), 'utf8');

const href = '/offres/?utm_source=veilleur&utm_medium=cta&utm_campaign=veilleur_pass';
assert.strictEqual(html.split(href).length - 1, 3, 'exactement un CTA pass traçable par langue (FR/EN/ES)');

// Prix catalogue avant le clic, dans les 3 langues ; ancien prix ES faux absent.
assert.ok(html.includes(`Pass 7 jours des ${eur7.price}`), 'FR : prix EUR catalogue manquant');
assert.ok(html.includes(`7-day pass from ${usd7.price}`), 'EN : prix USD catalogue manquant');
assert.ok(html.includes(`Pase 7 dias desde ${usd7.price}`), 'ES : prix USD catalogue manquant');
assert.ok(!html.includes('5,99'), 'ancien prix ES faux 5,99 encore présent');

// CTA B2C explicites ; verdict gratuit et CTA hero gratuits préservés.
for (const frag of [
  `cta:"Voir les pass — des ${eur7.price}"`,
  `cta:"See the passes — from ${usd7.price}"`,
  `cta:"Ver los pases — desde ${usd7.price}"`,
  'Le verdict du jour, gratuit.',
  'heroCta:"Voir ma plage — gratuit"',
  'verdict date, jamais invente',
  'dated verdict, never invented',
  'veredicto fechado, nunca inventado',
]) {
  assert.ok(html.includes(frag), `fragment manquant : ${frag}`);
}

for (const banned of ['7 jours gratuits', '7-day free', '7 dias gratis', 'en direct garanti', 'live guaranteed']) {
  assert.ok(!html.toLowerCase().includes(banned), `promesse interdite : ${banned}`);
}

console.log('veilleur-pass-cta: OK');
