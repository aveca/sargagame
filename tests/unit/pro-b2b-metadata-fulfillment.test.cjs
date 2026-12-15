#!/usr/bin/env node
'use strict'
/**
 * pro-b2b-metadata-fulfillment.test.cjs
 * Mission SARG-P0-PRO-B2B-FIX-20261210-01 (Worker `workers/sg-payments/index.js`).
 *
 * DEFAUTS REELS verrouilles ici (aucun paiement reel, fetch intercepte) :
 *   E1. create_subscription ecrivait `metadata.pass = plan Pro` (un plan B2B
 *       n'est PAS un SKU de livraison B2C) sans `offer_kind` : le webhook
 *       classait B2C -> invalid_sku (ou b2b_offer_with_pass), 409, zero grant,
 *       zero email, rejeu infini.
 *   E2. Pro mensuel n'etait pas un abonnement recurrent (aucun client Mollie,
 *       aucun mandat, aucun abonnement de suivi).
 *   E3. La page de retour posait Premium des que `paid` etait vrai, meme sans
 *       grant serveur (faux succes), et recalculait l'expiration (now + days).
 *
 * CONTRATS VERROUILLES :
 *   A. Pro mensuel : metadata {email, plan, offer_kind:b2b_first, customerId,
 *      interval}, AUCUN pass, montant catalogue, sequenceType "first",
 *      reference de retour KV ; client Mollie REUTILISE par email.
 *   B. Pro annuel : offer_kind b2b_annual, aucun pass, aucun abonnement.
 *   C. Pass/abonnement B2C : metadata historique inchangee (pass = plan).
 *   D. Webhook : grant UNE fois, email UNE fois, abonnement de suivi UNE fois ;
 *      rejeu/duplicata sans doublon ; echec transitoire rejouable ; reprise
 *      quand le grant durable existe deja sans jeton KV.
 *   E. Interface : Premium seulement apres confirmation serveur ; expiration
 *      durable, jamais recalculee.
 *   F. verify_subscription : source de verite serveur b2b_pro (expiration et
 *      proprietaire respectes).
 *   G. Securite : metadata forgees, pass B2C sur offre B2B, webhook non
 *      authentifie, abonnement annule.
 *
 * Toutes les fixtures sont explicites ; aucun service reel n'est contacte.
 */

const assert = require('node:assert/strict')
const path = require('node:path')
const vm = require('node:vm')
const { pathToFileURL } = require('node:url')
const {
  createEnv,
  jsonResponse,
  installFetch,
  mkWebhookRequest,
} = require(path.join(__dirname, 'mollie-worker-harness.cjs'))

let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }
const eq = (a, b, label) => t(a === b, `${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`)

const ROOT = path.resolve(__dirname, '..', '..')
const WORKER_PATH = path.join(ROOT, 'workers', 'sg-payments', 'index.js')
const HOST = 'sargasses-martinique.com'
const FUTURE = '2099-01-01T00:00:00.000Z'
const PAST = '2000-01-01T00:00:00.000Z'

/** Filtre PostgREST minimal commun aux tables payment_grants du test. */
function filterGrants(url, rows) {
  const qs = new URLSearchParams(url.slice(url.indexOf('?') + 1))
  return rows.filter((r) => {
    for (const [k, v] of qs.entries()) {
      if (['select', 'order', 'limit'].includes(k)) continue
      if (k === 'expires_at' && v === 'gt.now()') {
        if (!(Date.parse(String(r.expires_at || '')) > Date.now())) return false
        continue
      }
      if (!v.startsWith('eq.')) continue
      const val = v.slice(3) // URLSearchParams a deja decode
      if (k === 'subscription_id' && String(r.subscription_id || '') !== val) return false
      if (k === 'payment_id' && String(r.payment_id || '') !== val) return false
      if (k === 'type' && String(r.type || '') !== val) return false
      if (k === 'email' && String(r.email || '').toLowerCase() !== val.toLowerCase()) return false
      if (k === 'customer_id' && String(r.customer_id || '').toLowerCase() !== val.toLowerCase()) return false
      if (k === 'metadata->>email' && String((r.metadata || {}).email || '').toLowerCase() !== val.toLowerCase()) return false
    }
    return true
  })
}

function buildBackend(state = {}) {
  state.payments = state.payments || {}
  state.grants = state.grants || []
  state.writes = state.writes || []
  state.patches = state.patches || []
  state.emails = state.emails || []
  state.subscriptions = state.subscriptions || []
  state.createdPayments = state.createdPayments || []
  state.createdCustomers = state.createdCustomers || []
  state.customerListCalls = state.customerListCalls || []
  const payments = state.payments
  const grants = state.grants
  const writes = state.writes
  const patches = state.patches
  const emails = state.emails
  const subscriptions = state.subscriptions
  const createdPayments = state.createdPayments
  const createdCustomers = state.createdCustomers
  const customerListCalls = state.customerListCalls

  const backend = installFetch(({ url, method, body }) => {
    if (url === 'https://api.mollie.com/v2/payments' && method === 'POST') {
      const payload = JSON.parse(body || '{}')
      createdPayments.push(payload)
      return jsonResponse({ id: `tr_created_${createdPayments.length}`, _links: { checkout: { href: 'https://www.mollie.com/checkout/test/1' } } }, 201)
    }
    if (url.startsWith('https://api.mollie.com/v2/payments/')) {
      const id = url.slice('https://api.mollie.com/v2/payments/'.length).split(/[?/]/)[0]
      return jsonResponse(payments[id] || { id, status: 'open' })
    }
    if (url.startsWith('https://api.mollie.com/v2/customers?') && method === 'GET') {
      customerListCalls.push(url)
      return jsonResponse({ _embedded: { customers: state.mollieCustomers || [] } })
    }
    if (url === 'https://api.mollie.com/v2/customers' && method === 'POST') {
      const payload = JSON.parse(body || '{}')
      createdCustomers.push(payload)
      return jsonResponse({ id: `cst_created_${createdCustomers.length}`, email: payload.email }, 201)
    }
    if (/\/v2\/customers\/[^/]+\/subscriptions$/.test(url) && method === 'POST') {
      subscriptions.push({ url, body: JSON.parse(body || '{}') })
      return jsonResponse({ id: `sub_follow_${subscriptions.length}`, status: 'active' }, 201)
    }
    if (url.startsWith('https://api.mollie.com/v2/subscriptions/')) {
      return jsonResponse(state.subscription || { id: 'sub_x', status: 'active' })
    }
    if (url.startsWith('https://supabase.test/rest/v1/payment_grants')) {
      if (method === 'GET') return jsonResponse(filterGrants(url, grants))
      if (method === 'POST') {
        if (state.grantPostFail) return jsonResponse({ message: 'duplicate key value violates unique constraint' }, state.grantPostFail)
        const row = JSON.parse(body || '{}')
        writes.push(row)
        grants.push(row)
        return jsonResponse([row], 201)
      }
      if (method === 'PATCH') {
        const row = JSON.parse(body || '{}')
        patches.push({ row, query: url.slice(url.indexOf('?')) })
        return jsonResponse([], 200)
      }
      return jsonResponse([], 200)
    }
    if (url.startsWith('https://supabase.test/rest/v1/analytics_events')) return new Response(null, { status: 204 })
    if (url.includes('/send-email.php')) {
      if (state.emailFails) return new Response('rejected', { status: 400 })
      emails.push(JSON.parse(body || '{}'))
      return jsonResponse({ success: true })
    }
    if (url.startsWith('https://api.resend.com/emails')) return new Response(null, { status: 200 })
    return jsonResponse({ error: 'unmocked ' + method + ' ' + url }, 404)
  })
  return { backend, writes, patches, emails, subscriptions, createdPayments, createdCustomers, customerListCalls, grants }
}

function ctxCollector() {
  const pending = []
  return {
    pending,
    ctx: { waitUntil(p) { pending.push(Promise.resolve(p).catch(() => {})) } }
  }
}

async function callMollie(worker, env, payload, ctx) {
  const res = await worker.fetch(new Request(`https://${HOST}/api/mollie.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: `https://${HOST}` },
    body: JSON.stringify(payload),
  }), env, ctx || { waitUntil() {} })
  let json = null
  try { json = await res.clone().json() } catch (_) { json = null }
  return { status: res.status, json }
}

async function postWebhook(worker, env, body, options = {}) {
  const { ctx, pending } = ctxCollector()
  const res = await worker.fetch(mkWebhookRequest({ body, ...options }), env, ctx)
  let json = null
  try { json = await res.clone().json() } catch (_) { json = null }
  await Promise.allSettled(pending)
  return { status: res.status, json }
}

const webhookBody = (eventId, entityId) => JSON.stringify({ resource: 'payment', id: eventId, type: 'payment.paid', entityId })

function proPayment(overrides = {}) {
  return {
    id: 'tr_pro_1',
    mode: 'live',
    status: 'paid',
    paidAt: '2026-12-10T10:00:00.000Z',
    amount: { value: '79.00', currency: 'EUR' },
    sequenceType: 'first',
    metadata: {
      email: 'hotel@example.com',
      plan: 'pro_monthly',
      offer_kind: 'b2b_first',
      customerId: 'cst_1',
      interval: '1 month',
    },
    ...overrides,
  }
}

/** Execute le script de la page de retour avec un localStorage simule. */
function runReturnScript(html, initial = {}) {
  const m = /<script>([\s\S]*?)<\/script>/.exec(html)
  assert.ok(m, 'script de retour extractible')
  const store = new Map(Object.entries(initial))
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  }
  vm.runInNewContext(m[1], {
    localStorage,
    Date,
    JSON,
    String,
    Number,
    setInterval: () => 0,
    clearInterval: () => {},
    fetch: () => Promise.resolve({ json: () => Promise.resolve({}) }),
    location: { reload() {} },
  })
  return store
}

async function main() {
  const { default: worker } = await import(pathToFileURL(WORKER_PATH).href)

  // ════════════════════════════════════════════════════════════════════════
  // A. CREATION — metadata issue du CATALOGUE SERVEUR
  // ════════════════════════════════════════════════════════════════════════

  // A1. Pro mensuel EUR : premier paiement recurrent, aucun pass.
  {
    const state = {}
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const out = await callMollie(worker, env, { action: 'create_subscription', plan: 'pro_monthly', email: ' Hotel@Example.com ' })
    eq(out.status, 200, 'A1 Pro mensuel : creation acceptee')
    eq(state.createdPayments.length, 1, 'A1 Pro mensuel : UN paiement Mollie cree')
    const p = state.createdPayments[0] || {}
    eq(p.amount.value, '79.00', 'A1 Pro mensuel : montant catalogue 79.00')
    eq(p.amount.currency, 'EUR', 'A1 Pro mensuel : devise catalogue EUR')
    eq(p.metadata.email, 'hotel@example.com', 'A1 Pro mensuel : email normalise')
    eq(p.metadata.plan, 'pro_monthly', 'A1 Pro mensuel : plan serveur')
    eq(p.metadata.offer_kind, 'b2b_first', 'A1 Pro mensuel : offer_kind b2b_first')
    eq(p.metadata.pass, undefined, 'A1 Pro mensuel : AUCUN pass B2C dans la metadata')
    eq(p.metadata.customerId, 'cst_created_1', 'A1 Pro mensuel : customerId Mollie present')
    eq(p.metadata.interval, '1 month', 'A1 Pro mensuel : intervalle du catalogue')
    eq(p.sequenceType, 'first', 'A1 Pro mensuel : premier paiement de mandat (sequenceType first)')
    eq(p.customerId, 'cst_created_1', 'A1 Pro mensuel : customerId au niveau paiement')
    t(String(p.redirectUrl).includes('/api/mollie-return?ref='), 'A1 Pro mensuel : URL de retour avec reference')
    const returnKey = [...kv.store.keys()].find((k) => k.startsWith('mol_return_'))
    t(!!returnKey, 'A1 Pro mensuel : reference de retour en KV')
    const rec = JSON.parse(kv.store.get(returnKey) || '{}')
    eq(rec.paymentId, 'tr_created_1', 'A1 Pro mensuel : la reference KV pointe le paiement')
    eq(out.json.recurring, true, 'A1 Pro mensuel : la reponse declare recurrent')
    eq(out.json.offer_kind, 'b2b_first', 'A1 Pro mensuel : la reponse expose offer_kind')
    // Le client Mollie est REUTILISE pour le meme email (pas de doublon).
    const out2 = await callMollie(worker, env, { action: 'create_subscription', plan: 'pro_monthly', email: 'hotel@example.com' })
    b.backend.restore()
    eq(out2.status, 200, 'A1bis second achat meme email : accepte')
    eq(state.createdCustomers.length, 1, 'A1bis second achat meme email : AUCUN second client Mollie')
  }

  // A2. Pro annuel EUR : one-off prepaye, aucun abonnement, aucun pass.
  {
    const state = {}
    const b = buildBackend(state)
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'create_subscription', plan: 'pro_annual', email: 'hotel@example.com' })
    b.backend.restore()
    eq(out.status, 200, 'A2 Pro annuel : creation acceptee')
    const p = state.createdPayments[0] || {}
    eq(p.amount.value, '690.00', 'A2 Pro annuel : montant catalogue 690.00')
    eq(p.metadata.offer_kind, 'b2b_annual', 'A2 Pro annuel : offer_kind b2b_annual')
    eq(p.metadata.pass, undefined, 'A2 Pro annuel : AUCUN pass B2C')
    eq(p.customerId, undefined, 'A2 Pro annuel : aucun client/mandat (prepaye)')
    eq(p.sequenceType, undefined, 'A2 Pro annuel : pas de sequenceType')
    eq(state.createdCustomers.length, 0, 'A2 Pro annuel : aucun client Mollie cree')
  }

  // A3. Pro mensuel USD : devise et montant du catalogue.
  {
    const state = {}
    const b = buildBackend(state)
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'create_subscription', plan: 'pro_monthly_usd', email: 'hotel@example.com' })
    b.backend.restore()
    eq(out.status, 200, 'A3 Pro mensuel USD : creation acceptee')
    const p = state.createdPayments[0] || {}
    eq(p.amount.value, '89.00', 'A3 Pro mensuel USD : montant catalogue 89.00')
    eq(p.amount.currency, 'USD', 'A3 Pro mensuel USD : devise USD')
    eq(p.metadata.offer_kind, 'b2b_first', 'A3 Pro mensuel USD : b2b_first')
  }

  // A4. Contrat B2C PRESERVE : pass = plan, aucun offer_kind, aucun mandat.
  {
    const state = {}
    const b = buildBackend(state)
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'create_subscription', plan: 'monthly', email: 'voyageur@example.com' })
    b.backend.restore()
    eq(out.status, 200, 'A4 B2C monthly : creation acceptee')
    const p = state.createdPayments[0] || {}
    eq(p.metadata.pass, 'monthly', 'A4 B2C monthly : pass = monthly (contrat inchange)')
    eq(p.metadata.plan, 'monthly', 'A4 B2C monthly : plan = monthly')
    eq(p.metadata.offer_kind, undefined, 'A4 B2C monthly : AUCUN offer_kind B2B')
    eq(p.customerId, undefined, 'A4 B2C monthly : aucun mandat ajoute')
    eq(p.sequenceType, undefined, 'A4 B2C monthly : aucun sequenceType ajoute')
    eq(p.amount.value, '4.99', 'A4 B2C monthly : montant inchange 4.99')
    eq(state.createdCustomers.length, 0, 'A4 B2C monthly : aucun client Mollie cree')
  }

  // A5. Email invalide : refuse AVANT tout appel Mollie.
  {
    const state = {}
    const b = buildBackend(state)
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'create_subscription', plan: 'pro_monthly', email: 'pas-un-email' })
    b.backend.restore()
    eq(out.status, 400, 'A5 email invalide : refus 400')
    eq(state.createdPayments.length, 0, 'A5 email invalide : AUCUN paiement Mollie')
  }

  // ════════════════════════════════════════════════════════════════════════
  // B. WEBHOOK — classification, grant, email, idempotence, reprise
  // ════════════════════════════════════════════════════════════════════════

  // B1. Metadata NOUVELLE (offer_kind) : grant UNE fois + email UNE fois +
  //     abonnement de suivi UNE fois.
  {
    const payment = proPayment()
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_pro_new_1', payment.id))
    b.backend.restore()
    eq(res.status, 200, 'B1 webhook Pro nouvelle metadata : 200')
    eq(res.json && res.json.granted, true, 'B1 webhook Pro : droit honore')
    eq(state.writes.length, 1, 'B1 webhook Pro : UNE ligne durable b2b_pro')
    eq(state.writes[0] && state.writes[0].plan, 'pro_monthly', 'B1 grant : plan pro_monthly')
    eq(state.emails.length, 1, 'B1 webhook Pro : UN email de livraison')
    eq(state.subscriptions.length, 1, 'B1 webhook Pro : UN abonnement de suivi cree')
    t(String(state.subscriptions[0].url).includes('/v2/customers/cst_1/subscriptions'), 'B1 abonnement : bon client Mollie')
    eq(state.subscriptions[0].body.interval, '1 month', 'B1 abonnement : intervalle du catalogue')
    eq(state.subscriptions[0].body.amount.value, '79.00', 'B1 abonnement : montant du catalogue')
    eq(state.subscriptions[0].body.metadata.firstPaymentId, payment.id, 'B1 abonnement : premier paiement memorise (anti-double)')
    t(kv.has(`mollie_pro_access_${payment.id}`), 'B1 email : marqueur de livraison pose')
  }

  // B2. Metadata LEGACY pass=<plan> (paiement deja encaisse) : livre au rejeu.
  {
    const payment = proPayment({ metadata: { email: 'hotel@example.com', plan: 'pro_monthly', pass: 'pro_monthly' } })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_pro_legacy_1', payment.id))
    b.backend.restore()
    eq(res.status, 200, 'B2 webhook Pro legacy : 200 (plus de 409 infini)')
    eq(res.json && res.json.granted, true, 'B2 webhook Pro legacy : droit honore')
    eq(state.writes.length, 1, 'B2 webhook Pro legacy : UN grant')
    eq(state.emails.length, 1, 'B2 webhook Pro legacy : UN email')
    eq(state.subscriptions.length, 0, 'B2 webhook Pro legacy : aucun abonnement invente sans client')
  }

  // B3. Legacy + offer_kind (paiement cree entre deux versions) : tolerance
  //     stricte de pass === plan.
  {
    const payment = proPayment({ metadata: { email: 'hotel@example.com', plan: 'pro_monthly', offer_kind: 'b2b_first', pass: 'pro_monthly' } })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_pro_legacy_2', payment.id))
    b.backend.restore()
    eq(res.json && res.json.granted, true, 'B3 webhook Pro legacy+offer_kind : droit honore')
    eq(state.writes.length, 1, 'B3 webhook Pro legacy+offer_kind : UN grant')
  }

  // B4. COMBINAISON Pro/Pass invalide : un vrai SKU B2C sur une offre B2B.
  {
    const payment = proPayment({ metadata: { email: 'hotel@example.com', plan: 'pro_monthly', offer_kind: 'b2b_first', pass: 'p30' } })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_pro_mixed_1', payment.id))
    b.backend.restore()
    eq(res.status, 409, 'B4 Pro+Pass B2C : refuse 409')
    t((res.json.reasons || []).includes('b2b_offer_with_pass'), 'B4 Pro+Pass B2C : raison b2b_offer_with_pass')
    eq(state.writes.length, 0, 'B4 Pro+Pass B2C : AUCUN grant')
    eq(state.emails.length, 0, 'B4 Pro+Pass B2C : AUCUN email')
  }

  // B5. SKU inconnu : refuse, rien n'est livre.
  {
    const payment = proPayment({ metadata: { email: 'hotel@example.com', plan: 'foo', pass: 'foo' } })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_unknown_1', payment.id))
    b.backend.restore()
    eq(res.status, 409, 'B5 SKU inconnu : refuse 409')
    eq(state.writes.length, 0, 'B5 SKU inconnu : AUCUN grant')
    eq(state.emails.length, 0, 'B5 SKU inconnu : AUCUN email')
  }

  // B6. offer_kind ANNUEL forge sur un plan MENSUEL : refuse (pas 365 j pour 79 €).
  {
    const payment = proPayment({ metadata: { email: 'hotel@example.com', plan: 'pro_monthly', offer_kind: 'b2b_annual' } })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_forged_annual_1', payment.id))
    b.backend.restore()
    eq(res.status, 409, 'B6 annuel forge sur mensuel : refuse 409')
    t((res.json.reasons || []).includes('offer_kind_plan_mismatch'), 'B6 : raison offer_kind_plan_mismatch')
    eq(state.writes.length, 0, 'B6 : AUCUN grant')
  }

  // B7. Montant incoherent : refuse.
  {
    const payment = proPayment({ amount: { value: '29.00', currency: 'EUR' } })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_amount_1', payment.id))
    b.backend.restore()
    eq(res.status, 409, 'B7 montant incoherent : refuse 409')
    t((res.json.reasons || []).includes('amount_mismatch'), 'B7 : raison amount_mismatch')
    eq(state.writes.length, 0, 'B7 : AUCUN grant')
  }

  // B8. Webhook NON AUTHENTIFIE : aucune ecriture.
  {
    const payment = proPayment()
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_badsig_1', payment.id), { signature: 'sha256=' + '0'.repeat(64) })
    b.backend.restore()
    eq(res.status, 403, 'B8 signature invalide : 403')
    eq(state.writes.length, 0, 'B8 signature invalide : AUCUN grant')
    eq(state.emails.length, 0, 'B8 signature invalide : AUCUN email')
  }

  // B9. DUPLIQUE : meme evenement rejoue -> aucun doublon grant/email.
  {
    const payment = proPayment()
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const first = await postWebhook(worker, env, webhookBody('evt_dup_1', payment.id))
    const replay = await postWebhook(worker, env, webhookBody('evt_dup_1', payment.id))
    b.backend.restore()
    eq(first.json && first.json.granted, true, 'B9 premier webhook : droit honore')
    eq(replay.json && replay.json.duplicate, true, 'B9 rejeu : signale doublon')
    eq(state.writes.length, 1, 'B9 rejeu : AUCUN second grant')
    eq(state.emails.length, 1, 'B9 rejeu : AUCUN second email')
  }

  // B10. Second EVENEMENT pour le MEME paiement : grant/email idempotents.
  {
    const payment = proPayment()
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    await postWebhook(worker, env, webhookBody('evt_same_1', payment.id))
    const second = await postWebhook(worker, env, webhookBody('evt_same_2', payment.id))
    b.backend.restore()
    eq(second.json && second.json.granted, true, 'B10 second evenement : droit idempotent')
    eq(state.writes.length, 1, 'B10 second evenement : AUCUN second grant')
    eq(state.emails.length, 1, 'B10 second evenement : AUCUN second email')
  }

  // B11. ECHEC TRANSITOIRE : webhook en erreur, rien de pose, rejeu livre.
  {
    const payment = proPayment()
    const state = { payments: { [payment.id]: payment }, grantPostFail: 500 }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const first = await postWebhook(worker, env, webhookBody('evt_retry_1', payment.id))
    eq(first.status, 500, 'B11 echec transitoire : webhook 500 (Mollie rejoue)')
    eq(state.emails.length, 0, 'B11 echec transitoire : AUCUN email')
    eq(kv.has('mollie_evt_retry_1'), false, 'B11 echec transitoire : aucun marqueur traite')
    state.grantPostFail = 0
    const retry = await postWebhook(worker, env, webhookBody('evt_retry_2', payment.id))
    b.backend.restore()
    eq(retry.json && retry.json.granted, true, 'B11 rejeu apres echec : droit honore')
    eq(state.writes.length, 1, 'B11 rejeu : UN grant')
    eq(state.emails.length, 1, 'B11 rejeu : UN email')
  }

  // B12. REPRISE : grant durable deja ecrit (tentative precedente) mais jeton
  //      KV absent -> le POST renvoie un conflit, on re-sign sans 500 infini.
  {
    const payment = proPayment({ id: 'tr_pro_reprise_1' })
    const existing = {
      subscription_id: 'tr_pro_reprise_1', type: 'b2b_pro', plan: 'pro_monthly',
      customer_id: 'hotel@example.com', expires_at: FUTURE, granted_at: '2026-12-10T09:00:00.000Z', metadata: {},
    }
    const state = { payments: { [payment.id]: payment }, grants: [existing], grantPostFail: 409 }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_reprise_1', payment.id))
    b.backend.restore()
    eq(res.status, 200, 'B12 reprise : webhook 200 (pas de 500 permanent)')
    eq(res.json && res.json.granted, true, 'B12 reprise : droit honore')
    eq(state.emails.length, 1, 'B12 reprise : email de livraison envoye')
    t(kv.has('mollie_grant_tr_pro_reprise_1'), 'B12 reprise : jeton KV re-signe')
  }

  // B13. RENOUVELLEMENT (sequenceType recurring, firstPaymentId herite) :
  //      le droit est prolonge, AUCUN second abonnement n'est cree.
  {
    const payment = proPayment({
      id: 'tr_pro_renew_1',
      sequenceType: 'recurring',
      metadata: { email: 'hotel@example.com', plan: 'pro_monthly', offer_kind: 'b2b_first', customerId: 'cst_1', interval: '1 month', firstPaymentId: 'tr_pro_1' },
    })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const res = await postWebhook(worker, env, webhookBody('evt_renew_1', payment.id))
    b.backend.restore()
    eq(res.json && res.json.granted, true, 'B13 renouvellement : droit prolonge')
    eq(state.writes.length, 1, 'B13 renouvellement : UN grant pour le nouveau paiement')
    eq(state.writes[0] && state.writes[0].subscription_id, 'tr_pro_renew_1', 'B13 renouvellement : grant rattache au paiement de renouvellement')
    eq(state.subscriptions.length, 0, 'B13 renouvellement : AUCUN second abonnement (pas de double debit)')
  }

  // B14. EMAIL INCOHERENT sur payment_status : refus, aucun droit livre.
  {
    const payment = proPayment({ id: 'tr_proowner1' })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'payment_status', paymentId: payment.id, email: 'pirate@example.com' })
    b.backend.restore()
    eq(out.status, 403, 'B14 email incoherent : refus 403')
    eq(state.writes.length, 0, 'B14 email incoherent : AUCUN grant')
    eq(state.emails.length, 0, 'B14 email incoherent : AUCUN email')
  }

  // ════════════════════════════════════════════════════════════════════════
  // C. INTERFACE PREMIUM — confirmation serveur obligatoire
  // ════════════════════════════════════════════════════════════════════════

  // C1. Paiement encaisse mais grant en echec : AUCUN Premium pose.
  {
    const payment = proPayment({ id: 'tr_pro_pending_1' })
    const state = { payments: { [payment.id]: payment }, grantPostFail: 500 }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_pending', JSON.stringify({ paymentId: payment.id }))
    const ret = await worker.fetch(new Request(`https://${HOST}/api/mollie-return?ref=ref_pending`), env, ctxCollector().ctx)
    const html = await ret.text()
    b.backend.restore()
    eq(ret.status, 200, 'C1 retour sans grant : page 200')
    t(html.includes('activation en cours'), 'C1 retour sans grant : etat « activation en cours »')
    t(html.includes('Vérifier mon accès'), 'C1 retour sans grant : bouton de verification')
    const store = runReturnScript(html)
    eq(store.get('sg_premium'), undefined, 'C1 retour sans grant : sg_premium NON pose')
    eq(store.get('sg_premium_pass_end'), undefined, 'C1 retour sans grant : pass_end NON pose')
  }

  // C2. Grant confirme : Premium + expiration DURABLE (jamais now + days).
  {
    const payment = proPayment({ id: 'tr_pro_granted_1' })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_granted', JSON.stringify({ paymentId: payment.id }))
    const { ctx, pending } = ctxCollector()
    const ret = await worker.fetch(new Request(`https://${HOST}/api/mollie-return?ref=ref_granted`), env, ctx)
    const html = await ret.text()
    await Promise.allSettled(pending)
    b.backend.restore()
    const durable = state.writes[0] && state.writes[0].expires_at
    t(!!durable, 'C2 grant durable ecrit avec expiration')
    const store = runReturnScript(html)
    eq(store.get('sg_premium'), '1', 'C2 grant confirme : sg_premium pose')
    eq(store.get('sg_premium_pass_end'), String(Date.parse(durable)), 'C2 grant confirme : pass_end = expiration DURABLE')
  }

  // ════════════════════════════════════════════════════════════════════════
  // D. verify_subscription — source de verite serveur b2b_pro
  // ════════════════════════════════════════════════════════════════════════

  // D1. Grant b2b_pro actif rattache a l'email (customer_id).
  {
    const grants = [{ type: 'b2b_pro', plan: 'pro_monthly', customer_id: 'hotel@example.com', expires_at: FUTURE, payment_id: 'tr_x', metadata: {} }]
    const b = buildBackend({ grants })
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'verify_subscription', email: 'Hotel@Example.com' })
    b.backend.restore()
    eq(out.json && out.json.active, true, 'D1 verify B2B : acces Pro actif retrouve')
    eq(out.json && out.json.kind, 'b2b_pro', 'D1 verify B2B : kind b2b_pro')
    eq(out.json && out.json.passEnd, Date.parse(FUTURE), 'D1 verify B2B : passEnd durable')
  }

  // D2. Grant EXPIRE : aucun acces (expiration respectee).
  {
    const grants = [{ type: 'b2b_pro', plan: 'pro_monthly', customer_id: 'hotel@example.com', expires_at: PAST, payment_id: 'tr_x', metadata: {} }]
    const b = buildBackend({ grants })
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'verify_subscription', email: 'hotel@example.com' })
    b.backend.restore()
    eq(out.json && out.json.active, false, 'D2 verify B2B expire : aucun acces')
  }

  // D3. Grant d'abonnement (customer_id Mollie) : retrouve par metadata.email.
  {
    const grants = [{ type: 'b2b_pro', plan: 'pro_annual', customer_id: 'cst_mollie_1', expires_at: FUTURE, payment_id: 'tr_y', metadata: { email: 'hotel@example.com' } }]
    const b = buildBackend({ grants })
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'verify_subscription', email: 'hotel@example.com' })
    b.backend.restore()
    eq(out.json && out.json.active, true, 'D3 verify B2B abonnement : acces retrouve via metadata.email')
    eq(out.json && out.json.plan, 'pro_annual', 'D3 verify B2B abonnement : plan retourne')
  }

  // D4. Grant d'un AUTRE email : aucun acces invente.
  {
    const grants = [{ type: 'b2b_pro', plan: 'pro_monthly', customer_id: 'autre@example.com', expires_at: FUTURE, payment_id: 'tr_z', metadata: {} }]
    const b = buildBackend({ grants })
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'verify_subscription', email: 'hotel@example.com' })
    b.backend.restore()
    eq(out.json && out.json.active, false, 'D4 verify B2B autre email : aucun acces invente')
  }

  // ════════════════════════════════════════════════════════════════════════
  // E. ABONNEMENT ANNULE
  // ════════════════════════════════════════════════════════════════════════
  {
    const subscription = { id: 'sub_cancel_1', status: 'canceled', customerId: 'cst_1', metadata: { plan: 'pro_monthly' } }
    const b = buildBackend({ subscription })
    const { env, kv } = createEnv()
    await kv.namespace.put('mollie_grant_sub_cancel_1', 'token-to-revoke')
    const res = await postWebhook(worker, env, JSON.stringify({ resource: 'subscription', id: 'evt_sub_cancel_1', type: 'subscription.canceled', entityId: 'sub_cancel_1' }))
    b.backend.restore()
    eq(res.status, 200, 'E1 abonnement annule : webhook 200')
    eq(res.json && res.json.revoked, true, 'E1 abonnement annule : revocation explicite')
    eq(b.patches.length, 1, 'E1 abonnement annule : UNE expiration du grant')
    t(b.patches[0] && !!b.patches[0].row.expires_at, 'E1 abonnement annule : le grant est expire (expires_at)')
    t(b.patches[0] && b.patches[0].query.includes('subscription_id=eq.sub_cancel_1'), 'E1 abonnement annule : cible le bon abonnement')
    eq(kv.has('mollie_grant_sub_cancel_1'), false, 'E1 abonnement annule : jeton KV supprime')
  }

  console.log(`\nPRO_B2B_METADATA_FULFILLMENT_TESTS PASS (${n} assertions)`)
}

main().catch((error) => { console.error(error); process.exit(1) })
