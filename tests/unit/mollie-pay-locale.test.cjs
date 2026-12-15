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
    ['sargasses-martinique.com', 'fr', 'Paiement sécurisé via Mollie', 'Payer maintenant →', 'vous@etablissement.com'],
    ['sargasses-guadeloupe.com', 'fr', 'Paiement sécurisé via Mollie', 'Payer maintenant →', 'vous@etablissement.com'],
    ['sargassumpuntacana.com', 'en', 'Secure payment via Mollie', 'Pay now →', 'you@yourbusiness.com'],
    ['sargassummiami.com', 'en', 'Secure payment via Mollie', 'Pay now →', 'you@yourbusiness.com'],
    ['sargassumcancun.com', 'es', 'Pago seguro vía Mollie', 'Pagar ahora →', 'tu@tuempresa.com'],
    ['sargazotulum.com', 'es', 'Pago seguro vía Mollie', 'Pagar ahora →', 'tu@tuempresa.com']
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
    check(out.html.includes('{"action":"create_payment","pass":"p30","cur":"EUR"}'),
      `${host} : corps create_payment inchange (pass p30, EUR, aucun montant client)`)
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
    check(out.html.includes('Paiement sécurisé via Mollie'), 'host inconnu : consigne francaise par defaut')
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
    check(/const lang = checkoutLocaleForHost\(host\)\.slice\(0, 2\)/.test(fn),
      'SRC : la langue de la page de paiement derive de checkoutLocaleForHost')
    check(fn.includes('<html lang="${lang}">'), 'SRC : la page de paiement porte la langue derivee du host')
    check(!/<html lang="fr">/.test(fn), 'SRC : plus de lang="fr" en dur dans la page de paiement')
    check(fn.includes('lang:"fr"'), 'SRC : le corps envoye a l\'API de paiement est inchange (lang:"fr")')
    check(fn.includes('${JSON.stringify(checkoutBody)}'), 'SRC : aucun montant client ajoute au corps')
  }

  console.log(`\nMOLLIE_PAY_LOCALE_TESTS PASS (${n} assertions)`)
}

main().catch((error) => { console.error(error); process.exit(1) })
