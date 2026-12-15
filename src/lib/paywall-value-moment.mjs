/**
 * paywall-value-moment.mjs
 * Décision PURE du déclencheur d'offre « au moment de valeur »
 * (mission SARG-CRO-PAYWALL-TRIGGER-20261210-01).
 *
 * PROBLÈME MESURÉ (rapport funnel 2026-12-10, 2 702 sessions sur 14 j) :
 *   98,5 % des expositions du paywall viennent du bandeau stale de la carte
 *   `map_stale_offer` (978/993) — une surface AUTOMATIQUE, pas une intention ;
 *   seules 4,8 % des sessions fiche+verdict voient l'offre dans l'ordre ;
 *   la liste des prix ne convertit qu'à ~7 % en CTA ; une session paywall vaut
 *   ~9-11× plus qu'une session fiche en checkout attendu.
 *
 * VARIANTE testée : `value` = quand une fiche plage s'ouvre (verdict affiché :
 * courant, daté 12-36 h ou « à vérifier » explicite), l'offre EXISTANTE est
 * proposée à ce moment (une fois par session) au lieu de laisser le bandeau
 * stale être la seule porte. `control` = comportement actuel, inchangé.
 * Le statut n'est PAS un prérequis : l'offre est déjà découplée de la fraîcheur
 * (BUG-2026-015) et le paywall répond honnêtement au cas donnée-en-retard
 * (verrou paywall-stale-answer.test.cjs) ; exiger un verdict courant rendrait
 * le test inerte pendant les périodes stale, précisément celles mesurées.
 *
 * GARDE-FOUS : aucun prix, aucune offre, aucun checkout, aucun événement
 * nouveau. Le bandeau stale reste la porte de secours tant que la variante n'a
 * pas pu s'afficher (pas de fiche, statut non mesuré, paywall déjà ouvert,
 * offre déjà montrée). Zéro PII : seuls des identifiants de plage existants
 * transitent par le tracking déjà consenti.
 */

export const VALUE_MOMENT_TEST = "pw_value_moment"
export const VALUE_MOMENT_VARIANTS = ["control", "value"]
// 10 % de variante : le comportement stale reste majoritaire, l'échantillon se
// construit sans exposer la moitié du trafic à un changement de déclenchement.
export const VALUE_MOMENT_WEIGHTS = [0.9, 0.1]
export const VALUE_MOMENT_SOURCE = "value_moment_verdict"
export const VALUE_MOMENT_SHOWN_KEY = "sg_pwmoment_shown"
// Laisse le verdict se peindre avant l'offre : le moment de valeur doit être LU.
export const VALUE_MOMENT_DELAY_MS = 2000

/**
 * Override URL, prioritaire sur l'assignation A/B :
 *   ?pwmoment=0 → control (rollback), ?pwmoment=1 → value (QA).
 * Retourne null quand aucun override n'est demandé.
 */
export function valueMomentOverride(search) {
  const q = String(search || "")
  if (/[?&]pwmoment=0(?:&|$)/.test(q)) return "control"
  if (/[?&]pwmoment=1(?:&|$)/.test(q)) return "value"
  return null
}

/**
 * Faut-il armer le déclenchement value-moment maintenant ?
 * Ne connaît ni React ni le DOM : testable en Node.
 */
export function decideValueMomentTrigger({
  variant = "control",
  isPremium = false,
  ficheOpen = false,
  alreadyShown = false,
  paywallOpen = false,
} = {}) {
  if (variant !== "value") return { arm: false, reason: "control" }
  if (isPremium) return { arm: false, reason: "premium" }
  if (!ficheOpen) return { arm: false, reason: "no_fiche" }
  if (alreadyShown) return { arm: false, reason: "already_shown" }
  if (paywallOpen) return { arm: false, reason: "paywall_open" }
  return { arm: true, reason: "value_moment" }
}

/**
 * Le bandeau stale de la carte doit-il être supprimé ? Uniquement en variante
 * ET après que l'offre value-moment a RÉELLEMENT été affichée (sinon le stale
 * reste la porte de secours).
 */
export function shouldSuppressStaleOffer({ variant = "control", valueMomentShown = false } = {}) {
  return variant === "value" && valueMomentShown === true
}
