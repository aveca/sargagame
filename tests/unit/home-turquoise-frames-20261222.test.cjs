#!/usr/bin/env node
'use strict'
/**
 * Surveillance 2026-12-22 02:27 — rectangles turquoise visuellement vides home MQ.
 * Vérifié navigateur réel : aucune <img>, aucun asset 404 (seuls échecs cert du
 * pont proxy VM) ; panneau destination turquoise = design (badge+nom+53 plages).
 * En revanche les cadres des cartes rail (174×118 desktop) étaient VIDES
 * (héritage #1602 scene-atlas non déployé) -> lus comme image manquante.
 * Correctif : le cadre porte la donnée réelle (indice /100 + statut mesuré,
 * « score daté » hors fenêtre), aucune image inventée.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const hero = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src/HomeHeroV2.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }

t(!hero.includes('<div className="frame" aria-hidden="true" />'), 'cadre rail : plus jamais un rectangle vide')
t(hero.includes('className="frame-score"') && hero.includes('Math.round(b.score)'), 'cadre : indice réel de la plage')
t(hero.includes('{dated ? t.datedScore : t.scoreWord}'), 'cadre : « score daté » hors fenêtre, jamais actuel muet')
t(hero.includes('scoreWord: "indice"') && hero.includes('scoreWord: "index"') && hero.includes('scoreWord: "índice"'), 'libellé indice FR/EN/ES')
t(hero.includes('className="frame-dot"') && hero.includes('STATUS[b.status]'), 'cadre : pastille du statut mesuré')
t(!/scene-atlas/.test(hero.split('const HH_CSS')[1].split('const T =')[0].replace(/\/\*[\s\S]*?\*\//g, '')), 'aucune image scene-atlas référencée (#1602)')
t(hero.includes('min-height:196px') && hero.includes('min-height:230px') && !/\.hh-rail-card\{width:180px;height:/.test(hero),
  'cartes rail : hauteur auto, méta jamais rognée (nom 2 lignes)')

console.log(n + ' checks')
