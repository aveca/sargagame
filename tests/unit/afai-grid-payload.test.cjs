#!/usr/bin/env node
// tests/unit/afai-grid-payload.test.cjs
//
// SARG-AFAI-DATED-LAYER-20261210-01 : le fichier `sargassum-grid.json` doit
// porter l'horodatage de l'OBSERVATION (erddapTimestamp) pour que la carte
// puisse afficher la couche AFAI en état daté 12–36 h sans jamais la dire
// actuelle. `updatedAt` seul (heure de republication) ne prouve rien.
//
// Contrat verrouillé ici :
//   - les points AFAI sont servis TELS QUELS (aucune valeur modifiée) ;
//   - erddapTimestamp valide => conservé + dataAgeMinutes calculé ;
//   - absent/invalide/futur => null + aucun âge (jamais inventé) ;
//   - aucun seuil 12 h / 36 h / 900 min n'est décidé dans la grille.
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')

const ROOT = path.resolve(__dirname, '..', '..')
const { buildAfaiGridPayload } = require(path.join(ROOT, 'scripts', 'lib', 'afai-grid-payload.cjs'))
const now = Date.parse('2026-12-10T18:00:00.000Z')
let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

// Points AFAI réels (forme servie : [lat, lng, indice normalisé]).
const points = [[14.642, -60.86, 0.32], [14.702, -61.79, 0.09], [13.742, -59.96, 0.07]]

const p12 = buildAfaiGridPayload(points, { updatedAt: '2026-12-10T18:00:00.000Z', erddapTimestamp: '2026-12-10T06:00:00Z', now })
t(p12.erddapTimestamp === '2026-12-10T06:00:00Z', 'horodatage observation conservé tel quel')
t(p12.dataAgeMinutes === 720, "âge en minutes calculé depuis l'observation (12 h)")
t(JSON.stringify(p12.points) === JSON.stringify(points), 'points AFAI inchangés (aucune valeur modifiée)')
t(p12.count === 3, 'count = nombre de points')
t(p12.updatedAt === '2026-12-10T18:00:00.000Z', 'updatedAt conservé pour tracer le run pipeline')
t(!('stale' in p12), 'aucune décision de seuil (stale) exportée par la grille')

// 30 h : l'âge réel est exporté ; la fenêtre 12 h/36 h reste décidée par l'UI.
const p30 = buildAfaiGridPayload(points, { erddapTimestamp: '2026-12-09T12:00:00Z', now })
t(p30.dataAgeMinutes === 1800, "30 h : âge réel exporté, aucun état d'affichage décidé ici")

// Fail closed : jamais d'âge inventé, mais on ne jette pas les points servis.
for (const [label, raw] of [
  ['absent', undefined],
  ['invalide', 'not-a-date'],
  ['futur', new Date(now + 3_600_000).toISOString()],
]) {
  const p = buildAfaiGridPayload(points, { updatedAt: '2026-12-10T18:00:00.000Z', erddapTimestamp: raw, now })
  t(p.erddapTimestamp === null, `horodatage ${label} => null (aucun âge inventé)`)
  t(!('dataAgeMinutes' in p), `horodatage ${label} => aucun dataAgeMinutes`)
  t(JSON.stringify(p.points) === JSON.stringify(points), `horodatage ${label} => points servis quand même`)
}

const empty = buildAfaiGridPayload([], { erddapTimestamp: '2026-12-10T06:00:00Z', now })
t(empty.count === 0 && Array.isArray(empty.points) && empty.points.length === 0, 'grille vide : payload valide à 0 point')
const noPoints = buildAfaiGridPayload(undefined, { now })
t(noPoints.count === 0 && Array.isArray(noPoints.points), 'points absents : tableau vide, jamais undefined')

// Câblage : les DEUX writers (racine + régional) passent par le helper.
const src = fs.readFileSync(path.join(ROOT, 'scripts', 'fetch-sargassum-live.cjs'), 'utf8')
const calls = src.match(/buildAfaiGridPayload\(gridPoints, \{ updatedAt, erddapTimestamp \}\)/g) || []
t(calls.length === 2, 'les 2 exports de grille (racine + régions) utilisent le helper')
t(!/JSON\.stringify\(\{ updatedAt, count: gridPoints\.length, points: gridPoints \}\)/.test(src), 'plus aucun export de grille sans horodatage')

console.log(`\nAFAI_GRID_PAYLOAD_TESTS PASS (${n} assertions)`)
