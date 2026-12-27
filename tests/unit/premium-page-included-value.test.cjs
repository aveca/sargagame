#!/usr/bin/env node
'use strict'

/**
 * premium-page-included-value.test.cjs
 *
 * DÉFAUT RÉEL (mesuré 2026-12-10, HTML généré) : /premium/ ne disait AU CLIENT
 * ni ce qu'un pass ouvre concrètement, ni que les trois passes ont les mêmes
 * fonctions, ni ce qui se passe quand l'observation satellite est ancienne.
 * La page n'avait qu'une ligne de sous-titre avant la grille de prix.
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. un bloc « Ce que ton pass ouvre » précède la grille d'offres, pour les
 *      6 régions, dans la langue réellement servie (offerLang) ;
 *   2. les 2 fonctions listées sont celles déjà verrouillées par le comparatif
 *      audité du paywall (PremiumModal, TASK-P1-014) : prévision 7 jours et
 *      alerte de bascule de plage ;
 *   3. la note « mêmes fonctions, seule la durée change » et la limite honnête
 *      sur l'observation ancienne sont présentes (mêmes promesses que /offres/) ;
 *   4. AUCUN claim de plus : le bloc n'ajoute ni lien, ni script, ni événement
 *      de tracking, ni chiffre ;
 *   5. le catalogue de prix embarqué et le payload create_payment sont
 *      INCHANGÉS (aucun prix, aucune caisse touchée).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage, OFFERS, USD_OFFERS } = require('../../scripts/lib/premium-page.cjs')
const { offerLang } = require('../../scripts/lib/commercial-catalog.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const loadRegion = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))

const EXPECT = {
  fr: {
    h: 'Ce que ton pass ouvre',
    f1: 'Prévision 7 jours, plage par plage',
    f2: 'Alerte si ta plage bascule',
    same: 'Les trois passes ouvrent exactement les mêmes fonctions',
    limit: "l'observation satellite est ancienne, le verdict est suspendu",
  },
  en: {
    h: 'What your pass unlocks',
    f1: '7-day forecast, beach by beach',
    f2: 'Alert when your beach flips',
    same: 'All three passes unlock exactly the same features',
    limit: 'satellite observation is old, the verdict is paused',
  },
  es: {
    h: 'Lo que abre tu pase',
    f1: 'Pronóstico de 7 días, playa por playa',
    f2: 'Alerta si tu playa cambia',
    same: 'Los tres pases abren exactamente las mismas funciones',
    limit: 'observación satelital es antigua, el veredicto se suspende',
  },
}

const ALL = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']

for (const id of ALL) {
  const region = loadRegion(id)
  const lang = offerLang(region)
  const html = buildPage(Object.assign({}, region, { primaryLang: lang }))
  const exp = EXPECT[lang]

  // ── 1. le bloc existe, localisé, et précède la grille d'offres ───────────
  const section = html.match(/<section class="incl"[\s\S]*?<\/section>/)
  assert.ok(section, id + ' : bloc « inclus » présent')
  const block = section[0]
  for (const key of ['h', 'f1', 'f2', 'same', 'limit']) {
    assert.ok(block.includes(exp[key]), id + ' [' + lang + '] : texte manquant ' + key)
  }
  assert.ok(
    html.indexOf('<section class="incl"') < html.indexOf('<div class="offers" id="offers">'),
    id + ' : le bloc de valeur doit précéder les prix'
  )
  assert.ok(block.includes('aria-labelledby="incl-h"') && block.includes('<h2 id="incl-h">'), id + ' : titre de section accessible')

  // ── 4. aucun claim/lien/script/tracking de plus dans le bloc ─────────────
  assert.doesNotMatch(block, /href=|<script|sgTrack|https?:\/\//, id + ' : le bloc ne doit ajouter ni lien, ni script, ni tracking, ni URL')
  assert.doesNotMatch(block, /[0-9]+\s*(%|€|\$)/, id + ' : aucun chiffre ou prix inventé dans le bloc')

  // ── 5. catalogue embarqué inchangé (prix inchangés) ──────────────────────
  const catalogue = JSON.parse(html.match(/const CATALOGUE = (\{[^;]*\});/)[1])
  assert.deepEqual(catalogue.eur.map((o) => [o.pass, o.cents]), [['trip7', 799], ['p30', 1499], ['season', 2499]], id + ' : catalogue EUR inchangé')
  assert.deepEqual(catalogue.usd.map((o) => [o.pass, o.cents]), [['trip7', 899], ['p30', 1699], ['season', 2799]], id + ' : catalogue USD inchangé')
  assert.ok(html.includes("fetch('/api/mollie.php'"), id + ' : la caisse reste /api/mollie.php')
  assert.ok(html.includes("action: 'create_payment'"), id + ' : action create_payment inchangée')
  assert.ok(
    html.includes('pass: selected.pass') && html.includes('cur: selected.cur') &&
    html.includes('cents: Number(selected.cents)') && html.includes('email: email.value'),
    id + ' : payload de paiement inchangé'
  )
}

// ── 5b. les 3 passes et leurs montants restent la grille officielle ─────────
assert.deepEqual(OFFERS.map((o) => [o.pass, o.cents]), [['trip7', 799], ['p30', 1499], ['season', 2499]])
assert.deepEqual(USD_OFFERS.map((o) => [o.pass, o.cents]), [['trip7', 899], ['p30', 1699], ['season', 2799]])

// ── 2. les 2 fonctions listées sont celles du comparatif audité du paywall ─
// Même source de vérité que PremiumModal (TASK-P1-014) : si la page vend autre
// chose que ce que le paywall a audité, ce test casse.
const modal = fs.readFileSync(path.join(ROOT, 'src/PremiumPaywallShared.jsx'), 'utf8')
assert.match(modal, /CompareRow lang=\{lang\} ink=\{ink\} label=\{_t\(lang,\s*"Prévision 7 jours",\s*"7-day forecast",\s*"Pronóstico 7 días"\)\} free=\{false\} pro=\{true\}\s*\/>/)
assert.match(modal, /CompareRow lang=\{lang\} ink=\{ink\} label=\{_t\(lang,\s*"Alerte si ta plage bascule",\s*"Alert when your beach flips",\s*"Alerta si tu playa cambia"\)\} free=\{false\} pro=\{true\}\s*\/>/)

console.log('PREMIUM_PAGE_INCLUDED_VALUE PASS')
console.log('OK : bloc « inclus » localisé sur les 6 régions, avant les prix')
console.log('OK : mêmes fonctions sur les 3 passes + limite honnête sur observation ancienne')
console.log('OK : zéro lien/script/tracking/chiffre ajouté, prix et payload inchangés')
