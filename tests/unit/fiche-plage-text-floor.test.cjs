#!/usr/bin/env node
'use strict'

/**
 * fiche-plage-text-floor.test.cjs — verrou SARG-AUTO-GO-CONTINUOUS-20261216-01.
 *
 * DÉFAUT MESURÉ (build prod local, Chromium headless 390x844, fiche plage
 * ouverte depuis un pin de la carte) : 32 textes rendus sous le plancher de
 * lisibilité mobile de 14 px, et les 2 boutons de confirmation du scan de
 * verdict (« Oui, ça correspond » / « Non, différent ») écrasés en 2-3 lignes
 * dans 143 px de large (flex:1 côte à côte).
 *
 * CONTRAT :
 *  - les tailles de police inline de la fiche (ChasseDetail) et du bloc de
 *    signalement (BeachReport imbriqué dans la fiche) sont ≥ 14 px ;
 *  - le scan de verdict n'a aucune taille inline < 14 px et ses 2 boutons de
 *    confirmation sont empilés pleine largeur (plus de texte écrasé) ;
 *  - les règles CSS de la fiche mesurées sous 14 px sont remontées à 14 px.
 *
 * Mutation testée : repasser `.lc-detail-sub` à 13px ou un bouton de
 * confirmation à 12px -> échec ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n')

const chasse = read('src/ChasseHome.jsx')
const prod = read('src/Sargasses_PROD.jsx')

const sliceFromTo = (src, startMarker, endMarker) => {
  const a = src.indexOf(startMarker)
  assert.ok(a !== -1, 'marqueur de début introuvable : ' + startMarker)
  const b = src.indexOf(endMarker, a + startMarker.length)
  assert.ok(b !== -1, 'marqueur de fin introuvable : ' + endMarker)
  return src.slice(a, b)
}

const inlineFontSizes = (body) => [...body.matchAll(/fontSize:(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]))

// ── 1. Fiche plage (ChasseDetail) : aucune taille inline < 14 px ──────────────
const detailBody = sliceFromTo(chasse, 'export function ChasseDetail(', '\nfunction ')
const detailSizes = inlineFontSizes(detailBody)
assert.ok(detailSizes.length >= 5, `tailles inline attendues dans la fiche (trouvées : ${detailSizes.join(', ')})`)
for (const size of detailSizes) {
  assert.ok(size >= 14, `fiche plage : aucune taille inline sous 14 px (reçu ${size} px)`)
}

// ── 2. Bloc de signalement (BeachReport, rendu DANS la fiche) ────────────────
const reportBody = sliceFromTo(prod, 'function BeachReport(', '\nfunction ')
const reportSizes = inlineFontSizes(reportBody)
assert.ok(reportSizes.length >= 10, `tailles inline attendues dans le bloc de signalement (trouvées : ${reportSizes.join(', ')})`)
for (const size of reportSizes) {
  assert.ok(size >= 14, `bloc de signalement : aucune taille inline sous 14 px (reçu ${size} px)`)
}

// ── 3. Scan de verdict : plancher 14 px + boutons de confirmation empilés ───
const scanBody = sliceFromTo(prod, 'function VerdictRadarScan(', '\nfunction ')
const scanSizes = inlineFontSizes(scanBody)
assert.ok(scanSizes.length >= 4, `tailles inline attendues dans le scan (trouvées : ${scanSizes.join(', ')})`)
for (const size of scanSizes) {
  assert.ok(size >= 14, `scan de verdict : aucune taille inline sous 14 px (reçu ${size} px)`)
}
assert.match(scanBody, /flexDirection:"column"/, 'les 2 boutons de confirmation doivent être empilés (plus de texte écrasé)')
assert.equal((scanBody.match(/width:"100%",minHeight:44/g) || []).length, 2,
  'les 2 boutons de confirmation doivent être pleine largeur')

// ── 4. Règles CSS de la fiche mesurées sous 14 px : remontées à 14 px ────────
const cssRule = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(escaped + '\\{([^}]*)\\}').exec(chasse)
  assert.ok(m, 'règle CSS absente : ' + selector)
  return m[1]
}
const cssFontSize = (selector) => {
  const m = /font-size:\s*([\d.]+)px/.exec(cssRule(selector))
  assert.ok(m, 'font-size absent de ' + selector)
  return Number(m[1])
}
for (const selector of [
  '.lc-detail-tag', '.lc-detail-sub', '.lc-detail-fact', '.lc-nr-cap', '.lc-nr-chip',
  '.lc-nr-score', '.lc-why-btn', '.lc-detail-full', '.lc-detail-fc-h',
]) {
  const size = cssFontSize(selector)
  assert.ok(size >= 14, `${selector} : plancher 14 px (reçu ${size} px)`)
}

console.log('OK — Fiche plage 390x844 : textes ≥ 14 px et boutons de confirmation empilés.')
