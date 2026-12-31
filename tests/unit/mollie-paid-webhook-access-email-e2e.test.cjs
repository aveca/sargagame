'use strict'
/**
 * mollie-paid-webhook-access-email-e2e.test.cjs
 *
 * PREUVE SANS ARGENT REEL du bout-en-bout paiement -> cle (B2C Mollie) :
 * webhook `payment.paid` signe -> relecture autoritaire Mollie (mockee) ->
 * validation -> grant durable Supabase (RPC mockee, contrat exact) ->
 * relecture de verification -> email d'acces (fournisseur mocke) ->
 * lien `?premium_email=` -> `verify_subscription` actif.
 *
 * Zero reseau production : `globalThis.fetch` est intercepte et tout hote
 * non explicitement simule fait ECHOUER le test. Aucun secret reel, aucun
 * paiement reel, aucune ecriture reelle. Les fixtures portent
 * `mode:"live"` parce que le code refuse (a raison) de livrer un paiement
 * `mode:"test"` : c'est une simulation locale du chemin live, pas une vente.
 *
 * Configuration simulee = bindings live constates le 2026-12-19 (noms
 * seulement, via l'API Cloudflare en lecture) : MOLLIE_API_KEY,
 * MOLLIE_PROFILE_ID, MOLLIE_WEBHOOK_SECRET, RESEND_API_KEY,
 * SUPABASE_SERVICE_KEY, SUPABASE_URL, TRANSIENTS. NAMECHEAP_MAIL_TOKEN,
 * SENDPULSE_* et BREVO_API_KEY sont ABSENTS : la chaine email tombe donc
 * jusqu'a Resend, seul fournisseur effectif.
 *
 * Execution dans le repo :  node tests/unit/mollie-paid-webhook-access-email-e2e.test.cjs
 * Execution hors repo :     SG_WORKER_PATH=<worker.js> SG_HARNESS_PATH=<harness.cjs> node <ce fichier>
 */
const assert = require('node:assert')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const WORKER_PATH = process.env.SG_WORKER_PATH
  ? path.resolve(process.env.SG_WORKER_PATH)
  : path.join(__dirname, '..', '..', 'workers', 'sg-payments', 'index.js')
const HARNESS_PATH = process.env.SG_HARNESS_PATH
  ? path.resolve(process.env.SG_HARNESS_PATH)
  : path.join(__dirname, 'mollie-worker-harness.cjs')
const { createEnv, jsonResponse, installFetch, hmacHex, WEBHOOK_SECRET } = require(HARNESS_PATH)

let assertions = 0
const results = []
function check(cond, label) {
  assertions++
  assert.ok(cond, label)
}
function scenario(name) { results.push(name); console.log('PASS  ' + name) }

/** Etat simule complet : paiements Mollie, lignes payment_grants, emails. */
function makeWorld({ payments = [], envOverrides = {}, withoutResend = false, rpcFails = false } = {}) {
  const { env, kv } = createEnv({
    withoutNamecheap: true, // binding absent en live (constate 2026-12-19)
    env: {
      MOLLIE_API_KEY: 'live_fixture_not_a_real_key',
      MOLLIE_PROFILE_ID: 'pfl_fixture',
      SUPABASE_URL: 'https://supabase.test',
      ...(withoutResend ? {} : { RESEND_API_KEY: 're_fixture_not_a_real_key' }),
      ...envOverrides
    }
  })
  const state = {
    payments: new Map(payments.map((p) => [p.id, JSON.parse(JSON.stringify(p))])),
    grants: new Map(), // payment_id -> ligne payment_grants simulee
    emails: [],        // appels acceptes par le faux Resend
    rpcCalls: [],
    rpcFails
  }
  const fetchMock = installFetch(({ url, method, body }) => {
    const u = new URL(url)
    // --- API Mollie simulee ---
    if (u.hostname === 'api.mollie.com') {
      const m = u.pathname.match(/^\/v2\/payments\/(tr_[A-Za-z0-9_]+)$/)
      if (m && method === 'GET') {
        const p = state.payments.get(m[1])
        return p ? jsonResponse(p) : jsonResponse({ title: 'Not Found' }, 404)
      }
      if (m && method === 'PATCH') {
        const p = state.payments.get(m[1])
        if (!p) return jsonResponse({ title: 'Not Found' }, 404)
        p.metadata = JSON.parse(body).metadata
        return jsonResponse(p)
      }
      throw new Error('Appel Mollie non simule: ' + method + ' ' + url)
    }
    // --- Supabase simule (contrat PostgREST du worker) ---
    if (u.hostname === 'supabase.test') {
      if (method === 'POST' && u.pathname === '/rest/v1/rpc/sg_upsert_payment_grant') {
        const args = JSON.parse(body)
        state.rpcCalls.push(args)
        if (state.rpcFails) return new Response('rpc down (fixture)', { status: 503 })
        // ON CONFLICT (payment_id) DO NOTHING
        if (!state.grants.has(args.p_payment_id)) {
          state.grants.set(args.p_payment_id, {
            payment_id: args.p_payment_id, type: 'b2c_pass', pass: args.p_pass,
            email: args.p_email, currency: args.p_currency,
            expires_at: args.p_expires_at, granted_at: args.p_granted_at,
            metadata: args.p_metadata
          })
        }
        return new Response(null, { status: 204 })
      }
      if (u.pathname === '/rest/v1/payment_grants' && method === 'GET') {
        let rows = [...state.grants.values()]
        const pid = u.searchParams.get('payment_id')
        const email = u.searchParams.get('email')
        const type = u.searchParams.get('type')
        if (pid && pid.startsWith('eq.')) rows = rows.filter((r) => r.payment_id === pid.slice(3))
        if (email && email.startsWith('eq.')) rows = rows.filter((r) => r.email === email.slice(3))
        if (type && type.startsWith('eq.')) rows = rows.filter((r) => r.type === type.slice(3))
        if ((u.searchParams.get('expires_at') || '') === 'gt.now()') {
          rows = rows.filter((r) => Date.parse(r.expires_at) > Date.now())
        }
        return jsonResponse(rows)
      }
      if (u.pathname === '/rest/v1/payment_grants' && method === 'PATCH') {
        const pid = (u.searchParams.get('payment_id') || '').replace(/^eq\./, '')
        const row = state.grants.get(pid)
        if (row && !row.email) row.email = JSON.parse(body).email
        return jsonResponse(row ? [row] : [])
      }
      throw new Error('Appel Supabase non simule: ' + method + ' ' + url)
    }
    // --- Resend simule : seul fournisseur email configure ---
    if (u.hostname === 'api.resend.com' && method === 'POST') {
      state.emails.push(JSON.parse(body))
      return jsonResponse({ id: 'email_fixture_' + state.emails.length })
    }
    // Tout autre hote = tentative de reseau reel : le test doit casser.
    throw new Error('HOTE NON SIMULE (reseau reel interdit dans ce test): ' + url)
  })
  return { env, kv, state, fetchMock }
}

function paidPayment(overrides = {}) {
  return {
    id: 'tr_fixture0001', mode: 'live', status: 'paid',
    paidAt: new Date().toISOString(), createdAt: new Date().toISOString(),
    amount: { value: '7.99', currency: 'EUR' },
    metadata: { pass: 'trip7', days: 7, email: 'acheteuse+test@example.com' },
    ...overrides
  }
}

function webhookRequest(host, paymentId, eventId, { secret = WEBHOOK_SECRET, badSig = false } = {}) {
  const body = JSON.stringify({ resource: 'event', id: eventId, type: 'payment.paid', entityId: paymentId })
  const sig = badSig ? 'sha256=' + '0'.repeat(64) : 'sha256=' + hmacHex(secret, body)
  return new Request(`https://${host}/api/mollie-webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Mollie-Signature': sig },
    body
  })
}

const CTX = { waitUntil(p) { Promise.resolve(p).catch(() => {}) } }
async function call(worker, request, env) {
  const res = await worker.fetch(request, env, CTX)
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch (_) { /* page HTML */ }
  return { status: res.status, json, text }
}

async function main() {
  const worker = (await import(pathToFileURL(WORKER_PATH).href)).default
  check(worker && typeof worker.fetch === 'function', 'worker importable')

  // ------------------------------------------------------------------
  // 1. Martinique FR, trip7 7,99 EUR, email dans les metadata :
  //    webhook paid -> grant RPC -> verification -> email Resend -> acces.
  // ------------------------------------------------------------------
  {
    const payment = paidPayment()
    const w = makeWorld({ payments: [payment] })
    try {
      const r = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_fixture1'), w.env)
      check(r.status === 200 && r.json.granted === true && r.json.kind === 'b2c_pass', 'webhook FR: 200 granted b2c_pass')
      check(w.state.rpcCalls.length === 1, 'RPC grant appelee une fois')
      const args = w.state.rpcCalls[0]
      check(args.p_payment_id === payment.id && args.p_pass === 'trip7' &&
        args.p_email === 'acheteuse+test@example.com' && args.p_currency === 'EUR',
        'RPC: payment/pass/email/currency exacts')
      const days = (Date.parse(args.p_expires_at) - Date.parse(args.p_granted_at)) / 86400000
      check(Math.abs(days - 7) < 0.01, 'RPC: expiration = granted + 7 jours')
      check(w.state.grants.size === 1, 'ligne payment_grants simulee creee')
      // Ordre : grant durable AVANT marqueur KV et AVANT email.
      const rpcSeq = w.fetchMock.calls.find((c) => c.url.includes('/rpc/sg_upsert_payment_grant')).seq
      const verifySeq = w.fetchMock.calls.find((c) => c.method === 'GET' && c.url.includes('/payment_grants')).seq
      const kvMarker = w.kv.calls.find((c) => c.op === 'put' && c.key === 'mol_b2c_pass_' + payment.id)
      const emailSeq = w.fetchMock.calls.find((c) => c.url.includes('api.resend.com')).seq
      check(rpcSeq < verifySeq && verifySeq < kvMarker.seq, 'ordre: RPC -> relecture verification -> marqueur KV')
      check(kvMarker.seq < emailSeq, 'ordre: grant durable avant email d acces')
      check(w.state.emails.length === 1, 'un seul email envoye')
      const mail = w.state.emails[0]
      check(mail.from === 'SargaGame <noreply@sargasses-martinique.com>', 'email FR: expediteur domaine verifie Martinique')
      check(mail.reply_to === 'alerte@sargasses-martinique.com', 'email FR: reply-to support Martinique')
      check(mail.to[0] === 'acheteuse+test@example.com', 'email FR: destinataire = acheteuse')
      check(mail.subject === 'Sargasses - ton accès est actif', 'email FR: sujet francais')
      check(mail.html.includes('pass de 7 jours'), 'email FR: duree du pass')
      check(mail.html.includes('https://sargasses-martinique.com/?premium_email=acheteuse%2Btest%40example.com'),
        'email FR: lien un-clic ?premium_email= encode')
      check(mail.html.includes('https://sargasses-martinique.com/?restore=1'), 'email FR: lien de recuperation')
      check(w.kv.store.get('mollie_b2c_access_' + payment.id) === 'sent', 'marqueur anti-doublon email = sent')
      check(w.kv.store.has('mollie_event_fixture1'), 'marqueur idempotence webhook pose')
      const hosts = [...new Set(w.fetchMock.calls.map((c) => new URL(c.url).hostname))].sort()
      check(JSON.stringify(hosts) === JSON.stringify(['api.mollie.com', 'api.resend.com', 'sargasses-martinique.com', 'supabase.test']),
        'zero reseau production: seuls hotes simules contactes (' + hosts.join(', ') + ')')

      // Le lien de l email active reellement l acces (verify_subscription).
      const verify = await call(worker, new Request('https://sargasses-martinique.com/api/mollie.php', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'verify_subscription', email: 'acheteuse+test@example.com' })
      }), w.env)
      check(verify.json.active === true && verify.json.kind === 'pass' && verify.json.pass === 'trip7',
        'verify_subscription: acces actif via l email du lien')
      check(verify.json.passEnd > Date.now(), 'verify_subscription: passEnd futur')

      // 2. Rejeu du MEME webhook : duplicate, ni 2e grant ni 2e email.
      const replay = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_fixture1'), w.env)
      check(replay.status === 200 && replay.json.duplicate === true, 'rejeu webhook: duplicate=true')
      check(w.state.rpcCalls.length === 1 && w.state.emails.length === 1, 'rejeu: aucun doublon grant/email')
      scenario('FR Martinique trip7: webhook paid -> grant verifie -> email Resend FR + lien premium_email -> acces actif; rejeu idempotent')
    } finally { w.fetchMock.restore() }
  }

  // ------------------------------------------------------------------
  // 3. Langues par domaine : Tulum ES (USD), Miami EN (USD), Cancun ES.
  // ------------------------------------------------------------------
  for (const [host, subject, needle] of [
    ['sargazotulum.com', 'Sargazo - tu acceso esta activo', 'pase de 7 días'],
    ['sargassummiami.com', 'Sargassum - your access is active', '7-day pass'],
    ['sargassumcancun.com', 'Sargazo - tu acceso esta activo', 'pase de 7 días'],
    ['sargassumpuntacana.com', 'Sargassum - your access is active', '7-day pass'],
    ['sargasses-guadeloupe.com', 'Sargasses - ton accès est actif', 'pass de 7 jours']
  ]) {
    const payment = paidPayment({
      id: 'tr_fixture_' + host.split('.')[0].replace(/-/g, ''),
      amount: host.endsWith('martinique.com') || host.includes('guadeloupe')
        ? { value: '7.99', currency: 'EUR' } : { value: '8.99', currency: 'USD' }
    })
    const w = makeWorld({ payments: [payment] })
    try {
      const r = await call(worker, webhookRequest(host, payment.id, 'event_' + payment.id), w.env)
      check(r.json.granted === true, host + ': granted')
      check(w.state.emails.length === 1, host + ': 1 email')
      const mail = w.state.emails[0]
      check(mail.from === 'SargaGame <noreply@sargasses-martinique.com>', host + ': expediteur domaine verifie Martinique (decision 2026-12-19)')
      check(mail.reply_to === 'alerte@sargasses-martinique.com', host + ': reply-to support Martinique')
      check(mail.subject === subject, host + ': sujet dans la langue du domaine')
      check(mail.html.includes(needle), host + ': corps dans la langue du domaine')
      check(mail.html.includes(`https://${host}/?premium_email=`), host + ': lien sur le domaine')
      scenario(host + ': email d acces dans la langue du domaine')
    } finally { w.fetchMock.restore() }
  }

  // ------------------------------------------------------------------
  // 4. Parcours reel actuel (email APRES paiement) : webhook sans email
  //    -> grant immediat (email vide, P0 2026-12-31); claim sur la page de
  //    retour -> email rattache + livraison; second claim autre email -> refuse.
  // ------------------------------------------------------------------
  {
    const payment = paidPayment({ id: 'tr_fixtureclaim', metadata: { pass: 'trip7', days: 7 } })
    const w = makeWorld({ payments: [payment] })
    try {
      await w.env.TRANSIENTS.put('mol_return_refclaim', JSON.stringify({ paymentId: payment.id }))
      const r = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_claim1'), w.env)
      check(r.status === 200 && r.json.granted === true,
        'sans email: webhook accorde le droit des le paiement (plus de paid_no_grant)')
      check(w.state.rpcCalls.length === 1 && w.state.emails.length === 0, 'sans email: UN grant durable (email vide), aucun email d acces')
      check(w.state.grants.get(payment.id).email === '', 'sans email: grant cree avec email vide, rattache ensuite')
      check(w.kv.store.has('mollie_event_claim1'), 'sans email: evenement marque traite')

      const claim = await call(worker, new Request('https://sargasses-martinique.com/api/mollie-return?ref=refclaim', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'email=' + encodeURIComponent('Retour@Example.com')
      }), w.env)
      check(claim.status === 200 && claim.text.includes('Paiement confirmé'), 'claim retour: page paiement confirme')
      check(claim.text.includes('sg_premium_pass_end'), 'claim retour: activation locale pass_end')
      check(w.state.grants.get(payment.id).email === 'retour@example.com', 'claim: grant cree pour l email saisi (normalise)')
      check(w.state.emails.length === 1 && w.state.emails[0].to[0] === 'retour@example.com', 'claim: email d acces envoye')
      check(w.state.payments.get(payment.id).metadata.email === 'retour@example.com', 'claim: metadata Mollie completee')

      const steal = await call(worker, new Request('https://sargasses-martinique.com/api/mollie-return?ref=refclaim', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'email=' + encodeURIComponent('autre@example.com')
      }), w.env)
      check(steal.text.includes('déjà rattaché à une autre adresse'), 'claim autre email: refuse (proprietaire deja inscrit)')
      check(w.state.rpcCalls.length === 1 && w.state.emails.length === 1, 'claim autre email: aucun doublon')
      scenario('parcours actuel: webhook sans email -> grant immediat; claim retour -> email rattache + livraison; reattribution refusee')
    } finally { w.fetchMock.restore() }
  }

  // ------------------------------------------------------------------
  // 5. Rejets fail-closed : montant incoherent, email invalide + montant
  //    faux, paiement test, signature invalide, secret absent.
  // ------------------------------------------------------------------
  {
    const cases = [
      ['montant 1,00 EUR pour trip7', paidPayment({ id: 'tr_fixtureamt', amount: { value: '1.00', currency: 'EUR' } }), 409, 'amount_mismatch'],
      ['email invalide + montant faux', paidPayment({ id: 'tr_fixturemail', amount: { value: '1.00', currency: 'EUR' }, metadata: { pass: 'trip7', email: 'pas-un-email' } }), 409, 'invalid_email'],
      ['paiement mode test', paidPayment({ id: 'tr_fixturetest', mode: 'test' }), 200, 'not_live_mode'],
      ['paiement non paye (open)', paidPayment({ id: 'tr_fixtureopen', status: 'open', paidAt: null }), 409, 'not_paid']
    ]
    for (const [label, payment, status, reason] of cases) {
      const w = makeWorld({ payments: [payment] })
      try {
        const r = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_' + payment.id), w.env)
        check(r.status === status && r.json.granted !== true, label + ': refuse HTTP ' + status + ' recu ' + r.status + ' ' + JSON.stringify(r.json))
        check((r.json.reasons || []).includes(reason), label + ': raison ' + reason)
        check(w.state.rpcCalls.length === 0 && w.state.emails.length === 0 && w.state.grants.size === 0,
          label + ': aucun grant, aucun email')
        check(!w.kv.store.has('mollie_event_' + payment.id), label + ': aucun marqueur (rejouable)')
        scenario('rejet fail-closed: ' + label)
      } finally { w.fetchMock.restore() }
    }
    const payment = paidPayment({ id: 'tr_fixturesig' })
    const w = makeWorld({ payments: [payment] })
    try {
      const bad = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_sig', { badSig: true }), w.env)
      check(bad.status === 403 && w.state.grants.size === 0, 'signature invalide: 403, aucun grant')
      scenario('rejet fail-closed: signature HMAC invalide -> 403')
    } finally { w.fetchMock.restore() }
    const w2 = makeWorld({ payments: [payment], envOverrides: { MOLLIE_WEBHOOK_SECRET: '' } })
    try {
      const r = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_nosecret'), w2.env)
      check(r.status === 503 && r.json.error === 'webhook_unavailable' && w2.state.grants.size === 0,
        'secret webhook absent: 503 webhook_unavailable, aucun grant')
      scenario('secret MOLLIE_WEBHOOK_SECRET absent -> 503 (le risque silencieux est reel si le binding disparait)')
    } finally { w2.fetchMock.restore() }
  }

  // ------------------------------------------------------------------
  // 6. Panne Supabase RPC : webhook 500 rejouable, puis succes au rejeu.
  // ------------------------------------------------------------------
  {
    const payment = paidPayment({ id: 'tr_fixturerpc' })
    const w = makeWorld({ payments: [payment], rpcFails: true })
    try {
      const r1 = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_rpc'), w.env)
      check(r1.status === 500 && w.state.emails.length === 0 && w.state.grants.size === 0,
        'RPC en panne: 500, ni grant ni email')
      check(!w.kv.store.has('mollie_event_rpc') && !w.kv.store.has('mol_b2c_pass_' + payment.id),
        'RPC en panne: aucun marqueur pose avant le grant durable')
      w.state.rpcFails = false
      const r2 = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_rpc'), w.env)
      check(r2.status === 200 && r2.json.granted === true && w.state.emails.length === 1,
        'RPC retablie: rejeu du meme evenement -> grant + email')
      scenario('panne Supabase: 500 rejouable sans marqueur; rejeu -> grant + email')
    } finally { w.fetchMock.restore() }
  }

  // ------------------------------------------------------------------
  // 7. Email impossible (aucun fournisseur configure) : le grant tient,
  //    le marqueur email est libere, un nouvel evenement renvoie l email
  //    sans doubler le grant.
  // ------------------------------------------------------------------
  {
    const payment = paidPayment({ id: 'tr_fixturemail2' })
    const w = makeWorld({ payments: [payment], withoutResend: true })
    try {
      const r1 = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_mail_a'), w.env)
      check(r1.status === 200 && r1.json.granted === true, 'email impossible: grant quand meme accorde')
      check(w.state.grants.size === 1 && w.state.emails.length === 0, 'email impossible: grant oui, email non')
      check(!w.kv.store.has('mollie_b2c_access_' + payment.id), 'email impossible: marqueur email libere (renvoi possible)')
      w.env.RESEND_API_KEY = 're_fixture_not_a_real_key'
      const r2 = await call(worker, webhookRequest('sargasses-martinique.com', payment.id, 'event_mail_b'), w.env)
      check(r2.json.granted === true && w.state.emails.length === 1, 'nouvel evenement: email renvoye')
      check(w.state.rpcCalls.length === 1, 'nouvel evenement: grant non double (marqueur KV)')
      scenario('email en echec: grant conserve, marqueur libere, renvoi sans doublon de grant')
    } finally { w.fetchMock.restore() }
  }

  console.log('\nALL SCENARIOS PASSED — ' + results.length + ' scenarios, ' + assertions + ' assertions, zero reseau production, zero argent reel.')
}

main().catch((e) => { console.error('FAIL:', e && e.message); process.exit(1) })
