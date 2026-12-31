#!/usr/bin/env node
'use strict'
/**
 * mollie-postpay-email.test.cjs - MISSION SARG-POSTPAY-EMAIL-20261215-01
 *
 * DECISION FONDATEUR (2026-12-15) : « ne mets pas d'email en inbound, juste le
 * paiement, on les contacte apres par mail ». Le paywall ne demande plus
 * l'email AVANT le paiement ; il est demande APRES, sur la page de retour.
 *
 * CONTRAINTE DURE : ne JAMAIS encaisser sans un moyen de livrer l'acces.
 *   - P0 (2026-12-31) : le grant est cree immediatement AU PAIEMENT, email
 *     vide si inconnu, rattache ensuite sur la page de retour (jamais de
 *     paid_no_grant : onglet ferme apres paiement = acces conserve) ;
 *   - l'email n'est jamais une preuve de paiement (statut relu chez Mollie) ;
 *   - idempotence : un paiement = un grant, un email = au plus un envoi ;
 *   - jamais de reattribution d'un paiement deja rattache a une autre adresse.
 *
 * Aucun paiement reel : toutes les reponses sortantes sont mockees.
 */

const assert = require('node:assert/strict')
const path = require('node:path')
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

const WORKER_PATH = path.join(__dirname, '..', '..', 'workers', 'sg-payments', 'index.js')
const HOST = 'sargasses-martinique.com'
const CUSTOMER_EMAIL = 'voyageur+postpay@example.com'

function paidPass(overrides = {}) {
  return {
    id: 'tr_PostPay001',
    mode: 'live',
    status: 'paid',
    paidAt: '2026-12-15T10:00:00.000Z',
    amount: { value: '14.99', currency: 'EUR' },
    metadata: { pass: 'p30', days: 30 },
    ...overrides,
  }
}

function buildBackend(state = {}) {
  const payments = state.payments || {}
  const grants = state.grants || []
  const rpcCalls = state.rpcCalls || []
  const emails = state.emails || []
  const molliePatches = state.molliePatches || []
  const created = state.created || []

  const backend = installFetch(({ url, method, body }) => {
    if (url === 'https://api.mollie.com/v2/payments' && method === 'POST') {
      const payload = JSON.parse(body || '{}')
      created.push(payload)
      return jsonResponse({ id: 'tr_CreatedPostPay', _links: { checkout: { href: 'https://www.mollie.com/checkout/test/1' } } }, 201)
    }
    if (url.startsWith('https://api.mollie.com/v2/payments/')) {
      const id = url.slice('https://api.mollie.com/v2/payments/'.length).split(/[?/]/)[0]
      const payment = payments[id] || { id, status: 'open' }
      if (method === 'PATCH') {
        const patch = JSON.parse(body || '{}')
        molliePatches.push({ id, patch })
        if (patch.metadata) payment.metadata = { ...(payment.metadata || {}), ...patch.metadata }
      }
      return jsonResponse(payment)
    }
    if (url === 'https://supabase.test/rest/v1/rpc/sg_upsert_payment_grant') {
      const args = JSON.parse(body || '{}')
      rpcCalls.push(args)
      // Meme contrat que la RPC live : ON CONFLICT (payment_id) DO NOTHING.
      if (!grants.some((g) => g.payment_id === args.p_payment_id)) {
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
      }
      return new Response(null, { status: 204 })
    }
    if (url.startsWith('https://supabase.test/rest/v1/payment_grants')) {
      const qs = new URLSearchParams(url.slice(url.indexOf('?') + 1))
      const pid = String(qs.get('payment_id') || '').replace(/^eq\./, '')
      const emailFilter = String(qs.get('email') || '').replace(/^eq\./, '').toLowerCase()
      if (method === 'GET') {
        return jsonResponse(grants.filter((g) =>
          (!pid || g.payment_id === pid) &&
          (!emailFilter || String(g.email || '').toLowerCase() === emailFilter)))
      }
      if (method === 'PATCH') {
        const row = JSON.parse(body || '{}')
        const updated = []
        for (const g of grants) {
          if (pid && g.payment_id !== pid) continue
          // Filtre "email vide uniquement" seulement quand le patch vise l'email.
          if ('email' in row && g.email != null && g.email !== '') continue
          if ('email' in row) g.email = row.email
          if ('expires_at' in row) g.expires_at = row.expires_at
          if ('metadata' in row) g.metadata = row.metadata
          updated.push(g)
        }
        return jsonResponse(updated)
      }
      return jsonResponse([])
    }
    if (url.startsWith('https://supabase.test/rest/v1/analytics_events')) {
      return new Response(null, { status: 204 })
    }
    if (url.includes('/api/copernicus/sargassum.json')) {
      const ts = state.freshnessTs || new Date().toISOString()
      return jsonResponse({ erddapTimestamp: ts, updatedAt: ts })
    }
    if (url.includes('/send-email.php')) {
      emails.push(JSON.parse(body || '{}'))
      return jsonResponse({ success: true })
    }
    return jsonResponse({ error: 'unmocked ' + url }, 404)
  })
  return { backend, grants, rpcCalls, emails, molliePatches, created }
}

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

async function returnPage(worker, env, ref, options = {}) {
  const init = options.post
    ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email: options.email || '' }).toString(),
    }
    : {}
  const res = await worker.fetch(
    new Request(`https://${HOST}/api/mollie-return?ref=${encodeURIComponent(ref)}`, init),
    env,
    ctxStub()
  )
  return { status: res.status, html: await res.text() }
}

const webhookBody = (eventId, entityId) => JSON.stringify({
  resource: 'payment', id: eventId, type: 'payment.paid', entityId
})

async function main() {
  const { default: worker } = await import(pathToFileURL(WORKER_PATH).href)

  // ── T1 : creation SANS email ─────────────────────────────────────────────
  {
    const state = {}
    const { backend, created } = buildBackend(state)
    const { env, kv } = createEnv()
    const out = await callMollie(worker, env, {
      action: 'create_payment', pass: 'p30', cents: 1499, cur: 'EUR',
    })
    backend.restore()
    eq(out.status, 200, 'T1 creation sans email : 200')
    eq(created.length, 1, 'T1 creation sans email : un paiement Mollie')
    t(!('email' in (created[0].metadata || {})), 'T1 metadata Mollie sans email')
    t([...kv.store.keys()].some((k) => k.startsWith('mol_return_')), 'T1 reference de retour serveur posee en KV')
  }

  // ── T2 : webhook paye SANS email -> grant immediat (email vide) ─────────
  {
    const payment = paidPass()
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails, grants } = buildBackend(state)
    const { env, kv } = createEnv()
    const res = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_postpay_1', payment.id) }), env)
    backend.restore()
    eq(res.status, 200, 'T2 webhook paye sans email : 200 (pas de rejeu en boucle)')
    eq(res.json && res.json.granted, true, 'T2 webhook paye sans email : droit accorde des le paiement')
    eq(rpcCalls.length, 1, 'T2 webhook paye sans email : UN grant durable cree immediatement')
    eq(rpcCalls[0].p_email, '', 'T2 webhook paye sans email : email vide (rattache ensuite)')
    eq(grants.length, 1, 'T2 webhook paye sans email : une ligne durable')
    eq(emails.length, 0, 'T2 webhook paye sans email : AUCUN email d acces (pas d adresse)')
    t(kv.has(`mol_b2c_pass_${payment.id}`), 'T2 webhook paye sans email : marqueur de pass pose')
    t(kv.has('mollie_evt_postpay_1'), 'T2 webhook paye sans email : evenement marque traite')
  }

  // ── T3 : page de retour SANS email -> formulaire, aucun grant ────────────
  {
    const payment = paidPass({ id: 'tr_PostPay002' })
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails } = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_form', JSON.stringify({ paymentId: payment.id }))
    const out = await returnPage(worker, env, 'ref_form')
    backend.restore()
    eq(out.status, 200, 'T3 retour sans email : 200')
    t(out.html.includes('name="email"'), 'T3 retour sans email : champ email present')
    t(out.html.includes('method="post"'), 'T3 retour sans email : formulaire POST')
    t(out.html.includes('Où t&#39;envoyer ton accès ?') || out.html.includes("Où t'envoyer ton accès ?"), 'T3 retour sans email : question de livraison affichee')
    eq(rpcCalls.length, 0, 'T3 retour sans email : AUCUN grant (le seul retour navigateur ne vaut rien)')
    eq(emails.length, 0, 'T3 retour sans email : AUCUN email')
  }

  // ── T4 : email invalide -> rien ──────────────────────────────────────────
  {
    const payment = paidPass({ id: 'tr_PostPay003' })
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails } = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_bad', JSON.stringify({ paymentId: payment.id }))
    const out = await returnPage(worker, env, 'ref_bad', { post: true, email: 'pas-un-email' })
    backend.restore()
    t(out.html.includes('Cet email ne semble pas valide'), 'T4 email invalide : message honnete')
    eq(rpcCalls.length, 0, 'T4 email invalide : aucun grant')
    eq(emails.length, 0, 'T4 email invalide : aucun email')
  }

  // ── T5 : email fourni APRES paiement -> grant unique + email ─────────────
  {
    const payment = paidPass({ id: 'tr_PostPay004' })
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails, molliePatches, grants } = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_ok', JSON.stringify({ paymentId: payment.id }))
    const out = await returnPage(worker, env, 'ref_ok', { post: true, email: CUSTOMER_EMAIL })
    eq(out.status, 200, 'T5 email post-paiement : 200')
    eq(rpcCalls.length, 1, 'T5 email post-paiement : UN grant durable')
    eq(rpcCalls[0].p_email, CUSTOMER_EMAIL, 'T5 email post-paiement : le grant porte l email saisi')
    eq(rpcCalls[0].p_pass, 'p30', 'T5 email post-paiement : le pass vient du paiement Mollie')
    eq(grants.length, 1, 'T5 email post-paiement : une seule ligne de grant')
    eq(emails.length, 1, 'T5 email post-paiement : UN email de livraison')
    eq(emails[0].to, CUSTOMER_EMAIL, 'T5 email post-paiement : email adresse au client')
    eq(molliePatches.length, 1, 'T5 email post-paiement : metadata Mollie tracee (best-effort)')
    eq(molliePatches[0].patch.metadata.email, CUSTOMER_EMAIL, 'T5 email post-paiement : metadata = email du grant')
    t(out.html.includes('isGranted=true'), 'T5 email post-paiement : page succes (isGranted=true)')
    t(out.html.includes('oneOff=true'), 'T5 email post-paiement : pass time-boxe')
    t(!out.html.includes('name="email"'), 'T5 email post-paiement : le formulaire disparait')
    backend.restore()
  }

  // ── T6 : rejeu meme email -> aucun doublon ; autre email -> refuse ──────
  {
    const payment = paidPass({ id: 'tr_PostPay005' })
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails, grants } = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_replay', JSON.stringify({ paymentId: payment.id }))
    await returnPage(worker, env, 'ref_replay', { post: true, email: CUSTOMER_EMAIL })
    const replay = await returnPage(worker, env, 'ref_replay', { post: true, email: CUSTOMER_EMAIL })
    eq(rpcCalls.length, 1, 'T6 rejeu meme email : aucun second grant')
    eq(emails.length, 1, 'T6 rejeu meme email : aucun second email')
    t(replay.html.includes('isGranted=true'), 'T6 rejeu meme email : succes idempotent')

    const hijack = await returnPage(worker, env, 'ref_replay', { post: true, email: 'pirate@example.com' })
    t(hijack.html.includes('déjà rattaché') || hijack.html.includes('already linked'), 'T6 autre email : reattribution refusee')
    eq(rpcCalls.length, 1, 'T6 autre email : aucun second grant')
    eq(emails.length, 1, 'T6 autre email : aucun email au pirate')
    eq(grants[0].email, CUSTOMER_EMAIL, 'T6 autre email : le proprietaire d origine est conserve')
    backend.restore()
  }

  // ── T7 : paiement NON paye -> le formulaire ne livre rien ────────────────
  {
    const payment = paidPass({ id: 'tr_PostPay006', status: 'open', paidAt: undefined })
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails } = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_open', JSON.stringify({ paymentId: payment.id }))
    const out = await returnPage(worker, env, 'ref_open', { post: true, email: CUSTOMER_EMAIL })
    backend.restore()
    eq(out.status, 200, 'T7 paiement non paye : page rendue')
    eq(rpcCalls.length, 0, 'T7 paiement non paye : aucun grant')
    eq(emails.length, 0, 'T7 paiement non paye : aucun email')
    t(!out.html.includes('isGranted=true'), 'T7 paiement non paye : jamais de succes invente')
  }

  // ── T8 : payment_status retrouve le grant par email apres claim ────────
  {
    const payment = paidPass({ id: 'tr_PostPay007', metadata: { pass: 'p30', days: 30, email: CUSTOMER_EMAIL } })
    const state = { payments: { [payment.id]: payment } }
    const { backend } = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_status', JSON.stringify({ paymentId: payment.id }))
    await returnPage(worker, env, 'ref_status', { post: true, email: CUSTOMER_EMAIL })
    const st = await callMollie(worker, env, { action: 'payment_status', paymentId: payment.id, email: CUSTOMER_EMAIL })
    const rec = await callMollie(worker, env, { action: 'verify_subscription', email: CUSTOMER_EMAIL })
    const recMiss = await callMollie(worker, env, { action: 'verify_subscription', email: 'autre@example.com' })
    backend.restore()
    eq(st.json && st.json.paid, true, 'T8 payment_status : paid=true')
    eq(st.json && st.json.granted, true, 'T8 payment_status : granted=true')
    t(Number(st.json && st.json.passEnd) > Date.now(), 'T8 payment_status : passEnd durable futur')
    eq(rec.json && rec.json.active, true, 'T8 recuperation par email : le pass est retrouve')
    eq(recMiss.json && recMiss.json.active, false, 'T8 recuperation par email : aucun acces invente pour un autre email')
  }

  // ── T9 : regression - email fourni a la creation (wallet/legacy) ────────
  {
    const payment = paidPass({ id: 'tr_PostPay008', metadata: { pass: 'p30', days: 30, email: 'wallet@example.com' } })
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails } = buildBackend(state)
    const { env } = createEnv()
    const res = await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_postpay_legacy', payment.id) }), env)
    backend.restore()
    eq(res.status, 200, 'T9 regression email connu : webhook 200')
    eq(res.json && res.json.granted, true, 'T9 regression email connu : droit accorde')
    eq(rpcCalls.length, 1, 'T9 regression email connu : un grant')
    eq(emails.length, 1, 'T9 regression email connu : un email')
  }

  // ── T10 : webhook sans email PUIS claim -> email rattache, acces livre ───
  {
    const payment = paidPass({ id: 'tr_PostPay009' })
    const state = { payments: { [payment.id]: payment } }
    const { backend, rpcCalls, emails, grants } = buildBackend(state)
    const { env, kv } = createEnv()
    await kv.namespace.put('mol_return_ref_claim', JSON.stringify({ paymentId: payment.id }))
    await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_postpay_009', payment.id) }), env)
    eq(grants.length, 1, 'T10 webhook sans email : grant cree')
    eq(grants[0].email, '', 'T10 webhook sans email : email vide avant claim')
    const out = await returnPage(worker, env, 'ref_claim', { post: true, email: CUSTOMER_EMAIL })
    backend.restore()
    eq(rpcCalls.length, 1, 'T10 claim apres webhook : aucun second grant')
    eq(grants[0].email, CUSTOMER_EMAIL, 'T10 claim : email rattache a la ligne durable')
    eq(emails.length, 1, 'T10 claim : UN email de livraison')
    eq(emails[0].to, CUSTOMER_EMAIL, 'T10 claim : email adresse au client')
    t(out.html.includes('isGranted=true'), 'T10 claim : page succes')
  }

  // ── T11 : grant en panne satellite -> extension unique a la reprise ───────
  {
    const t0 = Date.now()
    const payment = paidPass({ id: 'tr_PostPay010', metadata: { pass: 'p30', days: 30, email: 'wallet@example.com' } })
    const state = {
      payments: { [payment.id]: payment },
      freshnessTs: new Date(t0 - 2 * 86400000).toISOString(),
    }
    const { backend, rpcCalls, grants } = buildBackend(state)
    const { env } = createEnv()
    env.FRESHNESS_URL = 'https://sargasses-martinique.com/api/copernicus/sargassum.json?sc=stale'
    await runWebhook(worker, mkWebhookRequest({ body: webhookBody('evt_postpay_010', payment.id) }), env)
    eq(rpcCalls.length, 1, 'T11 grant en panne : un grant durable')
    const initialExp = Date.parse(rpcCalls[0].p_expires_at)
    t(Number.isFinite(initialExp) && initialExp > t0 + 31 * 86400000, 'T11 grant en panne : compensation initiale de l age stale (~+2 j)')
    t(rpcCalls[0].p_metadata && rpcCalls[0].p_metadata.stale_at_grant, 'T11 grant en panne : stale_at_grant trace en metadata')
    // Reprise : mesure fraiche "3 j apres le paiement" (horodatage grille).
    state.freshnessTs = new Date(t0 + 3 * 86400000).toISOString()
    env.FRESHNESS_URL = 'https://sargasses-martinique.com/api/copernicus/sargassum.json?sc=fresh'
    const st = await callMollie(worker, env, { action: 'payment_status', paymentId: payment.id, email: 'wallet@example.com' })
    eq(st.json && st.json.granted, true, 'T11 reprise : payment_status granted')
    const ext = Number(st.json && st.json.passEnd)
    t(Number.isFinite(ext) && ext > initialExp + 12 * 3600000, 'T11 reprise : expiration prolongee au-dela de la compensation initiale (~+1 j)')
    t(grants[0].metadata && grants[0].metadata.stale_extended_at, 'T11 reprise : extension tracee une seule fois')
    const st2 = await callMollie(worker, env, { action: 'payment_status', paymentId: payment.id, email: 'wallet@example.com' })
    backend.restore()
    eq(Number(st2.json && st2.json.passEnd), ext, 'T11 reprise : second controle idempotent (aucune double extension)')
  }

  console.log(`\nMOLLIE_POSTPAY_EMAIL_TESTS PASS (${n} assertions)`)
}

main().catch((error) => { console.error(error); process.exit(1) })
