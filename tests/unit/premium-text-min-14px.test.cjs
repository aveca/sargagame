#!/usr/bin/env node
'use strict'

/**
 * premium-text-min-14px.test.cjs — aucun texte de /premium/ sous 14 px.
 *
 * DÉFAUT MESURÉ EN NAVIGATEUR (Chromium headless, live 2026-12-15, 390x844 ET
 * 1280) : 9 surfaces de texte visibles sous 14 px sur la page d'achat :
 *   - 13,12 px : les 4 notes (fonctions identiques, verdict suspendu, résultat
 *     agrégé, source du chiffre) + le lien « page fiabilité » ;
 *   - 12 px : le badge « 30 jours » ;
 *   - 13,6 px : « Accès à durée fixe… » et le pied de page.
 * Règle propriétaire : texte courant >= 14 px mobile.
 *
 * CONTRAT VERROUILLÉ ICI : toute déclaration font-size de la page générée est
 * >= 14 px (rem compté sur la racine 16 px), pour les régions fr, en et es.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')

const root = path.resolve(__dirname, '../..')
const region = (id) => JSON.parse(fs.readFileSync(path.join(root, 'regions', id + '.json'), 'utf8'))
const cases = [
  ['mq', 'fr'],
  ['florida', 'en'],
  ['tulum', 'es'],
]

for (const [id, lang] of cases) {
  const html = buildPage(Object.assign({}, region(id), { primaryLang: lang }))
  const decls = [...html.matchAll(/font-size:\s*([\d.]+)(rem|px|em)/g)]
  assert.ok(decls.length >= 8, id + ' : les déclarations font-size sont bien trouvées (' + decls.length + ')')
  for (const [, raw, unit] of decls) {
    const v = parseFloat(raw)
    // em = taille relative inconnue ici : refusé plutôt que supposé grand.
    assert.notEqual(unit, 'em', id + ' : font-size en em non mesurable (' + raw + 'em)')
    const px = unit === 'rem' ? v * 16 : v
    assert.ok(px >= 14, id + ' : texte ' + raw + unit + ' (' + px + 'px) < 14 px')
  }
}

console.log('PASS premium text >= 14px')
