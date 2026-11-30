// Retour de paiement Mollie (`/?mollie_return=1`) — UNE source de vérité.
//
// POURQUOI CE FICHIER EXISTE
// Le handler était écrit EN LIGNE dans un `useEffect` de `src/Sargasses_PROD.jsx`
// (le chunk EAGER, c'est-à-dire les octets téléchargés + parsés AVANT le premier
// paint). Or ce handler ne sert QU'AU RETOUR d'un paiement : il n'a aucun besoin
// d'être présent au premier paint. Le budget CI du chemin critique est DUR
// (`scripts/check-bundle-budget.cjs`, 210 Ko gzip) et il était SATURÉ (209,9 Ko
// de 210 Ko avant l'abonnement B2C mensuel). Sortir ce handler en chunk
// LAZY (`import()`, cf. `lazyWithRetry` plus haut dans Sargasses_PROD.jsx pour le
// même motif sur les vues) rend ~0,8 Ko gzip au chemin critique et rend le
// handler TESTABLE EN UNITAIRE (il ne dépend plus du closure React) : c'est le
// seul endroit du front qui débloque un accès PAYANT, il a besoin de tests.
//
// DÉPENDANCES INJECTÉES (pas d'import depuis Sargasses_PROD.jsx → AUCUN cycle) :
//   sgVerifySub(email) -> {active:bool,...}  vérification serveur (2 backends)
//   track(event,params)                      analytics best-effort
//   _t(lang,fr,en,es)                        traduction (messages terminaux)
//
// RÈGLES VERROUILLÉES (ne pas « simplifier ») :
//   1. AUCUN accès posé sur une simple supposition : le premium local n'écrit
//      que si le serveur a confirmé (`paid` / `active`).
//   2. Anti-replay : chaque paymentId / subscriptionId ne grante QU'UNE fois
//      (sinon revisite de l'URL = re-grant + extension indéfinie du pass).
//   3. Purge COMPLÈTE du pending (sessionStorage ET localStorage) puis retour
//      sur l'URL propre. Contrat verrouillé par
//      `tests/e2e/money-path-regression.spec.ts` (T5 2026-08-23).

/** Traite le retour Mollie. `signal` permet d'abandonner si l'app se démonte. */
export async function handleMollieReturn(sgVerifySub, track, _t, signal) {
  const run = async () => {
    try {
      let ctx = null
      try { ctx = JSON.parse(sessionStorage.getItem("sg_mollie_pending") || "null") } catch (_) {}
      if (!ctx || !ctx.paymentId) {
        // sessionStorage vidé (iOS Safari ou bfcache) → lire localStorage
        try { const ls = JSON.parse(localStorage.getItem("sg_mollie_pending") || "null"); if (ls && ls.paymentId) { ctx = ls } } catch (_) {}
      }
      if (!ctx || !ctx.paymentId) {
        // localStorage aussi vide → fallback email via sgVerifySub
        const storedEmail = localStorage.getItem("sg_email") || ""
        if (storedEmail) { ctx = { paymentId: null, email: storedEmail } }
      }
      // Anti-replay + purge complète : un même paymentId ne grante UNE seule fois,
      // et le pending est purgé des DEUX stockages (sinon revisite de l'URL =
      // re-grant + re-track sg_conversion + extension indéfinie du pass).
      const clean = () => {
        try { sessionStorage.removeItem("sg_mollie_pending") } catch (_) {}
        try { localStorage.removeItem("sg_mollie_pending") } catch (_) {}
        try { window.location.replace(window.location.pathname) } catch (_) {}
      }
      if (ctx && ctx.paymentId) { try { if (localStorage.getItem("sg_mollie_done_" + ctx.paymentId) === "1") { clean(); return } } catch (_) {} }
      // ── ABONNEMENT B2C RÉCURRENT (b2c_monthly) ────────────────────────────
      // Un abonnement Mollie n'a PAS de `paymentId` unique : la facturation vit
      // dans l'abonnement `sub_*` (create_subscription). Le retour sur le site
      // passe donc par `verify_subscription` (email → grants b2c_sub), AVEC
      // RÉESSAI 3×2 s : le webhook `subscription.paid` peut encore être en vol
      // au moment du retour. Si après 3 essais l'accès n'est pas vu, on ne montre
      // AUCUNE erreur (le paiement est confirmé par Mollie) : l'accès sera posé
      // à la prochaine vérification (« Mon accès »).
      const isB2cSub = !!(ctx && (ctx.sub === true || ctx.subscriptionId))
      if (isB2cSub && ctx.subscriptionId) { try { if (localStorage.getItem("sg_mollie_done_" + ctx.subscriptionId) === "1") { clean(); return } } catch (_) {} }
      if (!ctx || !ctx.paymentId) {
        if (ctx && ctx.email) {
          let ok = false
          for (let attempt = 0; attempt < 3 && !ok; attempt++) {
            if (signal && signal.aborted) return
            try { ok = !!(await sgVerifySub(ctx.email)).active } catch (_) {}
            if (!ok && attempt < 2) await new Promise(r => setTimeout(r, 2000))
          }
          if (ok) {
            try {
              localStorage.setItem("sg_premium", "1")
              localStorage.setItem("sg_premium_email", ctx.email)
              localStorage.setItem("sg_premium_welcome", "1")
              // Étiquette de déblocage : subscription_id pour un abonnement,
              // email pour un simple fallback. Jamais de `sg_premium_pass_end`
              // ici : un accès récurrent n'a pas de date de fin locale.
              if (isB2cSub && ctx.subscriptionId) localStorage.setItem("sg_mollie_done_" + ctx.subscriptionId, "1")
            } catch (_) {}
            try {
              track("sg_conversion", {
                session_id: (isB2cSub && ctx.subscriptionId) || ctx.email,
                method: isB2cSub ? "mollie_b2c_sub" : "email_fallback",
                plan: ctx.plan || undefined,
              })
            } catch (_) {}
          }
        }
        clean()
        return
      }
      let paid = null
      for (let attempt = 0; attempt < 3; attempt++) {
        if (signal && signal.aborted) break
        try {
          const r = await fetch("/api/mollie.php", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "payment_status", paymentId: ctx.paymentId, email: ctx.email || "" }),
            signal,
          })
          const d = await r.json()
          if (d && d.terminal && d.status) {
            // Handle terminal failure status immediately (canceled, expired, failed)
            const terminalMsg = {
              canceled: _t("Paiement annulé", "Payment canceled", "Pago cancelado"),
              expired: _t("Paiement expiré", "Payment expired", "Pago expirado"),
              failed: _t("Paiement échoué", "Payment failed", "Pago fallido"),
            }
            const failUrl = "/?payment_failed=1" + (ctx.email ? "&email=" + encodeURIComponent(ctx.email) : "") + (ctx.plan ? "&plan=" + encodeURIComponent(ctx.plan) : "") + (d.status ? "&status=" + encodeURIComponent(d.status) : "") + (terminalMsg[d.status] || "")
            try { window.location.replace(failUrl); return } catch (_) {}
          }
          if (d && d.paid) { paid = true; break }
          if (d && d.status === "paid") { paid = true; break }
          paid = false
          if (attempt < 2) await new Promise(r => setTimeout(r, 2000))
        } catch (_) { paid = false }
      }
      if (signal && signal.aborted) return
      if (paid === true) {
        try {
          localStorage.setItem("sg_email", ctx.email || "")
          if (ctx.pass) { localStorage.setItem("sg_premium_pass_end", String(Date.now() + ((ctx.days || 7) * 86400000))) }
          else { localStorage.setItem("sg_premium", "1"); if (ctx.email) localStorage.setItem("sg_premium_email", ctx.email) }
          localStorage.setItem("sg_premium_welcome", "1")
          localStorage.setItem("sg_mollie_done_" + ctx.paymentId, "1")
        } catch (_) {}
        track("sg_conversion", { session_id: ctx.paymentId, method: ctx.pass ? "mollie_pass" : "mollie_plan", plan: ctx.pass || ctx.plan })
      } else {
        try {
          sessionStorage.removeItem("sg_mollie_pending")
          const failUrl = "/?payment_failed=1" + (ctx.email ? "&email=" + encodeURIComponent(ctx.email) : "") + (ctx.plan ? "&plan=" + encodeURIComponent(ctx.plan) : "")
          window.location.replace(failUrl)
          return
        } catch (_) {}
      }
      clean()
    } catch (_) {}
  }
  return run()
}