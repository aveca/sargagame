/**
 * Ligne de synthèse « plage la mieux notée » du bandeau hero (HomeHeroV2).
 *
 * SARG-AHA-FOR-ALL-20261214-01 : un visiteur FROID doit voir, sur le premier
 * écran et sans scroll, une plage NOMMÉE avec son état ET sa fraîcheur. Les
 * rangées de cartes existaient déjà mais tombaient sous le pli du bandeau :
 * cette synthèse tient en une ligne compacte, au-dessus du CTA.
 *
 * HONNÊTETÉ (moat produit) :
 *   - aucune plage inventée : entrée sans nom ou sans état => null ;
 *   - `current` n'est vrai QUE dans la fenêtre de décision < 12 h
 *     (decisionAvailable strictement true, même contrat que la carte) ;
 *     sinon la copie doit dire « dernière mesure » + l'âge réel ;
 *   - l'âge est le libellé partagé format-freshness (erddapTimestamp), jamais
 *     `dataAgeMinutes` (instantané de pipeline qui pourrit en place),
 *     jamais une date calculée ici ; absent => null (l'UI dit « inconnu »).
 */
export function heroBestBeach(best, decisionAvailable, ageLabel) {
  if (!best || typeof best !== 'object') return null
  if (!best.name || !best.status) return null
  const age = typeof ageLabel === 'string' && ageLabel.trim() ? ageLabel.trim() : null
  return {
    id: best.id ?? null,
    name: String(best.name),
    status: best.status,
    // Interpolation IDW ≠ lecture directe : le chip hero doit dire « estimé ».
    estimated: best._src === 'interpolated',
    current: decisionAvailable === true,
    age,
  }
}
