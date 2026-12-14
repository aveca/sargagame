'use strict'

/**
 * forecast-archive.cjs - capture append-only des prévisions datées.
 *
 * HISTORIQUE : l'archive (public/api/copernicus/forecast-archive.json) ne
 * contenait que { date, updatedAt, forecasts }. Le backtest pouvait donc
 * mesurer le statut prévu vs réalisé, mais PAS rejouer les épisodes
 * d'arrivée : ni les bancs de sargasses ni le vent par snapshot n'étaient
 * figés. Ce module ajoute un RÉSUMÉ MINIMAL, NON CHROMATIQUE et BORNÉ par
 * snapshot :
 *
 *   observationAt : horodatage de l'OBSERVATION satellite (erddapTimestamp)
 *   updatedAt     : horodatage de PUBLICATION (génération du snapshot)
 *   modelVersion  : version du modèle de prévision
 *   wind          : { mq:{speed,dir}, gp:{speed,dir} } (vitesse km/h, direction °)
 *   banks         : { count, mass, points } (bancs significatifs agrégés)
 *
 * Contrat :
 *  - append-only : jamais moins de jours qu'avant, jamais de troncature ;
 *    un snapshot du même jour est REMPLACÉ (dernier run du jour gagne).
 *  - aucune donnée inventée : une valeur absente/invalide reste null (ou le
 *    résumé est refusé) ; on ne fabrique ni zéro ni horodatage.
 *  - aucune donnée chromatique/PII : pas de hull, centroïde, couleur, plage,
 *    email... uniquement les agrégats ci-dessus.
 *  - taille bornée : le résumé ajouté fait <= MAX_SUMMARY_BYTES octets.
 */

const fs = require('fs')

const MODEL_VERSION = '3.1'
const MAX_SUMMARY_BYTES = 512
const ISLANDS = ['mq', 'gp']

function isFiniteNumber(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

function isoOrNull(v) {
  if (typeof v !== 'string' || !v) return null
  const t = Date.parse(v)
  return Number.isFinite(t) ? v : null
}

function dayOrNull(v) {
  return (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : null
}

/**
 * Vent par île : uniquement speed/dir, arrondis, et seulement s'ils sont
 * finis et dans un domaine physique plausible. Toute autre clé (hourly,
 * nuages, température...) est IGNORÉE : non chromatique et borné.
 */
function summarizeWind(wind) {
  if (!wind || typeof wind !== 'object' || Array.isArray(wind)) return null
  const out = {}
  for (const island of ISLANDS) {
    const w = wind[island]
    if (!w || typeof w !== 'object') continue
    const speed = isFiniteNumber(w.speed) && w.speed >= 0 ? Math.round(w.speed * 10) / 10 : null
    const dir = isFiniteNumber(w.dir) && w.dir >= 0 && w.dir < 360 ? Math.round(w.dir) : null
    if (speed !== null || dir !== null) out[island] = { speed, dir }
  }
  return Object.keys(out).length ? out : null
}

/**
 * Bancs significatifs agrégés : count = nombre de bancs, mass = somme des
 * masses AFAI moyennes, points = somme des points de grille qui les composent.
 * Un tableau vide est une mesure RÉELLE (aucun banc) -> zéros. Un tableau
 * contenant une entrée invalide est REFUSÉ (null) : on n'additionne pas des
 * demi-données en inventant les manquantes.
 */
function summarizeBanks(banks) {
  if (!Array.isArray(banks)) return null
  if (banks.length === 0) return { count: 0, mass: 0, points: 0 }
  let mass = 0
  let points = 0
  for (const b of banks) {
    if (!b || !isFiniteNumber(b.mass) || b.mass < 0 || !isFiniteNumber(b.count) || b.count < 0) return null
    mass += b.mass
    points += b.count
  }
  return { count: banks.length, mass: Math.round(mass * 100) / 100, points: Math.round(points) }
}

function summaryOf(snapshot) {
  return {
    observationAt: snapshot.observationAt ?? null,
    modelVersion: snapshot.modelVersion ?? null,
    wind: snapshot.wind ?? null,
    banks: snapshot.banks ?? null,
  }
}

function summaryBytes(snapshot) {
  return Buffer.byteLength(JSON.stringify(summaryOf(snapshot)), 'utf8')
}

function assertBoundedSummary(snapshot) {
  const bytes = summaryBytes(snapshot)
  if (bytes > MAX_SUMMARY_BYTES) {
    throw new Error(`résumé trop grand: ${bytes} > ${MAX_SUMMARY_BYTES} octets`)
  }
  return bytes
}

/**
 * Construit un snapshot VALIDÉ. Lève si les champs requis sont invalides
 * (updatedAt, forecasts) : mieux vaut ne rien écrire qu'écrire à moitié.
 * Les champs optionnels invalides deviennent null, jamais une valeur inventée.
 */
function buildSnapshot(input = {}) {
  const updatedAt = isoOrNull(input.updatedAt)
  if (!updatedAt) throw new Error('updatedAt invalide')
  const date = dayOrNull(input.date) || dayOrNull(updatedAt.slice(0, 10))
  if (!date) throw new Error('date invalide')
  const forecasts = input.forecasts
  if (!forecasts || typeof forecasts !== 'object' || Array.isArray(forecasts) || !Object.keys(forecasts).length) {
    throw new Error('forecasts vide ou invalide')
  }
  const modelVersion = (typeof input.modelVersion === 'string' && input.modelVersion) ? input.modelVersion : MODEL_VERSION
  const snapshot = {
    date,
    updatedAt,
    observationAt: isoOrNull(input.observationAt),
    modelVersion,
    wind: summarizeWind(input.wind),
    banks: summarizeBanks(input.banks),
    forecasts,
  }
  assertBoundedSummary(snapshot)
  return snapshot
}

/**
 * Ajoute (ou remplace le jour même) un snapshot. Ne modifie JAMAIS les autres
 * jours ni les clés inconnues de l'archive. Refuse toute réduction du nombre
 * de jours (garde append-only).
 */
function appendSnapshot(archive, snapshot) {
  const base = (archive && typeof archive === 'object' && Array.isArray(archive.snapshots))
    ? archive
    : { snapshots: [] }
  const prior = base.snapshots.length
  const snapshots = base.snapshots.filter(s => !s || s.date !== snapshot.date)
  snapshots.push(snapshot)
  snapshots.sort((a, b) => String(a.date).localeCompare(String(b.date)))
  if (snapshots.length < prior) {
    throw new Error(`garde append-only: ${snapshots.length} < ${prior} jours`)
  }
  return { ...base, snapshots }
}

function readArchive(archivePath, fsImpl = fs) {
  if (!fsImpl.existsSync(archivePath)) return { snapshots: [] }
  const raw = fsImpl.readFileSync(archivePath, 'utf-8')
  const parsed = JSON.parse(raw) // lève si corrompu -> on REFUSE d'écraser l'historique
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.snapshots)) {
    throw new Error('structure { snapshots: [] } absente')
  }
  return parsed
}

function writeArchive(archivePath, archive, fsImpl = fs) {
  const tmp = `${archivePath}.tmp-${process.pid}`
  fsImpl.writeFileSync(tmp, JSON.stringify(archive), 'utf-8')
  try {
    fsImpl.renameSync(tmp, archivePath)
  } catch (e) {
    // Windows/edge : rename impossible -> écriture directe, tmp nettoyé.
    fsImpl.writeFileSync(archivePath, JSON.stringify(archive), 'utf-8')
    try { fsImpl.unlinkSync(tmp) } catch (_) {}
  }
}

/**
 * Écrit un snapshot dans l'archive. Ne lève pas sur données invalides ou
 * archive illisible : retourne { written:false, reason } sans rien écrire
 * (aucune perte d'historique, aucune donnée inventée).
 */
function writeForecastSnapshot(archivePath, input, fsImpl = fs) {
  let archive
  try {
    archive = readArchive(archivePath, fsImpl)
  } catch (e) {
    return { written: false, reason: `archive illisible (non écrasée): ${e.message}` }
  }
  let snapshot
  try {
    snapshot = buildSnapshot(input)
  } catch (e) {
    return { written: false, reason: e.message }
  }
  let next
  try {
    next = appendSnapshot(archive, snapshot)
  } catch (e) {
    return { written: false, reason: e.message }
  }
  writeArchive(archivePath, next, fsImpl)
  return { written: true, days: next.snapshots.length, snapshot }
}

/**
 * Enrichit le snapshot du jour avec un résumé disponible APRÈS la première
 * écriture (ex. bancs calculés plus loin dans le pipeline). Refuse si le
 * snapshot du jour est absent, si les bancs sont invalides, ou si l'archive
 * est illisible. Ne change jamais le nombre de jours.
 */
function enrichForecastSnapshot(archivePath, date, input = {}, fsImpl = fs) {
  const day = dayOrNull(date)
  if (!day) return { written: false, reason: 'date invalide' }
  let archive
  try {
    archive = readArchive(archivePath, fsImpl)
  } catch (e) {
    return { written: false, reason: `archive illisible: ${e.message}` }
  }
  const idx = archive.snapshots.findIndex(s => s && s.date === day)
  if (idx < 0) return { written: false, reason: `snapshot ${day} absent` }
  const banks = summarizeBanks(input.banks)
  if (banks === null) return { written: false, reason: 'bancs invalides (rien inventé)' }
  const candidate = { ...archive.snapshots[idx], banks }
  try {
    assertBoundedSummary(candidate)
  } catch (e) {
    return { written: false, reason: e.message }
  }
  const snapshots = archive.snapshots.slice()
  snapshots[idx] = candidate
  writeArchive(archivePath, { ...archive, snapshots }, fsImpl)
  return { written: true, days: snapshots.length, banks }
}

module.exports = {
  MODEL_VERSION,
  MAX_SUMMARY_BYTES,
  appendSnapshot,
  buildSnapshot,
  enrichForecastSnapshot,
  readArchive,
  summarizeBanks,
  summarizeWind,
  summaryBytes,
  writeForecastSnapshot,
}
