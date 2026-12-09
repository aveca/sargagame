'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const source = fs.readFileSync(
  path.resolve(__dirname, '../../src/Sargasses_PROD.jsx'),
  'utf8'
)

const freshnessStart = source.indexOf('// ── Fraîcheur satellite (confiance) — seule l\'observation ERDDAP fait foi.')
const freshnessEnd = source.indexOf('// ── Distance / lieu', freshnessStart)
assert.ok(freshnessStart >= 0 && freshnessEnd > freshnessStart, 'beach-sheet freshness block exists')
const freshnessBlock = source.slice(freshnessStart, freshnessEnd)

// 1. L'âge vient de l'observation ERDDAP (jamais updatedAt seul)
assert.match(source, /satelliteAgeHours\(sargData\)/,
  'beach-sheet age must come from the ERDDAP observation helper')

// 2. La fraîcheur du verdict est dérivée de satelliteAgeHours avec seuils 12h / 36h
assert.match(source, /h!=null&&h<12/,
  'current threshold: age < 12 hours')
assert.match(source, /h!=null&&h>=12&&h<36/,
  'dated threshold: 12 <= age < 36 hours')
assert.match(source, /h!=null&&h>=12/,
  'freshness states derived from satelliteAgeHours')

// 3. updatedAt ne doit jamais remplacer l'observation satellite
assert.doesNotMatch(freshnessBlock, /sargData\?\.updatedAt/,
  'pipeline publication time must never substitute for the satellite observation')

// 4. Données absentes/invalides/futures → label de vérification
assert.match(freshnessBlock, /Observation satellite à vérifier/,
  'missing, invalid or future source timestamps must be labelled for verification')

// 5. Preuve fraîcheur : l'indicateur n'est pas vert quand le satellite n'est pas frais
const proofStart = source.indexOf('{/* Preuve fraîcheur satellite */}')
const proofEnd = source.indexOf('{/* PRÉVISIONS 7 j', proofStart)
assert.ok(proofStart >= 0 && proofEnd > freshnessStart, 'beach-sheet freshness proof row exists')
const proofBlock = source.slice(proofStart, proofEnd)
assert.match(proofBlock, /background:satFresh\?COMIC\.clean:COMIC\.orange/,
  'the indicator must not stay green when the satellite is not fresh')
assert.doesNotMatch(proofBlock, /donnée vérifiée|verified data|dato verificado/,
  'the stale/unknown row must not claim verified-current data')

// 6. Composant BeachSheetComic
const componentStart = source.indexOf('function BeachSheetComic')
const componentEnd = source.indexOf('\nfunction BeachSheet(', componentStart)
assert.ok(componentStart >= 0 && componentEnd > freshnessStart, 'beach-sheet component exists')
const component = source.slice(componentStart, componentEnd)

// 6a. Quand pas fresh (>=12h), le statut ne reste pas un verdict actuel non daté
assert.ok(component.includes('status=_terrainStatus||((c||d)?_satStatus:"_loading")'),
  'stale/dated satellite status must not remain a current unverified decision')

// 6b. Le score n'est affiché qu'en current (<12h) — jamais en daté (12-36h) :
// présenté en gros blob entier, un score daté se lit comme une recommandation actuelle.
assert.ok(component.includes('const hasScore=c&&typeof beach?.score==="number"'),
  'numeric score shown only when current (<12h), never when dated')

// 6c. Plan B uniquement quand current (<12h) — pas de recommandation sur des données périmées
assert.ok(component.includes('if(!c||!beach||!allBeaches||status==="clean"||status==="_loading")return[]'),
  'Plan B recommendations must not rely on stale regional statuses (current only)')

// 6d. Forecast chart gated par current uniquement
assert.ok(component.includes('{c ? ('),
  'forecast chart must be gated by source freshness (current only)')
assert.ok(component.includes('c&&weeklyData&&<ForecastCred'),
  'forecast credibility panel must be gated by source freshness (current only)')

// 6e. Le statut obsolète est explicitement historique quand dated
assert.ok(component.includes('Dernier statut observé'),
  'dated status must be explicitly historical')

// 6e2. En daté (sans signalement terrain), le titre principal n'est PAS une
// recommandation : « À vérifier » comme en _loading, badge neutre, et la
// mention « pas une confirmation actuelle » s'applique aussi au daté.
assert.ok(component.includes('const datedNoTerrain=d&&!_terrainStatus'),
  'dated-without-terrain state must be named explicitly')
assert.ok(component.includes('status === "_loading" || datedNoTerrain'),
  'dated verdict headline must fall back to À vérifier, never a dated recommendation')
assert.ok((component.match(/status==="_loading"\|\|datedNoTerrain/g) || []).length >= 2,
  'badge and verdict suffix must treat dated like loading (no Vas-y badge, no current wording)')

// 6g. Recos hero/strip : verdict chiffré seulement sur observation actuelle
const heroStart = source.indexOf('function HeroReco')
const heroEnd = source.indexOf('\nfunction DailyRecoStrip', heroStart)
assert.ok(heroStart >= 0 && heroEnd > heroStart, 'HeroReco exists')
assert.ok(source.slice(heroStart, heroEnd).includes('satelliteVerdictFreshness(sargData).state!=="current"'),
  'HeroReco must not recommend on dated/stale/unknown observations')
const stripStart = source.indexOf('function DailyRecoStrip')
assert.ok(stripStart >= 0, 'DailyRecoStrip exists')
assert.ok(source.slice(stripStart, stripStart + 6000).includes('satelliteVerdictFreshness(sargData).state!=="current"'),
  'DailyRecoStrip must not recommend on dated/stale/unknown observations')
assert.ok(source.includes('satelliteVerdictFreshness } from "./lib/format-freshness.mjs"') || source.includes('satelliteVerdictFreshness,') || source.includes(', satelliteVerdictFreshness }'),
  'shared freshness predicate must be imported')

// 6f. data-testid présents
assert.match(component, /data-testid="beach-sheet-verdict"/)
assert.match(component, /data-testid="beach-sheet-score"/)
assert.match(component, /data-testid="beach-sheet-forecast-paused"/)

// 7. Tests unitaires sur les fonctions de fraîcheur
;(async () => {
  const { satelliteAgeHours, isSatelliteFresh12h } = await import('../../src/lib/format-freshness.mjs')
  const now = Date.parse('2026-10-30T10:30:00.000Z')
  const stalePayload = {
    erddapTimestamp: '2026-10-27T12:00:00Z',
    updatedAt: '2026-10-30T10:29:00Z'
  }

  assert.equal(satelliteAgeHours(stalePayload, now), 70.5,
    'the age must be computed from the old observation, not the recent republication')
  assert.equal(isSatelliteFresh12h(stalePayload, now), false,
    'a recent updatedAt must not make an old satellite observation fresh')
  assert.equal(isSatelliteFresh12h({ erddapTimestamp: new Date(now - 11 * 3600000).toISOString() }, now), true,
    'an observation younger than 12 hours may show a current decision')
  assert.equal(isSatelliteFresh12h({ erddapTimestamp: new Date(now - 12 * 3600000).toISOString() }, now), false,
    'the 12-hour boundary must fail closed for current decisions')
  assert.equal(satelliteAgeHours({ updatedAt: '2026-10-30T10:29:00Z' }, now), null,
    'updatedAt alone must leave observation freshness unknown')
  assert.equal(isSatelliteFresh12h({ updatedAt: '2026-10-30T10:29:00Z' }, now), false,
    'missing ERDDAP timestamp must fail closed')
  assert.equal(satelliteAgeHours({ erddapTimestamp: '2026-10-30T11:00:00Z' }, now), null,
    'a future observation timestamp must remain unknown')
  assert.equal(isSatelliteFresh12h({ erddapTimestamp: '2026-10-30T11:00:00Z' }, now), false,
    'a future timestamp must not be treated as fresh')

  console.log('BEACH_SHEET_SATELLITE_FRESHNESS_TESTS PASS')
})().catch(error => {
  console.error(error)
  process.exitCode = 1
})
