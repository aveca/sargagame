/**
 * PremiumBanner — bannière premium PERSISTANTE (visiteurs non-premium, toutes
 * les surfaces de l'app).
 *
 * POURQUOI (preuve funnel LIVE, relevé 2026-12-02 — cf. tests/unit/
 * paywall-stale-answer.test.cjs) :
 *   1 907 ouvertures du paywall → 27 clics CTA (1,42 %). Les entrées sont
 *   CONTEXTUELLES (bandeau carte en retard, fiches, whisper…) : un visiteur qui
 *   erre sur l'app sans rencontrer de garde n'a AUCUNE offre visible. Le seul
 *   patron déjà prouvé dans le produit — une offre toujours présente sur une
 *   surface — est la bannière carte `map_stale_offer` : 640 des 1 907 ouvertures
 *   (33 %) depuis UN point d'entrée. Cette bannière generalise ce patron à
 *   toutes les surfaces, pour les non-premium.
 *
 * CE QU'ELLE NE FAIT PAS (interdictions produit) :
 *   • PRIX D'ENTRÉE DÉRIVÉ, jamais en dur (front 2026-12-22) : le CTA nomme
 *     la durée et le prix du pass d'entrée (trip7) dérivés de src/lib/pricing.js
 *     (miroir serveur) dans la devise de la région (PAY_CUR). L'ancien verrou
 *     « zéro prix » reposait sur le mensuel 4,99 €, retiré le 2026-12-08
 *     (paiement unique) : le CTA « Voir l'offre » cachait le prix jusqu'à la
 *     modale, sur la surface persistante de toutes les pages. Régions sans
 *     caisse (PAY_CAPTURE_ONLY) : libellé historique, aucune promesse de prix.
 *     Verrouillé par le test unitaire (aucun montant littéral).
 *   • ZÉRO logique paiement/checkout : la SEULE porte est onPremium(src), la
 *     porte canonique de l'app (openPremium dans Sargasses_PROD.jsx) — même
 *     tracking, même funnel que les autres entrées.
 *   • Imports LAZY uniquement : ce composant est chargé en lazy (Suspense) ;
 *     pricing.js + PAY_CUR/PAY_CAPTURE_ONLY (exports de l'hôte, même patron
 *     qu'EngagementOverlays) vivent dans le chunk lazy, zéro octet eager.
 *
 * MESURE : chaque impression/CTA/dismiss est tracké avec src="banner_persistent"
 * → l'entrée est lisible dans les MÊmes logs funnel que `map_stale_offer`.
 *
 * ROLLBACK : ?pbanner=0 (render null immédiat, aucun effet). Dismiss utilisateur :
 * clé localStorage `sg_premium_banner_until` (TTL 7 jours) — persistant, jamais
 * collant : un non-premium qui ferme la bannière ne la subit pas pendant 7 jours.
 *
 * Géométrie (revue interface 2026-12-22, front 4) : barre slim UNE rangée
 * ancrée tout en bas (bottom:12px + consentement), SOUS la pile carte —
 * Trouve ta plage (76-120px), pastilles jours (120-164px), légende/hôtel
 * (164px+). Avant : bottom:118px + flexWrap → 155px de haut à 390px,
 * recouvrant pastilles jours, chip hôtel et légende (clic +2j intercepté,
 * mesuré Playwright mobile+desktop) ; desktop 83px recouvrait aussi les
 * pastilles. Le sous-titre ne s'affiche qu'à ≥1025px, où la barre passe
 * bas-gauche (460px) sans toucher le CTA centré. Le parent passe `blocked`
 * (paywall, surfaces plein écran, fiche, referral) car la bannière doit
 * CÉDER la place, jamais empiler.
 */
import React,{useState,useEffect}from"react"
import {PAY_CAPTURE_ONLY,PAY_CUR} from "./Sargasses_PROD.jsx"
import {PASS_DAYS,formatCents,passEffectiveCents} from "./lib/pricing.js"

// Rollback immédiat, sans état : ?pbanner=0.
const BANNER_OFF=(()=>{try{return /[?&]pbanner=0/.test(window.location.search)}catch(_){return false}})()
// Dismiss persistant — TTL 7 jours (ms).
const LS_UNTIL="sg_premium_banner_until"
const TTL_MS=7*24*3600*1000
const SRC="banner_persistent"
const INK="#0d0b14"
const PAPER="#FDF6E3"
const GOLD="#ffd23f"
const FONT="'Bricolage Grotesque',system-ui,sans-serif"

const lsGet=k=>{try{return localStorage.getItem(k)}catch(_){return null}}
const lsSet=(k,v)=>{try{localStorage.setItem(k,v)}catch(_){}}
function _t(lang,fr,en,es){return lang==="es"?es:lang==="en"?en:fr}

export default function PremiumBanner({lang,isPremium=false,blocked=false,onPremium,track}){
  const[visible,setVisible]=useState(()=>{
    if(BANNER_OFF||isPremium)return false
    const until=parseInt(lsGet(LS_UNTIL)||"0",10)
    return !(until>Date.now())
  })
  // Impression = la bannière RÉELLEMENT visible (jamais pendant un `blocked`).
  useEffect(()=>{
    if(!visible||blocked)return
    try{track&&track("sg_premium_banner_view",{src:SRC})}catch(_){}
  },[visible,blocked])

  if(BANNER_OFF||isPremium||blocked||!visible)return null

  const dismiss=()=>{
    lsSet(LS_UNTIL,String(Date.now()+TTL_MS))
    setVisible(false)
    try{track&&track("sg_premium_banner_dismiss",{src:SRC})}catch(_){}
  }
  // Prix d'entrée dérivé du catalogue (trip7, devise région) — aucun montant
  // en dur ; capture-only = libellé historique sans prix (pas de caisse).
  const entryPrice=PAY_CAPTURE_ONLY?null:formatCents(passEffectiveCents("trip7",PAY_CUR),PAY_CUR,lang)
  const cta=()=>{
    try{track&&track("sg_premium_banner_cta",{src:SRC})}catch(_){}
    onPremium&&onPremium(SRC) // porte canonique → openPremium(src) (tracking funnel inchangé)
  }

  return(
    <div data-testid="premium-banner" className="sg-pbanner" role="status" aria-live="polite"
      aria-label={_t(lang,"Offre premium","Premium offer","Oferta premium")}
      style={{
        position:"fixed",left:10,right:10,
        bottom:"calc(12px + var(--sg-consent-h,0px) + env(safe-area-inset-bottom))",
        marginLeft:"auto",marginRight:"auto",maxWidth:460,boxSizing:"border-box",
        zIndex:1040, // sous les fiches (1050) et modales, au-dessus du monde (1005) et du FAB chat (1030)
        background:PAPER,color:INK,
        border:`2.5px solid ${INK}`,borderRadius:14,boxShadow:`3px 3px 0 ${INK}`,
        padding:"6px 8px 6px 12px",
        display:"flex",alignItems:"center",gap:8,flexWrap:"nowrap", // UNE rangée slim : jamais sur les pastilles jours (revue 2026-12-22)
        animation:"slideUp .4s ease",
      }}>
      {/* ≥1025px : barre bas-gauche + sous-titre visible, CTA carte centré libre. */}
      <style>{`@media (max-width:640px){.sg-pbanner-badge{display:none!important}}@media (min-width:1025px){.sg-pbanner{left:16px!important;right:auto!important;width:460px;max-width:460px;margin:0!important}.sg-pbanner-sub{display:block!important}}`}</style>
      {/* Badge Veilleur (étoile — même glyphe que le dock « ✦ Veilleur »).
          Masqué ≤640px : vérif live Miami 2026-12-22, le titre EN/ES passait
          sur 3 lignes (barre 69px, bord contre Trouve ta plage) ; sans badge
          il tient sur 2 lignes (60px) dans les 3 langues. */}
      <span aria-hidden="true" className="sg-pbanner-badge" style={{
        flex:"0 0 auto",width:28,height:28,borderRadius:"50%",
        background:"linear-gradient(180deg,#FFE47A,#FFC72C)",border:`2px solid ${INK}`,
        display:"flex",alignItems:"center",justifyContent:"center",
        fontSize:14,fontWeight:800,color:INK,
      }}>✦</span>
      <div style={{flex:"1 1 160px",minWidth:0}}>
        <div style={{
          font:`800 14px/1.25 ${FONT}`,color:INK,
          overflowWrap:"break-word",
        }}>
          {_t(lang,"Le Veilleur voit 7 jours d'avance","The Watcher sees 7 days ahead","El Vigía ve 7 días por delante")}
        </div>
        <div className="sg-pbanner-sub" style={{
          display:"none", // slim <1025px : le titre porte l'offre, zéro chevauchement
          marginTop:2,font:`500 14px/1.35 ${FONT}`,color:"#5b5566",
          overflowWrap:"break-word",
        }}>
          {_t(lang,"Prévisions 7 jours et alertes personnalisées.","7-day forecasts and personal alerts.","Pronósticos de 7 días y alertas personalizadas.")}
        </div>
      </div>
      <button type="button" data-testid="premium-banner-cta" onClick={cta}
        style={{
          flex:"0 0 auto",marginLeft:"auto",display:"inline-flex",alignItems:"center",gap:6,
          minHeight:44,padding:"10px 13px",boxSizing:"border-box",
          background:GOLD,color:INK,border:`2.5px solid ${INK}`,borderRadius:10,
          boxShadow:`2px 2px 0 ${INK}`,cursor:"pointer",touchAction:"manipulation",
          font:`800 14px/1 ${FONT}`,
        }}>
        {entryPrice
          ? _t(lang,`${PASS_DAYS.trip7} j · ${entryPrice}`,`${PASS_DAYS.trip7} days · ${entryPrice}`,`${PASS_DAYS.trip7} días · ${entryPrice}`)
          : _t(lang,"Voir l'offre","See the offer","Ver la oferta")} <span aria-hidden="true">→</span>
      </button>
      <button type="button" data-testid="premium-banner-dismiss" onClick={dismiss}
        aria-label={_t(lang,"Fermer la bannière premium","Close the premium banner","Cerrar el banner premium")}
        style={{
          flex:"0 0 auto",width:44,height:44,borderRadius:10,
          background:"rgba(13,11,20,.06)",border:"1.5px solid rgba(13,11,20,.18)",
          color:INK,fontSize:15,lineHeight:1,cursor:"pointer",touchAction:"manipulation",
          display:"flex",alignItems:"center",justifyContent:"center",padding:0,
        }}>✕</button>
    </div>
  )
}