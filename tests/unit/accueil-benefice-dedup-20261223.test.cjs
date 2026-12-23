#!/usr/bin/env node
'use strict'
/** Front design B accueil 2026-12-23 : bénéfice d'abord, nom de région une
 *  seule fois, rail dupliqué supprimé. Avant (capture desktop main f104313) :
 *  « MARTINIQUE » tampon + badge + panneau avant « Sache où te baigner », et
 *  « Vos plages suivies » rendait les mêmes 4 cartes ranked.slice(0,4) que
 *  « N°1 Les plus propres ». CTA prix = #2122, inchangé ici. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..', '..')
const hero = fs.readFileSync(path.join(root, 'src/HomeHeroV2.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }

// Bénéfice d'abord : titre + sous-titre avant le panneau destination
t(hero.indexOf('className="hh-title') > -1 &&
  hero.indexOf('className="hh-title') < hero.indexOf('className="hh-hero-frame'),
  'bénéfice (hh-title) avant panneau destination')
t(hero.indexOf('className="hh-sub') < hero.indexOf('className="hh-hero-frame'),
  'bénéfice (hh-sub) avant panneau destination')

// Nom de région une seule fois dans le hero : panneau destination seul
t(!hero.includes('hh-stamp'), 'tampon région supprimé')
t(!hero.includes('hh-hero-badge'), 'badge région supprimé')
t((hero.match(/<div className="hh-dest-name">\{regionName\}<\/div>/g) || []).length === 1,
  'regionName affiché une fois (hh-dest-name)')

// Rail dupliqué supprimé : un seul classement top, libellé honnête conservé
t(!hero.includes('railFollowed'), 'rail « Vos plages suivies » supprimé (FR/EN/ES)')
t(!hero.includes('"Vos plages suivies"') && !hero.includes('"Your tracked beaches"') &&
  !hero.includes('"Tus playas seguidas"'), 'plus aucun libellé de suivi personnel fictif')
t((hero.match(/ranked\.slice\(0, 4\)/g) || []).length === 1,
  'ranked.slice(0,4) rendu une seule fois (plus de doublon)')
t(hero.includes('railCleanestToday') && hero.includes('railCleanestLast'),
  'rail N°1 plus propres conservé (frais + daté honnête)')
t(hero.includes('railAvoidToday') && hero.includes('railAvoidLast'),
  'rail à éviter conservé')

// Conservés : Veilleur vivant, honnêteté datée, CTA prix #2122
t(hero.includes('hh-vivant') && hero.includes('vivantScene'), 'Veilleur vivant conservé')
t(hero.includes('datedWindow') && hero.includes('satAgeH >= 12 && satAgeH < 36'),
  'fenêtre datée 12–36 h conservée')
t(hero.includes('cta: "Voir mes 7 jours · 7,99 €"'), 'CTA prix FR conservé (#2122)')
t(hero.includes('cta: "See my 7 days · $8.99"'), 'CTA prix EN conservé (#2122)')
t(hero.includes('cta: "Ver mis 7 días · $8.99"'), 'CTA prix ES conservé (#2122)')

console.log(n + ' checks')
