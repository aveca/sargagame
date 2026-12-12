'use strict'

// The operational satellite SLA (900 min) has ONE owner:
// scripts/lib/satellite-freshness.cjs. Every consumer must derive from it.
// A recopied literal can drift silently: one surface would then call an
// observation fresh while another (or the post-deploy gate) calls it stale.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..', '..')
const SOURCE = 'scripts/lib/satellite-freshness.cjs'
const CONSUMERS = [
  'scripts/lib/conditions-freshness.cjs',
  'scripts/automation/generate-og-beaches.cjs',
]

const freshness = require(path.join(ROOT, SOURCE))
assert.equal(freshness.OPERATIONAL_SLA_MINUTES, 900, 'the operational SLA is 900 minutes')

const conditions = require(path.join(ROOT, 'scripts/lib/conditions-freshness.cjs'))
assert.equal(
  conditions.SATELLITE_SLA_MS,
  freshness.OPERATIONAL_SLA_MINUTES * 60_000,
  '/conditions/ satellite SLA must be the shared operational SLA',
)

const og = require(path.join(ROOT, 'scripts/automation/generate-og-beaches.cjs'))
assert.equal(
  og.OPERATIONAL_SLA_MINUTES,
  freshness.OPERATIONAL_SLA_MINUTES,
  'OG share-card SLA must be the shared operational SLA',
)

for (const file of CONSUMERS) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8')
  assert.match(
    src,
    /require\(['"][^'"]*satellite-freshness\.cjs['"]\)/,
    `${file} must require the single freshness source`,
  )
  assert.doesNotMatch(
    src,
    /\b(?:SATELLITE_SLA_MS|OPERATIONAL_SLA_MINUTES)\s*=\s*900\b/,
    `${file} must not recopy the 900-minute literal`,
  )
}
