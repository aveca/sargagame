#!/usr/bin/env node
'use strict'
/**
 * issue-2246-copy-coherence.test.cjs
 *
 * Defauts (parcours visiteur 2026-12-30) : /premium/ promettait
 * « J+1 a J+7 » alors que la fiche montre aujourd'hui + 6 jours futurs
 * (7 jours au total), vendait « sans publicite » alors qu'un emplacement
 * publicitaire est visible en gratuit, et le lien nav vers /previsions/
 * s'appelait « Comment ca marche ». Le « 1,84 EUR/jour » Pro releve en
 * petit corps n'existe nulle part dans le code (690/365 = 1,89) : verrou
 * anti-regression, aucun prix/checkout touche.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const { buildPage } = require(path.join(ROOT, 'scripts/lib/premium-page.cjs'))

const cases = [
  { region: { id: 'mq', name: 'Martinique', domain: 'sargasses-martinique.com', primaryLang: 'fr', currency: 'EUR' },
    horizon: 'aujourd’hui + 6 jours', pay: 'Payer 7,99 € — accès 7 jours' },
  { region: { id: 'florida', name: 'Miami', domain: 'sargassummiami.com', primaryLang: 'en', currency: 'USD' },
    horizon: 'today + 6 days', pay: 'Pay $8.99 — 7 days access' },
  { region: { id: 'tulum', name: 'Tulum', domain: 'sargazotulum.com', primaryLang: 'es', currency: 'USD' },
    horizon: 'hoy + 6 días', pay: 'Pagar $8.99 — acceso 7 días' },
]

for (const c of cases) {
  const html = buildPage(c.region, { trackRecord: null, iso: '2026-12-29T12:00:00Z' })
  assert.ok(html.toLowerCase().includes(c.horizon), `${c.region.id} : horizon aujourd'hui + 6 jours`)
  assert.ok(!/J\+7|day \+7/i.test(html), `${c.region.id} : plus de promesse J+7`)
  assert.ok(!/sans publicité|no ads|sin publicidad/i.test(html), `${c.region.id} : plus de promesse sans pub`)
  assert.ok(html.includes(c.pay), `${c.region.id} : prix/bouton inchanges`)
}

const hero = fs.readFileSync(path.join(ROOT, 'src/HomeHeroV2.jsx'), 'utf8')
for (const label of ['"Prévisions"', '"Forecast"', '"Pronóstico"']) {
  assert.ok(hero.includes(`links: [`) && hero.includes(label), `nav hero : lien previsions ${label}`)
}
assert.ok(!hero.includes('"Comment ça marche"]'), 'nav hero : ancien libelle retire')

const sheet = fs.readFileSync(path.join(ROOT, 'src/BeachSheet.jsx'), 'utf8')
assert.ok(sheet.includes('paddingBottom:"calc(10px + env(safe-area-inset-bottom))"'),
  'fiche : CTA collant avec marge safe-area')
assert.ok(sheet.includes('calc(28px + env(safe-area-inset-bottom))'),
  'fiche : espace bas reserve, contenu final jamais recouvert')

const modal = fs.readFileSync(path.join(ROOT, 'src/PremiumModal.jsx'), 'utf8')
assert.ok(!modal.includes('1,84') && !modal.includes('1.84'), 'modale : aucun 1,84 EUR/jour en dur')
assert.equal((690 / 365).toFixed(2), '1.89', 'Pro annuel : 690/365 = 1,89 EUR/jour')

console.log('issue-2246-copy-coherence: OK')
