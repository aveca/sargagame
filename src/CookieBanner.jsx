/**
 * RGPD — bandeau de consentement (Mission REVENUE-002 / PR #1560).
 *
 * Pourquoi ce fichier est séparé de Sargasses_PROD.jsx : le bandeau est de l'UI
 * pure (markup + états du panneau « Personnaliser »). Dans le monolithe, il
 * alourdissait le chunk EAGER du chemin critique et faisait dépasser le budget
 * CI de 210 Ko gzip (+625 o, marge de seulement 72 o sur le parent). Il est donc
 * chargé en LAZY (cf. `LazyCookieBanner` dans Sargasses_PROD.jsx).
 *
 * ⚠️ Ce chunk n'est PAS le garde-fou de conformité : le blocage des traceurs
 * (consent GA4 `denied` par défaut, chargement conditionnel de gtag/Clarity)
 * vit dans index.html via `window.sgConsent` et ne dépend pas de ce fichier. Si
 * ce chunk tarde ou échoue, RIEN n'est collecté (état par défaut = refus) — la
 * bannière est simplement en retard, pas la protection.
 *
 * Comportements (identiques au markup d'origine) :
 *   - Tout accepter  → sgConsent.set("granted")   (+ event sg_cookie_accept)
 *   - Tout refuser   → sgConsent.set("denied")     (+ event sg_cookie_deny)
 *   - Personnaliser  → case « mesure d'audience » NON pré-cochée (opt-in) et
 *                      réalignée sur le choix déjà exercé à l'ouverture
 *   - Enregistrer    → granted/denied selon la case (+ sg_cookie_accept/deny)
 *   - Retirer        → denied effectif             (+ sg_cookie_withdraw)
 * Persistance : localStorage `sg_cookie_consent` ("granted" | "denied").
 * `?cookies=1` (état lu par le parent) rouvre le bandeau = retrait du consentement.
 */
import {useState,useEffect} from "react"
import {legalHref} from "./lib/legal-links.js"

const _t = (lang, fr, en, es) => lang === "es" ? es : lang === "en" ? en : fr

export default function CookieBanner({ lang, track, island, v2, onChoice }) {
  // Panneau « Personnaliser » (catégories) + catégorie facultative unique ici.
  //
  // RGPD — la catégorie facultative (« mesure d'audience ») n'est JAMAIS
  // pré-cochée : pas d'opt-out déguisé, le choix doit être un acte positif du
  // visiteur. À l'ouverture du panneau, la case reflète le choix DÉJÀ exercé —
  // un visiteur qui a refusé retrouve son refus, et « Enregistrer mon choix »
  // seul ne peut pas le faire basculer en acceptation. (Défaut mesuré : la case
  // était cochée d'office, donc un refus réouvert via ?cookies=1 devenait une
  // acceptation au premier « Enregistrer mon choix ».)
  const [panel, setPanel] = useState(false)
  const currentGranted = () => {
    try { return (window.sgConsent && window.sgConsent.get && window.sgConsent.get()) === "granted" } catch (_) { return false }
  }
  const [analytics, setAnalytics] = useState(currentGranted)
  useEffect(() => { if (panel) setAnalytics(currentGranted()) }, [panel])

  // Applique le choix : `granted` charge GA4+Clarity (sgConsent.boot), `denied` ne
  // charge rien, purge la file dataLayer et neutralise les cookies analytics déjà posés.
  const apply = choice => {
    try { if (window.sgConsent && window.sgConsent.set) window.sgConsent.set(choice) } catch (_) {}
    try { localStorage.setItem("sg_cookie_consent", choice) } catch (_) {}
    setPanel(false)
    try { onChoice && onChoice(choice) } catch (_) {}
  }

  return (
    <div className={v2 ? "sg-cookie-banner sg-v2-cookie-banner" : "sg-cookie-banner"} style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 1600,
      background: "linear-gradient(180deg,rgba(13,17,23,.96),rgba(13,17,23,.99))",
borderTop: "1px solid rgba(255,199,44,.2)", padding: "10px max(12px,env(safe-area-inset-left)) max(10px,env(safe-area-inset-bottom))",
display: "flex", flexDirection: "column", gap: 8, backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }}>
      <div style={{ fontSize: 11.5, lineHeight: 1.35, color: "rgba(255,255,255,.72)" }}>
        {_t(lang,
          "Nous utilisons des cookies pour améliorer l'expérience et mesurer l'audience. Tu peux accepter ou refuser.",
          "We use cookies to improve experience and measure analytics. You can accept or decline.",
          "Usamos cookies para mejorar la experiencia y medir la audiencia. Puedes aceptar o rechazar.")}
        {' '}<a href={legalHref("privacy", lang) || undefined}
          style={{ color: "#FFC72C", textDecoration: "underline" }}>{_t(lang, "En savoir plus", "Learn more", "Saber más")}</a>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button onClick={() => {
          apply("granted")
          try { track("sg_cookie_accept", { island }) } catch (_) {}
        }} style={{ flex: "1 1 120px", background: "#FFC72C", color: "#0B2230", border: "none", borderRadius: 10,
padding: "9px 14px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "inherit",
boxShadow: "2px 2px 0 rgba(0,0,0,.35)", minHeight: 40 }}>
          {_t(lang, "Tout accepter", "Accept all", "Aceptar todo")}
        </button>
        <button onClick={() => {
          apply("denied")
          try { track("sg_cookie_deny", { island }) } catch (_) {}
        }} style={{ flex: "1 1 120px", background: "transparent", color: "rgba(255,255,255,.6)", border: "1.5px solid rgba(255,255,255,.2)", borderRadius: 10,
padding: "9px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", minHeight: 40 }}>
          {_t(lang, "Tout refuser", "Decline all", "Rechazar todo")}
        </button>
        <button onClick={() => { setPanel(p => !p) }} style={{ flex: "1 1 120px", background: "transparent", color: "rgba(255,255,255,.8)", border: "1.5px solid rgba(255,199,44,.45)", borderRadius: 10,
padding: "9px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", minHeight: 40 }}>
          {_t(lang, panel ? "Masquer" : "Personnaliser", panel ? "Hide" : "Customize", panel ? "Ocultar" : "Personalizar")}
        </button>
      </div>
      {panel && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ display: "flex", gap: 9, alignItems: "center", fontSize: 11.5, lineHeight: 1.35, color: "rgba(255,255,255,.72)", cursor: "pointer" }}>
            <input type="checkbox" checked={analytics} onChange={e => setAnalytics(e.target.checked)}
              style={{ accentColor: "#FFC72C", width: 15, height: 15, flex: "0 0 auto" }} />
            <span>{_t(lang, "Mesure d'audience (Google Analytics, Microsoft Clarity) — facultative",
              "Audience measurement (Google Analytics, Microsoft Clarity) — optional",
              "Medición de audiencia (Google Analytics, Microsoft Clarity) — opcional")}</span>
          </label>
          <div style={{ fontSize: 10.5, lineHeight: 1.3, color: "rgba(255,255,255,.45)" }}>
            {_t(lang, "Les cookies strictement nécessaires (thème, session, sécurité) restent actifs dans tous les cas.",
              "Strictly necessary cookies (theme, session, security) stay active in all cases.",
              "Las cookies estrictamente necesarias (tema, sesión, seguridad) permanecen activas en todos los casos.")}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => {
              apply(analytics ? "granted" : "denied")
              try { track(analytics ? "sg_cookie_accept" : "sg_cookie_deny", { island }) } catch (_) {}
            }} style={{ flex: "1 1 120px", background: "#FFC72C", color: "#0B2230", border: "none", borderRadius: 10,
padding: "9px 14px", fontWeight: 800, fontSize: 13, cursor: "pointer", fontFamily: "inherit", minHeight: 40 }}>
              {_t(lang, "Enregistrer mon choix", "Save my choice", "Guardar mi elección")}
            </button>
            <button onClick={() => {
              // RETRAIT effectif : rien ne se recharge + cookies analytics neutralisés.
              apply("denied")
              try { track("sg_cookie_withdraw", { island }) } catch (_) {}
            }} style={{ flex: "1 1 120px", background: "transparent", color: "rgba(255,199,44,.85)", border: "1.5px solid rgba(255,199,44,.35)", borderRadius: 10,
padding: "9px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", minHeight: 40 }}>
              {_t(lang, "Retirer mon consentement", "Withdraw consent", "Retirar mi consentimiento")}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}