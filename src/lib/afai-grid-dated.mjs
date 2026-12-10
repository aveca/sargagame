// État d'affichage de la couche AFAI (champ de sargasses au large) sur la carte.
//
// Problème mesuré (SARG-AFAI-DATED-LAYER-20261210-01, relève #1737) : la carte
// savait déjà afficher un ÉTAT DATÉ 12–36 h pour les plages, mais la couche AFAI
// restait masquée dès 12 h parce que `sargassum-grid.json` ne portait aucun
// horodatage d'observation. Dès que la grille porte `erddapTimestamp`, on peut
// montrer la couche en état daté (opacité réduite + âge explicite) SANS jamais
// la présenter comme actuelle.
//
// Fenêtres INCHANGÉES (aucun seuil modifié) :
//   - <12 h  : comportement historique (décision courante disponible) ;
//   - 12–36 h : état DATÉ, seulement si la grille a un horodatage valide ;
//   - >=36 h : masquée (stale public).
// Horodatage absent/invalide/futur : aucun état daté inventé (fail closed) ;
// la fenêtre <12 h garde le comportement historique (grille legacy sans
// timestamp). Rollback : ?afaigrid=0 côté WorldMapView.

const HOUR_MS = 3_600_000
const FRESH_HOURS = 12
const STALE_HOURS = 36

/** Opacité de la couche en état daté : visible, clairement estompée. */
export const AFAI_GRID_DATED_OPACITY = 0.5

function parseTimestamp(raw) {
  const timestamp = typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''))
  return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : null
}

function ageOnly(ageHours, lang) {
  const h = Math.floor(ageHours)
  return lang === 'en' ? `${h}h ago` : lang === 'es' ? `hace ${h} h` : `il y a ${h} h`
}

function layerLabel(ageHours, lang) {
  const layer = lang === 'en' ? 'AFAI layer' : lang === 'es' ? 'Capa AFAI' : 'Couche AFAI'
  return `${layer} · ${ageOnly(ageHours, lang)}`
}

/**
 * Décide ce que la carte a le droit de peindre pour la couche AFAI.
 *
 * Règles (aucune ne modifie les seuils existants) :
 *   - rollback ou grille vide → masquée ;
 *   - horodatage absent/invalide/futur → jamais de fenêtre datée inventée ;
 *     en <12 h la décision courante garde le comportement historique ;
 *   - âge >=36 h → masquée, même si la décision courante est disponible
 *     (une matière prouvée stale ne se peint jamais comme actuelle) ;
 *   - âge <12 h → affichée pleine opacité seulement si la décision courante
 *     (<12 h, worldMapFreshness) est disponible ; sinon masquée (incohérence) ;
 *   - 12–36 h → affichée DATÉE (opacité réduite + libellé d'âge).
 *
 * @param {object|null} grid payload `sargassum-grid.json` ({ points, erddapTimestamp? })
 * @param {{now?: number, decisionAvailable?: boolean, flagOff?: boolean, lang?: string}} [opts]
 * @returns {{mode: 'hidden'|'current'|'dated', opacity: number, reason: string,
 *   ageHours: number|null, ageLabel: string|null, layerLabel: string|null,
 *   nextChangeAt: number|null}}
 */
export function afaiGridDisplayState(grid, { now = Date.now(), decisionAvailable = false, flagOff = false, lang = 'fr' } = {}) {
  const hidden = (reason) => ({
    mode: 'hidden', opacity: 0, reason,
    ageHours: null, ageLabel: null, layerLabel: null, nextChangeAt: null,
  })
  const current = (ageHours, nextChangeAt = null) => ({
    mode: 'current', opacity: 1, reason: 'current', ageHours,
    ageLabel: null, layerLabel: null, nextChangeAt,
  })

  if (flagOff) return hidden('flag-off')
  if (!grid || !Array.isArray(grid.points) || grid.points.length === 0) return hidden('no-grid')

  const timestamp = parseTimestamp(grid.erddapTimestamp)
  const ageHours = timestamp != null && Number.isFinite(now) ? (now - timestamp) / HOUR_MS : null

  // Absent / invalide / futur : aucune fenêtre datée n'est inventée. En <12 h, la
  // grille legacy (sans timestamp) garde exactement le comportement historique.
  if (ageHours == null || ageHours < 0) return decisionAvailable ? current(null) : hidden('no-valid-timestamp')

  if (ageHours >= STALE_HOURS) return hidden('stale')

  if (ageHours < FRESH_HOURS) {
    if (!decisionAvailable) return hidden('inconsistent-fresh-grid-without-decision')
    // Prochaine frontière du produit (12 h) pour rafraîchir sans polling.
    return current(ageHours, timestamp + FRESH_HOURS * HOUR_MS)
  }

  return {
    mode: 'dated', opacity: AFAI_GRID_DATED_OPACITY, reason: 'dated', ageHours,
    ageLabel: ageOnly(ageHours, lang),
    layerLabel: layerLabel(ageHours, lang),
    // Frontière 36 h : la couche doit disparaître d'elle-même à l'échéance.
    nextChangeAt: timestamp + STALE_HOURS * HOUR_MS,
  }
}
