const assert = require('node:assert/strict')
const { computeReport, formatReport } = require('../../scripts/automation/funnel-daily-report.cjs')

function row(event, host, sid, ts) {
  return {
    event: `sg_${event}`,
    island: host === 'sargasses-guadeloupe.com' ? 'gp' : 'mq',
    ts,
    params: { hostname: host, sid },
  }
}

async function main() {
  const repeatedRows = [
    row('map_open', 'sargazotulum.com', 'session-a', '2026-10-30T05:00:00Z'),
    row('beach_open', 'sargazotulum.com', 'session-a', '2026-10-30T05:01:00Z'),
    row('beach_open', 'sargazotulum.com', 'session-a', '2026-10-30T05:02:00Z'),
    row('map_open', 'sargazotulum.com', 'session-b', '2026-10-30T05:00:00Z'),
    row('beach_open', 'sargazotulum.com', 'session-c', '2026-10-30T05:01:00Z'),
    row('beach_open', 'sargazotulum.com', 'session-c', '2026-10-30T05:02:00Z'),
    row('beach_open', 'sargazotulum.com', null, '2026-10-30T05:03:00Z'),
    row('beach_open', 'sargazotulum.com', 'x', '2026-10-30T05:04:00Z'),
  ]
  const report = computeReport(repeatedRows)

  assert.equal(report.counts.map_open, 2)
  assert.equal(report.counts.beach_open, 6)
  assert.equal(report.event_volume_ratios[0].rate, 300, 'event volume ratio may exceed 100% and is not a conversion rate')
  assert.equal(report.session_funnel.find(step => step.key === 'map_open').sessions, 2)
  assert.equal(report.session_funnel.find(step => step.key === 'beach_open').sessions, 2)
  assert.equal(report.rates[0].progressed_sessions, 1)
  assert.equal(report.rates[0].from_sessions, 2)
  assert.equal(report.rates[0].rate, 50, 'a session progresses at most once and only after the prior step')
  assert.equal(report.data_quality.production_funnel_rows_with_sid, 6)
  assert.equal(report.data_quality.production_funnel_rows_without_sid, 2)
  assert.equal(report.data_quality.production_funnel_session_id_coverage_pct, 75)
  assert.equal(JSON.stringify(report).includes('session-a'), false, 'raw session identifiers must never enter the report')

  const crossDomain = computeReport([
    row('map_open', 'sargasses-martinique.com', 'shared', '2026-10-30T05:00:00Z'),
    row('beach_open', 'sargasses-guadeloupe.com', 'shared', '2026-10-30T05:01:00Z'),
  ])
  assert.equal(crossDomain.rates[0].rate, 0, 'same sid on different production hosts must not be joined')
  assert.equal(crossDomain.session_funnel.find(step => step.key === 'map_open').sessions, 1)
  assert.equal(crossDomain.session_funnel.find(step => step.key === 'beach_open').sessions, 1)

  const outOfOrder = computeReport([
    row('beach_open', 'sargazotulum.com', 'ordered', '2026-10-30T05:02:00Z'),
    row('map_open', 'sargazotulum.com', 'ordered', '2026-10-30T05:01:00Z'),
  ])
  assert.equal(outOfOrder.rates[0].rate, 100, 'transitions are evaluated chronologically, not by input order')

  const fullPath = computeReport([
    row('map_open', 'sargazotulum.com', 'full', '2026-10-30T05:00:00Z'),
    row('beach_open', 'sargazotulum.com', 'full', '2026-10-30T05:01:00Z'),
    row('verdict_scan_view', 'sargazotulum.com', 'full', '2026-10-30T05:02:00Z'),
    row('premium_modal_open', 'sargazotulum.com', 'full', '2026-10-30T05:03:00Z'),
    row('pass_cta', 'sargazotulum.com', 'full', '2026-10-30T05:04:00Z'),
    row('checkout_redirect', 'sargazotulum.com', 'full', '2026-10-30T05:05:00Z'),
    row('conversion', 'sargazotulum.com', 'full', '2026-10-30T05:06:00Z'),
  ])
  assert.equal(fullPath.global_rate, 100)
  assert.equal(fullPath.map_to_conversion_sessions, 1)
  assert.equal(fullPath.rates.every(step => step.rate === 100), true)

  const legacyOnly = computeReport([
    {
      event: 'sg_map_open',
      island: 'mq',
      ts: '2026-10-30T05:00:00Z',
      params: { hostname: 'sargazotulum.com', session_id: 'legacy-session' },
    },
    {
      event: 'sg_beach_open',
      island: 'mq',
      ts: '2026-10-30T05:01:00Z',
      params: { hostname: 'sargazotulum.com', session_id: 'legacy-session' },
    },
  ])
  assert.equal(legacyOnly.data_quality.production_funnel_rows_with_sid, 0)
  assert.equal(legacyOnly.data_quality.production_funnel_rows_without_sid, 2)
  assert.equal(legacyOnly.session_funnel.find(step => step.key === 'map_open').sessions, 0, 'legacy IDs without explicit consent proof must not be joined')

  const formatted = formatReport(report, 24)
  assert.match(formatted, /Sequential session progression/)
  assert.match(formatted, /Event volume ratios \(NOT conversion rates\)/)
  assert.match(formatted, /Session-ID coverage: 6\/8 production funnel event rows/)

  console.log('PASS: consented session progression is chronological, host-scoped, deduplicated and anonymous; event ratios are not conversion rates')
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
