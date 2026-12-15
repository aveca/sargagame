// SLA opérationnel : injecté au build par vite.config.js (`define`) depuis
// scripts/lib/satellite-freshness.cjs — jamais recopié en dur ici.
const OPERATIONAL_SLA_MINUTES = __SG_OPERATIONAL_SLA_MINUTES__

export function getObservationFreshness(data, now = Date.now()) {
 const raw = data?.erddapTimestamp
 if (typeof raw !== 'string') return { fresh: false, reason: 'unknown', ageMinutes: null }
 const timestamp = Date.parse(raw)
 if (!Number.isFinite(timestamp) || timestamp > now) return { fresh: false, reason: 'unknown', ageMinutes: null }
 const declared = data?.dataAgeMinutes
 if (declared != null && (!Number.isFinite(Number(declared)) || Number(declared) < 0)) return { fresh: false, reason: 'unknown', ageMinutes: (now - timestamp) / 60000 }
 const ageMinutes = declared == null ? (now - timestamp) / 60000 : Math.max((now - timestamp) / 60000, Number(declared))
 const stale = data?.stale === true || ageMinutes > OPERATIONAL_SLA_MINUTES
 return { fresh: !stale, reason: stale ? 'stale' : 'fresh', ageMinutes }
}
