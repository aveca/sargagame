// src/lib/pay/mollie-setup.cjs
// Montage des composants Mollie (cardHolder, cardNumber, expiryDate, verificationCode).
// Appelé UNIQUEMENT quand PAY_PROVIDER==="mollie" et payStep=true,
// via import() dynamique depuis PremiumModal.
// Les composants Mollie INDIVIDUELS (au lieu du composant "card" combiné) : on contrôle
// 100% du thème + on pose NOS propres libellés → carte en thème SOMBRE premium.
export function setupMollie(ctx) {
  const {
    mollieRef, molHolderRef, molNumberRef, molExpiryRef, molCvcRef, mollieCardRef,
    payMountedRef,
  } = ctx

  if (!mollieRef.current || !molNumberRef.current) return
  if (payMountedRef.current) return

  const _molBg = "#0B2230"
  const styles = {
    base: { color: "#eef2f7", backgroundColor: _molBg, fontSize: "16px", fontWeight: "500", "::placeholder": { color: "rgba(255,255,255,.32)" } },
    valid: { color: "#7CE0B0", backgroundColor: _molBg },
    invalid: { color: "#FF8A66", backgroundColor: _molBg },
  }
  const M = mollieRef.current
  const holder = M.createComponent("cardHolder", { styles })
  const number = M.createComponent("cardNumber", { styles })
  const expiry = M.createComponent("expiryDate", { styles })
  const cvc = M.createComponent("verificationCode", { styles })
  holder.mount(molHolderRef.current)
  number.mount(molNumberRef.current)
  expiry.mount(molExpiryRef.current)
  cvc.mount(molCvcRef.current)
  mollieCardRef.current = { holder, number, expiry, cvc }
  payMountedRef.current = true
}
