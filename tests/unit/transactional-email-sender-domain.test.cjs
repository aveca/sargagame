'use strict'
/**
 * Garde-fou expediteur transactionnel (decision fondateur 2026-12-19).
 * Seul sargasses-martinique.com est verifie chez Resend ; tout expediteur
 * @<autre domaine> dans le worker sg-payments serait refuse par Resend.
 * Ce test echoue si un expediteur non verifie reapparait dans le chemin
 * d'envoi (cascade Namecheap/SendPulse/Brevo/Resend, Pro, B2B).
 */
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'workers', 'sg-payments', 'index.js'), 'utf8')
let n = 0
const check = (cond, label) => { n++; assert.ok(cond, label); console.log('OK ' + label) }

// Liste des domaines verifies explicite et limitee a Martinique pour l'instant.
const m = src.match(/var RESEND_VERIFIED_DOMAINS = \[([^\]]*)\];/)
check(!!m, 'RESEND_VERIFIED_DOMAINS declare')
const verified = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1])
check(JSON.stringify(verified) === JSON.stringify(['sargasses-martinique.com']),
  'domaines verifies Resend = Martinique seul (a etendre apres verification reelle)')

const from = src.match(/var TRANSACTIONAL_FROM_ADDRESS = "([^"]+)";/)
check(!!from, 'TRANSACTIONAL_FROM_ADDRESS declare')
check(verified.includes(from[1].split('@')[1]), 'expediteur sur un domaine verifie: ' + from[1])

// Aucun expediteur construit depuis le domaine/host d'achat.
check(!/alerte@\$\{/.test(src), 'aucun expediteur alerte@${domaine}')
check(!/alerte@"\s*\+/.test(src), 'aucun expediteur alerte@" + host')
check(!/from:\s*`[^`]*@\$\{/.test(src), 'aucun from: template avec domaine dynamique')
check(!/email:\s*`[^`]*@\$\{/.test(src), 'aucun email: template avec domaine dynamique')

// Tous les envois passent par la constante / le helper.
check((src.match(/transactionalFrom\(/g) || []).length >= 4, 'transactionalFrom utilise (Resend, Pro, B2B, Stripe Pro)')
check((src.match(/TRANSACTIONAL_FROM_ADDRESS/g) || []).length >= 4, 'constante utilisee dans la cascade fournisseurs')
check(/reply_to: TRANSACTIONAL_REPLY_TO/.test(src), 'reply_to support pose sur les envois Resend')

console.log(`TRANSACTIONAL_EMAIL_SENDER_DOMAIN PASS (${n} assertions)`)
