'use strict'

const { satelliteFreshness } = require('./satellite-freshness.cjs')

/**
 * Payload du fichier `sargassum-grid.json` servi à la carte (couche AFAI).
 *
 * Avant ce correctif, le fichier ne portait que `updatedAt` (heure de
 * republication du pipeline) : impossible de savoir si la couche montrait une
 * observation de 2 h ou de 30 h, donc l'UI la masquait dès 12 h (SARG-AFAI-
 * DATED-LAYER-20261210-01). On ajoute l'horodatage de l'OBSERVATION
 * (`erddapTimestamp`) et, si calculable, son âge en minutes au moment de
 * l'écriture (`dataAgeMinutes`).
 *
 * Règles :
 *   - les points AFAI sont repris TELS QUELS (aucune valeur modifiée) ;
 *   - horodatage absent/invalide/futur → `erddapTimestamp: null` et aucun
 *     `dataAgeMinutes` (jamais d'âge inventé ; l'UI fail-closed dessus) ;
 *   - aucun seuil 12 h / 36 h / 900 min n'est décidé ici : ce module informe,
 *     la fenêtre d'affichage reste la responsabilité de l'UI et du SLA.
 *
 * @param {Array<[number, number, number]>} points points AFAI downsamplés
 * @param {{updatedAt?: string, erddapTimestamp?: string|number|null, now?: number}} [meta]
 * @returns {{updatedAt: string|null, erddapTimestamp: string|null, count: number, points: Array, dataAgeMinutes?: number}}
 */
function buildAfaiGridPayload(points, { updatedAt = null, erddapTimestamp = null, now = Date.now() } = {}) {
  const pts = Array.isArray(points) ? points : []
  const raw = erddapTimestamp == null ? null : String(erddapTimestamp)
  const { dataAgeMinutes } = satelliteFreshness(raw, now)
  const validTimestamp = dataAgeMinutes == null ? null : raw
  const payload = {
    updatedAt: typeof updatedAt === 'string' && updatedAt ? updatedAt : null,
    erddapTimestamp: validTimestamp,
    count: pts.length,
    points: pts,
  }
  if (dataAgeMinutes != null) payload.dataAgeMinutes = dataAgeMinutes
  return payload
}

module.exports = { buildAfaiGridPayload }
