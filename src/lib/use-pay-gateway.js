/* use-pay-gateway — logique de paiement extraite de PremiumModal.jsx (TASK-P2-001).
   Contient doSubscribe, walletRedirect, payWithWallet + état/ref associés.
   Aucun changement de logique de paiement : code déplacé à l'identique.
   Rollback : ?flag=0 (géré par l'appelant dans PremiumModal). */
import { useState, useEffect, useRef, useCallback } from "react"
import * as SG from "../Sargasses_PROD.jsx"
const {
  _t, track, submitLead, sgReferredBy, sgMyReferralCode,
  PAY_PROVIDER, PAY_CAPTURE_ONLY, PAY_CUR, STRIPE_PK,
} = SG

export function usePayGateway({
  lang,
  source,
  onActivated,
  onClose,
  // Refs partagées avec PremiumModal
  payPlanRef,
  payEmailRef,
  passCtxRef,
  payReadyRef,
  // État partagé (getters/setters)
  payBusy, setPayBusy,
  payError, setPayError,
  payStep, setPayStep,
  payRedirecting, setPayRedirecting,
  paySuccess, setPaySuccess,
  consentOk, setConsentOk,
  consentFlag,
  // Refs Stripe
  elementsRef, stripeRef, setupSecretRef,
  // Refs Mollie
  mollieRef, molHolderRef, molNumberRef, molExpiryRef, molCvcRef, payMountedRef,
  // Divers
  payPrewarmPromiseRef,
}) {
  // ── payEmail refs (capture email) ──────────────────────────────────────
  const payEmailCapturedRef = useRef("")
  const payEmailDebounceRef = useRef(null)

  const capturePayEmail = useCallback(() => {
    try {
      const email = (payEmailRef.current?.value || "").trim()
      if (!email || !email.includes("@") || !email.includes(".")) return
      if (payEmailCapturedRef.current === email) return
      payEmailCapturedRef.current = email
      try { localStorage.setItem("sg_email", email) } catch (_) {}
      try { submitLead(email, "pay_intent") } catch (_) {}
      try { localStorage.setItem("sg_checkout_abandoned", JSON.stringify({ email, ts: Date.now() })) } catch (_) {}
      try { track("sg_pay_email_captured", { plan: payPlanRef.current, source: source || "unknown" }) } catch (_) {}
    } catch (_) {}
  }, [source, payEmailRef, payPlanRef])

  const onPayEmailInput = useCallback(() => {
    clearTimeout(payEmailDebounceRef.current)
    payEmailDebounceRef.current = setTimeout(() => { capturePayEmail() }, 800)
  }, [capturePayEmail])

  const doSubscribe = useCallback(async () => {
    const plan = payPlanRef.current
    if (payBusy) return
    // Components pas encore prêts (SDK chargé ≠ composants montés chez Mollie) :
    // message clair au lieu de l'erreur SDK brute « Components are not yet loaded ».
    if (PAY_PROVIDER !== "paypal" && PAY_PROVIDER !== "mollie" && !PAY_CAPTURE_ONLY && !payReadyRef.current) {
      setPayError(_t(lang, "Le paiement sécurisé se charge… patiente un instant.", "Secure checkout is loading… one moment.", "El pago seguro está cargando… un momento."))
      return
    }
    const email = (payEmailRef.current?.value || "").trim()
    if (!email || !email.includes("@") || !email.includes(".")) {
      setPayError(_t(lang, "Entre ton email pour recevoir ton accès.", "Enter your email to receive your access.", "Introduce tu email para recibir tu acceso."))
      return
    }
    // Consentement requis sur le chemin Pass B2C payant (renonciation rétractation 14 j).
    // Pas de gate en capture (offre gratuite, pas de paiement) ni sur l'abo (passCtxRef null),
    // ni si le flag ?consent=0 désactive la case.
    if (consentFlag && !PAY_CAPTURE_ONLY && passCtxRef.current && !consentOk) {
      setPayError(_t(lang, "Coche la case pour activer ton accès immédiat.", "Tick the box to activate your immediate access.", "Marca la casilla para activar tu acceso inmediato."))
      return
    }
    // ── Mode CAPTURE : aucun paiement dispo → on enregistre l'email (waitlist) +
    // état succès. Relance à la réouverture (source 'mollie_waitlist'). ──────────
    if (PAY_CAPTURE_ONLY) {
      // GAP FREEMIUM : paiements indispo → on OFFRE 7j de premium contre l'email
      // (liste chaude + accroche au produit). Relance à la réouverture (source
      // 'gap_freemium') : « garde ton accès avec un pass ». Accès time-boxé = pas de
      // fuite premium permanente + urgence de conversion.
      setPayBusy(true); setPayError("")
      try { submitLead(email, "gap_freemium") } catch (_) {}
      try { localStorage.setItem("sg_email", email)
        localStorage.setItem("sg_premium_pass_end", String(Date.now() + 7 * 86400000)) } catch (_) {}
      track("sg_gap_freemium_unlock", { plan: payPlanRef.current, pass: passCtxRef.current ? passCtxRef.current.pass : null, source: source || "unknown" })
      setPayBusy(false); onActivated && onActivated(); onClose && onClose(); return
    }
    // Lane « paiement indirect par mails » : enrôle l'email haute-intention dans le
    // drip AVANT de tenter le paiement → récupérable si carte refusée / 3DS abandonné /
    // fermeture. NON-capture uniquement (en capture, gap_freemium ci-dessus suffit —
    // évite le double submitLead qui gonflait les métriques de 2× par déblocage).
    try { submitLead(email, "onsite_checkout") } catch (_) {}
    // P0.7 (2026-10-22) : début réel du checkout ON-SITE, tous providers. Avant ce
    // fix le funnel Apps Script ne comptait que sg_checkout_redirect (PayPal seul)
    // → métrique checkout=0 malgré les PAID réels. Mesure réparée.
    track("sg_checkout_started", { plan: payPlanRef.current || plan, source: source || "unknown", provider: PAY_PROVIDER })
    // ── Pont Mollie : hosted checkout ─────────────────────────────────────
    // Le Worker Cloudflare crée le paiement Mollie et renvoie l'URL de checkout.
    // Aucun token Mollie Components n'est nécessaire ici : le token était collecté
    // côté navigateur mais ignoré par le Worker, ce qui pouvait bloquer le paiement
    // avant même l'appel serveur. Mollie collecte désormais la carte sur son checkout
    // sécurisé et gère elle-même le 3DS/les wallets.
    if (PAY_PROVIDER === "mollie") {
      setPayBusy(true); setPayError("")
      let _httpStatus = 0
      try {
        const _pc = passCtxRef.current
        const _pcCur = _pc ? _pc.cur : undefined
        // Parrainage (Mollie) : transmet le code parrain + le mien (attribution
        // enregistrée côté serveur ; la récompense est appliquée au go-live Mollie,
        // cf. MOLLIE_MIGRATION.md — Mollie n'a pas de coupon/balance comme Stripe).
        const _refBy = sgReferredBy(), _myRef = sgMyReferralCode()
        const body = _pc
          ? { action: "create_payment", pass: _pc.pass, cents: _pc.cents, cur: _pc.cur, email, source: source || "unknown", lang, referredBy: _refBy, myReferralCode: _myRef, consent: { accepted: true, v: "2026-06-29", lang } }
          : { action: "create_subscription", plan, email, cur: _pcCur, source: source || "unknown", lang, referredBy: _refBy, myReferralCode: _myRef }
        const r = await fetch("/api/mollie.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        _httpStatus = r.status
        const d = await r.json().catch(() => ({}))
        // ── CONTRÔLE affichage = débit ────────────────────────────────────────
        // Le serveur renvoie le montant EFFECTIF qu'il va débiter (champ
        // `amount`, additif). Si le client a affiché autre chose (ex. bascule
        // de mois côté serveur vs navigateur autour du 1er juin / 1er déc.),
        // on MESURE l'écart au lieu de le laisser invisible.
        if (_pc && d && d.amount && d.amount.value != null) {
          try {
            const _srvCents = Math.round(Number(d.amount.value) * 100)
            const _shownCents = _pc.eff || _pc.cents
            if (Number.isFinite(_srvCents) && _srvCents !== _shownCents) {
              track("sg_price_mismatch", { pass: _pc.pass, cur: _pc.cur || d.amount.currency, shown_cents: _shownCents, server_cents: _srvCents, source: source || "unknown" })
            }
          } catch (_) {}
        }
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
            userMsg = errMsg || _t(lang, "Paiement impossible. Réessaie.", "Payment failed. Retry.", "Pago imposible. Reintenta.")
          }
          throw new Error(userMsg)
        }
        if (d.checkoutUrl) { // redirection caisse : le navigateur ne confirme pas le paiement
          if (String(d.checkoutUrl).indexOf("buy.stripe.com") >= 0) { try { track("checkout_started", { livemode: true, correlation_id: d.orderId || "", provider: "stripe_link" }) } catch (_) {} }
          try { sessionStorage.setItem("sg_mollie_pending", JSON.stringify({ paymentId: d.paymentId, plan, pass: _pc ? _pc.pass : null, days: _pc ? _pc.days : null, email })); localStorage.setItem("sg_mollie_pending", JSON.stringify({ paymentId: d.paymentId, plan, pass: _pc ? _pc.pass : null, days: _pc ? _pc.days : null, email })) } catch (_) {}
          setPayRedirecting(true)
          // Ensure redirect UI shows before navigation
          setTimeout(() => { window.location.href = d.checkoutUrl }, 50); return
        }
        // Pas de 3DS : confirme côté serveur (source de vérité) puis débloque.
        const cr = await fetch("/api/mollie.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "payment_status", paymentId: d.paymentId, email }) })
        const cd = await cr.json().catch(() => ({}))
        if (cd.terminal && cd.status) {
          const statusMsg = { canceled: _t(lang, "Paiement annulé", "Payment canceled", "Pago cancelado"), expired: _t(lang, "Paiement expiré", "Payment expired", "Pago expirado"), failed: _t(lang, "Paiement échoué", "Payment failed", "Pago fallido") }
          throw new Error(statusMsg[cd.status] || _t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
        }
        if (!cd.paid) throw new Error(_t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
        // `paid` seul ne prouve pas le DROIT : la source de vérité est le grant
        // serveur (`granted`). Sans lui, on n'active rien (jamais de faux succès).
        if (cd.granted !== true) throw new Error(_t(lang, "Paiement reçu. Activation en cours : reviens dans un instant.", "Payment received. Activation in progress: come back in a moment.", "Pago recibido. Activación en curso: vuelve en un momento."))
        localStorage.setItem("sg_email", email)
        if (_pc) { if (cd.passEnd) localStorage.setItem("sg_premium_pass_end", String(cd.passEnd)); track("sg_conversion", { session_id: d.paymentId, method: "mollie_pass", plan: _pc.pass, pass_days: _pc.days }) }
        else { localStorage.setItem("sg_premium", "1"); if (cd.passEnd) localStorage.setItem("sg_premium_pass_end", String(cd.passEnd)); localStorage.setItem("sg_premium_email", email); track("sg_conversion", { session_id: d.paymentId, method: "mollie", plan }); if (_refBy) track("sg_referral_convert", { ref_code: _refBy, plan, provider: "mollie" }) }
        setPayBusy(false)
        setPaySuccess(true)
        setTimeout(() => { onActivated?.(); onClose() }, 900); return
      } catch (e) {
        setPayBusy(false)
        const msg = (e && e.message) ? String(e.message) : ""
        // Erreur SDK brute (« Components are not yet loaded ») → message clair,
        // jamais de jargon technique devant l'utilisateur.
        setPayError(/not yet loaded|not loaded/i.test(msg)
          ? _t(lang, "Le paiement sécurisé se charge… patiente un instant.", "Secure checkout is loading… one moment.", "El pago seguro está cargando… un momento.")
          : (msg || _t(lang, "Paiement impossible. Réessaie.", "Payment failed. Retry.", "Pago imposible. Reintenta.")))
        track("sg_pay_onsite_error", { plan, provider: "mollie", http_status: _httpStatus, message: msg.slice(0, 90) })
        track("sg_payment_failed", { plan, source: source || "unknown", provider: "mollie", http_status: _httpStatus, reason: msg.slice(0, 50) })
        return
      }
    }
    setPayBusy(true); setPayError("")
    try {
      const { error: subErr } = await elementsRef.current.submit()
      if (subErr) throw subErr
      const { error, setupIntent } = await stripeRef.current.confirmSetup({
        elements: elementsRef.current, clientSecret: setupSecretRef.current,
        redirect: "if_required",
        confirmParams: { return_url: window.location.origin + "/?setup_return=1", payment_method_data: { billing_details: { email } } },
      })
      if (error) throw error
      // PASS one-time (pw_pass_onsite) : MÊME carte collectée, on facture UNE fois (PaymentIntent), pas d'abo.
      const _pc = passCtxRef.current
      if (_pc) {
        const pr = await fetch("/api/create-checkout.php", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "pay_once", email, pass: _pc.pass, cents: _pc.cents, setupIntentId: setupIntent.id, lang, source: source || "unknown" }) })
        const pd = await pr.json().catch(() => ({}))
        if (!pr.ok || pd.error || !pd.paymentIntentId) throw new Error(pd.error || "pay_once failed")
        if (pd.paymentFailed) throw new Error(_t(lang, "Carte refusée. Essaie une autre carte.", "Card declined. Try another card.", "Tarjeta rechazada. Prueba otra tarjeta."))
        if (pd.requiresAction && pd.piClientSecret) {
          const { error: payErr, paymentIntent } = await stripeRef.current.confirmCardPayment(pd.piClientSecret)
          if (payErr) throw payErr
          if (paymentIntent && paymentIntent.status !== "succeeded" && paymentIntent.status !== "processing") throw new Error(_t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
        }
        localStorage.setItem("sg_email", email)
        localStorage.setItem("sg_premium_pass_end", String(Date.now() + (_pc.days || 7) * 86400000))
        track("sg_conversion", { session_id: pd.paymentIntentId, method: "onsite_pass", plan: _pc.pass, pass_days: _pc.days })
        setPayBusy(false); onActivated?.(); onClose(); return
      }
      // Parrainage : transmet le code parrain (le filleul ramené crédite le parrain
      // de jours de pass — cf. mollie.php refcredit) + mon propre code en metadata customer.
      const _refBy = sgReferredBy(), _myRef = sgMyReferralCode()
      const r = await fetch("/api/create-checkout.php", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "subscribe", email, plan, setupIntentId: setupIntent.id, lang, source: source || "unknown", referredBy: _refBy, myReferralCode: _myRef }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || d.error || !d.subscriptionId) throw new Error(d.error || "subscribe failed")
      // NO_TRIAL (USD) : la 1re facture part immédiatement — si la banque
      // exige une confirmation (3DS), on la joue ici, dans le même écran.
      if (d.paymentFailed) throw new Error(_t(lang, "Carte refusée. Essaie une autre carte.", "Card declined. Try another card.", "Tarjeta rechazada. Prueba otra tarjeta."))
      if (d.requiresAction && d.piClientSecret) {
        const { error: payErr, paymentIntent } = await stripeRef.current.confirmCardPayment(d.piClientSecret)
        if (payErr) throw payErr
        if (paymentIntent && paymentIntent.status !== "succeeded" && paymentIntent.status !== "processing") {
          throw new Error(_t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
        }
        track("sg_pay_onsite_3ds", { plan, status: paymentIntent?.status || "unknown" })
      }
      // SUCCÈS — premium activé en place, zéro redirect
      localStorage.setItem("sg_email", email)
      localStorage.setItem("sg_premium", "1")
      localStorage.setItem("sg_premium_email", email)
      if (d.trialEnd) localStorage.setItem("sg_premium_trial_end", String(d.trialEnd))
      track("sg_conversion", { session_id: d.subscriptionId, method: "onsite", plan })
      if (_refBy) track("sg_referral_convert", { ref_code: _refBy, plan })
      setPayBusy(false)
      onActivated?.()
      onClose()
    } catch (e) {
      setPayBusy(false)
      const msg = (e && e.message) ? String(e.message) : ""
      setPayError(msg || _t(lang, "Paiement impossible. Réessaie.", "Payment failed. Retry.", "Pago imposible. Reintenta."))
      track("sg_pay_onsite_error", { plan, message: msg.slice(0, 90) })
      track("sg_payment_failed", { plan, source: source || "unknown", provider: PAY_PROVIDER, reason: msg.slice(0, 50) })
    }
  }, [lang, source, payBusy, onActivated, onClose, consentFlag, consentOk])

  const doSubscribeRef = useRef(doSubscribe)
  useEffect(() => { doSubscribeRef.current = doSubscribe }, [doSubscribe])

  // ── Apple Pay / Google Pay (Mollie) ─────────────────────────────────────────
  // On NE fait PAS l'intégration directe (qui imposerait d'héberger le fichier de
  // vérification de domaine Apple + un test device). On force `method` côté serveur
  // → Mollie renvoie son checkout hébergé où la feuille native du wallet s'affiche
  // (sur LEUR domaine, déjà vérifié chez Apple/Google). Retour ?mollie_return=1 →
  // même confirmation serveur que la 3DS carte. Card reste 100% on-site (Components).
  // Wallet via REDIRECT Mollie (checkout hébergé) — fallback universel : Google Pay, ou
  // Apple Pay quand l'intégration directe n'est pas dispo / domaine pas encore validé.
  const walletRedirect = useCallback(async (method) => {
    const _pc = passCtxRef.current
    const _pcCur = _pc ? _pc.cur : undefined
    const email = ((payEmailRef.current && payEmailRef.current.value) || "").trim()
    const plan = payPlanRef.current
    setPayBusy(true); setPayError("")
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { try { submitLead(email, "onsite_wallet") } catch (_) {} try { localStorage.setItem("sg_email", email) } catch (_) {} }
    try {
      const _refBy = sgReferredBy(), _myRef = sgMyReferralCode()
      const body = _pc
        ? { action: "create_payment", paymentMethod: method, pass: _pc.pass, cents: _pc.cents, cur: _pc.cur, email, source: source || "unknown", lang, referredBy: _refBy, myReferralCode: _myRef, consent: { accepted: true, v: "2026-06-29", lang } }
        : { action: "create_subscription", paymentMethod: method, plan, email, cur: _pcCur, source: source || "unknown", lang, referredBy: _refBy, myReferralCode: _myRef }
      const r = await fetch("/api/mollie.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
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
        throw new Error(userMsg)
      }
      track("sg_pay_wallet_start", { plan, provider: d.provider || "mollie", method, pass: _pc ? _pc.pass : null })
      if (d.checkoutUrl) {
        if (String(d.checkoutUrl).indexOf("buy.stripe.com") >= 0) { try { track("checkout_started", { livemode: true, correlation_id: d.orderId || "", provider: "stripe_link" }) } catch (_) {} }
        try { sessionStorage.setItem("sg_mollie_pending", JSON.stringify({ paymentId: d.paymentId, plan, pass: _pc ? _pc.pass : null, days: _pc ? _pc.days : null, email })); localStorage.setItem("sg_mollie_pending", JSON.stringify({ paymentId: d.paymentId, plan, pass: _pc ? _pc.pass : null, days: _pc ? _pc.days : null, email })) } catch (_) {}
        // État "Redirection…" visible avant de quitter la page
        setPayRedirecting(true)
        window.location.href = d.checkoutUrl; return
      }
      // Pas de 3DS : confirme côté serveur (source de vérité) puis débloque.
      // `email` est transmis pour que le serveur applique le CONTRÔLE
      // PROPRIÉTAIRE (payment_owner_mismatch) : l'email de la commande est
      // exactement celui stocké dans metadata.email par create_payment.
      const cr = await fetch("/api/mollie.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "payment_status", paymentId: d.paymentId, email }) })
      const cd = await cr.json().catch(() => ({}))
      if (cd.terminal && cd.status) {
        const statusMsg = { canceled: _t(lang, "Paiement annulé", "Payment canceled", "Pago cancelado"), expired: _t(lang, "Paiement expiré", "Payment expired", "Pago expirado"), failed: _t(lang, "Paiement échoué", "Payment failed", "Pago fallido") }
        throw new Error(statusMsg[cd.status] || _t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
      }
      if (!cd.paid) throw new Error(_t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
      if (_pc) { localStorage.setItem("sg_premium_pass_end", String(Date.now() + (_pc.days || 7) * 86400000)) }
      else { localStorage.setItem("sg_premium", "1"); localStorage.setItem("sg_premium_email", email) }
      setPayBusy(false)
      setPaySuccess(true)
      setTimeout(() => { onActivated?.(); onClose() }, 900)
    } catch (e) {
      setPayBusy(false)
      const msg = (e && e.message) ? String(e.message) : ""
      setPayError(msg || _t(lang, "Paiement impossible. Réessaie.", "Payment failed. Retry.", "Pago imposible. Reintenta."))
      try { setPayStep(true) } catch (_) {}
      track("sg_pay_onsite_error", { plan, provider: "mollie", method, message: msg.slice(0, 90) })
      track("sg_payment_failed", { plan, source: source || "unknown", provider: "mollie", reason: msg.slice(0, 50) })
    }
  }, [lang, source, onActivated, onClose])

  // Apple Pay ON-SITE direct + fallback redirect. Pas async : new ApplePaySession()+begin()
  // DOIVENT être synchrones dans le geste utilisateur (sinon Safari refuse la feuille).
  const payWithWallet = useCallback((method) => {
    if (PAY_PROVIDER !== "mollie" || PAY_CAPTURE_ONLY) return
    const _pc = passCtxRef.current
    if (consentFlag && _pc && !consentOk) {
      setPayError(_t(lang, "Coche la case pour activer ton accès immédiat.", "Tick the box to activate your immediate access.", "Marca la casilla para activar tu acceso inmediato."))
      return
    }
    const email = ((payEmailRef.current && payEmailRef.current.value) || "").trim()
    const emailOk = !!email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
    if (!_pc && !emailOk) {
      setPayError(_t(lang, "Ajoute ton email d'abord.", "Add your email first.", "Añade tu email primero."))
      try { payEmailRef.current && payEmailRef.current.focus() } catch (_) {}
      return
    }
    // ── Apple Pay ON-SITE (direct) : feuille NATIVE sur notre page, zéro redirect ──
    // Nécessite domaine validé chez Apple + Mollie. Si pas validé → fallback hosted.
    const applePayDomainReady = typeof window !== "undefined" && window.__SG_APPLEPAY_DOMAIN_READY === true
    if (method === "applepay" && typeof window !== "undefined" && window.ApplePaySession) {
      let canAP = false; try { canAP = window.ApplePaySession.canMakePayments() } catch (_) {}
      if (canAP && applePayDomainReady) {
        try {
          // Repli = Trip Pass (offre validée 2026-11-09 : 7,99 € / $8.99).
          const cents = _pc ? _pc.cents : (PAY_CUR === "usd" ? 899 : 799)
          const ses = new window.ApplePaySession(3, { countryCode: "FR", currencyCode: (PAY_CUR === "usd" ? "USD" : "EUR"), merchantCapabilities: ["supports3DS"],
            supportedNetworks: ["visa", "masterCard", "amex", "cartesBancaires", "maestro"],
            total: { label: _t(lang, "Pass Sargasses", "Sargasses Pass", "Pase Sargazo"), amount: (cents / 100).toFixed(2) },
            requiredBillingContactFields: ["email"] })
          setPayBusy(true); setPayError("")
          track("sg_pay_wallet_start", { plan: payPlanRef.current, provider: "mollie", method: "applepay_native", pass: _pc ? _pc.pass : null })
          ses.onvalidatemerchant = async (ev) => {
            try {
              const r = await fetch("/api/mollie.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "applepay_session", validationUrl: ev.validationURL }) })
              const sess = await r.json().catch(() => null)
              if (!r.ok || !sess || sess.error) throw new Error("validation")
              ses.completeMerchantValidation(sess)
            } catch (_) { try { ses.abort() } catch (__) {}; walletRedirect("applepay") }
          }
          ses.onpaymentauthorized = async (ev) => {
            try {
              const token = JSON.stringify(ev.payment.token)
              const apEmail = (ev.payment.billingContact && ev.payment.billingContact.emailAddress) || email || ""
              const _pcCur = _pc ? _pc.cur : undefined
              const body = _pc
                ? { action: "create_payment", applePayPaymentToken: token, pass: _pc.pass, cents: _pc.cents, cur: _pc.cur, email: apEmail, source: source || "unknown", lang, referredBy: sgReferredBy(), myReferralCode: sgMyReferralCode(), consent: { accepted: true, v: "2026-06-29", lang } }
                : { action: "create_subscription", applePayPaymentToken: token, plan: payPlanRef.current, email: apEmail, cur: _pcCur, source: source || "unknown", lang, referredBy: sgReferredBy(), myReferralCode: sgMyReferralCode() }
              const r = await fetch("/api/mollie.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
              const d = await r.json().catch(() => ({}))
              if (!r.ok || d.error || (!d.paymentId && !d.subscriptionId)) { ses.completePayment(window.ApplePaySession.STATUS_FAILURE); throw new Error(d.error || "payment failed") }
              const cr = await fetch("/api/mollie.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "payment_status", paymentId: d.paymentId, email: apEmail }) })
              const cd = await cr.json().catch(() => ({}))
              if (cd.terminal && cd.status) {
                const statusMsg = { canceled: _t(lang, "Paiement annulé", "Payment canceled", "Pago cancelado"), expired: _t(lang, "Paiement expiré", "Payment expired", "Pago expirado"), failed: _t(lang, "Paiement échoué", "Payment failed", "Pago fallido") }
                throw new Error(statusMsg[cd.status] || _t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta."))
              }
              let paid = cd.paid === true
              if (!paid) { for (let a = 0; a < 3; a++) { await new Promise(r => setTimeout(r, 2000)); try { const r2 = await fetch("/api/mollie.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "payment_status", paymentId: d.paymentId, email: apEmail }) }); const d2 = await r2.json().catch(() => ({})); if (d2.paid === true || d2.status === "paid") { paid = true; break } } catch (_) {} } if (!paid) { ses.completePayment(window.ApplePaySession.STATUS_FAILURE); throw new Error("not paid") } }
              ses.completePayment(window.ApplePaySession.STATUS_SUCCESS)
              if (apEmail) { try { localStorage.setItem("sg_email", apEmail) } catch (_) {} }
              if (_pc) { localStorage.setItem("sg_premium_pass_end", String(Date.now() + (_pc.days || 7) * 86400000)); track("sg_conversion", { session_id: d.paymentId, method: "applepay", plan: _pc.pass, pass_days: _pc.days }) }
              else { localStorage.setItem("sg_premium", "1"); localStorage.setItem("sg_premium_email", apEmail); track("sg_conversion", { session_id: d.paymentId, method: "applepay", plan: payPlanRef.current }) }
              setPayBusy(false)
              setPaySuccess(true)
              setTimeout(() => { onActivated?.(); onClose() }, 900)
            } catch (e) { setPayBusy(false); setPayError(_t(lang, "Paiement non confirmé. Réessaie.", "Payment not confirmed. Retry.", "Pago no confirmado. Reintenta.")); try { setPayStep(true) } catch (_) {}; track("sg_pay_onsite_error", { provider: "mollie", method: "applepay_native", message: String((e && e.message) || "").slice(0, 90) }); track("sg_payment_failed", { plan: payPlanRef.current, source: source || "unknown", provider: "mollie", reason: String((e && e.message) || "unknown").slice(0, 50) }) }
          }
          ses.oncancel = () => { setPayBusy(false) }
          ses.begin()
          return
        } catch (_) { /* échec init ApplePaySession → fallback redirect ci-dessous */ }
      }
    }
    // ── Fallback / Google Pay : redirect Mollie hébergé (marche sans domaine validé) ──
    walletRedirect(method)
  }, [lang, source, onActivated, onClose, walletRedirect, consentFlag, consentOk])

  return { doSubscribe, doSubscribeRef, walletRedirect, payWithWallet, capturePayEmail, onPayEmailInput }
}
