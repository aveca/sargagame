#!/usr/bin/env node
/**
 * DIAGNOSTIC SANTÉ des six domaines Sargasses (LECTURE SEULE, aucun paiement).
 * Chaque contrôle est classé PASS / FAILED / NOT_VERIFIED séparément :
 * une API inaccessible n'est jamais une preuve de panne générale.
 * Usage : node scripts/measurement/six-domains-health-20261210.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const DOMAINS = [
  ['sargasses-martinique.com', 'MQ', 'fr'],
  ['sargasses-guadeloupe.com', 'GP', 'fr'],
  ['sargassummiami.com', 'Miami', 'en'],
  ['sargassumpuntacana.com', 'Punta Cana', 'en'],
  ['sargassumcancun.com', 'Cancun', 'es'],
  ['sargazotulum.com', 'Tulum', 'es'],
]
const OUT = path.resolve('scripts/measurement/reports/six-domains-health-20261210')
fs.mkdirSync(OUT, { recursive: true })

async function get(url, { timeout = 25000, json = false } = {}) {
  const t0 = Date.now()
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { 'cache-control': 'no-cache' } })
    const text = await r.text()
    let body = text
    if (json) { try { body = JSON.parse(text) } catch (_) { body = { __parse_error: text.slice(0, 200) } } }
    return { status: r.status, ms: Date.now() - t0, body, headers: Object.fromEntries(r.headers) }
  } catch (e) {
    return { status: 0, ms: Date.now() - t0, error: String(e && e.message || e).slice(0, 160) }
  }
}
const verdict = (ok, unknown) => (unknown ? 'NOT_VERIFIED' : ok ? 'PASS' : 'FAILED')
const ageH = (ts) => { const t = Date.parse(String(ts || '')); return Number.isFinite(t) ? Math.round(((Date.now() - t) / 36e5) * 10) / 10 : null }

const report = { at: new Date().toISOString(), mode: 'LIVE READ-ONLY', domains: {} }
for (const [host, region, expectedLang] of DOMAINS) {
  const D = report.domains[host] = { region, expectedLang, checks: {} }
  const root = await get(`https://${host}/`)
  D.checks.home = { verdict: verdict(root.status === 200, root.status === 0), http: root.status, ms: root.ms, error: root.error }
  if (root.status === 200) {
    const html = String(root.body)
    const lang = (/<html[^>]*lang="([^"]+)"/.exec(html) || [])[1] || null
    const title = (/<title>([^<]*)<\/title>/.exec(html) || [])[1] || null
    const canonical = (/<link[^>]*rel="canonical"[^>]*href="([^"]+)"/.exec(html) || [])[1] || null
    const js = (/<script[^>]*src="(\/assets\/[^"]+\.js)"/.exec(html) || [])[1] || null
    const css = (/<link[^>]*href="(\/assets\/[^"]+\.css)"/.exec(html) || [])[1] || null
    D.checks.home.meta = { lang, title, canonical, js, css }
    D.checks.lang = { verdict: lang === expectedLang ? 'PASS' : 'FAILED', got: lang, expected: expectedLang }
    for (const [kind, asset] of [['js', js], ['css', css]]) {
      if (!asset) { D.checks[kind] = { verdict: 'NOT_VERIFIED', reason: 'asset introuvable dans le HTML' }; continue }
      const a = await get(`https://${host}${asset}`)
      D.checks[kind] = { verdict: verdict(a.status === 200, a.status === 0), http: a.status, ms: a.ms, asset, bytes: a.status === 200 ? String(a.body).length : 0, error: a.error }
    }
  }
  const ver = await get(`https://${host}/version.json`, { json: true, timeout: 15000 })
  D.checks.version = { verdict: verdict(ver.status === 200 && ver.body && ver.body.v, ver.status === 0), http: ver.status, body: ver.status === 200 ? ver.body : undefined, error: ver.error }
  const sarg = await get(`https://${host}/api/copernicus/sargassum.json`, { json: true })
  if (sarg.status === 200 && sarg.body && !sarg.body.__parse_error) {
    const b = sarg.body
    const age = ageH(b.erddapTimestamp)
    const levels = Array.isArray(b.levels) ? b.levels.length : 0
    const weekly = b.weekly && typeof b.weekly === 'object' ? Object.keys(b.weekly).length : 0
    const fcDays = b.weekly ? Object.values(b.weekly).reduce((n, w) => n + (Array.isArray(w?.forecast) ? w.forecast.length : 0), 0) : 0
    const schemaOk = b.source === 'erddap-live' && !!b.erddapTimestamp && levels > 0 && weekly > 0 && !!b.updatedAt
    D.checks.sargassum = {
      verdict: verdict(schemaOk, false), http: sarg.status, ms: sarg.ms,
      source: b.source, erddapTimestamp: b.erddapTimestamp, updatedAt: b.updatedAt, observationAgeH: age,
      dataAgeMinutes: b.dataAgeMinutes, stale: b.stale, levels, weekly, forecastDaysTotal: fcDays,
      hasScores: !!b.scores, hasSeasonOutlook: !!b.seasonOutlook, hasWeather: !!b.weather,
      // Fraîcheur : le seuil public est 36 h (stale). 12-36 h = « à vérifier » (honnête), pas une panne.
      freshnessClass: age == null ? 'UNKNOWN' : age < 12 ? 'CURRENT' : age < 36 ? 'DATED(12-36h)' : 'STALE(>=36h)',
      staleFlagConsistent: age == null ? 'UNKNOWN' : (b.stale === (age >= 36)),
    }
  } else D.checks.sargassum = { verdict: verdict(false, sarg.status === 0), http: sarg.status, error: sarg.error || (sarg.body && sarg.body.__parse_error) }
  const rel = await get(`https://${host}/api/reliability.json`, { json: true, timeout: 15000 })
  D.checks.reliability = { verdict: verdict(rel.status === 200 && rel.body && rel.body.overall != null, rel.status === 0), http: rel.status, overall: rel.body && rel.body.overall, error: rel.error }
  const mode = await get(`https://${host}/api/mollie-mode`, { json: true, timeout: 15000 })
  D.checks.mollieMode = { verdict: verdict(mode.status === 200 && mode.body && mode.body.mode === 'live', mode.status === 0), http: mode.status, body: mode.status === 200 ? mode.body : undefined, error: mode.error }
  const fc = await get(`https://${host}/api/copernicus/forecast?days=3`, { json: true, timeout: 20000 })
  D.checks.forecast3 = { verdict: verdict(fc.status === 200 && fc.body && fc.body.ok !== false, fc.status === 0), http: fc.status, ok: fc.body && fc.body.ok, reason: fc.body && fc.body.reason, error: fc.error }
  const pay = await get(`https://${host}/api/mollie-pay?plan=p30`, { timeout: 20000 })
  D.checks.molliePayPage = { verdict: verdict(pay.status === 200, pay.status === 0), http: pay.status, error: pay.error, hasForm: pay.status === 200 ? /create_payment/.test(String(pay.body)) : undefined }
}
fs.writeFileSync(path.join(OUT, 'health.json'), JSON.stringify(report, null, 2))
const table = Object.entries(report.domains).map(([h, d]) => `${h.padEnd(30)} ` + Object.entries(d.checks).map(([k, c]) => `${k}=${c.verdict}`).join('  '))
console.log(table.join('\n'))
console.log('\nDÉTAIL →', path.join(OUT, 'health.json'))
