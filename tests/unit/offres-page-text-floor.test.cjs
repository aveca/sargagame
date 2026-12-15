#!/usr/bin/env node
'use strict'

/**
 * offres-page-text-floor.test.cjs
 * SARG-HOME-FIRSTSCREEN-OVERHAUL-20261216-01 - page /offres/.
 *
 * DÉFAUT MESURÉ (Chromium 390x844 ET 1280, build local) : 2 textes à 13 px,
 * les lignes « soit X €/jour » (.perday) des cartes d'offre - sous le plancher
 * de lisibilité mobile de 14 px.
 *
 * CE QUE CE TEST VERROUILLE : toute déclaration font-size de la page /offres/
 * générée est >= 14 px (px et rem ; em refusé car non mesurable ici).
 * Mutation : remettre .perday à 13px => échec.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')
const { readObservationIso } = require('../../scripts/lib/home-first.cjs')

const root = path.resolve(__dirname, '..', '..')
const region = (id) => JSON.parse(fs.readFileSync(path.join(root, 'regions', id + '.json'), 'utf8'))

for (const id of ['mq', 'florida', 'tulum']) {
  const html = buildOffersPage(region(id), readObservationIso(root, id))
  const decls = [...html.matchAll(/font-size:\s*([\d.]+)(rem|px|em)/g)]
  assert.ok(decls.length >= 4, id + ' : déclarations font-size trouvées (' + decls.length + ')')
  for (const [, raw, unit] of decls) {
    assert.notEqual(unit, 'em', id + ' : font-size en em non mesurable (' + raw + 'em)')
    const px = unit === 'rem' ? parseFloat(raw) * 16 : parseFloat(raw)
    assert.ok(px >= 14, id + ' : texte ' + raw + unit + ' (' + px + 'px) < 14px')
  }
}

console.log('PASS offres page text >= 14px')
