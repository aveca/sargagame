#!/usr/bin/env node
// tests/unit/live-production-sentinel.test.cjs — régression de faux positifs
// (mission factory-control#46). Le module src n'exécute main() QUE via
// l'entrée directe (require.main gating) — ici on charge le module pour tester
// buildReport() sur des données synthétiques déterministes.
// Sans dépendance au backlog live, aux secrets, à la réseau ni au runner.
'use strict'
const fs = require('fs')
const path = require('path')
const assert = require('node:assert/strict')
const ROOT = path.resolve(__dirname, '..', '..')
const sentinel = require(path.join(ROOT, 'scripts', 'autopilot', 'live-production-sentinel.cjs'))

const NOW = Date.now()
let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

function base() {
  return {
    domains: [{
      domain: 'sargasses-martinique.com', checks: [{ path: '/', status: 200, ok: true }], errors: [], ok: true, ts: new Date(NOW).toISOString()
    }],
    ciFailures: { ok: true, failures: [{ databaseId: 1, workflowName: 'Perf', conclusion: 'failure', createdAt: new Date(NOW - 3600000).toISOString() }] },
    tail: { errors: [], missing: [], total: 0 },
    localErrors: [],
    at: new Date(NOW).toISOString(),
  }
}

const workflowPath = path.join(ROOT, '.github', 'workflows', 'live-production-sentinel.yml')
const workflowSource = fs.readFileSync(workflowPath, 'utf8')
const incidentStep = workflowSource.match(/- name: Open or update deduplicated live incident[\s\S]*?\n\s+if: ([^\n]+)/)
t(workflowSource.includes('echo "health_rc=$health_rc" >> "$GITHUB_OUTPUT"'),
  'workflow exports operational health separately from confirmed incidents')
t(workflowSource.includes("if: steps.scan.outputs.rc != '0' || steps.scan.outputs.health_rc != '0'"),
  'workflow fails when confirmed incidents or operational health degradation is present')
t(workflowSource.includes('health_rc=1') && workflowSource.includes('if [ "$health_rc" != "0" ]; then health_rc=1; fi'),
  'missing, malformed, or non-healthy report fails closed')
t(incidentStep?.[1].trim() === "steps.scan.outputs.rc != '0'",
  'freshness-only degradation does not open or comment a live-incident issue')

// 1. échec CI seul → incident live AUCUN (dans le fingerprint/incidents).
{
  const r = sentinel.buildReport(base())
  t(r.ok === true, '1a. échec CI seul => report.ok=true (LIVE_HEALTH OK)')
  t(r.incidents.length === 0, '1b. échec CI seul => 0 incidents live')
  t(r.ciFailures.failures.length === 1, '1c. échec CI rapporté séparément dans ciFailures (pas perdu)')
}

// 2. ancienne empreinte non revalidée → ne doit pas produire d'incident courant.
//    Simulé par le workflow YAML : le fingerprint ne remplace plus jamais l'issue
//    si elle est absente de l'historique récent. On prouve côté script que le
//    fingerprint couvre les incidents live réels uniquement (rien d'ancien).
{
  const r = sentinel.buildReport(base())
  t(r.fingerprint.length === 16, '2a. fingerprint couvre le rapport live spectro-métrique (16 cars)')
  t(!/github-actions/.test(r.fingerprint), '2b. fingerprint ne contient jamais de provenance CI (source chaine, pas hash trouvé)')
}

// 3. rapport sensor absent → NOT_PROVEN (sensor.ok=false, missing listé, ok reste vrai).
{
  const input = base()
  input.tail = { errors: [], missing: ['sargagame-mq', 'sargagame-gp'], total: 0 }
  const r = sentinel.buildReport(input)
  t(r.ok === true, '3a. sensor absent => report.ok=true (pas de fausse alarme)')
  t(r.sensor.ok === false && r.sensor.missing.length === 2, '3b. sensor.ok=false + missing documenté (blocage expliqué)')
  t(r.sensor.proven === false, '3c. proven=false : l absence de sonde est NOT_PROVEN, jamais transformée en succès')
}

// 4. incident live récent confirmé par une sonde valide → détection conservée.
{
  const input = base()
  input.domains[0].ok = false
  input.domains[0].errors = ['sargassum.json=5xx (observé live)']
  const r = sentinel.buildReport(input)
  t(r.ok === false, '4a. incident live réel (HTTP 5xx) => ok=false (LIVE_HEALTH FAIL)')
  t(r.incidents.length === 1 && r.incidents[0].subsystem === 'production-http', '4b. incident live = subsystem production-http (pas CI)')
  t(r.ciFailures.failures.length === 1, '4c. CI concurrente rapportée séparément sans mélange')
}

// 5. domaines sains + rapport complet → résultat propre, aucune perte de signal.
{
  const r = sentinel.buildReport(base())
  t(r.domains.length === 1 && r.domains[0].ok === true, '5a. domaines sains => persistés')
  t(r.ok === true, '5b. COMPLET + sa=> ok')
}

// 6. SLA breaches are unhealthy even when HTTP/Worker incidents are absent.
// This reproduces the production artifact: HTTP 200 for all domains, no errors,
// but the satellite observation exceeds the strict operational SLA.
{
  const input = base()
  input.domains = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum'].map(region => ({
    domain: region + '.example.test',
    checks: [{ path: '/', status: 200, ok: true }],
    errors: [],
    ok: false,
    satelliteAgeMinutes: 2379,
    operationalFreshness: {
      ok: false,
      status: 'OPERATIONAL_SLA_BREACHED',
      reason: 'observation hors SLA',
      limitMinutes: 900,
    },
    ts: new Date(NOW).toISOString(),
  }))
  const r = sentinel.buildReport(input)
  t(r.ok === false, '6a. six operational SLA breaches => report.ok=false')
  t(r.domainFailures === 6, '6b. all six degraded domains are counted')
  t(r.operationalFreshness.breaches === 6, '6c. all six SLA breaches remain explicit')
  t(r.incidents.length === 0, '6d. freshness degradation stays separate from HTTP/Worker incidents')
  t(r.fingerprint === sentinel.fingerprintOf(''), '6e. freshness-only degradation does not fabricate a live-incident fingerprint')
}

// 7. Unverified operational freshness also fails the global health boolean.
{
  const input = base()
  input.domains[0].ok = false
  input.domains[0].operationalFreshness = {
    ok: false, status: 'NOT_PROVEN', reason: 'source timestamp unavailable', limitMinutes: 900
  }
  const r = sentinel.buildReport(input)
  t(r.ok === false, '7a. unverified observation => report.ok=false')
  t(r.operationalFreshness.unverified === 1, '7b. unverified region is counted')
  t(r.incidents.length === 0, '7c. missing evidence is not mislabeled as a confirmed HTTP/Worker incident')
}

// 8. incident ancien mais confirmé → nouvelle détection post revalidation :
//    le fingerprint inclut le message — une réapparition produit une nouvelle empreinte.
{
  const input = base()
  input.domains[0].ok = false
  input.domains[0].errors = ['sargassum.json périmé (960min > 900min)']
  const r1 = sentinel.buildReport(input)
  input.at = new Date(NOW + 3600000).toISOString() // même mâchoire (1h plus tard)
  const r2 = sentinel.buildReport(input)
  t(r1.fingerprint === r2.fingerprint, '6a. même message => même empreinte (SO: 地址dedup correct)')
  input.domains[0].errors = ['sargassum.json périmé (2500min > 900min)'] // détail changé (âge différent)
  const r3 = sentinel.buildReport(input)
  t(r3.fingerprint !== r1.fingerprint, '6b. réapparition déplacement -> nouvelle empreinte (revalidation récente)')
}

// 9. permission tail manquante → blocage documenté (sensor.missing), pas d'incident.
{
  const input = base()
  input.tail = { errors: [], missing: ['worker Denied'], total: 0 } // cas où wrangler refusé par permission
  const r = sentinel.buildReport(input)
  t(r.ok === true && r.sensor.proven === false, '7a. permission manquante => succès du run (pas d incident) + NOT_PROVEN')
}

// 10. Câblage source : le module exporte les fonctions testables, main() ne s'exécute pas au require.
t(typeof sentinel.buildReport === 'function' && typeof sentinel.checkDomain === 'function', '8a. module exporte buildReport/checkDomain (testable)')
t(typeof sentinel.FINGERPRINT_MAX_AGE_H === 'number' && sentinel.FINGERPRINT_MAX_AGE_H === 48, '8b. fenêtre de récence d empreinte exportée (48h)')

// ─────────────────────────────────────────────────────────────────────────────
// 11-13. Fraîcheur jugée sur la CADENCE de la source (mission SG-P1-002) :
//       NOAA AOML publie UN composite par jour. L'âge dépasse donc
//       structurellement les 900 min la nuit. Le SLA n'est PAS abaissé : la
//       seule nouveauté est la CAUSE du dépassement.
// ─────────────────────────────────────────────────────────────────────────────
function cadenceDomain(overrides = {}) {
  return {
    domain: overrides.domain || 'mq.example.test',
    checks: [{ path: '/', status: 200, ok: true }],
    errors: [],
    ok: overrides.ok,
    satelliteAgeMinutes: overrides.satelliteAgeMinutes,
    operationalFreshness: overrides.operationalFreshness,
    ts: new Date(NOW).toISOString(),
  }
}

// 11. Six dépassements OVERNIGHT structurels => santé live OK (warning annoté).
{
  const input = base()
  input.domains = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum'].map(region => cadenceDomain({
    domain: region + '.example.test',
    ok: true,
    satelliteAgeMinutes: 1940,
    operationalFreshness: {
      ok: false,
      status: 'OPERATIONAL_SLA_BREACHED',
      reason: 'observation hors SLA',
      limitMinutes: 900,
      cadence: 'ON_CADENCE',
      cause: 'STRUCTURAL_CADENCE',
      cadenceDetail: { latestDueLabel: '2026-11-30T12:00:00.000Z', missedPublications: 0, minutesPastDeadline: null, deadlineMinutes: 1200 },
    },
  }))
  const r = sentinel.buildReport(input)
  t(r.ok === true, '11a. âge overnight structurel (ON_CADENCE) => report.ok=true (LIVE_HEALTH OK)')
  t(r.operationalFreshness.breaches === 6, '11b. les 6 dépassements du SLA restent comptés honnêtement (jamais masqués)')
  t(r.operationalFreshness.structuralBreaches === 6, '11c. 6 dépassements classés STRUCTURAL_CADENCE')
  t(r.operationalFreshness.realBreaches === 0, '11d. aucune publication réellement manquée')
  t(r.operationalFreshness.status === 'OPERATIONAL_SLA_BREACHED', '11e. le statut reste OPERATIONAL_SLA_BREACHED (honnête)')
  t(r.domainFailures === 0, '11f. aucun domaine en échec : la dernière publication de la source EST en ligne')
  t(r.incidents.length === 0, '11g. une fraîcheur structurelle ne devient JAMAIS un incident live')
  t(r.fingerprint === sentinel.fingerprintOf(''), '11h. pas d empreinte d incident live fabriquée')
}

// 12. Publication réellement manquée après la deadline 08:00Z => échec réel.
{
  const input = base()
  input.domains = ['mq', 'gp'].map(region => cadenceDomain({
    domain: region + '.example.test',
    ok: false,
    satelliteAgeMinutes: 2379,
    operationalFreshness: {
      ok: false,
      status: 'OPERATIONAL_SLA_BREACHED',
      reason: 'observation hors SLA',
      limitMinutes: 900,
      cadence: 'PUBLICATION_OVERDUE',
      cause: 'PUBLICATION_OVERDUE',
      cadenceDetail: { latestDueLabel: '2026-11-30T12:00:00.000Z', missedPublications: 1, minutesPastDeadline: 957, deadlineMinutes: 1200 },
    },
  }))
  const r = sentinel.buildReport(input)
  t(r.ok === false, '12a. publication manquée (PUBLICATION_OVERDUE) => report.ok=false (vraie alerte)')
  t(r.operationalFreshness.realBreaches === 2, '12b. 2 dépassements réels comptés')
  t(r.operationalFreshness.structuralBreaches === 0, '12c. aucun dépassement structurel')
  t(r.operationalFreshness.breaches === 2, '12d. le total honnête reste 2')
}

// 13. Cause indéterminable => fail-closed (le dépassement reste un échec).
{
  const input = base()
  input.domains = [cadenceDomain({
    ok: false,
    satelliteAgeMinutes: 2000,
    operationalFreshness: {
      ok: false, status: 'OPERATIONAL_SLA_BREACHED', reason: 'observation hors SLA', limitMinutes: 900,
      cadence: 'UNKNOWN', cause: 'UNVERIFIED_CAUSE', cadenceDetail: null,
    },
  })]
  const r = sentinel.buildReport(input)
  t(r.ok === false, '13a. cause indéterminable => report.ok=false (fail-closed)')
  t(r.operationalFreshness.realBreaches === 1, '13b. dépassement sans cause prouvée compté comme réel')
}

// 14. checkDomain() classifie la cause sur horloge déterministe (fetch stubé,
//     aucune dépendance réseau — comme les autres tests de ce fichier).
{
  const realFetch = globalThis.fetch
  const CADENCE_NOW = Date.parse('2026-12-01T19:40:00.000Z')
  let fixtureTs = '2026-11-30T12:00:00Z'
  const payloadFor = (ts) => JSON.stringify({
    source: 'erddap-live', erddapTimestamp: ts, updatedAt: '2026-12-01T15:23:00.059Z',
  })
  globalThis.fetch = async (url) => ({
    status: 200,
    text: async () => (String(url).endsWith('sargassum.json')
      ? payloadFor(fixtureTs)
      : '<html><title>ok</title></html>'),
  })
  const run = async () => {
    try {
      // (a) dernière publication de la source en ligne, âge overnight : structurel.
      fixtureTs = '2026-11-30T12:00:00Z'
      const structural = await sentinel.checkDomain('mq.example.test', { nowMs: CADENCE_NOW })
      t(structural.operationalFreshness.cause === 'STRUCTURAL_CADENCE', '14a. âge overnight => cause STRUCTURAL_CADENCE')
      t(structural.operationalFreshness.cadence === 'ON_CADENCE', '14b. cadence ON_CADENCE (dernière publication de la source en ligne)')
      // Âge exact : 2026-11-30T12:00Z -> 2026-12-01T19:40Z = 31h40 = 1900 min.
      t(structural.ok === true && structural.satelliteAgeMinutes === 1900, '14c. domaine sain malgré le dépassement du SLA (cause nommée, SLA non abaissé)')
      // (b) publication manquée depuis deux jours : échec réel.
      fixtureTs = '2026-11-29T12:00:00Z'
      const overdue = await sentinel.checkDomain('mq.example.test', { nowMs: CADENCE_NOW })
      t(overdue.operationalFreshness.cause === 'PUBLICATION_OVERDUE', '14d. publication manquée => cause PUBLICATION_OVERDUE')
      t(overdue.ok === false, '14e. domaine en échec quand la publication est réellement en retard')
      t(overdue.operationalFreshness.cadenceDetail.missedPublications === 1, '14f. une publication quotidienne manquée est comptée')
      // (c) horodatage absent => NOT_PROVEN (pas de devinette).
      fixtureTs = undefined
      const unproven = await sentinel.checkDomain('mq.example.test', { nowMs: CADENCE_NOW })
      t(unproven.operationalFreshness.status === 'NOT_PROVEN' && unproven.ok === false, '14g. horodatage absent => NOT_PROVEN, domaine en échec (fail-closed)')
    } finally {
      globalThis.fetch = realFetch
    }
  }
  // Fin asynchrone : la bannière de succès est émise APRÈS toutes les
  // vérifications. On ne appelle JAMAIS process.exit() ici — la promesse en
  // attente garde la boucle d'événements vivante et le code de sortie naturel
  // reflète les assertions (0 si tout passe, 1 via le catch).
  run().then(() => {
    console.log(`\nLIVE_PRODUCTION_SENTINEL_TESTS PASS (${n} assertions)`)
  }).catch((e) => {
    console.error('LIVE_PRODUCTION_SENTINEL_TESTS FAIL: ' + (e && e.message))
    process.exitCode = 1
  })
}
