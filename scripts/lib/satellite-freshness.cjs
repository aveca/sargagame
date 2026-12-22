'use strict';

// Shared freshness contract for static satellite payloads.
// The observation timestamp (not updatedAt) is authoritative.
const SAT_STALE_HOURS = 36;
const OPERATIONAL_SLA_MINUTES = 900;
// Seuil de suspension PUBLIC 36 h (décision fondateur 2026-12-21) : verdict +
// prévision affichés DATÉS jusqu'à 36 h, suspendus seulement au-delà. Distinct
// du SLA opérationnel pipeline (900 min) ci-dessus.
const PUBLIC_SHOWABLE_MINUTES = 36 * 60;
// Fenêtre publique DATÉE 12–36 h : <12 h = courant/en direct, 12–36 h =
// verdict daté (date/âge réels visibles, jamais « non actualisée » en cadence
// normale), >=36 h = suspension honnête. Le SLA opérationnel 900 min reste un
// gate pipeline interne : il ne doit JAMAIS piloter un libellé public
// (incident 2026-12-21 23:28 -04 : « non actualisée » à 15 h 28 d'âge).
const PUBLIC_DATED_FROM_MINUTES = 12 * 60;

const { evaluatePublicationCadence } = require('./publication-cadence.cjs');

function satelliteFreshness(erddapTimestamp, now = Date.now()) {
  const timestamp = typeof erddapTimestamp === 'number'
    ? erddapTimestamp
    : Date.parse(String(erddapTimestamp ?? ''));

  // Fail closed: missing, invalid, future, or invalid-clock timestamps cannot prove
  // freshness. Keep age unknown, but mark the payload stale/unverified so callers
  // that only inspect the boolean never mistake an unverifiable observation as fresh.
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(now) || timestamp > now) {
    return { dataAgeMinutes: null, stale: true };
  }

  const ageMs = now - timestamp;
  const dataAgeMinutes = Math.round(ageMs / 60_000);
  // PUBLIC_STALE_MINUTES = SAT_STALE_HOURS * 60 = 2160 min (36h). Ce seuil
  // publie le metadonnee stale honnete : une observation ancienne (>=36h) est
  // marquee stale, mais rien n'est invente ni republie.
  // OPERATIONAL_SLA_MINUTES (900) reste le gate strict de publication, verifie
  // par operationalSatelliteFreshness et checkSatelliteFreshness : il ne sert
  // PAS a la marque stale publique.
  const PUBLIC_STALE_MINUTES = SAT_STALE_HOURS * 60;
  return {
    dataAgeMinutes,
    stale: ageMs >= PUBLIC_STALE_MINUTES * 60 * 1000,
  };
}

function refreshSatellitePayload(payload, now = Date.now()) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.source !== 'erddap-live') {
    return payload;
  }

  const freshness = satelliteFreshness(payload.erddapTimestamp, now);
  payload.dataAgeMinutes = freshness.dataAgeMinutes;
  payload.stale = freshness.stale;
  return payload;
}

/**
 * Validate a live ERDDAP observation for customer-facing scheduled briefs.
 * This operational gate is stricter than the 36h public stale marker.
 * Cached dataAgeMinutes, stale, and updatedAt are deliberately ignored.
 */
function operationalSatelliteFreshness(payload, now = Date.now()) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.source !== 'erddap-live') {
    return { fresh: false, ageMinutes: null, reason: 'non-live-source', cadence: null };
  }

  const timestamp = typeof payload.erddapTimestamp === 'number'
    ? payload.erddapTimestamp
    : Date.parse(String(payload.erddapTimestamp ?? ''));

  if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(now) || timestamp > now) {
    return {
      fresh: false,
      ageMinutes: null,
      reason: payload.erddapTimestamp == null
        ? 'missing-observation-timestamp'
        : 'invalid-or-future-observation-timestamp',
      cadence: null,
    };
  }

  const ageMs = now - timestamp;
  const ageMinutes = Math.floor(ageMs / 60_000);
  // Gate operationnel strict a 900 min : décision sur l'âge EXACT en ms
  // (<= 900 min = frais, > 900 min = hors SLA) — frontiere canonique unique,
  // partagee par checkSatelliteFreshness (post-deploy) ; jamais sur un âge
  // arrondi en minutes (899min30s et 900min exact sont frais).
  const fresh = ageMs <= OPERATIONAL_SLA_MINUTES * 60_000;
  // Cadence de la source : ON_CADENCE / PENDING (structurel, fenêtre d'attente
  // ou dernière publication prouvée) / PUBLICATION_OVERDUE (au moins une
  // publication quotidienne manquante) / UNKNOWN (jamais ici : timestamp déjà
  // validé ci-dessus). Permet aux appelants de distinguer un âge hors SLA dû au
  // rythme 1x/jour de la source d'un véritable retard de publication — sans
  // modifier le booleen `fresh` ni le SLA 900 min.
  const cadence = evaluatePublicationCadence(timestamp, now).status;

  return {
    fresh,
    ageMinutes,
    reason: fresh ? 'within-operational-sla' : 'observation-outside-operational-sla',
    cadence,
  };
}

/**
 * Prédicat PUBLIC d'affichage (contrat fondateur 2026-12-21) : verdict +
 * prévision affichés DATÉS (âge réel visible) jusqu'à 36 h, suspension
 * honnête seulement >= 36 h / inconnu / futur / source non-live.
 * 12–36 h = dated (jamais « périmé / non actualisée »), < 12 h = courant.
 * Le SLA opérationnel 900 min reste un gate pipeline interne
 * (operationalSatelliteFreshness) : il ne pilote aucun libellé public.
 */
function publicSatelliteFreshness(payload, now = Date.now()) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.source !== 'erddap-live') {
    return { showable: false, dated: false, ageMinutes: null, reason: 'non-live-source' };
  }
  const timestamp = typeof payload.erddapTimestamp === 'number'
    ? payload.erddapTimestamp
    : Date.parse(String(payload.erddapTimestamp ?? ''));
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(now) || timestamp > now) {
    return {
      showable: false,
      dated: false,
      ageMinutes: null,
      reason: payload.erddapTimestamp == null
        ? 'missing-observation-timestamp'
        : 'invalid-or-future-observation-timestamp',
    };
  }
  const ageMs = now - timestamp;
  const ageMinutes = Math.floor(ageMs / 60_000);
  const showable = ageMs < PUBLIC_SHOWABLE_MINUTES * 60_000;
  return {
    showable,
    dated: showable && ageMs >= PUBLIC_DATED_FROM_MINUTES * 60_000,
    ageMinutes,
    reason: !showable
      ? 'observation-beyond-public-window'
      : (ageMs >= PUBLIC_DATED_FROM_MINUTES * 60_000 ? 'dated-observation' : 'current-observation'),
  };
}

module.exports = {
  SAT_STALE_HOURS,
  OPERATIONAL_SLA_MINUTES,
  PUBLIC_SHOWABLE_MINUTES,
  PUBLIC_DATED_FROM_MINUTES,
  satelliteFreshness,
  refreshSatellitePayload,
  operationalSatelliteFreshness,
  publicSatelliteFreshness,
};
