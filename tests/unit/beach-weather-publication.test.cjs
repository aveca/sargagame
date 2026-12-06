#!/usr/bin/env node
// Tests déterministes du contrat de publication météo honnête.
// Mission SARG-WEATHER-QUALITY-20261205-OPENMETEO429 (issue #1640).
//
// Défaut d'origine : Forecast API en HTTP 429 → publication quand même de
// 205/205 plages avec airTemp/windSpeed/windDir/uvMax/precip = null sous un
// updatedAt frais (run 47566754776). Ces tests verrouillent le contraire :
// statuts par fournisseur, Retry-After respecté sans retry agressif, réponses
// partielles honnêtes, report des valeurs valides AVEC horodatage d'origine et
// état `stale` explicite, compteurs complet/partiel/absent, aucun verdict
// scientifique Copernicus touché.
//
// Réseau intégralement mocké (aucun appel réel), aucun timerdependent réel.
'use strict'
const fs = require('fs')
const os = require('os')
const path = require('path')
const assert = require('assert')

const ROOT = path.resolve(__dirname, '..', '..')
const WX = require(path.join(ROOT, 'scripts', 'fetch-beach-weather.cjs'))

let fail = 0
function check(cond, label) {
  if (cond) console.log(`OK  ${label}`)
  else { console.error(`FAIL ${label}`); fail++ }
}

const NOW = '2026-12-05T21:00:00.000Z'
const NOW_MS = Date.parse(NOW)

// ── mocks réseau ─────────────────────────────────────────────────────────────
function res(body, opts = {}) {
  const status = opts.status == null ? 200 : opts.status
  const headers = opts.headers || {}
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(n) {
        const k = Object.keys(headers).find(h => h.toLowerCase() === String(n).toLowerCase())
        return k ? headers[k] : null
      },
    },
    json: async () => {
      if (opts.throwsJson) { const e = new SyntaxError('Unexpected token < in JSON at position 0'); throw e }
      return body
    },
  }
}
function timeoutError() {
  const e = new Error('The operation was aborted due to timeout')
  e.name = 'TimeoutError'
  return e
}

function marinePoint(o = {}) {
  return {
    current: { wave_height: o.waveHeight == null ? 1.2 : o.waveHeight, wave_period: o.wavePeriod == null ? 6 : o.wavePeriod, sea_surface_temperature: o.sst == null ? 28.4 : o.sst },
    daily: { time: ['2026-12-05'], wave_height_max: [o.waveHeight == null ? 1.3 : o.waveHeight], wave_period_max: [o.wavePeriod == null ? 6 : o.wavePeriod] },
  }
}
function forecastPoint(o = {}) {
  return {
    current: { temperature_2m: o.airTemp == null ? 28 : o.airTemp, wind_speed_10m: o.windSpeed == null ? 30 : o.windSpeed, wind_direction_10m: o.windDeg == null ? 90 : o.windDeg },
    daily: {
      time: ['2026-12-05'],
      uv_index_max: [o.uvMax == null ? 7 : o.uvMax],
      wind_speed_10m_max: [o.windSpeed == null ? 30 : o.windSpeed],
      wind_direction_10m_dominant: [o.windDeg == null ? 90 : o.windDeg],
      temperature_2m_max: [o.airTemp == null ? 29 : o.airTemp],
      precipitation_sum: [o.precip == null ? 4.4 : o.precip],
    },
  }
}

// Router par latitude : table = { lat: point | undefined } ; undefined → {} (point vide)
function makeRouter(marineTable, forecastTable, calls) {
  return async (url) => {
    const u = new URL(url)
    const lats = u.searchParams.get('latitude').split(',')
    const isMarine = u.host === 'marine-api.open-meteo.com'
    const table = isMarine ? marineTable : forecastTable
    calls[isMarine ? 'marine' : 'forecast']++
    return res(lats.map(lat => (Object.prototype.hasOwnProperty.call(table, lat) ? table[lat] : {})))
  }
}
function latOf(i) { return String(10 + i) }

function beaches(n) {
  const out = []
  for (let i = 0; i < n; i++) out.push({ id: `t${i}`, name: `Plage ${i}`, lat: 10 + i, lng: -(61 + (i % 3)), island: 'mq' })
  return out
}

function tmpOut() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wx-test-'))
  return path.join(dir, 'beaches-weather.json')
}
function writePrevious(outPath, payload) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify(payload), 'utf-8')
}
const instantSleep = () => Promise.resolve()

async function scenario(name, { n = 3, marine, forecast, calls = { marine: 0, forecast: 0 }, previous = null, fetchImpl = null }) {
  const outPath = tmpOut()
  if (previous) writePrevious(outPath, previous)
  const impl = fetchImpl || makeRouter(marine || {}, forecast || {}, calls)
  const result = await WX.run({ beaches: beaches(n), fetchImpl: impl, sleep: instantSleep, now: NOW, outPath })
  return { outPath, result, calls }
}

async function main() {
  // ── Cas 1 — Marine SUCCESS + Forecast SUCCESS ─────────────────────────────
  {
    const marine = { [latOf(0)]: marinePoint(), [latOf(1)]: marinePoint(), [latOf(2)]: marinePoint() }
    const forecast = { [latOf(0)]: forecastPoint(), [latOf(1)]: forecastPoint(), [latOf(2)]: forecastPoint() }
    const { result } = await scenario('both-ok', { marine, forecast })
    check(result.written === true, 'cas1 : fichier publié quand les deux sources répondent')
    check(result.sources.marine.status === 'ok' && result.sources.forecast.status === 'ok', 'cas1 : statuts ok des deux fournisseurs')
    check(result.sources.marine.lastSuccessAt === NOW && result.sources.forecast.lastSuccessAt === NOW, 'cas1 : lastSuccessAt = run pour les deux sources')
    check(result.counts.complete === 3 && result.counts.partial === 0 && result.counts.none === 0, 'cas1 : 3 plages complètes, compteurs honnêtes')
    const b = result.payload.beaches.t0
    check(b.waveHeight === 1.2 && b.sst === 28.4 && b.airTemp === 28 && b.windSpeed === 30 && b.uvMax === 7, 'cas1 : valeurs Marine+Forecast présentes')
    check(b.marineAt === NOW && b.forecastAt === NOW, 'cas1 : horodatages par groupe = run')
    check(!b.stale, 'cas1 : aucune marque de péremption')
    check(result.payload.count === 3 && result.payload.counts.total === 3, 'cas1 : count rétrocompat = plages avec donnée')
    check(result.payload.sources.forecast.validFor === '2026-12-05', 'cas1 : validFor exposé (date de validité des prévisions)')
    check(result.payload.updatedAt === NOW && result.payload.staleAfterHours === WX.STALE_HOURS, 'cas1 : updatedAt = génération, staleAfterHours exposé')
  }

  // ── Cas 2 — Marine SUCCESS + Forecast HTTP 429 ────────────────────────────
  {
    const marine = { [latOf(0)]: marinePoint(), [latOf(1)]: marinePoint(), [latOf(2)]: marinePoint() }
    const calls = { marine: 0, forecast: 0 }
    const outPath = tmpOut()
    const fetchImpl = async (url) => {
      const u = new URL(url)
      if (u.host === 'marine-api.open-meteo.com') { calls.marine++; return res([marinePoint(), marinePoint(), marinePoint()]) }
      calls.forecast++
      return res({ error: true, reason: 'Daily API request limit exceeded' }, { status: 429, headers: { 'Retry-After': '3600' } })
    }
    const result = await WX.run({ beaches: beaches(3), fetchImpl, sleep: instantSleep, now: NOW, outPath })
    check(result.written === true, 'cas2 : publication (Marine frais) malgré Forecast 429')
    check(result.sources.forecast.status === 'rate_limited', 'cas2 : statut forecast = rate_limited (pas "ok")')
    check(result.sources.forecast.retryAfterSeconds === 3600, 'cas2 : Retry-After lu et exposé en secondes')
    check(result.sources.forecast.lastSuccessAt === null, 'cas2 : AUCUN faux lastSuccessAt pour une source qui n a pas répondu')
    check(result.sources.forecast.httpStatus === 429, 'cas2 : code HTTP 429 exposé')
    check(result.sources.forecast.attempts === 1 && calls.forecast === 1, 'cas2 : quota quotidien → 1 seule tentative, AUCUN retry')
    const b = result.payload.beaches.t0
    check(b.waveHeight === 1.2 && b.sst === 28.4, 'cas2 : données Marine conservées')
    check(b.airTemp === null && b.windSpeed === null && b.windDir === null && b.uvMax === null && b.precip === null, 'cas2 : champs Forecast honnêtement null (jamais de zéro inventé)')
    check(b.forecastAt === null, 'cas2 : aucun horodatage Forecast fabriqué')
    check(result.counts.partial === 3 && result.counts.complete === 0, 'cas2 : compteur = partiel, pas "complet"')
    check(result.payload.count === 3, 'cas2 : count = plages avec au moins une valeur')
  }

  // ── Cas 3 — Marine HTTP 429 + Forecast SUCCESS ────────────────────────────
  {
    const calls = { marine: 0, forecast: 0 }
    const outPath = tmpOut()
    const fetchImpl = async (url) => {
      const u = new URL(url)
      if (u.host === 'marine-api.open-meteo.com') { calls.marine++; return res({}, { status: 429, headers: { 'Retry-After': '7200' } }) }
      calls.forecast++
      return res([forecastPoint(), forecastPoint(), forecastPoint()])
    }
    const result = await WX.run({ beaches: beaches(3), fetchImpl, sleep: instantSleep, now: NOW, outPath })
    check(result.sources.marine.status === 'rate_limited' && result.sources.forecast.status === 'ok', 'cas3 : statuts indépendants (marine KO / forecast ok)')
    check(result.sources.marine.retryAfterSeconds === 7200 && calls.marine === 1, 'cas3 : Retry-After marine respecté, aucun retry')
    const b = result.payload.beaches.t0
    check(b.waveHeight === null && b.sst === null && b.wavePeriod === null, 'cas3 : champs Marine null (pas de recyclage sans provenance)')
    check(b.airTemp === 28 && b.windSpeed === 30 && b.windDir === 'E', 'cas3 : données Forecast présentes')
    check(b.marineAt === null && b.forecastAt === NOW, 'cas3 : seul forecastAt positionné')
    check(result.counts.partial === 3, 'cas3 : partiel')
  }

  // ── Cas 4 — Les deux fournisseurs HTTP 429 (multi-chunks) ─────────────────
  {
    const calls = { marine: 0, forecast: 0 }
    const previous = {
      _comment: 'legacy', updatedAt: '2026-12-05T18:00:00.000Z', source: 'open-meteo', count: 3,
      beaches: {
        t0: { waveHeight: 1.1, wavePeriod: 6, sst: 28.2, airTemp: 28, windSpeed: 30, windDir: 'E', uvMax: 7, precip: 4.4, condition: 'moderate' },
        t1: { waveHeight: 1.0, wavePeriod: 6, sst: 28.0, airTemp: 28, windSpeed: 29, windDir: 'E', uvMax: 7, precip: 4.0, condition: 'moderate' },
        t2: { waveHeight: 0.9, wavePeriod: 6, sst: 27.9, airTemp: 28, windSpeed: 28, windDir: 'E', uvMax: 7, precip: 3.9, condition: 'moderate' },
      },
    }
    const { outPath, result } = await scenario('both-429', {
      n: 200, // 3 chunks de 90 → vérifie le coupe-circuit
      fetchImpl: async (url) => { const u = new URL(url); calls[u.host === 'marine-api.open-meteo.com' ? 'marine' : 'forecast']++; return res({}, { status: 429, headers: { 'Retry-After': '900' } }) },
      previous,
    })
    check(calls.marine === 1 && calls.forecast === 1, 'cas4 : 1 seule requête par fournisseur (pas de 3 retries, pas de chunks supplémentaires)')
    check(result.sources.marine.status === 'rate_limited' && result.sources.forecast.status === 'rate_limited', 'cas4 : les deux quotas atteints')
    check(result.written === false, 'cas4 : AUCUNE publication quand aucune source ne répond')
    const after = fs.readFileSync(outPath, 'utf-8')
    check(JSON.stringify(JSON.parse(after)) === JSON.stringify(previous), 'cas4 : fichier précédent intact (aucune fausse publication)')
    check(result.counts.withData === 3 && result.counts.none === 197, 'cas4 : données précédentes héritables comptées, le reste honnêtement absent')
  }

  // ── Cas 5 — Timeout réseau ────────────────────────────────────────────────
  {
    const calls = { marine: 0, forecast: 0 }
    const { result } = await scenario('timeout', {
      fetchImpl: async (url) => { const u = new URL(url); calls[u.host === 'marine-api.open-meteo.com' ? 'marine' : 'forecast']++; throw timeoutError() },
    })
    check(result.sources.marine.status === 'timeout' && result.sources.forecast.status === 'timeout', 'cas5 : statut timeout explicite')
    check(result.sources.marine.attempts === WX.TRANSIENT_ATTEMPTS, 'cas5 : retries bornés aux seules erreurs transitoires')
    check(calls.marine === WX.TRANSIENT_ATTEMPTS && calls.forecast === WX.TRANSIENT_ATTEMPTS, 'cas5 : nombre exact de tentatives transitoires')
    check(result.written === false && result.counts.none === 3, 'cas5 : rien à publier, tous les champs indisponibles')
  }

  // ── Cas 6 — Réponse JSON invalide ─────────────────────────────────────────
  {
    const calls = { marine: 0, forecast: 0 }
    const { result } = await scenario('invalid-json', {
      fetchImpl: async (url) => {
        const u = new URL(url)
        calls[u.host === 'marine-api.open-meteo.com' ? 'marine' : 'forecast']++
        return res(null, { throwsJson: true })
      },
    })
    check(result.sources.marine.status === 'invalid_json' && result.sources.forecast.status === 'invalid_json', 'cas6 : statut invalid_json explicite (pas de valeur inventée)')
    check(calls.marine === 1 && calls.forecast === 1, 'cas6 : JSON illisible → pas de retry agressif')
    check(result.written === false, 'cas6 : aucune publication')
  }

  // ── Cas 7 — Réponse partielle : certains champs absents ───────────────────
  {
    const marine = {
      [latOf(0)]: { current: { wave_height: 1.2 }, daily: {} },          // wavePeriod + sst absents
      [latOf(1)]: marinePoint(),
      [latOf(2)]: marinePoint(),
    }
    const forecast = {
      [latOf(0)]: { current: { temperature_2m: 28, wind_speed_10m: 30, wind_direction_10m: 90 }, daily: {} }, // uvMax + precip absents
      [latOf(1)]: forecastPoint(),
      [latOf(2)]: forecastPoint(),
    }
    const { result } = await scenario('partial-fields', { marine, forecast })
    const b0 = result.payload.beaches.t0
    check(b0.waveHeight === 1.2 && b0.wavePeriod === null && b0.sst === null, 'cas7 : champs Marine absents restent null (partiel)')
    check(b0.airTemp === 28 && b0.windSpeed === 30 && b0.windDir === 'E' && b0.uvMax === null && b0.precip === null, 'cas7 : champs Forecast absents restent null (partiel)')
    check(result.counts.complete === 2 && result.counts.partial === 1, 'cas7 : complétude mesurable par plage')
    check(b0.condition !== 'unknown' && b0.wavePeriod !== 0, 'cas7 : aucun null transformé en zéro')
  }

  // ── Cas 8 — Conservation d'une ancienne donnée avec horodatage explicite ──
  {
    // variante correcte du cas 8 : forecast en 429, marine ok
    const old = '2026-12-02T21:00:00.000Z'
    const previous = {
      _comment: 'legacy', updatedAt: '2026-12-05T18:00:00.000Z', source: 'open-meteo', count: 3,
      sources: { marine: { status: 'ok', lastSuccessAt: '2026-12-05T18:00:00.000Z' }, forecast: { status: 'ok', lastSuccessAt: old } },
      beaches: {
        t0: { waveHeight: 1.1, wavePeriod: 6, sst: 28.2, airTemp: 27, windSpeed: 25, windDir: 'NE', uvMax: 6, precip: 1.2, condition: 'moderate', marineAt: '2026-12-05T18:00:00.000Z', forecastAt: old },
        t1: { waveHeight: 1.0, wavePeriod: 6, sst: 28.0, airTemp: 27, windSpeed: 25, windDir: 'NE', uvMax: 6, precip: 1.2, condition: 'moderate', marineAt: '2026-12-05T18:00:00.000Z', forecastAt: old },
        t2: { waveHeight: 0.9, wavePeriod: 6, sst: 27.9, airTemp: 27, windSpeed: 25, windDir: 'NE', uvMax: 6, precip: 1.2, condition: 'moderate', marineAt: '2026-12-05T18:00:00.000Z', forecastAt: old },
      },
    }
    const marine = { [latOf(0)]: marinePoint(), [latOf(1)]: marinePoint(), [latOf(2)]: marinePoint() }
    const fetchImpl = async (url) => {
      const u = new URL(url)
      if (u.host === 'marine-api.open-meteo.com') return res([marinePoint(), marinePoint(), marinePoint()])
      return res({}, { status: 429, headers: { 'Retry-After': '86400' } })
    }
    const { result } = await scenario('carry-old-429', { fetchImpl, previous })
    const b0 = result.payload.beaches.t0
    check(b0.airTemp === 27 && b0.windSpeed === 25 && b0.uvMax === 6, 'cas8 : anciennes valeurs Forecast conservées (pas écrasées par null)')
    check(b0.forecastAt === old, 'cas8 : horodatage d origine conservé')
    check(Array.isArray(b0.stale) && b0.stale.indexOf('forecast') !== -1, 'cas8 : état explicite de donnée périmée (stale)')
    check(b0.marineAt === NOW && (!b0.stale || b0.stale.indexOf('marine') === -1), 'cas8 : Marine fraîche non marquée périmée')
    check(result.sources.forecast.lastSuccessAt === old, 'cas8 : lastSuccessAt reporté depuis le dernier succès réel, pas NOW')
    check(result.written === true, 'cas8 : publication ( Marine frais ) malgré Forecast 429')
    check(result.counts.complete === 3, 'cas8 : tous les champs sont pourvus (valeurs reportées incluses) → complétude mesurée sur les valeurs réellement présentes')
    check(result.payload.beaches.t0.stale.indexOf('forecast') !== -1 && result.payload.beaches.t1.stale.indexOf('forecast') !== -1 && result.payload.beaches.t2.stale.indexOf('forecast') !== -1, 'cas8 : les 3 plages portent l état périmé explicite du groupe Forecast')
  }

  // ── Cas 9 — Absence d'ancienne donnée : champ réellement indisponible ─────
  {
    // Fichier précédent SANS horodatage héritable et sans updatedAt valide :
    // la provenance n'est pas vérifiable → rien n'est recyclé.
    const previous = { _comment: 'legacy', updatedAt: 'pas-une-date', source: 'open-meteo', count: 3, beaches: { t0: { waveHeight: 1.1, airTemp: 27 } } }
    const fetchImpl = async (url) => res({}, { status: 429 })
    const { result } = await scenario('no-provenance', { fetchImpl, previous })
    check(result.counts.withData === 0 && result.counts.none === 3, 'cas9 : sans provenance vérifiable, tous les champs restent honnêtement indisponibles')
    check(result.written === false && result.payload === null, 'cas9 : aucune publication (ni fichier, ni charge utile) quand rien n est exploitable')
  }

  // ── Cas 10 — Compteurs complet / partiel / absent ────────────────────────
  {
    const marine = { [latOf(0)]: marinePoint(), [latOf(1)]: marinePoint(), [latOf(2)]: {} } // t2 sans marine
    const forecast = { [latOf(0)]: forecastPoint(), [latOf(1)]: {}, [latOf(2)]: {} }         // t1 sans forecast, t2 sans rien
    const { result } = await scenario('counters', { marine, forecast })
    check(result.counts.complete === 1 && result.counts.partial === 1 && result.counts.none === 1 && result.counts.withData === 2,
      'cas10 : compteurs complet=1 partiel=1 absent=1 (mesurable sur les 205 plages en prod)')
    check(result.payload.beaches.t2.condition === 'unknown', 'cas10 : plage sans donnée → condition unknown (aucun verdict fabriqué)')
  }

  // ── Cas 11 — Pas de faux updatedAt pour une source muette ─────────────────
  {
    const marine = { [latOf(0)]: marinePoint(), [latOf(1)]: marinePoint(), [latOf(2)]: marinePoint() }
    const fetchImpl = async (url) => {
      const u = new URL(url)
      if (u.host === 'marine-api.open-meteo.com') return res([marinePoint(), marinePoint(), marinePoint()])
      return res({}, { status: 429, headers: { 'Retry-After': '86400' } })
    }
    const { result } = await scenario('no-fake-updatedAt', { fetchImpl })
    check(result.payload.updatedAt === NOW, 'cas11 : updatedAt racine = génération du fichier')
    check(result.sources.forecast.lastSuccessAt === null && result.sources.forecast.status === 'rate_limited',
      'cas11 : la source muette ne reçoit aucune date de fraîcheur')
    check(result.sources.marine.lastSuccessAt === NOW, 'cas11 : la source qui répond porte sa vraie date')
    check(result.payload.sources.forecast.validFor === null, 'cas11 : aucune date de validité pour une source muette')
  }

  // ── Cas 12 — Aucun changement de verdict scientifique Copernicus ──────────
  {
    const srcRaw = fs.readFileSync(path.join(ROOT, 'scripts', 'fetch-beach-weather.cjs'), 'utf-8')
    // Commentaires retirés : seules les références de CODE comptent ici.
    const src = srcRaw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
    check(!/erddap|copernicus|sargassum/i.test(src), 'cas12 : le collecteur météo ne touche aucune donnée scientifique Copernicus/ERDDAP')
    const marine = { [latOf(0)]: marinePoint(), [latOf(1)]: marinePoint(), [latOf(2)]: marinePoint() }
    const forecast = { [latOf(0)]: forecastPoint(), [latOf(1)]: forecastPoint(), [latOf(2)]: forecastPoint() }
    const { outPath, result } = await scenario('no-copernicus', { marine, forecast })
    const keys = Object.keys(result.payload.beaches.t0).sort().join(',')
    check(keys === 'airTemp,condition,forecastAt,marineAt,precip,sst,uvMax,waveHeight,wavePeriod,windDir,windSpeed',
      'cas12 : structure de charge utile stable (consommateurs inchangés)')
    check(!('afai' in result.payload) && !('status' in result.payload), 'cas12 : aucun champ scientifique satellite dans la charge utile météo')
    // Écriture bornée au seul fichier publié
    const dir = path.dirname(outPath)
    const files = fs.readdirSync(dir)
    check(files.length === 1 && files[0] === 'beaches-weather.json', 'cas12 : écriture bornée au fichier météo (aucun effet de bord)')
  }

  // ── Vérifications complémentaires du contrat ─────────────────────────────
  {
    // parseRetryAfter : secondes et date HTTP
    check(WX.parseRetryAfter({ get: () => '120' }, NOW_MS) === 120, 'extra : Retry-After en secondes')
    const d = new Date(NOW_MS + 5 * 60000).toUTCString()
    check(WX.parseRetryAfter({ get: () => d }, NOW_MS) === 300, 'extra : Retry-After en date HTTP converti en secondes')
    check(WX.parseRetryAfter({ get: () => null }, NOW_MS) === null, 'extra : absence de Retry-After → null (pas de valeur inventée)')

    // carryGroup : provenance requise
    check(WX.carryGroup({ waveHeight: 1.1 }, 'marine', NOW) !== null, 'extra : report autorisé avec updatedAt du fichier précédent (borne d âge)')
    check(WX.carryGroup({ waveHeight: 1.1 }, 'marine', null) === null, 'extra : aucun report sans aucune traçabilité d âge')
    check(WX.carryGroup({ waveHeight: null }, 'marine', NOW) === null, 'extra : valeur null précédente non recyclée')
    check(WX.carryGroup(null, 'marine', NOW) === null, 'extra : aucune entrée précédente → rien')

    // mergeBeach : groupe neuf优先 sur report, staleness calculée
    const merged = WX.mergeBeach('x', { marine: { x: { waveHeight: 1.2, wavePeriod: 6, sst: 28.4 } }, forecast: {} },
      { waveHeight: 0.5, airTemp: 26, forecastAt: new Date(NOW_MS - 80 * 3600000).toISOString() }, NOW, NOW, NOW_MS)
    check(merged.waveHeight === 1.2 && merged.marineAt === NOW, 'extra : valeur fraîche prioritaire sur le report')
    check(merged.airTemp === 26 && merged.stale.indexOf('forecast') !== -1, 'extra : ancien forecast conservé + marqué périmé')
    check(merged.condition === 'moderate', 'extra : condition recalculée honnêtement depuis les valeurs présentes')

    // swimCondition : jamais de verdict quand aucune entrée
    check(WX.swimCondition({}) === 'unknown', 'extra : condition unknown sans aucune entrée')
  }

  if (fail) { console.error(`\n${fail} vérification(s) en échec`); process.exit(1) }
  console.log('\nTous les cas du contrat de publication météo honnête passent.')
}

main().catch(e => { console.error('ERREUR TEST:', e); process.exit(1) })