#!/usr/bin/env node
'use strict'
/**
 * mollie-pay-post-cta-friction.test.cjs — friction APRES le clic CTA.
 *
 * Defaut prouve live 2026-12-21 (6/6 domaines) : le CTA /offres/
 * « Choisir ce pass » menait a /api/mollie-pay, page intermediaire qui
 * EXIGEAIT l'email avant paiement — contraire a la decision fondateur
 * 2026-12-15 (email demande APRES paiement, deja appliquee au paywall et
 * au serveur create_payment ou l'email est optionnel). Titre affiche :
 * « Sargasses p30 - 30 jours (14.99 EUR) » (cle interne, francais partout),
 * corps poste avec lang:"fr" en dur, aucune source d'attribution.
 * Cote caisse, la description Mollie etait « Sargasses p30 » et la metadata
 * jetait source/consent envoyes par le front.
 *
 * Contrat : pass B2C = email optionnel (valide si fourni), titre humain
 * localise, lang du host, source assainie ; Pro/abonnement = email requis
 * inchange ; prix/devise/mecanisme inchanges. Aucun paiement reel.
 */
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createEnv, jsonResponse, installFetch } = require(path.join(__dirname, 'mollie-worker-harness.cjs'))
const WORKER_PATH = path.join(__dirname, '..', '..', 'workers', 'sg-payments', 'index.js')
let n = 0
const check = (c, l) => { n++; assert.ok(c, l); console.log('OK  ' + l) }
const eq = (a, e, l) => { n++; assert.deepEqual(a, e, l); console.log('OK  ' + l) }

async function renderPay(worker, host, query) {
  const stub = installFetch(() => jsonResponse({}))
  try {
    const { env } = createEnv()
    const res = await worker.fetch(new Request(`https://${host}/api/mollie-pay?${query}`), env, { waitUntil() {} })
    return { status: res.status, html: await res.text() }
  } finally { stub.restore() }
}
async function createPayment(worker, host, payload) {
  const created = []
  const stub = installFetch(({ url, method, body }) => {
    if (url === 'https://api.mollie.com/v2/payments' && method === 'POST') {
      created.push(JSON.parse(body || '{}'))
      return jsonResponse({ id: 'tr_friction_1', _links: { checkout: { href: 'https://www.mollie.com/checkout/test/1' } } }, 201)
    }
    return jsonResponse([])
  })
  try {
    const { env } = createEnv()
    const res = await worker.fetch(new Request(`https://${host}/api/mollie`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: `https://${host}` },
      body: JSON.stringify(payload)
    }), env, { waitUntil(p) { try { Promise.resolve(p).catch(() => {}) } catch (_) {} } })
    return { status: res.status, created }
  } finally { stub.restore() }
}

async function main() {
  const { default: worker } = await import(pathToFileURL(WORKER_PATH).href)
  // Titres humains localises, prix catalogue inchanges.
  const titles = [
    ['sargasses-martinique.com', 'plan=p30&cur=eur', 'Pass 30 jours — 14,99 €'],
    ['sargassummiami.com', 'plan=p30&cur=usd', '30-day pass — $16.99'],
    ['sargazotulum.com', 'plan=trip7&cur=usd', 'Pase 7 días — $8.99'],
    ['sargasses-guadeloupe.com', 'plan=season&cur=eur', 'Pass 210 jours — 24,99 €'],
  ]
  for (const [host, q, title] of titles) {
    const out = await renderPay(worker, host, q)
    check(out.html.includes(`<h1>${title}</h1>`), `${host} : titre « ${title} »`)
    check(!out.html.includes('required placeholder'), `${host} : email pass optionnel`)
  }
  // Source d'origine transmise et assainie.
  {
    const out = await renderPay(worker, 'sargasses-martinique.com', 'plan=p30&cur=eur&source=offres')
    check(out.html.includes('"source":"offres"'), 'source=offres transmise au corps create_payment')
    const evil = await renderPay(worker, 'sargasses-martinique.com', 'plan=p30&cur=eur&source=' + encodeURIComponent('"><script>alert(1)</script>'))
    check(!evil.html.includes('<script>alert(1)'), 'source hostile assainie (pas d injection)')
  }
  // Pro : email toujours requis, placeholder pro inchange.
  {
    const out = await renderPay(worker, 'sargasses-martinique.com', 'plan=pro_monthly')
    check(out.html.includes('required placeholder="vous@etablissement.com"'), 'pro_monthly : email requis inchange')
    check(out.html.includes('Entrez votre email pour recevoir'), 'pro_monthly : consigne historique inchangee')
  }
  // create_payment sans email : accepte, metadata source/consent, description humaine.
  {
    const out = await createPayment(worker, 'sargassummiami.com', {
      action: 'create_payment', pass: 'p30', cur: 'USD', email: '', source: 'offres',
      consent: { accepted: true, v: '2026-06-29', lang: 'en' }
    })
    eq(out.status, 200, 'create_payment sans email : 200')
    eq(out.created[0].amount, { value: '16.99', currency: 'USD' }, 'montant USD inchange')
    eq(out.created[0].description, 'Sargassum — 30-day pass', 'description caisse humaine EN')
    eq(out.created[0].metadata, { pass: 'p30', days: 30, source: 'offres', consent_v: '2026-06-29' }, 'metadata source+consent, sans email vide')
  }
  {
    const out = await createPayment(worker, 'sargasses-martinique.com', {
      action: 'create_payment', pass: 'trip7', cur: 'EUR', email: 'a@b.fr', source: 'map_stale_offer',
      consent: { accepted: true, v: '2026-06-29', lang: 'fr' }
    })
    eq(out.created[0].description, 'Sargasses — Pass 7 jours', 'description caisse humaine FR')
    eq(out.created[0].metadata.source, 'map_stale_offer', 'source modal conservee en metadata')
  }
  console.log(`\nMOLLIE_PAY_POST_CTA_FRICTION_TESTS PASS (${n} assertions)`)
}
main().catch(e => { console.error(e); process.exit(1) })
