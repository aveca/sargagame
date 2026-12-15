#!/usr/bin/env node
'use strict'
/**
 * mollie-access-email-locale.test.cjs - langue des emails d'acces APRES paiement.
 *
 * DEFAUT REEL (verrouille par ce test) : `deliverPassAccessEmail` (pass B2C) et
 * `deliverProAccessEmail` (acces Pro B2B) derivaient la langue par
 * sous-chaines de domaine :
 *   domain.includes("miami") || domain.includes("puntacana") ? "en"
 *     : domain.includes("cancun") ? "es" : "fr"
 * Tulum (`sargazotulum.com`) n'apparait dans aucune liste : un client de
 * Tulum, region hispanophone de la flotte, recevait son email d'acces en
 * FRANCAIS juste apres avoir paye. La page de retour et la caisse, elles,
 * sont deja localisees par host (`checkoutLocaleForHost`) : l'email
 * contredisait la page et la langue du domaine.
 *
 * Contrat verrouille ici :
 *   - les SIX hosts de la flotte derivent fr/en/es selon `regions/*.json`
 *     (mq/gp => fr, florida/puntacana => en, rivieramaya/tulum => es) ;
 *   - Tulum => es pour le pass B2C ET pour l'acces Pro ;
 *   - la source est `checkoutLocaleForHost` (MEME table que la caisse), plus
 *     aucune liste de sous-chaines divergente dans les deux livraisons.
 *
 * Aucun paiement reel : fetch intercepte, fixtures explicites.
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
const eq = (a, b, label) => t(a === b, `${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`)

const ROOT = path.resolve(__dirname, '..', '..')
const WORKER_PATH = path.join(ROOT, 'workers', 'sg-payments', 'index.js')
const WORKER_SRC = fs.readFileSync(WORKER_PATH, 'utf8')

const HOSTS = [
  ['sargasses-martinique.com', 'fr'],
  ['sargasses-guadeloupe.com', 'fr'],
  ['sargassummiami.com', 'en'],
  ['sargassumpuntacana.com', 'en'],
  ['sargassumcancun.com', 'es'],
  ['sargazotulum.com', 'es'],
]

const PASS_SUBJECT = {
  fr: 'Sargasses - ton accès est actif',
  en: 'Sargassum - your access is active',
  es: 'Sargazo - tu acceso esta activo',
}
const PASS_TITLE = {
  fr: 'Ton accès Sargasses est actif',
  en: 'Your Sargasses access is active',
  es: 'Tu acceso Sargasses esta activo',
}
const PRO_SUBJECT = {
  fr: 'Sargasses Pro — votre acces est actif',
  en: 'Sargassum Pro — your access is active',
  es: 'Sargassum Pro — tu acceso esta activo',
}

function passPayment(id) {
  return {
    id,
    mode: 'live',
    status: 'paid',
    paidAt: '2026-12-14T09:00:00.000Z',
    amount: { value: '7.99', currency: 'EUR' },
    metadata: { email: 'voyageur@example.com', pass: 'trip7', days: 7 },
  }
}

function proPayment(id) {
  return {
    id,
    mode: 'live',
    status: 'paid',
    paidAt: '2026-12-14T09:00:00.000Z',
    amount: { value: '79.00', currency: 'EUR' },
    sequenceType: 'first',
    metadata: {
      offer_kind: 'b2b_first',
      plan: 'pro_monthly',
      pass: 'pro_monthly',
      email: 'hotel@example.com',
      customerId: 'cst_locale_001',
      interval: '1 month',
    },
  }
}

function buildBackend(state = {}) {
  const payments = state.payments || {}
  const emails = state.emails || []
  const grants = state.grants || []

  const backend = installFetch(({ url, method, body }) => {
    if (url.startsWith('https://api.mollie.com/v2/payments/')) {
      const id = url.slice('https://api.mollie.com/v2/payments/'.length).split(/[?/]/)[0]
      return jsonResponse(payments[id] || { id, status: 'open' })
    }
    if (url.includes('/v2/customers/') && url.endsWith('/subscriptions')) {
      return jsonResponse({ id: 'sub_locale_followup', status: 'active' })
    }
    if (url === 'https://supabase.test/rest/v1/rpc/sg_upsert_payment_grant') {
      const args = JSON.parse(body || '{}')
      // Meme projection que la RPC reelle : la verification relit la ligne.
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
      if (method === 'GET') return jsonResponse(grants)
      if (method === 'POST') {
        const row = JSON.parse(body || '{}')
        grants.push(row)
        return jsonResponse([row], 201)
      }
      return jsonResponse([], 200)
    }
    if (url.startsWith('https://supabase.test/rest/v1/analytics_events')) {
      return new Response(null, { status: 204 })
    }
    if (url.includes('/send-email.php')) {
      emails.push(JSON.parse(body || '{}'))
      return jsonResponse({ success: true })
    }
    if (url.startsWith('https://api.resend.com/emails')) {
      emails.push(JSON.parse(body || '{}'))
      return new Response(null, { status: 200 })
    }
    return jsonResponse({ error: 'unmocked ' + url }, 404)
  })
  return { backend, emails, grants }
}

const ctxStub = () => ({ waitUntil(p) { try { Promise.resolve(p).catch(() => {}) } catch (_) {} } })

async function renderReturn(worker, env, host, ref, paymentId) {
  await env.TRANSIENTS.put(`mol_return_${ref}`, JSON.stringify({ paymentId }))
  const res = await worker.fetch(new Request(`https://${host}/api/mollie-return?ref=${ref}`), env, ctxStub())
  return { status: res.status, html: await res.text() }
}

async function main() {
  const { default: worker } = await import(pathToFileURL(WORKER_PATH).href)

  // ── Pass B2C : la langue de l'email suit le host servi ────────────────────
  for (const [host, lang] of HOSTS) {
    const payment = passPayment('tr_pass_locale_' + host.replace(/\W/g, '_'))
    const { backend, emails } = buildBackend({ payments: { [payment.id]: payment } })
    const { env } = createEnv()
    try {
      const out = await renderReturn(worker, env, host, 'ref_pass_' + host.replace(/\W/g, '_'), payment.id)
      eq(out.status, 200, `${host} pass : page de retour 200`)
      eq(emails.length, 1, `${host} pass : un email de livraison envoye`)
      const mail = emails[0] || {}
      eq(mail.subject, PASS_SUBJECT[lang], `${host} pass : objet en "${lang}"`)
      t(String(mail.html || '').includes(PASS_TITLE[lang]), `${host} pass : corps dans la meme langue`)
    } finally {
      backend.restore()
    }
  }

  // ── Acces Pro B2B : meme derivation, meme table ──────────────────────────
  for (const [host, lang] of HOSTS) {
    const payment = proPayment('tr_pro_locale_' + host.replace(/\W/g, '_'))
    const { backend, emails } = buildBackend({ payments: { [payment.id]: payment } })
    const { env } = createEnv()
    try {
      const out = await renderReturn(worker, env, host, 'ref_pro_' + host.replace(/\W/g, '_'), payment.id)
      eq(out.status, 200, `${host} pro : page de retour 200`)
      eq(emails.length, 1, `${host} pro : un email de livraison envoye`)
      const mail = emails[0] || {}
      eq(mail.subject, PRO_SUBJECT[lang], `${host} pro : objet en "${lang}"`)
    } finally {
      backend.restore()
    }
  }

  // ── Garde-fous source : source unique, pas de liste de sous-chaines ───────
  {
    const fnOf = (name) => {
      const start = WORKER_SRC.indexOf('async function ' + name)
      return WORKER_SRC.slice(start, WORKER_SRC.indexOf('__name(' + name, start))
    }
    const passFn = fnOf('deliverPassAccessEmail')
    const proFn = fnOf('deliverProAccessEmail')
    t(passFn.length > 0 && proFn.length > 0, 'SRC : les deux fonctions de livraison sont trouvees')
    t(/const lang = checkoutLocaleForHost\(domain\)\.slice\(0, 2\)/.test(passFn),
      'SRC pass : la langue derive de checkoutLocaleForHost (table de la caisse)')
    t(/const lang = checkoutLocaleForHost\(domain\)\.slice\(0, 2\)/.test(proFn),
      'SRC pro : la langue derive de checkoutLocaleForHost (table de la caisse)')
    t(!/includes\("cancun"\)/.test(passFn) && !/includes\("cancun"\)/.test(proFn),
      'SRC : plus aucune liste de sous-chaines dans les deux livraisons')
  }

  console.log(`\nMOLLIE_ACCESS_EMAIL_LOCALE_TESTS PASS (${n} assertions)`)
}

main().catch((error) => { console.error(error); process.exit(1) })
