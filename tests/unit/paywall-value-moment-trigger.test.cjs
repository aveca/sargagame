#!/usr/bin/env node
'use strict'

/**
 * paywall-value-moment-trigger.test.cjs
 * Verrou de la mission SARG-CRO-PAYWALL-TRIGGER-20261210-01.
 *
 * PREUVE MESURÉE (rapport funnel 2026-12-10, 2 702 sessions/14 j) :
 *   98,5 % des expositions paywall = bandeau stale AUTOMATIQUE de la carte
 *   `map_stale_offer` (978/993) ; 4,8 % des sessions fiche+verdict voient
 *   l'offre dans l'ordre ; ~7 % de conversion de la liste de prix en CTA ;
 *   une session paywall vaut ~9-11× une session fiche en checkout attendu.
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. la décision de variante est PURE et fail-closed : control n'arme jamais,
 *      la variante n'arme que fiche ouverte (verdict affiché) + non déjà montrée
 *      + paywall fermé + non premium ;
 *   2. les overrides URL sont bornés : ?pwmoment=0 → control (rollback),
 *      ?pwmoment=1 → value (QA), ?pwmoment=10 ne matche PAS ;
 *   3. le bandeau stale n'est supprimé qu'APRÈS une offre value réellement
 *      affichée (porte de secours préservée) ;
 *   4. le câblage réel est en place (tirage A/B existant, entrée AB_FREEZE_MAP,
 *      ouverture de l'offre EXISTANTE openPremium, prop stale passée à la carte) ;
 *   5. NON-RÉGRESSION : le bandeau stale de la carte reste rendu en control,
 *      avec son unique CTA onPremium("map_stale_offer") ;
 *   6. AUCUN événement nouveau : la mesure reste sg_pass_offer_view →
 *      sg_pass_cta, déjà émis, avec l'attribution ab_pw_value_moment de track() ;
 *   7. AUCUN changement de prix/offre/checkout/paiement dans le bloc ajouté.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const prod = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')
const map = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')

function stripComments(src) {
  let out = '', i = 0
  const n = src.length
  while (i < n) {
    const c = src[i], d = src[i + 1]
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; out += c; i++
      while (i < n) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue }
        if (src[i] === q) { out += src[i]; i++; break }
        out += src[i]; i++
      }
      continue
    }
    out += c; i++
  }
  return out
}

let n = 0
const t = (condition, label) => { n++; assert.ok(condition, label); console.log('OK  ' + label) }

(async () => {
  const {
    VALUE_MOMENT_TEST, VALUE_MOMENT_VARIANTS, VALUE_MOMENT_WEIGHTS,
    VALUE_MOMENT_SOURCE, VALUE_MOMENT_SHOWN_KEY,
    valueMomentOverride, decideValueMomentTrigger, shouldSuppressStaleOffer,
  } = await import('../../src/lib/paywall-value-moment.mjs')

  // ── 0. Constantes cohérentes ────────────────────────────────────────────────
  t(VALUE_MOMENT_TEST === 'pw_value_moment', 'nom du test A/B stable (attribution ab_pw_value_moment)')
  t(VALUE_MOMENT_VARIANTS.length === VALUE_MOMENT_WEIGHTS.length, 'un poids par variante')
  t(Math.abs(VALUE_MOMENT_WEIGHTS.reduce((a, b) => a + b, 0) - 1) < 1e-9, 'les poids somment à 1')
  t(VALUE_MOMENT_VARIANTS[0] === 'control', 'control = index 0 (défaut sûr de abVariant hors map)')
  t(VALUE_MOMENT_SOURCE === 'value_moment_verdict', 'source paywall dédiée, lisible dans sg_premium_modal_open')
  t(/^sg_[a-z_]+$/.test(VALUE_MOMENT_SHOWN_KEY), 'clé de session dédiée, non PII')

  // ── 1. Overrides URL bornés ────────────────────────────────────────────────
  t(valueMomentOverride('?pwmoment=0') === 'control', '?pwmoment=0 → control (rollback)')
  t(valueMomentOverride('?a=1&pwmoment=1&b=2') === 'value', '?pwmoment=1 → value (QA)')
  t(valueMomentOverride('?pwmoment=10') === null, '?pwmoment=10 ne matche pas (borne de fin)')
  t(valueMomentOverride('?xpwmoment=1') === null, 'pas de faux match sur un préfixe')
  t(valueMomentOverride('') === null, 'aucun override → null (tirage A/B)')

  // ── 2. Décision fail-closed ────────────────────────────────────────────────
  const base = { variant: 'value', isPremium: false, ficheOpen: true, alreadyShown: false, paywallOpen: false }
  t(decideValueMomentTrigger(base).arm === true, 'variante + fiche + jamais montrée → armé')
  t(decideValueMomentTrigger({ ...base, variant: 'control' }).reason === 'control', 'control n’arme JAMAIS (comportement actuel intact)')
  t(decideValueMomentTrigger({ ...base, isPremium: true }).reason === 'premium', 'premium → jamais d’offre')
  t(decideValueMomentTrigger({ ...base, ficheOpen: false }).reason === 'no_fiche', 'pas de fiche → pas de déclenchement')
  t(decideValueMomentTrigger({ ...base, alreadyShown: true }).reason === 'already_shown', 'déjà montrée → une seule fois par session')
  t(decideValueMomentTrigger({ ...base, paywallOpen: true }).reason === 'paywall_open', 'paywall déjà ouvert → pas de doublon')

  // ── 3. Le stale n'est supprimé qu'après une offre réellement montrée ───────
  t(shouldSuppressStaleOffer({ variant: 'value', valueMomentShown: true }) === true, 'variante + offre montrée → stale supprimé')
  t(shouldSuppressStaleOffer({ variant: 'value', valueMomentShown: false }) === false, 'variante sans offre montrée → stale conservé (porte de secours)')
  t(shouldSuppressStaleOffer({ variant: 'control', valueMomentShown: true }) === false, 'control → stale intact quoi qu’il arrive')
  t(shouldSuppressStaleOffer() === false, 'défaut sûr : pas de suppression')

  // ── 4. Câblage réel dans l'app ─────────────────────────────────────────────
  const prodCode = stripComments(prod)
  t(prodCode.includes('abVariant(VALUE_MOMENT_TEST,VALUE_MOMENT_VARIANTS,VALUE_MOMENT_WEIGHTS)'),
    'le tirage passe par le mécanisme A/B EXISTANT (abVariant)')
  t(/"pw_value_moment": null/.test(prodCode),
    'AB_FREEZE_MAP déclare pw_value_moment (null = test actif, sinon tirage mort)')
  t(prodCode.includes('openPremium(VALUE_MOMENT_SOURCE)'),
    'l’offre ouverte est celle du chemin EXISTANT openPremium (pas un nouveau checkout)')
  t(prodCode.includes('staleOfferSuppressed={_homeMsgs.hero||showHero||shouldSuppressStaleOffer('),
    'la suppression du stale est décidée par le helper pur (+ hero ouvert, anti-doublon WOW-DA) et passée à la carte')
  t(/valueMomentVariant[^\n]*\n?[^\n]*pwmoment/.test(prodCode) || prodCode.includes('valueMomentOverride(window.location.search)'),
    'les overrides ?pwmoment=0/1 passent par le helper borné')
  t(prodCode.includes('setComicBeach(null)') && prodCode.includes('VALUE_MOMENT_DELAY_MS'),
    'délai avant offre + fermeture de la fiche comic (z1200) avant le paywall (z1100)')

  // Le bloc ajouté (entre les marqueurs) ne touche ni prix, ni checkout, ni paiement.
  const iStart = prodCode.indexOf('const timer=setTimeout(()=>{')
  const iEnd = prodCode.indexOf('},VALUE_MOMENT_DELAY_MS)', iStart)
  t(iStart > 0 && iEnd > iStart, 'bloc de déclenchement localisé dans le code nu')
  const block = prodCode.slice(iStart, iEnd)
  for (const forbidden of ['cents', 'price', 'PAY_', 'startCheckout', 'doSubscribe', 'Mollie', 'Stripe', 'webhook', 'fetch(']) {
    t(!block.includes(forbidden), `bloc de déclenchement sans « ${forbidden} » (hors scope money-path)`)
  }

  // ── 5. Non-régression du bandeau stale (control) ──────────────────────────
  const mapCode = stripComments(map)
  t((mapCode.match(/data-testid="wm-stale-offer"/g) || []).length === 1, 'une seule porte stale dans la carte')
  t((mapCode.match(/onPremium\("map_stale_offer"\)/g) || []).length === 1, 'un seul CTA stale, inchangé')
  t(/!wmDecisionAvailable && !isPremium && !staleOfferOff/.test(mapCode), 'le rendu stale garde ses conditions historiques')
  t(mapCode.includes('staleOfferSuppressed=false'), 'la prop de suppression est optionnelle (défaut false → comportement actuel)')
  const staleLine = mapCode.split('\n').find(l => l.includes('const staleOfferOff ='))
  t(staleLine && staleLine.includes('staleOfferSuppressed===true') && staleLine.includes('wmstaleoffer=0'),
    'staleOfferOff combine la suppression value et le rollback ?wmstaleoffer=0')

  // ── 6. Mesure : événements EXISTANTS, zéro nom inventé ────────────────────
  const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModal.jsx'), 'utf8')
  const offer = fs.readFileSync(path.join(ROOT, 'src', 'PassOffer.jsx'), 'utf8')
  t(modal.includes('sg_pass_offer_view'), 'sg_pass_offer_view reste émis par le storefront existant')
  t(modal.includes('sg_pass_cta') || offer.includes('sg_pass_cta'), 'sg_pass_cta reste émis par le CTA existant')
  t(!prodCode.includes('sg_value_moment_') && !prodCode.includes('sg_pwmoment_'),
    'aucun nouvel événement inventé pour ce test')
  t(prodCode.includes('p["ab_"+k]=v'), 'l’attribution par variante vient du track() existant (ab_pw_value_moment)')

  console.log(`\n${n}/${n} assertions passed`)
})().catch(err => { console.error(err); process.exit(1) })
