'use strict';

// Label horaire du bandeau « LIVE · satellite » du hero noscript (vite.config.js).
// RÈGLE (même doctrine que la pill SPA, Sargasses_PROD.jsx:7701-7704) : la
// fraîcheur satellite se lit sur l'OBSERVATION (erddapTimestamp), JAMAIS sur
// updatedAt (heure de republication du payload, réécrite à chaque publication).
// Au-delà de 12 h, aucune heure n'est affichée : une observation périmée ne
// s'habille pas d'un horodatage « live ». Fail closed sur absent/invalide/futur.
const MAX_AGE_MINUTES = 12 * 60;

function satelliteLiveLabel(erddapTimestamp, now = Date.now(), maxAgeMinutes = MAX_AGE_MINUTES) {
  const ts = typeof erddapTimestamp === 'number'
    ? erddapTimestamp
    : Date.parse(String(erddapTimestamp ?? ''));
  if (!Number.isFinite(ts) || ts <= 0 || !Number.isFinite(now) || ts > now) return '';
  if (now - ts > maxAgeMinutes * 60_000) return '';
  const d = new Date(ts);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}

module.exports = { MAX_AGE_MINUTES, satelliteLiveLabel };
