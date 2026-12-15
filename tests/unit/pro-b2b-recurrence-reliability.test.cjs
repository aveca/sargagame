#!/usr/bin/env node
'use strict'
/**
 * pro-b2b-recurrence-reliability.test.cjs
 * Mission SARG-P0-PRO-RECUR-RELIABILITY-20261210-02 (PR #1723).
 *
 * CORRECTIONS VERROUILLEES (aucun paiement/souscription/email/webhook reel,
 * fetch intercepte, KV simule) :
 *   1. creation du client Mollie REFUSEE  -> aucun paiement Pro mensuel one-off ;
 *   2. lookup client indisponible        -> fail-closed (aucun client cree) ;
 *   3. pagination au-dela de 250 clients -> client existant retrouve, 0 doublon ;
 *   4. premier paiement sans mandat     -> abonnement refuse, pas d'ACK final ;
 *   5. abonnement de suivi refuse      -> webhook 409, marqueur absent, retry ;
 *   6. timeout ambigu                 -> reconciliation, UN seul abonnement ;
 *   7. retry reussi                   -> une seule souscription finale ;
 *   8. double webhook concurrent      -> 1 grant, 1 email, 1 abonnement ;
 *   9. absence de doublon d'abonnement -> meme client + offre = 1 abonnement ;
 *  10. B2C et Pro annuel inchanges.
 *  11. Tache durable de reprise reellement traitee par le cron.
 *  12. Renouvellement : aucun abonnement, aucune tache de reprise inutile.
 *
 * Les erreurs ne doivent JAMAIS journaliser l'email du client.
 */

const assert = require('node:assert/strict')
const path = require('node:path')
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
const CUSTOMER_EMAIL = 'hotel@example.com'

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
      const val = v.slice(3)
      if (k === 'subscription_id' && String(r.subscription_id || '') !== val) return false
      if (k === 'payment_id' && String(r.payment_id || '') !== val) return false
      if (k === 'type' && String(r.type || '') !== val) return false
      if (k === 'customer_id' && String(r.customer_id || '').toLowerCase() !== val.toLowerCase()) return false
      if (k === 'email' && String(r.email || '').toLowerCase() !== val.toLowerCase()) return false
    }
    return true
  })
}

function buildBackend(state = {}) {
  state.payments = state.payments || {}
  state.grants = state.grants || []
  state.writes = state.writes || []
  state.emails = state.emails || []
  state.paymentPosts = state.paymentPosts || []
  state.customerPosts = state.customerPosts || []
  state.customerListCalls = state.customerListCalls || []
  state.subscriptionPosts = state.subscriptionPosts || []
  state.subscriptionListCalls = state.subscriptionListCalls || []
  state.createdSubscriptions = state.createdSubscriptions || []
  state.subscriptionPostFail = state.subscriptionPostFail || 0
  state.subscriptionPostError = state.subscriptionPostError || 0
  state.subscriptionListFail = state.subscriptionListFail || 0
  state.customerLookupFail = !!state.customerLookupFail
  state.customerCreateFail = !!state.customerCreateFail
  state.idem = state.idem || new Map()
  const s = state

  const backend = installFetch(({ url, method, body, init }) => {
    const headers = (init && init.headers) || {}
    const idemKey = headers['Idempotency-Key'] || headers['idempotency-key'] || null

    if (url === 'https://api.mollie.com/v2/payments' && method === 'POST') {
      const payload = JSON.parse(body || '{}')
      s.paymentPosts.push(payload)
      if (s.paymentCreateFail) return jsonResponse({ detail: 'payment refused' }, 500)
      return jsonResponse({ id: `tr_created_${s.paymentPosts.length}`, _links: { checkout: { href: 'https://www.mollie.com/checkout/test/1' } } }, 201)
    }
    if (url.startsWith('https://api.mollie.com/v2/payments/')) {
      const id = url.slice('https://api.mollie.com/v2/payments/'.length).split(/[?/]/)[0]
      return jsonResponse(s.payments[id] || { id, status: 'open' })
    }
    if (url.startsWith('https://api.mollie.com/v2/customers?') && method === 'GET') {
      s.customerListCalls.push(url)
      if (s.customerLookupFail) return jsonResponse({ detail: 'customer lookup unavailable' }, 500)
      const pages = s.customerPages || [s.mollieCustomers || []]
      const idx = Math.min(s.customerListCalls.length - 1, pages.length - 1)
      const hasNext = idx < pages.length - 1
      return jsonResponse({
        _embedded: { customers: pages[idx] },
        _links: hasNext ? { next: { href: `https://api.mollie.com/v2/customers?limit=250&from=page_${idx + 1}` } } : {},
      })
    }
    if (url === 'https://api.mollie.com/v2/customers' && method === 'POST') {
      const payload = JSON.parse(body || '{}')
      s.customerPosts.push(payload)
      if (s.customerCreateFail) return jsonResponse({ detail: 'customer refused' }, 500)
      return jsonResponse({ id: `cst_created_${s.customerPosts.length}`, email: payload.email }, 201)
    }
    if (/\/v2\/customers\/[^/]+\/mandates\?/.test(url) && method === 'GET') {
      return jsonResponse({ _embedded: { mandates: s.mandates || [] }, _links: {} })
    }
    if (/\/v2\/customers\/[^/]+\/subscriptions\?/.test(url) && method === 'GET') {
      s.subscriptionListCalls.push(url)
      if (s.subscriptionListFail > 0) { s.subscriptionListFail--; return jsonResponse({ detail: 'subscription lookup unavailable' }, 500) }
      return jsonResponse({ _embedded: { subscriptions: s.createdSubscriptions }, _links: {} })
    }
    if (/\/v2\/customers\/[^/]+\/subscriptions$/.test(url) && method === 'POST') {
      const payload = JSON.parse(body || '{}')
      s.subscriptionPosts.push({ url, payload, idemKey })
      if (idemKey && s.idem.has(idemKey)) return jsonResponse(s.idem.get(idemKey), 201)
      if (s.subscriptionPostError) return jsonResponse({ detail: 'subscription rejected', code: 'invalid_mandate' }, s.subscriptionPostError)
      if (s.subscriptionPostFail > 0) { s.subscriptionPostFail--; return jsonResponse({ detail: 'temporary failure' }, 500) }
      const sub = {
        id: `sub_${s.createdSubscriptions.length + 1}`,
        status: 'active',
        customerId: url.match(/customers\/([^/]+)\/subscriptions/)[1],
        amount: payload.amount,
        interval: payload.interval,
        metadata: payload.metadata,
      }
      s.createdSubscriptions.push(sub)
      if (idemKey) s.idem.set(idemKey, sub)
      if (s.subscriptionPostMode === 'hang_after_create') return new Promise(() => {})
      return jsonResponse(sub, 201)
    }
    if (url.startsWith('https://supabase.test/rest/v1/payment_grants')) {
      if (method === 'GET') return jsonResponse(filterGrants(url, s.grants))
      if (method === 'POST') {
        const row = JSON.parse(body || '{}')
        s.writes.push(row)
        s.grants.push(row)
        return jsonResponse([row], 201)
      }
      if (method === 'PATCH') return jsonResponse([], 200)
      return jsonResponse([], 200)
    }
    if (url.startsWith('https://supabase.test/rest/v1/analytics_events')) return new Response(null, { status: 204 })
    if (url.includes('/send-email.php')) {
      s.emails.push(JSON.parse(body || '{}'))
      return jsonResponse({ success: true })
    }
    if (url.startsWith('https://api.resend.com/emails')) return new Response(null, { status: 200 })
    return jsonResponse({ error: 'unmocked ' + method + ' ' + url }, 404)
  })
  return { backend, state: s }
}

async function callMollie(worker, env, payload) {
  const res = await worker.fetch(new Request(`https://${HOST}/api/mollie.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: `https://${HOST}` },
    body: JSON.stringify(payload),
  }), env, { waitUntil() {} })
  let json = null
  try { json = await res.clone().json() } catch (_) { json = null }
  return { status: res.status, json }
}

async function postWebhook(worker, env, eventId, entityId) {
  const body = JSON.stringify({ resource: 'payment', id: eventId, type: 'payment.paid', entityId })
  const res = await worker.fetch(mkWebhookRequest({ body }), env, { waitUntil() {} })
  let json = null
  try { json = await res.clone().json() } catch (_) { json = null }
  return { status: res.status, json }
}

/** Capture les logs pendant un appel : ils ne doivent jamais contenir l'email. */
async function captureLogs(fn) {
  const logs = []
  const original = console.log
  console.log = (...args) => { logs.push(args.map(String).join(' ')) }
  try {
    const result = await fn()
    return { result, logs }
  } finally {
    console.log = original
  }
}

function proPayment(overrides = {}) {
  return {
    id: 'tr_pro_1',
    mode: 'live',
    status: 'paid',
    paidAt: '2026-12-10T10:00:00.000Z',
    amount: { value: '79.00', currency: 'EUR' },
    sequenceType: 'first',
    metadata: {
      email: CUSTOMER_EMAIL,
      plan: 'pro_monthly',
      offer_kind: 'b2b_first',
      customerId: 'cst_1',
      interval: '1 month',
    },
    ...overrides,
  }
}

async function main() {
  const { default: worker } = await import(pathToFileURL(WORKER_PATH).href)

  // ═══════════════════════════════════════════════════════════════════════
  // 1. CREATION DU CLIENT REFUSEE -> AUCUN paiement one-off
  // ═══════════════════════════════════════════════════════════════════════
  {
    const state = { customerCreateFail: true }
    const b = buildBackend(state)
    const { env } = createEnv()
    const { result: out, logs } = await captureLogs(() => callMollie(worker, env, { action: 'create_subscription', plan: 'pro_monthly', email: CUSTOMER_EMAIL }))
    b.backend.restore()
    eq(out.status, 503, 'T1 creation client refusee : 503 explicite')
    eq(out.json && out.json.reason, 'recurring_customer_unavailable', 'T1 : raison recurring_customer_unavailable')
    eq(state.customerPosts.length, 1, 'T1 : la creation du client a ete tentee')
    eq(state.paymentPosts.length, 0, 'T1 : AUCUN paiement (jamais de one-off silencieux)')
    t(!logs.some((l) => l.includes(CUSTOMER_EMAIL)), 'T1 : aucun email dans les logs')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 2. LOOKUP CLIENT INDISPONIBLE -> fail-closed, aucun client cree
  // ═══════════════════════════════════════════════════════════════════════
  {
    const state = { customerLookupFail: true }
    const b = buildBackend(state)
    const { env } = createEnv()
    const { result: out, logs } = await captureLogs(() => callMollie(worker, env, { action: 'create_subscription', plan: 'pro_monthly', email: CUSTOMER_EMAIL }))
    b.backend.restore()
    eq(out.status, 503, 'T2 lookup indisponible : 503 explicite')
    eq(out.json && out.json.reason, 'recurring_customer_unavailable', 'T2 : raison recurring_customer_unavailable')
    eq(state.customerPosts.length, 0, 'T2 : AUCUN client cree pendant une indisponibilite de lecture')
    eq(state.paymentPosts.length, 0, 'T2 : AUCUN paiement cree')
    t(!logs.some((l) => l.includes(CUSTOMER_EMAIL)), 'T2 : aucun email dans les logs')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 3. PAGINATION AU-DELA DE 250 CLIENTS -> client existant retrouve
  // ═══════════════════════════════════════════════════════════════════════
  {
    const bulk = Array.from({ length: 250 }, (_, i) => ({ id: `cst_bulk_${i}`, email: `bulk${i}@example.com` }))
    const state = { customerPages: [bulk, [{ id: 'cst_target', email: CUSTOMER_EMAIL }]] }
    const b = buildBackend(state)
    const { env } = createEnv()
    const out = await callMollie(worker, env, { action: 'create_subscription', plan: 'pro_monthly', email: CUSTOMER_EMAIL })
    eq(out.status, 200, 'T3 pagination : creation acceptee')
    eq(state.customerListCalls.length, 2, 'T3 : DEUX pages lues (boucle _links.next)')
    t(String(state.customerListCalls[1]).includes('from=page_1'), 'T3 : la seconde page suit le lien Mollie')
    eq(state.customerPosts.length, 0, 'T3 : AUCUN second client cree')
    eq(state.paymentPosts[0] && state.paymentPosts[0].metadata.customerId, 'cst_target', 'T3 : le paiement utilise le client existant')
    // Deuxieme achat du meme email : cache KV, aucune nouvelle lecture.
    const out2 = await callMollie(worker, env, { action: 'create_subscription', plan: 'pro_monthly', email: CUSTOMER_EMAIL })
    b.backend.restore()
    eq(out2.status, 200, 'T3bis second achat : accepte')
    eq(state.customerListCalls.length, 2, 'T3bis second achat : aucune nouvelle lecture (cache KV)')
    eq(state.customerPosts.length, 0, 'T3bis second achat : toujours aucun client cree')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 4. PREMIER PAIEMENT SANS MANDAT -> abonnement refuse, pas d'ACK final
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = proPayment({ id: 'tr_no_mandate_1' })
    const state = { payments: { [payment.id]: payment }, subscriptionPostError: 422 }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const res = await postWebhook(worker, env, 'evt_no_mandate_1', payment.id)
    b.backend.restore()
    eq(res.status, 409, 'T4 sans mandat : webhook 409 (Mollie doit rejouer)')
    eq(res.json && res.json.granted, true, 'T4 sans mandat : le droit paye est livre')
    eq(state.writes.length, 1, 'T4 sans mandat : UN grant')
    eq(state.emails.length, 1, 'T4 sans mandat : UN email')
    eq(state.createdSubscriptions.length, 0, 'T4 sans mandat : AUCUN abonnement cree')
    eq(res.json && res.json.recurrence && res.json.recurrence.installed, false, 'T4 sans mandat : recurrence NON declaree installee')
    eq(kv.has('mollie_evt_no_mandate_1'), false, 'T4 sans mandat : AUCUN marqueur traite')
    eq(kv.has('mol_sub_retry_cst_1_pro_monthly'), true, 'T4 sans mandat : tache durable de reprise enregistree')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 5. CREATION DE L'ABONNEMENT DE SUIVI REFUSEE (transitoire)
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = proPayment({ id: 'tr_sub_refused_1' })
    const state = { payments: { [payment.id]: payment }, subscriptionPostFail: 99 }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const res = await postWebhook(worker, env, 'evt_sub_refused_1', payment.id)
    b.backend.restore()
    eq(res.status, 409, 'T5 abonnement refuse : webhook 409')
    eq(state.subscriptionPosts.length, 3, 'T5 abonnement refuse : 3 tentatives (retry borne)')
    eq(state.createdSubscriptions.length, 0, 'T5 abonnement refuse : aucun abonnement')
    eq(kv.has('mollie_evt_sub_refused_1'), false, 'T5 abonnement refuse : AUCUN marqueur traite')
    eq(kv.has('mol_sub_retry_cst_1_pro_monthly'), true, 'T5 abonnement refuse : tache durable de reprise')
    eq(res.json && res.json.recurrence && res.json.recurrence.retryable, true, 'T5 : echec signale rejouable')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 6. TIMEOUT AMBIGU -> reconciliation par liste, UN SEUL abonnement
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = proPayment({ id: 'tr_ambiguous_1' })
    const state = { payments: { [payment.id]: payment }, subscriptionPostMode: 'hang_after_create' }
    const b = buildBackend(state)
    const { env, kv } = createEnv({ env: { SG_MOLLIE_TIMEOUT_MS: '25' } })
    const res = await postWebhook(worker, env, 'evt_ambiguous_1', payment.id)
    b.backend.restore()
    eq(res.status, 200, 'T6 timeout ambigu : webhook 200 apres reconciliation')
    eq(state.createdSubscriptions.length, 1, 'T6 timeout ambigu : UN SEUL abonnement cree')
    eq(state.subscriptionPosts.length, 1, 'T6 timeout ambigu : AUCUN second POST')
    t(state.subscriptionListCalls.length >= 1, 'T6 timeout ambigu : la liste Mollie a ete verifiee')
    eq(kv.store.get('mol_sub_cust_cst_1_pro_monthly'), 'sub_1', 'T6 timeout ambigu : marqueur = abonnement confirme')
    eq(kv.has('mollie_evt_ambiguous_1'), true, 'T6 timeout ambigu : evenement traite apres confirmation')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 7. RETRY REUSSI -> une seule souscription finale
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = proPayment({ id: 'tr_retry_ok_1' })
    const state = { payments: { [payment.id]: payment }, subscriptionPostFail: 1 }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const res = await postWebhook(worker, env, 'evt_retry_ok_1', payment.id)
    b.backend.restore()
    eq(res.status, 200, 'T7 retry reussi : webhook 200')
    eq(state.subscriptionPosts.length, 2, 'T7 retry reussi : deux tentatives')
    eq(state.createdSubscriptions.length, 1, 'T7 retry reussi : UNE seule souscription finale')
    eq(kv.store.get('mol_sub_cust_cst_1_pro_monthly'), 'sub_1', 'T7 retry reussi : marqueur pose apres confirmation')
    eq(kv.has('mollie_evt_retry_ok_1'), true, 'T7 retry reussi : evenement traite')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 8. DOUBLE WEBHOOK CONCURRENT -> 1 grant, 1 email, 1 abonnement
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = proPayment({ id: 'tr_concurrent_1' })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const [r1, r2] = await Promise.all([
      postWebhook(worker, env, 'evt_concurrent_a', payment.id),
      postWebhook(worker, env, 'evt_concurrent_b', payment.id),
    ])
    b.backend.restore()
    eq(r1.status, 200, 'T8 concurrent : premier webhook 200')
    eq(r2.status, 200, 'T8 concurrent : second webhook 200')
    eq(state.writes.length, 1, 'T8 concurrent : UN SEUL grant')
    eq(state.emails.length, 1, 'T8 concurrent : UN SEUL email')
    eq(state.createdSubscriptions.length, 1, 'T8 concurrent : UN SEUL abonnement')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 9. ABSENCE DE DOUBLON D'ABONNEMENT (deux premiers paiements)
  // ═══════════════════════════════════════════════════════════════════════
  {
    const p1 = proPayment({ id: 'tr_dup_first_a' })
    const p2 = proPayment({ id: 'tr_dup_first_b' })
    const state = { payments: { [p1.id]: p1, [p2.id]: p2 } }
    const b = buildBackend(state)
    const { env } = createEnv()
    const r1 = await postWebhook(worker, env, 'evt_dup_first_a', p1.id)
    const r2 = await postWebhook(worker, env, 'evt_dup_first_b', p2.id)
    b.backend.restore()
    eq(r1.status, 200, 'T9 doublon : premier paiement 200')
    eq(r2.status, 200, 'T9 doublon : second paiement 200')
    eq(state.createdSubscriptions.length, 1, 'T9 doublon : UN SEUL abonnement pour le meme client+offre')
    eq(state.subscriptionPosts.length, 1, 'T9 doublon : UN SEUL POST d abonnement')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 10. B2C ET PRO ANNUEL INCHANGES
  // ═══════════════════════════════════════════════════════════════════════
  {
    const state = {}
    const b = buildBackend(state)
    const { env } = createEnv()
    const b2c = await callMollie(worker, env, { action: 'create_subscription', plan: 'monthly', email: 'voyageur@example.com' })
    const annual = await callMollie(worker, env, { action: 'create_subscription', plan: 'pro_annual', email: CUSTOMER_EMAIL })
    b.backend.restore()
    eq(b2c.status, 200, 'T10 B2C : creation inchangee')
    eq(annual.status, 200, 'T10 Pro annuel : creation inchangee')
    const pB2C = state.paymentPosts[0] || {}
    const pAnnual = state.paymentPosts[1] || {}
    eq(pB2C.metadata && pB2C.metadata.pass, 'monthly', 'T10 B2C : pass = monthly (contrat historique)')
    eq(pB2C.customerId, undefined, 'T10 B2C : aucun client Mollie')
    eq(pB2C.sequenceType, undefined, 'T10 B2C : aucun sequenceType')
    eq(pAnnual.metadata && pAnnual.metadata.offer_kind, 'b2b_annual', 'T10 Pro annuel : offer_kind b2b_annual')
    eq(pAnnual.customerId, undefined, 'T10 Pro annuel : aucun client Mollie')
    eq(pAnnual.sequenceType, undefined, 'T10 Pro annuel : aucun sequenceType')
    eq(state.customerListCalls.length, 0, 'T10 : AUCUN appel client Mollie pour B2C/annuel')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 11. TACHE DURABLE DE REPRISE reellement traitee par le cron
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = proPayment({ id: 'tr_retry_task_1' })
    const state = { payments: { [payment.id]: payment }, subscriptionPostFail: 99 }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const first = await postWebhook(worker, env, 'evt_retry_task_1', payment.id)
    eq(first.status, 409, 'T11 tache de reprise : le webhook initial n ACK pas')
    const taskKey = 'mol_sub_retry_cst_1_pro_monthly'
    t(kv.has(taskKey), 'T11 tache de reprise : tache enregistree')
    const task = JSON.parse(kv.store.get(taskKey) || '{}')
    task.nextAt = 0
    await kv.namespace.put(taskKey, JSON.stringify(task))
    state.subscriptionPostFail = 0
    kv.namespace.list = async ({ prefix, limit } = {}) => ({
      keys: [...kv.store.keys()]
        .filter((k) => k.startsWith(prefix || ''))
        .slice(0, limit || 1000)
        .map((name) => ({ name })),
    })
    const pending = []
    await worker.scheduled({ cron: '0 * * * *' }, env, { waitUntil: (p) => pending.push(Promise.resolve(p)) })
    await Promise.allSettled(pending)
    b.backend.restore()
    eq(state.createdSubscriptions.length, 1, 'T11 tache de reprise : abonnement installe par le cron')
    eq(kv.has(taskKey), false, 'T11 tache de reprise : tache supprimee apres succes')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 12. RENOUVELLEMENT : aucun abonnement, aucune tache de reprise
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = proPayment({
      id: 'tr_renew_1',
      sequenceType: 'recurring',
      metadata: {
        email: CUSTOMER_EMAIL, plan: 'pro_monthly', offer_kind: 'b2b_first',
        customerId: 'cst_1', interval: '1 month', firstPaymentId: 'tr_pro_1',
      },
    })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const res = await postWebhook(worker, env, 'evt_renew_1', payment.id)
    b.backend.restore()
    eq(res.status, 200, 'T12 renouvellement : webhook 200')
    eq(state.createdSubscriptions.length, 0, 'T12 renouvellement : AUCUN second abonnement')
    eq(state.subscriptionPosts.length, 0, 'T12 renouvellement : AUCUN POST abonnement')
    eq([...kv.store.keys()].some((k) => k.startsWith('mol_sub_retry_')), false, 'T12 renouvellement : AUCUNE tache de reprise inutile')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 13. RENOUVELLEMENT APRES REPRISE CRON
  //     L abonnement installe par le cron DOIT porter les metadata du
  //     paiement source (email compris) : le renouvellement Mollie en herite.
  //     Avant le correctif, le cron reconstruisait des metadata SANS email :
  //     le renouvellement etait refuse `invalid_email` en boucle alors que le
  //     client continuait d etre debite.
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = proPayment({ id: 'tr_cron_renewal_src' })
    const state = { payments: { [payment.id]: payment }, subscriptionPostFail: 99 }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const first = await postWebhook(worker, env, 'evt_cron_renewal_first', payment.id)
    eq(first.status, 409, 'T13 initial : webhook 409 (installation temporairement refusee)')
    const taskKey = 'mol_sub_retry_cst_1_pro_monthly'
    t(kv.has(taskKey), 'T13 initial : tache durable mol_sub_retry_* creee')
    const task = JSON.parse(kv.store.get(taskKey) || '{}')
    task.nextAt = 0
    await kv.namespace.put(taskKey, JSON.stringify(task))
    state.subscriptionPostFail = 0
    kv.namespace.list = async ({ prefix, limit } = {}) => ({
      keys: [...kv.store.keys()]
        .filter((k) => k.startsWith(prefix || ''))
        .slice(0, limit || 1000)
        .map((name) => ({ name })),
    })
    const pending = []
    await worker.scheduled({ cron: '0 * * * *' }, env, { waitUntil: (p) => pending.push(Promise.resolve(p)) })
    await Promise.allSettled(pending)
    eq(state.createdSubscriptions.length, 1, 'T13 cron : UN abonnement installe')
    const installedMeta = (state.createdSubscriptions[0] || {}).metadata || {}
    eq(installedMeta.email, CUSTOMER_EMAIL, 'T13 cron : email du paiement source REUTILISE')
    eq(installedMeta.plan, 'pro_monthly', 'T13 cron : plan du paiement source')
    eq(installedMeta.offer_kind, 'b2b_first', 'T13 cron : offer_kind du paiement source')
    eq(installedMeta.customerId, 'cst_1', 'T13 cron : customerId du paiement source')
    eq(installedMeta.interval, '1 month', 'T13 cron : interval du paiement source')
    eq(installedMeta.firstPaymentId, payment.id, 'T13 cron : firstPaymentId ancre sur le paiement source')
    eq(kv.has(taskKey), false, 'T13 cron : tache supprimee apres installation confirmee')

    // Webhook initial rejoue APRES l installation : aucun doublon.
    const writesAfterInstall = state.writes.length
    const replayFirst = await postWebhook(worker, env, 'evt_cron_renewal_first_replay', payment.id)
    eq(replayFirst.status, 200, 'T13 rejeu initial : webhook 200 apres installation')
    eq(state.createdSubscriptions.length, 1, 'T13 rejeu initial : AUCUN second abonnement')
    eq(state.writes.length, writesAfterInstall, 'T13 rejeu initial : AUCUN double grant')

    // Renouvellement Mollie : le paiement herite EXACTEMENT des metadata de
    // l abonnement reellement installe (aucun email ajoute a la main).
    const renewal = {
      id: 'tr_cron_renewal_pay',
      mode: 'live',
      status: 'paid',
      paidAt: '2027-01-10T10:00:00.000Z',
      amount: { value: '79.00', currency: 'EUR' },
      sequenceType: 'recurring',
      metadata: { ...installedMeta },
    }
    state.payments[renewal.id] = renewal
    const writesBeforeRenewal = state.writes.length
    const ren = await postWebhook(worker, env, 'evt_cron_renewal_pay', renewal.id)
    eq(ren.status, 200, 'T13 renouvellement : webhook accepte')
    eq(ren.json && ren.json.granted, true, 'T13 renouvellement : droit accorde')
    eq(state.writes.length, writesBeforeRenewal + 1, 'T13 renouvellement : UN nouveau grant cree')
    const replayRenewal = await postWebhook(worker, env, 'evt_cron_renewal_pay_replay', renewal.id)
    eq(replayRenewal.status, 200, 'T13 rejeu renouvellement : webhook 200')
    eq(state.writes.length, writesBeforeRenewal + 1, 'T13 rejeu renouvellement : AUCUN double grant')
    eq(state.createdSubscriptions.length, 1, 'T13 : AUCUN second abonnement au total')
    b.backend.restore()
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 14. TACHE ANCIENNE + METADATA SOURCE ABSENTES
  //     Aucune creation d abonnement « de remplacement » silencieuse :
  //     la tache restauree reste durable et porte une erreur observable.
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = { id: 'tr_cron_no_meta', mode: 'live', status: 'paid', paidAt: '2026-12-10T10:00:00.000Z', amount: { value: '79.00', currency: 'EUR' }, sequenceType: 'first' }
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const taskKey = 'mol_sub_retry_cst_1_pro_monthly'
    await kv.namespace.put(taskKey, JSON.stringify({ paymentId: payment.id, customerId: 'cst_1', plan: 'pro_monthly', interval: '1 month', host: HOST, attempts: 0, createdAt: Date.now(), nextAt: 0 }))
    kv.namespace.list = async ({ prefix, limit } = {}) => ({
      keys: [...kv.store.keys()].filter((k) => k.startsWith(prefix || '')).slice(0, limit || 1000).map((name) => ({ name })),
    })
    const pending = []
    await worker.scheduled({ cron: '0 * * * *' }, env, { waitUntil: (p) => pending.push(Promise.resolve(p)) })
    await Promise.allSettled(pending)
    b.backend.restore()
    eq(state.createdSubscriptions.length, 0, 'T14 metadata absentes : AUCUN abonnement cree')
    eq(state.subscriptionPosts.length, 0, 'T14 metadata absentes : AUCUN POST abonnement')
    t(kv.has(taskKey), 'T14 metadata absentes : tache durable conservee (retryable)')
    const kept = JSON.parse(kv.store.get(taskKey) || '{}')
    t(String(kept.lastError || '').includes('source_metadata_invalid'), 'T14 metadata absentes : erreur observable enregistree')
    t(String(kept.lastError || '').includes('missing_source_metadata'), 'T14 metadata absentes : raison missing_source_metadata')
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 15. TACHE ANCIENNE + EMAIL SOURCE INVALIDE
  // ═══════════════════════════════════════════════════════════════════════
  {
    const payment = proPayment({ id: 'tr_cron_bad_email', metadata: { email: 'pas-un-email', plan: 'pro_monthly', offer_kind: 'b2b_first', customerId: 'cst_1', interval: '1 month' } })
    const state = { payments: { [payment.id]: payment } }
    const b = buildBackend(state)
    const { env, kv } = createEnv()
    const taskKey = 'mol_sub_retry_cst_1_pro_monthly'
    await kv.namespace.put(taskKey, JSON.stringify({ paymentId: payment.id, customerId: 'cst_1', plan: 'pro_monthly', interval: '1 month', host: HOST, attempts: 0, createdAt: Date.now(), nextAt: 0 }))
    kv.namespace.list = async ({ prefix, limit } = {}) => ({
      keys: [...kv.store.keys()].filter((k) => k.startsWith(prefix || '')).slice(0, limit || 1000).map((name) => ({ name })),
    })
    const pending = []
    await worker.scheduled({ cron: '0 * * * *' }, env, { waitUntil: (p) => pending.push(Promise.resolve(p)) })
    await Promise.allSettled(pending)
    b.backend.restore()
    eq(state.createdSubscriptions.length, 0, 'T15 email invalide : AUCUN abonnement cree')
    t(kv.has(taskKey), 'T15 email invalide : tache durable conservee')
    const kept = JSON.parse(kv.store.get(taskKey) || '{}')
    t(String(kept.lastError || '').includes('invalid_email'), 'T15 email invalide : raison invalid_email observable')
  }

  console.log(`\nPRO_B2B_RECURRENCE_RELIABILITY_TESTS PASS (${n} assertions)`)
}

main().catch((error) => { console.error(error); process.exit(1) })
