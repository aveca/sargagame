/**
 * funnel-daily-report.cjs — RAPPORT MATINAL FUNNEL
 *
 * Interroge Supabase analytics_events (24h glissantes), agrège les 6 étapes
 * du funnel et génère un rapport texte imprimé en stdout + JSON structuré.
 *
 * Funnel complet :
 *   map_open → beach_open → verdict → paywall → cta → checkout → conversion
 *
 * Usage : node scripts/automation/funnel-daily-report.cjs
 * Env   : SUPABASE_SERVICE_KEY (GH secret), SUPABASE_URL (optionnel).
 *
 * Sortie : scripts/automation/data/funnel-daily-report.json
 *          stdout : rapport formaté pour GitHub Actions summary / Slack
 */

const fs = require('fs')
const path = require('path')

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://rswdmjtdzrucqzzukfmd.supabase.co'
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || ''
const OUT_PATH = path.join(__dirname, 'data', 'funnel-daily-report.json')
const PAGE = 1000
const { parseEventParams, normalizeEvent, classifyAnalyticsHost } = require('./funnel-analytics-classification.cjs')

// Funnel steps dans l'ordre (top → bottom)
const FUNNEL_STEPS = [
  { key: 'map_open',          label: 'Map opened',       icon: '🗺️' },
  { key: 'beach_open',        label: 'Beach selected',   icon: '🏖️' },
  { key: 'verdict_scan_view', label: 'Verdict viewed',   icon: '📊' },
  { key: 'premium_modal_open',label: 'Paywall seen',     icon: '🔒' },
  { key: 'premium_modal_cta', label: 'CTA (modal)',      icon: '👆' },
  { key: 'pass_cta',          label: 'CTA (pass)',       icon: '👆' },
  { key: 'checkout_redirect', label: 'Checkout clicked', icon: '💳' },
  { key: 'conversion',        label: 'Paid',             icon: '✅' },
]

function svcHeaders(extra) {
  return Object.assign({ apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY }, extra || {})
}

async function fetchAll(cutoffIso) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const q = `select=event,island,params,ts&ts=gte.${encodeURIComponent(cutoffIso)}&order=ts.asc`
    let res
    try {
      res = await fetch(`${SUPABASE_URL}/rest/v1/analytics_events?${q}`, {
        headers: svcHeaders({ Range: `${from}-${from + PAGE - 1}` }),
        signal: AbortSignal.timeout(30000),
      })
    } catch (e) { console.error('[funnel-report] fetch error:', e && e.message); break }
    if (!res.ok) { console.error(`[funnel-report] HTTP ${res.status}: ${await res.text().catch(() => '')}`); break }
    const batch = await res.json().catch(() => [])
    if (!Array.isArray(batch) || !batch.length) break
    rows.push(...batch)
    if (batch.length < PAGE) break
  }
  return rows
}

function pct(n, d) { return d > 0 ? Math.round((n / d) * 1000) / 10 : 0 }

const ENGAGEMENT_EVENTS = [
  'verdict_expand', 'forecast_view', 'paywall_view', 'payment_failed',
  'premium_feature_click', 'checkout_started', 'sos_checkout_start',
  'sos_checkout_redirect', 'sos_checkout_paid',
]

// Sequential funnel steps for anonymous, consented sessions. Event rows remain
// available separately; they are not user/session conversion counts.
const SESSION_FUNNEL_STEPS = [
  { key: 'map_open', label: 'Map opened', events: ['map_open'] },
  { key: 'beach_open', label: 'Beach selected', events: ['beach_open'] },
  { key: 'verdict_scan_view', label: 'Verdict viewed', events: ['verdict_scan_view'] },
  { key: 'premium_modal_open', label: 'Paywall seen', events: ['premium_modal_open'] },
  { key: 'cta', label: 'CTA clicked', events: ['premium_modal_cta', 'pass_cta'] },
  { key: 'checkout_redirect', label: 'Hosted checkout redirect', events: ['checkout_redirect'] },
  { key: 'conversion', label: 'Conversion event (not payment proof)', events: ['conversion'] },
]
const SESSION_STEP_BY_EVENT = new Map(
  SESSION_FUNNEL_STEPS.flatMap((step, index) => step.events.map(event => [event, index]))
)

function computeReport(rows) {
  const counts = {}
  const observedCounts = {}
  const unverifiedCounts = {}
  for (const step of FUNNEL_STEPS) {
    counts[step.key] = 0
    observedCounts[step.key] = 0
    unverifiedCounts[step.key] = 0
  }

  const engagement = Object.fromEntries(ENGAGEMENT_EVENTS.map(key => [key, 0]))
  const observedEngagement = Object.fromEntries(ENGAGEMENT_EVENTS.map(key => [key, 0]))
  const byIsland = {}
  const unverifiedByIsland = {}
  const hostClassCounts = { production: 0, local_test: 0, preview: 0, unknown_host: 0 }
  const sessionStates = new Map()
  let productionFunnelRowsWithSid = 0
  let productionFunnelRowsWithoutSid = 0

  // Supabase fetchAll() orders by ts.asc. Sort again here so the pure
  // aggregation function also guarantees chronological session transitions.
  const chronologicalRows = rows
    .map((row, index) => ({ row, index, ts: Date.parse(row.ts) }))
    .sort((a, b) => {
      if (Number.isFinite(a.ts) && Number.isFinite(b.ts) && a.ts !== b.ts) return a.ts - b.ts
      return a.index - b.index
    })

  for (const item of chronologicalRows) {
    const row = item.row
    const params = parseEventParams(row.params)
    const attribution = classifyAnalyticsHost(params, row.island)
    const island = String(attribution.region || 'unknown').toUpperCase()
    const evt = normalizeEvent(row.event)
    hostClassCounts[attribution.hostClass]++

    const sessionStepIndex = SESSION_STEP_BY_EVENT.get(evt)
    if (attribution.hostClass === 'production' && sessionStepIndex !== undefined) {
      // Only the current `sid` field is emitted after explicit analytics consent.
      // Do not join legacy `session_id` / `sessionId` values without consent proof.
      const rawSid = params.sid
      const sid = typeof rawSid === 'string' && rawSid.trim() && rawSid.trim() !== 'x' ? rawSid.trim() : null
      if (!sid) {
        productionFunnelRowsWithoutSid++
      } else {
        productionFunnelRowsWithSid++
        const sessionKey = `${attribution.host || island}\u0000${sid}`
        const state = sessionStates.get(sessionKey) || {
          seenSteps: new Set(),
          transitionedSteps: new Set(),
          mapToConversion: false,
        }
        if (sessionStepIndex > 0 && state.seenSteps.has(sessionStepIndex - 1)) {
          state.transitionedSteps.add(sessionStepIndex - 1)
        }
        if (sessionStepIndex === SESSION_FUNNEL_STEPS.length - 1 && state.seenSteps.has(0)) {
          state.mapToConversion = true
        }
        state.seenSteps.add(sessionStepIndex)
        sessionStates.set(sessionKey, state)
      }
    }

    if (Object.prototype.hasOwnProperty.call(observedCounts, evt)) {
      observedCounts[evt]++
      if (attribution.hostClass !== 'production') {
        unverifiedCounts[evt]++
        unverifiedByIsland[island] = unverifiedByIsland[island] || {}
        unverifiedByIsland[island][evt] = (unverifiedByIsland[island][evt] || 0) + 1
      } else {
        counts[evt]++
        byIsland[island] = byIsland[island] || {}
        byIsland[island][evt] = (byIsland[island][evt] || 0) + 1
      }
    }

    if (Object.prototype.hasOwnProperty.call(observedEngagement, evt)) {
      observedEngagement[evt]++
      if (attribution.hostClass === 'production') engagement[evt]++
    }
  }

  const ctaTotal = counts.premium_modal_cta + counts.pass_cta
  const observedCtaTotal = observedCounts.premium_modal_cta + observedCounts.pass_cta
  const funnelView = [
    { key: 'map_open', label: 'Map opened', icon: '🗺️', count: counts.map_open },
    { key: 'beach_open', label: 'Beach selected', icon: '🏖️', count: counts.beach_open },
    { key: 'verdict_scan_view', label: 'Verdict viewed', icon: '📊', count: counts.verdict_scan_view },
    { key: 'premium_modal_open', label: 'Paywall seen', icon: '🔒', count: counts.premium_modal_open },
    { key: 'cta', label: 'CTA clicked', icon: '👆', count: ctaTotal },
    { key: 'checkout_redirect', label: 'Hosted checkout redirect', icon: '💳', count: counts.checkout_redirect },
    { key: 'conversion', label: 'Conversion event (not payment proof)', icon: '📥', count: counts.conversion },
  ]

  const sessionCounts = Object.fromEntries(SESSION_FUNNEL_STEPS.map(step => [step.key, 0]))
  const transitionCounts = Array(SESSION_FUNNEL_STEPS.length - 1).fill(0)
  let mapToConversionSessions = 0
  for (const state of sessionStates.values()) {
    for (const stepIndex of state.seenSteps) {
      sessionCounts[SESSION_FUNNEL_STEPS[stepIndex].key]++
    }
    for (const transitionIndex of state.transitionedSteps) {
      transitionCounts[transitionIndex]++
    }
    if (state.mapToConversion) mapToConversionSessions++
  }

  const sessionFunnel = SESSION_FUNNEL_STEPS.map(step => ({
    key: step.key,
    label: step.label,
    sessions: sessionCounts[step.key],
  }))
  const rates = transitionCounts.map((progressedSessions, index) => {
    const from = SESSION_FUNNEL_STEPS[index]
    const to = SESSION_FUNNEL_STEPS[index + 1]
    return {
      from: from.label,
      to: to.label,
      progressed_sessions: progressedSessions,
      from_sessions: sessionCounts[from.key],
      to_sessions: sessionCounts[to.key],
      rate: pct(progressedSessions, sessionCounts[from.key]),
    }
  })
  const eventVolumeRatios = []
  for (let i = 1; i < funnelView.length; i++) {
    const from = funnelView[i - 1]
    const to = funnelView[i]
    eventVolumeRatios.push({ from: from.label, to: to.label, rate: pct(to.count, from.count) })
  }

  const globalRate = pct(mapToConversionSessions, sessionCounts.map_open)
  const globalEventRatio = pct(counts.conversion, counts.map_open)
  const sessionCoverageRows = productionFunnelRowsWithSid + productionFunnelRowsWithoutSid
  const sessionCoveragePct = pct(productionFunnelRowsWithSid, sessionCoverageRows)
  const verifiedRows = hostClassCounts.production
  return {
    funnel: funnelView,
    session_funnel: sessionFunnel,
    rates,
    event_volume_ratios: eventVolumeRatios,
    global_rate: globalRate,
    global_event_ratio: globalEventRatio,
    map_to_conversion_sessions: mapToConversionSessions,
    counts,
    observed_counts: observedCounts,
    unverified_counts: unverifiedCounts,
    cta_total: ctaTotal,
    observed_cta_total: observedCtaTotal,
    engagement,
    observed_engagement: observedEngagement,
    by_island: byIsland,
    unverified_by_island: unverifiedByIsland,
    data_quality: {
      total_rows: rows.length,
      verified_production_rows: verifiedRows,
      local_test_rows: hostClassCounts.local_test,
      preview_rows: hostClassCounts.preview,
      unknown_host_rows: hostClassCounts.unknown_host,
      unverified_rows: rows.length - verifiedRows,
      production_funnel_rows_with_sid: productionFunnelRowsWithSid,
      production_funnel_rows_without_sid: productionFunnelRowsWithoutSid,
      production_funnel_session_id_coverage_pct: sessionCoveragePct,
      distinct_consented_sessions: sessionStates.size,
    },
  }
}

function formatReport(report, windowHours) {
  const lines = []
  const now = new Date()
  lines.push(`📊 Funnel Report — ${now.toISOString().slice(0, 10)}`)
  lines.push(`   Window: ${windowHours}h · Source: Supabase analytics_events`)
  const quality = report.data_quality || {}
  lines.push(`   Verified production rows: ${quality.verified_production_rows || 0}/${quality.total_rows || 0}`)
  lines.push(`   Excluded from production funnel: local=${quality.local_test_rows || 0}, preview=${quality.preview_rows || 0}, unknown-host=${quality.unknown_host_rows || 0}`)
  lines.push('')

  // Funnel vertical
  lines.push('  Funnel (verified production events):')
  lines.push('  ─────────────────────────')
  const maxCount = Math.max(...report.funnel.map(s => s.count), 1)
  for (const step of report.funnel) {
    const barLen = Math.round((step.count / maxCount) * 25)
    const bar = '█'.repeat(barLen) + '░'.repeat(25 - barLen)
    lines.push(`  ${step.icon} ${step.label.padEnd(18)} ${String(step.count).padStart(6)}  ${bar}`)
  }
  lines.push('')

  // Distinct consented sessions and chronological progression
  lines.push('  Distinct consented sessions by step:')
  lines.push('  ─────────────────────────────────')
  for (const step of report.session_funnel || []) {
    lines.push(`  ${step.label.padEnd(22)} ${String(step.sessions).padStart(6)}`)
  }
  lines.push('')

  lines.push('  Sequential session progression (consented sid, chronological):')
  lines.push('  ─────────────────────────────────────────────────────────────')
  for (const r of report.rates || []) {
    const arrow = r.rate >= 50 ? '🟢' : r.rate >= 20 ? '🟡' : '🔴'
    lines.push(`  ${arrow} ${r.from} → ${r.to}: ${r.progressed_sessions}/${r.from_sessions} sessions (${r.rate}%)`)
  }
  const withSid = quality.production_funnel_rows_with_sid || 0
  const withoutSid = quality.production_funnel_rows_without_sid || 0
  const sessionRows = withSid + withoutSid
  lines.push(`  Session-ID coverage: ${withSid}/${sessionRows} production funnel event rows (${quality.production_funnel_session_id_coverage_pct || 0}%). Rows without sid remain in event counts but are excluded from session progression.`)
  lines.push('')

  lines.push('  Event volume ratios (NOT conversion rates):')
  lines.push('  ─────────────────────────────────────────')
  for (const r of report.event_volume_ratios || []) {
    lines.push(`  ${r.from} → ${r.to}: ${r.rate}% of event rows`)
  }
  lines.push('')

  const mapSessions = (report.session_funnel || []).find(step => step.key === 'map_open')?.sessions || 0
  lines.push(`  🎯 Global (consented sessions): map_open → conversion event (not payment proof) = ${report.global_rate}% (${report.map_to_conversion_sessions || 0}/${mapSessions} sessions)`)
  lines.push(`  Event-row ratio (not conversion): ${report.global_event_ratio || 0}%`)
  lines.push('')

  // Engagement events (diagnostic)
  lines.push('  📈 Engagement (diagnostic):')
  lines.push('  ───────────────────────────')
  const eng = report.engagement || {}
  lines.push(`    Verdict expanded:   ${eng.verdict_expand || 0}`)
  lines.push(`    Forecast viewed:    ${eng.forecast_view || 0}`)
  lines.push(`    Paywall viewed:     ${eng.paywall_view || 0}`)
  lines.push(`    Feature clicks:     ${eng.premium_feature_click || 0}`)
  lines.push(`    Payment failed:     ${eng.payment_failed || 0}`)
  lines.push(`    On-site checkout started: ${eng.checkout_started || 0}`)
  lines.push(`    SOS checkout start / redirect / paid: ${eng.sos_checkout_start || 0} / ${eng.sos_checkout_redirect || 0} / ${eng.sos_checkout_paid || 0}`)
  lines.push('')

  // Par île
  const islands = Object.keys(report.by_island).sort()
  if (islands.length > 1) {
    lines.push('  By island:')
    for (const isl of islands) {
      const data = report.by_island[isl]
      const total = data.conversion || 0
      lines.push(`    ${isl}: ${total} conversion events (map: ${data.map_open || 0}, paywall: ${data.premium_modal_open || 0})`)
    }
    lines.push('')
  }

  // Diagnosis uses sequential consented-session progression, never event-row ratios.
  lines.push('  💡 Diagnosis:')
  const sessionRates = report.rates || []
  const mapSessions = (report.session_funnel || []).find(step => step.key === 'map_open')?.sessions || 0
  if ((quality.verified_production_rows || 0) === 0 && (quality.total_rows || 0) > 0) {
    lines.push('    ⚠️ No rows have a verified production hostname; do not infer production conversion from this window')
  } else if ((quality.production_funnel_rows_with_sid || 0) === 0 && (quality.production_funnel_rows_without_sid || 0) > 0) {
    lines.push('    ⚠️ No consented session IDs are available; only event volumes can be reported for this window')
  } else if (mapSessions === 0) {
    lines.push('    ⚠️ No consented map_open sessions — session progression cannot be inferred from this window')
  } else if (sessionRates[0]?.from_sessions > 0 && sessionRates[0].rate < 30) {
    lines.push(`    ⚠️ Low map→beach session progression (${sessionRates[0].rate}%) — inspect map UX and event coverage`)
  } else if (sessionRates[2]?.from_sessions > 0 && sessionRates[2].rate < 10) {
    lines.push(`    ⚠️ Low verdict→paywall session progression (${sessionRates[2].rate}%) — value proposition may not be clear`)
  } else if (sessionRates[3]?.from_sessions > 0 && sessionRates[3].rate < 5) {
    lines.push(`    ⚠️ Low paywall→CTA session progression (${sessionRates[3].rate}%) — inspect offer clarity and CTA visibility`)
  } else if (sessionRates[5]?.from_sessions > 0 && sessionRates[5].rate < 5) {
    lines.push(`    ⚠️ Low checkout→conversion-event session progression (${sessionRates[5].rate}%) — this event is not payment proof`)
  } else {
    lines.push('    ✅ Session progression is measurable; event volume ratios remain diagnostic only')
  }

  return lines.join('\n')
}

async function main() {
  if (!SERVICE_KEY) { console.log('[funnel-report] SUPABASE_SERVICE_KEY manquant — skip.'); return }

  const windowHours = 24
  const cutoff = new Date(Date.now() - windowHours * 3600 * 1000).toISOString()
  const rows = await fetchAll(cutoff)
  const report = computeReport(rows)

  // Save JSON
  const output = { window_hours: windowHours, since: cutoff, total_events: rows.length, ...report }
  try {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true })
    fs.writeFileSync(OUT_PATH, JSON.stringify(output, null, 2))
  } catch (e) { console.error('[funnel-report] write error:', e && e.message) }

  // Print formatted report
  console.log(formatReport(report, windowHours))
  console.log(`\n[funnel-report] ${rows.length} events → ${OUT_PATH}`)
}

if (require.main === module) {
  main().catch((e) => { console.error('[funnel-report] erreur non fatale:', e && e.message); process.exit(0) })
}

module.exports = { FUNNEL_STEPS, ENGAGEMENT_EVENTS, SESSION_FUNNEL_STEPS, computeReport, formatReport }
