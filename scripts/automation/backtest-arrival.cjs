#!/usr/bin/env node
'use strict'

/**
 * backtest-arrival.cjs - mesure honnête des épisodes d'ARRIVÉE.
 *
 * Un « épisode d'arrivée » = premier jour où une plage passe de propre à
 * modéré/éviter. On le compare entre la PRÉVISION (archive, premier jour
 * d'alerte après le snapshot) et le RÉEL (observations history.json + day-0
 * des snapshots).
 *
 * Depuis #1808 (0dff1c3d5), chaque snapshot peut aussi porter wind/banks :
 * ce script les stratifie quand ils existent, et déclare INCONCLUSIF quand
 * les volumes enrichis sont insuffisants. Il ne change AUCUN seuil public et
 * n'écrit aucun chiffre de calibration : il mesure, agrège (sans PII), et
 * s'arrête là.
 *
 * Usage :
 *   node scripts/automation/backtest-arrival.cjs            # rapport + JSON
 *   node scripts/automation/backtest-arrival.cjs --selftest # invariants
 */

const fs = require('node:fs')
const path = require('node:path')
const { loadJSON, isAlertStatus } = require('./backtest-forecast.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const ARCHIVE_PATH = path.join(ROOT, 'public/api/copernicus/forecast-archive.json')
const HISTORY_PATH = path.join(ROOT, 'public/api/copernicus/history.json')
const OUT_PATH = path.join(__dirname, 'data/backtest-arrival.json')

// Fenêtre d'arrivée : une prévision 7 jours (J+1..J+6). Tolérance de date ±1
// jour : la bascule satellite est datée au jour près, pas à l'heure.
const HORIZON_DAYS = 6
const MATCH_TOLERANCE_DAYS = 1
// Règle de pouce a priori (pas un seuil produit) : en dessous de 30 épisodes
// réels dans une strate, on ne peut rien calibrer honnêtement.
const MIN_EPISODES_FOR_SIGNAL = 30

function isoAddDays(iso, days) {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function dayDiff(from, to) {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000)
}

/** Région d'une plage : les ids GP sont préfixés « gp- », le reste = MQ. */
function beachRegion(beachId) {
  return String(beachId).startsWith('gp-') ? 'gp' : 'mq'
}

/**
 * Série d'observations RÉELLES par plage : history.json + les entrées day-0
 * (type « observation ») de chaque snapshot. Triée, dédupliquée par date.
 * Les trous entre deux observations restent des trous : rien n'est interpolé.
 */
function buildActualSeries(history, snapshots) {
  const byBeach = {}
  const push = (beach, date, status) => {
    if (!date || !status) return
    ;(byBeach[beach] = byBeach[beach] || []).push({ date, status })
  }
  for (const e of history) for (const l of (e.levels || [])) push(l.id, e.date, l.status)
  for (const snap of snapshots) {
    for (const [beach, bf] of Object.entries(snap.forecasts || {})) {
      const d0 = (bf.forecast || [])[0]
      if (d0 && d0.type === 'observation' && d0.date === snap.date) push(beach, snap.date, d0.status)
    }
  }
  for (const id in byBeach) {
    byBeach[id].sort((a, b) => a.date.localeCompare(b.date))
    const seen = new Set()
    byBeach[id] = byBeach[id].filter(o => (seen.has(o.date) ? false : (seen.add(o.date), true)))
  }
  return byBeach
}

/** Un snapshot est « enrichi » dès qu'il porte du vent ou des bancs. */
function isEnriched(snap) {
  return !!(snap && (snap.wind || snap.banks))
}

/**
 * Rythme d'arrivées RÉELLES observé sur toute la série : jours observés,
 * épisodes distincts (plage + date), jours par épisode. Sert de repli honnête
 * quand la période enrichie ne contient encore aucun épisode (saison calme) :
 * on extrapole le rythme MESURÉ, on ne l'invente pas.
 */
function observedEpisodeRate(actualSeries) {
  const dates = new Set()
  const episodes = new Set()
  for (const [beach, obs] of Object.entries(actualSeries)) {
    for (const o of obs) dates.add(o.date)
    for (let i = 1; i < obs.length; i++) {
      if (!isAlertStatus(obs[i - 1].status) && isAlertStatus(obs[i].status)) episodes.add(beach + '|' + obs[i].date)
    }
  }
  return {
    observedDays: dates.size,
    episodes: episodes.size,
    daysPerEpisode: episodes.size ? Math.round((dates.size / episodes.size) * 10) / 10 : null,
  }
}

/**
 * Première date d'alerte strictement après `after` et dans la fenêtre, ou null.
 * `series` = [{date, status}] triée.
 */
function firstAlertAfter(series, after, horizonEnd) {
  for (const o of series) {
    if (o.date <= after) continue
    if (o.date > horizonEnd) return null
    if (isAlertStatus(o.status)) return o.date
  }
  return null
}

/** Classification d'un épisode prévu vs réel (tolérance ±1 jour). */
function classifyArrival(predictedDate, actualDate, tolerance = MATCH_TOLERANCE_DAYS) {
  if (predictedDate && actualDate) {
    return Math.abs(dayDiff(predictedDate, actualDate)) <= tolerance ? 'hit' : 'timing-miss'
  }
  if (predictedDate) return 'false-positive'
  if (actualDate) return 'false-negative'
  return 'none'
}

/**
 * Une ligne par (snapshot, plage) où une arrivée est PRÉVUE ou RÉELLE dans la
 * fenêtre, uniquement si la plage est propre au snapshot (sinon c'est un
 * échouage déjà là, pas une arrivée). Aucune donnée inventée : vent/bancs
 * restent null quand le snapshot n'est pas enrichi.
 */
function collectRows(snapshots, actualSeries) {
  const rows = []
  for (const snap of snapshots) {
    const horizonEnd = isoAddDays(snap.date, HORIZON_DAYS)
    for (const [beach, bf] of Object.entries(snap.forecasts || {})) {
      const fc = (bf.forecast || []).slice().sort((a, b) => a.date.localeCompare(b.date))
      const d0 = fc.find(d => d.date === snap.date)
      if (!d0 || isAlertStatus(d0.status)) continue // pas une bascule propre → alerte
      const predictedDate = firstAlertAfter(fc, snap.date, horizonEnd)
      const actualSeriesForBeach = actualSeries[beach] || []
      const actualDate = firstAlertAfter(actualSeriesForBeach, snap.date, horizonEnd)
      if (!predictedDate && !actualDate) continue
      // Sans AUCUNE observation réelle dans la fenêtre, une arrivée prévue ne
      // peut être ni confirmée ni infirmée : « non vérifiée », jamais un faux
      // positif fabriqué par un trou de données.
      const covered = actualSeriesForBeach.some(o => o.date > snap.date && o.date <= horizonEnd)
      const outcome = predictedDate && !actualDate && !covered
        ? 'unverified'
        : classifyArrival(predictedDate, actualDate)
      const region = beachRegion(beach)
      const predEntry = predictedDate ? fc.find(d => d.date === predictedDate) : null
      rows.push({
        snapshotDate: snap.date,
        beach,
        region,
        predictedDate,
        actualDate,
        outcome,
        timingErrorDays: predictedDate && actualDate ? Math.abs(dayDiff(predictedDate, actualDate)) : null,
        alertConfidence: predEntry && typeof predEntry.confidence === 'number' ? predEntry.confidence : null,
        enriched: isEnriched(snap),
        wind: snap.wind ? snap.wind[region] || null : null,
        banks: snap.banks || null,
      })
    }
  }
  return rows
}

function pct(hit, n) {
  return n ? Math.round((hit / n) * 100) : null
}

function rateBlock(rows) {
  const hit = rows.filter(r => r.outcome === 'hit').length
  const fp = rows.filter(r => r.outcome === 'false-positive').length
  const fn = rows.filter(r => r.outcome === 'false-negative').length
  const timing = rows.filter(r => r.outcome === 'timing-miss').length
  const unverified = rows.filter(r => r.outcome === 'unverified').length
  const matched = rows.filter(r => r.timingErrorDays != null)
  const maeDays = matched.length
    ? Math.round((matched.reduce((s, r) => s + r.timingErrorDays, 0) / matched.length) * 100) / 100
    : null
  return {
    episodes: rows.length,
    hit,
    falsePositive: fp,
    falseNegative: fn,
    timingMiss: timing,
    unverified,
    precisionPct: pct(hit, hit + fp + timing),
    recallPct: pct(hit, hit + fn + timing),
    maeDays,
  }
}

function windSpeedTranche(speed) {
  if (typeof speed !== 'number' || !Number.isFinite(speed)) return null
  if (speed < 15) return '<15 km/h'
  if (speed <= 25) return '15-25 km/h'
  return '>25 km/h'
}

function banksMassTranche(banks) {
  if (!banks || typeof banks.mass !== 'number' || !Number.isFinite(banks.mass)) return null
  if (banks.mass === 0) return '0'
  if (banks.mass < 1) return '0-1'
  if (banks.mass <= 5) return '1-5'
  return '>5'
}

function confidenceBand(conf) {
  if (typeof conf !== 'number' || !Number.isFinite(conf)) return null
  if (conf < 40) return '0-39'
  if (conf < 60) return '40-59'
  return '60+'
}

function groupBy(rows, keyFn) {
  const out = {}
  for (const r of rows) {
    const k = keyFn(r)
    if (k == null) continue
    ;(out[k] = out[k] || []).push(r)
  }
  return out
}

function aggregate(rows, snapshots) {
  const enrichedSnaps = snapshots.filter(isEnriched)
  const enrichedDates = new Set(enrichedSnaps.map(s => s.date))
  const enrichedRows = rows.filter(r => enrichedDates.has(r.snapshotDate))
  const byRegion = {}
  for (const [k, rs] of Object.entries(groupBy(rows, r => r.region))) byRegion[k] = rateBlock(rs)
  const byConfidence = {}
  for (const [k, rs] of Object.entries(groupBy(rows.filter(r => r.predictedDate), r => confidenceBand(r.alertConfidence)))) {
    byConfidence[k] = rateBlock(rs)
  }
  const byWind = {}
  for (const [k, rs] of Object.entries(groupBy(enrichedRows, r => windSpeedTranche(r.wind && r.wind.speed)))) {
    byWind[k] = rateBlock(rs)
  }
  const byBanks = {}
  for (const [k, rs] of Object.entries(groupBy(enrichedRows, r => banksMassTranche(r.banks)))) {
    byBanks[k] = rateBlock(rs)
  }

  // Épisodes RÉELS distincts (plage + date) vus par les fenêtres enrichies :
  // plusieurs snapshots peuvent voir le même épisode, on ne le compte qu'une fois.
  const distinctEpisodes = new Set(enrichedRows.filter(r => r.actualDate).map(r => r.beach + '|' + r.actualDate))
  const episodeCount = distinctEpisodes.size
  const enrichedDays = new Set(enrichedSnaps.map(s => s.date)).size
  const estimatedDaysForSignal = enrichedDays > 0 && episodeCount > 0
    ? Math.ceil(MIN_EPISODES_FOR_SIGNAL * enrichedDays / episodeCount)
    : null

  return {
    rows: rows.length,
    overall: rateBlock(rows),
    byRegion,
    byConfidenceBand: byConfidence,
    enriched: {
      snapshotDays: enrichedDays,
      rows: enrichedRows.length,
      actualArrivalEpisodes: episodeCount,
      byWindSpeed: Object.keys(byWind).length ? byWind : null,
      byBanksMass: Object.keys(byBanks).length ? byBanks : null,
      minEpisodesForSignal: MIN_EPISODES_FOR_SIGNAL,
      estimatedDaysForSignal,
      verdict: episodeCount >= MIN_EPISODES_FOR_SIGNAL ? 'SIGNAL_EXPLOITABLE' : 'INCONCLUSIF',
    },
  }
}

function run() {
  console.log('=== Arrival Backtest (épisodes d\'arrivée) ===')
  const archive = loadJSON(ARCHIVE_PATH, { snapshots: [] })
  const historyData = loadJSON(HISTORY_PATH, { history: [] })
  const snapshots = (archive.snapshots || []).slice().sort((a, b) => a.date.localeCompare(b.date))
  if (!snapshots.length) {
    console.log('Archive vide : rien à mesurer.')
    return
  }
  const actualSeries = buildActualSeries(historyData.history || [], snapshots)
  const rows = collectRows(snapshots, actualSeries)
  const summary = aggregate(rows, snapshots)
  const rate = observedEpisodeRate(actualSeries)
  summary.enriched.observedDays = rate.observedDays
  summary.enriched.actualEpisodesAllPeriod = rate.episodes
  summary.enriched.daysPerEpisode = rate.daysPerEpisode
  summary.enriched.estimatedDaysAtObservedRate = rate.daysPerEpisode
    ? Math.ceil(MIN_EPISODES_FOR_SIGNAL * rate.daysPerEpisode)
    : null

  console.log(`Snapshots: ${snapshots.length} | dont enrichis (bancs/vent): ${summary.enriched.snapshotDays}`)
  console.log(`Épisodes candidats (prévus ou réels): ${summary.overall.episodes}`)
  console.log(`  vraies alertes=${summary.overall.hit} | faux positifs=${summary.overall.falsePositive} | faux négatifs=${summary.overall.falseNegative} | mauvais jour=${summary.overall.timingMiss} | non vérifiées=${summary.overall.unverified}`)
  console.log(`  précision=${summary.overall.precisionPct}% | rappel=${summary.overall.recallPct}% | MAE=${summary.overall.maeDays ?? 'n/a'} j`)
  console.log('\nPar région:')
  for (const [k, v] of Object.entries(summary.byRegion)) {
    console.log(`  ${k}: n=${v.episodes} hit=${v.hit} FP=${v.falsePositive} FN=${v.falseNegative} timing=${v.timingMiss} précision=${v.precisionPct}%`)
  }
  console.log('\nPar tranche de confiance de l\'alerte prévue:')
  for (const [k, v] of Object.entries(summary.byConfidenceBand)) {
    console.log(`  ${k}: n=${v.episodes} hit=${v.hit} précision=${v.precisionPct}%`)
  }
  console.log(`\nEnrichi (bancs/vent): ${summary.enriched.snapshotDays} jours | épisodes réels distincts=${summary.enriched.actualArrivalEpisodes} | verdict=${summary.enriched.verdict}`)
  if (summary.enriched.byWindSpeed) console.log('  vent:', JSON.stringify(summary.enriched.byWindSpeed))
  if (summary.enriched.byBanksMass) console.log('  bancs:', JSON.stringify(summary.enriched.byBanksMass))
  if (summary.enriched.estimatedDaysForSignal == null) {
    console.log('  → aucun épisode réel dans la période enrichie : nombre de jours avant signal NON ESTIMABLE sur la seule période enrichie.')
    if (summary.enriched.estimatedDaysAtObservedRate != null) {
      console.log(`  → repli au rythme réellement observé (${summary.enriched.actualEpisodesAllPeriod} épisode(s) / ${summary.enriched.observedDays} j) : ~${summary.enriched.estimatedDaysAtObservedRate} jours avant ${MIN_EPISODES_FOR_SIGNAL} épisodes (saison calme = projection longue, à re-mesurer en saison).`)
    }
  } else {
    console.log(`  → ~${summary.enriched.estimatedDaysForSignal} jours enrichis avant ${MIN_EPISODES_FOR_SIGNAL} épisodes réels (au rythme mesuré).`)
  }
  console.log('  Aucun seuil public ni calibration modifié par ce script.')

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true })
  fs.writeFileSync(OUT_PATH, JSON.stringify({ computed: new Date().toISOString(), horizonDays: HORIZON_DAYS, matchToleranceDays: MATCH_TOLERANCE_DAYS, ...summary }, null, 2))
  console.log(`\nRésultats (agrégés, sans PII) → ${path.relative(ROOT, OUT_PATH)}`)
}

/** Invariants déterministes sur des entrées synthétiques : classification, bornes, strates. */
function selfTest() {
  console.log('=== Arrival backtest self-test ===')
  const fails = []
  const ok = (name, cond) => { console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${name}`); if (!cond) fails.push(name) }

  ok('isoAddDays simple', isoAddDays('2026-12-01', 6) === '2026-12-07')
  ok('isoAddDays franchit le mois', isoAddDays('2026-11-29', 3) === '2026-12-02')
  ok('région MQ par défaut', beachRegion('les-salines') === 'mq')
  ok('région GP préfixée', beachRegion('gp-moule') === 'gp')
  ok('classification même jour = hit', classifyArrival('2026-12-03', '2026-12-03') === 'hit')
  ok('classification ±1 j = hit', classifyArrival('2026-12-03', '2026-12-04') === 'hit')
  ok('classification écart 2 j = timing-miss', classifyArrival('2026-12-03', '2026-12-05') === 'timing-miss')
  ok('prévu seul = faux positif', classifyArrival('2026-12-03', null) === 'false-positive')
  ok('réel seul = faux négatif', classifyArrival(null, '2026-12-03') === 'false-negative')
  ok('aucun = none', classifyArrival(null, null) === 'none')

  const mkSnap = (date, beach, series, extra) => ({
    date,
    forecasts: { [beach]: { forecast: series.map(([d, status, confidence]) => ({ date: d, status, confidence: confidence ?? 60, type: d === date ? 'observation' : 'tendance' })) } },
    ...extra,
  })
  const cleanTo = (date, _start, end, statusOnEnd) => {
    const out = [[date, 'clean']]
    for (let i = 1; i <= 6; i++) {
      const d = isoAddDays(date, i)
      out.push([d, d === end ? statusOnEnd : 'clean'])
    }
    return out
  }

  // J1 : arrivée prévue ET réelle le même jour (hit), snapshot enrichi vent/bancs.
  const s1 = mkSnap('2026-12-01', 'a', cleanTo('2026-12-01', '', '2026-12-03', 'moderate'), { wind: { mq: { speed: 22, dir: 90 } }, banks: { count: 2, mass: 3.5, points: 40 } })
  // J2 : prévue J+2, aucune réelle (faux positif).
  const s2 = mkSnap('2026-12-02', 'b', cleanTo('2026-12-02', '', '2026-12-04', 'avoid'))
  // J3 : aucune prévue, réelle J+4 (faux négatif).
  const s3 = mkSnap('2026-12-03', 'gp-c', cleanTo('2026-12-03', '', null, 'clean'))
  // J4 : prévue J+1, réelle J+5 (mauvais jour).
  const s4 = mkSnap('2026-12-04', 'd', cleanTo('2026-12-04', '', '2026-12-05', 'moderate'))
  // J5 : déjà en alerte au day-0 → aucune ligne d'arrivée.
  const s5 = mkSnap('2026-12-05', 'e', [['2026-12-05', 'avoid'], ['2026-12-06', 'avoid']])
  // J6 : alerte prévue J+7 (hors horizon) → ignorée.
  const s6 = mkSnap('2026-12-06', 'f', [['2026-12-06', 'clean'], ['2026-12-07', 'clean'], ['2026-12-08', 'clean'], ['2026-12-09', 'clean'], ['2026-12-10', 'clean'], ['2026-12-11', 'clean'], ['2026-12-12', 'clean'], ['2026-12-13', 'avoid']])

  // J7 : arrivée prévue mais AUCUNE observation réelle dans la fenêtre → non vérifiée.
  const s7 = mkSnap('2026-12-10', 'g', cleanTo('2026-12-10', '', '2026-12-12', 'moderate'))

  const actual = {
    a: [{ date: '2026-12-01', status: 'clean' }, { date: '2026-12-03', status: 'moderate' }],
    b: [{ date: '2026-12-02', status: 'clean' }, { date: '2026-12-04', status: 'clean' }],
    'gp-c': [{ date: '2026-12-03', status: 'clean' }, { date: '2026-12-07', status: 'avoid' }],
    d: [{ date: '2026-12-04', status: 'clean' }, { date: '2026-12-09', status: 'moderate' }],
    e: [{ date: '2026-12-05', status: 'avoid' }],
    f: [{ date: '2026-12-06', status: 'clean' }],
    g: [{ date: '2026-12-10', status: 'clean' }],
  }
  const rows = collectRows([s1, s2, s3, s4, s5, s6, s7], actual)
  const by = (beach) => rows.find(r => r.beach === beach)
  ok('hit détecté (a)', by('a') && by('a').outcome === 'hit')
  ok('faux positif détecté (b)', by('b') && by('b').outcome === 'false-positive')
  ok('faux négatif détecté (gp-c)', by('gp-c') && by('gp-c').outcome === 'false-negative')
  ok('mauvais jour détecté (d)', by('d') && by('d').outcome === 'timing-miss' && by('d').timingErrorDays === 4)
  ok('day-0 déjà en alerte → aucune ligne (e)', !by('e'))
  ok('alerte hors horizon ignorée (f)', !by('f'))
  ok('trou de données → non vérifiée, pas un faux positif (g)', by('g') && by('g').outcome === 'unverified')

  const agg = aggregate(rows, [s1, s2, s3, s4, s5, s6])
  ok('agrégat: 1 hit / 1 FP / 1 FN / 1 timing', agg.overall.hit === 1 && agg.overall.falsePositive === 1 && agg.overall.falseNegative === 1 && agg.overall.timingMiss === 1)
  ok('précision = 1/3', agg.overall.precisionPct === 33)
  ok('rappel = 1/3', agg.overall.recallPct === 33)
  ok('MAE = 2 j (moyenne 0 et 4 sur les appariés)', agg.overall.maeDays === 2)
  ok('1 snapshot enrichi', agg.enriched.snapshotDays === 1)
  ok('strates vent calculées', !!agg.enriched.byWindSpeed && !!agg.enriched.byWindSpeed['15-25 km/h'])
  ok('strates bancs calculées', !!agg.enriched.byBanksMass && !!agg.enriched.byBanksMass['1-5'])
  ok('verdict inconclusif sous 30 épisodes', agg.enriched.verdict === 'INCONCLUSIF')
  ok('jours estimés non nuls avec 1 épisode enrichi', agg.enriched.estimatedDaysForSignal === 30)

  const aggNoEnrich = aggregate(rows, [s2, s3, s4, s5, s6])
  ok('aucun snapshot enrichi → strates null (inconclusif)', aggNoEnrich.enriched.byWindSpeed === null && aggNoEnrich.enriched.byBanksMass === null)
  ok('aucun snapshot enrichi → estimation null', aggNoEnrich.enriched.estimatedDaysForSignal === null)

  const rate = observedEpisodeRate(actual)
  ok('rythme observé : 3 épisodes réels (a, gp-c, d)', rate.episodes === 3)
  ok('rythme observé : 9 jours distincts', rate.observedDays === 9)
  ok('rythme observé : 3 j/épisode', rate.daysPerEpisode === 3)

  if (fails.length) { console.error(`\nSELF-TEST FAILED (${fails.length}): ${fails.join(' | ')}`); process.exit(1) }
  console.log('\nAll invariants hold. ✓')
}

module.exports = {
  HORIZON_DAYS,
  MATCH_TOLERANCE_DAYS,
  MIN_EPISODES_FOR_SIGNAL,
  beachRegion,
  buildActualSeries,
  classifyArrival,
  collectRows,
  aggregate,
}

if (require.main === module) {
  if (process.argv.includes('--selftest')) selfTest()
  else run()
}
