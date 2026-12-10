'use strict';

// Contrat de la lib de cadence de publication (source unique partagée par le
// Sentinel, la probe ERDDAP, le post-deploy et le brief matinal).
//
// Verrouille :
//  1. les constantes de la cadence prouvée de NOAA AOML (1 composite/jour
//     libellé 12:00Z, deadline 08:00Z) — aucun SLA n'est touché ici ;
//  2. la frontière exacte 08:00Z et les états ON_CADENCE / PENDING ;
//  3. le comptage d'une ou plusieurs publications quotidiennes manquées ;
//  4. la RÉGRESSION d'un fail-open prouvé : dans la fenêtre d'atterrissage
//     (00:00–08:00Z), une observation de plusieurs jours était classée PENDING
//     et donc excusée STRUCTURAL_CADENCE par le Sentinel, 8 h par jour ;
//  5. le fail-closed sur horodatage absent/invalide/futur ou horloge invalide.

const assert = require('node:assert/strict');
const {
  PUBLICATION_LABEL_HOUR_UTC,
  PUBLICATION_DEADLINE_MINUTES,
  STRUCTURAL_CADENCE_STATUSES,
  isStructuralCadence,
  evaluatePublicationCadence,
} = require('../../scripts/lib/publication-cadence.cjs');

let assertions = 0;
function check(condition, message) {
  assertions++;
  assert.ok(condition, message);
}
const at = (iso) => Date.parse(iso);
const evalAt = (timestamp, nowIso) => evaluatePublicationCadence(timestamp, at(nowIso));

// ── 1. Constantes : cadence de la source, pas un SLA ───────────────────────
check(PUBLICATION_LABEL_HOUR_UTC === 12, 'les libellés d’observation sont à 12:00Z');
check(PUBLICATION_DEADLINE_MINUTES === 1200, 'la publication quotidienne est due à libellé + 20 h (08:00Z)');
check(
  JSON.stringify(STRUCTURAL_CADENCE_STATUSES) === JSON.stringify(['ON_CADENCE', 'PENDING']),
  'seuls ON_CADENCE et PENDING sont structurels',
);
check(isStructuralCadence('ON_CADENCE') && isStructuralCadence('PENDING'), 'ON_CADENCE/PENDING sont structurels');
check(
  !isStructuralCadence('PUBLICATION_OVERDUE') && !isStructuralCadence('UNKNOWN') && !isStructuralCadence(null),
  'PUBLICATION_OVERDUE/UNKNOWN/null ne sont jamais structurels',
);

// ── 2. Frontière exacte 08:00Z ──────────────────────────────────────────────
const label = '2026-11-30T12:00:00Z';
check(evalAt(label, '2026-12-01T05:00:00Z').status === 'PENDING', '05:00Z : fenêtre d’atterrissage, PENDING');
check(evalAt(label, '2026-12-01T07:59:00Z').status === 'PENDING', '07:59Z : encore PENDING');
check(evalAt(label, '2026-12-01T08:00:00Z').status === 'ON_CADENCE', '08:00Z exact : la deadline est passée, ON_CADENCE');
check(evalAt(label, '2026-12-01T08:30:00Z').status === 'ON_CADENCE', '08:30Z : ON_CADENCE');
const onCadence = evalAt(label, '2026-12-01T09:00:00Z');
check(onCadence.status === 'ON_CADENCE' && onCadence.missedPublications === 0, '09:00Z : ON_CADENCE, 0 manquée');
check(onCadence.latestDueLabel === '2026-11-30T12:00:00.000Z', 'le libellé exigible est exposé');

// ── 3. Publication en avance et publications manquées ──────────────────────
check(
  evalAt('2026-12-01T12:00:00Z', '2026-12-01T13:00:00Z').status === 'ON_CADENCE',
  'une publication plus fraîche que le libellé dû n’est pas une alerte',
);

const oneMissed = evalAt('2026-11-30T12:00:00Z', '2026-12-02T09:00:00Z');
check(oneMissed.status === 'PUBLICATION_OVERDUE', 'un libellé quotidien manquant => PUBLICATION_OVERDUE');
check(oneMissed.missedPublications === 1, 'une publication manquée comptée');
check(oneMissed.minutesPastDeadline === 1500, 'le diagnostic de retard reste 1500 min (25 h)');
check(oneMissed.latestDueLabel === '2026-12-01T12:00:00.000Z', 'le dernier libellé dû est la veille');
check(
  evalAt('2026-11-29T12:00:00Z', '2026-12-02T09:00:00Z').missedPublications === 2,
  'deux publications manquées comptées',
);
check(!isStructuralCadence(oneMissed.status), 'PUBLICATION_OVERDUE n’est jamais structurel');

// ── 4. RÉGRESSION : fenêtre d'atterrissage 03:00Z + trou de plusieurs jours ─
// Ancien comportement (défaut) : la boucle ne regardait que deux candidats,
// donc à 03:00Z aucun libellé n'était « dû », même avec une observation de
// 5 jours => PENDING => STRUCTURAL_CADENCE => domaine sain dans le Sentinel.
const windowNow = '2026-12-01T03:00:00Z';
const gap = evalAt('2026-11-26T12:00:00Z', windowNow);
check(gap.status === 'PUBLICATION_OVERDUE', 'un trou de plusieurs jours n’est JAMAIS PENDING dans la fenêtre');
check(gap.missedPublications === 3, 'le trou est compté contre le dernier libellé réellement dû (avant-hier)');
check(gap.latestDueLabel === '2026-11-29T12:00:00.000Z', 'à 03:00Z le dernier libellé dû est celui d’avant-hier');
check(!isStructuralCadence(gap.status), 'un trou de plusieurs jours n’est jamais structurel');

// Dans la même fenêtre, le retard structurel d’un libellé reste PENDING.
const windowPrev = evalAt('2026-11-30T12:00:00Z', windowNow);
check(windowPrev.status === 'PENDING', 'la veille (pas encore due) reste PENDING');
check(windowPrev.latestDueLabel === '2026-11-29T12:00:00.000Z', 'PENDING expose quand même le dernier libellé dû');
check(evalAt('2026-11-29T12:00:00Z', windowNow).status === 'PENDING', 'exactement le dernier libellé dû reste PENDING');
check(
  evalAt('2026-11-28T12:00:00Z', windowNow).status === 'PUBLICATION_OVERDUE',
  'un jour de plus manquant devient PUBLICATION_OVERDUE même dans la fenêtre',
);

// ── 5. Fail-closed ─────────────────────────────────────────────────────────
const unknown = (timestamp, now) => evaluatePublicationCadence(timestamp, now);
check(unknown(null, at('2026-12-01T09:00:00Z')).status === 'UNKNOWN', 'horodatage absent => UNKNOWN');
check(unknown(undefined, at('2026-12-01T09:00:00Z')).status === 'UNKNOWN', 'horodatage undefined => UNKNOWN');
check(unknown('not-a-date', at('2026-12-01T09:00:00Z')).status === 'UNKNOWN', 'horodatage invalide => UNKNOWN');
check(
  unknown('2026-12-02T12:00:00Z', at('2026-12-01T09:00:00Z')).reason === 'invalid-clock-or-future-timestamp',
  'horodatage futur => UNKNOWN fail-closed',
);
check(unknown(label, Number.NaN).status === 'UNKNOWN', 'horloge invalide => UNKNOWN');

console.log(`PUBLICATION_CADENCE_TESTS PASS (${assertions} assertions)`);
