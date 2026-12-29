// ── Z-Index Scale centralisé (2026-12-29) ──
// Orchestre le stacking des popups/modals/overlays sans ambiguïté.
// Toute modification doit passer par ce fichier unique.
//
// Gamme d'applications :
//   1000  : toasts / notifications éphémères
//   1010  : bannières cookies (doit être au-dessus de tout contenu)
//   1020  : skeletons de chargement
//   1030  : FAB, indicateurs de chargement
//   1040  : bandeaux informatifs (PremiumBanner)
//   1050  : modals / popups standards (Conditions, BeachSheet, WorldMap freshness)
//   1060  : modals en contexte "story" (StoryScenes, VerticalesMap chrome)
//   1070  : modals secondaires / Détails
//   1100  : modals Premium (PremiumModal, pass storefront)
//   1150  : popovers / overlays complexes
//   1200  : sheets / panoramas détaillés (ChasseHome detail, BadgesSheet)
//   1300  : WeekHub, panoramas étendus
//   1400  : popups haute priorité (paywall, payErrorModal)
//   1450  : modales "lourdes" (PaidOnboarding, WelcomePoste)
//   1460  : états SSR / articles
//   1470+ : réservés / empilements spéciaux
//   9999  : urgence / overrides temporaires
//  99999 : overrides absolus (never use in production)

export const ZINDEX = {
  // Base & layout
  base: 0,

  // Conteneurs de surface
  cookieBanner: 1010,          // Doit être au-dessus de tout contenu
  skeleton: 1020,              // Loaders squelettiques
  fab: 1030,                   // Floating action buttons
  premiumBanner: 1040,         // Bandeaux premium (non-modal)
  modalStandard: 1050,         // Modals/popups standards (Conditions, BeachSheet, etc.)
  modalStory: 1060,            // Modals "story" contexte (VerticalesMap chrome, StoryScenes)
  modalSecondary: 1070,        // Modals secondaires / détails
  modalPremium: 1100,          // Modals Premium (PremiumModal, pass storefront)
  popover: 1150,               // Popovers & overlays complexes
  sheetDetail: 1200,           // Sheets/detailés (ChasseHome detail, BadgesSheet)
  sheetWeek: 1300,             // WeekHub, panoramas étendus
  popupHigh: 1400,             // Popups haute priorité (paywall, payErrorModal)
  modalHeavy: 1450,            // Modales "lourdes" (PaidOnboarding, WelcomePoste)
  modalSSR: 1460,              // États SSR / articles
  // Réservé aux overrides urgents
  emergency: 9999,
  // Jamais utiliser en production
  absolute: 99999,
}

// Helper pour obtenir le prochain z-index disponible au-dessus d'un given
export function nextZIndex(above = ZINDEX.modalStandard) {
  const keys = Object.values(ZINDEX).sort((a, b) => a - b)
  const idx = keys.findIndex(k => k > above)
  return idx >= 0 ? keys[idx] : ZINDEX.emergency
}

// Ensure only ONE modal/popup of a given "stack group" is open at a time.
// Utilisation : wraps l'ouverture de modales dans usePopupStack('group-name')
// Nettoie automatiquement les anciennes instances ouvrières.
export function usePopupStack(stackGroup) {
  const [isOpen, setIsOpen] = React.useState(false)
  const ref = React.useRef(null)

  React.useEffect(() => {
    // S'abonner au gestionnaire global d'exclusion mutuelle
    const handler = (event) => {
      if (event.detail.group === stackGroup && event.detail.isOpen && isOpen) {
        // Fermer celui-ci si un autre de même groupe s'ouvre
        setIsOpen(false)
      }
    }
    window.addEventListener('popup-stack-event', handler)
    return () => {
      window.removeEventListener('popup-stack-event', handler)
    }
  }, [stackGroup, isOpen])

  const open = React.useCallback(() => {
    setIsOpen(true)
    try { window.dispatchEvent(new CustomEvent('popup-stack-event', { detail: { group: stackGroup, isOpen: true } })) } catch (_) {}
  }, [stackGroup])

  const close = React.useCallback(() => {
    setIsOpen(false)
    try { window.dispatchEvent(new CustomEvent('popup-stack-event', { detail: { group: stackGroup, isOpen: false } })) } catch (_) {}
  }, [stackGroup])

  return { isOpen, open, close, ref }
}