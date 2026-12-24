/* paywall-stripe.jsx — code provider Stripe, chargé à la demande.
 * Fonctions impératives (pas de hooks) appelées depuis PremiumModalBody via
 * import() dynamique. Aucun prix, aucun secret, aucun endpoint modifié —
 * seulement le même code déplacé hors du chunk principal du modal.
 */

// Préchauffe Stripe.js + Elements + Payment Element dans l'overlay caché.
// Retourne une fonction d'annulation (rejet silencieux de la promise en cours).
export function prewarmStripe({
  fetch,
  loadStripeJs,
  STRIPE_PK,
  payDivRef,
  expressDivRef,
  payMountedRef,
  payReadyRef,
  setPayReady,
  elementsRef,
  setupSecretRef,
  stripeRef,
  payPrewarmPromiseRef,
  IS_NEW_REGION,
  REGION,
  lang,
  window,
}) {
  if (payDivRef.current && payMountedRef.current) return () => {}
  const prewarm = async () => {
    const [r] = await Promise.all([
      fetch("/api/create-checkout.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "setup" }),
      }),
      loadStripeJs(),
    ])
    if (!r.ok) throw new Error("http " + r.status)
    const { clientSecret } = await r.json()
    if (!clientSecret) throw new Error("no clientSecret")
    setupSecretRef.current = clientSecret
    stripeRef.current = window.Stripe(STRIPE_PK)
    elementsRef.current = stripeRef.current.elements({
      clientSecret,
      locale: lang,
      appearance: {
        theme: "night",
        variables: {
          colorPrimary: "#FFC72C",
          colorBackground: "#13261F",
          colorText: "#e6edf3",
          colorDanger: "#E8522A",
          borderRadius: "12px",
          fontSizeBase: "15px",
        },
      },
    })
    if (!payMountedRef.current && payDivRef.current) {
      const brandName = IS_NEW_REGION
        ? ((lang === "es" ? "Sargazo " : "Sargassum ") + String(REGION.name || ""))
        : "Sargasses Martinique"
      const pe = elementsRef.current.create("payment", {
        layout: "tabs",
        business: { name: brandName },
        ...(IS_NEW_REGION ? { defaultValues: { billingDetails: { address: { country: REGION.countryCode || "US" } } } } : {}),
      })
      pe.mount(payDivRef.current)
      pe.on("ready", () => { payReadyRef.current = true; setPayReady(true) })
      try {
        const ece = elementsRef.current.create("expressCheckout")
        ece.mount(expressDivRef.current)
        ece.on("confirm", (ev) => {
          try {
            const em = ev?.billingDetails?.email
            if (em && payDivRef.current && !payDivRef.current.value) { /* no-op, email handled elsewhere */ }
          } catch (_) { /* wallets indisponibles : la carte suffit */ }
        })
      } catch (_) { /* wallets indisponibles : la carte suffit */ }
      payMountedRef.current = true
    }
  }
  payPrewarmPromiseRef.current = prewarm()
  payPrewarmPromiseRef.current.catch(() => {})
  return () => { /* no-op : prewarm fire-and-forget */ }
}

// Paiement Stripe on-site (pass one-time, pay_once).
// Retourne true si le paiement a abouti (appelle onActivated/onClose lui-même).
export async function stripePayment({
  elementsRef,
  stripeRef,
  setupSecretRef,
  email,
  passCtxRef,
  lang,
  source,
  setPayBusy,
  setPayError,
  setPaySuccess,
  onActivated,
  onClose,
  track,
  fetch,
  window,
  localStorage,
  _t,
}) {
  const { error: subErr } = await elementsRef.current.submit()
  if (subErr) throw subErr
  const { error, setupIntent } = await stripeRef.current.confirmSetup({
    elements: elementsRef.current,
    clientSecret: setupSecretRef.current,
    redirect: "if_required",
    confirmParams: {
      return_url: window.location.origin + "/?setup_return=1",
      payment_method_data: { billing_details: { email } },
    },
  })
  if (error) throw error
  const _pc = passCtxRef.current
  if (_pc) {
    const pr = await fetch("/api/create-checkout.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pay_once", email, pass: _pc.pass, cents: _pc.cents, setupIntentId: setupIntent.id, lang, source: source || "unknown" }),
    })
    const pd = await pr.json().catch(() => ({}))
    if (!pr.ok || pd.error || !pd.paymentIntentId) throw new Error(pd.error || "pay_once failed")
    if (pd.paymentFailed) throw new Error(_t(lang, "Carte refusée. Essaie une autre carte.", "Card declined. Try another card.", "Tarjeta rechazada. Prueba otra tarjeta."))
    if (pd.requiresAction && pd.piClientSecret) {
      const { error: payErr, paymentIntent } = await stripeRef.current.confirmCardPayment(pd.piClientSecret)
      if (payErr) throw payErr
      if (paymentIntent && paymentIntent.status !== "succeeded" && paymentIntent.status !== "processing") {
        throw new Error(_t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
      }
    }
    localStorage.setItem("sg_email", email)
    localStorage.setItem("sg_premium_pass_end", String(Date.now() + (_pc.days || 7) * 86400000))
    track("sg_conversion", { session_id: pd.paymentIntentId, method: "onsite_pass", plan: _pc.pass, pass_days: _pc.days })
    setPayBusy(false)
    setPaySuccess(true)
    onActivated?.()
    onClose()
    return true
  }
  throw new Error(_t(lang, "Choisis un passe pour payer.", "Choose a pass to pay.", "Elige un pase para pagar."))
}
