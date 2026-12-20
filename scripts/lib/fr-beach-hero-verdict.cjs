'use strict';

/**
 * fr-beach-hero-verdict.cjs — verdict hero des fiches FR statiques (MQ/GP).
 *
 * Même prédicat de publication que les fiches EN/ES
 * (region-seo-pages.cjs:getPublishableBeachDecision) : statut, score et
 * prévision ne sont présentés comme actuels que si l'observation satellite
 * ERDDAP est fraîche (SLA opérationnel) ET qu'un statut valide existe pour
 * la plage. Sinon : verdict suspendu et daté, aucun score, aucune prévision
 * présentée comme actuelle, aucun badge LIVE.
 *
 * Le badge SVG, quand il existe, porte l'heure de l'OBSERVATION
 * (erddapTimestamp), jamais updatedAt (heure de republication du payload).
 */
const { getPublishableBeachDecision } = require('./region-seo-pages.cjs');
const { satelliteLiveLabel } = require('./satellite-live-label.cjs');

const STATUS_WORD_FR = { clean: 'Propre', moderate: 'Modéré', avoid: 'À éviter' };

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function observationTimestamp(data, now = Date.now()) {
  const raw = data && data.erddapTimestamp;
  const ts = typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
  return Number.isFinite(ts) && ts > 0 && Number.isFinite(now) && ts <= now ? ts : null;
}

/** « 19 décembre 2026 à 12:00 UTC » — date d'observation, jamais l'heure du build. */
function formatObservationDateFR(data, now = Date.now()) {
  const ts = observationTimestamp(data, now);
  if (ts === null) return null;
  const d = new Date(ts);
  const day = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(d);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day} à ${hh}:${mm} UTC`;
}

/**
 * buildFrBeachHeroVerdict({ beach, data, level, forecastLine, now })
 *  - beach : { name } ; data : payload satellite { source, erddapTimestamp, stale }
 *  - level : entrée live de la plage { status, score, afai } ou null/undefined
 *  - forecastLine : ligne prévision 7 j déjà formatée (affichée seulement si publiable)
 * Retourne { available, decision, observationLabel, svgLv, svgData, svgLabel, verdictHtml }.
 * svgLv/svgData/svgLabel sont à passer tels quels à scene-svg.buildHeroSvg.
 */
function buildFrBeachHeroVerdict({ beach, data, level, forecastLine = '', now = Date.now() } = {}) {
  const decision = getPublishableBeachDecision(data, level || {}, now);
  const observationLabel = formatObservationDateFR(data, now);
  const name = esc(beach && beach.name);

  if (!decision.available) {
    const dated = observationLabel
      ? `Verdict suspendu — dernière observation satellite : ${observationLabel}.`
      : 'Verdict suspendu — aucune observation satellite récente disponible.';
    return {
      available: false,
      decision,
      observationLabel,
      // status null explicite : scene-svg ne doit peindre ni acteur de statut
      // ni badge ; aucun fallback « clean ».
      svgLv: { status: null, score: undefined, afai: undefined },
      svgData: { updatedAt: null },
      svgLabel: null,
      verdictHtml: `<div class="sg-verdict"><p class="sg-verdict-name">${name}</p>`
        + `<div class="sg-stat">${esc(dated)}</div>`
        + `<p class="sg-line">Statut, score et prévision ne sont pas présentés comme actuels tant qu'une observation récente n'est pas disponible.</p>`
        + `</div>`,
    };
  }

  const statusFR = STATUS_WORD_FR[decision.status] || decision.status;
  const scoreTxt = typeof decision.score === 'number'
    ? ` · <span class="sg-stat">${decision.score}/100</span>` : '';
  // Bandeau LIVE : heure de l'observation, silencieuse au-delà de 12 h
  // (satellite-live-label.cjs, même doctrine que la pill SPA).
  const liveHHMM = satelliteLiveLabel(data && data.erddapTimestamp, now);
  const liveTxt = liveHHMM ? `<div class="sg-live">LIVE · satellite ${liveHHMM} UTC</div>` : '';
  return {
    available: true,
    decision,
    observationLabel,
    svgLv: {
      status: decision.status,
      score: typeof decision.score === 'number' ? decision.score : undefined,
      afai: typeof decision.afai === 'number' ? decision.afai : undefined,
    },
    // Badge = heure d'observation (jamais updatedAt de republication).
    svgData: { updatedAt: data.erddapTimestamp },
    svgLabel: 'OBSERVATION',
    verdictHtml: `<div class="sg-verdict"><p class="sg-verdict-name">${name}</p>`
      + `<div class="sg-stat">Sargasses aujourd'hui : ${esc(statusFR)}${scoreTxt}</div>`
      + (forecastLine ? `<p class="sg-line">Prévision 7 j — ${esc(forecastLine)}</p>` : '')
      + liveTxt
      + `</div>`,
  };
}

module.exports = {
  STATUS_WORD_FR,
  formatObservationDateFR,
  buildFrBeachHeroVerdict,
};
