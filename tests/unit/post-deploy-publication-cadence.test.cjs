'use strict';

// Contrat de régression du gate post-déploiement cadence-aware :
//  1. le SLA de 900 minutes n'est NI relevé NI masqué (le check garde son statut réel) ;
//  2. la cadence quotidienne de la source est jugée INDÉPENDAMMENT de l'âge ;
//  3. le marqueur public stale (2160 min) reste séparé et bloquant ;
//  4. une publication manquante, une donnée invalide ou une source invérifiable échoue
//     TOUJOURS (fail-closed) ;
//  5. une donnée ancienne n'est jamais certifiée « fraîche » : au mieux sa cause est
//     nommée STRUCTURAL_CADENCE, et seulement sous 36 h.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PDV = require('../../scripts/autopilot/post-deploy-verify.cjs');

const source = fs.readFileSync(path.join(__dirname, '../../scripts/autopilot/post-deploy-verify.cjs'), 'utf8');
let assertions = 0;
function check(condition, message) {
  assertions++;
  assert.ok(condition, message);
}

const NOW = Date.parse('2026-12-08T22:06:28.000Z');
const payload = (erddapTimestamp, extra = {}) => ({
  source: 'erddap-live',
  updatedAt: '2026-12-08T18:45:13.153Z',
  erddapTimestamp,
  ...extra,
});

// ── 1. SLA 900 min : strict, jamais relevé, jamais masqué ────────────────────
const structuralAge = PDV.checkSatelliteFreshness(payload('2026-12-07T12:00:00Z'), NOW);
check(structuralAge.status === 'FAILED', 'une observation de ~34 h ÉCHOUE toujours le SLA 900 min (jamais masqué par la cadence)');
check(structuralAge.ageMinutes === 2046, "l'âge réel de l'observation est rapporté (2046 min)");

// ── 2. Cadence indépendante ─────────────────────────────────────────────────
const onCadence = PDV.checkPublicationCadence(payload('2026-12-07T12:00:00Z'), NOW);
check(onCadence.status === 'VERIFIED', 'dernier libellé dû en ligne => cadence VERIFIED');
check(onCadence.cadence.status === 'ON_CADENCE' && onCadence.cadence.missedPublications === 0, 'ON_CADENCE avec 0 publication manquante');
check(onCadence.detail.includes('latestDueLabel=2026-12-07T12:00:00.000Z'), 'le libellé exigible est exposé dans le détail');

// Fenêtre d'atterrissage : avant la deadline 08:00Z, un âge > 900 min n'est pas une
// publication manquée (PENDING structurel, aucune alerte).
const landingNow = Date.parse('2026-12-08T03:30:00Z');
const pending = PDV.checkPublicationCadence(payload('2026-12-07T12:00:00Z'), landingNow);
check(pending.cadence.status === 'PENDING' && pending.status === 'VERIFIED', 'fenêtre d’atterrissage (PENDING) : structurel, aucune alerte avant 08:00Z');

// Publication manquée : deux libellés quotidiens absents.
const overdue = PDV.checkPublicationCadence(payload('2026-12-05T12:00:00Z'), NOW);
check(overdue.cadence.status === 'PUBLICATION_OVERDUE', 'deux libellés quotidiens manquants => PUBLICATION_OVERDUE');
check(overdue.status === 'FAILED', 'une publication attendue manquante ÉCHOUE');
check(overdue.cadence.missedPublications === 2, 'le nombre de publications manquées est compté');

// Source invérifiable / données invalides : fail-closed.
check(PDV.checkPublicationCadence({ source: 'reference', updatedAt: '2026-12-08T00:00:00Z' }, NOW).status === 'FAILED', 'une source non satellite live ne peut pas revendiquer une cadence');
check(PDV.checkPublicationCadence(payload(null), NOW).status === 'FAILED', 'timestamp manquant => échec');
check(PDV.checkPublicationCadence(payload('not-a-date'), NOW).status === 'FAILED', 'timestamp invalide => échec');
check(PDV.checkPublicationCadence(payload('2026-12-09T12:00:00Z'), NOW).status === 'FAILED', 'timestamp futur => échec');
check(PDV.checkPublicationCadence(null, NOW).status === 'FAILED', 'payload absent => échec');

// ── 3. Seuil public stale 2160 min : séparé et bloquant ─────────────────────
check(PDV.checkPublicStale(payload('2026-12-07T12:00:00Z'), NOW).status === 'VERIFIED', '< 36 h : marqueur public non dépassé');
const publiclyStale = PDV.checkPublicStale(payload('2026-12-07T05:00:00Z'), NOW); // 41 h 06
check(publiclyStale.status === 'FAILED', '>= 36 h : donnée publiquement périmée => FAILED');

// ── 4. Cause du dépassement 900 min ─────────────────────────────────────────
const staleOk = PDV.checkPublicStale(payload('2026-12-07T12:00:00Z'), NOW);
check(PDV.satelliteCause(structuralAge, onCadence, staleOk) === 'STRUCTURAL_CADENCE', 'âge overnight + dernier libellé en ligne => STRUCTURAL_CADENCE');
check(PDV.satelliteCause(structuralAge, overdue, staleOk) === 'PUBLICATION_OVERDUE', 'publication manquée => PUBLICATION_OVERDUE');
check(PDV.satelliteCause(structuralAge, onCadence, publiclyStale) === 'UNVERIFIED_CAUSE', 'une donnée publiquement périmée ne reçoit JAMAIS d’excuse structurelle');
check(PDV.satelliteCause(PDV.checkSatelliteFreshness(payload('2026-12-08T10:00:00Z'), NOW), onCadence, staleOk) === null, 'sous 900 min : aucune cause à nommer');

// ── 5. Verdict de domaine ───────────────────────────────────────────────────
const checks = (satellite, cadence, pub) => ({
  satellite_freshness: { status: satellite },
  publication_cadence: { status: cadence },
  public_stale: { status: pub },
});
check(PDV.classifyDomainStage(checks('FAILED', 'VERIFIED', 'VERIFIED'), 'STRUCTURAL_CADENCE') === 'PRODUCTION_VERIFIED', 'un dépassement 900 min structurel ne bloque pas');
check(PDV.classifyDomainStage(checks('FAILED', 'FAILED', 'VERIFIED'), 'PUBLICATION_OVERDUE') === 'FAILED', 'une publication manquée bloque');
check(PDV.classifyDomainStage(checks('FAILED', 'FAILED', 'FAILED'), 'UNVERIFIED_CAUSE') === 'FAILED', 'une cadence invérifiable bloque');
check(PDV.classifyDomainStage(checks('FAILED', 'VERIFIED', 'FAILED'), 'UNVERIFIED_CAUSE') === 'FAILED', 'une donnée publiquement périmée bloque même si la cadence est OK');
check(PDV.classifyDomainStage({ ...checks('FAILED', 'VERIFIED', 'VERIFIED'), payment_api: { status: 'FAILED' } }, 'STRUCTURAL_CADENCE') === 'FAILED', 'tout autre check en échec bloque toujours');
check(PDV.classifyDomainStage(checks('FAILED', 'VERIFIED', 'VERIFIED'), null) === 'FAILED', 'sans cause structurelle, le dépassement 900 min bloque');

// ── 6. Câblage dans la porte par domaine ────────────────────────────────────
check(source.includes("set('publication_cadence'"), 'le contrôle de cadence est câblé dans la porte par domaine');
check(source.includes("set('public_stale'"), 'le seuil public stale est câblé dans la porte par domaine');
check(source.includes('sla900: { limitMinutes: OPERATIONAL_SLA_MINUTES, exceeded: satelliteCheck.status'), 'le rapport conserve explicitement le SLA 900 min séparé');

console.log(`POST_DEPLOY_PUBLICATION_CADENCE_TESTS PASS (${assertions} assertions)`);
