#!/usr/bin/env node
'use strict'

/**
 * premium-page-selection-feedback.test.cjs
 *
 * DÉFAUT RÉEL (code, page /premium/ générée par scripts/lib/premium-page.cjs,
 * livrée aux 6 régions par prepare-ftp → writeCommercialPages) :
 *   la sélection d'une offre ajoutait la classe `.active` mais AUCUNE règle CSS
 *   `.buy.active` n'existait → zéro retour visuel au clic ; le bouton n'exposait
 *   aucun état (pas d'aria-pressed) ; et « Paiement sécurisé Mollie » cliqué sans
 *   offre sélectionnée affichait « Entre un email valide. » même avec un email
 *   valide (mauvais message, mauvaise action suggérée).
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. `.buy.active` a une règle CSS visible (outline) ;
 *   2. chaque bouton d'offre porte aria-pressed="false", et la sélection passe
 *      l'élu à "true" / remet les autres à "false" ;
 *   3. sans offre sélectionnée, le message est « Choisis d’abord une offre. »
 *      (localisé), jamais le message email ;
 *   4. le message email reste utilisé quand une offre EST sélectionnée
 *      (l'ordre des deux gardes est vérifié) ;
 *   5. le chemin de paiement est INCHANGÉ : POST /api/mollie.php action
 *      create_payment avec pass/cur/cents/email du catalogue.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage, OFFERS, USD_OFFERS } = require('../../scripts/lib/premium-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const region = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))

const mq = buildPage(region('mq'))
const fl = buildPage(region('florida'))

// ── 1. la sélection est VISIBLE (règle CSS réelle) ──────────────────────────
assert.match(mq, /button\.buy\.active\{[^}]*outline:3px solid #FFC72C/,
  'la classe .active posée au clic doit avoir une règle CSS visible (outline)')

// ── 2. état exposé et mis à jour (aria-pressed) ─────────────────────────────
// Le bouton est émis une seule fois dans le template OFFERS.map : c'est le
// template qui doit porter l'état initial, pas N occurrences statiques.
assert.match(mq, /<button class="buy" aria-pressed="false" data-pass="/,
  'le template de bouton d’offre doit exposer aria-pressed="false" à l’état initial')
assert.match(fl, /<button class="buy" aria-pressed="false" data-pass="/,
  'le template USD doit exposer le même état initial')
// S3 : grille statique serveur (3 boutons) + template JS (1) = 4 états
// initiaux aria-pressed="false", un par bouton émis.
assert.strictEqual((mq.match(/aria-pressed="false"/g) || []).length, 4,
  'aria-pressed="false" initial sur chaque bouton statique + le template JS')
assert.ok(mq.includes("b2.setAttribute('aria-pressed','false')"),
  'les offres non sélectionnées doivent repasser à aria-pressed="false"')
assert.ok(mq.includes("b.setAttribute('aria-pressed','true')"),
  'l’offre sélectionnée doit passer à aria-pressed="true"')

// ── 3. sans offre sélectionnée : message honnête, pas le message email ─────
assert.ok(mq.includes("if (!selected) { showMsg(\"Choisis d’abord une offre.\", 'err'); return; }"),
  'sans offre sélectionnée, /premium/ doit dire « Choisis d’abord une offre. »')
assert.ok(fl.includes("if (!selected) { showMsg(\"Choose an offer first.\", 'err'); return; }"),
  'le message de sélection manquante doit être localisé (EN)')

// ── 4. une offre sélectionnée : le message email reste inchangé ────────────
assert.ok(mq.indexOf('if (!selected)') < mq.indexOf("if (!email.value || !email.value.includes('@'))"),
  'la garde « offre non sélectionnée » doit précéder la garde email')
assert.ok(mq.includes("showMsg(\"Entre un email valide.\", 'err')"),
  'email invalide avec une offre sélectionnée : message email conservé')

// ── 5. chemin de paiement INCHANGÉ (aucun prix/logique touché) ─────────────
assert.ok(mq.includes("fetch('/api/mollie.php'"), 'le POST /api/mollie.php doit rester')
assert.ok(mq.includes("action: 'create_payment'"), 'action create_payment doit rester')
assert.ok(mq.includes('pass: selected.pass') && mq.includes('cur: selected.cur') &&
  mq.includes('cents: Number(selected.cents)') && mq.includes('email: email.value'),
  'le payload create_payment (pass/cur/cents/email) doit rester identique')
assert.deepStrictEqual(OFFERS.map(o => [o.pass, o.cents]), [['trip7', 799], ['p30', 1499], ['season', 2499]],
  'les offres EUR ne changent pas dans ce cycle')
assert.deepStrictEqual(USD_OFFERS.map(o => [o.pass, o.cents]), [['trip7', 899], ['p30', 1699], ['season', 2799]],
  'les offres USD ne changent pas dans ce cycle')

console.log('OK : sélection d’offre visible (CSS + aria-pressed) sur /premium/')
console.log('OK : message « Choisissez d’abord une offre. » localisé, message email réservé au champ email')
console.log('OK : payload create_payment et catalogue de prix inchangés')
