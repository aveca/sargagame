#!/usr/bin/env node
// tests/unit/chat-lead-capture.test.cjs
// Régression SARG-CHAT-LEAD-CAPTURE-20261211 : le chat proposait « laisse ton
// email et on te répond sous 24h », mais l'email n'était envoyé NULLE PART
// (`TODO: Send email to backend`), un fragment d'email partait dans l'analytics
// et la validation `includes("@")` acceptait « @ » ou « a@b ». Le lead part
// désormais par le puits existant (onLead → submitLead), sans promesse de délai
// ni fragment d'email. La validation est verrouillée par mutation.
'use strict'
const fs = require('fs')
const path = require('path')
const assert = require('node:assert/strict')
const ROOT = path.resolve(__dirname, '..', '..')

let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

async function main() {
  const { isValidLeadEmail, normalizeLeadEmail } = await import('../../src/lib/lead-email.mjs')

  // 1. Adresses valides : acceptées telles quelles, normalisées sans espace.
  for (const good of ['a@b.co', ' User@Example.COM ', 'prenom.nom+tag@sous-domaine.example.fr']) {
    t(isValidLeadEmail(good), `email valide accepté : ${JSON.stringify(good)}`)
  }
  t(normalizeLeadEmail(' User@Example.COM ') === 'user@example.com', 'normalisation trim + minuscules')
  t(normalizeLeadEmail(null) === '' && normalizeLeadEmail(undefined) === '', 'null/undefined => chaîne vide, jamais un droit')

  // 2. Adresses invalides : jamais annoncées capturées.
  for (const bad of ['', '   ', '@', 'a@b', 'a@', '@b.co', 'a b@c.co', 'a@b c.co', 'pas un email', null, undefined]) {
    t(!isValidLeadEmail(bad), `email invalide rejeté : ${JSON.stringify(bad)}`)
  }

  // 3. Mutation : l'ancien test `includes("@")` accepte ce que le nouveau refuse.
  const legacyValid = (email) => Boolean(email && email.includes('@'))
  t(legacyValid('@') === true && !isValidLeadEmail('@'), 'mutation : « @ » passait l’ancien test, plus le nouveau')
  t(legacyValid('a@b') === true && !isValidLeadEmail('a@b'), 'mutation : « a@b » passait l’ancien test, plus le nouveau')

  // 4. Câblage chat : capture réelle, plus de promesse non tenue, zéro PII.
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')
  const chat = read('src/SargaChat.jsx')
  const prod = read('src/Sargasses_PROD.jsx')
  t(/onLead\(email, ?"chat"\)/.test(chat), 'SargaChat : l’email validé part vers onLead (source chat)')
  t(/isValidLeadEmail\(text\)\)\s*\{\s*captureEmail\(text\)/.test(chat), 'SargaChat : un email tapé dans le champ est capturé, pas envoyé brut')
  t(/captureEmail\(email\)/.test(chat), 'SargaChat : la puce email passe par la même capture validée')
  t(!/TODO/.test(chat), 'SargaChat : plus aucun TODO d’envoi non implémenté')
  t(!/email\.slice\(0, ?3\)/.test(chat), 'SargaChat : plus de fragment d’email dans l’analytics')
  t(!/sous 24h|within 24h|en 24h/i.test(chat), 'SargaChat : plus de promesse de réponse sous 24 h non outillée')
  t(/mailto:alerte@sargasses-martinique\.com/.test(chat), 'SargaChat : un canal humain réel reste offert (boîte support existante)')
  t(/track\("sg_chat_email_capture", ?\{ ?source: ?"chat" ?\}\)/.test(chat), 'SargaChat : événement de capture sans donnée personnelle')
  t(/<SargaChat[^>]*onLead=\{/.test(prod), 'Sargasses_PROD : le puits de lead est câblé sur SargaChat')
  t(/onLead=\{\(em\)=>\{try\{submitLead\(em, ?"chat"\)\}/.test(prod), 'Sargasses_PROD : onLead appelle submitLead (Apps Script + Supabase), pas un stub')

  console.log(`\nCHAT_LEAD_CAPTURE_TESTS PASS (${n} assertions)`)
}

main().catch((err) => { console.error(err); process.exit(1) })
