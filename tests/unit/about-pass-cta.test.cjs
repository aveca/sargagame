#!/usr/bin/env node
'use strict';

/**
 * about-pass-cta.test.cjs — CTA pass sur la page /about/ (EN/ES).
 *
 * DÉFAUT MESURÉ (2026-12-23, source public/about/index.html sur main
 * 5ac004aa) : 0 lien /offres/ sur la page de confiance EN/ES. La
 * garantie « A pass, not a subscription » affichait le prix
 * (€7.99 / $8.99) sans aucun chemin d'achat ; seul CTA = le verdict
 * gratuit du jour. Même fuite avant le clic que le tunnel 7 j
 * (modal_open 1605 → pass_cta 34 → sg_conversion 0).
 *
 * Correctif : CTA pass traçable après les garanties (preuve puis
 * offre), relatif (domaine courant préservé), prix d'entrée trip7
 * USD du catalogue avant le clic en EN et ES, honnêteté datée
 * (un pass ne crée pas un verdict actuel quand l'observation
 * vieillit). CTA verdict gratuit inchangé. Aucun prix modifié,
 * aucun checkout touché. Cette garde lie le montant statique au
 * catalogue : si le catalogue change, ce test rougit.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const { B2C } = require(path.join(root, 'scripts', 'lib', 'commercial-catalog.cjs'));
const usd7 = B2C.usd.find(o => o.pass === 'trip7');
assert.ok(usd7 && usd7.days === 7, 'catalogue trip7 USD 7 jours requis');

const html = fs.readFileSync(path.join(root, 'public', 'about', 'index.html'), 'utf8');

const href = '/offres/?utm_source=about&amp;utm_medium=cta&amp;utm_campaign=about_pass';
assert.strictEqual(html.split(href).length - 1, 1, 'exactement un CTA pass traçable');
assert.strictEqual(html.split('/offres/').length - 1, 1, 'exactement un lien /offres/');

// Prix catalogue avant le clic, EN et ES.
for (const frag of [
  `passcta:'See the passes — from ${usd7.price} →'`,
  '7-day pass, one-time payment, no subscription',
  'a pass does not create a current verdict',
  `passcta:'Ver los pases — desde ${usd7.price} →'`,
  'Pase 7 días, pago único, sin suscripción',
  'un pase no crea un veredicto actual',
]) {
  assert.ok(html.includes(frag), `fragment manquant : ${frag}`);
}

// CTA verdict gratuit préservé ; CTA pass après les garanties, avant les crédits.
assert.ok(html.includes('href="/?utm_source=about"'), 'CTA verdict gratuit manquant');
assert.ok(html.indexOf('data-i="g3t"') < html.indexOf(href), 'CTA pass après les garanties');
assert.ok(html.indexOf(href) < html.indexOf('data-i="l3"'), 'CTA pass avant les crédits');

for (const banned of ['7-day free', '7 días gratis', 'live guaranteed', 'en vivo garantizado']) {
  assert.ok(!html.toLowerCase().includes(banned), `promesse interdite : ${banned}`);
}

console.log('about-pass-cta: OK');
