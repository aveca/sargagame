#!/usr/bin/env node
'use strict'
/**
 * mollie-return-conversion-cta.test.cjs — audit conversion B2C (2027-01-01)
 *
 * DEFAUT PROUVE : le checkout Mollie heberge renvoie sur
 * `/api/mollie-return?ref=…` (workers/sg-payments), une page HTML qui
 * n'emet AUCUN evenement analytics. Le `track("sg_conversion")` du client
 * n'existe que dans la SPA, sous `?mollie_return=1` — parametre que le
 * worker ne posait JAMAIS dans l'URL de retour. Mesure reelle :
 * 12 sg_checkout_started / 30 j, 0 sg_conversion.
 *
 * Correctif : le CTA « Retour au site » d'un paiement B2C pointe desormais
 * vers `https://<host>/?mollie_return=1` → le handler SPA existant
 * (payment_status + track sg_conversion + anti-replay sg_mollie_done_<id>)
 * s'execute sur le VRAI chemin de production.
 *
 * Ce test verrouille :
 *   T1. Pass B2C paye -> CTA retour = `/?mollie_return=1`.
 *   T2. Abonnement B2C (monthly) -> CTA retour = `/?mollie_return=1`.
 *   T3. Paiement B2B Pro -> CTA retour = home NUE (pas de premium B2C
 *       a restaurer via le handler SPA).
 *   T4. Paiement sans SKU identifiable -> home nue (conservateur).
 *   T5. Paiement B2C non finalise -> `/?mollie_return=1` quand meme : la
 *       SPA reboucle alors sur ?payment_failed=1 (boucle de recuperation).
 *   T6. Garde-fou source : le handler SPA emet bien sg_conversion sur
 *       paid+granted (le lien corrigé pointe vers CE handler).
 *
 * Aucun paiement reel : fetch integralement mocke (harnais partage).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const {
  createEnv,
  jsonResponse,
  installFetch,
} = require(path.join(__dirname, 'mollie-worker-harness.cjs'))

let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

const ROOT = path.resolve(__dirname, '..', '..')
const WORKER_PATH = path.join(ROOT, 'workers', 'sg-payments', 'index.js')
const HOST = 'sargasses-martinique.com'

function b2cPassPayment(overrides = {}) {
  return {
    id: 'tr_ConvPass1',
    mode: 'live',
    status: 'paid',
    paidAt: '2027-01-01T10:00:00.000Z',
    amount: { value: '7.99', currency: 'EUR' },
    metadata: { email: 'voyageur@example.com', pass: 'trip7', days: 7 },
    ...overrides,
  }
}

function b2cSubPayment(overrides = {}) {
  return {
    id: 'tr_ConvSub01',
    mode: 'live',
    status: 'canceled',
    metadata: { email: 'voyageur@example.com', plan: 'monthly', pass: 'monthly' },
    ...overrides,
  }
}

function b2bPayment(overrides = {}) {
  return {
    id: 'tr_ConvB2b01',
    mode: 'live',
    status: 'canceled',
    metadata: { offer_kind: 'b2b_first', plan: 'pro_monthly', pass: 'pro_monthly', email: 'hotel@example.com', customerId: 'cst_1', interval: '1 month' },
    ...overrides,
  }
}

function unknownSkuPayment(overrides = {}) {
  return {
    id: 'tr_ConvUnkn1',
    mode: 'live',
    status: 'canceled',
    metadata: { email: 'voyageur@example.com' },
    ...overrides,
  }
}

/** Backend minimal : Mollie GET payment + Supabase (grant B2C relu + email). */
function buildBackend(payments) {
  const grants = []
  return installFetch(({ url, method, body }) => {
    if (url.startsWith('https://api.mollie.com/v2/payments/')) {
      const id = url.slice('https://api.mollie.com/v2/payments/'.length).split(/[?/]/)[0]
      return jsonResponse(payments[id] || { id, status: 'open' })
    }
    if (url === 'https://supabase.test/rest/v1/rpc/sg_upsert_payment_grant') {
      const args = JSON.parse(body || '{}')
      grants.push({
        payment_id: args.p_payment_id,
        type: 'b2c_pass',
        pass: args.p_pass,
        email: args.p_email,
        currency: args.p_currency,
        expires_at: args.p_expires_at,
        metadata: args.p_metadata,
      })
      return new Response(null, { status: 204 })
    }
    if (url.startsWith('https://supabase.test/rest/v1/payment_grants')) {
      if (method === 'GET') {
        const qs = new URLSearchParams(url.slice(url.indexOf('?') + 1))
        const pid = String(qs.get('payment_id') || '').replace(/^eq\./, '')
        const rows = grants.filter((g) => !pid || g.payment_id === pid)
        return jsonResponse(rows)
      }
      return jsonResponse([], 200)
    }
    if (url.startsWith('https://supabase.test/rest/v1/analytics_events')) {
      return new Response(null, { status: 204 })
    }
    if (url.includes('/send-email.php')) {
      return jsonResponse({ success: true })
    }
    return jsonResponse({ error: 'unmocked ' + url }, 404)
  })
}

async function renderReturn(worker, ref, env) {
  const res = await worker.fetch(
    new Request(`https://${HOST}/api/mollie-return?ref=${ref}`),
    env,
    { waitUntil() {} }
  )
  return { status: res.status, html: await res.text() }
}

async function main() {
  const { default: worker } = await import(pathToFileURL(WORKER_PATH).href)

  const pass = b2cPassPayment()
  const sub = b2cSubPayment()
  const b2b = b2bPayment()
  const unk = unknownSkuPayment()
  const payments = { [pass.id]: pass, [sub.id]: sub, [b2b.id]: b2b, [unk.id]: unk }
  const backend = buildBackend(payments)
  const { env, kv } = createEnv()
  for (const [ref, pid] of [
    ['ref_pass', pass.id],
    ['ref_sub', sub.id],
    ['ref_b2b', b2b.id],
    ['ref_unk', unk.id],
  ]) {
    await kv.namespace.put(`mol_return_${ref}`, JSON.stringify({ paymentId: pid }))
  }

  // T1 — pass B2C paye : le CTA retour mene a la SPA en mode mollie_return.
  {
    const { status, html } = await renderReturn(worker, 'ref_pass', env)
    t(status === 200, 'T1 page de retour 200')
    t(html.includes(`href="https://${HOST}/?mollie_return=1"`),
      'T1 pass B2C : CTA « Retour au site » = /?mollie_return=1')
    t(html.includes('Paiement confirmé'), 'T1 pass B2C paye : titre confirme')
  }

  // T2 — abonnement B2C (monthly/annual legacy) : meme traitement.
  {
    const { html } = await renderReturn(worker, 'ref_sub', env)
    t(html.includes(`href="https://${HOST}/?mollie_return=1"`),
      'T2 abonnement B2C : CTA = /?mollie_return=1')
  }

  // T3 — B2B Pro : home NUE, aucun parametre de retour B2C.
  {
    const { html } = await renderReturn(worker, 'ref_b2b', env)
    t(!html.includes('mollie_return'),
      'T3 B2B Pro : aucun mollie_return dans la page (home nue)')
    t(html.includes(`href="https://${HOST}/"`),
      'T3 B2B Pro : CTA = home nue')
  }

  // T4 — SKU non identifiable : conservateur, home nue.
  {
    const { html } = await renderReturn(worker, 'ref_unk', env)
    t(!html.includes('mollie_return'),
      'T4 SKU inconnu : aucun mollie_return (home nue)')
  }

  // T5 — B2C non finalise : mollie_return quand meme (reboucle ?payment_failed).
  {
    const { html } = await renderReturn(worker, 'ref_sub', env)
    t(html.includes('mollie_return=1'),
      'T5 B2C non finalise : le lien de retour reste /?mollie_return=1')
  }

  // T6 — garde-fou source : le handler SPA cible par le lien emet
  // sg_conversion sur paid+granted (sinon le correctif est inerte).
  {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')
    const start = src.indexOf('Retour 3DS Mollie (?mollie_return=1)')
    t(start > 0, 'T6 SRC : handler ?mollie_return=1 present dans la SPA')
    const block = src.slice(start, start + 9000)
    t(block.includes('get("mollie_return")!=="1"'), 'T6 SRC : le handler exige mollie_return=1')
    t(/track\("sg_conversion"/.test(block), 'T6 SRC : le handler emet sg_conversion')
    t(block.includes('sg_mollie_done_'), 'T6 SRC : anti-replay conserve')
  }

  backend.restore()
  console.log(`\nMOLLIE_RETURN_CONVERSION_CTA_TESTS PASS (${n} assertions)`)
}

main().catch((error) => { console.error(error); process.exit(1) })
