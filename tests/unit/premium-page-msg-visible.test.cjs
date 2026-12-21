#!/usr/bin/env node
'use strict'

/**
 * premium-page-msg-visible.test.cjs
 *
 * DÉFAUT MESURÉ (2026-12-21, live sargasses-martinique.com/premium/,
 * Playwright mobile 390x844, taps coordonnées réels) :
 *   #payForm est sticky en bas (email y=692, Payer y=752, visibles dès
 *   l'arrivée), mais #msg vivait HORS du formulaire, dans le flux après
 *   les offres. Tap « Payer 14,99 € » sans email (ou email invalide) :
 *   l'erreur « Entre un email valide. » s'affichait à y=1373, soit 529 px
 *   sous le viewport (844), scrollY inchangé, puis auto-masquée après 5 s.
 *   Retour visible pour l'utilisateur : AUCUN — bouton mort apparent,
 *   exactement le symptôme « clics CTA, checkout jamais ouvert ».
 *   Même sort pour « Choisis d'abord une offre. » et
 *   « Paiement impossible. Réessaie. » (même showMsg, même #msg).
 *
 * CONTRAT VERROUILLÉ ICI (6 régions) :
 *   1. #msg est DANS #payForm, avant le champ email : sur mobile il hérite
 *      du sticky et apparaît là où l'utilisateur vient de taper ;
 *   2. #msg garde role="status" + aria-live="polite" ;
 *   3. le chemin de paiement est INCHANGÉ (POST /api/mollie.php
 *      create_payment, mêmes champs) — prix/offres/checkout intouchés.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']

for (const id of REGIONS) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
  const html = buildPage(region, { trackRecord: null })

  const formStart = html.indexOf('<form id="payForm">')
  const formEnd = html.indexOf('</form>', formStart)
  const msgAt = html.indexOf('<div id="msg" class="msg" role="status" aria-live="polite">')
  const emailAt = html.indexOf('<input type="email" id="email"')
  const payAt = html.indexOf('id="payBtn"')

  assert.ok(formStart !== -1 && formEnd !== -1, `${id}: #payForm doit exister`)
  assert.ok(msgAt !== -1, `${id}: #msg live doit exister`)
  assert.ok(msgAt > formStart && msgAt < formEnd,
    `${id}: #msg doit être DANS #payForm (sticky mobile), pas dans le flux sous le viewport`)
  assert.ok(msgAt < emailAt && emailAt < payAt,
    `${id}: ordre attendu dans le sticky : #msg, email, bouton Payer`)

  // Chemin de paiement inchangé
  assert.ok(html.includes("fetch('/api/mollie.php'"), `${id}: POST /api/mollie.php doit rester`)
  assert.ok(html.includes("action: 'create_payment'"), `${id}: action create_payment doit rester`)
  assert.ok(html.includes('pass: selected.pass') && html.includes('email: email.value'),
    `${id}: payload create_payment inchangé`)
}

console.log('premium-page-msg-visible: OK (6 régions, #msg dans le sticky #payForm)')
