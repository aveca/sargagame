#!/usr/bin/env node
'use strict'

/**
 * premium-page-instrumentation.test.cjs
 *
 * DÉFAUT RÉEL (2026-12-10, mesuré) : la page /premium/ générée par
 * scripts/lib/premium-page.cjs (livrée aux 6 régions par prepare-ftp →
 * writeCommercialPages) n'émettait AUCUN événement client : impossible de
 * mesurer « offre vue → offre choisie → clic acheter ». Seul le côté serveur
 * (metadata.source=web_premium sur les paiements Mollie) existait.
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. les 3 étapes du funnel sont émises avec des noms EXISTANTS de
 *      SG_FUNNEL_EVENTS (src/Sargasses_PROD.jsx) : sg_pass_offer_view,
 *      sg_pass_cta, sg_checkout_started ; plus, depuis S5 (2026-12-21),
 *      sg_b2b_open au clic du pont Pro (nom déjà émis par l'app,
 *      allowlisté dans SG_FUNNEL_EVENTS par le même cycle) ;
 *   2. aucun nouveau nom d'événement n'est inventé ;
 *   3. GA4 (ga4Id de la région) n'est chargé/sollicité qu'après
 *      sg_cookie_consent === 'accepted' (même clé que tout le site) ;
 *   4. capture first-party /collect.php présente (fallback sans consentement) ;
 *   5. payload d'événement sans PII : ni email, ni carte, ni identifiant de
 *      paiement (le champ email du formulaire de paiement n'est pas touché) ;
 *   6. le payload de paiement create_payment est inchangé.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const loadRegion = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
const ALL = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']

const EXPECTED_EVENTS = ['sg_pass_offer_view', 'sg_pass_cta', 'sg_checkout_started', 'sg_b2b_open']

// Allowlist front SG_FUNNEL_EVENTS : les noms réutilisés doivent y rester
// (les événements de /premium/ ne peuvent pas importer le Set : la page est
// statique, la cohérence de nommage est verrouillée ici).
const app = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
const allowlist = app.slice(app.indexOf('const SG_FUNNEL_EVENTS'), app.indexOf('function sgCorrelation'))

function analyticsBlock(html, label) {
  const start = html.indexOf('/* SG-ANALYTICS-START */')
  const end = html.indexOf('/* SG-ANALYTICS-END */')
  assert.ok(start !== -1 && end > start, label + ' : bloc analytics présent')
  return html.slice(start, end)
}

for (const id of ALL) {
  const region = loadRegion(id)
  const html = buildPage(Object.assign({}, region, { primaryLang: 'fr' }))
  const block = analyticsBlock(html, id)

  // ── 1. les 3 étapes du funnel sont émises ────────────────────────────────
  for (const ev of EXPECTED_EVENTS) {
    assert.ok(html.includes("sgTrack('" + ev + "'"), id + ' : émission manquante ' + ev)
  }

  // ── 2. aucun nom inventé : exactement les 4 noms existants ───────────────
  const emitted = new Set((html.match(/sgTrack\('([a-z0-9_]+)'/g) || []).map((s) => s.slice(9, -1)))
  assert.deepEqual(
    [...emitted].sort(),
    [...EXPECTED_EVENTS].sort(),
    id + ' : sgTrack ne doit émettre que des noms existants (' + [...emitted].join(', ') + ')'
  )
  for (const ev of EXPECTED_EVENTS) {
    assert.ok(allowlist.includes('"' + ev + '"'), ev + ' doit rester dans SG_FUNNEL_EVENTS')
  }

  // ── 3. GA4 conditionné au consentement (même clé que tout le site) ──────
  assert.ok(
    block.includes("localStorage.getItem('sg_cookie_consent')==='accepted'"),
    id + ' : le consentement doit être lu depuis sg_cookie_consent'
  )
  assert.match(
    block,
    /gtag\('consent','default',\{analytics_storage:'denied'/,
    id + ' : consentement GA4 par défaut refusé'
  )
  assert.match(
    block,
    /if\(sgConsent\(\)\)\{\(function\(\)\{gtag\('consent','update',\{analytics_storage:'granted'\}\);var s=document\.createElement\('script'\)/,
    id + ' : gtag.js ne doit être chargé qu’après acceptation'
  )
  assert.match(
    block,
    /if\(SG_GA4&&sgConsent\(\)&&typeof gtag==='function'\)gtag\('event'/,
    id + ' : l’envoi GA4 doit être gardé par le consentement'
  )
  assert.ok(block.includes(region.ga4Id), id + ' : la propriété GA4 de la région doit être la seule cible')

  // ── 4. capture first-party /collect.php (sans consentement) ─────────────
  assert.ok(block.includes("'/collect.php'"), id + ' : capture first-party /collect.php')
  assert.ok(block.includes("type:'premium_page'"), id + ' : les events sont identifiables (type premium_page)')

  // ── 5. zéro PII / carte / identifiant de paiement dans les events ────────
  assert.doesNotMatch(block, /email/i, id + ' : jamais d’email dans l’instrumentation')
  assert.doesNotMatch(block, /card|cvv|iban|payment_id|mollie_id/i, id + ' : aucune donnée de carte/paiement')
  assert.doesNotMatch(
    block,
    /https?:\/\/(?!www\.googletagmanager\.com|www\.google-analytics\.com)/,
    id + ' : aucun nouveau tiers (GA4 + first-party uniquement)'
  )

  // ── 6. payload de paiement inchangé ──────────────────────────────────────
  assert.ok(
    html.includes("metadata: { source: 'web_premium', region: " + JSON.stringify(region.id || 'mq') + " }"),
    id + ' : metadata.source=web_premium conservé à l’identique'
  )
}

// ── 7. sans ga4Id déclaré : first-party seul, jamais de GA4 ────────────────
{
  const bare = Object.assign({}, loadRegion('mq'), { ga4Id: undefined, primaryLang: 'fr' })
  const block = analyticsBlock(buildPage(bare), 'mq-sans-ga4')
  assert.ok(block.includes('SG_GA4=""'), 'sans ga4Id : aucune propriété GA4 câblée')
  assert.doesNotMatch(block, /googletagmanager|gtag\('consent'|gtag\('config'/, 'sans ga4Id : aucun GA4')
  assert.ok(block.includes("'/collect.php'"), 'sans ga4Id : la capture first-party reste')
}

console.log('PREMIUM_PAGE_INSTRUMENTATION PASS')
console.log('OK : offre vue → offre choisie → clic acheter émis (noms existants SG_FUNNEL_EVENTS)')
console.log('OK : GA4 conditionné à sg_cookie_consent=accepted, capture first-party /collect.php sinon')
console.log('OK : zéro PII/carte, payload create_payment inchangé, 6 régions')
