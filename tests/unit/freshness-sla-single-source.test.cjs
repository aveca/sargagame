'use strict'

// The operational satellite SLA (900 min) has ONE owner:
// scripts/lib/satellite-freshness.cjs. Every consumer must derive from it.
// A recopied literal can drift silently: one surface would then call an
// observation fresh while another (or the post-deploy gate) calls it stale.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')

const ROOT = path.join(__dirname, '..', '..')
const SOURCE = 'scripts/lib/satellite-freshness.cjs'
const CONSUMERS = [
  'scripts/lib/conditions-freshness.cjs',
  'scripts/automation/generate-og-beaches.cjs',
  'scripts/lib/home-first.cjs',
  'scripts/lib/region-seo-pages.cjs',
]

const freshness = require(path.join(ROOT, SOURCE))
assert.equal(freshness.OPERATIONAL_SLA_MINUTES, 900, 'the operational SLA is 900 minutes')

const conditions = require(path.join(ROOT, 'scripts/lib/conditions-freshness.cjs'))
assert.equal(freshness.PUBLIC_SHOWABLE_MINUTES, 2160, 'public suspension threshold is 36h')
assert.equal(freshness.PUBLIC_DATED_FROM_MINUTES, 720, 'public dated window starts at 12h')
assert.equal(
  conditions.SATELLITE_SLA_MS,
  freshness.PUBLIC_SHOWABLE_MINUTES * 60_000,
  '/conditions/ satellite threshold must be the shared public 36h threshold',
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
  // No recopied SLA number: assignment (X = 900), comparison (age > 900)
  // or arithmetic (900 * 60_000).
  assert.doesNotMatch(
    src,
    /\b(?:SATELLITE_SLA_MS|OPERATIONAL_SLA_MINUTES|REGIONAL_OBSERVATION_SLA_MINUTES)\s*=\s*900\b|[<>]=?\s*900\b|\b900\s*\*/,
    `${file} must not recopy the 900-minute literal`,
  )
}

// Mutation: pretend the shared contract changed. A consumer that imports the
// owner follows the mutation; a recopied literal keeps 900 and fails below.
const now = Date.parse('2026-12-13T12:00:00.000Z')
const isoSeo = new Date(now - 1000 * 60000).toISOString() // 1000 min: stale at 900, fresh at 1234
// formatObservation reads the real clock (no now parameter): build its sample
// from Date.now() so the age is 1000 min whatever the run time.
const isoHome = new Date(Date.now() - 1000 * 60000).toISOString()
const realHome = require(path.join(ROOT, 'scripts/lib/home-first.cjs'))
const realSeo = require(path.join(ROOT, 'scripts/lib/region-seo-pages.cjs'))
const realHomeOut = realHome.formatObservation(isoHome, 'fr')
assert.equal(
  realSeo.getSatelliteObservationFreshness({ source: 'erddap-live', erddapTimestamp: isoSeo, stale: false }, now).state,
  'dated',
  'a 1000-minute-old observation is dated showable (<36h), not delayed',
)

const MUTATED_SLA_MINUTES = 1234
const SOURCE_PATH = require.resolve(path.join(ROOT, SOURCE))
const HOME_FIRST = require.resolve(path.join(ROOT, 'scripts/lib/home-first.cjs'))
const REGION_SEO = require.resolve(path.join(ROOT, 'scripts/lib/region-seo-pages.cjs'))

const stub = new Module(SOURCE_PATH)
stub.filename = SOURCE_PATH
stub.loaded = true
stub.exports = { ...freshness, OPERATIONAL_SLA_MINUTES: MUTATED_SLA_MINUTES, PUBLIC_SHOWABLE_MINUTES: 900 }

const savedSource = require.cache[SOURCE_PATH]
const savedHome = require.cache[HOME_FIRST]
const savedSeo = require.cache[REGION_SEO]
require.cache[SOURCE_PATH] = stub
delete require.cache[HOME_FIRST]
delete require.cache[REGION_SEO]
try {
  const mutatedHome = require(HOME_FIRST)
  const mutatedSeo = require(REGION_SEO)

  const mutatedHomeOut = mutatedHome.formatObservation(isoHome, 'fr')
  // Contrat public 12–36 h (incident 2026-12-21) : à 1000 min (16 h 40) le
  // libellé réel est « verdict daté », jamais « non actualisée » ; muter le
  // seuil PUBLIC partagé à 900 fait basculer la mention — preuve que
  // home-first suit la source unique publique, pas le SLA opérationnel 900
  // (muté à 1234 ci-dessus, sans effet sur le libellé) ni une copie privée.
  assert.match(realHomeOut, /Verdict daté, pas en direct/, 'a 1000-minute-old observation is dated showable on home-first')
  assert.doesNotMatch(realHomeOut, /non actualisée/, 'no alarm label inside the 12-36h dated window')
  assert.match(mutatedHomeOut, /non actualisée/, 'home-first notice must follow the shared public threshold, not a private copy')
  assert.equal(
    mutatedSeo.getSatelliteObservationFreshness({ source: 'erddap-live', erddapTimestamp: isoSeo, stale: false }, now).state,
    'delayed',
    'region SEO freshness must follow the shared public threshold, not a private copy',
  )
} finally {
  if (savedSource) require.cache[SOURCE_PATH] = savedSource; else delete require.cache[SOURCE_PATH]
  if (savedHome) require.cache[HOME_FIRST] = savedHome; else delete require.cache[HOME_FIRST]
  if (savedSeo) require.cache[REGION_SEO] = savedSeo; else delete require.cache[REGION_SEO]
}

console.log('FRESHNESS_SLA_SINGLE_SOURCE PASS')
