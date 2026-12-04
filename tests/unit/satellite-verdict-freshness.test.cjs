'use strict'

const assert = require('node:assert/strict')

/**
 * Tests unitaires pour satelliteVerdictFreshness — BUG-2026-015 (SG-CRO-AHA-002 P0).
 *
 * Vérifie les frontières temporelles :
 *   0 h   → current (verdict actuel)
 *   6 h   → current
 *   11 h 59 → current (juste avant le seuil)
 *   12 h  → dated (seuil atteint, plus de verdict actuel)
 *   12 h 01 → dated
 *   18 h  → dated
 *   23 h 59 → dated
 *   24 h  → dated (toujours < 36h)
 *   > 24 h (ex. 30 h) → dated
 *   36 h  → stale (historique uniquement, pas de verdict présenté comme actuel)
 *   > 36 h (ex. 48 h) → stale
 *   Données absentes → unknown
 *   Horodatage invalide → unknown
 *   Données futures → unknown
 *
 * Règle absolue : ne jamais présenter une donnée historique comme un verdict actuel.
 */

;(async () => {
  const { satelliteVerdictFreshness, isSatelliteFresh12h, satelliteAgeHours } =
    await import('../../src/lib/format-freshness.mjs')

  const now = Date.parse('2026-10-30T12:00:00.000Z')
  const failures = []

  function check(name, cond, detail) {
    if (!cond) {
      failures.push(`FAIL: ${name} — ${detail}`)
      console.error(`  FAIL: ${name} — ${detail}`)
    } else {
      console.log(`  ok: ${name}`)
    }
  }

  // ── Frontières temporelles ──
  const h = (hours) => new Date(now - hours * 3_600_000).toISOString()

  // 0 h — observation toute récente → current
  check('0h → current', satelliteVerdictFreshness({ erddapTimestamp: h(0) }, now).state === 'current', 'observation à 0h doit être current')

  // 6 h → current
  check('6h → current', satelliteVerdictFreshness({ erddapTimestamp: h(6) }, now).state === 'current', 'observation à 6h doit être current')

  // 11 h 59 → current (juste avant le seuil 12h)
  check('11h59 → current', satelliteVerdictFreshness({ erddapTimestamp: h(11 + 59 / 60) }, now).state === 'current', 'observation à 11h59 doit être current')

  // 12 h — seuil atteint → dated (plus de verdict actuel)
  const r12 = satelliteVerdictFreshness({ erddapTimestamp: h(12) }, now)
  check('12h → dated', r12.state === 'dated', `observation à 12h doit être dated, obtenu ${r12.state}`)
  check("12h → showVerdict=true (historique autorisé)", r12.showVerdict === true, "dated doit autoriser l'affichage du dernier statut connu")
  check('12h → showForecast=false (pas de prévision J+)', r12.showForecast === false, 'dated ne doit pas afficher de prévisions J+')

  // 12 h 01 → dated
  check('12h01 → dated', satelliteVerdictFreshness({ erddapTimestamp: h(12 + 1 / 60) }, now).state === 'dated', 'observation à 12h01 doit être dated')

  // 18 h → dated
  check('18h → dated', satelliteVerdictFreshness({ erddapTimestamp: h(18) }, now).state === 'dated', 'observation à 18h doit être dated')

  // 23 h 59 → dated
  check('23h59 → dated', satelliteVerdictFreshness({ erddapTimestamp: h(23 + 59 / 60) }, now).state === 'dated', 'observation à 23h59 doit être dated')

  // 24 h → dated (toujours < 36h)
  check('24h → dated', satelliteVerdictFreshness({ erddapTimestamp: h(24) }, now).state === 'dated', 'observation à 24h doit être dated')

  // 30 h → dated
  check('30h → dated', satelliteVerdictFreshness({ erddapTimestamp: h(30) }, now).state === 'dated', 'observation à 30h doit être dated')

  // 36 h → stale (historique uniquement)
  const r36 = satelliteVerdictFreshness({ erddapTimestamp: h(36) }, now)
  check('36h → stale', r36.state === 'stale', `observation à 36h doit être stale, obtenu ${r36.state}`)
  check('36h → showVerdict=false (pas de verdict présenté comme actuel)', r36.showVerdict === false, 'stale ne doit pas présenter de statut de plage comme actuel')
  check('36h → showForecast=false', r36.showForecast === false, 'stale ne doit pas afficher de prévisions')

  // 48 h → stale
  check('48h → stale', satelliteVerdictFreshness({ erddapTimestamp: h(48) }, now).state === 'stale', 'observation à 48h doit être stale')

  // ── Données absentes ──
  check('absent → unknown', satelliteVerdictFreshness({}, now).state === 'unknown', 'pas de timestamp doit être unknown')
  check('null timestamp → unknown', satelliteVerdictFreshness({ erddapTimestamp: null }, now).state === 'unknown', 'timestamp null doit être unknown')
  check('undefined timestamp → unknown', satelliteVerdictFreshness({ erddapTimestamp: undefined }, now).state === 'unknown', 'timestamp undefined doit être unknown')

  // ── Horodatage invalide ──
  check('invalid string → unknown', satelliteVerdictFreshness({ erddapTimestamp: 'not-a-date' }, now).state === 'unknown', 'chaîne invalide doit être unknown')
  check('empty string → unknown', satelliteVerdictFreshness({ erddapTimestamp: '' }, now).state === 'unknown', 'chaîne vide doit être unknown')

  // ── Données futures ──
  const future = new Date(now + 60_000).toISOString()
  check('future → unknown', satelliteVerdictFreshness({ erddapTimestamp: future }, now).state === 'unknown', 'timestamp futur doit être unknown')

  // ── isSatelliteFresh12h reste inchangé (contrat 12h préservé) ──
  check('isSatelliteFresh12h(0h) === true', isSatelliteFresh12h({ erddapTimestamp: h(0) }, now) === true, '0h doit être fresh')
  check('isSatelliteFresh12h(11h59) === true', isSatelliteFresh12h({ erddapTimestamp: h(11 + 59 / 60) }, now) === true, '11h59 doit être fresh')
  check('isSatelliteFresh12h(12h) === false', isSatelliteFresh12h({ erddapTimestamp: h(12) }, now) === false, '12h doit fail-closed')
  check('isSatelliteFresh12h(36h) === false', isSatelliteFresh12h({ erddapTimestamp: h(36) }, now) === false, '36h doit être non-fresh')

  // ── satelliteAgeHours cohérent ──
  check('satelliteAgeHours(18h) ≈ 18', Math.abs(satelliteAgeHours({ erddapTimestamp: h(18) }, now) - 18) < 0.01, 'âge à 18h doit être ≈ 18')

  // ── Résumé ──
  console.log('')
  if (failures.length > 0) {
    console.log(`SATELLITE_VERDICT_FRESHNESS: ${failures.length} ÉCHEC(S)`)
    failures.forEach((f) => console.error(f))
    process.exitCode = 1
  } else {
    console.log('SATELLITE_VERDICT_FRESHNESS: tous les tests passent')
  }
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
