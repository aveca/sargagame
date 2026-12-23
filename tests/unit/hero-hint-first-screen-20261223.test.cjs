#!/usr/bin/env node
'use strict'
/**
 * Garde premier ecran du hero (2026-12-23, mesures Chromium sur le build MQ) :
 *  - 1440x900 : le sous-texte CTA (.hh-hint) etait coupe a 19/32 px sous la
 *    limite 58svh ;
 *  - 1280x720 : hint invisible et bouton coupe ;
 *  - 390x844  : hint coupe a 4/23 px dans le bandeau 40svh ;
 *  - 360x640  : CTA entierement sous la limite (0 px visible).
 * Cause : hint en 2 lignes (la regle generique .sg-screen-1-hero p le forçait
 * a 21,6 px en !important) + espacement au-dessus trop grand pour la limite.
 * Ces invariants verrouillent le rendu « CTA et benefice+prix entiers ».
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const hero = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src/HomeHeroV2.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }

// 1. Le hint tient sur une ligne, coupe propre (ellipsis) si une locale deborde.
t(/\.hh-hint\{[^}]*white-space:nowrap[^}]*overflow:hidden[^}]*text-overflow:ellipsis/.test(hero),
  'hint sur une ligne avec ellipsis (jamais coupe en plein mot)')

// 2. La taille du composant gagne contre la regle generique du hero.
t(hero.includes('.hh-root .hh-hint{font-size:12.5px!important}'),
  'hint : taille du composant prioritaire sur .sg-screen-1-hero p')

// 3. La limite desktop 58svh reste la decision verrouillee (BUG-2026-021).
t(/\.hh-root\{[^}]*max-height:min\(58svh,560px\)/.test(hero), 'bandeau toujours borne 58svh')

// 4. Ecran desktop court : le panneau destination cede la place (comme en mobile).
t(/@media \(min-width:641px\) and \(max-height:760px\)\{\s*\.hh-aha \.hh-hero-frame\{display:none\}/.test(hero),
  'desktop court : panneau destination masque (CTA au premier ecran)')

// 5. Mobile : compactage du recit et de la synthese.
t(hero.includes('.hh-vivant{padding:4px 10px 6px;margin-bottom:6px;gap:9px}'),
  'mobile : recit compacte (hint entier)')
t(hero.includes('.hh-vivant-on .hh-now{margin-bottom:6px}'),
  'mobile : synthese compactee')

// 6. Tres petit ecran : CTA garde, blocs secondaires retires proprement.
t(/@media \(max-width: 640px\) and \(max-height: 650px\)\{[\s\S]*?\.hh-root \.hh-vivant\{display:none\}[\s\S]*?\.hh-root \.hh-hint\{display:none\}/.test(hero),
  'petit ecran : recit et hint retires (CTA entier), specificite .hh-root')

console.log(`\nhero hint premier ecran : ${n} assertions PASS`)
