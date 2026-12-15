#!/usr/bin/env node
'use strict'

/**
 * home-message-policy.test.cjs — verrou SARG-HOME-FIRSTSCREEN-OVERHAUL-20261216-01.
 *
 * DÉFAUT MESURÉ (Chromium 390x844, build local, 2026-12-16) : 5 incitations
 * simultanées sur le premier écran (hero + bandeau premium + pastille
 * « Tape une plage » + FABs + alerte de fraîcheur), dont deux messages qui se
 * chevauchent (bandeau premium × pastille : 7 267 px²) et deux offres
 * concurrentes (CTA du hero + bandeau premium).
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. l'ordre de priorité est STRICT et stable : reprise de paiement >
 *      pass expiré > renouvellement > offre persistante > découverte ;
 *   2. hero et bandeau premium ne sont JAMAIS visibles ensemble (une seule
 *      offre persistante) ;
 *   3. un bandeau monétaire (reprise/pass) supprime hero, bandeau et pastille ;
 *   4. la pastille de découverte n'apparaît que si rien d'autre n'est visible ;
 *   5. le câblage réel dans Sargasses_PROD.jsx utilise cette politique (hero,
 *      pastille, `blocked` du bandeau premium) ;
 *   6. les rollbacks existants restent intacts (?homeherov2=0, ?pbanner=0,
 *      ?mapchrome=0, ?passrenew=0) ;
 *   7. la politique ne touche NI prix, NI paiement (aucun import money-path).
 *
 * Mutation-testé : inverser deux priorités, ou faire rendre hero+bannière
 * ensemble, fait échouer ce fichier.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const { HOME_MESSAGE_PRIORITY, pickHomeMessage, resolveHomeMessages } =
  require(path.join(ROOT, 'src', 'lib', 'home-message-policy.mjs'))

// ── 1. Ordre de priorité strict ──────────────────────────────────────────────
assert.deepEqual(HOME_MESSAGE_PRIORITY,
  ['payment_recovery', 'pass_expired', 'pass_renew', 'persistent_offer', 'discovery'],
  'l\'ordre de priorité est le contrat : reprise > expiré > renouvellement > offre > découverte')

assert.equal(pickHomeMessage({}), null, 'aucun message => null')
assert.equal(pickHomeMessage({ discovery: true, persistent_offer: true, pass_renew: true, pass_expired: true, payment_recovery: true }),
  'payment_recovery', 'la reprise de paiement gagne sur tout')
assert.equal(pickHomeMessage({ discovery: true, persistent_offer: true, pass_renew: true, pass_expired: true }),
  'pass_expired', 'le pass expiré gagne sur renouvellement/offre/découverte')
assert.equal(pickHomeMessage({ discovery: true, persistent_offer: true, pass_renew: true }),
  'pass_renew', 'le renouvellement gagne sur offre/découverte')
assert.equal(pickHomeMessage({ discovery: true, persistent_offer: true }),
  'persistent_offer', 'l\'offre gagne sur la découverte')

// ── 2. Hero et bandeau premium : jamais ensemble ────────────────────────────
const bothOffers = resolveHomeMessages({ hero: true, premiumBanner: true })
assert.equal(bothOffers.hero, true, 'le hero est l\'offre persistante prioritaire')
assert.equal(bothOffers.premiumBanner, false, 'le bandeau premium cède la place au hero')
assert.equal(bothOffers.active, 'persistent_offer')

const bannerOnly = resolveHomeMessages({ premiumBanner: true, discovery: true })
assert.equal(bannerOnly.premiumBanner, true)
assert.equal(bannerOnly.discoveryHint, false, 'la pastille ne s\'empile pas sur le bandeau')

// ── 3. Un bandeau monétaire supprime les autres incitations ─────────────────
for (const [key, id] of [['recovery', 'payment_recovery'], ['passExpired', 'pass_expired'], ['passRenew', 'pass_renew']]) {
  const r = resolveHomeMessages({ [key]: true, hero: true, premiumBanner: true, discovery: true })
  assert.equal(r.active, id, `${key} doit être le message actif`)
  assert.equal(r.moneyBanner, true)
  assert.equal(r.hero, false, `${key} : pas de hero en même temps`)
  assert.equal(r.premiumBanner, false, `${key} : pas de bandeau premium en même temps`)
  assert.equal(r.discoveryHint, false, `${key} : pas de pastille en même temps`)
}

// ── 4. Découverte seule ─────────────────────────────────────────────────────
const discoveryOnly = resolveHomeMessages({ discovery: true })
assert.equal(discoveryOnly.discoveryHint, true)
assert.equal(discoveryOnly.active, 'discovery')
const nothing = resolveHomeMessages({})
assert.equal(nothing.active, null)
assert.deepEqual([nothing.hero, nothing.premiumBanner, nothing.discoveryHint, nothing.moneyBanner], [false, false, false, false])

// ── 5. Câblage réel dans le parent ──────────────────────────────────────────
const rawProd = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')
const prod = rawProd.replace(/\r\n/g, '\n')
assert.match(prod, /import \{ resolveHomeMessages \} from "\.\/lib\/home-message-policy\.mjs"/,
  'Sargasses_PROD doit importer la politique')
assert.match(prod, /const _homeMsgs = resolveHomeMessages\(\{/,
  'la politique doit être résolue une fois par rendu')
assert.match(prod, /\{_homeMsgs\.hero&&\(/, 'le hero doit être monté via _homeMsgs.hero')
assert.match(prod, /\{_homeMsgs\.discoveryHint&&\(/, 'la pastille doit être montée via _homeMsgs.discoveryHint')
assert.match(prod, /blocked=\{[^}]*\|!_homeMsgs\.premiumBanner\}/,
  'le bandeau premium doit être bloqué quand il n\'est pas le message actif')

// ── 6. Rollbacks existants préservés ────────────────────────────────────────
for (const flag of ['homeherov2=0', 'pbanner=0', 'mapchrome=0', 'passrenew=0']) {
  assert.ok(prod.includes(flag), `rollback ${flag} doit rester présent`)
}

// ── 7. Aucune dépendance money-path / prix ajoutée ──────────────────────────
const policy = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'home-message-policy.mjs'), 'utf8')
assert.ok(!/mollie|stripe|paypal|checkout|pricing|formatCents|passBaseCents/i.test(policy),
  'la politique de messages ne touche ni au paiement ni aux prix')
assert.ok(!/^import /m.test(policy), 'le module est autonome : zéro import')

console.log('home-message-policy : OK (priorité stricte, messages exclusifs, câblage, rollbacks)')
