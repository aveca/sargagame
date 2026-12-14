#!/usr/bin/env node
'use strict'

/**
 * arrival-backtest-calibration-lock.test.cjs - SARG-ARRIVAL-BACKTEST-20261215-01
 *
 * MESURE (rapport #1807 + backtest-arrival.cjs) : en saison calme, les alertes
 * d'ARRIVÉE prévues à confiance 0-39 étaient justes ~0-4 % du temps ; les
 * volumes enrichis (bancs + vent par snapshot, #1808) sont encore nuls → aucune
 * recalibration n'est prouvée.
 *
 * CONTRAT : tant qu'aucune preuve ne justifie une recalibration, les seuils
 * publics et la calibration mesurée ne bougent pas en silence. Ce verrou les
 * pinne à leur valeur mesurée/documentée. Le changer = une décision explicite,
 * avec preuve dans la PR.
 *
 * MUTATION : déplacer un seuil (36h/900min/40) ou la fenêtre du backtest fait
 * échouer ce fichier.
 */

const assert = require('node:assert/strict')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const ROOT = path.join(__dirname, '..', '..')

let n = 0
function t(cond, label) {
  n++
  assert.ok(cond, label)
  console.log('OK  ' + label)
}

async function main() {
  // 1. Seuils publics de fraîcheur : source unique scripts/lib/satellite-freshness.cjs.
  const { SAT_STALE_HOURS, OPERATIONAL_SLA_MINUTES, satelliteFreshness, operationalSatelliteFreshness } =
    require('../../scripts/lib/satellite-freshness.cjs')
  t(SAT_STALE_HOURS === 36, 'seuil public stale = 36 h (2160 min)')
  t(OPERATIONAL_SLA_MINUTES === 900, 'SLA opérationnel = 900 min')
  const now = Date.parse('2026-12-15T12:00:00Z')
  t(satelliteFreshness(now - 36 * 3600 * 1000 + 1, now).stale === false, '35 h 59 → PAS stale')
  t(satelliteFreshness(now - 36 * 3600 * 1000, now).stale === true, '36 h pile → stale (frontière >=)')
  const payload = (ageMin) => ({ source: 'erddap-live', erddapTimestamp: now - ageMin * 60000 })
  t(operationalSatelliteFreshness(payload(900), now).fresh === true, '900 min pile → frais (frontière <=)')
  t(operationalSatelliteFreshness(payload(901), now).fresh === false, '901 min → hors SLA')

  // 2. Seuil d'incertitude des alertes : mesuré 0 % de justesse sous 40.
  const { LOW_CONFIDENCE_ALERT_THRESHOLD } = await import('../../src/lib/forecast-alert-honesty.mjs')
  t(LOW_CONFIDENCE_ALERT_THRESHOLD === 40, 'alerte à confiance < 40 = incertaine (mesure 0 %)')

  // 3. Instrument de mesure : fenêtre et tolérance du backtest d'arrivée.
  const { HORIZON_DAYS, MATCH_TOLERANCE_DAYS, MIN_EPISODES_FOR_SIGNAL } =
    require('../../scripts/automation/backtest-arrival.cjs')
  t(HORIZON_DAYS === 6, 'horizon d\'arrivée = J+1..J+6')
  t(MATCH_TOLERANCE_DAYS === 1, 'tolérance de date = ±1 jour')
  t(MIN_EPISODES_FOR_SIGNAL === 30, 'règle de pouce : 30 épisodes réels avant toute calibration')

  // 4. L'instrument lui-même reste vert (classification, bornes, strates).
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/automation/backtest-arrival.cjs'), '--selftest'], { stdio: 'pipe' })
  t(true, 'backtest-arrival --selftest passe (invariants de mesure)')

  console.log(`\n${n} verrous OK`)
}

main().catch(e => { console.error(e); process.exit(1) })
