#!/usr/bin/env node
'use strict'

/**
 * premium-firstpaint-pass-20261229.test.cjs
 *
 * Defaut : /premium/?pass=trip7 servait un HTML initial annonçant
 * « Pass choisi : 7 jours » et un bouton Payer 7 jours sur les
 * 6 domaines. Le script principal corrigeait ensuite, mais le
 * premier paint contredisait le choix transmis depuis /offres/.
 *
 * Contrat : un script synchrone place immediatement apres #payBtn
 * applique, avant le premier paint, le pass whitelisté au recap,
 * au bouton Payer et a la carte serveur. Sans parametre valide,
 * repli sur le défaut mission #2234 (trip7). Les libelles sont
 * generes depuis le catalogue regional existant (EUR/USD, FR/EN/ES) :
 * aucun prix ni mecanisme checkout modifie, aucune intro prix doublee.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const { buildPage } = require(path.join(ROOT, 'scripts/lib/premium-page.cjs'))

const cases = [
  {
    region: { id: 'mq', name: 'Martinique', domain: 'sargasses-martinique.com', primaryLang: 'fr', currency: 'EUR' },
    trip7: '"trip7":{"cents":799,"days":7}',
    p30: '"p30":{"cents":1499,"days":30}',
    season: '"season":{"cents":2499,"days":210}',
    recapTemplate: 'Pass choisi : __DAYS__ jours — __PRICE__ · paiement unique, sans abonnement',
    payTemplate: 'Payer __PRICE__ — accès __DAYS__ jours',
    currency: '"EUR"',
  },
  {
    region: { id: 'florida', name: 'Miami', domain: 'sargassummiami.com', primaryLang: 'en', currency: 'USD' },
    trip7: '"trip7":{"cents":899,"days":7}',
    p30: '"p30":{"cents":1699,"days":30}',
    season: '"season":{"cents":2799,"days":210}',
    recapTemplate: 'Selected pass: __DAYS__ days — __PRICE__ · one-time payment, no subscription',
    payTemplate: 'Pay __PRICE__ — __DAYS__ days access',
    currency: '"USD"',
  },
  {
    region: { id: 'cancun', name: 'Cancún', domain: 'sargassumcancun.com', primaryLang: 'es', currency: 'USD' },
    trip7: '"trip7":{"cents":899,"days":7}',
    p30: '"p30":{"cents":1699,"days":30}',
    season: '"season":{"cents":2799,"days":210}',
    recapTemplate: 'Pase elegido: __DAYS__ días — __PRICE__ · pago único, sin suscripción',
    payTemplate: 'Pagar __PRICE__ — acceso __DAYS__ días',
    currency: '"USD"',
  },
]

for (const c of cases) {
  const html = buildPage(c.region, { trackRecord: null })
  const payAt = html.indexOf('id="payBtn"')
  const firstPaintAt = html.indexOf('data-sg-premium-firstpaint')
  const mainScriptAt = html.indexOf('const CATALOGUE')
  assert.ok(payAt !== -1 && firstPaintAt > payAt,
    `${c.region.id} : script premier paint immediatement apres #payBtn`)
  assert.ok(mainScriptAt !== -1 && firstPaintAt < mainScriptAt,
    `${c.region.id} : script premier paint avant le script principal`)
  const firstPaint = html.slice(firstPaintAt, mainScriptAt)
  assert.ok(firstPaint.includes(c.trip7), `${c.region.id} : trip7 centimes/jours premier paint`)
  assert.ok(firstPaint.includes(c.p30), `${c.region.id} : repli trip7 centimes/jours premier paint`)
  assert.ok(firstPaint.includes(c.season), `${c.region.id} : season centimes/jours premier paint`)
  assert.ok(firstPaint.includes(c.recapTemplate), `${c.region.id} : gabarit recap localise`)
  assert.ok(firstPaint.includes(c.payTemplate), `${c.region.id} : gabarit bouton localise`)
  assert.ok(firstPaint.includes(c.currency), `${c.region.id} : devise regionale premier paint`)
  assert.ok(!/[0-9]+[.,][0-9]{2}\s*(€|\$)|\$[0-9]+[.,][0-9]{2}/.test(firstPaint),
    `${c.region.id} : aucun prix litteral duplique dans le script premier paint`)
  assert.ok(firstPaint.includes("new URLSearchParams(location.search).get('pass')"),
    `${c.region.id} : lecture synchrone du parametre pass`)
  assert.ok(firstPaint.includes("Object.prototype.hasOwnProperty.call(L,p)?p:\"trip7\""),
    `${c.region.id} : whitelist stricte, repli trip7 (mission #2234)`)
  assert.ok(!html.includes('sg-pass-intro'),
    `${c.region.id} : aucune intro prix doublee`)
}

const pub = fs.readFileSync(path.join(ROOT, 'public/premium/index.html'), 'utf8')
assert.ok(pub.includes('data-sg-premium-firstpaint'),
  'public/premium : script premier paint present')
assert.ok(pub.includes('"trip7":{"cents":799,"days":7}'),
  'public/premium : trip7 EUR centimes/jours present')
assert.ok(pub.includes('Pass choisi : __DAYS__ jours — __PRICE__'),
  'public/premium : gabarit recap FR present')
assert.ok(!pub.includes('sg-pass-intro'),
  'public/premium : aucune intro prix doublee')

console.log('OK : /premium/?pass=trip7 coherent des le premier paint (FR EUR, EN USD, ES USD)')
