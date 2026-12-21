#!/usr/bin/env node
'use strict'
/**
 * mollie-pay-locale.test.cjs - page de paiement /api/mollie-pay dans la
 * langue du domaine servi.
 *
 * Defaut reel : `handleMolliePayPage` rendait une page 100 % francaise
 * (`<html lang="fr">`, consigne, bouton, erreurs) sur les 6 domaines, y
 * compris Miami, Punta Cana, Cancun et Tulum (EN/ES). Le client arrivait sur
 * la caisse depuis /offres/ dans sa langue, puis la page de paiement le
 * ramenait au francais.
 *
 * Contrat verifie ici :
 *   - la langue est DERIVEE DU HOST servi (meme table que la caisse Mollie :
 *     fr_FR/en_US/es_ES -> fr/en/es), jamais d'une valeur cliente ;
 *   - MQ/GP => fr, Florida/Punta Cana => en, Cancun/Tulum => es ;
 *   - host inconnu => fr (defaut) ;
 *   - les textes francais existants sont INCHANGES ;
 *   - la logique de la page ne change pas : meme endpoint /api/mollie.php,
 *     meme corps (action create_payment / create_subscription), AUCUN
 *     montant transmis par le client, garde 410 sos inchangee.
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

async function renderPay(worker, host, query = 'plan=p30&cur=EUR') {
  const fetchStub = installFetch(() => jsonResponse({}))
  try {
    const { env } = createEnv()
    const res = await worker.fetch(
      new Request(`https://${host}/api/mollie-pay?${query}`),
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
    ['sargasses-martinique.com', 'fr', 'après le paiement pour recevoir votre accès', 'Payer maintenant →', 'ton@email.com'],
    ['sargasses-guadeloupe.com', 'fr', 'après le paiement pour recevoir votre accès', 'Payer maintenant →', 'ton@email.com'],
    ['sargassumpuntacana.com', 'en', 'asked after payment to receive your access', 'Pay now →', 'you@email.com'],
    ['sargassummiami.com', 'en', 'asked after payment to receive your access', 'Pay now →', 'you@email.com'],
    ['sargassumcancun.com', 'es', 'después del pago para recibir tu acceso', 'Pagar ahora →', 'tu@email.com'],
    ['sargazotulum.com', 'es', 'después del pago para recibir tu acceso', 'Pagar ahora →', 'tu@email.com']
  ]

  for (const [host, lang, lead, cta, placeholder] of CASES) {
    const out = await renderPay(worker, host)
    check(out.status === 200, `${host} : page de paiement 200`)
    check(out.html.includes(`<html lang="${lang}">`), `${host} : html lang="${lang}"`)
    check(out.html.includes(lead), `${host} : consigne "${lead}"`)
    check(out.html.includes(cta), `${host} : bouton "${cta}"`)
    check(out.html.includes(`placeholder="${placeholder}"`), `${host} : placeholder "${placeholder}"`)
    // La logique existante reste presente : envoi au MEME endpoint, au MEME corps.
    check(out.html.includes('fetch("/api/mollie.php"'), `${host} : envoi a /api/mollie.php inchange`)
    check(out.html.includes('{"action":"create_payment","pass":"p30","cur":"EUR","source":"mollie_pay","consent":{"accepted":true,"v":"2026-06-29","lang":"' + lang + '"}}'),
      `${host} : corps create_payment (pass p30, EUR, source+consent, aucun montant client)`)
    check(out.html.includes('lang:' + JSON.stringify(lang)), `${host} : lang du corps = langue du host`)
    check(!out.html.includes('required placeholder'), `${host} : email pass NON requis avant paiement`)
    check(!/Sargasses p30/.test(out.html), `${host} : titre sans cle interne p30`)
    // Les messages d'erreur de la page sont localises.
    const MSG = {
      fr: ['Email requis.', 'Ouverture du paiement…', 'Paiement indisponible.', 'Réseau indisponible.'],
      en: ['Email required.', 'Opening payment…', 'Payment unavailable.', 'Network unavailable.'],
      es: ['Email obligatorio.', 'Abriendo el pago…', 'Pago no disponible.', 'Red no disponible.']
    }[lang]
    check(out.html.includes(`err.textContent=${JSON.stringify(MSG[0])}`), `${host} : erreur email localisee`)
    check(out.html.includes(`this.textContent=${JSON.stringify(MSG[1])}`), `${host} : "ouverture" localisee`)
    check(out.html.includes(JSON.stringify(MSG[2])), `${host} : "indisponible" localisee`)
    check(out.html.includes(JSON.stringify(MSG[3])), `${host} : "reseau" localise`)
  }

  // Plan Pro : abonnement hosted, jamais un paiement unique.
  {
    const out = await renderPay(worker, 'sargassummiami.com', 'plan=pro_monthly')
    check(out.status === 200, 'pro_monthly : page 200')
    check(out.html.includes('"action":"create_subscription"'), 'pro_monthly : create_subscription inchange')
    check(out.html.includes('"hosted":true'), 'pro_monthly : hosted inchange')
  }

  // Host inconnu : requestHost retombe sur le domaine par defaut -> francais.
  {
    const out = await renderPay(worker, 'evil.example.com')
    check(out.html.includes('<html lang="fr">'), 'host inconnu : html lang="fr" (defaut)')
    check(out.html.includes('après le paiement pour recevoir votre accès'), 'host inconnu : consigne francaise par defaut')
  }

  // Garde 410 sos : inchangee, aucun HTML de paiement.
  {
    const out = await renderPay(worker, 'sargassummiami.com', 'pass=sos')
    check(out.status === 410, 'pass=sos : 410 inchange')
    check(out.html.includes('offre_indisponible'), 'pass=sos : offre_indisponible inchange')
  }

  // Garde-fou source : la langue vient de la MEME table que la caisse.
  {
    const src = require('node:fs').readFileSync(WORKER_PATH, 'utf8')
    const start = src.indexOf('async function handleMolliePayPage')
    const fn = src.slice(start, src.indexOf('__name(handleMolliePayPage', start))
    check(/const lang0 = checkoutLocaleForHost\(host0\)\.slice\(0, 2\)/.test(fn) && fn.includes('const lang = lang0'),
      'SRC : la langue de la page de paiement derive de checkoutLocaleForHost')
    check(fn.includes('<html lang="${lang}">'), 'SRC : la page de paiement porte la langue derivee du host')
    check(!/<html lang="fr">/.test(fn), 'SRC : plus de lang="fr" en dur dans la page de paiement')
    check(!fn.includes('lang:"fr"'), 'SRC : plus de lang:"fr" en dur dans le corps envoye a l\'API')
    check(fn.includes('${JSON.stringify(checkoutBody)}'), 'SRC : aucun montant client ajoute au corps')
  }

  console.log(`\nMOLLIE_PAY_LOCALE_TESTS PASS (${n} assertions)`)
}

main().catch((error) => { console.error(error); process.exit(1) })
