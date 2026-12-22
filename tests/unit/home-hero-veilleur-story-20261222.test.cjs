#!/usr/bin/env node
'use strict'
/**
 * Front 1 home cycle 2 (2026-12-22) — récit du Veilleur ancré donnée réelle :
 * sous-titre storytelling FR/EN/ES + étiquette « la mieux notée » sur la plage
 * synthèse (classement réel ranked[0]), datée hors fenêtre 12 h (jamais
 * « aujourd'hui » sur une mesure ancienne). Aucun prix/offre touché.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const hero = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src/HomeHeroV2.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }

t(hero.includes('sub: "Le Veilleur lit la mer avant toi : satellite + prévision 7 jours, plage par plage, toujours datés."'), 'FR récit Veilleur daté')
t(hero.includes('sub: "The Watcher reads the sea before you: satellite + 7-day forecast, beach by beach, always dated."'), 'EN récit Watcher daté')
t(hero.includes('sub: "El Vigía lee el mar antes que tú: satélite + pronóstico de 7 días, playa por playa, siempre con fecha."'), 'ES récit Vigía daté')

t(hero.includes('bestToday: "La mieux notée aujourd’hui"') && hero.includes('bestLast: "La mieux notée à la dernière mesure"'), 'FR étiquette datée')
t(hero.includes('bestToday: "Top-rated today"') && hero.includes('bestLast: "Top-rated at last measurement"'), 'EN étiquette datée')
t(hero.includes('bestToday: "La mejor valorada hoy"') && hero.includes('bestLast: "La mejor valorada en la última medición"'), 'ES étiquette datée')
t(hero.includes('{best.current ? t.bestToday : t.bestLast}'), '« aujourd’hui » uniquement si verdict actuel (<12 h)')
t(hero.indexOf('hh-now-eyebrow') < hero.indexOf('className="hh-now-name"'), 'étiquette avant le nom de plage')
t(/\.hh-now-eyebrow\{[^}]*color:#00786C/.test(hero), 'étiquette teal encre (contraste AA sur blanc)')

// Bénéfice cycle 1 toujours là, prix inchangés.
t(hero.includes('ctaSub: "Alerte la veille · Prévision 7 j · dès 7,99 € (7 j)"'), 'prix FR inchangé')
t(!/\.hh-hero-frame,\s*\.hh-hint,/.test(hero), 'bénéfice mobile toujours visible')

console.log(n + ' checks')
