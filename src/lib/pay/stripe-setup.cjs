// src/lib/pay/stripe-setup.cjs
// Setup Stripe Elements + prewarm. Appelé UNIQUEMENT quand PAY_PROVIDER==="stripe",
// via import() dynamique depuis PremiumModal — le code Stripe ne fait pas partie
// du chunk principal du modal.
// ctx : toutes les refs et config nécessaires (passées depuis PremiumModal).
// Retourne la promesse de prewarm (assignée à payPrewarmPromiseRef par l'appelant).
import { loadStripeJs } from "../../Sargasses_PROD.jsx"

export function setupStripe(ctx) {
  const {
    loadStripeJs, setupSecretRef, stripeRef, STRIPE_PK, elementsRef, lang,
    payMountedRef, payDivRef, expressDivRef, payEmailRef, doSubscribeRef,
    IS_NEW_REGION, REGION, payReadyRef, setPayReady,
  } = ctx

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
    // Pré-mount dans l'overlay caché (toujours rendu) — ready pendant la lecture
    if (!payMountedRef.current && payDivRef.current) {
      const brandName = IS_NEW_REGION
        ? ((lang === "es" ? "Sargazo " : "Sargassum ") + String(REGION.name || ""))
        : "Sargasses Martinique"
      const pe = elementsRef.current.create("payment", {
        layout: "tabs",
        business: { name: brandName },
        ...(IS_NEW_REGION
          ? { defaultValues: { billingDetails: { address: { country: REGION.countryCode || "US" } } } }
          : {}),
      })
      pe.mount(payDivRef.current)
      pe.on("ready", () => { payReadyRef.current = true; setPayReady(true) })
      try {
        const ece = elementsRef.current.create("expressCheckout")
        ece.mount(expressDivRef.current)
        ece.on("confirm", (ev) => {
          try {
            const em = ev?.billingDetails?.email
            if (em && payEmailRef.current && !payEmailRef.current.value) payEmailRef.current.value = em
          } catch (_) {}
          doSubscribeRef.current()
        })
      } catch (_) { /* wallets indisponibles : la carte suffit */ }
      payMountedRef.current = true
    }
  }
  return prewarm()
}
