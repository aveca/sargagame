#!/usr/bin/env node
'use strict'

/**
 * research-pass-cta.test.cjs — CTA pass sur les pages recherche.
 *
 * DÉFAUT MESURÉ (2026-12-22, HTML live sargasses-martinique.com/recherche/
 * + source public/) : les 3 pages de confiance recherche/research/
 * investigacion ne contenaient aucun lien /offres/ ni aucun prix — seuls
 * les CTA Pro et fiabilité/à-propos. La page qui prouve la méthode ne
 * proposait jamais l'achat grand public qu'elle rend crédible (même fuite
 * avant le clic que le tunnel 7 j : modal_open 1605 → pass_cta 34).
 *
 * Correctif : carte CTA pass pleine largeur après les cartes audiences,
 * 3 langues, prix d'entrée trip7 du catalogue (EUR page FR ; double
 * devise €/$ pages EN/ES partagées entre domaines EUR et USD, précédent
 * public/about/), honnêteté datée (un pass ne crée pas un verdict actuel).
 * Aucun prix modifié, aucun checkout touché. Cette garde lie les montants
 * statiques au catalogue : si le catalogue change, ce test rougit.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const { B2C } = require(path.join(root, 'scripts', 'lib', 'commercial-catalog.cjs'));
const eur7 = B2C.eur.find(o => o.pass === 'trip7');
const usd7 = B2C.usd.find(o => o.pass === 'trip7');
assert.ok(eur7 && usd7 && eur7.days === 7 && usd7.days === 7, 'catalogue trip7 7 jours requis');
// Formes affichées : EUR catalogue « 7,99 € », USD « $8.99 », EN « €7.99 ».
const eurEn = '€' + eur7.price.replace(' €', '').replace(',', '.');

const pages = [
  { file: 'public/recherche/index.html', utm: 'recherche', prices: [eur7.price],
    frags: ['Pass 7 jours', 'paiement unique, sans abonnement', 'un pass ne crée pas un verdict actuel'] },
  { file: 'public/research/index.html', utm: 'research', prices: [eurEn, usd7.price],
    frags: ['7-day Pass', 'one-time payment, no subscription', 'a pass does not create a current verdict'] },
  { file: 'public/investigacion/index.html', utm: 'investigacion', prices: [usd7.price, eur7.price],
    frags: ['Pase 7 días', 'pago único, sin suscripción', 'un pase no crea un veredicto actual'] },
];

for (const page of pages) {
  const html = fs.readFileSync(path.join(root, page.file), 'utf8');
  const href = `/offres/?utm_source=${page.utm}&amp;utm_medium=cta&amp;utm_campaign=research_pass`;
  assert.strictEqual(html.split(href).length - 1, 1, `${page.file} : exactement un CTA pass traçable`);
  for (const price of page.prices) {
    assert.ok(html.includes(price), `${page.file} : prix catalogue manquant ${price}`);
  }
  for (const frag of page.frags) {
    assert.ok(html.includes(frag), `${page.file} : fragment manquant : ${frag}`);
  }
  // Le CTA suit les cartes audiences (preuve puis offre), avant </main>.
  assert.ok(html.indexOf('class="cta2"') < html.indexOf(href), `${page.file} : CTA après les audiences`);
  assert.ok(html.indexOf(href) < html.indexOf('</main>'), `${page.file} : CTA dans le main`);
  for (const banned of ['7 jours gratuits', '7-day free', '7 días gratis', 'en direct garanti', 'live guaranteed']) {
    assert.ok(!html.toLowerCase().includes(banned), `${page.file} : promesse interdite : ${banned}`);
  }
}

console.log('research-pass-cta: OK');
