/**
 * Politique de MESSAGE UNIQUE du premier écran
 * (mission SARG-HOME-FIRSTSCREEN-OVERHAUL-20261216-01).
 *
 * Un seul message d'incitation visible à la fois. Ordre STRICT :
 *   1. payment_recovery  — reprise de paiement (panier abandonné < 24 h)
 *   2. pass_expired      — pass terminé (reprends ton accès)
 *   3. pass_renew        — pass actif à < 3 jours de la fin
 *   4. persistent_offer  — offre persistante : hero d'accueil OU bandeau premium,
 *                          JAMAIS les deux
 *   5. discovery         — découverte (indice « Tape une plage »)
 *
 * Les statuts de données (fraîcheur satellite, mesure en retard) ne sont PAS des
 * incitations : ils ne participent pas à cette politique et restent affichés.
 *
 * Rollback : chaque surface garde son flag existant (?homeherov2=0,
 * ?pbanner=0, ?mapchrome=0, ?passrenew=0). Ce module ne fait que décider
 * laquelle des surfaces déjà rollbackables s'affiche.
 */

export const HOME_MESSAGE_PRIORITY = Object.freeze([
  "payment_recovery",
  "pass_expired",
  "pass_renew",
  "persistent_offer",
  "discovery",
])

/** Renvoie l'identifiant du message le plus prioritaire présent, ou null. */
export function pickHomeMessage(candidates = {}) {
  for (const id of HOME_MESSAGE_PRIORITY) {
    if (candidates[id]) return id
  }
  return null
}

/**
 * Dérive les drapeaux de rendu du premier écran.
 *
 * @param {object} state
 * @param {boolean} state.recovery      bandeau de reprise de paiement éligible
 * @param {boolean} state.passExpired   bandeau pass expiré éligible
 * @param {boolean} state.passRenew     bandeau renouvellement éligible
 * @param {boolean} state.hero         hero d'accueil éligible (conditions de base)
 * @param {boolean} state.premiumBanner bandeau premium susceptible de s'afficher
 * @param {boolean} state.discovery    indice de découverte éligible
 * @returns {{active:string|null, moneyBanner:boolean, hero:boolean,
 *            premiumBanner:boolean, discoveryHint:boolean}}
 */
export function resolveHomeMessages(state = {}) {
  const {
    recovery = false, passExpired = false, passRenew = false,
    hero = false, premiumBanner = false, discovery = false,
  } = state
  const moneyBanner = !!(recovery || passExpired || passRenew)
  const heroVisible = !!hero && !moneyBanner
  const premiumBannerVisible = !!premiumBanner && !moneyBanner && !heroVisible
  const discoveryHint = !!discovery && !moneyBanner && !heroVisible && !premiumBannerVisible
  const active = pickHomeMessage({
    payment_recovery: !!recovery,
    pass_expired: !!passExpired,
    pass_renew: !!passRenew,
    persistent_offer: !moneyBanner && !!(hero || premiumBanner),
    discovery: discoveryHint,
  })
  return { active, moneyBanner, hero: heroVisible, premiumBanner: premiumBannerVisible, discoveryHint }
}
