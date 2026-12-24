#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const {
  FUNNEL_KEYS,
  parseEventParams,
  normalizeHost,
  normalizeRegion,
  sessionIdFromParams,
  computeFunnel,
} = require('../../scripts/automation/funnel-from-supabase.cjs')

assert.ok(FUNNEL_KEYS.includes('checkout_started'), 'on-site checkout starts must be aggregated')
assert.ok(FUNNEL_KEYS.includes('payment_failed'), 'payment failures must be aggregated')
assert.ok(FUNNEL_KEYS.includes('sos_checkout_start'), 'SOS checkout starts must be aggregated')
assert.ok(FUNNEL_KEYS.includes('chasse_detail_premium'), 'fiche dive premium entries must be aggregated (miroir SG_FUNNEL_EVENTS #2140)')

assert.equal(normalizeHost('https://WWW.SARGAZOTULUM.COM/path?q=1'), 'sargazotulum.com')
assert.equal(normalizeRegion('MQ'), 'mq')
assert.equal(normalizeRegion('sargassumcancun.com'), 'rivieramaya')
assert.equal(normalizeRegion('MQ', { hostname: 'www.sargazotulum.com' }), 'tulum')
assert.equal(normalizeRegion('unknown', { d: '{"region":"puntacana","sid":"pc-1"}' }), 'puntacana')
assert.equal(sessionIdFromParams({ d: '{"sid":"session-42","region":"tulum"}' }), 'session-42')
assert.deepEqual(parseEventParams({ d: '{"sid":"s-1","region":"tulum"}', hostname: 'sargazotulum.com' }).sid, 's-1')

const rows = [
  { event: 'sg_premium_modal_open', island: 'RIVIERAMAYA', params: { hostname: 'sargassumcancun.com', d: '{"sid":"rm-1","region":"rivieramaya"}' } },
  { event: 'sg_pass_cta', island: 'rivieramaya', params: { hostname: 'sargassumcancun.com', d: '{"sid":"rm-1","region":"rivieramaya"}' } },
  { event: 'sg_pass_cta', island: 'RIVIERAMAYA', params: { hostname: 'sargassumcancun.com', d: '{"sid":"rm-2","region":"rivieramaya"}' } },
  { event: 'sg_checkout_started', island: 'RIVIERAMAYA', params: { hostname: 'sargassumcancun.com', d: '{"sid":"rm-1","region":"rivieramaya"}' } },
  { event: 'sg_checkout_started', island: 'sargassumcancun.com', params: { hostname: 'sargassumcancun.com', d: '{"sid":"rm-2","region":"rivieramaya"}' } },
  { event: 'sg_conversion', island: 'rivieramaya', params: { hostname: 'sargassumcancun.com', d: '{"sid":"rm-2","region":"rivieramaya"}' } },
  { event: 'sg_session', island: 'tulum', params: { d: '{"sid":"tu-1","region":"tulum"}' } },
  { event: 'sg_payment_failed', island: 'tulum', params: { hostname: 'sargazotulum.com', d: '{"sid":"tu-1","region":"tulum"}' } },
  { event: 'sg_sos_checkout_start', island: 'GP', params: { hostname: 'sargasses-guadeloupe.com', d: '{"sid":"gp-1","region":"gp"}' } },
]

const result = computeFunnel(rows)
assert.equal(result.counts.checkout_started, 2)
assert.equal(result.counts.conversion, 1)
assert.equal(result.counts.payment_failed, 1)
assert.equal(result.counts.sos_checkout_start, 1)
assert.equal(result.cta_total, 2)
assert.equal(result.rates.cta_to_checkout_started, 100)
assert.equal(result.rates.checkout_started_to_conversion, 50)
assert.equal(result.by_region.rivieramaya.checkout_started, 2)
assert.equal(result.by_host['sargassumcancun.com'].checkout_started, 2)
assert.equal(result.by_island.RIVIERAMAYA.checkout_started, 2)
assert.equal(result.distinct_sessions_by_region.rivieramaya, 2)
assert.equal(result.distinct_sessions_by_region.tulum, 1)
assert.equal(result.distinct_sessions_by_host['sargassumcancun.com'], 2)

// Qualification par source (SARG-8H) : les events modale portent params.source
// (émis par openPremium(source)) ; la ventilation doit suivre les comptes
// production uniquement, source absente → "(none)".
assert.equal(result.by_source_modal['(none)'].opens, 1, 'sans source : 1 ouverture (none) sur le jeu historique')
assert.equal(result.by_source_modal['(none)'].cta, 2, 'sans source : 2 clics CTA pass_cta (none)')
const srcRows = [
  { event: 'sg_premium_modal_open', island: 'MQ', params: { hostname: 'sargasses-martinique.com', source: 'gauge_card', d: '{"sid":"s1","region":"mq"}' } },
  { event: 'sg_premium_modal_open', island: 'MQ', params: { hostname: 'sargasses-martinique.com', source: 'gauge_card', d: '{"sid":"s2","region":"mq"}' } },
  { event: 'sg_premium_modal_cta', island: 'MQ', params: { hostname: 'sargasses-martinique.com', source: 'gauge_card', d: '{"sid":"s1","region":"mq"}' } },
  { event: 'sg_premium_modal_open', island: 'MQ', params: { hostname: 'sargasses-martinique.com', source: 'forecast_lock', d: '{"sid":"s3","region":"mq"}' } },
  { event: 'sg_premium_modal_open', island: 'MQ', params: { hostname: 'localhost', source: 'gauge_card', d: '{"sid":"s4","region":"mq"}' } },
]
const srcResult = computeFunnel(srcRows)
assert.equal(srcResult.by_source_modal.gauge_card.opens, 2, 'gauge_card : 2 ouvertures production (le localhost est exclu)')
assert.equal(srcResult.by_source_modal.gauge_card.cta, 1, 'gauge_card : 1 clic CTA')
assert.equal(srcResult.by_source_modal.gauge_card.modal_to_cta, 50, 'gauge_card : modal_to_cta = 50%')
assert.equal(srcResult.by_source_modal.forecast_lock.opens, 1, 'forecast_lock : 1 ouverture')
assert.equal(srcResult.by_source_modal.forecast_lock.cta, 0, 'forecast_lock : 0 clic CTA')
assert.equal(srcResult.by_source_modal.forecast_lock.modal_to_cta, 0, 'forecast_lock : modal_to_cta = 0%')
// /premium/ : beacons collect.php stockés en sg_session avec le vrai event dans
// params.d ({type:'premium_page', ev, p, t}). Contrat STRICT émis par
// trackingScript() : ev ∈ {sg_pass_offer_view, sg_pass_cta, sg_checkout_started},
// p.page === '/premium/', p.region ∈ 6 régions, p.lang ∈ {fr,en,es}. Tout beacon
// hors contrat (ou non-production) est ignoré et ne contamine JAMAIS le funnel
// applicatif (#1733).
const premiumNdjson = [
  // trois beacons valides, un par étape
  { event: 'sg_session', island: 'sargasses-guadeloupe.com', params: { vh: 'aa', d: { type: 'premium_page', ev: 'sg_pass_offer_view', p: { page: '/premium/', region: 'gp', lang: 'fr' }, t: 1 } } },
  { event: 'sg_session', island: 'sargassumcancun.com', params: { vh: 'bb', d: { type: 'premium_page', ev: 'sg_pass_cta', p: { page: '/premium/', region: 'rivieramaya', lang: 'en' }, t: 2 } } },
  { event: 'sg_session', island: 'sargazotulum.com', params: { vh: 'cc', d: { type: 'premium_page', ev: 'sg_checkout_started', p: { page: '/premium/', region: 'tulum', lang: 'es' }, t: 3 } } },
  // événement inconnu
  { event: 'sg_session', island: 'sargasses-guadeloupe.com', params: { vh: 'aa', d: { type: 'premium_page', ev: 'sg_unknown_event', p: { page: '/premium/', region: 'gp', lang: 'fr' }, t: 4 } } },
  // type incorrect
  { event: 'sg_session', island: 'sargasses-guadeloupe.com', params: { vh: 'aa', d: { type: 'app', ev: 'sg_pass_cta', p: { page: '/premium/', region: 'gp', lang: 'fr' }, t: 5 } } },
  // page incorrecte
  { event: 'sg_session', island: 'sargasses-guadeloupe.com', params: { vh: 'aa', d: { type: 'premium_page', ev: 'sg_pass_cta', p: { page: '/offres/', region: 'gp', lang: 'fr' }, t: 6 } } },
  // région invalide
  { event: 'sg_session', island: 'sargasses-guadeloupe.com', params: { vh: 'aa', d: { type: 'premium_page', ev: 'sg_pass_cta', p: { page: '/premium/', region: 'brasil', lang: 'fr' }, t: 7 } } },
  // langue invalide
  { event: 'sg_session', island: 'sargasses-guadeloupe.com', params: { vh: 'aa', d: { type: 'premium_page', ev: 'sg_pass_cta', p: { page: '/premium/', region: 'gp', lang: 'de' }, t: 8 } } },
  // champs absents
  { event: 'sg_session', island: 'sargasses-guadeloupe.com', params: { vh: 'aa', d: { type: 'premium_page', ev: 'sg_pass_cta', p: { region: 'gp' }, t: 9 } } },
  // preview : contrat valide mais hôte non-production → jamais compté
  { event: 'sg_session', island: 'gp', params: { hostname: 'branch--sargagame-gp.pages.dev', d: { type: 'premium_page', ev: 'sg_checkout_started', p: { page: '/premium/', region: 'gp', lang: 'fr' }, t: 10 } } },
  // payload malformé (d non-JSON)
  { event: 'sg_session', island: 'sargasses-guadeloupe.com', params: { vh: 'aa', d: '{"type":"premium_page", broken' } },
  // ligne applicative réelle : elle doit rester comptée à l'identique
  { event: 'sg_pass_cta', island: 'RIVIERAMAYA', params: { hostname: 'sargassumcancun.com', d: '{"sid":"rm-1","region":"rivieramaya"}' } },
]
const premiumLines = premiumNdjson.map((row) => JSON.stringify(row)) // NDJSON réel
const premiumRows = premiumLines.map((line) => JSON.parse(line))
const pp = computeFunnel(premiumRows)
assert.deepEqual(pp.premium_page.counts, { pass_offer_view: 1, pass_cta: 1, checkout_started: 1 })
assert.equal(pp.premium_page.rates.offer_view_to_cta, 100)
assert.equal(pp.premium_page.rates.cta_to_checkout_started, 100)
assert.deepEqual(pp.premium_page.by_region, {
  gp: { pass_offer_view: 1 },
  rivieramaya: { pass_cta: 1 },
  tulum: { checkout_started: 1 },
})
assert.deepEqual(pp.premium_page.by_lang, {
  fr: { pass_offer_view: 1 },
  en: { pass_cta: 1 },
  es: { checkout_started: 1 },
})
// Invariance du funnel applicatif : mêmes sorties qu'avec la seule ligne app.
const appOnly = computeFunnel([premiumRows[premiumRows.length - 1]])
for (const key of ['counts', 'observed_counts', 'unverified_counts', 'by_region', 'by_host', 'cta_total', 'rates']) {
  assert.deepEqual(pp[key], appOnly[key], `premium_page beacons must never alter ${key}`)
}
assert.equal(pp.counts.pass_cta, 1)
assert.equal(pp.by_region.rivieramaya.pass_cta, 1)
assert.equal(pp.by_region.gp, undefined)

console.log('PASS: checkout_started is counted as the cross-provider on-site funnel entry')
console.log('PASS: domain aliases, region casing and embedded session payloads normalize correctly')
console.log('PASS: funnel output exposes region, hostname and distinct-session dimensions')
console.log('PASS: modal opens/CTAs ventilés par source (production uniquement, (none) si absente)')

// Contrat d'émission côté app : sans source portée par l'événement, la
// ventilation ci-dessus ne mesurerait que "(none)". Les deux sites
// d'émission de sg_premium_modal_open doivent passer {source}.
{
  const fs2 = require('node:fs')
  const path2 = require('node:path')
  const appSrc = fs2.readFileSync(path2.join(__dirname, '../../src/Sargasses_PROD.jsx'), 'utf8')
  assert.ok(appSrc.includes('track("sg_premium_modal_open",{source:s})'),
    'openPremium doit émettre sg_premium_modal_open avec {source:s} (sinon ventilation aveugle)')
  assert.ok(appSrc.includes('track("sg_premium_modal_open",{source:"gate_cb"})'),
    'le chemin gate_cb doit émettre sg_premium_modal_open avec sa source')
  console.log('PASS: émission app sg_premium_modal_open porte {source} aux deux sites (openPremium + gate_cb)')
}

// Fiche dive (2026-12-24) : sg_chasse_detail_premium compté par le snapshot —
// pill (from=fcstrip_pill) + rangée (from=fcstrip) = même event, total seul
// ici ; la ventilation par `from` se lit en requête directe sur params.
{
  const dive = computeFunnel([
    { event: 'sg_chasse_detail_premium', island: 'MQ', params: { hostname: 'sargasses-martinique.com', beach_id: 'mq001', from: 'fcstrip_pill', fc: 1, d: '{"sid":"dive-1","region":"mq"}' } },
    { event: 'sg_chasse_detail_premium', island: 'MQ', params: { hostname: 'sargasses-martinique.com', beach_id: 'mq001', from: 'fcstrip', fc: 1, d: '{"sid":"dive-2","region":"mq"}' } },
  ])
  assert.equal(dive.counts.chasse_detail_premium, 2, 'pill + rangée comptées dans le snapshot funnel')
  console.log('PASS: sg_chasse_detail_premium agrégé par funnel-from-supabase (total, ventilation from en SQL direct)')
}
