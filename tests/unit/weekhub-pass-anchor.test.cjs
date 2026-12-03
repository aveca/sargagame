#!/usr/bin/env node
'use strict'

/**
 * weekhub-pass-anchor.test.cjs — verrou de l'ANCRAGE PRIX hub → paywall (V-03).
 *
 * DÉFAUT CONSTATÉ : le hub ANNONCE le prix d'entrée trip7 (« À partir de
 * 7,99 € / $8,99 », dérivé de src/lib/pricing.js — V-01). À l'ouverture, le
 * paywall (`PremiumModal`) met en vedette p30 (14,99 € / $16,99, offre validée
 * 2026-11-09, `featuredKey` L70). Le prix du clic sautait donc de 7,99 à
 * 14,99 SANS l'avoir annoncé : sur le chemin de l'argent, c'est exactement ce
 * que le moat d'honnêteté interdit.
 *
 * CORRECTION : `goPremium` (WeekHub.jsx) pose `?pass=trip7` AVANT d'ouvrir le
 * paywall. `_passFromUrl` (PremiumModal L1935) le résout et la carte trip7
 * reçoit le CTA surligné (`highlighted = key===highlightedKey && !featured`,
 * L131/223). PremiumModal.jsx n'est PAS touché (zone interdite SG-P1-002) et
 * p30 RESTE la vedette : on surligne, on ne déloge pas.
 *
 * CE QUE CE TEST VERROUILLE (à la source, commentaires décapés) :
 *   1. `?pass=trip7` est bien posé dans la porte de conversion du hub ;
 *   2. la valeur est EXACTEMENT trip7 (jamais p30, jamais une variable) ;
 *   3. l'ordre : le paramètre est posé AVANT l'appel à `onPremium` (sinon le
 *      paywall lirait l'ancienne URL au montage) ;
 *   4. `history.replaceState` (PAS pushState) : pas d'entrée d'historique
 *      parasite dans un modal de paiement ;
 *   5. la source `weekhub_alert` est conservée (pilotage de la mesure inchangé) ;
 *   6. le hub est fermé AVANT l'ouverture du paywall (pas de modales empilées) ;
 *   7. V-01 non régressé : le prix annoncé reste DÉRIVÉ de `passBaseCents`,
 *      aucun montant figé dans le code ;
 *   8. V-02 non régressé : la porte reste neutralisable par `?whcta=0` et
 *      l'entrée par `?weekhub=0` (rollback des deux livraisons intact) ;
 *   9. trip7 est vendu dans les DEUX devises → `resolvePass` ne rétrograde
 *      jamais vers p30 (donc jamais un prix non débitable affiché) ;
 *  10. le rollback DÉDIÉ `?whanchor=0` existe (doctrine : tout ajout
 *      conversion/UI a son `?flag=0`) et se lit via le snapshot
 *      `__SG_INITIAL_QS || location.search` (pattern lazy chunk du dépôt) ;
 *  11. la pose de l'ancre est GARDÉE par ce flag, et lui seul : la porte
 *      (`onClose` + `onPremium("weekhub_alert")`) reste intacte — on neutralise
 *      une surbrillance, on ne coupe jamais la conversion.
 *
 * Contrôles négatifs : retirer `searchParams.set`, changer la valeur pour
 * `p30`, remplacer `replaceState` par `pushState`, déplacer la pose APRÈS
 * `onPremium(`, ou retirer la garde `if(!whAnchorOff)` → le verrou tombe.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
// Surcharges d'environnement : servent UNIQUEMENT au contrôle négatif (prouver
// que le verrou mord sur une régression) SANS toucher la source du dépôt.
const hubSrc = fs.readFileSync(process.env.SRC_HUB || path.join(ROOT, 'src', 'WeekHub.jsx'), 'utf8')
const mapSrc = fs.readFileSync(process.env.SRC_MAP || path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')
const prcSrc = fs.readFileSync(process.env.SRC_PRICING || path.join(ROOT, 'src', 'lib', 'pricing.js'), 'utf8')
if (process.env.SRC_HUB) {
  console.log('[contrôle négatif] source du hub surchargée : ' + process.env.SRC_HUB)
}

// Même décapage que weekhub-gating.test.cjs : une mention du défaut dans un
// commentaire est saine (elle explique POURQUOI), seules les affirmations sur
// le CODE doivent tenir.
function stripComments(src) {
  let out = '', i = 0
  const n = src.length
  while (i < n) {
    const c = src[i], d = src[i + 1]
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue }
    out += c; i++
  }
  return out
}

const hub = stripComments(hubSrc)
const map = stripComments(mapSrc)
const prc = stripComments(prcSrc)

// ── 0. ISOLER LE CORPS DE goPremium (source décapée) ────────────────────────
const goStart = hub.indexOf('const goPremium = useCallback(')
assert.ok(goStart >= 0, 'goPremium introuvable dans WeekHub.jsx')
const goEndMarker = '},[onPremium, onClose, track])'
const goEnd = hub.indexOf(goEndMarker, goStart)
assert.ok(goEnd > goStart, 'fin du callback goPremium introuvable')
const goBody = hub.slice(goStart, goEnd + goEndMarker.length)

// ── 1. ?pass=trip7 EST POSÉ PAR LA PORTE DE CONVERSION DU HUB ───────────────
assert.match(goBody, /searchParams\.set\(\s*["']pass["']\s*,\s*["']trip7["']\s*\)/,
  'goPremium doit poser ?pass=trip7 avant d\u2019ouvrir le paywall (ancre prix V-03)')

// ── 2. LA VALEUR EST EXACTEMENT trip7 (jamais p30, jamais une variable) ─────
// Si la porte pointait p30, l'ancre serait identique à la vedette existante et
// l'écart annoncé/affiché serait masqué au lieu d'être résolu.
assert.doesNotMatch(goBody, /searchParams\.set\(\s*["']pass["']\s*,\s*["']p30["']/,
  'la porte ne doit PAS pointer p30 : l\u2019ancre doit être le prix ANNONCÉ (trip7), pas la vedette')
assert.doesNotMatch(goBody, /searchParams\.set\(\s*["']pass["']\s*,\s*[^"']/,
  'la valeur du pass doit être un littéral trip7 (pas une variable : le paywall la résout seul)')

// ── 3. L'ORDRE : LE PARAMÈTRE EST POSÉ AVANT onPremium( ────────────────────
const setIdx = goBody.indexOf('searchParams.set')
const openIdx = goBody.indexOf('onPremium(')
assert.ok(setIdx >= 0 && openIdx > setIdx,
  'le paramètre doit être posé AVANT l\u2019appel à onPremium : _passFromUrl (PremiumModal) lit l\u2019URL au montage, une pose tardive serait ignorée')

// ── 4. replaceState, PAS pushState (pas d'entrée d'historique parasite) ────
assert.match(goBody, /history\.replaceState/,
  'goPremium doit utiliser history.replaceState (pas pushState : dans un modal de paiement, le back doit fermer, pas naviguer)')
assert.doesNotMatch(goBody, /history\.pushState/,
  'pushState ajouterait une entrée d\u2019historique : le bouton back ne fermerait pas le paywall')

// ── 5. LA SOURCE weekhub_alert EST CONSERVÉE (mesure inchangée) ────────────
assert.match(goBody, /onPremium\(\s*["']weekhub_alert["']\s*\)/,
  'la source weekhub_alert doit être conservée (sinon on perd le pilotage existant de sg_weekhub_premium_cta)')

// ── 6. LE HUB EST FERMÉ AVANT L'OUVERTURE (pas de modales empilées) ───────
const closeIdx = goBody.indexOf('onClose && onClose()')
assert.ok(closeIdx > setIdx && closeIdx < openIdx,
  'le hub doit être fermé APRÈS la pose du paramètre et AVANT l\u2019ouverture du paywall (deux modales empilées = fermeture impossible)')

// ── 7. V-01 NON RÉGRESSÉ : LE PRIX ANNONCÉ RESTE DÉRIVÉ, JAMAIS FIGÉ ──────
assert.match(hub, /passBaseCents\(\s*["']trip7["']\s*,\s*whCurrency\s*\)/,
  'le prix annoncé doit rester dérivé de src/lib/pricing.js (V-01) — aucun montant en dur')
assert.match(hub, /formatCents\(passBaseCents/,
  'le prix doit être formaté via formatCents (devise suivie par la région)')
assert.doesNotMatch(hub, /["'](7[,.]99|8[,.]99)["']/,
  'aucun montant figé dans WeekHub.jsx : la grille peut changer, l\u2019affichage suit')

// ── 8. V-02 NON RÉGRESSÉ : LES ROLLBACKS SONT INTACTS ─────────────────────
assert.match(hub, /whctaOff/,
  'WeekHub doit continuer à honorer ?whcta=0 (rollback de la carte premium, V-01)')
assert.match(map, /if\(mapDecideOff\|\|weekhubOff\|\|!beachList\.length\)\s*return null/,
  'le gate d\u2019entrée du digest doit rester mapDecideOff || weekhubOff || !beachList.length (V-02 : ouvert aux gratuits)')
assert.doesNotMatch(hub, /pushState/, 'aucun pushState dans le hub (règle 4, toutes portes confondues)')

// ── 9. trip7 VENDU DANS LES DEUX DEVISES → PAS DE RÉTROGRADE resolvePass ──
assert.match(prc, /trip7:\s*Object\.freeze\(\{\s*eur:\s*\d+\s*,\s*usd:\s*\d+\s*\}\)/,
  'trip7 doit être vendu en EUR ET en USD : sinon resolvePass rétrograderait vers p30 et l\u2019ancre afficherait 14,99 €')
assert.match(prc, /return\s+passBaseCents\(key,\s*currency\)\s*==\s*null\s*\?\s*["']p30["']\s*:\s*key/,
  'resolvePass doit retomber sur p30 quand le pass n\u2019est pas vendu dans la devise (jamais un prix non débitable)')

// ── 10. ROLLBACK DÉDIÉ : ?whanchor=0 EXISTE ET SE LIT BON ─────────────────
assert.match(goBody, /window\.__SG_INITIAL_QS\s*\|\|\s*window\.location\.search/,
  'le flag de rollback doit être lu via __SG_INITIAL_QS || location.search (pattern lazy chunk du dépôt, main.jsx L14 : le snapshot survit au nettoyage des deep-links au boot)')
assert.match(goBody, /\[\?&\]whanchor=0\(\?:&\|\$\)/,
  'le rollback ?whanchor=0 doit être reconnu (doctrine : tout ajout conversion/UI a son ?flag=0)')

// ── 11. L'ANCRE EST GARDÉE, ET RIEN D'AUTRE ───────────────────────────────
assert.match(goBody, /if\(!whAnchorOff\)\{/,
  'la pose de l\u2019ancre doit être gardée par if(!whAnchorOff) : sans cette garde, le rollback ne neutraliserait rien')
assert.match(goBody, /onClose && onClose\(\); if\(onPremium\) setTimeout/,
  'le rollback doit neutraliser l\u2019ancre SEULE : la porte (onClose + onPremium) reste ouverte — on ne coupe jamais la conversion')

console.log('weekhub-pass-anchor.test.cjs — OK (ancre prix hub → paywall, V-03)')