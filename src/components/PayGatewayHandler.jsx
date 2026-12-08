/* PayGatewayHandler — présentationnelle : boutons wallet (Apple Pay / Google Pay)
   + réassurance liée au paiement (compare table, email preview, garantie).
   Extrait de PremiumModal.jsx (TASK-P2-001). Aucun changement de logique de paiement.
   Rollback : ?flag=0 (géré par l'appelant dans PremiumModal). */
import React from "react"
import * as SG from "../Sargasses_PROD.jsx"
const { _t } = SG
import { CompareTable } from "./CompareTable.jsx"

/* Props :
   - wallet       : {apple:bool, google:bool} | null (résolu par effet dans l'appelant)
   - payBusy      : bool
   - payWithWallet: (method: "applepay"|"googlepay") => void
   - lang         : "fr"|"en"|"es"
   - passCtx      : {cents,cur,days,pass} | null  (contexte pass one-time, sinon null → abo)
   - PAY_CUR      : "eur"|"usd"
   - compareTableOn: bool
   */
export function PayGatewayHandler({
  wallet = { apple: false, google: false },
  payBusy = false,
  payWithWallet,
  lang = "fr",
  passCtx = null,
  PAY_CUR = "eur",
  compareTableOn = false,
}) {
  const w = wallet || { apple: false, google: false }
  if (!w.apple && !w.google) return null

  // Repli = Trip Pass (offre validée 2026-11-09 : 7,99 € / $8.99).
  const cents = passCtx?.cents ?? (PAY_CUR === "usd" ? 899 : 799)
  const amountStr = (cents / 100).toFixed(2) + (PAY_CUR === "usd" ? " $" : " €")

  // Ordre : device natif en premier
  const isIOS = /iPhone|iPad|iPod/.test(typeof navigator !== "undefined" ? navigator.userAgent : "")
  const isAndroid = /Android/.test(typeof navigator !== "undefined" ? navigator.userAgent : "")
  const order = isIOS ? ["apple", "google"] : isAndroid ? ["google", "apple"] : ["apple", "google"]

  return (
    <div style={{ marginBottom: 14 }}>
      {order.includes("apple") && w.apple && (
        <button
          type="button"
          aria-label="Apple Pay"
          disabled={payBusy}
          onClick={() => payWithWallet && payWithWallet("applepay")}
          className="sg-wbtn sg-wbtn-dark"
          style={{
            width: "100%",
            padding: "14px",
            borderRadius: 12,
            border: "none",
            background: "#000",
            color: "#fff",
            fontFamily: "inherit",
            fontWeight: 600,
            fontSize: 17,
            cursor: payBusy ? "wait" : "pointer",
            opacity: payBusy ? 0.6 : 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            marginBottom: w.google ? 8 : 0,
          }}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="#fff"
            aria-hidden="true"
          >
            <path d="M17.564 13.13c-.03-2.79 2.28-4.13 2.38-4.2-1.3-1.9-3.32-2.16-4.04-2.19-1.72-.17-3.36 1.01-4.23 1.01-.87 0-2.21-.99-3.64-.96-1.87.03-3.6 1.09-4.56 2.77-1.95 3.38-.5 8.38 1.39 11.13.93 1.34 2.03 2.85 3.47 2.8 1.39-.06 1.92-.9 3.6-.9 1.67 0 2.15.9 3.62.87 1.5-.03 2.45-1.37 3.36-2.72 1.06-1.56 1.5-3.07 1.52-3.15-.03-.01-2.92-1.12-2.95-4.44zM14.78 4.62c.77-.93 1.29-2.22 1.15-3.51-1.11.04-2.45.74-3.24 1.67-.71.82-1.33 2.14-1.16 3.4 1.24.1 2.51-.63 3.25-1.56z" />
          </svg>
          <span>
            {_t(
              lang,
              `Payer ${amountStr} — Face ID / Touch ID`,
              `Pay ${amountStr} — Face ID / Touch ID`,
              `Pagar ${amountStr} — Face ID / Touch ID`
            )}
          </span>
        </button>
      )}
      {order.includes("google") && w.google && (
        <button
          type="button"
          aria-label="Google Pay"
          disabled={payBusy}
          onClick={() => payWithWallet && payWithWallet("googlepay")}
          className="sg-wbtn sg-wbtn-light"
          style={{
            width: "100%",
            padding: "13px",
            borderRadius: 12,
            border: "none",
            background: "#fff",
            color: "#3c4043",
            fontFamily: "inherit",
            fontWeight: 600,
            fontSize: 15.5,
            cursor: payBusy ? "wait" : "pointer",
            opacity: payBusy ? 0.6 : 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
          }}
        >
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          <span>
            {_t(
              lang,
              `Payer ${amountStr} — empreinte / code`,
              `Pay ${amountStr} — fingerprint / PIN`,
              `Pagar ${amountStr} — huella / PIN`
            )}
          </span>
        </button>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }}>
        <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,.14)" }} />
        <span style={{ fontSize: 11, color: "rgba(255,255,255,.45)" }}>
          {_t(lang, "ou par carte", "or by card", "o con tarjeta")}
        </span>
        <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,.14)" }} />
      </div>
      <div style={{ fontSize: 11, color: "rgba(255,255,255,.35)", marginTop: 10, textAlign: "center" }}>
        {_t(
          lang,
          "Un e-mail de confirmation et d'accès te sera envoyé après le paiement.",
          "A confirmation and access email will be sent after payment.",
          "Se enviará un correo de confirmación y acceso después del pago."
        )}
      </div>
      <div style={{ fontSize: 10, color: "rgba(255,199,44,.6)", marginTop: 6, textAlign: "center" }}>
        🔒{" "}
        {_t(
          lang,
          "Paiement sécurisé par Mollie (PCI-DSS Level 1) · ",
          "Payment secured by Mollie (PCI-DSS Level 1) · ",
          "Pago seguro por Mollie (PCI-DSS Level 1) · "
        )}
        <a
          href="/fiabilite/"
          target="_blank"
          rel="noopener"
          style={{ color: "#ffc72c", textDecoration: "underline" }}
        >
          {_t(lang, "Pourquoi on est transparents", "Why we're transparent", "Por qué somos transparentes")}
        </a>
      </div>
      {compareTableOn && <CompareTable lang={lang} />}
      {/* Email preview accordion */}
      <details
        style={{ marginTop: 12, fontSize: 11, color: "rgba(255,255,255,.55)" }}
      >
        <summary style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontWeight: 600 }}>
            {_t(
              lang,
              "📧 À quoi ressemble l'email de confirmation ?",
              "📧 What the confirmation email looks like?",
              "📧 ¿Cómo es el email de confirmación?"
            )}
          </span>
        </summary>
        <div style={{ marginTop: 10, padding: 12, borderRadius: 8, background: "rgba(0,0,0,.3)", border: "1px solid rgba(255,199,44,.15)", fontFamily: "monospace", fontSize: 11, color: "#eef2f7", lineHeight: 1.6 }}>
          <div style={{ color: "#ffc72c", marginBottom: 6 }}>
            Objet: ✅ {_t(lang, "Votre accès Premium Sargasses est activé", "Your Sargasses Premium access is activated", "Tu acceso Premium Sargasses está activado")}
          </div>
          <div>{_t(lang, "Votre pass expire le", "Your pass expires on", "Tu pase expira el")} <strong id="sg-email-preview-date"></strong></div>
          <div style={{ marginTop: 10 }}>
            <a href="#" style={{ color: "#ffc72c" }}>{_t(lang, "Ouvrir l'app →", "Open app →", "Abrir app →")}</a>
          </div>
        </div>
      </details>
      {/* Garantie */}
      <div
        style={{
          marginTop: 12,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          padding: "10px 12px",
          borderRadius: 10,
          background: "rgba(22,101,52,.15)",
          border: "1px solid rgba(34,197,94,.2)",
        }}
      >
        <span style={{ fontSize: 16 }}>🔁</span>
        <span style={{ fontSize: 11.5, fontWeight: 600, color: "#86efac" }}>
          {_t(
            lang,
            "Pas satisfait ? Remboursé sous 48h — sans justification.",
            "Not happy? Refund within 48h — no questions.",
            "¿No convencido? Reembolso en 48h — sin preguntas."
          )}
        </span>
      </div>
    </div>
  )
}
