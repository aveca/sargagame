#!/usr/bin/env node
'use strict'
/**
 * mollie-checkout-locale.test.cjs - locale de la caisse Mollie derivee du HOST.
 *
 * Defaut reel : `create_payment` envoyait `locale: "fr_FR"` en dur, et
 * `public/api/mollie.php` prenait `$data['locale']` (valeur CLIENTE) avec
 * `fr_FR` par defaut. 4 des 6 regions servies sont anglophones ou
 * hispanophones : la caisse s'affichait en francais a Miami, Punta Cana,
 * Cancun et Tulum.
 *
 * Contrat verifie ici :
 *   - la locale est derivee du HOST servi (jamais du client) ;
 *   - MQ/GP => fr_FR, Florida/Punta Cana => en_US, Cancun/Tulum => es_ES
 *     (source de verite : regions/*.json `primaryLang`) ;
 *   - host inconnu => fr_FR (defaut) ;
 *   - rien d'autre ne change dans la charge Mollie (montant, devise,
 *     metadata, redirectUrl, webhookUrl).
 *
 * Aucun paiement reel : tous les appels sortants sont interceptes.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createEnv, jsonResponse, installFetch } = require(path.join(__dirname, 'mollie-worker-harness.cjs'))

const WORKER_PATH = path.join(__dirname, '..', '..', 'workers', 'sg-payments', 'index.js')
const PHP_PATH = path.join(__dirname, '..', '..', 'public', 'api', 'mollie.php')

let n = 0
const check = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }
const eq = (actual, expected, label) => { n++; assert.deepEqual(actual, expected, label); console.log('OK  ' + label) }

const PAYLOAD = {
  action: 'create_payment',
  pass: 'p30',
  cents: 1499,
  cur: 'EUR',
  email: 'voyageur@example.com'
}

// Abonnement B2C annuel : plan sans intervalle B2B => aucun client Mollie a
// preparer, un seul POST v2/payments (meme endpoint que create_payment).
const SUB_PAYLOAD = {
  action: 'create_subscription',
  plan: 'annual',
  email: 'voyageur@example.com'
}

function installMollieFetch(created) {
  return installFetch(({ url, method, body }) => {
    if (url === 'https://api.mollie.com/v2/payments' && method === 'POST') {
      created.push(JSON.parse(body || '{}'))
      return jsonResponse({
        id: 'tr_locale_0001',
        _links: { checkout: { href: 'https://www.mollie.com/checkout/test/1' } }
      }, 201)
    }
    if (url.startsWith('https://supabase.test/')) return jsonResponse([])
    return jsonResponse({})
  })
}

function mkRequest(host, payload) {
  return new Request(`https://${host}/api/mollie`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: `https://${host}` },
    body: JSON.stringify(payload)
  })
}

function ctxStub() {
  return { waitUntil(p) { try { Promise.resolve(p).catch(() => {}) } catch (_) { /* ignore */ } } }
}

async function createPayment(worker, host, payload = PAYLOAD) {
  const created = []
  const fetchStub = installMollieFetch(created)
  try {
    const { env } = createEnv()
    const res = await worker.fetch(mkRequest(host, payload), env, ctxStub())
    const json = await res.clone().json().catch(() => null)
    return { status: res.status, json, created }
  } finally {
    fetchStub.restore()
  }
}

async function createSubscription(worker, host, payload = SUB_PAYLOAD) {
  const created = []
  const fetchStub = installMollieFetch(created)
  try {
    const { env } = createEnv()
    const res = await worker.fetch(mkRequest(host, payload), env, ctxStub())
    const json = await res.clone().json().catch(() => null)
    return { status: res.status, json, created }
  } finally {
    fetchStub.restore()
  }
}

async function main() {
  const { default: worker } = await import(pathToFileURL(WORKER_PATH).href)

  // regions/*.json : mq/gp primaryLang "fr", florida/puntacana "en",
  // rivieramaya/tulum "es".
  const CASES = [
    ['sargasses-martinique.com', 'fr_FR'],
    ['sargasses-guadeloupe.com', 'fr_FR'],
    ['sargassummiami.com', 'en_US'],
    ['sargassumpuntacana.com', 'en_US'],
    ['sargassumcancun.com', 'es_ES'],
    ['sargazotulum.com', 'es_ES']
  ]

  for (const [host, expected] of CASES) {
    const out = await createPayment(worker, host)
    eq(out.status, 200, `${host} : paiement cree`)
    eq(out.created.length, 1, `${host} : un seul appel Mollie`)
    eq(out.created[0].locale, expected, `${host} : locale ${expected}`)
  }

  // Host inconnu : requestHost retombe sur le domaine par defaut, locale fr_FR.
  {
    const out = await createPayment(worker, 'evil.example.com')
    eq(out.status, 200, 'host inconnu : paiement cree')
    eq(out.created[0].locale, 'fr_FR', 'host inconnu : locale par defaut fr_FR')
  }

  // La locale envoyee par le client est IGNOREE (jamais une entree cliente).
  {
    const out = await createPayment(worker, 'sargassummiami.com', { ...PAYLOAD, locale: 'de_DE' })
    eq(out.created[0].locale, 'en_US', 'locale cliente de_DE ignoree : en_US (host Miami)')
  }

  // Rien d'autre ne change dans la charge Mollie.
  {
    const out = await createPayment(worker, 'sargassummiami.com')
    const p = out.created[0]
    eq(p.amount, { value: '14.99', currency: 'EUR' }, 'montant et devise inchanges')
    eq(p.description, 'Sargassum — 30-day pass', 'description humaine localisee (jamais la cle interne p30)')
    eq(p.metadata, { email: 'voyageur@example.com', pass: 'p30', days: 30 }, 'metadata inchangee')
    check(/^https:\/\/sargassummiami\.com\/api\/mollie-return\?ref=/.test(p.redirectUrl), 'redirectUrl inchangee (host + ref serveur)')
    eq(p.webhookUrl, 'https://sargassummiami.com/api/mollie-webhook', 'webhookUrl inchangee')
  }

  // ── create_subscription : MEME derivation que create_payment ──────────────
  // Residuel du correctif #1784 : `create_subscription` gardait
  // `locale: "fr_FR"` en dur => un abonnement achete a Miami ou Cancun
  // s'affichait en francais. Le contrat verifie ici est identique.
  for (const [host, expected] of CASES) {
    const out = await createSubscription(worker, host)
    eq(out.status, 200, `${host} : abonnement cree`)
    eq(out.created.length, 1, `${host} : un seul appel Mollie (abonnement)`)
    eq(out.created[0].locale, expected, `${host} : locale abonnement ${expected}`)
  }

  // Host inconnu : meme defaut que create_payment, fr_FR.
  {
    const out = await createSubscription(worker, 'evil.example.com')
    eq(out.status, 200, 'abonnement host inconnu : abonnement cree')
    eq(out.created[0].locale, 'fr_FR', 'abonnement host inconnu : locale par defaut fr_FR')
  }

  // La locale cliente reste IGNOREE pour un abonnement aussi.
  {
    const out = await createSubscription(worker, 'sargassumcancun.com', { ...SUB_PAYLOAD, locale: 'de_DE' })
    eq(out.created[0].locale, 'es_ES', 'abonnement : locale cliente de_DE ignoree (host Cancun => es_ES)')
  }

  // Rien d'autre ne change dans la charge Mollie de l'abonnement.
  {
    const out = await createSubscription(worker, 'sargassummiami.com')
    const p = out.created[0]
    eq(p.amount, { value: '49.00', currency: 'EUR' }, 'abonnement : montant et devise inchanges')
    eq(p.description, 'Sargasses annual', 'abonnement : description inchangee')
    eq(p.metadata, { email: 'voyageur@example.com', plan: 'annual', pass: 'annual' }, 'abonnement : metadata inchangee')
    check(/^https:\/\/sargassummiami\.com\/api\/mollie-return\?ref=/.test(p.redirectUrl), 'abonnement : redirectUrl inchangee (host + ref serveur)')
    eq(p.webhookUrl, 'https://sargassummiami.com/api/mollie-webhook', 'abonnement : webhookUrl inchangee')
    check(!('customerId' in p), 'abonnement : aucun champ recurrent ajoute pour un plan non recurrent')
  }

  // public/api/mollie.php : meme derivation cote PHP, source-level (le handler
  // depend de WordPress + du SDK Mollie, non executables ici).
  {
    const php = fs.readFileSync(PHP_PATH, 'utf8')
    check(!/\$data\['locale'\]/.test(php), 'mollie.php : la locale ne vient plus du client')
    check(/'sargasses-martinique\.com' => 'fr_FR'/.test(php), 'mollie.php : MQ => fr_FR')
    check(/'sargasses-guadeloupe\.com' => 'fr_FR'/.test(php), 'mollie.php : GP => fr_FR')
    check(/'sargassummiami\.com' => 'en_US'/.test(php), 'mollie.php : Florida => en_US')
    check(/'sargassumpuntacana\.com' => 'en_US'/.test(php), 'mollie.php : Punta Cana => en_US')
    check(/'sargassumcancun\.com' => 'es_ES'/.test(php), 'mollie.php : Cancun => es_ES')
    check(/'sargazotulum\.com' => 'es_ES'/.test(php), 'mollie.php : Tulum => es_ES')
    check(/\$checkoutLocales\[\$host\] \?\? 'fr_FR'/.test(php), 'mollie.php : host inconnu => fr_FR')
  }

  console.log(`\nMOLLIE_CHECKOUT_LOCALE_TESTS PASS (${n} assertions)`)
}

main().catch((e) => {
  console.error('ECHEC:', e && e.message ? e.message : e)
  process.exit(1)
})
