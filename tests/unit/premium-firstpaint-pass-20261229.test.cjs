#!/usr/bin/env node
'use strict'

/**
 * premium-firstpaint-pass-20261229.test.cjs
 *
 * Defaut : /premium/?pass=trip7 servait un HTML initial annonçant
 * « Pass choisi : 30 jours » et un bouton Payer 30 jours sur les
 * 6 domaines. Le script principal corrigeait ensuite, mais le
 * premier paint contredisait le choix transmis depuis /offres/.
 *
 * Contrat : un script synchrone place immediatement apres #payBtn
 * applique, avant le premier paint, le pass whitelisté au recap,
 * au bouton Payer et a la carte serveur. Sans parametre valide,
 * repli sur le pass mis en avant existant (p30). Les libelles sont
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
    trip7Recap: 'Pass choisi : 7 jours — 7,99 € · paiement unique, sans abonnement',
    trip7Pay: 'Payer 7,99 € — accès 7 jours',
    p30Recap: 'Pass choisi : 30 jours — 14,99 € · paiement unique, sans abonnement',
    seasonPay: 'Payer 24,99 € — accès 210 jours',
    forbidden: '$8.99',
  },
  {
    region: { id: 'florida', name: 'Miami', domain: 'sargassummiami.com', primaryLang: 'en', currency: 'USD' },
    trip7Recap: 'Selected pass: 7 days — $8.99 · one-time payment, no subscription',
    trip7Pay: 'Pay $8.99 — 7 days access',
    p30Recap: 'Selected pass: 30 days — $16.99 · one-time payment, no subscription',
    seasonPay: 'Pay $27.99 — 210 days access',
    forbidden: '7,99 €',
  },
  {
    region: { id: 'cancun', name: 'Cancún', domain: 'sargassumcancun.com', primaryLang: 'es', currency: 'USD' },
    trip7Recap: 'Pase elegido: 7 días — $8.99 · pago único, sin suscripción',
    trip7Pay: 'Pagar $8.99 — acceso 7 días',
    p30Recap: 'Pase elegido: 30 días — $16.99 · pago único, sin suscripción',
    seasonPay: 'Pagar $27.99 — acceso 210 días',
    forbidden: '7,99 €',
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
  assert.ok(firstPaint.includes(c.trip7Recap), `${c.region.id} : recap trip7 premier paint`)
  assert.ok(firstPaint.includes(c.trip7Pay), `${c.region.id} : bouton trip7 premier paint`)
  assert.ok(firstPaint.includes(c.p30Recap), `${c.region.id} : repli p30 premier paint`)
  assert.ok(firstPaint.includes(c.seasonPay), `${c.region.id} : bouton season premier paint`)
  assert.ok(!firstPaint.includes(c.forbidden),
    `${c.region.id} : aucune devise etrangere dans les libelles premier paint`)
  assert.ok(firstPaint.includes("new URLSearchParams(location.search).get('pass')"),
    `${c.region.id} : lecture synchrone du parametre pass`)
  assert.ok(firstPaint.includes("Object.prototype.hasOwnProperty.call(L,p)?p:\"p30\""),
    `${c.region.id} : whitelist stricte, repli p30`)
  assert.ok(!html.includes('sg-pass-intro'),
    `${c.region.id} : aucune intro prix doublee`)
}

const pub = fs.readFileSync(path.join(ROOT, 'public/premium/index.html'), 'utf8')
assert.ok(pub.includes('data-sg-premium-firstpaint'),
  'public/premium : script premier paint present')
assert.ok(pub.includes('Pass choisi : 7 jours — 7,99 €'),
  'public/premium : recap trip7 EUR present')
assert.ok(pub.includes('Payer 7,99 € — accès 7 jours'),
  'public/premium : bouton trip7 EUR present')
assert.ok(!pub.includes('sg-pass-intro'),
  'public/premium : aucune intro prix doublee')

console.log('OK : /premium/?pass=trip7 coherent des le premier paint (FR EUR, EN USD, ES USD)')
