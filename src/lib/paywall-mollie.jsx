/* paywall-mollie.jsx — code provider Mollie, chargé à la demande.
 * Fonctions impératives (pas de hooks) appelées depuis PremiumModalBody via
 * import() dynamique. Aucun prix, aucun secret, aucun endpoint modifié —
 * seulement le même code déplacé hors du chunk principal du modal.
 */

// Monte les composants Mollie card (holder/number/expiry/cvc) dans les refs DOM.
// Retourne une fonction de nettoyage (démontage des composants).
export function mountMollieComponents({
  M,
  molHolderRef,
  molNumberRef,
  molExpiryRef,
  molCvcRef,
  mollieCardRef,
  payMountedRef,
}) {
  if (!M || !molHolderRef.current || !molNumberRef.current) return () => {}
  const _molBg = "#0B2230"
  const styles = {
    base: {
      color: "#eef2f7",
      backgroundColor: _molBg,
      fontSize: "16px",
      fontWeight: "500",
      "::placeholder": { color: "rgba(255,255,255,.32)" },
    },
    valid: { color: "#7CE0B0", backgroundColor: _molBg },
    invalid: { color: "#FF8A66", backgroundColor: _molBg },
  }
  const holder = M.createComponent("cardHolder", styles)
  const number = M.createComponent("cardNumber", styles)
  const expiry = M.createComponent("expiryDate", styles)
  const cvc = M.createComponent("verificationCode", styles)
  holder.mount(molHolderRef.current)
  number.mount(molNumberRef.current)
  expiry.mount(molExpiryRef.current)
  cvc.mount(molCvcRef.current)
  mollieCardRef.current = { holder, number, expiry, cvc }
  payMountedRef.current = true
  return () => {
    try { holder.unmount() } catch (_) {}
    try { number.unmount() } catch (_) {}
    try { expiry.unmount() } catch (_) {}
    try { cvc.unmount() } catch (_) {}
    mollieCardRef.current = null
    payMountedRef.current = false
  }
}

// Wallet redirect Mollie (checkout hébergé) — Apple Pay / Google Pay fallback.
// Même logique qu'avant, déplacée à l'identique.
export async function walletRedirect({
  method,
  passCtxRef,
  payEmailRef,
  setPayBusy,
  setPayError,
  setPayRedirecting,
  source,
  lang,
  sgReferredBy,
  sgMyReferralCode,
  submitLead,
  localStorage,
  sessionStorage,
  track,
  fetch,
  window,
  _t,
  setPayStep,
}) {
  const _pc = passCtxRef.current
  const email = ((payEmailRef.current && payEmailRef.current.value) || "").trim()
  const plan = _pc ? _pc.pass : "capture"
  setPayBusy(true)
  setPayError("")
  if (!_pc) {
    setPayBusy(false)
    setPayError(_t(lang, "Choisis d'abord un passe.", "Choose a pass first.", "Elige primero un pase."))
    return
  }
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    try { submitLead(email, "onsite_wallet") } catch (_) {}
    try { localStorage.setItem("sg_email", email) } catch (_) {}
  }
  let _wStage = "create_payment", _wHttp = null, _wReason = null
  try {
    const _refBy = sgReferredBy(), _myRef = sgMyReferralCode()
    const body = {
      action: "create_payment",
      paymentMethod: method,
      pass: _pc.pass,
      cents: _pc.cents,
      cur: _pc.cur,
      email,
      source: source || "unknown",
      lang,
      referredBy: _refBy,
      myReferralCode: _myRef,
      consent: { accepted: true, v: "2026-06-29", lang },
    }
    const r = await fetch("/api/mollie.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    _wHttp = r.status
    const d = await r.json().catch(() => ({}))
    if (!r.ok || d.error || (!d.paymentId && !d.subscriptionId)) {
      const errMsg = d.error || ""
      let userMsg
      if (/Unauthorized|Invalid Authorization|api_key/i.test(errMsg)) {
        userMsg = _t(lang, "Le paiement est temporairement indisponible. Réessaie dans quelques instants.", "Payment is temporarily unavailable. Please try again shortly.", "El pago no está disponible temporalmente. Intenta de nuevo en unos instantes.")
      } else if (/price tamper|Prix invalide/i.test(errMsg)) {
        userMsg = _t(lang, "Le prix a été modifié. Réessaie depuis le début.", "The price was modified. Please restart the checkout.", "El precio fue modificado. Reinicia el pago.")
      } else if (/already in progress|déjà en cours/i.test(errMsg)) {
        userMsg = _t(lang, "Un paiement est déjà en cours pour cette commande. Attends quelques secondes ou réessaie.", "A payment is already in progress for this order. Wait a few seconds or retry.", "Ya hay un pago en curso para este pedido. Espera unos segundos o reintenta.")
      } else {
        userMsg = d.error || _t(lang, "Paiement impossible. Réessaie.", "Payment failed. Retry.", "Pago imposible. Reintenta.")
      }
      _wReason = "create_payment:http_" + r.status + ":" + String(d.code || d.error_code || d.status || (errMsg ? "server_error" : "empty_error")).replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 30)
      throw new Error(userMsg)
    }
    track("sg_pay_wallet_start", { plan, provider: d.provider || "mollie", method, pass: _pc ? _pc.pass : null })
    if (d.checkoutUrl) {
      try {
        sessionStorage.setItem("sg_mollie_pending", JSON.stringify({ paymentId: d.paymentId, plan, pass: _pc ? _pc.pass : null, days: _pc ? _pc.days: null, email }))
        localStorage.setItem("sg_mollie_pending", JSON.stringify({ paymentId: d.paymentId, plan, pass: _pc ? _pc.pass : null, days: _pc ? _pc.days: null, email }))
      } catch (_) {}
      setPayRedirecting(true)
      window.location.href = d.checkoutUrl
      return
    }
    _wStage = "payment_status"
    _wHttp = null
    const cr = await fetch("/api/mollie.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "payment_status", paymentId: d.paymentId, email }),
    })
    _wHttp = cr.status
    const cd = await cr.json().catch(() => ({}))
    if (cd.terminal && cd.status) {
      _wReason = "payment_status:terminal_" + String(cd.status).replace(/[^a-z_]/gi, "_").slice(0, 16)
      const statusMsg = {
        canceled: _t(lang, "Paiement annulé", "Payment canceled", "Pago cancelado"),
        expired: _t(lang, "Paiement expiré", "Payment expired", "Pago expirado"),
        failed: _t(lang, "Paiement échoué", "Payment failed", "Pago fallido"),
      }
      throw new Error(statusMsg[cd.status] || _t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
    }
    if (!cd.paid) {
      _wReason = "payment_status:http_" + cr.status + ":unpaid"
      throw new Error(_t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
    }
    if (cd.granted !== true) {
      _wReason = "payment_status:http_" + cr.status + ":activation_pending"
      throw new Error(_t(lang, "Paiement reçu. Activation en cours : reviens dans un instant.", "Payment received. Activation in progress: come back in a moment.", "Pago recibido. Activación en curso: vuelve en un momento."))
    }
    localStorage.setItem("sg_email", email)
    if (cd.passEnd) localStorage.setItem("sg_premium_pass_end", String(cd.passEnd))
    setPayBusy(false)
    setPayStep(true)
  } catch (e) {
    setPayBusy(false)
    const msg = (e && e.message) ? String(e.message) : ""
    setPayError(msg || _t(lang, "Paiement impossible. Réessaie.", "Payment failed. Retry.", "Pago imposible. Reintenta."))
    try { setPayStep(true) } catch (_) {}
    const _reason = _wReason || (_wStage + ":network_or_client")
    track("sg_pay_onsite_error", { plan, provider: "mollie", method, message: msg.slice(0, 90), http_status: _wHttp, reason: _reason })
    track("sg_payment_failed", { plan, source: source || "unknown", provider: "mollie", method, http_status: _wHttp, reason: _reason })
  }
}
