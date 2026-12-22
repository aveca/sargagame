// Seuil de suspension public 36 h / 2160 min (décision fondateur 2026-12-21) :
// verdict + prévision affichés DATÉS jusqu'à 36 h, suspendus seulement au-delà.
// (Le SLA opérationnel 900 min reste le gate pipeline, pas l'affichage B2C.)
const SHOWABLE_MINUTES = 36 * 60

export function getObservationFreshness(data, now = Date.now()) {
 const raw = data?.erddapTimestamp
 if (typeof raw !== 'string') return { fresh: false, reason: 'unknown', ageMinutes: null }
 const timestamp = Date.parse(raw)
 if (!Number.isFinite(timestamp) || timestamp > now) return { fresh: false, reason: 'unknown', ageMinutes: null }
 const declared = data?.dataAgeMinutes
 if (declared != null && (!Number.isFinite(Number(declared)) || Number(declared) < 0)) return { fresh: false, reason: 'unknown', ageMinutes: (now - timestamp) / 60000 }
 const ageMinutes = declared == null ? (now - timestamp) / 60000 : Math.max((now - timestamp) / 60000, Number(declared))
 const stale = data?.stale === true || ageMinutes >= SHOWABLE_MINUTES
 return { fresh: !stale, reason: stale ? 'stale' : 'fresh', ageMinutes }
}
