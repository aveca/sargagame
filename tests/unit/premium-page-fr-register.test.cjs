#!/usr/bin/env node
'use strict'

/**
 * premium-page-fr-register.test.cjs
 *
 * DÉFAUT RÉEL (2026-12-14, HTML généré de /premium/) : la page d'achat FR
 * mélangeait les registres SUR LA MÊME PAGE - « Voyez l'état… », « Ce que
 * votre pass ouvre », « Votre email », « Entrez un email valide. »,
 * « Choisissez d'abord une offre. », « Réessayez. » (vous) à côté de
 * « Alerte si ta plage bascule » (tu). Le reste du produit parle « tu »
 * (/offres/ : « Tu choisis ton pass », « Ton accès s'ouvre… »).
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. la page FR ne contient AUCUNE forme de vouvoiement (vous/votre/vos) ;
 *   2. les actions et messages sont au tutoiement (formes exactes) ;
 *   3. EN/ES conservent leurs messages localisés (aucune régression) ;
 *   4. caisse et catalogue de prix INCHANGÉS.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage, OFFERS, USD_OFFERS } = require('../../scripts/lib/premium-page.cjs')
const { offerLang } = require('../../scripts/lib/commercial-catalog.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']
const region = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))

// Formes exactes attendues au tutoiement sur la page FR.
const FR_EXPECT = [
  "Vois l'état de chaque plage",
  'Ce que ton pass ouvre',
  'Ton email (pour recevoir l’accès)',
  'Entre un email valide.',
  'Choisis d’abord une offre.',
  'Paiement impossible. Réessaie.',
  'Alerte si ta plage bascule',
]

let frSeen = 0
for (const id of REGIONS) {
  const r = region(id)
  const lang = offerLang(r)
  const html = buildPage(Object.assign({}, r, { primaryLang: lang }))

  if (lang === 'fr') {
    frSeen++
    assert.doesNotMatch(html, /\b(vous|votre|vos)\b/i,
      id + ' : le registre FR doit rester au tutoiement (aucun vous/votre/vos)')
    for (const s of FR_EXPECT) {
      assert.ok(html.includes(s), id + ' : forme attendue au tutoiement manquante : ' + s)
    }
  } else if (lang === 'en') {
    assert.ok(html.includes('Choose an offer first.'), id + ' : message de sélection EN conservé')
    assert.ok(html.includes('Enter a valid email.'), id + ' : message email EN conservé')
  } else {
    assert.ok(html.includes('Elige primero una oferta.'), id + ' : message de selección ES conservado')
    assert.ok(html.includes('Ingresa un email válido.'), id + ' : message email ES conservé')
  }

  // ── 4. caisse inchangée (aucun prix/logique de paiement touché) ──────────
  assert.ok(html.includes("fetch('/api/mollie.php'"), id + ' : la caisse reste /api/mollie.php')
  assert.ok(html.includes("action: 'create_payment'"), id + ' : action create_payment inchangée')
  assert.ok(
    html.includes('pass: selected.pass') && html.includes('cur: selected.cur') &&
    html.includes('cents: Number(selected.cents)') && html.includes('email: email.value'),
    id + ' : payload create_payment inchangé')
}

assert.ok(frSeen >= 1, 'au moins une région FR doit être générée')
assert.deepStrictEqual(OFFERS.map(o => [o.pass, o.cents]), [['trip7', 799], ['p30', 1499], ['season', 2499]],
  'les offres EUR ne changent pas dans ce cycle')
assert.deepStrictEqual(USD_OFFERS.map(o => [o.pass, o.cents]), [['trip7', 899], ['p30', 1699], ['season', 2799]],
  'les offres USD ne changent pas dans ce cycle')

console.log('OK /premium/ FR : registre unique au tutoiement (aucun vous/votre/vos)')
console.log('OK /premium/ EN+ES : messages localisés conservés')
console.log('OK /premium/ : caisse et catalogue de prix inchangés')
