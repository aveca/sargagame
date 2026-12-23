#!/usr/bin/env node
'use strict'
/** Refonte accueil + fiche 2026-12-23 : CTA prix au point de décision,
 *  micro-texte >= 12 px, score fiche AA. Prix inchangés (7,99 € / $8.99). */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..', '..')
const hero = fs.readFileSync(path.join(root, 'src/HomeHeroV2.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }

// Accueil : le CTA principal porte bénéfice + durée + prix (FR/EN/ES)
t(hero.includes('cta: "Voir mes 7 jours · 7,99 €"'), 'accueil FR CTA prix')
t(hero.includes('cta: "See my 7 days · $8.99"'), 'accueil EN CTA prix')
t(hero.includes('cta: "Ver mis 7 días · $8.99"'), 'accueil ES CTA prix')
t(!hero.includes('cta: "Découvrir Premium"'), 'accueil : plus de CTA sans prix')

// Fiche : CTA prix depuis la source unique PRICE_TRIP/PRICE_TRIP_EUR
t(prod.includes('Activer mon alerte · dès ${PRICE_TRIP||PRICE_TRIP_EUR}'), 'fiche FR CTA prix source unique')
t(prod.includes('Turn on my alert · from ${PRICE_TRIP||PRICE_TRIP_EUR}'), 'fiche EN CTA prix')
t(prod.includes('Activar mi alerta · desde ${PRICE_TRIP||PRICE_TRIP_EUR}'), 'fiche ES CTA prix')

// Score fiche AA sur blanc (avant 2,78 / 2,20 / 3,55 ; après 5,33 / 5,43 / 5,48)
t(prod.includes('status==="clean"?"#007A5C":status==="moderate"?"#9A5B00":"#C92A1B"'), 'score fiche couleurs AA')

// Micro-texte accueil >= 12 px (classes du premier écran + rails desktop)
for (const bad of ['.hh-fresh{display:flex;align-items:center;gap:7px;font-size:11px',
                   '.hh-dated{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:10px',
                   '.hh-rail-card .commune{font-size:10px', '.hh-rail-card .meta{font-size:10px']) {
  t(!hero.includes(bad), 'accueil micro-texte relevé : ' + bad.slice(0, 32))
}
// Micro-texte fiche >= 12 px (INDICE, jours, badge Premium)
t(!prod.includes('font:"800 9px/1'), 'fiche INDICE >= 12px')
t(!prod.includes('font:"800 9.5px/1'), 'fiche jours/badge >= 12px')

console.log(n + ' checks')
