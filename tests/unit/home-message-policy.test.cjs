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
 *   1. l'ordre de priorité est STRICT et stable : cookies (légal) >
 *      reprise de paiement > pass expiré > renouvellement > offre
 *      persistante > exit > push > découverte ;
 *   2. hero et bandeau premium ne sont JAMAIS visibles ensemble (une seule
 *      offre persistante) ;
 *   3. un bandeau monétaire (reprise/pass) supprime hero, bandeau et pastille ;
 *   4. la pastille de découverte n'apparaît que si rien d'autre n'est visible ;
 *   5. le câblage réel dans Sargasses_PROD.jsx utilise cette politique (hero,
 *      pastille, `blocked` du bandeau premium, PushPrimer, surfaces de
 *      sortie, bannière cookies, bandeaux pass) et les déclencheurs
 *      transitoires diffèrent SANS consommer leur garde 1×/session ;
 *   8. régression capture Guadeloupe 2026-12-28 : cookies en attente +
 *      premium + push + exit candidats ⇒ seule la bannière cookies
 *      s'affiche ; après le choix, une seule des autres à la fois.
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
  ['cookie_consent', 'payment_recovery', 'pass_expired', 'pass_renew',
   'persistent_offer', 'exit_intent', 'push_primer', 'discovery'],
  'l\'ordre de priorité est le contrat : cookies > reprise > expiré > renouvellement > offre > exit > push > découverte')

assert.equal(pickHomeMessage({}), null, 'aucun message => null')
assert.equal(pickHomeMessage({ discovery: true, persistent_offer: true, pass_renew: true, pass_expired: true, payment_recovery: true }),
  'payment_recovery', 'la reprise de paiement gagne sur tout')
assert.equal(pickHomeMessage({ discovery: true, persistent_offer: true, pass_renew: true, pass_expired: true }),
  'pass_expired', 'le pass expiré gagne sur renouvellement/offre/découverte')
assert.equal(pickHomeMessage({ discovery: true, persistent_offer: true, pass_renew: true }),
  'pass_renew', 'le renouvellement gagne sur offre/découverte')
assert.equal(pickHomeMessage({ discovery: true, persistent_offer: true }),
  'persistent_offer', 'l\'offre gagne sur la découverte')
assert.equal(pickHomeMessage({ discovery: true, push_primer: true, exit_intent: true,
  persistent_offer: true, pass_renew: true, pass_expired: true,
  payment_recovery: true, cookie_consent: true }),
  'cookie_consent', 'le consentement cookies (légal) gagne sur tout')
assert.equal(pickHomeMessage({ discovery: true, push_primer: true, exit_intent: true }),
  'exit_intent', 'la sortie gagne sur push et découverte')
assert.equal(pickHomeMessage({ discovery: true, push_primer: true }),
  'push_primer', 'push gagne sur la découverte')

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
  const r = resolveHomeMessages({ [key]: true, hero: true, premiumBanner: true, exitIntent: true, pushPrimer: true, discovery: true })
  assert.equal(r.active, id, `${key} doit être le message actif`)
  assert.equal(r.moneyBanner, true)
  assert.equal(r.hero, false, `${key} : pas de hero en même temps`)
  assert.equal(r.premiumBanner, false, `${key} : pas de bandeau premium en même temps`)
  assert.equal(r.discoveryHint, false, `${key} : pas de pastille en même temps`)
  assert.equal(r.exitIntent, false, `${key} : pas de surface de sortie en même temps`)
  assert.equal(r.pushPrimer, false, `${key} : pas de push en même temps`)
  assert.equal(r.transientAllowed, false, `${key} : aucune transitoire admissible`)
}

// ── 4. Découverte seule ─────────────────────────────────────────────────────
const discoveryOnly = resolveHomeMessages({ discovery: true })
assert.equal(discoveryOnly.discoveryHint, true)
assert.equal(discoveryOnly.active, 'discovery')
const nothing = resolveHomeMessages({})
assert.equal(nothing.active, null)
assert.deepEqual([nothing.hero, nothing.premiumBanner, nothing.discoveryHint, nothing.moneyBanner], [false, false, false, false])
assert.deepEqual([nothing.cookieConsent, nothing.exitIntent, nothing.pushPrimer], [false, false, false])
assert.equal(nothing.transientAllowed, true, 'rien de candidat : une transitoire peut s\'admettre')

// ── 4bis. Cookies d'abord (régression capture Guadeloupe 2026-12-28) ────────
// PushPrimer (haut) + PremiumBanner (bas-gauche) + toast de sortie
// (bas-droite) + bannière cookies simultanés : tant que le consentement
// n'est pas choisi, TOUT le reste est différé.
const stacked = resolveHomeMessages({
  cookiePending: true, premiumBanner: true, pushPrimer: true, exitIntent: true,
  hero: true, recovery: true, discovery: true,
})
assert.equal(stacked.active, 'cookie_consent', 'cookies en attente : seule surface active')
assert.equal(stacked.cookieConsent, true)
assert.deepEqual(
  [stacked.moneyBanner, stacked.hero, stacked.premiumBanner,
   stacked.exitIntent, stacked.pushPrimer, stacked.discoveryHint],
  [false, false, false, false, false, false],
  'cookies en attente : premium/push/exit/hero/pass/découverte différés')
assert.equal(stacked.transientAllowed, false, 'aucune transitoire admissible avant le choix cookies')

// Après le choix : hero OU premium, et push/exit seulement si rien d'autre.
const afterConsent = resolveHomeMessages({ premiumBanner: true, pushPrimer: true, exitIntent: true })
assert.equal(afterConsent.premiumBanner, true, 'après consentement, le bandeau premium est la surface')
assert.deepEqual([afterConsent.exitIntent, afterConsent.pushPrimer], [false, false],
  'premium candidat : exit et push différés, jamais empilés')
assert.equal(afterConsent.transientAllowed, false)
const heroFirst = resolveHomeMessages({ hero: true, premiumBanner: true, pushPrimer: true, exitIntent: true })
assert.equal(heroFirst.hero, true)
assert.deepEqual([heroFirst.premiumBanner, heroFirst.exitIntent, heroFirst.pushPrimer],
  [false, false, false], 'hero candidat : premium/exit/push différés')

// Rien d'autre de candidat : exit avant push, jamais les deux.
const exitOnly = resolveHomeMessages({ exitIntent: true, pushPrimer: true, discovery: true })
assert.equal(exitOnly.active, 'exit_intent')
assert.deepEqual([exitOnly.exitIntent, exitOnly.pushPrimer, exitOnly.discoveryHint],
  [true, false, false], 'exit seul : push et pastille différés')
const pushOnly = resolveHomeMessages({ pushPrimer: true, discovery: true })
assert.equal(pushOnly.active, 'push_primer')
assert.deepEqual([pushOnly.pushPrimer, pushOnly.discoveryHint], [true, false],
  'push seul : pastille différée')

// ── 5. Câblage réel dans le parent ──────────────────────────────────────────
const rawProd = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')
const prod = rawProd.replace(/\r\n/g, '\n')
assert.match(prod, /import \{ resolveHomeMessages \} from "\.\/lib\/home-message-policy\.mjs"/,
  'Sargasses_PROD doit importer la politique')
assert.match(prod, /const _homeMsgs = resolveHomeMessages\(_homeMsgInputs\)/,
  'la politique doit être résolue une fois par rendu')
assert.match(prod, /cookiePending: !cookieConsent/,
  'le consentement cookies en attente doit alimenter la politique')
assert.match(prod, /exitIntent: showExitVeilleur \|\| showExitCap \|\| showExitNudge/,
  'carte Veilleur, bande email et toast pass = une seule surface exit_intent')
assert.match(prod, /pushPrimer: showPushPrimer/,
  'le PushPrimer doit alimenter la politique')
assert.match(prod, /premiumBanner: _premiumBannerCandidate\(showPremium\)/,
  'le bandeau premium candidat = réellement affichable (bloqueurs inclus)')
assert.match(prod, /\{_homeMsgs\.hero&&\(/, 'le hero doit être monté via _homeMsgs.hero')
assert.match(prod, /\{_homeMsgs\.discoveryHint&&\(/, 'la pastille doit être montée via _homeMsgs.discoveryHint')
assert.match(prod, /blocked=\{[^}]*\|!_homeMsgs\.premiumBanner\}/,
  'le bandeau premium doit être bloqué quand il n\'est pas le message actif')
assert.match(prod, /\{showPushPrimer&&_homeMsgs\.pushPrimer&&\(/,
  'le PushPrimer doit être monté via _homeMsgs.pushPrimer')
assert.match(prod, /showExitVeilleur&&[^)]*_homeMsgs\.exitIntent&&\(/,
  'la carte Veilleur de sortie doit être montée via _homeMsgs.exitIntent')
assert.match(prod, /showExitCap&&[^)]*_homeMsgs\.exitIntent&&\(/,
  'la bande email de sortie doit être montée via _homeMsgs.exitIntent')
assert.match(prod, /\{_homeMsgs\.cookieConsent&&!showHero/,
  'la bannière cookies doit être montée via _homeMsgs.cookieConsent')
for (const banner of ['showRecoveryBanner', 'showPassExpired', 'showPassRenew']) {
  assert.ok(prod.includes(`{${banner}&&_homeMsgs.moneyBanner&&`),
    `${banner} doit être différé tant que les cookies sont en attente`)
}
// Déclencheurs : différer SANS consommer les gardes 1×/session.
assert.match(prod, /if\(!gate\.transientAllowed\)return/,
  'exit/jeu/attract doivent différer quand une autre surface est candidate')
assert.match(prod, /pushGateRef\.current = _homeMsgs\.transientAllowed/,
  'la porte d\'admission push doit suivre la politique')
assert.equal((prod.match(/if\(!pushGateRef\.current\)return/g) || []).length, 2,
  'les deux déclencheurs push (moment de valeur + fallback) doivent différer')
const nudgeAdmission = prod.indexOf(').transientAllowed)return')
const nudgeConsume = prod.indexOf('sessionStorage.setItem("sg_exitnudge_shown","1")')
assert.ok(nudgeAdmission >= 0 && nudgeConsume > nudgeAdmission,
  'le toast de sortie vérifie la surface unique AVANT de consommer sa garde 1×/session')

// ── 6. Rollbacks existants préservés ────────────────────────────────────────
for (const flag of ['homeherov2=0', 'pbanner=0', 'mapchrome=0', 'passrenew=0', 'exit_veilleur=0', 'exitnudge=0']) {
  assert.ok(prod.includes(flag), `rollback ${flag} doit rester présent`)
}

// ── 7. Aucune dépendance money-path / prix ajoutée ──────────────────────────
const policy = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'home-message-policy.mjs'), 'utf8')
assert.ok(!/mollie|stripe|paypal|checkout|pricing|formatCents|passBaseCents/i.test(policy),
  'la politique de messages ne touche ni au paiement ni aux prix')
assert.ok(!/^import /m.test(policy), 'le module est autonome : zéro import')

console.log('home-message-policy : OK (cookies d\'abord, priorité stricte, surface unique, câblage, rollbacks)')
