#!/usr/bin/env node
'use strict'
// Pro honnete 2026-12-28 : aucune promesse superieure au contrat sur les
// surfaces de vente Pro. Recap + perimetre avant la caisse, contact en
// ligne (boite morte alerte@ retiree), pas de SMS, pas d'alerte garantie
// avant les clients, widget livre apres paiement confirme seulement.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const pricing = ['public/pro/pricing/index.html', 'public/pro/en/pricing/index.html', 'public/pro/es/pricing/index.html']
for (const rel of pricing) {
  const html = read(rel)
  assert.ok(!html.includes('alerte@sargasses-martinique.com'), rel + ' : pas de boite morte')
  assert.ok(!html.includes('data-support'), rel + ' : pas de contact reecrit vers la boite morte')
  assert.ok(html.includes('/offres/#pro-question'), rel + ' : contact formulaire en ligne')
  assert.ok(!/before your guests|avant vos clients|antes que tus huéspedes/i.test(html), rel + ' : pas d alerte garantie avant les clients')
  assert.ok(!/free conditions widget|widget gratuit/i.test(html), rel + ' : pas de widget direct/gratuit')
  const recapAt = html.search(/Récap avant de payer|Summary before you pay|Resumen antes de pagar/)
  const payAt = html.indexOf('class="payrow"')
  assert.ok(recapAt > -1 && payAt > recapAt, rel + ' : recap + perimetre avant les boutons Mollie')
  assert.ok(/Martinique|Martinica/.test(html.slice(recapAt, payAt)), rel + ' : perimetre valide MQ/GP dans le recap, pas seulement en bas de page')
}

const payJs = read('public/pro/pricing-pay.js')
assert.ok(!payJs.includes('mailto:') && !payJs.includes('data-support'), 'pricing-pay.js ne reecrit plus aucun contact')

const offers = read('scripts/lib/offers-page.cjs')
assert.ok(!offers.includes('/api/mollie-pay?plan=${'), 'offres : aucun lien Mollie Pro direct sans recap')
assert.ok(offers.includes('proRecap') && offers.includes('/pro/pricing/#plan-pro'), 'offres : recap puis pricing')

const hotels = [
  'public/pro/hotels/index.html', 'public/pro/en/hotels/index.html',
  'public/pro/en/sargassum-forecast-cancun-hotels/index.html',
  'public/pro/en/sargassum-forecast-miami-hotels/index.html',
  'public/pro/en/sargassum-forecast-punta-cana-hotels/index.html',
  'public/pro/es/hotels/index.html',
  'public/pro/es/pronostico-sargazo-cancun-hoteles/index.html',
  'public/pro/es/pronostico-sargazo-punta-cana-hoteles/index.html',
]
for (const rel of hotels) {
  const html = read(rel)
  assert.ok(!/Email or SMS|Email o SMS|par e-mail ou SMS/i.test(html), rel + ' : pas de promesse SMS')
}
console.log('OK pro-honnete-20261228 (recap, perimetre, contact, SMS)')
