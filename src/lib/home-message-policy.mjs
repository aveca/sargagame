/**
 * Politique de SURFACE UNIQUE du premier écran
 * (mission SARG-HOME-FIRSTSCREEN-OVERHAUL-20261216-01, étendue
 * 2026-12-28 : popups empilées vues en capture Guadeloupe desktop —
 * PushPrimer + PremiumBanner + toast de sortie + bannière cookies
 * simultanés sur fond vide).
 *
 * UNE seule surface incitative visible à la fois. Ordre STRICT :
 *   1. cookie_consent    — consentement cookies (légal) : tant que le
 *                          choix n'est pas fait, push / exit / premium /
 *                          hero / bandeaux pass / découverte sont DIFFÉRÉS
 *                          (pas consommés : ils reviennent après le choix)
 *   2. payment_recovery  — reprise de paiement (panier abandonné < 24 h)
 *   3. pass_expired      — pass terminé (reprends ton accès)
 *   4. pass_renew        — pass actif à < 3 jours de la fin
 *   5. persistent_offer  — offre persistante : hero d'accueil OU bandeau
 *                          premium, JAMAIS les deux
 *   6. exit_intent       — carte/toast d'intention de sortie
 *   7. push_primer       — soft-ask notifications
 *   8. discovery         — découverte (indice « Tape une plage »)
 *
 * Une surface transitoire (exit, push) ne s'affiche donc que si
 * AUCUNE autre surface n'est candidate (`transientAllowed` : ni
 * cookies en attente, ni bandeau pass, ni hero, ni bandeau
 * premium). Les déclencheurs consultent `transientAllowed` AVANT
 * de consommer leur garde 1×/session : une surface différée n'est
 * pas brûlée, elle peut s'admettre plus tard (après le choix
 * cookies, la fermeture du hero ou du bandeau premium). Si une
 * surface prioritaire apparaît pendant qu'une transitoire est à
 * l'écran, celle-ci se masque sans être consommée.
 *
 * Les statuts de données (fraîcheur satellite, mesure en retard) ne sont PAS des
 * incitations : ils ne participent pas à cette politique et restent affichés.
 *
 * Rollback : chaque surface garde son flag existant (?homeherov2=0,
 * ?pbanner=0, ?mapchrome=0, ?passrenew=0, ?exit_veilleur=0,
 * ?exitnudge=0). Ce module ne fait que décider laquelle des surfaces
 * déjà rollbackables s'affiche.
 */

export const HOME_MESSAGE_PRIORITY = Object.freeze([
  "cookie_consent",
  "payment_recovery",
  "pass_expired",
  "pass_renew",
  "persistent_offer",
  "exit_intent",
  "push_primer",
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
 * @param {boolean} state.cookiePending consentement cookies pas encore choisi
 * @param {boolean} state.recovery      bandeau de reprise de paiement éligible
 * @param {boolean} state.passExpired   bandeau pass expiré éligible
 * @param {boolean} state.passRenew     bandeau renouvellement éligible
 * @param {boolean} state.hero         hero d'accueil éligible (conditions de base)
 * @param {boolean} state.premiumBanner bandeau premium réellement affichable
 *                                      (conditions de base ET aucun bloqueur :
 *                                      fiche ouverte, modale, hero plein écran…)
 * @param {boolean} state.exitIntent   surface de sortie candidate (carte
 *                                      Veilleur / bande email / toast pass)
 * @param {boolean} state.pushPrimer   soft-ask push candidat
 * @param {boolean} state.discovery    indice de découverte éligible
 * @returns {{active:string|null, cookieConsent:boolean, moneyBanner:boolean,
 *            hero:boolean, premiumBanner:boolean, exitIntent:boolean,
 *            pushPrimer:boolean, discoveryHint:boolean,
 *            transientAllowed:boolean}}
 *   `transientAllowed` = une surface transitoire (exit/push) peut
 *   s'admettre maintenant (aucune autre surface candidate). Les
 *   déclencheurs le consultent AVANT de consommer leur garde
 *   1×/session : différer, jamais brûler.
 */
export function resolveHomeMessages(state = {}) {
  const {
    cookiePending = false,
    recovery = false, passExpired = false, passRenew = false,
    hero = false, premiumBanner = false,
    exitIntent = false, pushPrimer = false, discovery = false,
  } = state
  const cookieConsent = !!cookiePending
  const moneyCandidate = !!(recovery || passExpired || passRenew)
  const moneyBanner = moneyCandidate && !cookieConsent
  const heroVisible = !!hero && !cookieConsent && !moneyCandidate
  // Transitoires (exit, push) : seulement si aucune autre surface
  // n'est candidate. Exit passe avant push, jamais les deux.
  const transientAllowed = !cookieConsent && !moneyCandidate && !hero && !premiumBanner
  const exitVisible = !!exitIntent && transientAllowed
  const pushVisible = !!pushPrimer && transientAllowed && !exitVisible
  const premiumBannerVisible = !!premiumBanner && !cookieConsent && !moneyCandidate
    && !heroVisible
  const discoveryHint = !!discovery && transientAllowed && !exitVisible && !pushVisible
  const active = cookieConsent ? "cookie_consent"
    : recovery ? "payment_recovery"
    : passExpired ? "pass_expired"
    : passRenew ? "pass_renew"
    : heroVisible || premiumBannerVisible ? "persistent_offer"
    : exitVisible ? "exit_intent"
    : pushVisible ? "push_primer"
    : discoveryHint ? "discovery"
    : null
  return {
    active, cookieConsent, moneyBanner,
    hero: heroVisible, premiumBanner: premiumBannerVisible,
    exitIntent: exitVisible, pushPrimer: pushVisible,
    discoveryHint, transientAllowed,
  }
}
