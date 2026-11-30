import React,{useEffect,memo,useRef,useState}from"react"
import{getSegment}from"./lib/segment.js"
import{track,abVariant}from"./Sargasses_PROD.jsx"
import{PASS_DAYS,formatCents,passBaseCents,passEffectiveCents,passCopy,resolvePass}from"./lib/pricing.js"

const _t = (l, fr, en, es) => (l === "en" ? en : l === "es" ? es : fr)
const SEG_URL = "https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec"
function sbeacon(p) { try { const b = JSON.stringify({ type: "analytics_event", e: "sg_pass_seg", p: p || {}, t: Date.now() }); if (navigator.sendBeacon) navigator.sendBeacon(SEG_URL, b); else fetch(SEG_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: b }).catch(() => {}) } catch (_) {} }

// Prix : source unique src/lib/pricing.js (miroir du serveur).
//   baseCents = montant ENVOYÉ au serveur
//   effCents  = montant EFFECTIVEMENT DÉBITÉ = ce qu'on AFFICHE
// ⚠️ 2026-11-09 : plus de surcharge USD saisonnière — le serveur live
// facture exactement le montant affiché (base = montant facturé).
const money = (c, cur, lang) => formatCents(c, cur, lang)
const perDay = (c, days, cur, lang) => { const v = c / 100 / days; const s = (cur === "usd" ? "$" + v.toFixed(2) : lang === "en" ? "€" + v.toFixed(2) : v.toFixed(2).replace(".", ",") + " €"); return _t(lang, `${s}/jour`, `${s}/day`, `${s}/día`) }

const Ck = () => (<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="#FFC72C" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>)

// AMÉLIORATION H3 : indicateur fraîcheur satellite PassOffer — âge des données
// satellite si disponibles et < 48h anciennes. Rollback : ?satfresh=0 → retire le badge.
const satFreshOff = (()=>{try{return /[?&]satfresh=0/.test(window.location.search)}catch(_){return false}})()

const PassOffer = memo(function PassOffer({ lang = "fr", currency = "eur", community = 0, freshTs = null, onBuy, passKey = "p30", ctaSource = null }) {
  const v2Enabled=(()=>{try{return !/[?&]sguxv2=0(?:&|$)/.test(window.location.search)}catch(_){return true}})()
  const cur = currency === "usd" ? "usd" : "eur"
  const seg = getSegment()
  // Copy A/B: 85% value-first CTA, 15% control. Query override for QA/rollback.
  const copyVariant=(()=>{try{
    const assigned=abVariant("pass_copy",["control","benefit"],[.15,.85])
    const q=window.location.search||""
    if(/[?&]passcopy=1(?:&|$)/.test(q))return "benefit"
    if(/[?&]passcopy=0(?:&|$)/.test(q))return "control"
    return assigned
  }catch(_){return "control"}})()
  const benefitCopy=copyVariant==="benefit"
  // Pass affiché : celui demandé par l'URL (?pass=) s'il est VENDU dans cette
  // devise, sinon l'offre principale p30. On n'affiche jamais un prix non
  // débitable (ex. Pass Saison n'existe pas en USD côté serveur).
  const key = resolvePass(passKey, cur)
  const baseCents = passBaseCents(key, cur)
  const effCents = passEffectiveCents(key, cur)
  const days = PASS_DAYS[key] || 30
  const copy = passCopy(key, lang)
  useEffect(()=>{sbeacon({stage:"view",segment:seg,model:"oneprice",pass:key,copy_variant:copyVariant});try{track("sg_pass_offer_view",{segment:seg,model:"oneprice",pass:key,cents:effCents,copy_variant:copyVariant})}catch(_){}},[])
  const buy=()=>{
    sbeacon({stage:"cta",segment:seg,pass:key,cents:effCents,base_cents:baseCents,copy_variant:copyVariant})
    // UNE seule émission `sg_pass_cta` par clic réel, avec l'attribution COMPLÈTE
    // (variante de copy + source d'ouverture du paywall). ⚠️ 2026-11-26 : ce même
    // événement était AUSSI émis par le `onBuy` de PremiumModal, avec d'autres
    // champs et SANS `copy_variant` → 2 lignes par clic dans la feuille
    // analytics_events, donc un taux modal→CTA gonflé ×2 dans `?action=funnel`
    // (et la segmentation par source perdue sur l'une des deux lignes). La source
    // arrive par la prop `ctaSource` (renseignée par PremiumModal ; null = usage
    // autonome, aucun champ inventé). `method` reste "card" : PassOffer n'expose
    // aucun bouton wallet, le paiement carte est le seul chemin réel.
    try{track("sg_pass_cta",{cents:effCents,base_cents:baseCents,pass:key,segment:seg,copy_variant:copyVariant,...(ctaSource?{source:ctaSource}:{}),onsite:1,method:"card"})}catch(_){}
    try{track("CTA_click",{livemode:true,correlation_id:(typeof crypto!=="undefined"&&crypto.randomUUID&&crypto.randomUUID())||String(Date.now()),pass:key})}catch(_){}
    localStorage.setItem('sg_checkout_started_at', Date.now())
    // c = centimes de BASE (ce que le serveur attend) ; cents = montant effectif.
    if(onBuy)onBuy({c:baseCents,cents:effCents,baseCents,pass:key,days,segment:seg})
  }
  const lost = cur === "usd" ? "$200" : lang === "en" ? "€200" : "200 €"
  const pd = perDay(effCents, days, cur, lang)
  const noSticky = /[?&]nosticky=0(?:&|$)/.test(window.location.search)

  return (
    <div className={v2Enabled?"sg-v2-pass-offer":undefined} style={{ position: "relative", color: "#EAF7F4", fontFamily: "'Bricolage Grotesque',system-ui,sans-serif" }}>

      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 11, fontWeight: 800, letterSpacing: ".14em", textTransform: "uppercase", color: "#FFC72C" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22C55E" }} />
          {_t(lang, "Le Veilleur", "The Watchman", "El Vigía")}
        </div>
        <h2 className="anton" style={{ fontSize: "clamp(24px,7vw,34px)", lineHeight: 1.0, color: "#fff", margin: "12px 0 0", letterSpacing: "-.01em", maxWidth: "90%" }}>
          {_t(lang, <>Sache où sera la mer <span style={{ color: "#FFC72C" }}>demain</span>.</>, <>Know where the sea will be <span style={{ color: "#FFC72C" }}>tomorrow</span>.</>, <>Sabe dónde estará el mar <span style={{ color: "#FFC72C" }}>mañana</span>.</>)}
        </h2>
        <p style={{ fontSize: 13.5, lineHeight: 1.5, fontWeight: 600, color: "rgba(234,247,244,.70)", margin: "10px 0 0" }}>
          {_t(lang, "Dernière observation satellite · Prévision 7 jours · Alerte si ta plage bascule. Un prix, pas d'abonnement.", "Latest available satellite observation · 7-day forecast · Alert when your beach changes. One price, no subscription.", "Última observación satelital disponible · Pronóstico 7 días · Alerta si tu playa cambia. Un precio, sin suscripción.")}
        </p>

        <div style={{ margin: "18px 0 0" }}>
          <button onClick={buy} className="sg-passcard-hero" style={{
            position: "relative", display: "block", width: "100%", textAlign: "left", cursor: "pointer", fontFamily: "inherit", color: "inherit",
            border: "2px solid rgba(255,199,44,.5)", borderRadius: 18, padding: "18px 17px 16px",
            background: "linear-gradient(165deg,rgba(255,199,44,.20),rgba(255,199,44,.04) 55%,transparent)",
            boxShadow: "0 4px 0 0 rgba(0,0,0,.35),0 14px 40px rgba(232,168,0,.18),inset 0 0 0 1px rgba(255,228,122,.15)",
          }}>
            <span style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 19, fontWeight: 800, color: "#fff", lineHeight: 1.05 }}>
                  {copy.title}
                </span>
                <span style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: "rgba(234,247,244,.6)", marginTop: 4 }}>
                  {copy.sub}
                </span>
              </span>
              <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
                <span className="anton" style={{ fontSize: 36, color: "#FFC72C", lineHeight: .85, letterSpacing: "-.01em" }}>{money(effCents, cur, lang)}</span>
                <span style={{ display: "inline-block", marginTop: 10, fontSize: 11, fontWeight: 800, color: "#0D0D0D", background: "linear-gradient(135deg,#FFE47A,#FFC72C)", padding: "4px 11px", borderRadius: 999, boxShadow: "0 2px 0 0 rgba(0,0,0,.20)" }}>{pd}</span>
              </span>
              {/* AMÉLIORATION H3 : badge fraîcheur satellite PassOffer - montre l'âge des données
                  satellite si disponibles et < 48h anciennes. Rollback : ?satfresh=0 → retire le badge. */}
              {freshTs != null && !satFreshOff && (
                <span style={{marginLeft:8,marginTop:2,fontSize:9,fontWeight:400,color:"rgba(255,255,255,.7)",textShadow:"none",background:"rgba(34,197,94,.18)",borderRadius:999,border:"1px solid rgba(34,197,94,.4)"}}>
                  {_t(lang,`Âge: ${Math.max(1,Math.round((Date.now()-new Date(freshTs).getTime())/3.6e6))}h`,`Age: ${Math.max(1,Math.round((Date.now()-new Date(freshTs).getTime())/3.6e6))}h`,`Edad: ${Math.max(1,Math.round((Date.now()-new Date(freshTs).getTime())/3.6e6))}h`)}
                </span>
              )}</span>
            <span style={{ display: "flex", flexDirection: "column", gap: 7, margin: "14px 0 0" }}>
              {[
                _t(lang, <><b style={{ color: "#fff", fontWeight: 800 }}>LA plage propre</b> chaque matin, 7h</>, <><b style={{ color: "#fff", fontWeight: 800 }}>THE clean beach</b> every morning, 7am</>, <><b style={{ color: "#fff", fontWeight: 800 }}>LA playa limpia</b> cada mañana, 7h</>),
                _t(lang, <>Prévision <b style={{ color: "#fff", fontWeight: 800 }}>7 jours</b> · toutes les plages</>, <><b style={{ color: "#fff", fontWeight: 800 }}>7-day</b> forecast · all beaches</>, <>Pronóstico <b style={{ color: "#fff", fontWeight: 800 }}>7 días</b> · todas las playas</>),
                _t(lang, <>Alerte le jour où <b style={{ color: "#fff", fontWeight: 800 }}>ça bascule</b></>, <>Alert the day <b style={{ color: "#fff", fontWeight: 800 }}>it flips</b></>, <>Alerta el día que <b style={{ color: "#fff", fontWeight: 800 }}>cambia</b></>),
              ].map((t, i) => (
                <span key={i} style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 12.5, fontWeight: 600, color: "rgba(234,247,244,.82)" }}>
                  <span style={{ flex: "0 0 auto", width: 17, height: 17, borderRadius: "50%", background: "rgba(255,199,44,.18)", display: "grid", placeItems: "center" }}><Ck /></span>
                  <span>{t}</span>
                </span>
              ))}
            </span>
            <span style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", marginTop: 16, borderRadius: 14, padding: "16px",
              fontFamily: "inherit", fontSize: 16, fontWeight: 800,
              background: "linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E8A317)",
              color: "#0D0D0D",
              boxShadow: "0 4px 0 0 rgba(0,0,0,.30),0 8px 24px rgba(232,168,0,.28)",
              border: "none",
            }}>
              {benefitCopy ? _t(lang, "Débloquer la prévision 7 jours →", "Unlock the 7-day forecast →", "Desbloquear el pronóstico de 7 días →") : _t(lang, "Commencer maintenant →", "Start now →", "Empezar ahora →")}
            </span>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 10, fontSize: 11, fontWeight: 700, color: "rgba(234,247,244,.55)" }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
                <rect x="4" y="10" width="16" height="10" rx="2" stroke="rgba(124,224,176,.85)" strokeWidth="2"/>
                <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="rgba(124,224,176,.85)" strokeWidth="2"/>
              </svg>
              {_t(lang, "Paiement sécurisé · Accès immédiat", "Secure payment · Instant access", "Pago seguro · Acceso inmediato")}
            </div>
          </button>
        </div>

        {(community > 0 || freshTs) && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 14px", margin: "14px 0 0", fontSize: 11.5, fontWeight: 600, color: "rgba(234,247,244,.62)" }}>
            {community > 0 && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ color: "#FFC72C", fontWeight: 800 }}>★</span>
                {_t(lang, `Déjà ${community}+ suivent leurs plages`, `${community}+ already track their beaches`, `${community}+ ya siguen sus playas`)}
              </span>
            )}
            {freshTs && (() => {
              const h = Math.max(1, Math.round((Date.now() - new Date(freshTs).getTime()) / 3.6e6))
              if (!(h >= 1 && h < 48)) return null
              const txt = _t(lang, `Données satellite mises à jour il y a ${h} h`, `Satellite data updated ${h}h ago`, `Datos satelitales actualizados hace ${h} h`)
              return <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 6, height: 6, borderRadius: "50%", background: "#22C55E" }} />{txt}</span>
            })()}
          </div>
        )}

        <a href={lang === "en" ? "/reliability/" : lang === "es" ? "/fiabilidad/" : "/fiabilite/"} target="_blank" rel="noopener"
          style={{ display: "block", textAlign: "center", margin: "10px 0 0", fontSize: 12, fontWeight: 800, color: "#FFC72C", textDecoration: "underline", textUnderlineOffset: 2 }}>
          {benefitCopy ? _t(lang, "Méthode, précision mesurée et limites →", "Method, measured accuracy & limitations →", "Método, precisión medida y límites →") : _t(lang, "Avant de payer, voyez nos erreurs →", "Before you pay, see our errors →", "Antes de pagar, vea nuestros errores →")}
        </a>

        {/* Transparence prix : le montant affiché EST le montant débité.
            ⚠️ 2026-11-09 — la surcharge USD saisonnière a été supprimée côté
            serveur : le chiffre affiché est le chiffre facturé, sans surcoût
            saisonnier. L'ancien bandeau de surcoût est donc retiré (il
            affichait un montant différent de celui débité). */}

        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "4px 12px", margin: "14px 0 2px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".01em", color: "rgba(234,247,244,.42)", lineHeight: 1.5 }}>
          <span>Mollie</span><span aria-hidden="true">·</span>
          <span>{_t(lang, "Pas d'abonnement", "No subscription", "Sin suscripción")}</span><span aria-hidden="true">·</span>
          <span>{copy.days}</span><span aria-hidden="true">·</span>
          <span>{_t(lang, "Paiement sécurisé", "Secure payment", "Pago seguro")}</span>
        </div>
      </div>

      {!noSticky && (
        <div className="sg-sticky" style={{ position: "sticky", bottom: 0, zIndex: 10, background: "linear-gradient(180deg,rgba(10,26,20,.97),rgba(10,26,20,.99))", borderTop: "1px solid rgba(255,199,44,.25)", padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, animation: "sgStickyIn .4s ease-out both" }}>
          <span style={{ flex: 1, fontSize: 11.5, fontWeight: 700, color: "#EAF7F4", lineHeight: 1.3 }}>
            {_t(lang, "Mollie · Sans engagement · 2 clics", "Mollie · No commitment · 2 clicks", "Mollie · Sin compromiso · 2 clics")}
          </span>
          <button onClick={buy} style={{ flex: "0 0 auto", padding: "9px 18px", borderRadius: 12, border: "none", background: "linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E8A317)", color: "#0D0D0D", fontWeight: 800, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit", boxShadow: "0 2px 0 0 rgba(0,0,0,.20)" }}>
            {_t(lang, "Voir le prix →", "See price →", "Ver precio →")}
          </button>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", fontSize: 9.5, fontWeight: 700, color: "rgba(234,247,244,.55)" }}>
            <span>🔒 Mollie</span><span aria-hidden="true">·</span>
            <span>💳 {_t(lang,"Sans carte","No card","Sin tarjeta")}</span><span aria-hidden="true">·</span>
            <span>⚡ 2 {_t(lang,"clics","clicks","clics")}</span>
          </div>
        </div>
      )}
    </div>
  )
})

export default PassOffer
