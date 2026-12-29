#!/usr/bin/env node
'use strict'

/**
 * offres-premium-revue-20261222.test.cjs
 *
 * DÉFAUTS PROUVÉS LIVE 2026-12-22 (Playwright desktop + mobile 390 px,
 * 6 domaines, captures revue-interface-20261222/offres-premium) :
 *   1. /premium/ : après clic sur le CTA hero « Voir les passes — dès 7,99 € »,
 *      le prix de la 1re carte (7,99 €) est COUPÉ sous le header
 *      (scroll-margin-top:72px insuffisant, header mobile ~110 px) ;
 *   2. /premium/ EN/ES : placeholder email français « email@exemple.com »
 *      et marque « SARGASSES » sur les pages anglaise/espagnole ;
 *   3. /offres/ : lien marque header 34 px de haut et lien contact
 *      17-39 px (< 44 px tactile) sur les 6 domaines ; le contact est le
 *      formulaire confirmé serveur (la boîte alerte@ est morte, 2026-12-28) ;
 *   4. /offres/ EN/ES : JSON-LD en français (« Pass 7 jours »,
 *      « jours d acces ») et marque « Sargasses » ;
 *   5. /offres/#pass (ancre récupération panier) sans scroll-margin :
 *      même prix coupé sous le header à l'atterrissage.
 *
 * CONTRAT (présentation seulement, aucun prix/href/checkout touché) :
 * ancres #offers/#pass dégagées du header, marque + placeholder + JSON-LD
 * dans la langue servie, cibles tactiles >= 44 px.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')
const { offerLang } = require('../../scripts/lib/commercial-catalog.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const loadRegion = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
const iso = '2026-12-21T12:00:00.000Z'

const EXPECT = {
  fr: { brand: 'Sargasses', ph: 'email@exemple.com' },
  en: { brand: 'Sargassum', ph: 'email@example.com' },
  es: { brand: 'Sargazo', ph: 'correo@ejemplo.com' },
}

for (const id of ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']) {
  const region = loadRegion(id)
  const lang = offerLang(region)
  const exp = EXPECT[lang]

  const premium = buildPage(Object.assign({}, region, { primaryLang: lang }), { trackRecord: null })
  assert.match(premium, /\.offers\{[^}]*scroll-margin-top:132px/, id + ' : ancre #offers dégagée du header')
  assert.match(premium, /\.oi button\.buy\.active:hover\{[^}]*background:var\(--oi-accent\)/, id + ' : pass sélectionné lisible au survol/tap')
  assert.ok(premium.includes('placeholder="' + exp.ph + '"'), id + ' : placeholder email [' + lang + ']')
  assert.ok(premium.includes('oi-brand__name">' + exp.brand + ' '), id + ' : marque premium [' + lang + ']')
  if (lang !== 'fr') {
    assert.ok(!premium.includes('email@exemple.com'), id + ' : plus de placeholder français')
    assert.ok(!premium.includes('oi-brand__name">Sargasses '), id + ' : plus de marque française')
  }

  const offres = buildOffersPage(region, iso)
  assert.match(offres, /\.oi-header \.oi-brand\{min-height:44px\}/, id + ' : marque offres >= 44 px')
  assert.match(offres, /\.note a\[href\^="#"\]\{[^}]*min-height:44px\}/, id + ' : lien contact formulaire >= 44 px')
  assert.ok(offres.includes('id="pro-question"'), id + ' : formulaire contact offres présent')
  assert.ok(!offres.includes('mailto:alerte@sargasses-martinique.com'), id + ' : plus de boîte morte alerte@ sur /offres/')
  assert.match(offres, /#pass\{scroll-margin-top:132px\}/, id + ' : ancre #pass dégagée du header')
  assert.ok(offres.includes('oi-brand__name">' + exp.brand + ' '), id + ' : marque offres [' + lang + ']')
  if (lang === 'en') {
    assert.ok(offres.includes('7-day pass - Sargassum'), id + ' : JSON-LD EN')
    assert.ok(!offres.includes('jours d acces'), id + ' : plus de JSON-LD français')
  }
  if (lang === 'es') {
    assert.ok(offres.includes('Pase de 7 días - Sargazo'), id + ' : JSON-LD ES')
    assert.ok(!offres.includes('jours d acces'), id + ' : plus de JSON-LD français')
  }
  // Prix et hrefs inchangés.
  // ⚠️ 2026-12-23 (decision fondateur « unifie ») : le CTA B2C mene au parcours
  // unique /premium/ (recap + email + Mollie), plus directement a la caisse.
  assert.ok(offres.includes('href="/premium/"'), id + ' : href /premium/ (parcours unique)')
  assert.doesNotMatch(offres, /\/api\/mollie-pay\?plan=trip7/, id + ' : plus de lien caisse direct 7 j')
}

console.log('OK : revue offres/premium 2026-12-22 (ancres, marque/placeholder/JSON-LD localisés, cibles 44 px)')
