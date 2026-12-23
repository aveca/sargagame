#!/usr/bin/env node
'use strict'

/**
 * s2-hero-stale-offer.test.cjs — cycle S2 du plan CEO (2026-12-20) :
 * offre périmée VISIBLE dans le hero.
 *
 * BASELINE MESURÉE (2026-12-19) : la source `map_stale_offer` = 75 % des
 * ouvertures paywall, modal→CTA 0,45 % (0,54 % global) ; sur mobile, la
 * carte stale de WorldMapView est recouverte par le bandeau hero
 * (HomeHeroV2, z 1425) — le bénéfice n'est pas visible au premier écran.
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. hero : en état périmé (!decisionAvailable, même prédicat que la
 *      carte), non Premium, le bloc hh-stale-offer s'affiche AU-DESSUS du
 *      CTA avec titre bénéfice + sous-ligne honnête FR/EN/ES (le pass ne
 *      crée pas de verdict actuel ; alerte dès la prochaine mesure) ;
 *   2. CTA hero périmé : libellé bénéfice + prix d'entrée canonique
 *      (dès 7,99 € / from $8.99), source `map_stale_offer` INCHANGÉE
 *      (taux comparable à la baseline 0,45 % à J+7), surface "hero" ;
 *   3. état frais : CTA historique « Découvrir Premium » / source
 *      home_hero_v2 inchangés ; rollback ?herostale=0 ;
 *   4. honnêteté : aucune urgence artificielle, aucun « temps réel »,
 *      aucun prix autre que le pass d'entrée canonique dans ces lignes ;
 *      PremiumModal.jsx et la carte WorldMapView intacts.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n')
const hero = read('src/HomeHeroV2.jsx')
const prod = read('src/Sargasses_PROD.jsx')
const map = read('src/WorldMapView.jsx')

// ── 1. Copy FR/EN/ES : bénéfice + honnêteté + prix d'entrée ────────────────
const COPY = [
  'Observation en retard — être alerté dès la prochaine mesure',
  'Observation delayed — get alerted at the next reading',
  'Observación atrasada — recibe la alerta en la próxima medición',
  "Le pass ne crée pas de verdict actuel : prévision 7 jours + alerte dès la prochaine mesure publiée.",
  "A pass doesn't create a current verdict: 7-day forecast + alert as soon as the next reading is published.",
  'El pase no crea un veredicto actual: pronóstico de 7 días + alerta en cuanto se publique la próxima medición.',
  'Être alerté dès la prochaine mesure — dès 7,99 € (7 j)',
  'Get alerted at the next reading — from $8.99 (7 d)',
  'Recibir la alerta en la próxima medición — desde $8.99 (7 d)',
]
for (const needle of COPY) {
  assert.ok(hero.includes(needle), `copy S2 manquante dans HomeHeroV2 : « ${needle.slice(0, 60)}… »`)
}

// ── 2. Gate : même prédicat fraîcheur que la carte, non Premium, rollback ──
assert.ok(hero.includes('satAgeH0 < 36') && hero.includes('!isPremium && !heroStaleOff'),
  'le bloc stale hero doit être gaté !decisionAvailable && !isPremium && !heroStaleOff')
assert.ok(hero.includes('get("herostale") === "0"'),
  'rollback ?herostale=0 absent')
assert.ok(hero.includes('data-testid="hh-stale-offer"') && hero.includes('"hh-stale-offer-cta"'),
  'data-testid hh-stale-offer / hh-stale-offer-cta absents (vérification live)')

// Le bloc est rendu AVANT le CTA (visible sans scroll dans le bandeau).
const iBlock = hero.indexOf('data-testid="hh-stale-offer"')
const iActs = hero.indexOf('className="hh-acts hh-in"')
assert.ok(iBlock > 0 && iActs > iBlock, 'le bloc stale doit précéder .hh-acts dans le hero')

// ── 3. Mesure : source map_stale_offer conservée, surface hero ─────────────
assert.ok(hero.includes('track("sg_map_stale_offer_cta", { island, surface: "hero" })'),
  'le CTA stale hero doit émettre sg_map_stale_offer_cta avec surface:"hero"')
assert.ok(hero.includes('onPremium && onPremium("map_stale_offer")'),
  'le CTA stale hero doit ouvrir le paywall en source map_stale_offer (baseline 0,45 % comparable)')

// ── 4. État frais inchangé ──────────────────────────────────────────────────
for (const needle of ['cta: "Voir mes 7 jours · 7,99 €"', 'cta: "See my 7 days · $8.99"', 'cta: "Ver mis 7 días · $8.99"',
                      'onPremium && onPremium("home_hero_v2")']) {
  assert.ok(hero.includes(needle), `état frais modifié : « ${needle} » absent`)
}
assert.ok(hero.includes('{showStaleOffer ? t.staleCta : t.cta}'),
  'le libellé CTA doit basculer uniquement en état périmé')

// ── 5. Parent : isPremium transmis au hero ──────────────────────────────────
assert.ok(/<LazyHomeHeroV2[\s\S]{0,900}?isPremium=\{isPremium\}/.test(prod),
  'Sargasses_PROD doit transmettre isPremium à HomeHeroV2')

// ── 6. Honnêteté dure dans les lignes S2 ────────────────────────────────────
const staleLines = COPY.join('\n')
for (const banned of ['temps réel', 'real time', 'tiempo real', 'plus que', 'dernière chance',
                      'last chance', 'última oportunidad', '14,99', '24,99', '$16.99', '$27.99']) {
  assert.ok(!staleLines.toLowerCase().includes(banned.toLowerCase()),
    `mention interdite dans la copy S2 : « ${banned} »`)
}

// ── 7. Carte WorldMapView intacte (même source, même CTA) ───────────────────
assert.ok(map.includes('data-testid="wm-stale-offer-cta"') && map.includes('onPremium&&onPremium("map_stale_offer")'),
  'la carte stale WorldMapView doit rester intacte')

// ── 8. Compacité mobile : CTA visible dans le bandeau 40svh en état périmé ──
assert.ok(hero.includes('showStaleOffer ? " hh-stale-on" : ""'),
  'la racine hero doit porter hh-stale-on en état périmé')
assert.ok(hero.includes('.hh-root.hh-stale-on .hh-sub{display:none}'),
  'en état périmé mobile, le sous-titre générique doit céder la place au bloc bénéfice (CTA dans le bandeau)')

console.log('s2-hero-stale-offer: OK')
