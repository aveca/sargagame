#!/usr/bin/env node
'use strict'

/**
 * weekhub-gating.test.cjs — verrou de la borne de DONNÉE du hub « Ma semaine »
 * (V-02, panel SG-P1-002, mission FACTORY V3).
 *
 * DÉFAUT CONSTATÉ (analyse docs/mission-reviews/V-02-gating-entree-hub.md) :
 * l'unique entrée du hub était la pastille digest, gatée par
 *   `mapPremium = !!isPremium && !mapForecastOff && wmDecisionAvailable`
 * (src/WorldMapView.jsx) → ABONNÉ-ONLY. La carte « Ton Veilleur personnel »
 * (rendue pour `showWhCta = !isPremium`) était donc inatteignable pour TOUT LE
 * MONDE : un utilisateur gratuit ne pouvait jamais voir la carte (donc jamais le
 * prix annoncé par V-01), et un abonné ne pouvait jamais la voir non plus.
 *
 * DÉCISION DU PANEL = OUVRIR L'ENTRÉE, mais SANS exposer la donnée premium :
 *   C1 — aucun report de persistance présenté comme une prévision ;
 *   C2 — les jours cadenassés ne paraissent jamais « cassés » (motif cadenas
 *        neutre existant, libellé premium sobre) ;
 *   C3 — libellé premium sur les états verrouillés ;
 *   C4 — dimension `premium` sur les tracks d'ouverture (pilotage de la mesure) ;
 *   G1 — la porte teste `isPremium` AVANT la donnée (un abonné dont le fetch
 *        `fcFull` timeout garde son horizon J+3 — race 4 s Sargasses_PROD L13043) ;
 *   G2 — UN SEUL flag `?weekhub=0` couvre les DEUX côtés (entrée + hub) ;
 *   G6 — l'en-tête gratuit ne promet plus « tendance jusqu'à J+3 ».
 *
 * CE QUE CE TEST VERROUILLE (à la source, commentaires décapés) :
 *   1. l'entrée ne dépend plus de `mapPremium` (ouverte aux gratuits) ;
 *   2. l'agrégat carte est borné à la fenêtre MESURÉE pour un gratuit (D) ;
 *   3. le décompte de bascules carte suit la même borne ;
 *   4. le flag `?weekhub=0` est déclaré AVANT le memo (pas de TDZ) et couvre les
 *      deux côtés (WorldMapView + WeekHub le reçoivent via props existantes) ;
 *   5. côté hub : `effRel` dérive de `isPremium` AVANT toute donnée (G1) ;
 *   6. un jour cadenassé n'affiche AUCUNE valeur (— à la place du compte) et
 *      AUCUNE pastille de confiance ;
 *   7. BLOC 2 « Où aller » bascule en état verrouillé SANS nom de plage ;
 *   8. aucune « tendance » ni « bascule J+X » ni échelle de barre ne repose sur
 *      les jours reportés chez un gratuit (C1 stricte) ;
 *   9. les tracks portent la dimension `premium` (C4) ;
 *  10. le libellé d'en-tête gratuit ne promet plus J+3 (G6).
 *
 * Contrôles négatifs : réintroduire `!mapPremium||` dans le gate, rendre
 * `D=[0,1,2,3,4,5]` inconditionnel, afficher `w.clean` sur un jour verrouillé,
 * ou remettre uneliste de plages pendant un jour verrouillé → le verrou tombe.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
// Surcharges d'environnement : servent UNIQUEMENT au contrôle négatif (prouver
// que le verrou mord sur une régression) SANS toucher la source du dépôt.
const mapSrc = fs.readFileSync(process.env.SRC_MAP || path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')
const hubSrc = fs.readFileSync(process.env.SRC_HUB || path.join(ROOT, 'src', 'WeekHub.jsx'), 'utf8')
if (process.env.SRC_MAP && process.env.SRC_HUB) {
  console.log('[contrôle négatif] sources surchargées : ' + process.env.SRC_MAP + ' | ' + process.env.SRC_HUB)
}

// Décape les commentaires : une mention du défaut dans un commentaire est saine
// (elle explique POURQUOI), seules les affirmations sur le CODE doivent tenir.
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

const map = stripComments(mapSrc)
const hub = stripComments(hubSrc)

// ── 1. L'ENTRÉE EST OUVERTE (plus de gate premium sur le digest) ─────────────
const gate = map.indexOf('const weekDigest = useMemo(()=>{')
assert.ok(gate >= 0, 'memo weekDigest introuvable dans WorldMapView.jsx')
const gateEnd = map.indexOf('return null', gate) + 'return null'.length
const gateLine = map.slice(gate, gateEnd) // la ligne de gate UNIQUEMENT (D suit, légitimement)
assert.match(gateLine, /if\(mapDecideOff\|\|weekhubOff\|\|!beachList\.length\)\s*return null/,
  'le gate d\u2019entrée du digest doit être mapDecideOff || weekhubOff || !beachList.length (V-02 : ouvert aux gratuits)')
assert.doesNotMatch(gateLine, /mapPremium/,
  'le gate d\u2019entrée ne doit PLUS dépendre de mapPremium (sinon la carte premium reste inatteignable)')

// ── 2. L'AGRÉGAT CARTE EST BORNÉ À LA FENÊTRE MESURÉE (gratuit = J0/J+1) ────
assert.match(map, /const\s+D\s*=\s*mapPremium\?\[0,1,2,3,4,5\]:\[0,1\]/,
  'l\u2019agrégat du digest doit être borné : premium = semaine complète, gratuit = fenêtre mesurée J0/J+1')

// ── 3. LE DÉCOMPTE DE BASCULES CARTE SUIT LA MÊME BORNE ────────────────────
assert.match(map, /const\s+REL\s*=\s*mapPremium\?3:1/,
  'le décompte de bascules doit utiliser REL = premium ? 3 : 1 (un gratuit ne compte que les bascules mesurées)')
assert.match(map, /for\(let d=1;d<=REL;d\+\+\)/,
  'la boucle de détection de bascule doit être bornée par REL (anciennement d<=5)')

// ── 4. UN SEUL FLAG, DÉCLARÉ AVANT LE MEMO (pas de TDZ) ────────────────────
const offDecl = map.indexOf('weekhubOff')
const memoDecl = map.indexOf('const weekDigest = useMemo')
assert.ok(offDecl >= 0 && offDecl < memoDecl,
  'weekhubOff (?weekhub=0) doit être déclaré AVANT le memo weekDigest (sinon TDZ à l\u2019exécution)')
assert.match(map, /weekhubOff/, 'le flag ?weekhub=0 doit bien couvrir le côté carte')
assert.match(hub, /whctaOff/,
  'WeekHub doit continuer à honorer ?whcta=0 (rollback de la carte premium)')

// ── 5. CÔTÉ HUB : effRel DÉRIVE DE isPremium AVANT TOUTE DONNÉE (G1) ───────
assert.match(hub, /const\s+effRel\s*=\s*isPremium\s*\?\s*REL\s*:\s*1/,
  'effRel doit tester isPremium AVANT la donnée : un abonné dont le fetch forecast complet timeout garde son horizon (garde G1)')
// Négatif ciblé : la déclaration de effRel ne doit référencer AUCUNE donnée
// (sinon un abonné dont le fetch forecast complet timeout repasserait en borné).
const effDecl = hub.indexOf('const effRel = isPremium ? REL : 1')
assert.ok(effDecl >= 0, 'déclaration de effRel introuvable')
assert.doesNotMatch(hub.slice(effDecl, hub.indexOf('\n', effDecl)),
  /weekDigest|beachList|\.days|forecastByBeach|fcFull/,
  'effRel ne doit pas dépendre d\u2019une donnée (garde G1 : la porte teste isPremium, pas la fraîcheur de la série)')

// ── 6. JOUR CADENASSÉ : AUCUNE VALEUR, AUCUNE PASTILLE DE CONFIANCE ────────
assert.match(hub, /const\s+locked\s*=\s*!isPremium&&w\.d>effRel/,
  'le ruban doit marquer locked = !isPremium && jour > effRel')
assert.match(hub, /\{\(locked\|\|!w\.known\)\?"—":w\.clean\}/,
  'un jour cadenassé doit afficher « — » à la place du compte de plages propres')
assert.match(hub, /w\.known&&!locked\?"#22C55E"/,
  'la barre d\u2019un jour cadenassé ne doit pas porter la couleur « mesuré »')
assert.match(hub, /\{!locked&&<span aria-hidden="true"/,
  'la pastille de confiance doit être RETIRÉE du DOM (pas masquée) sur un jour cadenassé')
assert.match(hub, /prévision verrouillée/,
  'l\u2019aria-label d\u2019un jour cadenassé doit annoncer « prévision verrouillée »')

// ── 7. BLOC 2 « OÙ ALLER » : ÉTAT VERROUILLÉ SANS NOM DE PLAGE ─────────────
const bloc2 = hub.indexOf('wk-day-locked')
assert.ok(bloc2 >= 0, 'le panneau de jour verrouillé (data-testid="wk-day-locked") est introuvable')
const lockStart = hub.lastIndexOf('activeLocked ? (', bloc2)
assert.ok(lockStart >= 0, 'l\u2019état verrouillé doit être piloté par activeLocked')
const lockEnd = hub.indexOf(': goTo.length>0 ? (', lockStart)
assert.ok(lockEnd > lockStart, 'l\u2019état verrouillé doit précéder la branche « où aller »')
const bloc2Block = hub.slice(lockStart, lockEnd) // LA branche verrouillée uniquement
assert.match(bloc2Block, /activeLocked\s*\?\s*\(/,
  'BLOC 2 doit basculer sur l\u2019état verrouillé quand activeLocked')
assert.doesNotMatch(bloc2Block, /\{goTo\.map/, 'aucune liste de plages ne doit être rendue dans l\u2019état verrouillé')
assert.match(bloc2Block, /Le Veilleur/, 'l\u2019état verrouillé doit porter le libellé premium sobre')

// ── 8. AUCUNE PROMESSE SUR LES JOURS REPORTÉS CHEZ UN GRATUIT (C1) ────────
assert.match(hub, /else if\(isPremium\) trend\+\+/,
  'la « tendance » du hero ne doit compter que les jours mesurés chez un gratuit')
assert.match(hub, /strip\.filter\(w=>isPremium\|\|w\.d<=effRel\)/,
  'l\u2019échelle des barres ne doit pas être dictée par les jours reportés')
assert.match(hub, /b\.firstHit!=null\?\(isPremium\|\|b\.firstHit<=effRel\)/,
  'la stabilité-côte ne doit compter que les bascules mesurées chez un gratuit')

// ── 9. TRACKS : DIMENSION premium (C4) ────────────────────────────────────
assert.match(map, /sg_weekhub_open_cta"\s*,\s*\{\s*island,\s*premium:!!mapPremium\s*\}/,
  'le track d\u2019ouverture côté carte doit porter la dimension premium')
assert.match(hub, /sg_weekhub_open"\s*,\s*\{\s*premium:!!isPremium\s*\}/,
  'le track d\u2019ouverture côté hub doit porter la dimension premium')

// ── 10. EN-TÊTE HONNÊTE POUR UN GRATUIT (G6) ─────────────────────────────
assert.match(hub, /isPremium\?_t\(lang,"Mesuré au satellite à J0, tendance jusqu.à J\+3/,
  'la promesse « tendance jusqu\u2019à J+3 » doit rester réservée aux abonnés')
assert.match(hub, /J\+2 et au-delà avec Le Veilleur/,
  'l\u2019en-tête gratuit doit annoncer la borne réelle (J0/J+1) et le premium')

// ── COHÉRENCE : les deux morceaux se parlent (le hub reçoit bien isPremium) ─
assert.match(map, /<WeekHub|WeekHub\s/, 'WorldMapView doit rendre le hub (portail existant)')
assert.match(map, /isPremium=\{isPremium\}/, 'WorldMapView doit passer isPremium au hub (G1 a besoin de la porte AVANT la donnée)')

console.log('weekhub-gating.test.cjs — OK (verrou borne de donnée V-02)')