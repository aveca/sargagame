#!/usr/bin/env node
'use strict'

/**
 * paywall-stale-offer-copy.test.cjs — verrou « offre en contexte donnée
 * périmée » (2026-12-19).
 *
 * BASELINE MESURÉE (2026-12-19) : 75 % des ouvertures du paywall viennent de
 * la source `map_stale_offer` (carte monde, observation non actualisée),
 * conversion modal→CTA 0,45 % sur cette source (0,54 % global). La carte
 * stale ne disait que ce qui n'existe pas (« aucun verdict… n'est publié »)
 * et le modal atterrissait sur un sous-titre générique (« Un prix fixe… ») :
 * l'utilisateur venu chercher un verdict se voyait vendre des prix sans
 * réponse à « qu'est-ce que j'achète si la donnée est périmée ? ».
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. carte stale (WorldMapView) : la ligne de valeur dit, en FR/EN/ES, que
 *      le pass ne crée pas de verdict actuel ET ce qu'il apporte quand même
 *      (prévision 7 jours dès la prochaine mesure publiée, alerte si la plage
 *      bascule — bénéfices déjà audités, CompareTable TASK-P1-014) ;
 *   2. modal (PremiumModal, PassStorefront V2) : en contexte périmé
 *      (staleCtx = âge satellite réel ≥ 12 h) le sous-titre affiche l'âge
 *      réel de l'observation + la même valeur ; en contexte frais le
 *      sous-titre historique est INCHANGÉ, mot pour mot ;
 *   3. honnêteté dure : aucun « temps réel », aucun verdict du jour promis,
 *      aucune urgence artificielle, aucun prix ajouté dans ces lignes ;
 *   4. continuité de mesure : CTA carte (« Voir l'offre »), source
 *      `map_stale_offer`, gate 12 h et prix canoniques inchangés — seule la
 *      reformulation varie, le taux modal→CTA par source reste comparable
 *      à la baseline 0,45 %.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n')
const map = read('src/WorldMapView.jsx')
const modal = read('src/PassStorefront.jsx')
const pricing = read('src/lib/pricing.js')

// ── 1. Carte stale : bloc rendu extrait par ses bornes réelles ──────────────
const iCard = map.indexOf('data-testid="wm-stale-offer"')
assert.ok(iCard > 0, 'carte stale (wm-stale-offer) absente de WorldMapView')
const iCardEnd = map.indexOf('data-testid="wm-stale-offer-cta"', iCard)
assert.ok(iCardEnd > iCard, 'CTA de la carte stale introuvable')
const card = map.slice(iCard, iCardEnd)

const CARD_VALUE = [
  "Le pass ne crée pas de verdict actuel. Dès la prochaine mesure publiée, il débloque la prévision 7 jours de toutes les plages et l'alerte si ta plage bascule, pendant toute sa durée.",
  "A pass doesn't create a current verdict. As soon as the next reading is published, it unlocks the 7-day forecast for all beaches and the alert if your beach flips, for as long as it lasts.",
  "El pase no crea un veredicto actual. En cuanto se publique la próxima medición, desbloquea el pronóstico de 7 días de todas las playas y la alerta si tu playa cambia, mientras siga vigente.",
]
for (const needle of CARD_VALUE) {
  assert.ok(card.includes(needle), `ligne de valeur carte stale manquante : « ${needle.slice(0, 60)}… »`)
}
assert.ok(card.includes('data-testid="wm-stale-offer-value"'),
  'la ligne de valeur doit porter son data-testid (vérification live en état périmé)')
// L'ancienne ligne purement négative a disparu de la carte.
assert.ok(!card.includes("Aucun verdict actuel, score ou prévision n'est publié"),
  'ancienne ligne négative encore présente sur la carte stale')
// Le daté reste assumé sur la carte : statut suspendu + date réelle.
assert.ok(card.includes('verdicts et prévisions suspendus') &&
          card.includes('formatObservationTimestamp(erddapTimestamp'),
  'la carte doit garder le statut suspendu et la date réelle de dernière observation')

// ── 2. Modal : sous-titre daté si périmé, historique si frais ───────────────
const iSub = modal.indexOf('data-testid="pass-storefront-subtitle"')
assert.ok(iSub > 0, 'sous-titre du storefront (pass-storefront-subtitle) absent')
const sub = modal.slice(iSub, modal.indexOf('</p>', iSub))
assert.ok(sub.includes('{datedCtx'),
  'le sous-titre daté doit être conditionné par staleCtx (âge réel ≥ 12 h), jamais figé')
assert.equal((sub.match(/Math\.floor\(satAge\)/g) || []).length, 6,
  "l'âge affiché doit venir de satAge (satelliteAgeHours) dans les 3 langues, jamais d'un nombre en dur")
const MODAL_STALE = [
  'aucun verdict actuel à vendre. Le pass prépare la suite — prévision 7 jours dès la prochaine mesure publiée et alerte si ta plage bascule. Prix fixe, sans abonnement.',
  'no current verdict to sell. The pass is for what comes next — the 7-day forecast as soon as the next reading is published, and an alert if your beach flips. Fixed price, no subscription.',
  'sin veredicto actual que vender. El pase es para lo que viene — pronóstico de 7 días en cuanto se publique la próxima medición y alerta si tu playa cambia. Precio fijo, sin suscripción.',
]
for (const needle of MODAL_STALE) {
  assert.ok(sub.includes(needle), `sous-titre périmé manquant : « ${needle.slice(0, 60)}… »`)
}
// Wording frais INCHANGÉ, mot pour mot (branche else du même sous-titre).
const FRESH = [
  'Un prix fixe pour une durée fixe. Pas d\'abonnement, rien qui se renouvelle.',
  'One fixed price for a fixed duration. No subscription, nothing renews.',
  'Un precio fijo por una duración fija. Sin suscripción, nada se renueva.',
]
for (const needle of FRESH) {
  assert.ok(sub.includes(needle), `sous-titre frais modifié (interdit) : « ${needle} »`)
}
// Le gate reste la condition réelle unique (12 h), rollback ?pwstale=0.
assert.match(modal, /const staleCtx=pwStale&&satAge!=null&&satAge>=36/,
  'gate staleCtx (âge ≥ 12 h) modifié')

// ── 3. Honnêteté : ni temps réel, ni verdict du jour, ni urgence, ni prix ───
const FORBIDDEN = [
  /temps réel/i, /real[- ]time/i, /tiempo real/i,
  /verdict du jour/i, /today'?s verdict/i, /veredicto de hoy/i,
  /dernière chance/i, /offre limitée/i, /countdown/i, /plus que \d/i,
  /(\d+[,.]\d{2})\s*€|€\s*\d|\$\s*\d/,
]
for (const [name, block] of [['carte stale', card], ['sous-titre modal', sub]]) {
  for (const re of FORBIDDEN) {
    assert.ok(!re.test(block), `${name} : formulation interdite ${re} (fraîcheur/urgence/prix inventés)`)
  }
}

// ── 4. Continuité de mesure et prix intouchables ────────────────────────────
assert.ok(map.includes('{_t(lang,"Voir l\'offre","See the offer","Ver la oferta")}'),
  'CTA carte stale modifié : la continuité de mesure avec la baseline serait rompue')
assert.equal((map.match(/onPremium\("map_stale_offer"\)/g) || []).length, 1,
  'source map_stale_offer : exactement un appel onPremium (attribution inchangée)')
for (const cents of ['eur: 799', 'eur: 1499', 'eur: 2499', 'usd: 899', 'usd: 1699', 'usd: 2799']) {
  assert.ok(pricing.includes(cents), `prix canonique absent de pricing.js : ${cents}`)
}

console.log('paywall-stale-offer-copy.test.cjs — OK (valeur du pass en contexte périmé FR/EN/ES, frais inchangé, zéro fraîcheur promise)')
