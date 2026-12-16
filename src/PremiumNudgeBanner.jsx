// src/PremiumNudgeBanner.jsx — P0 « Bannière premium persistante » (.ai/tasks.md) :
// bandeau sticky bas, visible partout pour un non-premium, dismissible (localStorage).
// Le CTA ouvre le paywall EXISTANT via onPremium("premium_nudge") → openPremium
// (aucun chemin de paiement nouveau ; les prix exacts sont affichés par le paywall).
// Rollback : ?pnudge=0. QA/démo : ?pnudge=1.
import React, { useEffect, useState } from "react"
import { PREMIUM_NUDGE_DISMISS_KEY, isPremiumNudgeVisible } from "./lib/premium-nudge.mjs"

function tt(lang, fr, en, es) { return lang === "es" ? es : lang === "en" ? en : fr }

function readDismissed() {
  try { return localStorage.getItem(PREMIUM_NUDGE_DISMISS_KEY) === "1" } catch (_) { return false }
}

export default function PremiumNudgeBanner({ lang, isPremium, hidden, onPremium, track }) {
  const [dismissed, setDismissed] = useState(readDismissed)
  const [gone, setGone] = useState(false)
  let search = ""
  try { search = window.location.search } catch (_) {}
  const visible = !gone && isPremiumNudgeVisible({ isPremium, hidden, dismissed, search })
  useEffect(() => {
    if (!visible) return
    try {
      if (sessionStorage.getItem("sg_pnudge_seen")) return
      sessionStorage.setItem("sg_pnudge_seen", "1")
      track && track("sg_premium_nudge_view", {})
    } catch (_) {}
  }, [visible, track])
  if (!visible) return null
  const dismiss = () => {
    setGone(true); setDismissed(true)
    try { localStorage.setItem(PREMIUM_NUDGE_DISMISS_KEY, "1") } catch (_) {}
    try { track && track("sg_premium_nudge_dismiss", {}) } catch (_) {}
  }
  const open = () => {
    try { track && track("sg_premium_nudge_click", {}) } catch (_) {}
    if (onPremium) onPremium("premium_nudge")
  }
  return (
    <div data-testid="premium-nudge" style={{
      position: "fixed", left: "50%", transform: "translateX(-50%)",
      bottom: "calc(10px + var(--sg-consent-h,0px) + env(safe-area-inset-bottom, 0px))",
      zIndex: 1040, width: "min(92vw, 460px)", boxSizing: "border-box",
      display: "flex", alignItems: "center", gap: 8, padding: 8,
      borderRadius: 16, background: "#0B2230", border: "2.5px solid #0d0b14",
      boxShadow: "0 8px 24px rgba(0,0,0,.35)",
    }}>
      <button type="button" className="sg-paygold" onClick={open} style={{
        flex: 1, minWidth: 0, minHeight: 44, padding: "0 14px", borderRadius: 999,
        border: "none", cursor: "pointer", fontFamily: "inherit", fontWeight: 800,
        fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
      }}>
        {tt(lang, "Découvrir Premium", "Discover Premium", "Descubrir Premium")}
      </button>
      <button type="button" onClick={dismiss}
        aria-label={tt(lang, "Masquer le bandeau Premium", "Dismiss the Premium banner", "Ocultar el aviso Premium")}
        style={{
          flexShrink: 0, width: 44, height: 44, borderRadius: "50%", border: "none",
          background: "transparent", color: "rgba(255,255,255,.75)", cursor: "pointer",
          fontSize: 16, fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center",
        }}>
        ✕
      </button>
    </div>
  )
}
