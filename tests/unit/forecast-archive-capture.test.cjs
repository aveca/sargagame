#!/usr/bin/env node
'use strict'

/**
 * forecast-archive-capture.test.cjs - SARG-SCIENTIFIC-DATA-CAPTURE-20261215-01
 *
 * CONTRAT du writer d'archive des prévisions :
 *  - champs capturés par snapshot : observationAt (observation satellite),
 *    updatedAt (publication), modelVersion, wind {mq,gp}->{speed,dir},
 *    banks {count,mass,points} ;
 *  - taille du résumé bornée (<= MAX_SUMMARY_BYTES) ;
 *  - append-only : jamais moins de jours, même jour remplacé, autres jours
 *    intacts ;
 *  - refus sans invention : données invalides -> null ou refus explicite,
 *    archive corrompue -> jamais écrasée.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const LIB = require('../../scripts/lib/forecast-archive.cjs')
const {
  MODEL_VERSION, MAX_SUMMARY_BYTES, appendSnapshot, buildSnapshot,
  enrichForecastSnapshot, readArchive, summarizeBanks, summarizeWind,
  summaryBytes, writeForecastSnapshot,
} = LIB

let n = 0
function t(cond, label) {
  n++
  assert.ok(cond, label)
  console.log('OK  ' + label)
}

function tmpArchive() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-forecast-archive-'))
  return path.join(dir, 'forecast-archive.json')
}

const FORECASTS = {
  'grande-anse': { forecast: [{ date: '2026-12-15', status: 'clean', confidence: 60 }], forecastMethod: 'honest-v3' },
}

const BASE = {
  date: '2026-12-15',
  updatedAt: '2026-12-15T07:05:00.000Z',
  observationAt: '2026-12-14T12:00:00Z',
  modelVersion: MODEL_VERSION,
  wind: {
    mq: { speed: 23.8, dir: 77, cloud_cover: 28, temperature: 28, hourly: [{ speed: 15, dir: 61 }] },
    gp: { speed: 18.2, dir: 95, hourly: [{ speed: 12, dir: 90 }] },
  },
  banks: [{ mass: 0.21, count: 12, hull: [[1, 2]], centroid: [14.5, -61.0] }, { mass: 0.2, count: 6 }],
  forecasts: FORECASTS,
}

// 1. Champs capturés + horodatages observation/publication distincts.
const snap = buildSnapshot(BASE)
t(snap.date === '2026-12-15', 'date du snapshot = jour de publication')
t(snap.updatedAt === BASE.updatedAt, 'updatedAt (publication) conservé')
t(snap.observationAt === BASE.observationAt, 'observationAt (observation satellite) capturé')
t(snap.modelVersion === MODEL_VERSION, 'modelVersion capturée')
t(JSON.stringify(snap.forecasts) === JSON.stringify(FORECASTS), 'forecasts inchangés')

// 2. Vent : seulement speed/dir arrondis, aucune clé météo supplémentaire.
t(JSON.stringify(snap.wind) === JSON.stringify({ mq: { speed: 23.8, dir: 77 }, gp: { speed: 18.2, dir: 95 } }),
  'vent résumé = speed/dir uniquement (hourly/cloud/temp ignorés)')
t(summarizeWind({ mq: { speed: 10 } }) && summarizeWind({ mq: { speed: 10 } }).mq.dir === null,
  'direction absente -> null (pas inventée)')
t(summarizeWind({ mq: { speed: NaN, dir: 400 } }) === null,
  'vent invalide -> null (pas de valeur inventée)')
t(summarizeWind({ gp: { speed: -3, dir: 10 } }).gp.speed === null,
  'vitesse négative rejetée -> null')

// 3. Bancs agrégés : count/mass/points seulement, aucune géométrie.
t(JSON.stringify(summarizeBanks([{ mass: 0.21, count: 12 }, { mass: 0.2, count: 6 }])) ===
  JSON.stringify({ count: 2, mass: 0.41, points: 18 }), 'bancs = {count, mass, points} agrégés')
t(JSON.stringify(summarizeBanks([])) === JSON.stringify({ count: 0, mass: 0, points: 0 }),
  'aucun banc (tableau vide) = zéros réels')
t(summarizeBanks([{ mass: 0.2, count: 3 }, { mass: 'x', count: 1 }]) === null,
  'un banc invalide -> résumé refusé (pas de demi-somme inventée)')
t(summarizeBanks(null) === null, 'bancs indisponibles -> null')
t(!('hull' in snap.banks) && !('centroid' in snap.banks), 'aucune géométrie/couleur dans le résumé bancs')

// 4. Taille bornée : le résumé ajouté reste <= MAX_SUMMARY_BYTES.
t(summaryBytes(snap) <= MAX_SUMMARY_BYTES, `résumé borné (${summaryBytes(snap)} <= ${MAX_SUMMARY_BYTES} o)`)
const bigWind = { mq: { speed: 12, dir: 90, hourly: Array.from({ length: 500 }, (_, i) => ({ speed: i, dir: i % 360 })) } }
const bigSnap = buildSnapshot({ ...BASE, wind: bigWind })
t(summaryBytes(bigSnap) <= MAX_SUMMARY_BYTES, 'hourly massif ignoré -> résumé toujours borné')

// 5. Champs strictement whitelistés (non chromatique, aucune PII).
t(JSON.stringify(Object.keys(snap).sort()) ===
  JSON.stringify(['banks', 'date', 'forecasts', 'modelVersion', 'observationAt', 'updatedAt', 'wind']),
  'aucun champ hors whitelist dans le snapshot')

// 6. Données requises invalides -> refus explicite (throw), aucune écriture partielle.
let threw = false
try { buildSnapshot({ ...BASE, updatedAt: 'pas-une-date' }) } catch (_) { threw = true }
t(threw, 'updatedAt invalide -> refus')
threw = false
try { buildSnapshot({ ...BASE, forecasts: {} }) } catch (_) { threw = true }
t(threw, 'forecasts vide -> refus')
t(buildSnapshot({ ...BASE, observationAt: 'n/a' }).observationAt === null,
  'observationAt invalide -> null (jamais un horodatage inventé)')

// 7. append-only en mémoire : même jour remplacé, autres jours intacts, jamais moins.
const a1 = appendSnapshot({ snapshots: [] }, buildSnapshot({ ...BASE, date: '2026-12-13', updatedAt: '2026-12-13T07:00:00Z' }))
const a2 = appendSnapshot(a1, buildSnapshot({ ...BASE, date: '2026-12-14', updatedAt: '2026-12-14T07:00:00Z' }))
const a3 = appendSnapshot(a2, buildSnapshot({ ...BASE, date: '2026-12-15', updatedAt: '2026-12-15T07:00:00Z' }))
t(a3.snapshots.length === 3, '3 jours cumulés')
const a3bis = appendSnapshot(a3, buildSnapshot({ ...BASE, date: '2026-12-15', updatedAt: '2026-12-15T19:00:00Z' }))
t(a3bis.snapshots.length === 3, 'même jour remplacé, pas dupliqué')
t(a3bis.snapshots[2].updatedAt === '2026-12-15T19:00:00Z', 'dernier run du jour gagne')
t(JSON.stringify(a3bis.snapshots[0]) === JSON.stringify(a3.snapshots[0]), 'jours précédents intacts')
let guard = false
try {
  // deux entrées du MÊME jour que celui qu'on réécrit -> la déduplication
  // réduirait le nombre de jours, la garde doit refuser.
  appendSnapshot({ snapshots: [
    buildSnapshot({ ...BASE, date: '2026-12-15', updatedAt: '2026-12-15T07:00:00Z' }),
    buildSnapshot({ ...BASE, date: '2026-12-15', updatedAt: '2026-12-15T19:00:00Z' }),
  ] }, buildSnapshot({ ...BASE, date: '2026-12-15' }))
} catch (_) { guard = true }
t(guard, 'garde append-only: refuse une réduction du nombre de jours')
const withMeta = appendSnapshot({ snapshots: [], owner: 'moat' }, buildSnapshot(BASE))
t(withMeta.owner === 'moat', 'clés inconnues de l\'archive préservées')

// 8. Écriture disque réelle + refus d'écraser une archive corrompue.
const archivePath = tmpArchive()
const w1 = writeForecastSnapshot(archivePath, { ...BASE, date: '2026-12-13', updatedAt: '2026-12-13T07:00:00Z' })
const w2 = writeForecastSnapshot(archivePath, { ...BASE, date: '2026-12-14', updatedAt: '2026-12-14T07:00:00Z' })
t(w1.written && w2.written && w2.days === 2, 'écriture disque append-only (2 jours)')
const onDisk = readArchive(archivePath)
t(onDisk.snapshots.length === 2 && onDisk.snapshots[0].date === '2026-12-13', 'ordre chronologique conservé sur disque')

const corruptPath = tmpArchive()
fs.writeFileSync(corruptPath, '{oops', 'utf-8')
const refuse = writeForecastSnapshot(corruptPath, BASE)
t(refuse.written === false && /illisible/.test(refuse.reason), 'archive corrompue -> refus explicite')
t(fs.readFileSync(corruptPath, 'utf-8') === '{oops', 'archive corrompue JAMAIS écrasée')

const invalidWrite = writeForecastSnapshot(tmpArchive(), { ...BASE, forecasts: null })
t(invalidWrite.written === false, 'données invalides -> rien écrit')

// 9. Enrichissement tardif (bancs calculés après la 1re écriture) : même jour, borné, refus sinon.
const enrichPath = tmpArchive()
writeForecastSnapshot(enrichPath, BASE)
const before = fs.readFileSync(enrichPath, 'utf-8')
const badEnrich = enrichForecastSnapshot(enrichPath, '2026-12-15', { banks: [{ mass: 'x' }] })
t(badEnrich.written === false && fs.readFileSync(enrichPath, 'utf-8') === before,
  'bancs invalides -> enrich refusé, archive intacte')
const missingEnrich = enrichForecastSnapshot(enrichPath, '2026-12-01', { banks: [] })
t(missingEnrich.written === false, 'jour absent -> enrich refusé')
const okEnrich = enrichForecastSnapshot(enrichPath, '2026-12-15', { banks: [{ mass: 0.3, count: 7 }] })
t(okEnrich.written && okEnrich.days === 1, 'enrich same-day écrit sans ajouter de jour')
const enriched = readArchive(enrichPath)
t(JSON.stringify(enriched.snapshots[0].banks) === JSON.stringify({ count: 1, mass: 0.3, points: 7 }),
  'résumé bancs présent après enrich')
t(summaryBytes(enriched.snapshots[0]) <= MAX_SUMMARY_BYTES, 'résumé enrichi toujours borné')

console.log(`\n${n}/${n} assertions passed`)
