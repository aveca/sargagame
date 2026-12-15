#!/usr/bin/env node
// tests/unit/map-keyboard.test.cjs — verrou de la couche clavier de la carte
// (SARG-PE2027-D4, WorldMapView).
//
// DÉFAUT MESURÉ avant : les 53 pins SVG de la carte sont des <g> pointer-only
// (0 élément focusable dans le SVG, snapshot a11y = 53 groupes sans nom), et les
// 53 labels HTML sont tous en visibility:hidden au repos → un utilisateur clavier
// ou lecteur d'écran n'a AUCUNE plage atteignable sur la carte.
//
// CONTRAT VERROUILLÉ ICI :
//  1. roving tabindex pur (src/lib/map-keyboard.mjs) : un seul arrêt de
//     tabulation, flèches qui bouclent, Home/End, entrée invalide tolérée ;
//  2. honnêteté du nom accessible : en état DATÉ (12-36 h) le libellé dit
//     l'âge de l'observation et ne réutilise JAMAIS le mot du verdict courant ;
//  3. câblage WorldMapView : couche HTML hors du SVG role="img", boutons 44 px,
//     activation native Entrée/Espace, anneau de focus au token --oi-focus,
//     rollback ?mappinkbd=0, label pointeur non dupliqué en tabulation ;
//  4. aucune donnée fabriquée dans la couche (statut du jour / âge daté only,
//     jamais score ni prévision).
'use strict'
const fs = require('fs')
const path = require('path')
const assert = require('node:assert/strict')
const ROOT = path.resolve(__dirname, '..', '..')

let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

async function main() {
  const { nextPinIndex, pinAccessibleLabel } = await import('../../src/lib/map-keyboard.mjs')

  // 1. Roving tabindex.
  t(nextPinIndex(0, 3, 'ArrowRight') === 1, 'flèche droite avance')
  t(nextPinIndex(0, 3, 'ArrowDown') === 1, 'flèche bas avance (même ordre)')
  t(nextPinIndex(2, 3, 'ArrowRight') === 0, 'flèche droite boucle par le début')
  t(nextPinIndex(0, 3, 'ArrowLeft') === 2, 'flèche gauche boucle par la fin')
  t(nextPinIndex(1, 3, 'ArrowUp') === 0, 'flèche haut recule')
  t(nextPinIndex(1, 3, 'Home') === 0 && nextPinIndex(1, 3, 'End') === 2, 'Home/End vont aux bornes')
  t(nextPinIndex(99, 3, 'Home') === 0, 'index hors bornes toléré (clamp)')
  t(nextPinIndex(-5, 3, 'ArrowRight') === 1, 'index négatif toléré (clamp à 0)')
  t(nextPinIndex(0, 0, 'ArrowRight') === null, 'liste vide : aucun déplacement')
  t(nextPinIndex(0, 3, 'Enter') === null && nextPinIndex(0, 3, 'a') === null, 'touche non-navigante : null (activation native conservée)')
  t(nextPinIndex(0, 3.9, 'End') === 2, 'longueur non entière tolérée (floor)')
  t(nextPinIndex(0.5, 3, 'ArrowRight') === 1, 'index non entier traité comme 0')

  // 2. Honnêteté du nom accessible.
  const dated = pinAccessibleLabel({ name: 'Plage des Salines', statusLabel: 'Propre', ageLabel: 'il y a 34 h', dated: true })
  t(dated === 'Plage des Salines · il y a 34 h', 'daté : nom + âge de l’observation')
  t(!dated.includes('Propre'), 'daté : le mot du verdict courant n’est JAMAIS réutilisé')
  const datedNoAge = pinAccessibleLabel({ name: 'X', statusLabel: 'À éviter', dated: true, fallbackLabel: 'état non disponible' })
  t(datedNoAge === 'X · état non disponible' && !datedNoAge.includes('Éviter'), 'daté sans âge : repli honnête, pas de verdict')
  const current = pinAccessibleLabel({ name: 'X', statusLabel: 'Modéré', ageLabel: 'il y a 3 h', dated: false })
  t(current === 'X · Modéré', 'actuel : nom + statut (pas d’âge parasite)')
  const day = pinAccessibleLabel({ name: 'X', dayLabel: 'dans 2j', statusLabel: 'Propre', dated: false })
  t(day === 'X · dans 2j · Propre', 'jour affiché inséré entre nom et état')
  t(pinAccessibleLabel({ name: 'X', dated: false }) === 'X', 'aucun séparateur orphelin quand tout manque')

  // 3. Câblage WorldMapView.
  const wm = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')
  t(wm.includes('import { nextPinIndex, pinAccessibleLabel } from "./lib/map-keyboard.mjs"'), 'WorldMapView consomme le module pur')
  t(wm.includes('/[?&]mappinkbd=0/'), 'rollback ?mappinkbd=0 explicite')
  t(wm.includes('data-wm-pin={b.id}'), 'chaque plage a un bouton identifiable')
  t(wm.includes('tabIndex={i===kbdPin?0:-1}'), 'roving tabindex : UN seul arrêt de tabulation pour 53 plages')
  t(wm.includes('nextPinIndex(i, beachList.length, e.key)') && wm.includes('kbdRefs.current[next]') && wm.includes('el.focus()'), 'les flèches déplacent le focus RÉEL')
  t(wm.includes('onClick={()=>openBeachFromMap(b,"map_kbd")}'), 'activation par le bouton natif (Entrée/Espace) → fiche')
  t(wm.includes('pinAccessibleLabel({') && wm.includes('ageLabel: dated&&wmDated ? wmDated.ageLabel : null'), 'nom accessible dérivé du helper honnête')
  t(wm.includes('onFocus={()=>onKbdPinFocus(b,i)}') && wm.includes('onBlur={()=>setKbdRing(null)}'), 'anneau de focus piloté par le focus réel')
  t(wm.includes('border:"3px solid var(--oi-focus'), 'anneau de focus au token Ocean Intelligence --oi-focus')
  t(wm.includes('width:44,height:44,opacity:0'), 'cible 44 px (invisible, non bloquante au pointeur)')
  t(wm.includes('pointerEvents:"none"'), 'la couche clavier ne vole aucun geste tactile')
  t(wm.includes('role="group"') && wm.includes('Flèches pour parcourir, Entrée pour ouvrir la fiche'), 'consigne clavier annoncée au lecteur d’écran')
  t(wm.includes('...(mapPinKbdOff?{role:"button",tabIndex:0,'), 'sous rollback seulement, l’ancien markup des labels est restauré (pas de doublon par défaut)')
  t(wm.includes('role="img"'), 'le SVG reste une image décorative redondante pour les technologies d’assistance')

  // 4. Aucune donnée fabriquée dans la couche.
  const start = wm.indexOf('Couche CLAVIER')
  const end = wm.indexOf('CHROME HTML')
  const layer = start >= 0 && end > start ? wm.slice(start, end) : ''
  t(layer.length > 0, 'couche clavier localisée dans la source')
  t(!/forecast|b\.score|mapPremium|arrival/.test(layer), 'la couche ne lit ni score, ni prévision, ni signal d’arrivée')
  t(layer.includes('b.days[day]') && layer.includes('STATUS_LBL[st]'), 'la couche ne lit que le statut du jour affiché')

  console.log(`\nMAP_KEYBOARD_TESTS PASS (${n} assertions)`)
}

main().catch(err => { console.error(err); process.exit(1) })
