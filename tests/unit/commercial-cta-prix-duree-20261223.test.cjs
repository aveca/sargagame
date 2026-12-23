#!/usr/bin/env node
// Garde front design A (2026-12-23) : sur /premium/ et /offres/, chaque CTA
// d'achat porte durée + prix corrects (jamais permutés), la sélection d'un
// pass est visible et exposée (aria-pressed), et le bouton de paiement
// Mollie affiche prix + durée du pass choisi. Couvre les copies statiques
// public/ (build par défaut) ET les générateurs régionaux FR/EN/ES.
// Prix inchangés : 7,99/14,99/24,99 €, Pro 79/690 € ; USD 8,99/16,99/27,99,
// Pro 89/790. Aucun mécanisme de paiement touché.
'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')
const { offerLang } = require('../../scripts/lib/commercial-catalog.cjs')

const ROOT = path.resolve(__dirname, '../..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const readRegion = (id) => JSON.parse(read(`regions/${id}.json`))
let n = 0
const ok = (cond, msg) => { assert.ok(cond, msg); n += 1 }

// ── Copie statique public/premium (défaut P0 : « 7,99 € jours — 7 ») ──────
const pubPremium = read('public/premium/index.html')
ok(!pubPremium.includes("Obtenir l'accès Y jours — X"),
  'public/premium : plus de libellé prix/durée permuté')
ok(pubPremium.includes(`"Obtenir l'accès X jours — Y".replace('X', String(o.days)).replace('Y', money(o.cents))`),
  'public/premium : buyLabel = durée puis prix')
ok(pubPremium.includes('aria-pressed="false"'), 'public/premium : aria-pressed initial')
ok(pubPremium.includes("setAttribute('aria-pressed','true')"), 'public/premium : aria-pressed mis à jour')
ok(/button\.buy\.active\{[^}]*outline:3px solid #FFC72C/.test(pubPremium),
  'public/premium : état sélectionné visible (contour or)')
ok(/\.offer\.selected\{/.test(pubPremium), 'public/premium : carte sélectionnée marquée')
ok(pubPremium.includes('Payer 14,99 € — accès 30 jours'),
  'public/premium : bouton Mollie initial = prix + durée du pass présélectionné')
ok(pubPremium.includes('function payLabel(o)'), 'public/premium : payLabel suit le pass choisi')
ok(pubPremium.includes('btn.textContent = payLabel('),
  'public/premium : le bouton de paiement est relibellé à la sélection')

// ── Copie statique public/offres (défaut P0 : aucun CTA avec prix) ─────────
const pubOffres = read('public/offres/index.html')
for (const cta of [
  'Activer mes 30 jours — 14,99 €',
  'Prendre le Pass 7 jours — 7,99 €',
  'Prendre le Pass Saison 210 jours — 24,99 €',
  "Découvrir l'offre Pro — 79 €/mois",
  '79 €<small',
  '690 €/an',
]) ok(pubOffres.includes(cta), `public/offres : CTA/prix « ${cta} »`)

// ── Générateurs régionaux : 6 domaines, FR/EN/ES, EUR/USD ──────────────────
const EXPECT = {
  mq: { buy: "Obtenir l'accès 7 jours — 7,99 €", pay: 'Payer 14,99 € — accès 30 jours', cta: 'Voir les 3 passes — dès 7,99 €', pro: '79 €/mois' },
  gp: { buy: "Obtenir l'accès 7 jours — 7,99 €", pay: 'Payer 14,99 € — accès 30 jours', cta: 'Voir les 3 passes — dès 7,99 €', pro: '79 €/mois' },
  florida: { buy: 'Get 7 days access — $8.99', pay: 'Pay $16.99 — 30 days access', cta: 'See all 3 passes — from $8.99', pro: '$89/month' },
  puntacana: { buy: 'Get 7 days access — $8.99', pay: 'Pay $16.99 — 30 days access', cta: 'See all 3 passes — from $8.99', pro: '$89/month' },
  rivieramaya: { buy: 'Obtener acceso 7 días — $8.99', pay: 'Pagar $16.99 — acceso 30 días', cta: 'Ver los 3 pases — desde $8.99', pro: '$89/mes' },
  tulum: { buy: 'Obtener acceso 7 días — $8.99', pay: 'Pagar $16.99 — acceso 30 días', cta: 'Ver los 3 pases — desde $8.99', pro: '$89/mes' },
}
for (const [id, exp] of Object.entries(EXPECT)) {
  const region = readRegion(id)
  const premium = buildPage(Object.assign({}, region, { primaryLang: offerLang(region) }))
  const offres = buildOffersPage(region, '2026-12-22T12:00:00Z')
  ok(premium.includes(exp.buy), `${id} /premium/ : bouton pass durée+prix (« ${exp.buy} »)`)
  ok(premium.includes(exp.pay), `${id} /premium/ : bouton Mollie prix+durée (« ${exp.pay} »)`)
  ok(!/(7,99 €|\$8\.99) (jours|days|días) —/.test(premium),
    `${id} /premium/ : aucun prix/durée permuté`)
  ok(premium.includes('aria-pressed="false"') && premium.includes("setAttribute('aria-pressed','true')"),
    `${id} /premium/ : aria-pressed exposé et mis à jour`)
  ok(/button\.buy\.active\{[^}]*outline:3px/.test(premium),
    `${id} /premium/ : état sélectionné visible`)
  ok(offres.includes(exp.cta), `${id} /offres/ : CTA principal avec prix d'entrée (« ${exp.cta} »)`)
  ok(offres.includes(exp.pro), `${id} /offres/ : carte Pro avec prix mensuel (« ${exp.pro} »)`)
  // Honnêteté datée 36 h intacte sur /offres/.
  ok(/36 h/.test(offres), `${id} /offres/ : mention 36 h intacte`)
}

console.log(`COMMERCIAL_CTA_PRIX_DUREE PASS (${n} assertions)`)
