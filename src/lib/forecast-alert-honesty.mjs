/**
 * Honest labelling of LOW-CONFIDENCE forecast alerts.
 *
 * Measured (backtest #1807, 3045 pairs): an ALERT forecast (moderate/avoid)
 * with confidence 0-39 was right 0% of the time (MAE 0.13-0.16). We never
 * hide the alert and never touch status thresholds or calibration: we only
 * SAY, where the alert is displayed, that it is uncertain and must be
 * checked. Pure + i18n FR/EN/ES so every surface (fiche, map frize, modal)
 * uses the same wording.
 */

/** Measured 0%-hit ceiling for alert forecasts. Below it, an alert is uncertain. */
export const LOW_CONFIDENCE_ALERT_THRESHOLD = 40

const LABELS = {
  fr: 'alerte à confiance basse - à vérifier',
  en: 'low-confidence alert - check it',
  es: 'alerta de baja confianza - a verificar',
}

/** An alert is a forecast day that is not clean (same definition as the backtest). */
export function isForecastAlert(status) {
  return status === 'moderate' || status === 'avoid'
}

/**
 * Localized uncertainty note for an alert forecast, or null when the day is
 * not an alert / has no usable confidence / is at or above the threshold.
 * Never invents a confidence: missing or non-finite => null.
 */
export function lowConfidenceAlertLabel(status, confidence, lang = 'fr') {
  if (!isForecastAlert(status)) return null
  if (typeof confidence !== 'number' || !Number.isFinite(confidence)) return null
  if (confidence >= LOW_CONFIDENCE_ALERT_THRESHOLD) return null
  return LABELS[lang] || LABELS.fr
}

/** The uncertainty wording alone (for a caption when any day qualifies). */
export function lowConfidenceAlertText(lang = 'fr') {
  return LABELS[lang] || LABELS.fr
}

/** True when at least one day of a forecast series is a low-confidence alert. */
export function hasLowConfidenceAlert(forecast) {
  return Array.isArray(forecast) &&
    forecast.some(d => d && lowConfidenceAlertLabel(d.status, d.confidence) !== null)
}
