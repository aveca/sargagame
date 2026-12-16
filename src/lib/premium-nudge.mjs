// src/lib/premium-nudge.mjs — logique PURE du bandeau premium persistant
// (P0 « Bannière premium persistante », .ai/tasks.md). Aucun rendu ici : le
// composant src/PremiumNudgeBanner.jsx consomme ces helpers et
// tests/unit/premium-nudge-banner.test.cjs les exécute réellement.
//
// Aucun prix ici : src/lib/pricing.js reste HORS du chunk eager (cf. note
// d'import de Sargasses_PROD.jsx) et le paywall ouvert par le CTA affiche déjà
// les montants exacts de la grille officielle.
//
// Rollback : ?pnudge=0 masque le bandeau. ?pnudge=1 le force (QA/démo, même
// après dismiss).

export const PREMIUM_NUDGE_DISMISS_KEY = "sg_premium_nudge_dismissed"

export function premiumNudgeFlags(search) {
  const q = String(search || "")
  return {
    off: /[?&]pnudge=0/.test(q),
    force: /[?&]pnudge=1/.test(q),
    demo: /[?&]demo=1/.test(q),
  }
}

// Matrice de visibilité : jamais pour un premium, jamais quand un écran
// supérieur est ouvert (paywall, B2B, post-paiement), jamais après dismiss
// sauf force, jamais en mode vitrine (?demo=1) sauf force, jamais si ?pnudge=0.
export function isPremiumNudgeVisible({ isPremium, hidden, dismissed, search } = {}) {
  if (isPremium) return false
  if (hidden) return false
  const { off, force, demo } = premiumNudgeFlags(search)
  if (off) return false
  if (demo && !force) return false
  if (dismissed && !force) return false
  return true
}
