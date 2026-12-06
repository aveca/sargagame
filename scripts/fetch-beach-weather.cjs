#!/usr/bin/env node
/**
 * fetch-beach-weather.cjs — Year-round beach conditions from Open-Meteo.
 *
 * Free, no key. Fetches wave height/period + SST from the Marine API and
 * UV/wind from the Forecast API, batched via comma-separated coord lists
 * (Open-Meteo supports up to ~100 points per request).
 *
 * Writes: public/api/weather/beaches-weather.json
 *
 * This is the 365j/an signal the app needs for shoulder-season value:
 * when AFAI is clean and there's nothing sargassum-interesting to show,
 * the beach card still answers "is it swimmable today?" via wave + UV.
 *
 * Chain: cron → fetch-beach-weather → commit → deploy
 *
 * ── CONTRAT DE PUBLICATION HONNÊTE (mission SARG-WEATHER-QUALITY-20261205-OPENMETEO429) ──
 *
 * Défaut d'origine, prouvé le 2026-12-05 (run 47566754776) : la Forecast API
 * répondait HTTP 429 « Daily API request limit exceeded ». Le collecteur
 * retentait 3× (1 initiale + 2 retries, backoff fixe) sans lire `Retry-After`,
 * puis PUBLIAIT quand même 205/205 plages avec airTemp/windSpeed/windDir/
 * uvMax/precip = null, sous un `updatedAt` frais et `count: 205` — où `count`
 * était le nombre de plages ÉCRITES par la boucle de publication, sans AUCUNE
 * mesure de complétude (correction vérifiée sur `origin/main` : `count: ok`
 * avec `ok++` par plage). Le fichier mentait sur sa complétude.
 *
 * Contrat désormais appliqué par ce script :
 *  A. Chaque fournisseur (Marine, Forecast) a son PROPRE état : status de ce
 *     run, lastSuccessAt, code HTTP, Retry-After — statuts indépendants.
 *  B. `updatedAt` (racine) = date de GÉNÉRATION du fichier. La date de
 *     RÉCUPÉRATION par source est `sources.<p>.lastSuccessAt` (+ horodatage
 *     d'origine porté par chaque plage) ; la validité des prévisions est
 *     `sources.<p>.validFor`. Aucune de ces dates n'est extrapolée.
 *  C. HTTP 429 = quota quotidien : AUCUN retry (ne pas aggraver la limitation),
 *     `Retry-After` lu et exposé en secondes, et AUCUN chunk supplémentaire
 *     envoyé à ce fournisseur (coupe-circuit) — le fournisseur n'est jamais
 *     déclaré disponible si sa requête a échoué.
 *  D. Une réponse partielle reste partielle : chaque groupe de champs conserve
 *     sa propre fraîcheur (`marineAt` / `forecastAt` par plage).
 *  E. Un `null` n'est jamais transformé en valeur inventée ni en zéro.
 *  F. Une valeur valide n'est JAMAIS écrasée par un `null` : la dernière valeur
 *     valide est reportée AVEC son horodatage d'origine, et explicitement
 *     marquée `stale` (état de donnée périmée) au-delà de STALE_HOURS.
 *  G. Une valeur n'est reportée que si sa provenance est vérifiable
 *     (horodatage par plage, sinon `updatedAt` du fichier précédent en borne
 *     haute d'âge). Sans provenance vérifiable, le champ reste honnêtement
 *     indisponible (`null`) — jamais présenté comme frais.
 *  H. `counts` distingue complètes / partielles / sans donnée ; `count` reste
 *     le nombre de plages avec au moins une valeur exploitable (rétrocompat).
 *  I. Les consommateurs (src/Sargasses_PROD.jsx, vite.config.js SEO,
 *     scripts/fetch-sargassum-live.cjs, src/Conditions.jsx) traitent déjà
 *     chaque champ par `!= null` / `??` : aucun verdict de baignade n'est
 *     fabriqué depuis un champ manquant. Aucun changement de verdict
 *     scientifique Copernicus dans ce fichier.
 *
 * Règle d'écriture : on ne publie rien si AUCUNE source n'a répondu et qu'il
 * n'y a aucune donnée héritable — le fichier précédent reste alors en place
 * (aucune fausse publication). Le script ne quitte jamais en erreur : la
 * chaîne ERDDAP (workflow data-refresh) ne doit jamais être bloquée par la
 * météo (`continue-on-error` est déjà actif sur les deux étapes de fetch).
 */
const fs = require('fs')
const path = require('path')

const BEACHES_PATH = path.join(__dirname, '..', 'public', 'data', 'beaches-list.json')
const OUT_PATH = path.join(__dirname, '..', 'public', 'api', 'weather', 'beaches-weather.json')

const MARINE_URL = 'https://marine-api.open-meteo.com/v1/marine'
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const CHUNK = 90

// Nombre de tentatives pour une erreur TRANSITOIRE (timeout, réseau, 5xx) :
// 1 initiale + 2 retries. Ne s'applique JAMAIS à un HTTP 429.
const TRANSIENT_ATTEMPTS = 3
const RETRY_BASE_MS = 1500
// Au-delà de cet âge, une valeur reportée est explicitement marquée périmée.
const STALE_HOURS = 48

const MARINE_FIELDS = ['waveHeight', 'wavePeriod', 'sst']
const FORECAST_FIELDS = ['airTemp', 'windSpeed', 'windDir', 'uvMax', 'precip']
const ALL_FIELDS = MARINE_FIELDS.concat(FORECAST_FIELDS)

function chunk(arr, size) {
  const out = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

function isIso(v) {
  return typeof v === 'string' && v.length >= 10 && !Number.isNaN(Date.parse(v))
}

function round1(v) { return v != null ? Math.round(v * 10) / 10 : null }
function roundInt(v) { return v != null ? Math.round(v) : null }

// Retry-After : secondes (forme usuelle) ou date HTTP → converti en secondes.
function parseRetryAfter(headers, nowMs) {
  if (!headers || typeof headers.get !== 'function') return null
  const raw = headers.get('retry-after')
  if (raw == null || raw === '') return null
  const secs = Number(raw)
  if (Number.isFinite(secs) && secs >= 0) return Math.round(secs)
  const when = Date.parse(raw)
  if (!Number.isNaN(when)) return Math.max(0, Math.round((when - nowMs) / 1000))
  return null
}

/**
 * Un appel fournisseur, avec statut explicite. Aucun retry sur HTTP 429 :
 * le quota est quotidien, insister l'aggraverait. Retry borné sur les seules
 * erreurs transitoires (timeout / réseau / 5xx).
 *
 * @returns {Promise<{status:string,attempts:number,httpStatus:number|null,retryAfter:number|null,data:any,error:string|null}>}
 *   status ∈ ok | rate_limited | timeout | network_error | http_error | invalid_json
 */
async function fetchProvider(url, fetchImpl, sleep) {
  let attempts = 0
  while (attempts < TRANSIENT_ATTEMPTS) {
    attempts++
    let res
    try {
      res = await fetchImpl(url, { signal: AbortSignal.timeout(20000) })
    } catch (e) {
      const timedOut = e && (e.name === 'TimeoutError' || /timed?\s*out|aborted/i.test(String(e && e.message || '')))
      if (attempts < TRANSIENT_ATTEMPTS) { await sleep(RETRY_BASE_MS * attempts); continue }
      return { status: timedOut ? 'timeout' : 'network_error', attempts, httpStatus: null, retryAfter: null, data: null, error: String(e && e.message || e) }
    }
    if (res && res.ok) {
      try {
        return { status: 'ok', attempts, httpStatus: res.status || 200, retryAfter: null, data: await res.json(), error: null }
      } catch (e) {
        // JSON illisible : état explicite, pas de valeur inventée.
        return { status: 'invalid_json', attempts, httpStatus: res.status || 200, retryAfter: null, data: null, error: `JSON invalide: ${e.message}` }
      }
    }
    const httpStatus = res && typeof res.status === 'number' ? res.status : null
    if (httpStatus === 429) {
      // Quota quotidien : on lit Retry-After, on NE retente PAS, on n'enchaîne
      // pas sur d'autres chunks (coupe-circuit appliqué par l'appelant).
      return { status: 'rate_limited', attempts, httpStatus, retryAfter: parseRetryAfter(res.headers, Date.now()), data: null, error: 'HTTP 429 (quota quotidien)' }
    }
    if (httpStatus != null && httpStatus >= 500 && attempts < TRANSIENT_ATTEMPTS) {
      await sleep(RETRY_BASE_MS * attempts)
      continue
    }
    return { status: 'http_error', attempts, httpStatus, retryAfter: parseRetryAfter(res.headers, Date.now()), data: null, error: `HTTP ${httpStatus}` }
  }
  return { status: 'http_error', attempts, httpStatus: null, retryAfter: null, data: null, error: 'tentatives épuisées' }
}

function marineBatchUrl(group) {
  const lats = group.map(b => b.lat).join(',')
  const lons = group.map(b => b.lng).join(',')
  return `${MARINE_URL}?latitude=${lats}&longitude=${lons}&daily=wave_height_max,wave_period_max&current=wave_height,wave_period,sea_surface_temperature&timezone=auto&forecast_days=1`
}

function forecastBatchUrl(group) {
  const lats = group.map(b => b.lat).join(',')
  const lons = group.map(b => b.lng).join(',')
  return `${FORECAST_URL}?latitude=${lats}&longitude=${lons}&daily=uv_index_max,wind_speed_10m_max,wind_direction_10m_dominant,temperature_2m_max,precipitation_sum&current=temperature_2m,wind_speed_10m,wind_direction_10m&timezone=auto&forecast_days=1`
}

async function fetchProviderBatch(provider, group, fetchImpl, sleep) {
  const url = provider === 'marine' ? marineBatchUrl(group) : forecastBatchUrl(group)
  const label = provider === 'marine' ? 'Marine' : 'Forecast'
  console.log(`  ${label} batch (${group.length} pts)...`)
  const res = await fetchProvider(url, fetchImpl, sleep)
  if (res.status !== 'ok') {
    console.log(`  ${label} batch ÉCHEC: ${res.status}${res.httpStatus ? ` (HTTP ${res.httpStatus})` : ''}${res.retryAfter != null ? ` — Retry-After: ${res.retryAfter}s (respecté, aucun retry)` : ''} — ${res.error || ''}`)
    return res
  }
  const points = Array.isArray(res.data) ? res.data : [res.data]
  return Object.assign({}, res, { points })
}

function windBearingToFr(deg) {
  if (deg == null) return null
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return dirs[Math.round(deg / 45) % 8]
}

// Un point sans AUCUNE valeur exploitable = réponse partielle : le groupe
// concerné passe en report de la valeur précédente (jamais de null inventé).
function extractMarinePoint(point) {
  if (!point || typeof point !== 'object') return null
  const waveHeight = point.current && point.current.wave_height != null ? point.current.wave_height
    : (point.daily && Array.isArray(point.daily.wave_height_max) ? point.daily.wave_height_max[0] ?? null : null)
  const wavePeriod = point.current && point.current.wave_period != null ? point.current.wave_period
    : (point.daily && Array.isArray(point.daily.wave_period_max) ? point.daily.wave_period_max[0] ?? null : null)
  const sst = point.current && point.current.sea_surface_temperature != null ? point.current.sea_surface_temperature : null
  if (waveHeight == null && wavePeriod == null && sst == null) return null
  return { waveHeight: round1(waveHeight), wavePeriod: round1(wavePeriod), sst: round1(sst) }
}

function extractForecastPoint(point) {
  if (!point || typeof point !== 'object') return null
  const pick = (cur, dailyKey) => {
    if (point.current && point.current[cur] != null) return point.current[cur]
    if (point.daily && Array.isArray(point.daily[dailyKey])) return point.daily[dailyKey][0] ?? null
    return null
  }
  const airTemp = pick('temperature_2m', 'temperature_2m_max')
  const windSpeed = pick('wind_speed_10m', 'wind_speed_10m_max')
  const windDeg = pick('wind_direction_10m', 'wind_direction_10m_dominant')
  const uvMax = point.daily && Array.isArray(point.daily.uv_index_max) ? point.daily.uv_index_max[0] ?? null : null
  const precip = point.daily && Array.isArray(point.daily.precipitation_sum) ? point.daily.precipitation_sum[0] ?? null : null
  if (airTemp == null && windSpeed == null && windDeg == null && uvMax == null && precip == null) return null
  return {
    airTemp: roundInt(airTemp),
    windSpeed: roundInt(windSpeed),
    windDir: windBearingToFr(windDeg),
    uvMax: roundInt(uvMax),
    precip: round1(precip),
  }
}

function swimCondition({ waveHeight, windSpeed, sst }) {
  // Heuristic thresholds tuned for Caribbean beach-goers (not surfers).
  // Water in Martinique/GP rarely drops below 26°C, so cold isn't a factor.
  // 'unknown' quand aucune entrée exploitable : aucun verdict fabriqué.
  if (waveHeight == null && windSpeed == null) return 'unknown'
  if (waveHeight != null && waveHeight >= 1.5) return 'rough'
  if (windSpeed != null && windSpeed >= 35) return 'windy'
  if (waveHeight != null && waveHeight >= 0.8) return 'moderate'
  return 'calm'
}

// ── Report des valeurs précédentes (exigences F et G) ────────────────────────

function carryGroup(prevEntry, group, prevFileUpdatedAt) {
  if (!prevEntry || typeof prevEntry !== 'object') return null
  const fields = group === 'marine' ? MARINE_FIELDS : FORECAST_FIELDS
  const has = fields.some(f => prevEntry[f] != null)
  if (!has) return null
  const atKey = `${group}At`
  // Provenance vérifiable : horodatage porté par la plage, sinon la date de
  // génération du fichier précédent (borne haute d'âge, conservative).
  let at = isIso(prevEntry[atKey]) ? prevEntry[atKey] : null
  if (!at) at = isIso(prevFileUpdatedAt) ? prevFileUpdatedAt : null
  if (!at) return null // pas de provenance → la valeur n'est PAS recyclée
  const values = {}
  for (const f of fields) values[f] = prevEntry[f] != null ? prevEntry[f] : null
  return { values, at }
}

function mergeBeach(id, newVals, prevEntry, prevFileUpdatedAt, runAt, nowMs) {
  const out = {}
  const stale = []
  for (const group of ['marine', 'forecast']) {
    const fields = group === 'marine' ? MARINE_FIELDS : FORECAST_FIELDS
    const fresh = newVals[group][id]
    if (fresh) {
      for (const f of fields) out[f] = fresh[f]
      out[`${group}At`] = runAt
    } else {
      const carried = carryGroup(prevEntry, group, prevFileUpdatedAt)
      if (carried) {
        for (const f of fields) out[f] = carried.values[f]
        out[`${group}At`] = carried.at
        const ageHours = (nowMs - Date.parse(carried.at)) / 3600000
        if (ageHours > STALE_HOURS) stale.push(group)
      } else {
        for (const f of fields) out[f] = null
        out[`${group}At`] = null
      }
    }
  }
  out.condition = swimCondition(out)
  if (stale.length) out.stale = stale
  return out
}

function readPreviousFile(outPath) {
  try {
    const raw = JSON.parse(fs.readFileSync(outPath, 'utf-8'))
    if (!raw || typeof raw !== 'object') return null
    return {
      updatedAt: isIso(raw.updatedAt) ? raw.updatedAt : null,
      sources: raw.sources && typeof raw.sources === 'object' ? raw.sources : {},
      beaches: raw.beaches && typeof raw.beaches === 'object' ? raw.beaches : {},
    }
  } catch (_) { return null }
}

// Résumé par fournisseur : statut de CE run + dernière réussite réelle.
function summarizeProvider(chunkResults, previousSources, provider, runAt) {
  const attempted = chunkResults.filter(Boolean)
  const okOnes = attempted.filter(r => r.status === 'ok')
  const lastSuccessAt = okOnes.length
    ? runAt
    : (isIso(previousSources[provider] && previousSources[provider].lastSuccessAt) ? previousSources[provider].lastSuccessAt : null)
  let status
  if (!attempted.length) status = 'not_attempted'
  else if (attempted.length === okOnes.length) status = 'ok'
  else if (okOnes.length === 0) {
    const set = Array.from(new Set(attempted.map(r => r.status)))
    status = set.length === 1 ? set[0] : 'unavailable'
  } else status = 'partial'
  const failure = attempted.find(r => r.status !== 'ok') || null
  const limited = attempted.find(r => r.status === 'rate_limited') || null
  const validFor = (() => {
    for (const r of okOnes) {
      const first = r.points && r.points[0]
      const t = first && first.daily && Array.isArray(first.daily.time) ? first.daily.time[0] : null
      if (typeof t === 'string') return t.slice(0, 10)
    }
    return null
  })()
  const summary = { status, lastSuccessAt, validFor, attempts: attempted.reduce((m, r) => Math.max(m, r.attempts || 0), 0) }
  if (failure) {
    summary.httpStatus = failure.httpStatus
    summary.error = failure.error || null
  }
  if (limited && limited.retryAfter != null) summary.retryAfterSeconds = limited.retryAfter
  return summary
}

function loadBeaches() {
  const beaches = JSON.parse(fs.readFileSync(BEACHES_PATH, 'utf-8'))
  try {
    const { getAllRegions } = require('../regions/index.cjs')
    for (const region of getAllRegions()) {
      if (region.id === 'mq' || region.id === 'gp') continue
      for (const b of region.beaches || []) {
        if (!beaches.some(x => x.id === b.id)) beaches.push({ id: b.id, name: b.name, lat: b.lat, lng: b.lng, island: region.id })
      }
    }
  } catch (e) { console.warn('  régions inline non chargées:', e.message) }
  return beaches
}

/**
 * Exécute un cycle de collecte + publication honnête.
 *
 * @param {object} [options]
 * @param {Function} [options.fetchImpl] injection réseau (tests déterministes)
 * @param {Function} [options.sleep] injection d'attente (tests déterministes)
 * @param {string} [options.now] horodatage ISO de génération (tests)
 * @param {string} [options.outPath] chemin du fichier publié (tests : tmp)
 * @param {Array} [options.beaches] liste de plages (tests : jeu réduit)
 * @returns {Promise<{payload:object|null,written:boolean,counts:object,sources:object,newValues:object}>}
 */
async function run(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const sleep = options.sleep || (ms => new Promise(r => setTimeout(r, ms)))
  const nowIso = isIso(options.now) ? options.now : new Date().toISOString()
  const nowMs = Date.parse(nowIso)
  const outPath = options.outPath || OUT_PATH
  const beaches = Array.isArray(options.beaches) ? options.beaches : loadBeaches()

  console.log('=== Beach Weather Fetch (Open-Meteo) ===')
  console.log(`Date: ${nowIso}`)
  console.log(`${beaches.length} beaches to enrich\n`)

  const previous = readPreviousFile(outPath)
  if (previous && previous.updatedAt) console.log(`  fichier précédent lu (${previous.updatedAt}) : report possible si provenance vérifiable`)
  else console.log('  aucun fichier précédent exploitable : aucune valeur reportée')

  const groups = chunk(beaches, CHUNK)
  const chunkResults = { marine: [], forecast: [] }
  const halted = { marine: false, forecast: false }

  for (let ci = 0; ci < groups.length; ci++) {
    const group = groups[ci]
    const tasks = []
    if (halted.marine) chunkResults.marine.push(null)
    else tasks.push(fetchProviderBatch('marine', group, fetchImpl, sleep).then(r => {
      chunkResults.marine.push(r)
      if (r.status === 'rate_limited') { halted.marine = true; console.log('  Marine : quota quotidien atteint — chunks suivants annulés (aucune requête supplémentaire)') }
    }))
    if (halted.forecast) chunkResults.forecast.push(null)
    else tasks.push(fetchProviderBatch('forecast', group, fetchImpl, sleep).then(r => {
      chunkResults.forecast.push(r)
      if (r.status === 'rate_limited') { halted.forecast = true; console.log('  Forecast : quota quotidien atteint — chunks suivants annulés (aucune requête supplémentaire)') }
    }))
    await Promise.all(tasks)
    if (ci < groups.length - 1) await sleep(800)
  }

  const sources = {
    marine: summarizeProvider(chunkResults.marine, previous ? previous.sources : {}, 'marine', nowIso),
    forecast: summarizeProvider(chunkResults.forecast, previous ? previous.sources : {}, 'forecast', nowIso),
  }

  // Nouvelles valeurs par plage (uniquement les points réellement pourvus).
  // Les points renvoyés suivent l'ordre des coordonnées du lot demandé :
  // on raligne par lot (les résultats sont poussés dans l'ordre des lots).
  const newValues = { marine: {}, forecast: {} }
  {
    const marineOk = chunkResults.marine.map(r => (r && r.status === 'ok' && Array.isArray(r.points)) ? r : null)
    const forecastOk = chunkResults.forecast.map(r => (r && r.status === 'ok' && Array.isArray(r.points)) ? r : null)
    groups.forEach((group, ci) => {
      const mres = marineOk[ci]
      if (mres) group.forEach((b, i) => {
        const v = extractMarinePoint(mres.points[i])
        if (v) newValues.marine[b.id] = v
      })
      const fres = forecastOk[ci]
      if (fres) group.forEach((b, i) => {
        const v = extractForecastPoint(fres.points[i])
        if (v) newValues.forecast[b.id] = v
      })
    })
  }

  const counts = { total: beaches.length, withData: 0, complete: 0, partial: 0, none: 0 }
  const beachesOut = {}
  for (const b of beaches) {
    const merged = mergeBeach(b.id, newValues, previous ? previous.beaches[b.id] : null, previous ? previous.updatedAt : null, nowIso, nowMs)
    beachesOut[b.id] = merged
    const hasData = ALL_FIELDS.some(f => merged[f] != null)
    const marineComplete = MARINE_FIELDS.every(f => merged[f] != null)
    const forecastComplete = FORECAST_FIELDS.every(f => merged[f] != null)
    if (hasData) counts.withData++
    if (marineComplete && forecastComplete) counts.complete++
    else if (hasData) counts.partial++
    else counts.none++
  }

  const anyFresh = sources.marine.status === 'ok' || sources.forecast.status === 'ok' || sources.marine.status === 'partial' || sources.forecast.status === 'partial'
  const payload = {
    _comment: 'Year-round beach conditions (Open-Meteo Marine+Forecast). Honest publication contract (SARG-WEATHER-QUALITY-20261205-OPENMETEO429): per-provider status, per-group freshness, carried values keep their original timestamp and are flagged stale after staleAfterHours.',
    updatedAt: nowIso,
    source: 'open-meteo',
    staleAfterHours: STALE_HOURS,
    sources,
    counts,
    count: counts.withData,
    beaches: beachesOut,
  }

  let written = false
  if (counts.withData === 0) {
    // Rien d'exploitable : publier un fichier 100% null serait une fausse
    // publication. Le fichier précédent reste en production, tel quel.
    console.log('\n✗ AUCUNE donnée météo exploitable (toutes les sources en échec, aucune valeur héritable) — publication annulée, fichier précédent conservé.')
    console.log(`  sources: marine=${sources.marine.status} forecast=${sources.forecast.status}`)
    return { payload: null, written: false, counts, sources, newValues }
  }
  if (!anyFresh) {
    // Aucune source n'a répondu CE run : republier donnerait un `updatedAt`
    // frais à des données périmées → fausse fraîcheur. On ne publie pas.
    console.log('\n✗ AUCUNE source n\'a répondu lors de ce run — publication annulée pour ne pas présenter de données reportées comme fraîches.')
    console.log(`  sources: marine=${sources.marine.status} forecast=${sources.forecast.status}`)
    return { payload, written: false, counts, sources, newValues }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf-8')
  written = true

  console.log(`\n✓ Wrote ${counts.withData}/${counts.total} beaches — complete=${counts.complete} partial=${counts.partial} none=${counts.none}`)
  console.log(`  sources: marine=${sources.marine.status} (lastSuccessAt=${sources.marine.lastSuccessAt || 'jamais'}) forecast=${sources.forecast.status} (lastSuccessAt=${sources.forecast.lastSuccessAt || 'jamais'})`)
  console.log(`  ${outPath}`)

  // Print 3 samples (honnête : un champ absent s'affiche « n/a »).
  const ids = Object.keys(beachesOut).slice(0, 3)
  for (const id of ids) {
    const e = beachesOut[id]
    const b = beaches.find(x => x.id === id)
    console.log(`  • ${id} (${b ? b.name : '?'}): ${e.condition} — waves ${e.waveHeight != null ? e.waveHeight + 'm' : 'n/a'}, wind ${e.windSpeed != null ? e.windSpeed + 'km/h ' + (e.windDir || '') : 'n/a'}, SST ${e.sst != null ? e.sst + '°C' : 'n/a'}, UV ${e.uvMax != null ? e.uvMax : 'n/a'}${e.stale ? ` [périmé: ${e.stale.join(',')}]` : ''}`)
  }
  return { payload, written: true, counts, sources, newValues }
}

module.exports = {
  run,
  fetchProvider,
  fetchProviderBatch,
  extractMarinePoint,
  extractForecastPoint,
  mergeBeach,
  carryGroup,
  summarizeProvider,
  readPreviousFile,
  swimCondition,
  parseRetryAfter,
  STALE_HOURS,
  TRANSIENT_ATTEMPTS,
  MARINE_FIELDS,
  FORECAST_FIELDS,
  ALL_FIELDS,
}

if (require.main === module) {
  run().catch(e => { console.error('fetch-beach-weather error:', e); process.exit(1) })
}