#!/usr/bin/env node
/**
 * MESURE (lecture seule, fetch mocké) du chemin Pro/B2B : les métadonnées
 * RÉELLES écrites par create_subscription (plan + pass) sont-elles honorées ?
 * Aucun paiement réel, aucune écriture réelle.
 */
const path = require('node:path')
const fs = require('node:fs')
const vm = require('node:vm')
const { pathToFileURL } = require('node:url')
const H = require(path.resolve(__dirname, '..', '..', 'tests', 'unit', 'mollie-worker-harness.cjs'))
const ROOT = path.resolve(__dirname, '..', '..')
const WORKER = path.join(ROOT, 'workers', 'sg-payments', 'index.js')

function proPayment(metadata) {
  return { id: 'tr_MOCK_PRO_1', mode: 'live', status: 'paid', paidAt: '2026-12-10T10:00:00.000Z', amount: { value: '79.00', currency: 'EUR' }, sequenceType: 'first', metadata }
}
function backend(payment) {
  const writes = [], emails = []
  const calls = H.installFetch(({ url, method, body }) => {
    if (url.startsWith('https://api.mollie.com/v2/payments/')) return H.jsonResponse(payment)
    if (url.includes('/v2/customers/') && url.endsWith('/subscriptions')) return H.jsonResponse({ id: 'sub_mock', status: 'active' })
    if (url.startsWith('https://supabase.test/rest/v1/payment_grants')) {
      if (method === 'GET') return H.jsonResponse([])
      if (method === 'POST') { const row = JSON.parse(body || '{}'); writes.push(row); return H.jsonResponse([row], 201) }
    }
    if (url.startsWith('https://supabase.test/rest/v1/analytics_events')) return new Response(null, { status: 204 })
    if (url.includes('/send-email.php')) { emails.push(JSON.parse(body || '{}')); return H.jsonResponse({ success: true }) }
    return H.jsonResponse({ error: 'unmocked ' + url }, 404)
  })
  return { calls, writes, emails }
}
function runReturnScript(html) {
  const m = /<script>([\s\S]*?)<\/script>/.exec(html)
  const store = new Map()
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  vm.runInNewContext(m[1], { localStorage, Date, JSON, String, Number, setInterval: () => 0, clearInterval: () => {}, fetch: () => Promise.resolve({ json: () => Promise.resolve({}) }), location: { reload() {} } })
  return Object.fromEntries(store)
}
const CASES = [
  { id: 'P-REAL  create_subscription réel (plan+pass, PAS offer_kind)', metadata: { email: 'hotel@example.com', plan: 'pro_monthly', pass: 'pro_monthly' }, amount: { value: '79.00', currency: 'EUR' } },
  { id: 'P-GATE  idem + offer_kind=b2b_first', metadata: { email: 'hotel@example.com', plan: 'pro_monthly', pass: 'pro_monthly', offer_kind: 'b2b_first' }, amount: { value: '79.00', currency: 'EUR' } },
  { id: 'P-LEGACY même sans pass (forme testée par p0-pro-access-delivery)', metadata: { email: 'hotel@example.com', plan: 'pro_monthly', source: 'b2b_espace_monthly', customerId: 'cst_1', interval: '1 month' }, amount: { value: '79.00', currency: 'EUR' } },
]
;(async () => {
  const { default: worker } = await import(pathToFileURL(WORKER).href)
  const out = []
  for (const c of CASES) {
    const payment = proPayment(c.metadata)
    if (c.amount) payment.amount = c.amount
    const { writes, emails } = backend(payment)
    const { env, kv } = H.createEnv()
    const res = await H.runWebhook(worker, H.mkWebhookRequest({ body: JSON.stringify({ resource: 'payment', id: 'evt_mock_' + c.id, type: 'payment.paid', entityId: payment.id }) }), env)
    await new Promise((r) => setTimeout(r, 60))
    // Page de retour (même paiement) : que pose-t-elle en localStorage ?
    await kv.namespace.put('mol_return_ref_' + c.id, JSON.stringify({ paymentId: payment.id }))
    const ret = await worker.fetch(new Request('https://sargasses-martinique.com/api/mollie-return?ref=ref_' + c.id), env, { waitUntil() {} })
    const html = await ret.text()
    const store = runReturnScript(html)
    out.push({ case: c.id, webhook: res, grantWrites: writes.length, emailsSent: emails.length, returnPage: { h1: (/<h1>([^<]+)<\/h1>/.exec(html) || [])[1], htmlPaid: (/var isPaid=(true|false)/.exec(html) || [])[1], htmlDays: (/var d=(\d+)/.exec(html) || [])[1], localStorage: store } })
  }
  console.log(JSON.stringify(out, null, 2))
})().catch((e) => { console.error(e); process.exit(1) })
