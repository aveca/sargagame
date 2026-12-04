'use strict';

// scripts/lib/publication-cadence.cjs — shared source-cadence vocabulary.
//
// PROVEN source cadence (committed payload history 2026-11-19 -> 2026-12-01):
// NOAA AOML serves ONE AFAI composite per day. The grid labeled (N-1)T12:00:00Z
// becomes ERDDAP-readable shortly after 00:00Z on day N (observed landing latency
// L+12h to L+19h30m). The observation age therefore exceeds the 900-minute SLA from
// ~03:00Z until the next landing: a structural window of the source, never an
// incident. Any monitor that judges this source on the SLA alone cannot tell an
// overnight age from a missing daily publication — hence this shared classifier.
//
// Consumers (single source of truth, no duplicated copies):
//   - scripts/probe-erddap-capture-window.cjs            (ERDDAP capture-window probe)
//   - scripts/autopilot/live-production-sentinel.cjs     (production live health)
//
// This module NEVER lowers any SLA. The 900-minute operational contract lives in
// scripts/autopilot/check-predeploy-satellite-freshness.cjs (deployment gate,
// untouched) and the 900-minute probe SLA in the probe itself.

const PUBLICATION_LABEL_HOUR_UTC = 12; // every observation label is 12:00:00Z
const PUBLICATION_DEADLINE_MINUTES = 20 * 60; // (N-1)T12:00:00Z must be live by 08:00Z on day N

/**
 * Cadence statuses that prove the freshest EXPECTED publication is present.
 * PENDING = inside the landing window (no label deadline has passed yet).
 * ON_CADENCE = the latest due label is live.
 * Anything else (PUBLICATION_OVERDUE, UNKNOWN) is not structural.
 */
const STRUCTURAL_CADENCE_STATUSES = ['ON_CADENCE', 'PENDING'];

function isStructuralCadence(status) {
  return STRUCTURAL_CADENCE_STATUSES.includes(String(status));
}

/**
 * Judge the observation against the source's own daily cadence.
 * Returns ON_CADENCE when the freshest observation is the latest label whose
 * publication deadline (label + PUBLICATION_DEADLINE_MINUTES) has passed,
 * PUBLICATION_OVERDUE when at least one expected daily publication is missing,
 * PENDING inside the landing window (no label is due yet), UNKNOWN on invalid input.
 */
function evaluatePublicationCadence(timestamp, nowMs = Date.now(), options = {}) {
  const deadlineMinutes = Number.isFinite(options.deadlineMinutes)
    ? options.deadlineMinutes
    : PUBLICATION_DEADLINE_MINUTES;
  const labelHour = Number.isInteger(options.labelHourUtc) ? options.labelHourUtc : PUBLICATION_LABEL_HOUR_UTC;

  const timestampMs = typeof timestamp === 'number'
    ? timestamp
    : Date.parse(String(timestamp ?? ''));

  if (!Number.isFinite(timestampMs) || timestampMs <= 0) {
    return { ok: false, status: 'UNKNOWN', reason: 'invalid-or-missing-timestamp', missedPublications: null, minutesPastDeadline: null, latestDueLabel: null };
  }
  if (!Number.isFinite(nowMs) || nowMs <= 0 || timestampMs > nowMs) {
    return { ok: false, status: 'UNKNOWN', reason: 'invalid-clock-or-future-timestamp', missedPublications: null, minutesPastDeadline: null, latestDueLabel: null };
  }

  const nowDate = new Date(nowMs);
  const boundaryToday = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate(),
    labelHour,
    0,
    0,
    0,
  );

  let latestDueLabel = null;
  for (let step = 0; step < 2; step += 1) {
    const candidate = boundaryToday - step * 86400000;
    if (candidate + deadlineMinutes * 60000 <= nowMs) {
      latestDueLabel = candidate;
      break;
    }
  }

  if (latestDueLabel === null) {
    return { ok: true, status: 'PENDING', missedPublications: 0, minutesPastDeadline: null, latestDueLabel: null };
  }

  const missedPublications = Math.floor((latestDueLabel - timestampMs) / 86400000);
  const latestDueLabelIso = new Date(latestDueLabel).toISOString();
  if (missedPublications >= 1) {
    return {
      ok: true,
      status: 'PUBLICATION_OVERDUE',
      missedPublications,
      minutesPastDeadline: Math.floor((nowMs - (timestampMs + deadlineMinutes * 60000)) / 60000),
      latestDueLabel: latestDueLabelIso,
    };
  }

  return {
    ok: true,
    status: 'ON_CADENCE',
    missedPublications: 0,
    minutesPastDeadline: null,
    latestDueLabel: latestDueLabelIso,
  };
}

module.exports = {
  PUBLICATION_LABEL_HOUR_UTC,
  PUBLICATION_DEADLINE_MINUTES,
  STRUCTURAL_CADENCE_STATUSES,
  isStructuralCadence,
  evaluatePublicationCadence,
};