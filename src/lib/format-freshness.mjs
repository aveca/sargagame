const LABELS = {
  fr: { unknown: "âge inconnu", future: "horodatage à vérifier", now: "à l’instant" },
  en: { unknown: "age unknown", future: "timestamp needs checking", now: "just now" },
  es: { unknown: "antigüedad desconocida", future: "hora por verificar", now: "ahora mismo" },
};

/**
 * Gate 12h anti-fake-freshness (contrat produit) : seule l'observation satellite
 * (sargData.erddapTimestamp) prouve la fraîcheur. `updatedAt` (heure de republication
 * pipeline) ne doit JAMAIS servir seul — sinon un republish frais masque un satellite
 * vieux (défaut prod 2026-10-12 : updatedAt 22:07Z, erddap 54,8h, stale:false).
 * Absent/invalide/futur => false (« Vérification en cours »).
 */
export function isSatelliteFresh12h(sargData, now = Date.now()) {
  const raw = sargData?.erddapTimestamp;
  const timestamp = typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(now)) return false;
  const elapsed = now - timestamp;
  return elapsed >= 0 && elapsed < 12 * 3_600_000;
}

/**
 * Seuil de SUSPENSION 36 h (décision fondateur 2026-12-21) : verdict et
 * prévision 7 j restent affichés DATÉS (âge réel toujours visible, jamais
 * présentés comme actuels/en direct) jusqu'à 36 h ; suspension honnête
 * seulement à >= 36 h. L'observation quotidienne (12:00 UTC) vit l'essentiel
 * de sa vie à 12–36 h : masquer dès 12 h rendait le produit muet en cadence
 * normale. <12 h reste la fenêtre « courant / en direct » (libellés live).
 * Absent/invalide/futur => false (fail closed, aucun état inventé).
 */
export const SAT_SHOWABLE_HOURS = 36;
export function isSatelliteShowable36h(sargData, now = Date.now()) {
  const age = satelliteAgeHours(sargData, now);
  return age != null && age < SAT_SHOWABLE_HOURS;
}

/**
 * Âge satellite en heures à l'instant du rendu (temps servi, jamais figé).
 * Remplace les lectures directes du champ statique `dataAgeMinutes`, qui est un
 * instantané à l'heure du run pipeline et pourrit en place (ex : 2048 figé
 * pendant que l'âge réel dépasse 36h). Erddap absent/invalide => null.
 */
export function satelliteAgeHours(sargData, now = Date.now()) {
  const raw = sargData?.erddapTimestamp;
  const timestamp = typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(now)) return null;
  const hours = (now - timestamp) / 3_600_000;
  return Number.isFinite(hours) && hours >= 0 ? hours : null;
}

/**
 * Borne externe d'honnêteté 36h (même seuil que SAT_STALE_HOURS pipeline et
 * isStale de WorldMapView), recalculée au rendu. Inconnu => false (comme
 * WorldMapView : pas d'alerte sans preuve ; le gate 12h reste fail-closed).
 */
export function isSatelliteStale36h(sargData, now = Date.now()) {
  const age = satelliteAgeHours(sargData, now);
  if (age == null) return false;
  return age >= 36;
}

/**
 * Statut précis de la source satellite pour la pill de carte.
 * Ne confond pas la fraîcheur de l'observation satellite avec la date de
 * republication du pipeline ou la fraîcheur globale des prévisions.
 * <12h : observation fraîche ; 12–36h : âge visible sans alarme globale ;
 * >=36h : observation satellite en retard. Date absente/invalide/future :
 * vérification en cours.
 */
export function satelliteFreshnessStatus(sargData, lang = 'fr', now = Date.now()) {
  const age = satelliteAgeHours(sargData, now);
  const labels = lang === 'en'
    ? { unknown: 'Verification', fresh: 'CURRENT', recent: 'DATED', stale: 'DELAYED' }
    : lang === 'es'
      ? { unknown: 'Verificación', fresh: 'AL DÍA', recent: 'FECHADO', stale: 'ATRASADO' }
      : { unknown: 'Vérification', fresh: 'À JOUR', recent: 'DATÉ', stale: 'EN RETARD' };
  if (age == null) return labels.unknown;
  if (age < 12) return labels.fresh;
  if (age < 36) return labels.recent;
  return labels.stale;
}

/**
 * Libellé de fraîcheur du détail de plage (lc-detail) — correction
 * SG-PRODUCT-FRESHNESS-LCDETAIL-20261013-001 : le libellé principal annonçait
 * « Mesuré au satellite ce matin » quelle que soit l'âge réel (baseline live :
 * observation ~16h). Règle :
 *   - observation <12h → « ce matin » (comportement historique préservé),
 *   - au-delà → âge réel de l'observation (erddapTimestamp), cohérent avec le
 *     panneau « Pourquoi ce verdict ? » qui affiche déjà ce nombre,
 *   - absent/invalide/futur → formulation honnête de vérification, jamais
 *     d'affirmation de fréquence inventée.
 * Utilise exclusivement les prédicats partagés (aucune lecture updatedAt).
 */
export function lcDetailFreshnessLabel(sargData, lang = 'fr', now = Date.now()) {
  const ageH = satelliteAgeHours(sargData, now);
  if (ageH == null) {
    return lang === 'es' ? 'Medición satelital en verificación — no se publica un veredicto actual.'
      : lang === 'en' ? 'Satellite observation being verified — no current verdict is published.'
      : 'Mesure satellite en cours de vérification — aucun verdict actuel publié.';
  }
  const payloadCurrent = sargData?.source === 'erddap-live' && sargData?.stale === false && isSatelliteFresh12h(sargData, now);
  if (payloadCurrent) {
    return lang === 'es' ? 'Observación satelital reciente.'
      : lang === 'en' ? 'Recent satellite observation.'
      : 'Observation satellite récente.';
  }
  if (ageH < 12) {
    return lang === 'es' ? 'Observación no validada — estado por verificar.'
      : lang === 'en' ? 'Unvalidated observation — status to check.'
      : 'Observation non validée — statut à vérifier.';
  }
  const h = Math.floor(ageH); // heures complètes, même horloge partout (jamais 13 vs 14)
  if (ageH < 36) {
    return lang === 'es' ? `Observación hace ${h} h: veredicto fechado, no en directo.`
      : lang === 'en' ? `Observation ${h}h ago: dated verdict, not live.`
      : `Observation il y a ${h} h : verdict daté, pas en direct.`;
  }
  return lang === 'es' ? `Observación hace ${h} h: veredicto suspendido (36 h o más).`
    : lang === 'en' ? `Observation ${h}h ago: verdict paused (36h or older).`
    : `Observation il y a ${h} h : verdict suspendu (36 h ou plus).`;
}

/**
 * État DATÉ explicite (12 h ≤ âge < 36 h) — continuité d'information plage.
 *
 * L'observation n'est plus courante, mais elle reste une mesure RÉELLE : ce
 * helper expose de quoi l'afficher SANS jamais la présenter comme actuelle
 * (date UTC de la mesure, âge, libellé de statut neutre). Il ne renvoie
 * JAMAIS un état courant : les fenêtres existantes restent la seule autorité
 * (<12 h = décision courante ; >=36 h = stale public ; 12 h/36 h/900 min/
 * 2160 min inchangés). Source non live, payload stale ou horodatage
 * absent/invalide/futur → null (fail closed, aucun état daté inventé).
 */
export function datedObservationView(sargData, lang = 'fr', now = Date.now()) {
  if (!sargData || typeof sargData !== 'object') return null;
  if (sargData.source !== 'erddap-live' || sargData.stale === true) return null;
  const raw = sargData.erddapTimestamp;
  const timestamp = typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(now)) return null;
  const ageHours = (now - timestamp) / 3_600_000;
  if (!(ageHours >= 12 && ageHours < 36)) return null;
  // Heures pleines dans la fenêtre 12–36 h : plus précis que le formatage
  // jours partagé (« il y a 1 j » à 30 h), sans toucher aux autres surfaces.
  const hours = Math.floor(ageHours);
  const ageLabel = lang === 'en' ? `${hours}h ago` : lang === 'es' ? `hace ${hours} h` : `il y a ${hours} h`;
  return {
    timestamp,
    ageHours,
    dateLabel: formatObservationTimestamp(timestamp, lang),
    ageLabel,
    statusLabel: satelliteFreshnessStatus({ erddapTimestamp: timestamp }, lang, now),
  };
}

/**
 * Format the age of the last verified data update for the map header.
 * It deliberately returns complete localized copy; it never invents a timestamp.
 */
export function formatFreshnessAge(updatedAt, lang = "fr", now = Date.now()) {
  const locale = Object.prototype.hasOwnProperty.call(LABELS, lang) ? lang : "fr";
  const labels = LABELS[locale];
  const timestamp = typeof updatedAt === "number" ? updatedAt : Date.parse(String(updatedAt ?? ""));
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(now)) {
    return labels.unknown;
  }

  const elapsed = now - timestamp;
  if (elapsed < 0) return labels.future;
  if (elapsed < 60_000) return labels.now;

  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) {
    const age = minutes + " min";
    return locale === "fr" ? "il y a " + age : locale === "es" ? "hace " + age : age + " ago";
  }

  const hours = Math.floor(minutes / 60);
  // Fenêtre datée 12-36 h (contrat #2029) : âge réel en heures jusqu'à
  // 36 h, jamais arrondi en jours (« il y a 1 j » à 31 h masquait l'âge
  // réel — issues E2E #2059/#2063, desktop sans âge en heures visible).
  if (hours < 36) {
    const age = locale === "en" ? hours + (hours === 1 ? " hr" : " hrs") : hours + " h";
    return locale === "fr" ? "il y a " + age : locale === "es" ? "hace " + age : age + " ago";
  }

  const days = Math.floor(hours / 24);
  const age = locale === "fr" ? days + " j" : locale === "es" ? days + (days === 1 ? " día" : " días") : days + (days === 1 ? " day" : " days");
  return locale === "fr" ? "il y a " + age : locale === "es" ? "hace " + age : age + " ago";
}

/**
 * CleanList (/plages-sans-sargasses/) freshness label over the pipeline
 * updatedAt, bucketed on the SAME 12 h / 36 h windows as the rest of the
 * freshness contract (12 h = no longer current, 36 h = public stale marker).
 * Moved verbatim from src/CleanList.jsx: single owner of the copy, thresholds
 * unchanged. NaN timestamps keep the historical "delayed (NaN j)" rendering.
 */
export function cleanListFreshnessLabel(ts, lang = "fr", now = Date.now()) {
  const locale = lang === "en" ? "en" : lang === "es" ? "es" : "fr";
  const h = (now - ts) / 3.6e6;
  if (h < 12) {
    const age = Math.max(1, Math.floor(h));
    return locale === "en" ? "MEASURED - " + age + "h ago"
      : locale === "es" ? "MEDIDO - hace " + age + " h"
        : "MESURÉ - il y a " + age + " h";
  }
  if (h < 36) {
    const age = Math.floor(h);
    return locale === "en" ? "measured " + age + "h ago"
      : locale === "es" ? "medido hace " + age + " h"
        : "mesuré il y a " + age + " h";
  }
  const days = Math.round(h / 24);
  return locale === "en" ? "data delayed (" + days + "d)"
    : locale === "es" ? "dato en retraso (" + days + " d)"
      : "donnée en retard (" + days + " j)";
}

// Copy contract for the ChasseHome map CTA. Beach counts are only called today/live
// when the observation itself is less than 12 hours old; pipeline republication time is not evidence.
const CHASSE_MAP_CTA_COPY = {
  fr: {
    unknown: "Horodatage satellite à vérifier · aucun statut en direct",
    delayed: (hours, clean, total) => `${clean}/${total} plages propres à la mesure d'il y a ${hours} h · verdict daté`,
    stale: "Données satellite en retard · vérifie avant de choisir",
    live: (clean, total) => `${clean}/${total} plages propres aujourd'hui · observation du jour`,
  },
  en: {
    unknown: "Satellite timestamp needs checking · no live status",
    delayed: (hours, clean, total) => `${clean}/${total} clean beaches at the reading ${hours}h ago · dated verdict`,
    stale: "Satellite data delayed · check before choosing",
    live: (clean, total) => `${clean}/${total} clean beaches today · today's observation`,
  },
  es: {
    unknown: "Hora satelital por verificar · sin estado en vivo",
    delayed: (hours, clean, total) => `${clean}/${total} playas limpias en la medición de hace ${hours} h · veredicto fechado`,
    stale: "Datos satelitales atrasados · verifica antes de elegir",
    live: (clean, total) => `${clean}/${total} playas limpias hoy · observación del día`,
  },
};

/**
 * Honest localized summary for the ChasseHome map CTA.
 * Age must be derived from erddapTimestamp, not the pipeline updatedAt.
 * At >=12 h or unknown age, never publish a count as today/live.
 */
export function chasseMapCtaSummary(cleanCount, totalCount, satelliteAgeHours, lang = "fr") {
  const locale = Object.prototype.hasOwnProperty.call(CHASSE_MAP_CTA_COPY, lang) ? lang : "fr";
  const copy = CHASSE_MAP_CTA_COPY[locale];
  if (!Number.isFinite(satelliteAgeHours) || satelliteAgeHours < 0) return copy.unknown;
  if (satelliteAgeHours >= 36) return copy.stale;
  const clean = Number.isFinite(cleanCount) ? Math.max(0, Math.floor(cleanCount)) : 0;
  const total = Number.isFinite(totalCount) ? Math.max(0, Math.floor(totalCount)) : 0;
  if (satelliteAgeHours >= 12) return copy.delayed(Math.floor(satelliteAgeHours), clean, total);
  return copy.live(clean, total);
}

/**
 * HomeAZ freshness contract.
 * Only erddapTimestamp proves observation freshness; updatedAt is publication time.
 * A recent-observation label is shown only under 12 h, 12–36 h is a dated reading, and >=36 h is delayed.
 */
export function homeAzFreshness(sargData, lang = "fr", now = Date.now()) {
  const ageHours = satelliteAgeHours(sargData, now);
  const locale = lang === "en" ? "en" : lang === "es" ? "es" : "fr";
  const labels = {
    fr: {
      unknownBadge: "VÉRIFICATION",
      unknown: "Vérification des données satellite en cours",
      freshBadge: "OBSERVATION RÉCENTE",
      recentBadge: "MESURE SATELLITE",
      staleBadge: "SATELLITE EN RETARD",
      stale: "Données satellite en retard · vérifie avant de choisir",
      recent: hours => `Dernière mesure satellite il y a ${hours} h · verdict daté, pas en direct`,
      minute: n => `· il y a ${n} min`,
      hour: n => `· il y a ${n} h`,
    },
    en: {
      unknownBadge: "VERIFICATION",
      unknown: "Satellite verification in progress",
      freshBadge: "RECENT OBSERVATION",
      recentBadge: "SATELLITE READING",
      staleBadge: "SATELLITE DELAYED",
      stale: "Satellite data delayed · check before choosing",
      recent: hours => `Last satellite reading ${hours}h ago · dated verdict, not live`,
      minute: n => `· ${n} min ago`,
      hour: n => `· ${n}h ago`,
    },
    es: {
      unknownBadge: "VERIFICACIÓN",
      unknown: "Verificación de datos satelitales en curso",
      freshBadge: "OBSERVACIÓN RECIENTE",
      recentBadge: "MEDICIÓN SATELITAL",
      staleBadge: "SATÉLITE ATRASADO",
      stale: "Datos satelitales atrasados · verifica antes de elegir",
      recent: hours => `Última medición satelital hace ${hours} h · veredicto fechado, no en directo`,
      minute: n => `· hace ${n} min`,
      hour: n => `· hace ${n} h`,
    },
  }[locale];

  // Missing, invalid or future timestamps cannot prove a current status.
  if (ageHours == null || ageHours < 0) {
    return { state: "unknown", live: false, badge: labels.unknownBadge, label: labels.unknown, ageHours: null };
  }
  if (ageHours < 12) {
    const label = ageHours < 1
      ? labels.minute(Math.max(1, Math.round(ageHours * 60)))
      : labels.hour(Math.max(1, Math.floor(ageHours)));
    return { state: "live", live: true, badge: labels.freshBadge, label, ageHours };
  }
  if (ageHours < 36) {
    const hours = Math.max(12, Math.floor(ageHours));
    return { state: "recent", live: false, badge: labels.recentBadge, label: labels.recent(hours), ageHours };
  }
  return { state: "stale", live: false, badge: labels.staleBadge, label: labels.stale, ageHours };
}

/** Format the source observation timestamp explicitly in UTC for the HomeAZ hero. */
export function formatObservationTimestamp(raw, lang = "fr") {
  const timestamp = typeof raw === "number" ? raw : Date.parse(String(raw ?? ""));
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    return lang === "en" ? "UNKNOWN" : lang === "es" ? "DESCONOCIDO" : "INCONNU";
  }
  const locale = lang === "en" ? "en-GB" : lang === "es" ? "es-ES" : "fr-FR";
  const parts = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
  }).formatToParts(new Date(timestamp));
  const part = type => parts.find(item => item.type === type)?.value || "";
  return `${part("day")} ${part("month")} ${part("hour")}:${part("minute")} UTC`;
}

/**
 * BUG-2026-015 — contrat de découplage commercial.
 *
 * Trois notions à ne JAMAIS confondre :
 *   1. l'OFFRE commerciale (pass B2C) reste disponible même quand l'observation
 *      satellite est ancienne : la présence du bouton d'achat ne prouve rien
 *      sur la fraîcheur, et son absence ne doit pas fermer le tunnel ;
 *   2. l'OBSERVATION (erddapTimestamp) décide ce qui peut être affiché comme
 *      statut actuel ;
 *   3. le VERDICT (prévision J+1..J+7) reste affiché DATÉ jusqu'à 36 h,
 *      suspendu seulement à >= 36 h (décision fondateur 2026-12-21).
 *
 * Règle d'honnêteté : hors verdict courant, le CTA ne promet PAS une prévision ;
 * il promet l'accès (pass + alertes) et affiche la date de la dernière observation.
 */
const OFFER_CTA_COPY = {
  fr: {
    forecastCta: "VOIR LES 7 PROCHAINS JOURS →",
    pausedCta: "PRÉPARER MES ALERTES →",
    datedNote: "Prévision datée : dernière mesure satellite il y a %H h, verdict daté pas en direct.",
    pausedNote: "Prévision en pause tant que le satellite n'est pas à jour. L'offre reste ouverte : ton pass démarre maintenant et tes alertes reprennent avec la donnée.",
  },
  en: {
    forecastCta: "SEE THE NEXT 7 DAYS →",
    pausedCta: "SET UP MY ALERTS →",
    datedNote: "Dated forecast: last satellite reading %Hh ago, dated verdict not live.",
    pausedNote: "Forecast paused until the satellite is current. The offer stays open: your pass starts now and your alerts resume with the data.",
  },
  es: {
    forecastCta: "VER LOS 7 DÍAS →",
    pausedCta: "ACTIVAR MIS AVISOS →",
    datedNote: "Pronóstico fechado: última medición satelital hace %H h, veredicto fechado no en directo.",
    pausedNote: "Pronóstico en pausa hasta que el satélite esté al día. La oferta sigue abierta: tu pase empieza ahora y tus avisos se reanudan con el dato.",
  },
};

/**
 * Décide du libellé du CTA commercial selon l'état du verdict, SANS jamais
 * conditionner la disponibilité de l'offre à la fraîcheur satellite.
 *
 * @param {object} sargData   payload satellite (source/stale/erddapTimestamp)
 * @param {string} lang       fr | en | es
 * @param {number} now        horloge de rendu (jamais figée)
 * @param {boolean|null} verdictCurrent  contrat local du verdict (ex. statut de
 *        plage valide). null => déduit de la provenance + montrable < 36 h.
 * @returns {{offerAvailable: boolean, forecastCurrent: boolean, label: string, note: string}}
 */
export function lcOfferCtaCopy(sargData, lang = 'fr', now = Date.now(), verdictCurrent = null) {
  const locale = lang === 'en' ? 'en' : lang === 'es' ? 'es' : 'fr';
  const copy = OFFER_CTA_COPY[locale];
  const ageH = satelliteAgeHours(sargData, now);
  const current = verdictCurrent == null
    ? (sargData?.source === 'erddap-live' && sargData?.stale === false && isSatelliteShowable36h(sargData, now))
    : !!verdictCurrent;
  const dated = current && ageH != null && ageH >= 12;
  return {
    offerAvailable: true,
    forecastCurrent: current,
    label: current ? copy.forecastCta : copy.pausedCta,
    note: dated ? copy.datedNote.replace('%H', String(Math.floor(ageH))) : current ? '' : copy.pausedNote,
  };
}

/**
 * Date explicite de la dernière observation satellite (UTC) — exigence produit
 * BUG-2026-015 : « afficher clairement la date de la dernière observation ».
 * Jamais de date inventée : un horodatage absent/invalide reste « à vérifier ».
 */
export function lcLastObservationLabel(sargData, lang = 'fr', now = Date.now()) {
  const locale = lang === 'en' ? 'en' : lang === 'es' ? 'es' : 'fr';
  const prefix = locale === 'es' ? 'Última observación satelital'
    : locale === 'en' ? 'Last satellite observation'
    : 'Dernière observation satellite';
  const raw = sargData?.erddapTimestamp;
  const timestamp = typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
  /* Fail-closed : horodatage absent, invalide ou FUTUR => « à vérifier ».
     On n'affiche jamais une date qui n'a pas de preuve. */
  if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now) {
    return locale === 'es' ? `${prefix}: hora por verificar (sin dato inventado).`
      : locale === 'en' ? `${prefix}: timestamp needs checking (no data invented).`
      : `${prefix}: horodatage à vérifier (aucune donnée inventée).`;
  }
  return `${prefix} : ${formatObservationTimestamp(timestamp, locale)}`;
}

// BUG-2026-015 — état de fraîcheur du verdict de plage : current (<12h), dated (12-36h), stale (>=36h), unknown. erddapTimestamp uniquement.
export function satelliteVerdictFreshness(sargData, now = Date.now()) {
  const ageH = satelliteAgeHours(sargData, now)
  if (ageH == null) return { state: 'unknown', ageHours: null, ageMinutes: null, showVerdict: false, showForecast: false, label: 'unknown', badge: 'unknown' }
  const m = Math.round(ageH * 60)
  if (ageH < 12) return { state: 'current', ageHours: ageH, ageMinutes: m, showVerdict: true, showForecast: true, label: 'current', badge: 'current' }
  if (ageH < 36) return { state: 'dated', ageHours: ageH, ageMinutes: m, showVerdict: true, showForecast: true, label: 'dated', badge: 'dated' }
  return { state: 'stale', ageHours: ageH, ageMinutes: m, showVerdict: false, showForecast: false, label: 'stale', badge: 'stale' }
}

/**
 * Milliseconds until the next HomeAZ freshness transition (12h or 36h).
 * A small 50ms margin avoids evaluating just before a boundary due to timer
 * scheduling precision. Invalid/future timestamps and terminal stale state
 * require no timer; visibility and data updates still re-evaluate the state.
 */
export function nextHomeAzFreshnessBoundaryDelayMs(sargData, now = Date.now()) {
  const raw = sargData?.erddapTimestamp;
  const timestamp = typeof raw === "number" ? raw : Date.parse(String(raw ?? ""));
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(now) || now < timestamp) return null;
  const ageMs = now - timestamp;
  const nextBoundary = [12, 36].map(hours => hours * 3_600_000).find(boundary => ageMs < boundary);
  return nextBoundary == null ? null : Math.max(0, nextBoundary - ageMs + 50);
}

/**
 * Carte verdict partageable (S7 dé-gatée) — même prédicat que le reste du
 * produit (satelliteVerdictFreshness : current <12 h, dated 12–36 h,
 * stale >=36 h, unknown fail-closed). La carte affiche TOUJOURS la date
 * d'observation réelle (jamais la date du jour) ; hors fenêtre datée, le
 * verdict/score est suspendu. Aucun premium requis : c'est un helper pur.
 */
export function shareVerdictView(sargData, lang = 'fr', now = Date.now()) {
  const locale = lang === 'en' ? 'en' : lang === 'es' ? 'es' : 'fr';
  const v = satelliteVerdictFreshness(sargData, now);
  const dateLabel = formatObservationTimestamp(sargData?.erddapTimestamp, locale);
  const hasDate = v.state !== 'unknown';
  const L = {
    fr: {
      current: `Observation satellite : ${dateLabel}`,
      dated: `Dernière observation : ${dateLabel} · verdict daté, pas en direct`,
      suspended: hasDate ? `Verdict suspendu · dernière observation : ${dateLabel}` : 'Verdict suspendu · observation à vérifier',
      suspendedShort: 'VERDICT SUSPENDU',
    },
    en: {
      current: `Satellite observation: ${dateLabel}`,
      dated: `Last observation: ${dateLabel} · dated verdict, not live`,
      suspended: hasDate ? `Verdict paused · last observation: ${dateLabel}` : 'Verdict paused · observation being verified',
      suspendedShort: 'VERDICT PAUSED',
    },
    es: {
      current: `Observación satelital: ${dateLabel}`,
      dated: `Última observación: ${dateLabel} · veredicto fechado, no en directo`,
      suspended: hasDate ? `Veredicto suspendido · última observación: ${dateLabel}` : 'Veredicto suspendido · observación en verificación',
      suspendedShort: 'VEREDICTO SUSPENDIDO',
    },
  }[locale];
  if (v.state === 'current') return { state: 'current', showVerdict: true, showForecast: true, dateLabel, line: L.current, suspendedShort: L.suspendedShort };
  if (v.state === 'dated') return { state: 'dated', showVerdict: true, showForecast: true, dateLabel, line: L.dated, suspendedShort: L.suspendedShort };
  return { state: v.state, showVerdict: false, showForecast: false, dateLabel, line: L.suspended, suspendedShort: L.suspendedShort };
}

/**
 * Texte de partage de la liste « plages propres » (CleanList, S7).
 * Même prédicat que la carte verdict (shareVerdictView) : les noms de plages
 * ne partent QUE si le verdict est montrable (<36 h), toujours avec la date
 * d'observation ; >=36 h / inconnu / futur = verdict suspendu, aucun nom,
 * aucun score — jamais un verdict périmé partagé comme actuel.
 */
export function cleanListShareText({ lang = 'fr', cleanBeaches = [], sargData = null, now = Date.now() } = {}) {
  const locale = lang === 'en' ? 'en' : lang === 'es' ? 'es' : 'fr';
  const sv = shareVerdictView(sargData, locale, now);
  const names = (Array.isArray(cleanBeaches) ? cleanBeaches : [])
    .map(b => b && b.name).filter(Boolean).slice(0, 3).join(', ');
  if (!sv.showVerdict || !names) {
    const resume = locale === 'en' ? 'The verdict resumes at the next observation.'
      : locale === 'es' ? 'El veredicto se reanuda en la próxima observación.'
        : 'Le verdict reprendra à la prochaine observation.';
    return { state: sv.state, showVerdict: false, text: `${sv.line}. ${resume}` };
  }
  const head = sv.state === 'current'
    ? (locale === 'en' ? `Clean beaches: ${names}.` : locale === 'es' ? `Playas limpias: ${names}.` : `Plages propres : ${names}.`)
    : (locale === 'en' ? `Clean at that measurement: ${names}.` : locale === 'es' ? `Limpias en esa medición: ${names}.` : `Propres à cette mesure : ${names}.`);
  return { state: sv.state, showVerdict: true, text: `${head} ${sv.line}.` };
}

/** Prochaine mesure attendue, sans heure inventée : le composite satellite
 * est quotidien, étiqueté 12:00 UTC ; la prochaine observation porte donc
 * l'étiquette J+1 12:00 UTC et n'est publiée qu'après traitement. On annonce
 * la date d'observation attendue, jamais une heure de publication garantie.
 * Retourne null si l'horodatage actuel est illisible. */
export function nextObservationLine(sargData, lang = 'fr') {
  const raw = sargData && sargData.erddapTimestamp;
  const ts = typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
  if (!Number.isFinite(ts) || ts <= 0) return null;
  const next = new Date(ts + 24 * 3600 * 1000);
  const locale = lang === 'en' ? 'en-GB' : lang === 'es' ? 'es-ES' : 'fr-FR';
  let dateLabel;
  try { dateLabel = next.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); }
  catch (_) { dateLabel = next.toISOString().slice(0, 10); }
  if (lang === 'en') return `Next satellite reading expected: observation dated ${dateLabel} (published after processing, no guaranteed time).`;
  if (lang === 'es') return `Próxima medición satelital esperada: observación del ${dateLabel} (publicada tras el procesamiento, sin hora garantizada).`;
  return `Prochaine mesure satellite attendue : observation du ${dateLabel} (publiée après traitement, sans heure garantie).`;
}

/** Lien de partage mesurable : UTM share, paramètres existants (ref…) préservés. */
export function withShareUtm(url, variant = 'verdict') {
  if (!url || typeof url !== 'string') return url;
  try {
    const u = new URL(url);
    if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'share');
    if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', 'verdict_card');
    if (!u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', 'share_' + variant);
    return u.toString();
  } catch (_) { return url; }
}
