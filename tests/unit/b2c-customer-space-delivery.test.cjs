#!/usr/bin/env node
'use strict'
/**
 * b2c-customer-space-delivery.test.cjs — SARG-B2C-CUSTOMER-SPACE-20261210-01
 *
 * DEFAUTS REELS verrouilles par ce test (aucun paiement reel, fetch mocke) :
 *   E1. Le webhook Mollie creait le droit B2C mais N'ENVOYAIT AUCUN email :
 *       le seul canal etait la page de retour (localStorage du navigateur).
 *   E2. La page de retour posait `sg_premium=1` meme pour un PASS one-time :
 *       apres expiration du pass, l'utilisateur restait « Premium » a vie.
 *   E3. La page de retour et `payment_status` recalculaiient l'expiration
 *       (`now + days`) a chaque appel : recharger repoussait la fin du pass.
 *   E4. `verify_subscription` ne normalisait/encodait pas l'email : un client
 *       retapant « John+Pass@Example.COM » ne retrouvait pas son acces.
 *
 * Ce qui est prouve :
 *   T1. Paiement trip7 -> grant RPC unique, UN email avec lien un-clic
 *       `?premium_email=` et la date d'expiration DURABLE.
 *   T2. Rejeu du meme evenement et second evenement : aucun second grant,
 *       aucun second email.
 *   T3. `payment_status` repete : `passEnd` identique, ancre sur le grant.
 *   T4. Page de retour : pass -> pas de `sg_premium`, expiration durable ;
 *       recharger ne repousse pas la date. Abonnement Pro -> `sg_premium=1`
 *       preserve.
 *   T5. Echec d'envoi explicite : le grant existe, le marqueur est libere et
 *       un rejeu reessaie l'email (jamais de faux succes).
 *   T6. Paiement annule / de test : aucun grant, aucun email.
 *   T7. Recuperation par email : casse et `+` sont retrouves.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { pathToFileURL } = require('node:url')
const {
  createEnv,
  jsonResponse,
  installFetch,
  mkWebhookRequest,
  runWebhook,
} = require(path.join(__dirname, 'mollie-worker-harness.cjs'))

let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }
const eq = (a, b, label) => t(a === b, `${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`)

const ROOT = path.resolve(__dirname, '..', '..')
const WORKER_PATH = path.join(ROOT, 'workers', 'sg-payments', 'index.js')
const WORKER_SRC = fs.readFileSync(WORKER_PATH, 'utf8')

const CUSTOMER_EMAIL = 'voyageur+pass@example.com'
const HOST = 'sargasses-martinique.com'

function trip7Payment(overrides = {}) {
  return {
    id: 'tr_Trip7001',
    mode: 'live',
    status: 'paid',
    paidAt: '2026-12-10T10:00:00.000Z',
    amount: { value: '7.99', currency: 'EUR' },
    metadata: { email: CUSTOMER_EMAIL, pass: 'trip7', days: 7 },
    ...overrides,
  }
}

function proPayment(overrides = {}) {
  return {
    id: 'tr_ProReg001',
    mode: 'live',
    status: 'paid',
    paidAt: '2026-12-10T10:00:00.000Z',
    amount: { value: '79.00', currency: 'EUR' },
    sequenceType: 'first',
    metadata: {
      offer_kind: 'b2b_first',
      plan: 'pro_monthly',
      pass: 'pro_monthly',
      email: 'hotel@example.com',
      customerId: 'cst_pro_001',
      interval: '1 month',
    },
    ...overrides,
  }
}

function buildBackend(state = {}) {
  const payments = state.payments || {}
  const grants = state.grants || []
  const rpcCalls = state.rpcCalls || []
  const emails = state.emails || []
  const subscriptions = state.subscriptions || []
  const emailStatus = state.emailStatus || (() => 200)

  const backend = installFetch(({ url, method, body }) => {
    if (url === 'https://api.mollie.com/v2/payments' && method === 'POST') {
      return jsonResponse({ id: 'tr_created_test', _links: { checkout: { href: 'https://www.mollie.com/checkout/test/1' } } }, 201)
    }
    if (url.startsWith('https://api.mollie.com/v2/payments/')) {
      const id = url.slice('https://api.mollie.com/v2/payments/'.length).split(/[?/]/)[0]
      return jsonResponse(payments[id] || { id, status: 'open' })
    }
    if (url.includes('/v2/customers/') && url.endsWith('/subscriptions')) {
      subscriptions.push({ url, method, body: body ? JSON.parse(body) : null })
      return jsonResponse({ id: 'sub_followup_test', status: 'active' })
    }
    if (url === 'https://supabase.test/rest/v1/rpc/sg_upsert_payment_grant') {
      const args = JSON.parse(body || '{}')
      rpcCalls.push(args)
      grants.push({
        payment_id: args.p_payment_id,
        type: 'b2c_pass',
        pass: args.p_pass,
        email: args.p_email,
        currency: args.p_currency,
        expires_at: args.p_expires_at,
        granted_at: args.p_granted_at,
        metadata: args.p_metadata,
      })
      return new Response(null, { status: 204 })
    }
    if (url.startsWith('https://supabase.test/rest/v1/payment_grants')) {
      if (method === 'GET') {
        const qs = new URLSearchParams(url.slice(url.indexOf('?') + 1))
        const pid = String(qs.get('payment_id') || '').replace(/^eq\./, '')
        const email = String(qs.get('email') || '').replace(/^eq\./, '').toLowerCase()
        const sid = String(qs.get('subscription_id') || '').replace(/^eq\./, '')
        const rows = grants.filter((g) =>
          (!pid || g.payment_id === pid) &&
          (!email || String(g.email || '').toLowerCase() === email) &&
          (!sid || g.subscription_id === sid))
        return jsonResponse(rows)
      }
      if (method === 'POST') {
        const row = JSON.parse(body || '{}')
        grants.push(row)
        return jsonResponse([row], 201)
      }
      if (method === 'PATCH') return jsonResponse([], 200)
      return jsonResponse([], 200)
    }
    if (url.startsWith('https://supabase.test/rest/v1/analytics_events')) {
      return new Response(null, { status: 204 })
    }
    if (url.includes('/send-email.php')) {
      const status = emailStatus()
      if (status !== 200) return new Response('rejected', { status })
      emails.push(JSON.parse(body || '{}'))
      return jsonResponse({ success: true })
    }
    return jsonResponse({ error: 'unmocked ' + url }, 404)
  })
  return { backend, rpcCalls, grants, emails, subscriptions }
}

const webhookBody = (eventId, entityId) => JSON.stringify({
  resource: 'payment', id: eventId, type: 'payment.paid', entityId
})

function ctxStub() {
  return { waitUntil(p) { try { Promise.resolve(p).catch(() => {}) } catch (_) { /* ignore */ } } }
}

async function callMollie(worker, env, payload) {
  const res = await worker.fetch(new Request(`https://${HOST}/api/mollie.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: `https://${HOST}` },
    body: JSON.stringify(payload),
  }), env, ctxStub())
  let json = null
  try { json = await res.json() } catch (_) { json = null }
  return { status: res.status, json }
}

function frDate(iso) {
  return new Date(Date.parse(iso)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
}

/**
 * Execute le script de la page de retour dans un bac a sable avec un
 * localStorage simule : on verifie le COMPORTEMENT (branche prise), pas une
 * simple sous-chaine du source HTML.
 */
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

  // ── T1 + T2 + T3 + T4 : parcours pass trip7 complet ──────────────────────
  {
    const payment = trip7Payment()
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails } = buildBackend(state)
    const { env, kv } = createEnv()

    const res = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_trip7_1', payment.id) }), env)
    eq(res.status, 200, 'T1 webhook pass paye : 200')
    eq(res.json && res.json.granted, true, 'T1 webhook pass paye : droit honore')
    eq(rpcCalls.length, 1, 'T1 un seul grant durable')
    eq(rpcCalls[0].p_pass, 'trip7', 'T1 le pass livre est trip7')
    eq(rpcCalls[0].p_email, CUSTOMER_EMAIL, 'T1 l email livre est celui du paiement')
    eq(rpcCalls[0].p_currency, 'EUR', 'T1 la devise reelle est conservee')

    eq(emails.length, 1, 'T1 EXACTEMENT un email de livraison B2C')
    const mail = emails[0] || {}
    eq(mail.to, CUSTOMER_EMAIL, 'T1 l email est adresse au client')
    t(/premium_email=voyageur%2Bpass%40example\.com/.test(String(mail.html || '')), 'T1 l email porte le lien un-clic encode')
    t(String(mail.html || '').includes(frDate(rpcCalls[0].p_expires_at)), 'T1 l email affiche l expiration DURABLE du grant')
    eq(kv.store.get(`mollie_b2c_access_${payment.id}`), 'sent', 'T1 marqueur de livraison = sent')

    const grantExpiresAt = rpcCalls[0].p_expires_at

    // Rejeu du MEME evenement.
    const replay = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_trip7_1', payment.id) }), env)
    eq(replay.status, 200, 'T2 rejeu : 200')
    eq(replay.json && replay.json.duplicate, true, 'T2 rejeu : signale doublon')
    eq(rpcCalls.length, 1, 'T2 rejeu : aucun second grant')
    eq(emails.length, 1, 'T2 rejeu : aucun second email')

    // AUTRE evenement pour le MEME paiement.
    const second = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_trip7_2', payment.id) }), env)
    eq(second.json && second.json.granted, true, 'T2 second evenement : droit idempotent')
    eq(rpcCalls.length, 1, 'T2 second evenement : aucun second grant')
    eq(emails.length, 1, 'T2 second evenement : aucun second email')

    // payment_status deux fois : meme expiration que le grant.
    const st1 = await callMollie(worker, env, { action: 'payment_status', paymentId: payment.id, email: CUSTOMER_EMAIL })
    const st2 = await callMollie(worker, env, { action: 'payment_status', paymentId: payment.id, email: CUSTOMER_EMAIL })
    eq(st1.json && st1.json.paid, true, 'T3 payment_status : paid=true')
    eq(st1.json && st1.json.passEnd, Date.parse(grantExpiresAt), 'T3 passEnd = expiration du grant')
    eq(st2.json && st2.json.passEnd, st1.json.passEnd, 'T3 un second appel ne repousse PAS la date')
    eq(emails.length, 1, 'T3 payment_status ne renvoie pas d email')

    // Page de retour : pass -> time-boxe, jamais le flag permanent.
    await kv.namespace.put('mol_return_ref_trip7', JSON.stringify({ paymentId: payment.id }))
    const retUrl = `https://${HOST}/api/mollie-return?ref=ref_trip7`
    const ret = await worker.fetch(new Request(retUrl), env, ctxStub())
    const html = await ret.text()
    eq(ret.status, 200, 'T4 page de retour : 200')
    t(/oneOff=true/.test(html), 'T4 page de retour : branche pass one-time')
    const retStore = runReturnScript(html)
    eq(retStore.get('sg_premium'), undefined, 'T4 page de retour pass : ne pose PAS sg_premium')
    eq(retStore.get('sg_premium_pass_end'), String(Date.parse(grantExpiresAt)), 'T4 page de retour : expiration durable, pas now+days')
    eq(retStore.get('sg_premium_email'), CUSTOMER_EMAIL, 'T4 page de retour : email garde pour la restauration')
    eq(emails.length, 1, 'T4 page de retour : aucun email supplementaire')

    // Recharger la page de retour ne repousse pas la date.
    const ret2 = await worker.fetch(new Request(retUrl), env, ctxStub())
    const html2 = await ret2.text()
    const retStore2 = runReturnScript(html2, Object.fromEntries(retStore))
    eq(retStore2.get('sg_premium_pass_end'), retStore.get('sg_premium_pass_end'), 'T4 recharger la page ne repousse pas l expiration')

    backend.restore()
  }

  // ── T5 : echec d'envoi explicite -> grant conserve, marqueur libere, rejeu ──
  {
    const payment = trip7Payment({ id: 'tr_Trip7Retry' })
    let status = 400
    const state = { payments: { [payment.id]: payment }, emailStatus: () => status }
    const { backend, rpcCalls, emails } = buildBackend(state)
    const { env, kv } = createEnv()

    const res = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_retry_1', payment.id) }), env)
    eq(res.json && res.json.granted, true, 'T5 echec email : le droit B2C est tout de meme accorde')
    eq(rpcCalls.length, 1, 'T5 echec email : le grant existe')
    eq(emails.length, 0, 'T5 echec email : aucun faux succes d envoi')
    eq(kv.store.has(`mollie_b2c_access_${payment.id}`), false, 'T5 echec email : marqueur libere pour reessayer')

    status = 200
    const replay = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_retry_2', payment.id) }), env)
    eq(replay.json && replay.json.granted, true, 'T5 rejeu : droit idempotent')
    eq(rpcCalls.length, 1, 'T5 rejeu : aucun second grant')
    eq(emails.length, 1, 'T5 rejeu : l email est reessaye et envoye')
    eq(kv.store.get(`mollie_b2c_access_${payment.id}`), 'sent', 'T5 rejeu : marqueur = sent')

    backend.restore()
  }

  // ── T6 : paiement annule / de test / email invalide -> ni grant ni email ──
  {
    const canceled = trip7Payment({ id: 'tr_Canceled1', status: 'canceled' })
    const testMode = trip7Payment({ id: 'tr_TestMode1', mode: 'test' })
    const badEmail = trip7Payment({ id: 'tr_BadEmail1', metadata: { email: 'pas-un-email', pass: 'trip7' } })
    const state = { payments: { [canceled.id]: canceled, [testMode.id]: testMode, [badEmail.id]: badEmail } }
    const { backend, rpcCalls, emails } = buildBackend(state)
    const { env } = createEnv()

    const r1 = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_canceled_1', canceled.id) }), env)
    eq(r1.json && r1.json.granted, false, 'T6 paiement annule : aucun droit')
    const r2 = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_testmode_1', testMode.id) }), env)
    eq(r2.json && r2.json.granted, false, 'T6 paiement de TEST : aucun droit')
    const r3 = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_bademail_1', badEmail.id) }), env)
    // Décision fondateur 2026-12-15 : un paiement B2C payé SANS email (ou avec
    // une metadata email invalide) n'est plus un échec rejouable : il attend
    // l'email sur la page de retour. Aucun grant ni email n'est produit ici.
    eq(r3.status, 200, 'T6 email invalide : le webhook acquitte (200), en attente de l email')
    eq(r3.json && r3.json.awaiting_email, true, 'T6 email invalide : awaiting_email=true')
    eq(rpcCalls.length, 0, 'T6 aucun grant ecrit')
    eq(emails.length, 0, 'T6 aucun email envoye')

    backend.restore()
  }

  // ── T8 : webhook RETARDE -> la page de retour livre d'abord, le webhook ───
  // ── ensuite ne double ni le grant ni l'email ─────────────────────────────
  {
    const payment = trip7Payment({ id: 'tr_Delayed1' })
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails } = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_delayed', JSON.stringify({ paymentId: payment.id }))

    const ret = await worker.fetch(new Request(`https://${HOST}/api/mollie-return?ref=ref_delayed`), env, ctxStub())
    eq(ret.status, 200, 'T8 page de retour avant webhook : 200')
    eq(rpcCalls.length, 1, 'T8 page de retour : le grant est cree')
    eq(emails.length, 1, 'T8 page de retour : l email est envoye')

    const res = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_delayed_1', payment.id) }), env)
    eq(res.json && res.json.granted, true, 'T8 webhook retarde : le droit est honore')
    eq(rpcCalls.length, 1, 'T8 webhook retarde : aucun second grant')
    eq(emails.length, 1, 'T8 webhook retarde : aucun second email')

    backend.restore()
  }

  // ── T7 : recuperation par email (casse + plus) ──────────────────────────
  {
    const seeded = [{
      payment_id: 'tr_seed_lookup_1',
      type: 'b2c_pass',
      pass: 'trip7',
      email: 'john+pass@example.com',
      expires_at: '2099-01-01T00:00:00.000Z',
      metadata: {},
    }, {
      // Grant historique a casse mixte (ecrit avant la normalisation).
      payment_id: 'tr_seed_lookup_2',
      type: 'b2c_pass',
      pass: 'p30',
      email: 'Legacy.User@Example.com',
      expires_at: '2099-01-01T00:00:00.000Z',
      metadata: {},
    }]
    const state = { grants: seeded }
    const { backend } = buildBackend(state)
    const { env } = createEnv()

    const out = await callMollie(worker, env, { action: 'verify_subscription', email: 'John+Pass@Example.COM' })
    eq(out.status, 200, 'T7 verify_subscription : 200')
    eq(out.json && out.json.active, true, 'T7 email en majuscules et + retrouve le grant')
    eq(out.json && out.json.pass, 'trip7', 'T7 le pass retourne est le bon')

    const miss = await callMollie(worker, env, { action: 'verify_subscription', email: 'inconnu@example.com' })
    eq(miss.json && miss.json.active, false, 'T7 email inconnu : pas d acces invente')

    const legacy = await callMollie(worker, env, { action: 'verify_subscription', email: 'Legacy.User@Example.com' })
    eq(legacy.json && legacy.json.active, true, 'T7 grant historique a casse mixte : retrouve a l identique')
    eq(legacy.json && legacy.json.pass, 'p30', 'T7 le pass historique retourne est le bon')

    backend.restore()
  }

  // ── T4bis : abonnement Pro -> sg_premium=1 preserve ────────────────────
  {
    const payment = proPayment()
    const state = { payments: { [payment.id]: payment } }
    const { backend } = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_pro', JSON.stringify({ paymentId: payment.id }))

    const ret = await worker.fetch(new Request(`https://${HOST}/api/mollie-return?ref=ref_pro`), env, ctxStub())
    const html = await ret.text()
    eq(ret.status, 200, 'T4bis page de retour Pro : 200')
    t(!/oneOff=true/.test(html), 'T4bis abonnement Pro : pas classifie pass one-time')
    const proStore = runReturnScript(html)
    eq(proStore.get('sg_premium'), '1', 'T4bis abonnement Pro : sg_premium=1 preserve')

    backend.restore()
  }

  // ── Garde-fous source ─────────��─────────────────────────────────────────
  {
    t(/async function deliverPassAccessEmail/.test(WORKER_SRC), 'SRC : la livraison B2C existe')
    t(/const delivery = await deliverPassAccessEmail/.test(WORKER_SRC), 'SRC : fulfillPaidPayment B2C appelle la livraison')
    t(/mollie_b2c_access_/.test(WORKER_SRC), 'SRC : marqueur d idempotence B2C present')
    t(/expires_at_iso/.test(WORKER_SRC), 'SRC : l expiration durable est conservee')
    t(/if\(oneOff\)\{[^}]*sg_premium_pass_end/.test(WORKER_SRC) && !/if\(oneOff\)\{[^}]*sg_premium"/.test(WORKER_SRC),
      'SRC : la branche pass one-time ne pose pas de flag permanent')
  }

  console.log(`\nB2C_CUSTOMER_SPACE_TESTS PASS (${n} assertions)`)
}

main().catch((error) => { console.error(error); process.exit(1) })
