// src/lib/pay/paypal-setup.cjs
// Rend le bouton d'abo PayPal quand l'écran paiement s'ouvre (abo only ;
// les passes restent en capture). Appelé UNIQUEMENT quand PAY_PROVIDER==="paypal"
// et payStep=true, via import() dynamique depuis PremiumModal.
import { loadPayPalSdk } from "../../Sargasses_PROD.jsx"

export function setupPayPal(ctx) {
  const {
    loadPayPalSdk, paypalBtnRef, payReadyRef, setPayReady, payPlanRef, payEmailRef,
    PAYPAL_CLIENT_ID, PAYPAL_PLANS, IS_NEW_REGION, REGION, source,
    onActivated, onClose, submitLead, track, _t, lang, setPayError,
  } = ctx

  let cancelled = false
  ;(async () => {
    try {
      await loadPayPalSdk(PAYPAL_CLIENT_ID)
      if (cancelled || !paypalBtnRef.current || !window.paypal) return
      try { paypalBtnRef.current.replaceChildren() } catch (_) {} // re-render propre
      payReadyRef.current = true
      setPayReady(true)
      const plan = payPlanRef.current === "annual" ? "annual" : "monthly"
      const isl = IS_NEW_REGION
        ? REGION.id
        : (typeof window !== "undefined" && window.location.hostname.includes("guadeloupe") ? "gp" : "mq")
      window.paypal.Buttons({
        style: { layout: "vertical", color: "gold", shape: "pill", label: "subscribe" },
        createSubscription: (d, actions) => actions.subscription.create({
          plan_id: PAYPAL_PLANS[plan],
          custom_id: (isl + "_" + plan + "_" + (source || "unknown")).slice(0, 127),
        }),
        onApprove: (d) => {
          const email = ((payEmailRef.current && payEmailRef.current.value) || localStorage.getItem("sg_email") || "").trim()
          try {
            localStorage.setItem("sg_email", email)
            localStorage.setItem("sg_premium", "1")
            if (email) localStorage.setItem("sg_premium_email", email)
          } catch (_) {}
          try { submitLead(email, "paypal_sub") } catch (_) {}
          try {
            fetch("/api/paypal.php", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "confirm_subscription", subscriptionId: d.subscriptionID, email, plan }),
            }).catch(() => {})
          } catch (_) {}
          track("sg_conversion", { session_id: d.subscriptionID, method: "paypal", plan })
          onActivated && onActivated()
          onClose && onClose()
        },
        onError: (err) => {
          try { console.error("paypal onError", err) } catch (_) {}
          setPayError(_t(lang, "PayPal n'a pas pu démarrer. Réessaie.", "PayPal couldn't start. Retry.", "PayPal no pudo iniciar. Reintenta."))
          track("sg_pay_onsite_error", { plan, provider: "paypal", message: String((err && err.message) || err).slice(0, 120) })
          track("sg_payment_failed", { plan, source: source || "unknown", provider: "paypal", reason: String((err && err.message) || "unknown").slice(0, 50) })
        },
      }).render(paypalBtnRef.current)
    } catch (e) {
      if (!cancelled) {
        setPayError(_t(lang, "PayPal n'a pas pu démarrer. Réessaie.", "PayPal couldn't start. Retry.", "PayPal no pudo iniciar. Reintenta."))
      }
    }
  })()

  return () => { cancelled = true }
}
