'use strict'
// payment-error-copy — verrou de l'étape paiement : aucun jargon technique brut
// (« Failed to fetch ») ni impasse (« Paiement impossible. Réessaie. ») affiché
// à l'utilisateur ; toute copie d'échec est localisée et dit quoi faire.
// Aucune logique de paiement testée ici : uniquement les copies.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const ROOT = path.resolve(__dirname, '../..')
const SUPPORT = 'alerte@sargasses-martinique.com'

;(async () => {
  const { paymentErrorCopy, isNetworkPaymentError } = await import(
    pathToFileURL(path.join(ROOT, 'src/lib/payment-error-copy.mjs')).href
  )

  // 1. Détection réseau : les messages réels des navigateurs, pas les messages métier.
  for (const m of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'fetch failed']) {
    assert.equal(isNetworkPaymentError(m), true, `réseau non reconnu : ${m}`)
  }
  for (const m of ['Paiement annulé', 'Le prix a été modifié. Réessaie depuis le début.', '']) {
    assert.equal(isNetworkPaymentError(m), false, `faux positif réseau : ${m}`)
  }

  // 2. Échec réseau : localisé, actionnable, jamais le jargon d'origine.
  const frNet = paymentErrorCopy('Failed to fetch', 'fr', SUPPORT)
  assert.ok(frNet.includes('Connexion interrompue'), 'copie réseau FR absente')
  assert.ok(frNet.includes(SUPPORT), 'contact support absent de la copie réseau FR')
  assert.ok(!/Failed to fetch|fetch failed/i.test(frNet), 'jargon réseau encore affiché')
  assert.ok(!frNet.includes(' .'), 'ponctuation orpheline quand le support manque')
  const enNet = paymentErrorCopy('Failed to fetch', 'en', SUPPORT)
  assert.ok(enNet.includes('Connection lost') && enNet.includes(SUPPORT), 'copie réseau EN incomplète')
  const esNet = paymentErrorCopy('Failed to fetch', 'es', SUPPORT)
  assert.ok(esNet.includes('conexión') && esNet.includes(SUPPORT), 'copie réseau ES incomplète')
  // Support absent : la phrase de contact disparaît proprement (pas « écris à . »).
  const noSupport = paymentErrorCopy('Failed to fetch', 'fr', '')
  assert.ok(!/écris à\s*\./.test(noSupport), 'phrase de contact orpheline sans email')

  // 3. Réponse serveur inexploitable : jamais l'ancienne impasse nue.
  const generic = paymentErrorCopy('', 'fr', SUPPORT)
  assert.notEqual(generic, 'Paiement impossible. Réessaie.', 'ancienne impasse encore servie')
  assert.ok(generic.includes('Réessaie') && generic.includes(SUPPORT), 'copie générique non actionnable')
  assert.ok(paymentErrorCopy('   ', 'fr', SUPPORT).includes(SUPPORT), 'message vide non normalisé')

  // 4. Message métier déjà spécifique : intact (on ne réécrit pas le serveur).
  for (const m of ['Le prix a été modifié. Réessaie depuis le début.', 'Paiement annulé', 'Un paiement est déjà en cours pour cette commande. Attends quelques secondes ou réessaie.']) {
    assert.equal(paymentErrorCopy(m, 'fr', SUPPORT), m, `message spécifique réécrit : ${m}`)
  }

  // 5. SDK pas encore monté : ce n'est pas un échec, copie inchangée.
  assert.equal(paymentErrorCopy('Components are not yet loaded', 'fr', SUPPORT), 'Le paiement sécurisé se charge… patiente un instant.')

  // 6. Verrou source : le chemin Mollie (caisse active) passe par le helper.
  const modal = fs.readFileSync(path.join(ROOT, 'src/PremiumModalBody.jsx'), 'utf8')
  assert.ok(modal.includes('paymentErrorCopy(msg,lang,SUPPORT_EMAIL)'), 'catch Mollie ne passe pas par le helper')
  assert.ok(modal.includes('errMsg||paymentErrorCopy("",lang,SUPPORT_EMAIL)'), 'fallback serveur Mollie ne passe pas par le helper')
  assert.ok(!modal.includes('setPayError(/not yet loaded|not loaded/i.test(msg)'), 'ancien ternaire d\'erreur encore câblé')

  console.log('PAYMENT_ERROR_COPY PASS')
})().catch((e) => { console.error(e); process.exit(1) })
