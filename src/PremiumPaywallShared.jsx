/* PremiumPaywallShared — helpers partagés entre les chunks du paywall (PassStorefront,
 * B2BModal, WorldPaywall, ComicPaywall, PremiumModalBody).
 * Code déplacé À L'IDENTIQUE depuis PremiumModal.jsx. Aucun prix, offre, caisse
 * ni secret touché. */
import { useEffect } from "react"
import * as SG from "./Sargasses_PROD.jsx"
const { _t, IS_NEW_REGION } = SG

/* SG-P1-002 — query ORIGINE (voir PremiumModal.jsx:38-46 pour le contexte).
   Fallback location.search préserve le comportement historique des parcours
   par clic. */
export const SG_QS = () => { try { return (window.__SG_INITIAL_QS || window.location.search || "") } catch (_) { return "" } }

// Comparatif Gratuit/Premium — rollback ?premiumcompare=0.
export const compareTableOn = (() => { try { return !/[?&]premiumcompare=0(?:&|$)/.test(SG_QS()) } catch (_) { return true } })()

// ── CompareRow / CompareTable — définition unique (TASK-P1-014) ─────────────
export const CompareRow = ({ label, free, pro, ink, lang }) => (
  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", alignItems: "center", borderTop: `1px solid ${ink ? "rgba(13,11,20,.12)" : "rgba(255,255,255,.04)"}`, padding: "7px 4px", gap: 4 }}>
    <div style={{ color: ink ? "rgba(13,11,20,.75)" : "rgba(255,255,255,.5)", fontSize: 14 }}>{label}</div>
    <div style={{ textAlign: "center", color: free ? (ink ? "#15803D" : "#22C55E") : (ink ? "#B42318" : "#E8522A"), fontSize: 14 }}><span aria-hidden="true">{free ? "✓" : "✗"}</span><span style={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap" }}>{_t(lang, free ? "inclus" : "non inclus", free ? "included" : "not included", free ? "incluido" : "no incluido")}</span></div>
    <div style={{ textAlign: "center", color: pro ? (ink ? "#15803D" : "#22C55E") : (ink ? "#B42318" : "#E8522A"), fontSize: 14 }}><span aria-hidden="true">{pro ? "✓" : "✗"}</span><span style={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0,0,0,0)", whiteSpace: "nowrap" }}>{_t(lang, pro ? "inclus" : "non inclus", pro ? "included" : "not included", pro ? "incluido" : "no incluido")}</span></div>
  </div>
)

export const CompareTable = ({ lang, ink }) => (
  <div style={{ marginTop: 12, fontSize: 14, color: ink ? "rgba(13,11,20,.75)" : "rgba(234,247,244,.72)", border: `1px solid ${ink ? "rgba(13,11,20,.18)" : "rgba(255,255,255,.08)"}`, borderRadius: 10, overflow: "hidden" }}>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", textAlign: "center", background: ink ? "rgba(13,11,20,.05)" : "rgba(255,255,255,.03)" }}>
      <div style={{ padding: "8px 4px", color: ink ? "rgba(13,11,20,.4)" : "rgba(255,255,255,.4)" }}></div>
      <div style={{ padding: "8px 4px", fontWeight: 600, color: ink ? "#5A3A00" : "#FFC72C" }}>{_t(lang, "Gratuit", "Free", "Gratis")}</div>
      <div style={{ padding: "8px 4px", fontWeight: 600, color: ink ? "#0d0b14" : "#fff" }}>{_t(lang, "Premium", "Premium", "Premium")}</div>
    </div>
    <CompareRow lang={lang} ink={ink} label={_t(lang, "Verdict jour", "Daily verdict", "Veredicto diario")} free={true} pro={true} />
    <CompareRow lang={lang} ink={ink} label={_t(lang, "Prévision 7 jours", "7-day forecast", "Pronóstico 7 días")} free={false} pro={true} />
    <CompareRow lang={lang} ink={ink} label={_t(lang, "Alerte si ta plage bascule", "Alert when your beach flips", "Alerta si tu playa cambia")} free={false} pro={true} />
    <CompareRow lang={lang} ink={ink} label={_t(lang, "Détail complet de la plage", "Full beach detail", "Detalle completo de la playa")} free={true} pro={true} />
  </div>
)

// Skeleton during prewarm — premium golden-hour shimmer
export const PremiumModalSkeleton = () => (
  <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: 16 }}>
    <div style={{ height: 14, borderRadius: 999, background: "linear-gradient(90deg,rgba(255,199,44,.06) 25%,rgba(255,199,44,.14) 50%,rgba(255,199,44,.06) 75%)", backgroundSize: "200% 100%", animation: "sg-skeleton 1.5s ease-in-out infinite", width: "40%" }} />
    <div style={{ height: 28, borderRadius: 8, background: "linear-gradient(90deg,rgba(255,255,255,.04) 25%,rgba(255,255,255,.10) 50%,rgba(255,255,255,.04) 75%)", backgroundSize: "200% 100%", animation: "sg-skeleton 1.5s ease-in-out infinite" }} />
    <div style={{ height: 14, borderRadius: 999, background: "linear-gradient(90deg,rgba(255,255,255,.03) 25%,rgba(255,255,255,.08) 50%,rgba(255,255,255,.03) 75%)", backgroundSize: "200% 100%", animation: "sg-skeleton 1.5s ease-in-out infinite", width: "70%" }} />
    {[1, 2].map(i => (<div key={i} style={{ height: 56, borderRadius: 14, border: "1px solid rgba(255,255,255,.08)", background: "linear-gradient(90deg,rgba(255,255,255,.03) 25%,rgba(255,255,255,.07) 50%,rgba(255,255,255,.03) 75%)", backgroundSize: "200% 100%", animation: "sg-skeleton 1.5s ease-in-out infinite" }} />))}
    <div style={{ height: 48, borderRadius: 14, border: "1.5px solid rgba(255,199,44,.25)", background: "linear-gradient(90deg,rgba(255,199,44,.06) 25%,rgba(255,199,44,.12) 50%,rgba(255,199,44,.06) 75%)", backgroundSize: "200% 100%", animation: "sg-skeleton 1.5s ease-in-out infinite" }} />
  </div>
)

// Route de la page « fiabilité » selon région/langue (miroir de reliabilityHref
// dans Sargasses_PROD.jsx, non exporté) : MQ/GP → /fiabilite/, régions US → EN/ES.
export const _relHref = (l) => IS_NEW_REGION ? (l === "es" ? "/fiabilidad/" : "/reliability/") : "/fiabilite/"

// useModalA11y — plancher a11y des modales du chemin de l'argent (paywall B2C + B2BModal).
export function useModalA11y(panelRef, onClose, escClose = true) {
  useEffect(() => {
    const panel = panelRef.current
    const prevFocus = (typeof document !== "undefined" && document.activeElement) || null
    const SEL = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
    const focusables = () => panel ? Array.prototype.filter.call(panel.querySelectorAll(SEL), el => el.offsetParent !== null || el === document.activeElement) : []
    try {
      if (panel && !panel.contains(document.activeElement)) {
        const f = focusables(); (f[0] || panel).focus && (f[0] || panel).focus()
      }
    } catch (_) {}
    const onKey = e => {
      const inOther = (() => { try { const t = e.target; const d = t && t.closest && t.closest('[role="dialog"][aria-modal="true"]'); return d && panel && d !== panel && !panel.contains(d) } catch (_) { return false } })()
      if (e.key === "Escape") { if (escClose && !inOther) { e.stopPropagation(); onClose && onClose() } return }
      if (e.key !== "Tab" || !panel || inOther) return
      const f = focusables(); if (!f.length) { e.preventDefault(); return }
      const first = f[0], last = f[f.length - 1], a = document.activeElement
      if (e.shiftKey && (a === first || !panel.contains(a))) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener("keydown", onKey, true)
    return () => { document.removeEventListener("keydown", onKey, true); try { prevFocus && prevFocus.focus && prevFocus.focus() } catch (_) {} }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
