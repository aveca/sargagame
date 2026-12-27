/* PassStorefront — storefront des 3 passes (p30 en avant).
 * Extrait À L'IDENTIQUE de PremiumModal.jsx. Aucun prix, offre, caisse ni secret touché.
 * Chargé en lazy par PremiumModalBody uniquement quand showPassStorefront est vrai. */
import React,{memo,useState,useEffect} from "react"
import { PASS_DAYS, PASS_KEYS, passBaseCents, passCopy, passEffectiveCents, formatCents, perDayPassLabel } from "./lib/pricing.js"
import { getSegment } from "./lib/segment.js"
import { formatObservationTimestamp, satelliteAgeHours } from "./lib/format-freshness.mjs"
import * as SG from "./Sargasses_PROD.jsx"
const { _t, abVariant, track, PAY_LABEL } = SG
import { SG_QS, compareTableOn, CompareTable } from "./PremiumPaywallShared.jsx"

function useMediaQuery(query){
  const [matches, setMatches] = useState(false)
  useEffect(()=>{
    if(typeof window==="undefined") return
    const mq = window.matchMedia(query)
    setMatches(mq.matches)
    const handler = (e)=>setMatches(e.matches)
    mq.addEventListener?.("change", handler)
    return ()=>mq.removeEventListener?.("change", handler)
  },[query])
  return matches
}


//// ── B2C Pass storefront : les 3 passes de src/lib/pricing.js (p30 en avant) ──
// Un pass = une durée fixe = un paiement unique, SANS abonnement.
// Le clic pose passCtxRef puis ouvre l'écran de paiement (Mollie/Stripe/PayPal).
// Beacon de segmentation vers Apps Script (même endpoint que src/PassOffer.jsx).
const SEG_URL = "https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec"
function sbeacon(p) { try { const b = JSON.stringify({ type: "analytics_event", e: "sg_pass_seg", p: p || {}, t: Date.now() }); if (typeof navigator !== "undefined" && navigator.sendBeacon) navigator.sendBeacon(SEG_URL, b); else fetch(SEG_URL, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: b }).catch(() => {}) } catch (_) {} }

const PassStorefront = memo(function PassStorefront({ lang = "fr", currency = "eur", source = "unknown", setPayStep, passCtxRef, highlightedKey, sargData = null, onAlready }) {
  const cur = currency === "usd" ? "usd" : "eur"
  const featuredKey = "p30" // produit mis en avant (offre validée 2026-11-09)
  // S4 (plan CEO 2026-12-20) : modale directe sans interposition — les 3 durées
  // visibles d'emblée (plus de bouton « autres durées »), p30 présélectionné,
  // CTA nommant durée + prix dérivés. Baseline modal→CTA 0,54 %, lecture J+7
  // par source/langue. Rollback ?passmore=0 (repli) inchangé.
  const seg = getSegment()
  // Copy A/B : 85 % benefit-first, 15 % control. Override query pour QA/rollback.
  const copyVariant = (() => { try { const assigned = abVariant("pass_copy", ["control", "benefit"], [0.15, 0.85]); const q = typeof window !== "undefined" ? SG_QS() : ""; if (/[?&]passcopy=1(?:&|$)/.test(q)) return "benefit"; if (/[?&]passcopy=0(?:&|$)/.test(q)) return "control"; return assigned } catch (_) { return "control" } })()
  // CRO CTA prix transparent (Variant A) — 50/50 control / price_in_cta. Rollback ?crocta=0.
  const ctaVariant = (() => { try { const q = typeof window !== "undefined" ? SG_QS() : ""; if (/[?&]crocta=0(?:&|$)/.test(q)) return "control"; const assigned = abVariant("cro_cta_price", ["control", "price_in_cta"], [0.5, 0.5]); return assigned } catch (_) { return "control" } })()
  const money = (c) => formatCents(c, cur, lang)
  // ── V2 (2026-11-28) : dérivés UNIQUEMENT de src/lib/pricing.js ─────────────
  // €/jour et économie chiffrée ne sont JAMAIS écrits en dur : si la grille
  // serveur change, l'affichage suit (prix inchangés ici, miroir du serveur).
  // Snapshot de la query d'entrée (src/main.jsx) : il survit au replaceState
  // des deep-links (?paywall=1 → URL nue), sinon le rollback ?passui=0 serait
  // lu APRÈS nettoyage et donc ignoré sans trace.
  const passUIV2=(()=>{try{const q=SG_QS();return !/[?&]passui=0(?:&|$)/.test(q)}catch(_){return true}})()
  // SARG-PAYWALL-VARIANT-A-20261212 : VARIANTE A « L'essentiel » (choix
  // fondateur) — une offre en avant, les 2 autres durées VISIBLES mais
  // discrètes (plus de repli par défaut). Aucun prix, CTA, tracking ni checkout
  // modifié : les mêmes cartes se rendent, simplement visibles.
  // Rollback : ?passmore=0 replie les autres durées (ancien affichage V2) ;
  // ?passui=0 = V1 classique. NB : PR #1722 (draft, non mergée) faisait
  // l'inverse (repli + ouverture sur ?pass=) ; cette variante la supersède.
  const otherPassKeys=PASS_KEYS.filter(k=>k!==featuredKey)
  const [showOtherPasses]=useState(()=>{try{return !/[?&]passmore=0(?:&|$)/.test(SG_QS())}catch(_){return true}})
  // ── Réponse honnête « observation en retard » (SG-CRO-PAYWALL-003) ─────────
  // Le modal s'ouvre AUSSI depuis la carte monde quand l'observation satellite
  // est en retard (source `map_stale_offer` — mesure live 2026-12-02 : 640
  // ouvertures pour 5 CTA = 0,79 %, contre 7,4 % depuis une fiche plage).
  // L'utilisateur demande « quand reviennent mes prévisions ? » et tombait sur
  // une liste de prix muette = 33 % des ouvertures du paywall sans réponse.
  // On répond à SA question avec l'état RÉEL (même seuil 12 h et même
  // vocabulaire que le bandeau de la carte) puis l'offre réelle (prévision
  // 7 jours, ligne auditée TASK-P1-014). Aucune date de retour inventée,
  // aucune urgence, aucun prix ajouté, aucune promesse non vérifiée.
  // Le pass n'accélère PAS le satellite — c'est écrit, pas masqué.
  // Rollback : ?pwstale=0.
  const pwStale=(()=>{try{return !/[?&]pwstale=0(?:&|$)/.test(SG_QS())}catch(_){return true}})()
  const satAge=(()=>{try{return satelliteAgeHours(sargData)}catch(_){return null}})()
  // Âge RÉEL ≥ 12 h = exactement la condition du bandeau carte et de la fiche
  // (worldMapFreshness / BeachSheetComic : décision courante seulement < 12 h).
  // 2026-12-16 (SARG-PE2027-D5) : généralisé à TOUTES les entrées, pas
  // seulement `map_stale_offer` — la fiche suspend ses prévisions à 12 h, le
  // paywall doit le dire au même seuil quelle que soit la porte d'entrée, sinon
  // il promet « Prévision 7 jours ✓ » pendant que la fiche affiche « suspendues ».
  // Si la donnée est repartie entre-temps, le bloc ne s'affiche plus — jamais
  // de statut figé.
  const datedCtx=pwStale&&satAge!=null&&satAge>=12&&satAge<36
  const staleCtx=pwStale&&satAge!=null&&satAge>=36 // suspension seulement >=36h
  // Front deeplink (2026-12-22) : baseline 7 j source `deeplink` (?paywall=1
  // sans utm_source, liens directs/partages) = 217 ouvertures -> 3 clics CTA
  // (1,4 %). Ce visiteur atterrit A FROID sur la modale, sans plage ni contexte :
  // titre generique + premiere ligne = age de l'observation. On lui donne le
  // recit + la valeur concrete d'abord, honnetete datee conservee (12-36 h
  // date, >=36 h suspendu, jamais de verdict actuel promis). Gate strictement
  // source deeplink* : map_stale_offer / value_moment_verdict / autres sources
  // rendent a l'identique. Rollback ?pwdeeplink=0.
  const deeplinkCtx=(()=>{try{return !/[?&]pwdeeplink=0(?:&|$)/.test(SG_QS())&&/^deeplink(_|$)/.test(String(source||""))}catch(_){return false}})()
  // SARG-ACQUISITION-CONVERSION-20261213-01 : la réponse honnête « donnée en
  // retard » ne s'interpose plus entre l'entrée et l'offre. Mesure Supabase
  // 14 j : source map_stale_offer = 1 223 ouvertures du paywall → 1 clic CTA
  // (0,08 %), alors que les entrées intentionnelles convertissent à 15-20 %
  // avec le MÊME storefront. Le clic « Voir l'offre » doit atterrir sur
  // l'offre ; l'explication complète reste sur la MÊME surface, juste après
  // les passes. Rollback : ?pwstaleorder=0 (ancienne position), ?pwstale=0
  // (bloc masqué). Aucun prix, offre, checkout ni événement modifié.
  const staleAnswerAbove=(()=>{try{return /[?&]pwstaleorder=0(?:&|$)/.test(SG_QS())}catch(_){return false}})()
  // Dernière observation RÉELLE (jamais de date fabriquée) — même formateur que
  // WorldMapView pour que carte et modal affichent la même mesure.
  const lastObsLine=(()=>{
    try{
      if(!staleCtx&&!datedCtx)return null
      const sat=sargData?.erddapTimestamp
      if(!sat)return null
      return _t(lang,
        `Dernière observation satellite : ${formatObservationTimestamp(sat,"fr")}`,
        `Last satellite observation: ${formatObservationTimestamp(sat,"en")}`,
        `Última observación satelital: ${formatObservationTimestamp(sat,"es")}`)
    }catch(_){return null}
  })()
  const pdCents=(k)=>passEffectiveCents(k,cur)/100/PASS_DAYS[k]
  // « Le moins cher par jour » = CALCULÉ (argmin), pas une opinion.
  const bestRateKey=PASS_KEYS.reduce((a,b)=>pdCents(b)<pdCents(a)?b:a)
  // Économie vs le pass juste en dessous (arithmétique exacte, et vérifiable
  // à l'écran : les deux €/jour sont affichés côte à côte).
  const REF_BELOW={p30:"trip7",season:"p30"}
  const savingEur=(k)=>{const r=REF_BELOW[k];if(!r)return null;const v=pdCents(r)*PASS_DAYS[k]-passEffectiveCents(k,cur)/100;return v>0.005?v:null}
  // €/jour TOUJOURS attribué à son pass (« 0,50 €/jour · pass 30 jours ») :
  // un €/jour orphelin se comparait à celui d'un autre pass comme s'ils
  // parlaient du même produit (défaut mesuré 2026-12-16). Implémentation
  // unique dans src/lib/pricing.js, dérivée des prix réels, jamais en dur.
  const perDayLabel=(cents,days)=>perDayPassLabel(cents,days,cur,lang)
  // Unités de durée incassables : « Prévision 7 j » ne doit JAMAIS se couper
  // en « Prévision 7 » / « j » seul sur la ligne (défaut mesuré sur la carte
  // 30 j à 390×844). Espace insécable entre le nombre et son unité.
  const nbUnit=(s)=>String(s).replace(/(\d)\s+(j|d|jours?|days?|d[ií]as?)\b/gi,"$1 $2")
  // Exposition du storefront : sg_pass_offer_view + sbeacon view (mesure d'impression).
  useEffect(() => {
    try { sbeacon({ stage: "view", segment: seg, model: "oneprice", pass: featuredKey, copy_variant: copyVariant }) } catch (_) {}
    try { track("sg_pass_offer_view", { segment: seg, model: "oneprice", pass: featuredKey, cents: passEffectiveCents(featuredKey, cur), copy_variant: copyVariant }) } catch (_) {}
  }, [])
  const onBuy = (key) => {
    const base = passBaseCents(key, cur)
    const eff = passEffectiveCents(key, cur)
    const days = PASS_DAYS[key] || 30
    passCtxRef.current = { pass: key, cents: base, eff, days, cur }
    try { sbeacon({ stage: "cta", segment: seg, pass: key, cents: eff, base_cents: base, copy_variant: copyVariant }) } catch (_) {}
    // UNE seule émission sg_pass_cta par clic, avec l'attribution COMPLÈTE
    // (copy_variant + segment + source). Jamais de doublon depuis PremiumModal.
    try { track("sg_pass_cta", { pass: key, cents: eff, base_cents: base, segment: seg, copy_variant: copyVariant, cta_variant: ctaVariant, source, onsite: 1, method: "card" }) } catch (_) {}
    try { track("CTA_click", { livemode: true, correlation_id: (typeof crypto !== "undefined" && crypto.randomUUID && crypto.randomUUID()) || String(Date.now()), pass: key }) } catch (_) {}
    try { localStorage.setItem("sg_checkout_abandoned", JSON.stringify({ email: localStorage.getItem("sg_email") || "", ts: Date.now() })) } catch (_) {}
    setPayStep(true)
  }
  // Lien discret Pro (2026-12-08, décision coordinateur) : le Pro B2B vit sur
  // /pro/pricing/ (79 €/mois ou 690 €/an ; 89 $/mois ou 790 $/an en USD).
  // AUCUN checkout Pro dans le modal — simple lien vers la page de tarifs.
  const proHref=lang==="en"?"/pro/en/pricing/":lang==="es"?"/pro/es/pricing/":"/pro/pricing/"
  const proLink=(
    <a href={proHref} target="_blank" rel="noopener noreferrer" onClick={()=>{try{track("sg_b2b_open",{source:source||"unknown",from:"pass_storefront_pro"})}catch(_){}}}
      style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:44,margin:"4px 0 0",padding:"10px 6px",fontSize:14,fontWeight:700,color:"rgba(234,247,244,.75)",textDecoration:"underline",textUnderlineOffset:3,lineHeight:1.35}}>
      {cur==="usd"
        ?_t(lang,"Hôtel ou pro ? Pro : 89 $/mois ou 790 $/an →","Hotel or pro? Pro: $89/mo or $790/yr →","¿Hotel o pro? Pro: 89 $/mes o 790 $/año →")
        :_t(lang,"Hôtel ou pro ? Pro : 79 €/mois ou 690 €/an →","Hotel or pro? Pro: €79/mo or €690/yr →","¿Hotel o pro? Pro: 79 €/mes o 690 €/año →")}
    </a>
  )
  // Récupération d'un pass existant (2026-12-08) : le storefront est la vue
  // par défaut du modal — sans ce lien, un détenteur de pass n'avait aucun
  // moyen de retrouver son accès depuis l'écran principal.
  const alreadyLink=onAlready&&(
    <button type="button" onClick={onAlready}
      style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:44,margin:"0 auto",padding:"10px 6px",background:"none",border:"none",cursor:"pointer",fontFamily:"inherit",fontSize:14,fontWeight:700,color:"rgba(234,247,244,.75)",textDecoration:"underline",textUnderlineOffset:3,lineHeight:1.35}}>
      {_t(lang,"J'ai déjà un pass","I already have a pass","Ya tengo un pase")}
    </button>
  )
  // ROLLBACK documenté (contrat AGENTS.md) : ?passui=0 sert la mise en page
  // d'origine, conservée intacte ci-dessous.
  if (!passUIV2) return (
    <section className="sg-pass-storefront" style={{ marginBottom: 22, color: "#e6edf3" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#FFC72C", display: "inline-block" }} />
        <h2 style={{ font: "800 20px/1.1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing: "-.01em", color: "#fff", margin: 0 }}>
          {_t(lang, "Choisis ton pass", "Choose your pass", "Elige tu pase")}
        </h2>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
        {PASS_KEYS.map((key) => {
          const base = passBaseCents(key, cur)
          const eff = passEffectiveCents(key, cur)
          const days = PASS_DAYS[key] || 30
          const copy = passCopy(key, lang)
          const featured = key === featuredKey
          const highlighted = Boolean(highlightedKey) && highlightedKey === key && !featured
          const price = money(eff)
          return (
            <div key={key} style={{
              position: "relative", borderRadius: 16, padding: "15px 13px 17px",
              background: featured ? "linear-gradient(165deg,rgba(255,199,44,.15),rgba(255,199,44,.04))" : "rgba(255,255,255,.04)",
              border: featured ? "2px solid #FFC72C" : "1px solid rgba(255,255,255,.09)",
              boxShadow: featured ? "0 8px 28px rgba(255,199,44,.13),inset 0 0 0 1px rgba(255,199,44,.10)" : "0 4px 14px rgba(0,0,0,.22)",
              display: "flex", flexDirection: "column", gap: 7, minHeight: 300
            }}>
              {featured && (
                <span style={{ position: "absolute", top: 10, left: 12, zIndex: 2, font: "700 11px/1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing: ".08em", textTransform: "uppercase", color: "#FFC72C", background: "rgba(13,11,20,.72)", padding: "3px 8px", borderRadius: 999, border: "1px solid rgba(255,199,44,.35)" }}>
                  {_t(lang, "Le plus populaire", "Most popular", "Más popular")}
                </span>
              )}
              <h3 style={{ margin: "0 0 5px", font: "800 16px/1.15 'Bricolage Grotesque',system-ui,sans-serif", color: "#fff", letterSpacing: "-.005em" }}>{copy.title}</h3>
              <p style={{ margin: "0 0 9px", fontSize: 12.5, lineHeight: 1.4, color: "rgba(234,247,244,.62)" }}>{copy.sub}</p>
              <div className="anton" style={{ fontSize: 30, lineHeight: 1, color: "#FFC72C", marginBottom: 3, letterSpacing: "-.01em" }}>{price}</div>
              <div style={{ fontSize: 12, fontWeight: 800, color: "rgba(234,247,244,.6)", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 10 }}>{copy.days}</div>
              <button onClick={() => onBuy(key)} style={{
                width: "100%", cursor: "pointer", fontFamily: "inherit",
                font: "800 14px/1 'Bricolage Grotesque',system-ui,sans-serif", borderRadius: 12, padding: "12px",
                background: highlighted ? "linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E8A317)" : "linear-gradient(180deg,#0B2230,#08251F)",
                color: highlighted ? "#0D0D0D" : "#fff", boxShadow: highlighted ? "0 2px 0 0 rgba(0,0,0,.20)" : "1px 1px 0 rgba(255,255,255,.09)",
                border: highlighted ? "none" : "1px solid rgba(255,255,255,.12)"
              }}>
                {_t(lang, "Débloquer →", "Unlock →", "Desbloquear →")}
              </button>
              <div style={{ marginTop: "auto", fontSize: 12, color: "rgba(234,247,244,.6)", lineHeight: 1.4 }}>
                {_t(lang, "Paiement unique · sans engagement", "One-time · no commitment", "Pago único · sin compromiso")}
              </div>
            </div>
          )
        })}
      </div>
      <p style={{ fontSize: 12, opacity: .55, margin: "9px 0 0", textAlign: "center" }}>
        {_t(lang, "Mollie · paiement sécurisé · accès immédiat", "Mollie · secure payment · instant access", "Mollie · pago seguro · acceso inmediato")}
      </p>
      {proLink}
      {alreadyLink}
    </section>
  )
  // ── V2 ────────────────────────────────────────────────────────────────────
  // Objectif fondateur : « checkout plus beau / plus convertissant », SANS
  // toucher à l'argent. Prix, API, webhooks, passCtxRef et tracking sont
  // STRICTEMENT identiques à la version d'origine ci-dessus.
  // 1. la promesse est lue AVANT les prix (l'œil tombait sur 3 colonnes de
  //    chiffres sans savoir ce qu'on achetait) ;
  // 2. chaque pass affiche son €/jour (calculé) → comparaison immédiate ;
  // 3. l'économie du pass mis en avant est chiffrée et vérifiable à l'écran ;
  // 4. les 3 cartes disent enfin des choses différentes (sub + €/jour +
  //    usage) au lieu de répéter « Toutes les plages » ;
  // 5. la réassurance est UNE ligne lisible (+ preuve tiers consultable),
  //    pas 3 lignes grises 10,5 px répétées sous chaque bouton ;
  // 6. a11y : 3 CTA au nom accessible identique = piège lecteur d'écran →
  //    aria-label distinct par pass ; cibles tactiles ≥ 44 px ;
  // 7. mobile : carte mise en avant + 2 lignes compactes → les 3 passes
  //    tiennent dans le premier écran (390×844), la Saison n'est plus sous
  //    le pli.
  const trustRow = (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: "4px 10px", margin: "12px 0 0", fontSize: 14, fontWeight: 700, lineHeight: 1.5, color: "rgba(234,247,244,.72)" }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
          <rect x="4" y="10" width="16" height="10" rx="2" stroke="rgba(124,224,176,.9)" strokeWidth="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="rgba(124,224,176,.9)" strokeWidth="2" />
        </svg>
        {PAY_LABEL}
      </span>
      <span aria-hidden="true">·</span>
      <span>{_t(lang, "Paiement unique", "One-time payment", "Pago único")}</span>
      <span aria-hidden="true">·</span>
      <span>{_t(lang, "Accès immédiat", "Instant access", "Acceso inmediato")}</span>
      <span aria-hidden="true">·</span>
      <span>{_t(lang, "Sans engagement", "No commitment", "Sin compromiso")}</span>
    </div>
  )
  // Réponse à la question réelle de l'entrée « donnée en retard » (cf.
  // staleCtx plus haut) : état RÉEL de l'observation + date réelle + ce que
  // le pass fait VRAIMENT (auditable, CompareTable TASK-P1-014). Rendu par
  // défaut APRÈS les passes (l'entrée a déjà vu l'état sur la carte) ; en
  // ancienne position avec ?pwstaleorder=0. Rollback global : ?pwstale=0.
  const staleAnswer = (staleCtx||datedCtx) && (
    <div data-testid="pass-stale-answer" style={{
      margin: "0 0 11px", padding: "9px 11px", borderRadius: 12, textAlign: "left",
      background: "rgba(255,199,44,.07)", border: "1px solid rgba(255,199,44,.30)",
      display: "flex", flexDirection: "column", gap: 5,
    }}>
      <span data-testid="pass-stale-answer-status" style={{
        font: "800 14px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color: "#FFD27A",
      }}>
        {"⏳ "}{(satAge != null && satAge >= 12 && satAge < 36)
          ? _t(lang,
            "Dernière mesure satellite datée — verdict daté, pas en retard. La prochaine mesure satellite fait foi.",
            "Latest satellite reading is dated — dated verdict, not delayed. The next satellite reading decides.",
            "Última medición satelital fechada — veredicto fechado, sin retraso. Decide la próxima medición satelital.")
          : _t(lang,
            "Observation satellite en retard ou en cours de vérification — verdicts et prévisions suspendus. Aucune date de retour n'est annoncée : la prochaine mesure satellite fait foi.",
            "Satellite observation delayed or being verified — verdicts and forecasts are paused. No return date is announced: the next satellite reading decides.",
            "Observación satelital atrasada o en verificación — veredictos y pronósticos suspendidos. No se anuncia fecha de regreso: decide la próxima medición satelital.")}
      </span>
      {lastObsLine && (
        <span data-testid="pass-stale-answer-last" style={{
          font: "700 14px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color: "rgba(234,247,244,.68)",
        }}>{lastObsLine}</span>
      )}
      <span data-testid="pass-stale-answer-offer" style={{
        font: "700 14px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color: "rgba(234,247,244,.78)",
      }}>
        {_t(lang,
          "Le pass n'accélère pas le satellite : il débloque la prévision 7 jours de toutes les plages, à chaque mesure publiée pendant sa durée.",
          "A pass doesn't speed up the satellite: it unlocks the 7-day forecast for all beaches, on every measurement published while it is valid.",
          "El pase no acelera el satélite: desbloquea el pronóstico de 7 días de todas las playas, en cada medición publicada mientras siga vigente.")}
      </span>
    </div>
  )
  return (
    <section className="sg-pass-storefront" style={{ marginBottom: 18, color: "#e6edf3" }}>
      {/* Revue 2026-12-22 (mobile 390x844) : le CTA Saison etait coupe/sous le
          pli (Miami y=804-852, MQ hors 1er ecran) — les 3 passes doivent tenir
          sans scroll. Compaction presentation seulement (<=767 px) : panneau,
          sous-titre, liste datee, cartes et CTA resserres, badge recommandation
          sur une ligne. Texte, prix, aria et checkout inchanges ; plancher
          texte 14 px et cibles >= 44 px conserves. */}
      <style>{`@media (max-width:767px){
        .sg-modal-panel{padding:12px 16px 14px!important}
        .sg-pass-storefront{margin-bottom:10px!important}
        .sg-pass-subtitle{font-size:14px!important;line-height:1.35!important;margin-bottom:6px!important}
        .sg-pass-unlocks{gap:2px!important;line-height:1.3!important;margin-bottom:6px!important}
        .sg-pass-cards{gap:6px!important}
        .sg-pass-featured{padding:9px 11px 10px!important}
        .sg-pass-badge{white-space:nowrap;letter-spacing:.02em!important;padding:4px 8px!important}
        .sg-pass-featured-title{margin:4px 0 1px!important}
        .sg-pass-perday{margin-top:2px!important}
        .sg-pass-save{margin-top:4px!important}
        .sg-pass-cta-wrap{margin-top:6px!important}
        .sg-pass-secondary{padding:7px 10px!important}
        .sg-pass-sub{line-height:1.3!important}
        .sg-pass-cta{padding:11px 12px!important;font-size:15px!important}
      }`}</style>
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 5 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#FFC72C", display: "inline-block" }} />
        <h2 style={{ font: "800 20px/1.1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing: "-.01em", color: "#fff", margin: 0 }}>
          {deeplinkCtx
            ? _t(lang, "Ta plage, 7 jours d'avance", "Your beach, 7 days ahead", "Tu playa, 7 días por delante")
            : _t(lang, "Choisis ton pass", "Choose your pass", "Elige tu pase")}
        </h2>
      </div>
      {/* Sous-titre daté en contexte périmé (baseline 2026-12-19 : source
          map_stale_offer = 75 % des ouvertures, modal→CTA 0,45 %). Une ligne
          au point de décision : âge réel assumé + valeur du pass pour la
          suite ; le bloc staleAnswer détaillé reste après les passes.
          Frais (< 12 h) = sous-titre historique inchangé. Rollback ?pwstale=0. */}
      {deeplinkCtx ? (
      <p className="sg-pass-subtitle" data-testid="pass-deeplink-value" style={{ margin: "0 0 8px", fontSize: 15, lineHeight: 1.4, color: "rgba(234,247,244,.68)" }}>
        {datedCtx
          ? _t(lang,
              `Le Veilleur débloque la prévision 7 jours de toutes les plages + l'alerte si ta plage bascule. Dernière mesure il y a ${Math.floor(satAge)} h — verdict daté, pas en direct. Prix fixe, sans abonnement.`,
              `The Watchman unlocks the 7-day forecast for all beaches + an alert if your beach flips. Last reading ${Math.floor(satAge)}h ago — dated verdict, not live. Fixed price, no subscription.`,
              `El Vigía desbloquea el pronóstico de 7 días de todas las playas + la alerta si tu playa cambia. Última medición hace ${Math.floor(satAge)} h — veredicto fechado, no en directo. Precio fijo, sin suscripción.`)
          : staleCtx
          ? _t(lang,
              `Dernière mesure il y a ${Math.floor(satAge)} h : verdicts suspendus, aucun verdict actuel à vendre. Le pass prépare la suite — prévision 7 jours dès la prochaine mesure publiée + alerte si ta plage bascule. Prix fixe, sans abonnement.`,
              `Last reading ${Math.floor(satAge)}h ago: verdicts paused, no current verdict to sell. The pass is for what comes next — the 7-day forecast as soon as the next reading is published + an alert if your beach flips. Fixed price, no subscription.`,
              `Última medición hace ${Math.floor(satAge)} h: veredictos suspendidos, sin veredicto actual que vender. El pase es para lo que viene — pronóstico de 7 días en cuanto se publique la próxima medición + alerta si tu playa cambia. Precio fijo, sin suscripción.`)
          : _t(lang,
              "Le Veilleur débloque la prévision 7 jours de toutes les plages + l'alerte si ta plage bascule, dès l'accès ouvert. Prix fixe, sans abonnement.",
              "The Watchman unlocks the 7-day forecast for all beaches + an alert if your beach flips, as soon as access opens. Fixed price, no subscription.",
              "El Vigía desbloquea el pronóstico de 7 días de todas las playas + la alerta si tu playa cambia, en cuanto se abra el acceso. Precio fijo, sin suscripción.")}
      </p>
      ) : (
      <p className="sg-pass-subtitle" data-testid="pass-storefront-subtitle" style={{ margin: "0 0 8px", fontSize: 15, lineHeight: 1.4, color: "rgba(234,247,244,.68)" }}>
        {datedCtx
          ? _t(lang,
              `Observation il y a ${Math.floor(satAge)} h : verdict et prévision 7 jours datés, pas en direct. Le pass les débloque dès maintenant, avec alerte si ta plage bascule. Prix fixe, sans abonnement.`,
              `Observation ${Math.floor(satAge)}h ago: dated verdict and 7-day forecast, not live. The pass unlocks them now, with an alert if your beach flips. Fixed price, no subscription.`,
              `Observación hace ${Math.floor(satAge)} h: veredicto y pronóstico de 7 días fechados, no en directo. El pase los desbloquea ahora, con alerta si tu playa cambia. Precio fijo, sin suscripción.`)
          : staleCtx
          ? _t(lang,
              `Observation il y a ${Math.floor(satAge)} h : aucun verdict actuel à vendre. Le pass prépare la suite — prévision 7 jours dès la prochaine mesure publiée et alerte si ta plage bascule. Prix fixe, sans abonnement.`,
              `Observation ${Math.floor(satAge)}h ago: no current verdict to sell. The pass is for what comes next — the 7-day forecast as soon as the next reading is published, and an alert if your beach flips. Fixed price, no subscription.`,
              `Observación hace ${Math.floor(satAge)} h: sin veredicto actual que vender. El pase es para lo que viene — pronóstico de 7 días en cuanto se publique la próxima medición y alerta si tu playa cambia. Precio fijo, sin suscripción.`)
          : _t(lang, "Un prix fixe pour une durée fixe. Pas d'abonnement, rien qui se renouvelle.", "One fixed price for a fixed duration. No subscription, nothing renews.", "Un precio fijo por una duración fija. Sin suscripción, nada se renueva.")}
      </p>
      )}
      {/* Ancienne position (rollback ?pwstaleorder=0) : la réponse avant les
          prix. Par défaut l'offre passe d'abord
          (SARG-ACQUISITION-CONVERSION-20261213-01). */}
      {/* Cycle fuite stale (2026-12-21, baseline modal→CTA map_stale_offer
          0,45 %) : ce que le pass débloque CONCRÈTEMENT, au point de décision
          et avant les prix — uniquement les 2 lignes auditées CompareTable
          (prévision 7 jours, alerte bascule) + accès immédiat déjà promis par
          trustRow. Aucune promesse nouvelle, aucune urgence. Rollback
          ?pwstale=0 (staleCtx faux = sous-titre, liste et libellé CTA
          historiques). */}
      {/* 2026-12-22 (front map_stale_offer, baseline 7 j : 1 091 ouvertures
          → 6 CTA = 0,55 %) : la liste de valeur n'existait qu'à ≥ 36 h,
          alors que le moment DATÉ 12-36 h est le régime normal (mesuré live
          31 h : unlocks absent, CTA secondaires sans durée). Même liste
          auditée en contexte daté, 1re ligne adaptée : la prévision datée
          est débloquée dès maintenant, jamais présentée en direct.
          Rollback ?pwstale=0 inchangé. */}
      {(datedCtx || staleCtx) && (
        <ul className="sg-pass-unlocks" data-testid="pass-stale-unlocks" style={{ margin: "0 0 8px", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 3, fontSize: 14, fontWeight: 700, lineHeight: 1.35, color: "rgba(234,247,244,.82)" }}>
          <li>{"✓ "}{datedCtx
            ? _t(lang, "Le Veilleur te montre la prévision 7 jours datée de toutes les plages, dès maintenant", "The Watcher shows you the dated 7-day forecast for all beaches, right now", "El Vigía te muestra el pronóstico fechado de 7 días de todas las playas, ahora mismo")
            : _t(lang, "Prévision 7 jours de toutes les plages, dès la prochaine mesure publiée", "7-day forecast for all beaches, from the next published reading", "Pronóstico de 7 días de todas las playas, desde la próxima medición publicada")}</li>
          <li>{"✓ "}{_t(lang, "Alerte si ta plage bascule pendant la durée du pass", "Alert if your beach flips while your pass is valid", "Alerta si tu playa cambia mientras dure tu pase")}</li>
          <li>{"✓ "}{_t(lang, "Accès immédiat après paiement, rien qui se renouvelle", "Instant access after payment, nothing renews", "Acceso inmediato tras el pago, nada se renueva")}</li>
        </ul>
      )}
      {staleAnswerAbove && staleAnswer}
      {/* 2026-12-21 : les 3 durées visibles d'un coup en 390 px (friction
          prouvée, baseline modal→CTA 0,54 %) — espacements resserrés, CTA
          secondaires courts, panneau 92vh. Prix/durées/aria inchangés. */}
      <div className="sg-pass-cards" style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        {PASS_KEYS.map((key) => {
          const base = passBaseCents(key, cur)
          const eff = passEffectiveCents(key, cur)
          const days = PASS_DAYS[key] || 30
          const copy = passCopy(key, lang)
          const featured = key === featuredKey
          const highlighted = Boolean(highlightedKey) && highlightedKey === key && !featured
          const price = money(eff)
          const perDay = perDayLabel(eff, days)
          const save = savingEur(key)
          const refDays = REF_BELOW[key] ? PASS_DAYS[REF_BELOW[key]] : null
          const bestRate = key === bestRateKey
          const aria = _t(lang, `Débloquer ${copy.title} — ${price}`, `Unlock ${copy.title} — ${price}`, `Desbloquear ${copy.title} — ${price}`)
          {/* CTA : contrôle garde le libellé actuel ; Variant A (prix transparent)
              ajoute systématiquement la durée + le prix dans le libellé. */}
          const ctaLabel = (() => {
            const forceDuration = ctaVariant === "price_in_cta"
            if ((datedCtx || staleCtx) && featured) {
              return _t(lang, `${days} jours + alerte — ${price} →`, `${days} days + alert — ${price} →`, `${days} días + alerta — ${price} →`)
            }
            if (featured) {
              return _t(lang, `Débloquer ${days} jours — ${price} →`, `Unlock ${days} days — ${price} →`, `Desbloquear ${days} días — ${price} →`)
            }
            if (deeplinkCtx) {
              return _t(lang, `Débloquer ${days} j — ${price} →`, `Unlock ${days} d — ${price} →`, `Desbloquear ${days} d — ${price} →`)
            }
            if (datedCtx || staleCtx) {
              return _t(lang, `${days} jours — ${price} →`, `${days} days — ${price} →`, `${days} días — ${price} →`)
            }
            if (forceDuration) {
              return _t(lang, `Débloquer ${days} j — ${price} →`, `Unlock ${days} d — ${price} →`, `Desbloquear ${days} d — ${price} →`)
            }
            return _t(lang, `Débloquer — ${price} →`, `Unlock — ${price} →`, `Desbloquear — ${price} →`)
          })()
          const cta = (
            <button className="sg-pass-cta" onClick={() => onBuy(key)} aria-label={aria} data-pass={key} style={{
              cursor: "pointer", fontFamily: "inherit", minHeight: 44,
              font: "800 16px/1 'Bricolage Grotesque',system-ui,sans-serif", borderRadius: 12, padding: "13px 18px",
              background: (highlighted || featured) ? "linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E8A317)" : "linear-gradient(180deg,#1A5852,#3fd07f)",
              color: (highlighted || featured) ? "#0D0D0D" : "#fff",
              boxShadow: (highlighted || featured) ? "0 3px 0 0 rgba(0,0,0,.30),0 8px 20px rgba(232,168,0,.22)" : "1px 1px 0 rgba(255,255,255,.09)",
              border: (highlighted || featured) ? "none" : "1px solid rgba(255,255,255,.14)",
              ...(deeplinkCtx && !featured ? { padding: "13px 12px", font: "800 15px/1 'Bricolage Grotesque',system-ui,sans-serif", whiteSpace: "nowrap" } : {})
            }}>
              {ctaLabel}
            </button>
          )
          if (featured) return (
            <div key={key} className="sg-pass-featured" data-pass={key} data-preselected="true" style={{
              position: "relative", borderRadius: 18, padding: "11px 12px 12px",
              background: "linear-gradient(165deg,rgba(255,199,44,.16),rgba(255,199,44,.03) 62%,transparent)",
              border: "2px solid #FFC72C",
              boxShadow: "0 6px 0 0 rgba(0,0,0,.28),0 16px 40px rgba(232,168,0,.16),inset 0 0 0 1px rgba(255,228,122,.14)"
            }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  {/* Plancher de lisibilité mobile 14 px (SARG-HOME-FIRSTSCREEN-OVERHAUL-20261216-01) */}
                  <span className="sg-pass-badge" style={{ display: "inline-block", font: "800 14px/1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing: ".08em", textTransform: "uppercase", color: "#0D0D0D", background: "linear-gradient(135deg,#FFE47A,#FFC72C)", padding: "5px 10px", borderRadius: 999 }}>
                    {_t(lang, "Notre recommandation", "Our recommendation", "Nuestra recomendación")}
                  </span>
                  <h3 className="sg-pass-featured-title" style={{ margin: "5px 0 2px", font: "800 18px/1.15 'Bricolage Grotesque',system-ui,sans-serif", color: "#fff", letterSpacing: "-.005em" }}>{copy.title}</h3>
                  {/* Méta-ligne UNIFIÉE : les 3 cartes lisent désormais la même
                      règle (sous-titre → « €/jour · durée », prix à droite).
                      La durée de la carte recommandée manquait avant ce polish. */}
                  <p className="sg-pass-sub" style={{ margin: 0, fontSize: 14, lineHeight: 1.4, color: "rgba(234,247,244,.66)", textWrap: "balance" }}>{nbUnit(copy.sub)}</p>
                  <div className="sg-pass-perday" style={{ marginTop: 4, fontSize: 14, fontWeight: 800, color: "rgba(234,247,244,.78)" }}>{perDay}</div>
                </div>
                <div style={{ flexShrink: 0, textAlign: "right" }}>
                  <div className="anton" style={{ fontSize: 32, lineHeight: .95, color: "#FFC72C", letterSpacing: "-.01em" }}>{price}</div>
                </div>
              </div>
              {save != null && (
                <div className="sg-pass-save" style={{ marginTop: 6, display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 800, color: "#7CE0A0" }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M20 6 9 17l-5-5" stroke="#7CE0A0" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  {_t(lang, `${money(Math.round(save * 100))} de moins qu'au tarif ${refDays} jours`, `${money(Math.round(save * 100))} less than the ${refDays}-day rate`, `${money(Math.round(save * 100))} menos que la tarifa de ${refDays} días`)}
                </div>
              )}
              {/* CTA pleine largeur (zone du pouce — HIG Apple / Material) sur
                  la carte mise en avant : c'est l'action principale de l'écran. */}
              <div className="sg-pass-cta-wrap" style={{ marginTop: 8 }}>{React.cloneElement(cta, { style: { ...cta.props.style, width: "100%" } })}</div>
            </div>
          )
          // Simplification : les durées secondaires restent repliées tant que
          // l'utilisateur ne demande pas à les voir (mêmes cartes, mêmes prix).
          if (!showOtherPasses) return null
          return (
            <div key={key} className="sg-pass-secondary" data-pass={key} style={{
              display: "flex", alignItems: "center", gap: 10, borderRadius: 15, padding: "9px 11px",
              background: highlighted ? "rgba(255,199,44,.09)" : "rgba(255,255,255,.04)",
              border: highlighted ? "1.5px solid rgba(255,199,44,.5)" : "1px solid rgba(255,255,255,.09)"
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                  <h3 style={{ margin: 0, font: "800 14px/1.15 'Bricolage Grotesque',system-ui,sans-serif", color: "#fff" }}>{copy.title}</h3>
                  {bestRate && (
                    <span style={{ font: "800 14px/1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing: ".06em", textTransform: "uppercase", color: "#7CE0A0", border: "1px solid rgba(124,224,160,.4)", padding: "4px 8px", borderRadius: 999, whiteSpace: "nowrap" }}>
                      {_t(lang, "Le moins cher par jour", "Lowest cost per day", "El más barato por día")}
                    </span>
                  )}
                </div>
                <p className="sg-pass-sub" style={{ margin: "3px 0 0", fontSize: 14, lineHeight: 1.35, color: "rgba(234,247,244,.68)", textWrap: "balance" }}>{nbUnit(copy.sub)}</p>
                <div className="sg-pass-perday" style={{ marginTop: 4, fontSize: 14, fontWeight: 800, color: "rgba(234,247,244,.78)" }}>{perDay}</div>
              </div>
              <div style={{ flexShrink: 0, textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 7 }}>
                <div className="anton" style={{ fontSize: 21, lineHeight: 1, color: "#FFC72C" }}>{price}</div>
                {cta}
              </div>
            </div>
          )
        })}
      </div>
      {/* Réponse honnête rendue APRÈS l'offre par défaut (rollback
          ?pwstaleorder=0 pour l'ancienne position avant les prix). */}
      {!staleAnswerAbove && staleAnswer}
      {/* Preuve tiers AU-DESSUS de la bande de réassurance : le lien porte le
          moat (honnêteté) et doit être lu au point de doute, pas en footer. */}
      <a href={lang === "en" ? "/reliability/" : lang === "es" ? "/fiabilidad/" : "/fiabilite/"} rel="noopener"
        style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 44, margin: "8px 0 0", padding: "10px 6px", fontSize: 14, fontWeight: 800, color: "#FFC72C", textDecoration: "underline", textUnderlineOffset: 3, lineHeight: 1.35 }}>
        {_t(lang, "Méthode, précision mesurée et limites →", "Method, measured accuracy & limitations →", "Método, precisión medida y límites →")}
      </a>
      {trustRow}
      {proLink}
      {alreadyLink}
      {/* Comparatif Gratuit / Premium — AUDIT HONNÊTETÉ 2026-12-01 (TASK-P1-014).
          Surface RÉELLEMENT affichée (PassStorefront = flux par défaut du modal).
          AUDIT ADVERSARIAL 2026-12-01 : chaque ligne recâblée sur le code VIVANT
          (les 2 preuves d'origine étaient du code mort — voir Commentaire de
          définition CompareTable, plus haut, pour le détail des fichiers/lignes) :
          · « Verdict jour » gratuit ✓ : verdict rendu à tous, aucun gate premium.
          · « Prévision 7 jours » gratuit ✗ : flou J+1..J6 (BeachSheetComic
            Sargasses_PROD.jsx:4757/4778/4606 — PAS BeachSheet.jsx, fichier mort).
          · « Alerte si ta plage bascule » gratuit ✗ : réservée Premium par le code
            (send-notifications.cjs:595-597) et AUCUN cron ne la déclenche
            (morning-brief.yml = brief seul ; retour l.1025 avant la détection) ⇒
            BUG-2026-019 (P0) si la copie Premium est gardée telle quelle.
          · « Détail complet de la plage » gratuit ✓ : bouton « Fiche complète → »
            sans condition premium (ChasseHome.jsx:873-875) — l'ancien ✗ sous-
            estimait le gratuit.
          SUPPRIMÉ car non honnête : « Historique 30j » (fonctionnalité inexistante —
          aucune vue/export/API dans src/), « Sans pub » (aucune pub servie dans l'app),
          « Prévision 3j » (palier fictif). Rollback : ?premiumcompare=0. */}
      {compareTableOn && <CompareTable lang={lang}/>}
    </section>
  )
})
export default PassStorefront
