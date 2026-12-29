#!/usr/bin/env node
'use strict'

/**
 * s3-premium-one-step.test.cjs — cycle S3 du plan CEO (2026-12-20) :
 * /premium/ en un temps, prix statiques, €/jour, sticky mobile.
 *
 * BASELINE (plan CEO, audit 2026-12-20) : /premium/ prix en JS seul
 * (invisibles au premier paint / sans JS / crawlers), parcours en
 * 2 temps (choisir un pass, puis email), bouton final sans prix
 * (« Paiement sécurisé Mollie »), aucun €/jour, aucun sticky mobile.
 * Métrique : view→checkout_started (sg_pass_offer_view →
 * sg_checkout_started, segment premium_page) à J+7.
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. prix statiques serveur dans le HTML (FR EUR + EN USD), grille
 *      complète sans exécuter le JS ;
 *   2. €/jour honnête = cents/days arrondi (1,14 / 0,50 / 0,12 € ;
 *      $1.28 / $0.57 / $0.13) et badge « 0,50 €/jour — le séjour
 *      entier » (équivalents EN/ES) ;
 *   3. bouton Payer avec prix dès l'arrivée (« Payer 14,99 € — accès
 *      30 jours »), pass 30 jours présélectionné SANS émettre
 *      sg_pass_cta (seul un clic utilisateur l'émet) ;
 *   4. formulaire sticky bas sur mobile uniquement ;
 *   5. prix/checkout inchangés : catalogue canonique, endpoint
 *      /api/mollie.php create_payment intact, aucune urgence.
 */

const assert = require('node:assert/strict')
const path = require('node:path')
const { buildPage, perDayCents, OFFERS, USD_OFFERS } = require(path.resolve(__dirname, '..', '..', 'scripts/lib/premium-page.cjs'))

const fr = buildPage({ id: 'mq', name: 'Martinique', domain: 'sargasses-martinique.com', primaryLang: 'fr', currency: 'EUR' }, { trackRecord: null })
const en = buildPage({ id: 'miami', name: 'Miami', domain: 'sargassummiami.com', primaryLang: 'en', currency: 'USD' }, { trackRecord: null })
const es = buildPage({ id: 'tulum', name: 'Tulum', domain: 'sargazotulum.com', primaryLang: 'es', currency: 'USD' }, { trackRecord: null })

// ── 1. Prix statiques (hors <script>) ───────────────────────────────────────
const frStatic = fr.split('<script>')[0]
for (const needle of ['7,99 €', '14,99 €', '24,99 €', 'data-pass="trip7"', 'data-pass="p30"', 'data-pass="season"']) {
  assert.ok(frStatic.includes(needle), `prix statique FR manquant : ${needle}`)
}
const enStatic = en.split('<script>')[0]
for (const needle of ['$8.99', '$16.99', '$27.99']) {
  assert.ok(enStatic.includes(needle), `prix statique EN/USD manquant : ${needle}`)
}

// ── 2. €/jour honnête ───────────────────────────────────────────────────────
assert.deepEqual(OFFERS.map(perDayCents), [114, 50, 12], 'EUR/jour = cents/days arrondi')
assert.deepEqual(USD_OFFERS.map(perDayCents), [128, 57, 13], 'USD/jour = cents/days arrondi')
for (const needle of ['soit 1,14 €/jour', 'soit 0,50 €/jour', 'soit 0,12 €/jour', '0,50 €/jour — le séjour entier']) {
  assert.ok(frStatic.includes(needle), `ligne €/jour FR manquante : ${needle}`)
}
assert.ok(enStatic.includes("$0.57/day — the whole stay"), 'badge EN manquant')
assert.ok(es.split('<script>')[0].includes('$0.57/día — toda la estancia'), 'badge ES manquant')

// ── 3. Bouton Payer avec prix + présélection sans événement ─────────────────
assert.ok(frStatic.includes('Payer 14,99 € — accès 30 jours'), 'bouton Payer FR avec prix absent du HTML statique')
assert.ok(enStatic.includes('Pay $16.99 — 30 days access'), 'bouton Payer EN avec prix absent')
// 2026-12-28 : la présélection suit le choix /offres/ (?pass= whitelist),
// repli sur le pass mis en avant (30 jours) sans paramètre valide.
assert.ok(fr.includes('selectOffer(_initialBtn, false)'), 'présélection initiale absente')
assert.ok(fr.includes("['trip7', 'p30', 'season'].indexOf(_passParam)"), 'whitelist ?pass= absente')
assert.ok(fr.includes('selectOffer(b, true)'), 'le clic utilisateur doit émettre sg_pass_cta via selectOffer(b, true)')
const selectFn = fr.slice(fr.indexOf('function selectOffer'), fr.indexOf('function selectOffer') + 700)
assert.ok(selectFn.includes('if (emit) sgTrack'), 'sg_pass_cta ne doit partir que sur clic (emit=true)')

// ── 4. Sticky mobile uniquement ─────────────────────────────────────────────
assert.ok(/@media \(max-width:767px\)\{#payForm\{position:sticky;bottom:0/.test(fr),
  'formulaire sticky bas mobile absent')

// ── 5. Checkout intact, aucune urgence ──────────────────────────────────────
assert.ok(fr.includes("fetch('/api/mollie.php'") && fr.includes("action: 'create_payment'"),
  'endpoint checkout Mollie modifié')
for (const banned of ['plus que', 'dernière chance', 'last chance', 'última oportunidad', 'temps réel']) {
  assert.ok(!frStatic.toLowerCase().includes(banned), `mention interdite : ${banned}`)
}

console.log('s3-premium-one-step: OK')
