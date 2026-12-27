#!/usr/bin/env node
'use strict'
/**
 * paywall-deeplink-value-20261222.test.cjs — garde front deeplink.
 * Baseline 7 j (2026-12-22) : source `deeplink` (?paywall=1 sans utm_source)
 * = 217 ouvertures modale -> 3 clics CTA (1,4 %), tunnel global
 * 1605 -> 34 -> 11 -> 0. Atterrissage froid sans contexte plage.
 * Verrouille : gate strictement deeplink*, titre storytelling + valeur
 * concrete FR/EN/ES, honnetete datee (12-36 h date / >=36 h suspendu,
 * age reel satAge, aucun verdict actuel promis), CTA secondaires
 * duree+prix derives, autres sources inchangees, rollback ?pwdeeplink=0,
 * aucun prix en dur ajoute.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const modal = fs.readFileSync(path.join(ROOT, 'src/PassStorefront.jsx'), 'utf8').replace(/\r\n/g, '\n')

assert.match(modal, /const deeplinkCtx=\(\(\)=>\{try\{return !\/\[\?&\]\pwdeeplink=0/,
  'gate deeplinkCtx + rollback ?pwdeeplink=0 absents')
assert.ok(modal.includes('/^deeplink(_|$)/.test(String(source||""))'),
  'le gate doit etre strictement source deeplink* (autres sources inchangees)')

for (const needle of [
  "Ta plage, 7 jours d'avance", 'Your beach, 7 days ahead', 'Tu playa, 7 días por delante',
  'prévision 7 jours de toutes les plages', '7-day forecast for all beaches',
  'pronóstico de 7 días de todas las playas',
  'verdict daté, pas en direct', 'dated verdict, not live', 'veredicto fechado, no en directo',
  'verdicts suspendus, aucun verdict actuel à vendre',
  'verdicts paused, no current verdict to sell',
  'veredictos suspendidos, sin veredicto actual que vender',
  'data-testid="pass-deeplink-value"',
]) assert.ok(modal.includes(needle), `copie deeplink manquante : ${needle}`)

// Age reel uniquement dans le bloc deeplink (2 branches datees x 3 langues).
const i = modal.indexOf('data-testid="pass-deeplink-value"')
const block = modal.slice(i, modal.indexOf('data-testid="pass-storefront-subtitle"', i))
assert.equal((block.match(/Math\.floor\(satAge\)/g) || []).length, 6,
  'age affiche = satAge reel dans les 3 langues, jamais un nombre en dur')
for (const re of [/temps réel/i, /real[- ]time/i, /tiempo real/i, /dernière chance/i,
  /offre limitée/i, /countdown/i, /(\d+[,.]\d{2})\s*€|€\s*\d|\$\s*\d/]) {
  assert.ok(!re.test(block), `formulation interdite dans le bloc deeplink : ${re}`)
}

// CTA secondaires deeplink : duree + prix derives ; libelle historique conserve
// pour toutes les autres sources (continuite de mesure).
assert.ok(modal.includes('`Débloquer ${days} j — ${price} →`'), 'CTA deeplink FR duree+prix absent')
assert.ok(modal.includes('`Unlock ${days} d — ${price} →`'), 'CTA deeplink EN duree+prix absent')
assert.ok(modal.includes('`Desbloquear ${days} d — ${price} →`'), 'CTA deeplink ES duree+prix absent')
assert.ok(modal.includes('`Débloquer — ${price} →`'), 'CTA historique autres sources modifie')
assert.ok(modal.includes('"Choisis ton pass"'), 'titre historique autres sources modifie')

console.log('paywall-deeplink-value-20261222.test.cjs — OK (deeplink* storytelling+valeur FR/EN/ES, honnetete datee, CTA duree+prix, autres sources inchangees)')
