#!/usr/bin/env node
'use strict'
/**
 * mollie-return-locale.test.cjs - page de retour /api/mollie-return dans la
 * langue du domaine servi.
 *
 * Defaut reel : `handleMollieReturn` rendait une page 100 % francaise
 * (`<html lang="fr">`, titres, messages, boutons) sur les 6 domaines, y
 * compris Miami, Punta Cana, Cancun et Tulum (EN/ES). Le client venait de
 * payer et retombait sur du francais.
 *
 * Contrat verifie ici :
 *   - la langue est DERIVEE DU HOST servi (meme table que la caisse Mollie :
 *     fr_FR/en_US/es_ES -> fr/en/es), jamais d'une valeur cliente ;
 *   - MQ/GP => fr, Florida/Punta Cana => en, Cancun/Tulum => es ;
 *   - host inconnu => fr (defaut) ;
 *   - les textes francais existants sont INCHANGES ;
 *   - la logique de la page (localStorage, lien Espace Pro, polling) ne
 *     change pas : seuls les textes affiches changent.
 *
 * Aucun paiement reel : tous les appels sortants sont interceptes.
 */

const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createEnv, jsonResponse, installFetch } = require(path.join(__dirname, 'mollie-worker-harness.cjs'))

const WORKER_PATH = path.join(__dirname, '..', '..', 'workers', 'sg-payments', 'index.js')

let n = 0
const check = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

async function renderReturn(worker, host, options = {}) {
  const paymentId = options.paymentId || ''
  const status = options.status || 'canceled'
  const ref = 'ref_' + String(host).replace(/\W/g, '_')
  const fetchStub = installFetch(({ url }) => {
    if (url.startsWith('https://api.mollie.com/v2/payments/')) {
      return jsonResponse({ id: paymentId, status, metadata: { email: 'voyageur@example.com', pass: 'p30' } })
    }
    if (url.startsWith('https://supabase.test/')) return jsonResponse([])
    return jsonResponse({})
  })
  try {
    const { env, kv } = createEnv()
    if (paymentId) await kv.namespace.put(`mol_return_${ref}`, JSON.stringify({ paymentId }))
    const res = await worker.fetch(
      new Request(`https://${host}/api/mollie-return?ref=${ref}`),
      env,
      { waitUntil() {} }
    )
    return { status: res.status, html: await res.text() }
  } finally {
    fetchStub.restore()
  }
}

async function main() {
  const { default: worker } = await import(pathToFileURL(WORKER_PATH).href)

  // regions/*.json : mq/gp primaryLang "fr", florida/puntacana "en",
  // rivieramaya/tulum "es".
  const CASES = [
    ['sargasses-martinique.com', 'fr', 'Paiement non finalisé', 'Retour au site'],
    ['sargasses-guadeloupe.com', 'fr', 'Paiement non finalisé', 'Retour au site'],
    ['sargassumpuntacana.com', 'en', 'Payment not completed', 'Back to the site'],
    ['sargassummiami.com', 'en', 'Payment not completed', 'Back to the site'],
    ['sargassumcancun.com', 'es', 'Pago no finalizado', 'Volver al sitio'],
    ['sargazotulum.com', 'es', 'Pago no finalizado', 'Volver al sitio']
  ]

  // Paiement NON finalise (canceled) : aucun fulfillment, page purement locale.
  for (const [host, lang, title, cta] of CASES) {
    const out = await renderReturn(worker, host, { paymentId: 'tr_canceled_0001', status: 'canceled' })
    check(out.status === 200, `${host} : page de retour 200`)
    check(out.html.includes(`<html lang="${lang}">`), `${host} : html lang="${lang}"`)
    check(out.html.includes(title), `${host} : titre "${title}"`)
    check(out.html.includes(cta), `${host} : bouton "${cta}"`)
    // La logique existante reste presente : email memorise + polling du statut.
    check(out.html.includes('localStorage.setItem("sg_email"'), `${host} : memorisation email inchangee`)
    check(out.html.includes('fetch("/api/mollie.php"'), `${host} : polling du statut inchange`)
  }

  // Statut inconnu (aucune reference) : titre "verification" localise.
  const CHECKING = [
    ['sargasses-martinique.com', 'fr', 'Vérification du paiement'],
    ['sargassummiami.com', 'en', 'Checking payment'],
    ['sargassumcancun.com', 'es', 'Verificando el pago']
  ]
  for (const [host, lang, title] of CHECKING) {
    const out = await renderReturn(worker, host)
    check(out.html.includes(`<html lang="${lang}">`), `${host} (sans ref) : html lang="${lang}"`)
    check(out.html.includes(title), `${host} (sans ref) : titre "${title}"`)
  }

  // Host inconnu : requestHost retombe sur le domaine par defaut -> francais.
  {
    const out = await renderReturn(worker, 'evil.example.com', { paymentId: 'tr_canceled_0002', status: 'canceled' })
    check(out.html.includes('<html lang="fr">'), 'host inconnu : html lang="fr" (defaut)')
    check(out.html.includes('Paiement non finalisé'), 'host inconnu : titre francais par defaut')
  }

  // Garde-fou source : la langue vient de la MEME table que la caisse.
  {
    const src = require('node:fs').readFileSync(WORKER_PATH, 'utf8')
    const start = src.indexOf('async function handleMollieReturn')
    const fn = src.slice(start, src.indexOf('__name(handleMollieReturn', start))
    check(/const lang = checkoutLocaleForHost\(host\)\.slice\(0, 2\)/.test(fn),
      'SRC : la langue de la page de retour derive de checkoutLocaleForHost')
    check(fn.includes('<html lang="${lang}">'), 'SRC : la page de retour porte la langue derivee du host')
    check(!/<html lang="fr">/.test(fn), 'SRC : plus de lang="fr" en dur dans la page de retour')
  }

  console.log(`\nMOLLIE_RETURN_LOCALE_TESTS PASS (${n} assertions)`)
}

main().catch((error) => { console.error(error); process.exit(1) })
