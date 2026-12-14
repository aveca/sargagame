#!/usr/bin/env node
'use strict'

/**
 * premium-page-form-semantics.test.cjs
 *
 * DÉFAUTS MESURÉS (2026-12-14, build local MQ, Playwright iPhone 12 390x844,
 * navigateur réel sur /premium/) :
 *   1. Entrée dans le champ email après avoir choisi une offre → le navigateur
 *      soumet implicitement le formulaire (aucun bouton submit) : la page
 *      RECHARGE (/premium/?), l'offre sélectionnée repasse à aria-pressed=false,
 *      l'email saisi est vidé, aucun message n'explique la perte.
 *      Mesure avant : urlAfter=http://localhost/premium/? · offerStillSelected=false
 *      · emailValueAfter="" · navigated=true.
 *   2. Le <label> n'est associé à aucun champ : label.htmlFor="" et
 *      input.labels.length=0 → le clic sur le libellé ne focalise pas l'input et
 *      les lecteurs d'écran annoncent « champ de saisie » sans nom.
 *   3. L'input email n'a pas d'autocomplete → pas de remplissage automatique
 *      de l'email sur mobile (ressaisie inutile avant paiement).
 *   4. #msg (messages d'erreur de paiement) n'a ni role ni aria-live → les
 *      erreurs ne sont jamais annoncées aux lecteurs d'écran.
 *
 * CONTRAT VERROUILLÉ ICI (6 régions, 3 langues servies) :
 *   1. <label for="email"> et <input id="email" autocomplete="email"> ;
 *   2. #msg porte role="status" et aria-live="polite" ;
 *   3. la soumission du formulaire est interceptée (preventDefault) et rejoue
 *      EXACTEMENT le même gestionnaire que le clic sur #payBtn (aucune
 *      deuxième logique de paiement) ;
 *   4. le chemin de paiement est INCHANGÉ : POST /api/mollie.php action
 *      create_payment avec pass/cur/cents/email du catalogue.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']

const seenLangs = new Set()
for (const id of REGIONS) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
  seenLangs.add(region.primaryLang)
  const html = buildPage(region, { trackRecord: null })

  // ── 1. label associé + autocomplete email ────────────────────────────────
  assert.match(html, /<label for="email"/,
    `${id}: le label email doit être associé au champ (for="email")`)
  assert.match(html, /<input type="email" id="email"[^>]*autocomplete="email"/,
    `${id}: l'input email doit déclarer autocomplete="email"`)

  // ── 2. messages annoncés ─────────────────────────────────────────────────
  assert.match(html, /<div id="msg" class="msg" role="status" aria-live="polite">/,
    `${id}: #msg doit être une zone live (role="status" aria-live="polite")`)

  // ── 3. Entrée ≠ rechargement : la soumission rejoue le clic payBtn ───────
  assert.ok(html.includes("document.getElementById('payForm').addEventListener('submit', function(e){ e.preventDefault(); btn.click(); })"),
    `${id}: la soumission du formulaire doit être interceptée et déléguée au gestionnaire de #payBtn`)
  assert.ok(html.indexOf('const btn = document.getElementById(\'payBtn\')') < html.indexOf("addEventListener('submit'"),
    `${id}: l'interception de soumission doit être posée après la définition de btn`)

  // ── 4. chemin de paiement INCHANGÉ ───────────────────────────────────────
  assert.ok(html.includes("fetch('/api/mollie.php'"), `${id}: le POST /api/mollie.php doit rester`)
  assert.ok(html.includes("action: 'create_payment'"), `${id}: action create_payment doit rester`)
  assert.ok(html.includes('pass: selected.pass') && html.includes('cur: selected.cur') &&
    html.includes('cents: Number(selected.cents)') && html.includes('email: email.value'),
    `${id}: le payload create_payment (pass/cur/cents/email) doit rester identique`)
}

assert.deepStrictEqual(
  [...seenLangs].sort(),
  ['en', 'es', 'fr'],
  'les 6 régions doivent couvrir les 3 langues servies (fr, en, es)'
)

console.log('OK premium-page: label email associé, autocomplete email, #msg en zone live')
console.log('OK premium-page: Entrée interceptée (preventDefault) et déléguée au même gestionnaire que #payBtn')
console.log('OK premium-page: payload create_payment et endpoint de paiement inchangés')
