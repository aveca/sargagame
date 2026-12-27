/* PremiumModalBody — corps du paywall (storefront + skins + tunnel de paiement).
 * Extrait À L'IDENTIQUE de PremiumModal.jsx. Les sous-chunks (PassStorefront,
 * B2BModal, WorldPaywall, ComicPaywall) sont chargés en lazy ; seul le code
 * nécessaire au variant ouvert est téléchargé. Les helpers partagés viennent
 * de PremiumPaywallShared.jsx. Aucun prix, offre, caisse ni secret touché. */
import React,{useState,useEffect,useMemo,useRef,useCallback,memo,Component,Suspense} from "react"
import { PASS_DAYS, passBaseCents, resolvePass } from "./lib/pricing.js"
import { legalHref as _legalHref } from "./lib/legal-links.js"
import { satelliteAgeHours, lcOfferCtaCopy } from "./lib/format-freshness.mjs"
import { paymentErrorCopy } from "./lib/payment-error-copy.mjs"
import * as SG from "./Sargasses_PROD.jsx"
const {
  BEACHES_FALLBACK, BEACH_TO_SARG, C, EUR_TRIP_CENTS, IS_NEW_REGION,
  PAY_CAPTURE_ONLY, PAY_CUR, PAY_LABEL, PAY_PROVIDER, PRICE_TRIP, PRICE_TRIP_EUR,
  REGION, SARG_TO_BEACH, STRIPE_PK, SUPPORT_EMAIL, T, TRIP_CENTS,
  VEILLEUR_MOOD, __COMM, __REL, _t, abVariant, fmtPassPrice, loadStripeJs,
  miVeil, moodFromStatus, sgMyReferralCode, sgReferredBy, sgToast, sgVerifySub, submitLead,
  track, walletAvail
} = SG
import { SG_QS, compareTableOn, CompareTable, useModalA11y, PremiumModalSkeleton } from "./PremiumPaywallShared.jsx"

const PassStorefront=lazy(()=>import("./PassStorefront.jsx"))
const B2BModal=lazy(()=>import("./B2BModal.jsx"))
const WorldPaywall=lazy(()=>import("./WorldPaywall.jsx"))
const ComicPaywall=lazy(()=>import("./ComicPaywall.jsx"))

// ── Flags d'honnêteté du paywall (déplacés de l'ancien PremiumModal.jsx) ─────
const PAY_PROMISE_HONEST=(()=>{try{return !/[?&]pwhonest=0/.test(SG_QS())}catch(_){return true}})()
const PAY_VALUE_RECAP=(()=>{try{return /[?&]payrecap=1/.test(SG_QS())}catch(_){return false}})()
const MOLLIE_WALLETS_ENABLED=false

function PremiumModalBody({onClose,lang,source,onActivated,sargData,island,beach,retryCtx}){
  // ── Bannière de relance après paiement NON abouti (2026-12-17) ────────────
  // CONTRAT RÉPARÉ. Avant ce correctif, trois défauts se combinaient et le
  // client qui revenait d'un paiement annulé / expiré / échoué / non confirmé
  // voyait un paywall MUET : (1) le message d'échec était collé sans clé à la
  // fin de l'URL dans Sargasses_PROD (`&status=canceledPaiement annulé`), donc
  // indécodable ; (2) il était produit par `_t()` avec une signature inversée →
  // texte EN dans une UI FR ; (3) personne ne lisait `sg_payment_retry` malgré
  // le commentaire qui l'affirmait.
  // Ici : Sargasses_PROD transmet le contexte (prop `retryCtx`) et pose le
  // marqueur durable `sg_payment_retry` dans sessionStorage. On le relit en
  // repli (ouverture directe après un retour d'échec). Le statut porte un CODE ;
  // le libellé est localisé avec la langue RÉELLE du paywall.
  // HONNÊTETÉ : dans les 4 cas, aucun débit n'a abouti — aucune promesse
  // inventée, aucune garantie commerciale ajoutée. Rollback : ?payretry=0.
  const retryCtxResolved=(retryCtx&&retryCtx.status)?retryCtx:(()=>{try{
    const c=JSON.parse(sessionStorage.getItem("sg_payment_retry")||"null")
    if(c&&c.status)return c
  }catch(_){}return null})()
  const RETRY_OFF=(()=>{try{return /[?&]payretry=0/.test(SG_QS())}catch(_){return true}})()
  const retryStatus=retryCtxResolved?(retryCtxResolved.status||"unconfirmed"):""
  const retryEmail=(retryCtxResolved&&retryCtxResolved.email)||""
  const showRetryBanner=!!retryCtxResolved&&!RETRY_OFF&&!PAY_CAPTURE_ONLY
  const retryTrackedRef=useRef(false)
  useEffect(()=>{
    if(!showRetryBanner||retryTrackedRef.current)return
    retryTrackedRef.current=true
    // L'email connu est réinjecté pour que le champ du paywall soit pré-rempli
    // (reçu d'accès + relance panier abandonné) — l'utilisateur ne le retape pas.
    if(retryEmail)try{localStorage.setItem("sg_email",retryEmail)}catch(_){}
    try{track("sg_payment_retry_view",{status:retryStatus,plan:retryCtxResolved?.plan||"",source:source||"unknown"})}catch(_){}
  },[showRetryBanner,retryStatus,retryEmail])
  const retryCopy=(()=>{
    if(retryStatus==="canceled")return{title:_t(lang,"Paiement annulé","Payment canceled","Pago cancelado"),
      body:_t(lang,"Tu as quitté la page de paiement — rien n'a été débité.","You left the payment page — nothing was charged.","Saliste de la página de pago — no se cobró nada.")}
    if(retryStatus==="expired")return{title:_t(lang,"Paiement expiré","Payment expired","Pago expirado"),
      body:_t(lang,"Le lien de paiement a expiré — rien n'a été débité.","The payment link expired — nothing was charged.","El enlace de pago expiró — no se cobró nada.")}
    if(retryStatus==="failed")return{title:_t(lang,"Paiement échoué","Payment failed","Pago fallido"),
      body:_t(lang,"Le paiement n'a pas abouti — rien n'a été débité. Réessaie, ou écris-nous si ça persiste.","The payment did not go through — nothing was charged. Try again, or contact us if it persists.","El pago no se concretó — no se cobró nada. Reintenta, o escríbenos si persiste.")}
    return{title:_t(lang,"Paiement non confirmé","Payment not confirmed","Pago no confirmado"),
      body:_t(lang,"Ta banque n'a pas encore répondu — rien n'a été débité. Réessaie : ton accès s'ouvrira dès la validation.","Your bank hasn't answered yet — nothing was charged. Try again: your access opens on confirmation.","Tu banco aún no respondió — no se cobró nada. Reintenta: tu acceso se abre al confirmarse.")}
  })()
  const v2Enabled=(()=>{try{return !/[?&]sguxv2=0(?:&|$)/.test(SG_QS())}catch(_){return true}})()
  const LL=T[lang]||T.fr
  // Capture B2B (hôtels/collectivités) — porte discrète vers le drip B2B existant.
  const [showB2B,setShowB2B]=useState(false)
  // ── Palmarès publié (« sell the track record, not the map ») ──────────────
  // Le moat = notre fiabilité auditable. On la fetch à l'OUVERTURE du paywall
  // (1 seul fetch, modal monté → pas de prop-threading dans le monolithe) et on
  // la surface au POINT DE DÉCISION (fuite #1 modal→CTA 2%) façon Airbnb : note
  // + volume + « public ». Honnêteté dure : on montre la fiabilité « mer propre »
  // PAR RÉGIME (le nombre fort qui ne s'auto-mutile jamais), JAMAIS le hit-rate
  // par plage (descend à 23% en saison calme = self-harm, cf reliability-badge).
  const[_trackRec,_setTrackRec]=useState(null)
  useEffect(()=>{let ok=true;fetch("/api/copernicus/track-record.json").then(r=>r.json()).then(d=>{if(ok)_setTrackRec(d)}).catch(()=>{});return()=>{ok=false}},[])
  // TASK-P1-001 (2026-12-02) : tirage abVariant("pw_proof") RETIRÉ — le test est
  // gelé sur "control" depuis la freeze map 2026-08-04, donc le tirage aléatoire
  // (et son coût : appel + poids) ne pouvait retourner QUE "control". Le drapeau
  // reste un override URL simple : ?pwproof=1 prévisualise le bras « record »
  // (QA), ?pwproof=0 est le rollback (défaut = control).
  const pwProof=(()=>{try{const q=SG_QS();if(/[?&]pwproof=1/.test(q))return true;if(/[?&]pwproof=0/.test(q))return false;return false}catch(_){return false}})()
  // A/B preuve sociale (PassOffer) : badge communauté HONNÊTE (__COMM = plancher leads email).
  // PROMU EN DÉFAUT — preuve sociale honnête toujours visible. Rollback ?pwsocial=0.
  const pwSocial=(()=>{try{if(/[?&]pwsocial=0/.test(SG_QS()))return false;if(/[?&]pwsocial=1/.test(SG_QS()))return true;return true}catch(_){return true}})()
  // A/B fraîcheur (PassOffer) : "Données mises à jour il y a Xh" — récence réelle du pipeline.
  // PROMU EN DÉFAUT — fraîcheur toujours visible. Rollback ?pwfresh=0.
  const pwFresh=(()=>{try{if(/[?&]pwfresh=0/.test(SG_QS()))return false;if(/[?&]pwfresh=1/.test(SG_QS()))return true;return true}catch(_){return true}})()
  const _passUpdatedAt=sargData?.updatedAt||sargData?.erddapTimestamp||null
  // Fraîcheur satellite à l'écran de paiement : MÊME seuil 12 h que la fiche et
  // le bandeau carte (satelliteAgeHours), MÊME copie honnête que ChasseHome
  // (lcOfferCtaCopy → pausedNote, BUG-2026-015). En pause on ne présente pas la
  // prévision 7 jours comme disponible maintenant ; le pass et ses autres
  // avantages restent réels et inchangés (aucun prix/checkout touché).
  const _payFcPaused=(()=>{try{const a=satelliteAgeHours(sargData);return a!=null&&a>=36}catch(_){return false}})()
  const _payPauseNote=(()=>{try{return _payFcPaused?lcOfferCtaCopy(sargData,lang,Date.now(),false).note:""}catch(_){return ""}})()
  // Preuve du moat au point de décision : lien /fiabilite/ à l'écran « Avant de
  // payer » (doctrine storytelling temps #5). Défaut ON, rollback ?pwrel=0.
  const pwRel=(()=>{try{return !/[?&]pwrel=0/.test(SG_QS())}catch(_){return true}})()
  // Régime au plus gros échantillon « mer propre » = nombre fort ET honnête.
  const _recordProof=(()=>{
    try{
      const r=_trackRec;if(!r||!r.byRegime)return null
      const best=Object.values(r.byRegime).filter(x=>x&&x.cleanSamples>0).sort((a,b)=>b.cleanSamples-a.cleanSamples)[0]
      if(!best||!best.cleanReliabilityPct)return null
      const pct=best.cleanReliabilityPct,nf=best.cleanSamples.toLocaleString(lang==="en"?"en-US":lang==="es"?"es-ES":"fr-FR")
      return _t(lang,
        `${pct}% justes · ${nf} prévisions « mer propre » vérifiées · registre public`,
        `${pct}% correct · ${nf} “clean water” forecasts satellite-checked · public record`,
        `${pct}% correctos · ${nf} pronósticos “agua limpia” verificados · registro público`)
    }catch(_){return null}
  })()
  // RETIRÉ 2026-12-08 (paiement unique) : hasAnnual/hasPro/isPro. L'abonnement
  // 4,99 €/49 € n'a jamais eu de checkout fonctionnel ; le Pro B2B vit sur
  // /pro/pricing/ (lien discret dans le storefront). Mémoire : les abos legacy
  // €4.99 existants gardent leur accès via sgVerifySub ; le Pro est strictement additif.
  // Real beach data from live sargassum.json — makes the "morning brief" preview genuine
  // levels is keyed by numeric index ("0","1",...); beach id is in b.id field
  const _lvls=Object.values(sargData?.levels||{})
  const _islandLvls=_lvls.filter(b=>island==="gp"?b.id?.startsWith("gp-"):!b.id?.startsWith("gp-"))
  // Même source que le header de liste (status==='clean') — l'ancien seuil
  // score>=70 contredisait le compte "{x}/{y} plages propres" affiché ailleurs.
  const _cleanCount=_islandLvls.filter(b=>b.status==="clean").length
  const _totalCount=_islandLvls.length
  // FIX modal→CTA (fuite #1, 2% sur 3416 modals) : en SAISON CALME (≥80% propres,
  // 64% du temps) l'argument « alerte AVANT que ça tourne » tombe à plat — rien ne
  // tourne. A/B pw_calm : pivot vers la valeur que le GRATUIT n'a PAS et qui convertit
  // SANS peur = la prévision (« sache où sera la mer DEMAIN »). ?pwcalm=1/0 en QA.
  const _allCalm=_totalCount>0&&(_cleanCount/_totalCount)>=0.8
  // PROMU EN DÉFAUT (cohérence élévation premium) : la value-prop POSITIVE en saison
  // calme (« Sache où sera la mer demain ») est le défaut 85%, 15% holdout mesurable.
  // TASK-P1-001 (2026-12-02) : tirage abVariant("pw_calm") RETIRÉ — test gelé sur
  // "calm" (promu 85 %) → le tirage ne pouvait retourner QUE "calm". Défaut = true
  // (valeur promue) ; ?pwcalm=0 reste le ROLLBACK documenté du pivot saison calme.
  const pwCalm=(()=>{try{const q=SG_QS();if(/[?&]pwcalm=1/.test(q))return true;if(/[?&]pwcalm=0/.test(q))return false;return true}catch(_){return true}})()
  const _topBeach=[..._islandLvls].sort((a,b)=>b.score-a.score)[0]
  // Nouvelles régions : ids opaques (pc001…) → nom réel depuis REGION.beaches.
  // MQ/GP : derivation slug historique inchangée.
  // Nom CANONIQUE — le slug-derive cassait les noms GP au point de décision
  // (« Pt Chateaux » au lieu de « Pointe des Châteaux ») → modal→CTA GP 0,9% (3× MQ).
  // Même source que _kidsOf (BEACHES_FALLBACK via SARG_TO_BEACH) + track-record en
  // filet (guardé), slug-derive en dernier recours (anti-null pendant le fetch). wupuzpuuh.
  const _nameOf=lv=>{
    if(!lv||!lv.id)return null
    if(IS_NEW_REGION)return REGION.beaches?.find(b=>b.id===lv.id)?.name||null
    const canon=BEACHES_FALLBACK.find(b=>b.id===SARG_TO_BEACH[lv.id])?.name
      ||(_trackRec&&_trackRec.byBeach&&_trackRec.byBeach[lv.id]&&_trackRec.byBeach[lv.id].name)
    return canon||lv.id.replace(/^gp-/,"").split("-").map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(" ")||null
  }
  const _topName=_nameOf(_topBeach)
  const _topScore=_topBeach?.score||null
  // Contexte plage : quand la modal s'ouvre DEPUIS une fiche, le copy cite la plage vue.
  const _bcSrcs=["forecast_lock","forecast_cta","forecast_scrub","forecast_beat","beach_dive_footer","post_gate","social_proof","whisper_veilleur","arrive","rel_hot_cta"]
  const _hasBeachCtx=!!(beach&&_bcSrcs.some(ss=>(source||"").includes(ss)||(source||"")==="post_gate"))
  const _ctxName=_hasBeachCtx?(beach&&beach.name)||null:null
  const _ctxScore=_hasBeachCtx?(beach&&beach.score)||null:null
  const _ctxStatus=_hasBeachCtx?(beach&&beach.status)||null:null
  // Paywall-constellation (A/B pw_constel) : tes plages = points lumineux sur la mer
  // golden-hour. PRNG seedé (stable entre renders = calme, jamais Math.random/render),
  // capé 14 (avoid d'abord puis top scores), couleur = statut. _topBeach = étoile-guide.
  const _aggStatus=_islandLvls.some(b=>b.status==="avoid")?"avoid":_islandLvls.some(b=>b.status==="moderate")?"moderate":"clean"
  const _constelMood=VEILLEUR_MOOD[moodFromStatus(_aggStatus)]||VEILLEUR_MOOD.serein
  const _constel=useMemo(()=>{
    const seed=n=>{const x=Math.sin(n*127.1+74.7)*43758.5453;return x-Math.floor(x)}
    return [..._islandLvls].sort((a,b)=>((b.status==="avoid")-(a.status==="avoid"))||((b.score||0)-(a.score||0))).slice(0,14)
      .map((b,i)=>{const row=i%3;const x=18+seed(i+1)*364;const y=111+row*10+seed(i+50.3)*5;const col=b.status==="clean"?"#3fd07f":b.status==="moderate"?"#FFD27A":"#F4845F";return{x:+x.toFixed(1),y:+y.toFixed(1),col,top:!!(_topBeach&&b.id===_topBeach.id)}})
  },[_islandLvls,_topBeach])
  // Value card 02 : destination = vraie plage propre du jour calculée du live —
  // plus aucun nom de plage inventé ni changement d'état fabriqué.
  const _cleanTop=_islandLvls.filter(b=>b.status==="clean").sort((a,b)=>(b.score||0)-(a.score||0))[0]
  const _exSwitch=_nameOf(_cleanTop)||_topName||null
  // Value card 03 : vraie meilleure plage du samedi depuis le forecast hebdo.
  // Suffixe enfants UNIQUEMENT si kids:true dans la donnée région.
  const _kidsOf=lv=>{
    if(!lv)return false
    if(IS_NEW_REGION)return !!REGION.beaches?.find(b=>b.id===lv.id)?.kids
    return !!BEACHES_FALLBACK.find(b=>b.id===SARG_TO_BEACH[lv.id])?.kids
  }
  const _wkend=(()=>{
    const wk=sargData?.weekly||{}
    const ref=_islandLvls.map(lv=>wk[lv.id]?.forecast).find(f=>Array.isArray(f)&&f.length)
    if(!ref)return null
    let satIdx=-1,sunIdx=-1
    ref.forEach((f,i)=>{
      if(!f?.date)return
      const dow=new Date(f.date+"T12:00:00Z").getUTCDay()
      if(satIdx<0&&dow===6)satIdx=i
      if(sunIdx<0&&dow===0&&i>0)sunIdx=i
    })
    if(satIdx<0)return null
    const cand=_islandLvls.map(lv=>{
      const fc=wk[lv.id]?.forecast
      if(!fc?.[satIdx]?.status)return null
      return{lv,sat:fc[satIdx].status,sun:fc[sunIdx]?.status||null}
    }).filter(Boolean)
    if(!cand.length)return null
    const cleanSat=cand.filter(c=>c.sat==="clean").sort((a,b)=>(b.lv.score||0)-(a.lv.score||0))
    const pick=cleanSat[0]||[...cand].sort((a,b)=>(b.lv.score||0)-(a.lv.score||0))[0]
    const name=_nameOf(pick.lv)
    if(!name)return null
    return{name,sat:pick.sat,kids:_kidsOf(pick.lv),allClean:pick.sat==="clean"&&pick.sun==="clean"}
  })()
  const modalOpenedAt=useRef(Date.now())
  const panelRef=useRef(null)
  const startYRef=useRef(0)
  // Swipe-down to dismiss
  const onTouchStartModal=e=>{startYRef.current=e.touches[0].clientY}
  const onTouchMoveModal=e=>{
    if(panelRef.current&&panelRef.current.scrollTop>5)return
    const dy=e.touches[0].clientY-startYRef.current
    if(dy>0&&panelRef.current)panelRef.current.style.transform=`translateY(${dy}px)`
  }
  const onTouchEndModal=e=>{
    if(panelRef.current&&panelRef.current.scrollTop>5){if(panelRef.current)panelRef.current.style.transform="";return}
    const dy=(e.changedTouches[0]?.clientY||0)-startYRef.current
    // 4e voie de sortie, TRACKÉE comme les 3 autres (✕ / Échap / backdrop) :
    // sans ça, le swipe-down — sortie la plus naturelle sur mobile, écran
    // principal du produit — était invisible dans les 98,9 % d'abandon mesurés.
    if(dy>60){const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);const maxScroll=panelRef.current?Math.round((panelRef.current.scrollTop/(panelRef.current.scrollHeight-panelRef.current.clientHeight||1))*100):0;try{track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,scroll_depth:maxScroll,via:"swipe"})}catch(_){};onClose()}
    else if(panelRef.current){panelRef.current.style.transition="transform .3s cubic-bezier(.32,.72,0,1)";panelRef.current.style.transform="";setTimeout(()=>{if(panelRef.current)panelRef.current.style.transition=""},300)}
  }
  // Escape key to close (close TRACKÉ → géré ici, pas dans useModalA11y : escClose=false)
  useEffect(()=>{
    const h=e=>{if(e.key==="Escape"){const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);const maxScroll=panelRef.current?Math.round((panelRef.current.scrollTop/(panelRef.current.scrollHeight-panelRef.current.clientHeight||1))*100):0;track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,scroll_depth:maxScroll,via:"escape"});onClose()}}
    document.addEventListener("keydown",h)
    return()=>document.removeEventListener("keydown",h)
  },[onClose,source])
  // a11y plancher : focus-trap (Tab piégé dans le panel) + restauration du focus au close.
  // Échap déjà géré juste au-dessus (tracké) → escClose=false pour ne pas doubler onClose.
  useModalA11y(panelRef,onClose,false)
  // RETIRÉ 2026-12-08 (paiement unique) : état `plan`/`effectivePlan`,
  // `stripeLinkFor`/`stripeUrlWith` (liens Stripe off-site morts) et la
  // présélection deep-link `sg_deep_plan`. Le paywall n'a plus qu'UNE offre :
  // les passes (PassStorefront). Les skins rollback (?pwpass=0) gardent leur
  // habillage, mais leur CTA ouvre le storefront (`showPass`) au lieu de
  // l'ancienne entrée abonnement `startCheckout` (supprimée).
  // L'armement de la relance panier abandonné (ex-effet de bord de
  // stripeUrlWith) vit désormais dans chaque entrée pass (onBuy/startTripPass/…).
  const[showPass,setShowPass]=useState(false)
  // ── Checkout ON-SITE (Stripe Payment Element, design maison) ──────────────
  // Formulaire de paiement DANS le modal, aux couleurs de l'app : Payment
  // Element (carte+Link) + Express Checkout (Apple/Google Pay), thème sombre.
  // AUCUN redirect, AUCUNE iframe Checkout (l'embedded mesuré 12-27s le
  // 2026-06-10 a été retiré sur feedback utilisateur). Le SetupIntent +
  // js.stripe.com sont préchauffés à l'ouverture du paywall (~1s) ; au clic,
  // les Elements montent en <1s. confirmSetup (3DS en iframe, jamais de
  // redirect: types card+link only) → action pay_once (pass, paiement unique)
  // → accès activé EN PLACE.
  const[payStep,_setPayStep]=useState(false)
  // ── Disponibilité des wallets express (Apple Pay / Google Pay) ─────────────
  // ⚠️ 2026-11-27 — DÉFAUT LIVE MESURÉ : `walletAvail()` (Sargasses_PROD.jsx)
  // renvoie `check()`, c-à-d une fonction `async`, donc une PROMISE. L'ancien
  // code faisait, DANS LE RENDU :
  //     const w = walletAvail()
  //     if (!w.apple && !w.google) return null          // ← w est une Promise
  // Une Promise n'a ni `.apple` ni `.google` → tout le bloc express était
  // SUPPRIMÉ au premier rendu de l'écran de paiement, et RIEN ne le
  // réaffichait : le seul autre appelant était la prop morte
  // `wallet={walletAvail()}` de <PassOffer> (que PassOffer ne déclare pas), et
  // taper dans le champ email ne provoque AUCUN re-render (onPayEmailInput ne
  // fait qu'un debounce). Le cache `sg_wallet_avail` (TTL 5 min) n'était donc
  // réchauffé qu'après coup : le 1-tap, le chemin de paiement le plus court,
  // n'était PAS GARANTI d'être offert, et son abandon était invisible en
  // métrique (`sg_pay_wallet_start` hors allowlist — cf. Sargasses_PROD.jsx).
  // Correctif : on RÉSOUT la détection en state, dans un effet, et on relance
  // à l'ouverture de l'écran de paiement. La vérité arrive toujours APRÈS le
  // premier rendu ; le rendu, lui, ne dépend plus jamais d'une Promise.
  // `null` = pas encore connu (on n'affiche rien) ; `{apple,google}` = connu.
  const [wallet,setWallet]=useState(null)
  useEffect(()=>{
    let alive=true
    const run=async()=>{
      let w=null
      try{ w = await Promise.resolve(walletAvail()) }catch(_){ w=null }
      if(!alive)return
      setWallet(w&&typeof w==="object"
        ?{apple:!!w.apple,google:!!w.google}
        :{apple:false,google:false})
    }
    run()
    return()=>{alive=false}
  },[payStep,PAY_PROVIDER,PAY_CAPTURE_ONLY])
  const payStepRef=useRef(false)
  // Paiement unique (2026-12-08) : passCtxRef porte TOUJOURS un pass
  // {pass,cents,days,cur} quand l'écran de paiement est ouvert (jamais null
  // hors capture) — l'ancienne entrée abonnement (null) est supprimée.
  const passCtxRef=useRef(null)
  // ── Présélection du pass depuis l'URL (?pass=p30|trip7|season) ───────────────
  // C'est l'étape « DURÉE » du tunnel : plage → verdict → intention → durée →
  // offre → checkout → confirmation → alertes. La page /offres/ (et toute page
  // de campagne) peut donc diriger vers UN pass précis.
  // La clé et les centimes viennent de src/lib/pricing.js (miroir du serveur) :
  //   • JAMAIS de centimes en dur ici (le serveur rejette un montant hors
  //     allowlist : 400 « Prix invalide ») ;
  //   • la clé serveur du pass saison est « season », PAS « saison » ;
  //   • si le pass demandé n'est pas vendu dans la devise courante, on retombe
  //     sur l'offre principale p30 (jamais un prix non débitable affiché).
  // Le contexte de paiement (passCtxRef) n'est PAS-touché ici : il est posé par
  // le CTA de PassOffer (onBuy), qui transmet la clé et les centimes résolus.
  const _passFromUrl=(()=>{
    try{
      const q=new URLSearchParams(SG_QS())
      const p=q.get("pass")
      return p?resolvePass(p,PAY_CUR):"p30"
    }catch(_){return "p30"}
  })()
  // 2026-12-20 : sg_pay_onsite_open etait allowliste (SG_FUNNEL_EVENTS +
  // FUNNEL_KEYS) mais plus aucun track() ne l'emettait depuis le retrait de
  // l'abonnement → l'etape « ecran de paiement atteint » etait invisible en
  // metrique. Emission a l'ouverture reelle de l'ecran (transition false→true),
  // mesure pure, aucun effet sur le paiement.
  const setPayStep=useCallback(v=>{
    const was=payStepRef.current
    payStepRef.current=v;_setPayStep(v)
    if(v&&!was){try{track("sg_pay_onsite_open",{plan:passCtxRef.current?passCtxRef.current.pass:"capture",source:source||"unknown",provider:PAY_PROVIDER,ready:!!payReadyRef.current,ms:Math.max(0,Date.now()-modalOpenedAt.current)})}catch(_){}}
  },[source])
  // Entrée CAPTURE (région sans caisse) : email offert 7 j, sans paiement.
  // Ex-startCheckout(), branche capture — le reste de startCheckout (entrée
  // abonnement) est supprimé avec l'abonnement (2026-12-08).
  const startCapture=useCallback(()=>{
    try{track("sg_checkout_redirect",{plan:"capture",source:source||"unknown",destination:"capture",via:"skin",provider:PAY_PROVIDER,product:"capture"})}catch(_){}
    setPayStep(true)
  },[source])
  // CTA d'un skin rollback (?pwpass=0) : en capture → étape email offerte ;
  // sinon → révèle le storefront des passes (le skin reste l'habillage).
  const handleSkinStart=useCallback((skin)=>{
    if(PAY_CAPTURE_ONLY){startCapture();return}
    try{track("sg_premium_modal_cta",{source:source||"unknown",skin:skin||"skin",via:"show_pass"})}catch(_){}
    setShowPass(true)
  },[PAY_CAPTURE_ONLY,startCapture,source])
  // Swipe-down to go back depuis l'écran paiement on-site (overlay z1300, rendu
  // hors du panel → ne bénéficie pas du swipe du paywall). Même geste que le
  // paywall : ne déclenche que si l'overlay est scrollé tout en haut, glisse
  // le contenu, et revient au paywall (setPayStep(false), JAMAIS onClose →
  // l'user retombe sur le verdict gratuit, pas dans le vide).
  const payScrollRef=useRef(null)
  const payContentRef=useRef(null)
  const payStartYRef=useRef(0)
  const onTouchStartPay=e=>{payStartYRef.current=e.touches[0].clientY}
  const onTouchMovePay=e=>{
    if(payScrollRef.current&&payScrollRef.current.scrollTop>5)return
    const dy=e.touches[0].clientY-payStartYRef.current
    if(dy>0&&payContentRef.current)payContentRef.current.style.transform=`translateY(${dy}px)`
  }
  const onTouchEndPay=e=>{
    const reset=()=>{if(payContentRef.current){payContentRef.current.style.transition="transform .3s cubic-bezier(.32,.72,0,1)";payContentRef.current.style.transform="";setTimeout(()=>{if(payContentRef.current)payContentRef.current.style.transition=""},300)}}
    if(payScrollRef.current&&payScrollRef.current.scrollTop>5){reset();return}
    const dy=(e.changedTouches[0]?.clientY||0)-payStartYRef.current
    if(dy>60){if(payContentRef.current)payContentRef.current.style.transform="";track("sg_pay_onsite_back",{plan:passCtxRef.current?passCtxRef.current.pass:"capture",via:"swipe"});setPayStep(false)}
    else reset()
  }
  const[payReady,setPayReady]=useState(false)
  const[payBusy,setPayBusy]=useState(false)
  const[payError,setPayError]=useState("")
  const[payRedirecting,setPayRedirecting]=useState(false)
  const[paySuccess,setPaySuccess]=useState(false)
  // Copy variant A/B
  const copyVariant = (()=>{try{const q=SG_QS();if(/[?&]pwcopy=/.test(q))return q.match(/pwcopy=([^&]+)/)[1];return abVariant("pw_copy",["urgency","value","trust"],[.33,.34,.33])}catch(_){return "value"}})()
  // Error messages actionables
  const errorMsg = (code)=>({
    card_declined: _t(lang,"Votre banque a refusé le paiement. Essayez une autre carte ou contactez-la.","Your bank declined the payment. Try another card or contact them.","Tu banco rechazó el pago. Prueba otra tarjeta o contacta con ellos."),
    insufficient_funds: _t(lang,"Fonds insuffisants. Vérifiez votre solde ou changez de carte.","Insufficient funds. Check your balance or use another card.","Fondos insuficientes. Verifica tu saldo o usa otra tarjeta."),
    expired_card: _t(lang,"Cette carte a expiré. Utilisez une carte valide.","This card has expired. Use a valid card.","Esta tarjeta ha caducado. Usa una tarjeta válida."),
    generic: _t(lang,"Un souci technique. Réessayez dans 30s ou changez de moyen de paiement.","Technical issue. Retry in 30s or change payment method.","Un problema técnico. Reintenta en 30s o cambia de método de pago.")
  }[code] || _t(lang,"Paiement impossible. Réessaie.","Payment failed. Retry.","Pago imposible. Reintenta."))
  // Consentement RGPD/rétractation (renonciation au droit de rétractation 14 j contre
  // fourniture immédiate, art. L221-28 13° C. conso). Case NON pré-cochée sur le chemin
  // Pass B2C. DORMANTE par défaut : #250 a retenu le consentement IMPLICITE (« en validant
  // l'achat, vous demandez l'exécution immédiate », CGV) sans case → on n'ajoute pas de
  // friction money-path. Opt-in explicite via ?consent=1 si on veut afficher la case.
  const consentFlag=(()=>{try{return /[?&]consent=1/.test(SG_QS())}catch(_){return false}})()
  const[consentOk,setConsentOk]=useState(false)
  const stripeRef=useRef(null)
  const elementsRef=useRef(null)
  const setupSecretRef=useRef(null)
  const payPrewarmPromiseRef=useRef(null)
  const payMountedRef=useRef(false)
  const payReadyRef=useRef(false)
  const payEmailRef=useRef(null)
  const payEmailCapturedRef=useRef("") // dernière valeur d'email déjà enrôlée au blur (pré-Stripe), évite les doublons
  const payEmailDebounceRef=useRef(null) // debounce timer pour capture email sur input (pas juste blur)
  const payDivRef=useRef(null)
  const expressDivRef=useRef(null)
  const mollieRef=useRef(null)        // pont Mollie : objet Mollie(profileId)
  const mollieCardRef=useRef(null)    // pont Mollie : composant carte (Components)
  // Composants Mollie INDIVIDUELS (au lieu du composant "card" combiné) : on contrôle
  // 100% du thème + on pose NOS propres libellés → carte en thème SOMBRE premium, plus
  // de feuille blanche bolt-on. createToken() agrège tous les composants montés → submit
  // inchangé (cf. doSubscribe). Réfs : titulaire / numéro / expiration / CVC.
  const molHolderRef=useRef(null)
  const molNumberRef=useRef(null)
  const molExpiryRef=useRef(null)
  const molCvcRef=useRef(null)
  // Préchauffage SCRIPT Mollie.js dès l'ouverture (avant affichage step paiement).
  // Le MONTAGE des Components (mount) se fait dans un effet séparé qui dépend de payStep,
  // car les refs (molNumberRef etc.) n'existent que quand le step paiement est rendu.
  useEffect(()=>{
    if(PAY_CAPTURE_ONLY){payReadyRef.current=true;setPayReady(true);return}
    if(PAY_PROVIDER==="mollie"){
      // Hosted Checkout : aucune carte n'est saisie dans notre UI.
      // Mollie héberge la page de paiement et gère carte/3DS/wallets.
      payReadyRef.current=true
      setPayReady(true)
      return
    }
    if(PAY_PROVIDER==="paypal"){payReadyRef.current=true;setPayReady(true);return}
  },[PAY_CAPTURE_ONLY,PAY_PROVIDER,lang])

  // MONTAGE des Components Mollie : ne s'exécute QUE quand payStep=true (refs disponibles)
  useEffect(()=>{
    if(!payStep||PAY_CAPTURE_ONLY||PAY_PROVIDER!=="mollie"||payMountedRef.current)return
    if(!mollieRef.current||!molNumberRef.current)return
    const _molBg="#0B2230"
    const styles={base:{color:"#eef2f7",backgroundColor:_molBg,fontSize:"16px",fontWeight:"500","::placeholder":{color:"rgba(255,255,255,.32)"}},valid:{color:"#7CE0B0",backgroundColor:_molBg},invalid:{color:"#FF8A66",backgroundColor:_molBg}}
    const M=mollieRef.current
    const holder=M.createComponent("cardHolder",{styles})
    const number=M.createComponent("cardNumber",{styles})
    const expiry=M.createComponent("expiryDate",{styles})
    const cvc=M.createComponent("verificationCode",{styles})
    holder.mount(molHolderRef.current)
    number.mount(molNumberRef.current)
    expiry.mount(molExpiryRef.current)
    cvc.mount(molCvcRef.current)
    mollieCardRef.current={holder,number,expiry,cvc}
    payMountedRef.current=true
  },[payStep,lang])

  // Stripe prewarm : charge SetupIntent + Elements + Payment Element DANS l'overlay caché
  // (toujours rendu). Budget 20s : prewarm→ready→user clique→pas d'attente.
  useEffect(()=>{
    if(PAY_CAPTURE_ONLY||PAY_PROVIDER!=="stripe")return
    const prewarm=async()=>{
      const[r]=await Promise.all([
        fetch("/api/create-checkout.php",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action:"setup"})}),
        loadStripeJs(),
      ])
      if(!r.ok)throw new Error("http "+r.status)
      const{clientSecret}=await r.json()
      if(!clientSecret)throw new Error("no clientSecret")
      setupSecretRef.current=clientSecret
      stripeRef.current=window.Stripe(STRIPE_PK)
      elementsRef.current=stripeRef.current.elements({
        clientSecret,
        locale:lang,
        appearance:{theme:"night",variables:{
          colorPrimary:"#FFC72C",colorBackground:"#13261F",colorText:"#e6edf3",
          colorDanger:"#E8522A",borderRadius:"12px",fontSizeBase:"15px",
        }},
      })
      // Pré-mount dans l'overlay caché (toujours rendu) — ready pendant la lecture
      if(!payMountedRef.current&&payDivRef.current){
        const brandName=IS_NEW_REGION
          ?((lang==="es"?"Sargazo ":"Sargassum ")+String(REGION.name||""))
          :"Sargasses Martinique"
        const pe=elementsRef.current.create("payment",{layout:"tabs",
          business:{name:brandName},
          ...(IS_NEW_REGION?{defaultValues:{billingDetails:{address:{country:REGION.countryCode||"US"}}}}:{}),
        })
        pe.mount(payDivRef.current)
        pe.on("ready",()=>{payReadyRef.current=true;setPayReady(true)})
        try{
          const ece=elementsRef.current.create("expressCheckout")
          ece.mount(expressDivRef.current)
          ece.on("confirm",(ev)=>{
            try{const em=ev?.billingDetails?.email;if(em&&payEmailRef.current&&!payEmailRef.current.value)payEmailRef.current.value=em}catch(_){}
            doSubscribeRef.current()
          })
        }catch(_){/* wallets indisponibles : la carte suffit */}
        payMountedRef.current=true
      }
    }
    payPrewarmPromiseRef.current=prewarm()
    payPrewarmPromiseRef.current.catch(()=>{})
  },[])
  // Reduced motion media query
  const [reduceMotion, setReduceMotion] = useState(false)
  useEffect(()=>{
    if(typeof window==="undefined") return
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    setReduceMotion(mq.matches)
    const handler = (e)=>setReduceMotion(e.matches)
    mq.addEventListener?.("change", handler)
    return ()=>mq.removeEventListener?.("change", handler)
  },[])
  // Email preview date (expires in 7 days for pass, or trial end)
  useEffect(()=>{
    const dateEl = document.getElementById("sg-email-preview-date")
    if(dateEl){
      const exp = passCtxRef.current ? Date.now() + (passCtxRef.current.days||7)*86400000 : Date.now() + 7*86400000
      dateEl.textContent = new Date(exp).toLocaleDateString(lang==="en"?"en-US":lang==="es"?"es-ES":"fr-FR",{day:"numeric",month:"long"})
    }
  },[lang, passCtxRef.current])
  // RETIRÉ 2026-12-08 (paiement unique) : le pont PayPal (bouton d'abonnement,
  // createSubscription PAYPAL_PLANS) — il ne servait que l'entrée abonnement.
  // Le serveur public/api/paypal.php est conservé pour les abonnés historiques.
  // Capture l'email DÈS qu'il quitte le champ (onBlur) sur l'écran de paiement —
  // càd au moment exact où l'user clique sur la carte/PayPal = « juste avant Stripe ».
  // Le partant qui tape son email puis hésite sur la carte est un lead chaud : enrôlé
  // dans le drip + panier abandonné armé, MÊME sans paiement (carte refusée, 3DS
  // abandonné, simple fermeture). Avant ce fix, submitLead ne partait qu'au clic final
  // « Payer » (doSubscribe) ou onApprove PayPal → tout ce trafic email était perdu.
  // Idempotent (garde sur la dernière valeur) ; purement additif, zéro logique paiement.
  const capturePayEmail=useCallback(()=>{
    try{
      const email=(payEmailRef.current?.value||"").trim()
      if(!email||!email.includes("@")||!email.includes("."))return
      if(payEmailCapturedRef.current===email)return
      payEmailCapturedRef.current=email
      try{localStorage.setItem("sg_email",email)}catch(_){}
      try{submitLead(email,"pay_intent")}catch(_){}
      // Arme la relance panier abandonné avec l'email désormais connu (sinon la
      // bannière/recover-abandoned-cart restaient muets faute d'email).
      try{localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email,ts:Date.now()}))}catch(_){}
      try{track("sg_pay_email_captured",{plan:passCtxRef.current?passCtxRef.current.pass:"capture",source:source||"unknown"})}catch(_){}
    }catch(_){}
  },[source])
  // Capture email sur chaque saisie (debounced 800ms) — pas juste au blur.
  // Le user qui tape son email puis hésite est un lead chaud : enrôlé tôt = récupérable.
  const onPayEmailInput=useCallback(()=>{
    clearTimeout(payEmailDebounceRef.current)
    payEmailDebounceRef.current=setTimeout(()=>{capturePayEmail()},800)
  },[capturePayEmail])
  const doSubscribe=useCallback(async()=>{
    const plan=passCtxRef.current?passCtxRef.current.pass:"capture"
    if(payBusy)return
    // Components pas encore prêts (SDK chargé ≠ composants montés chez Mollie) :
    // message clair au lieu de l'erreur SDK brute « Components are not yet loaded ».
    if(PAY_PROVIDER!=="paypal"&&PAY_PROVIDER!=="mollie"&&!PAY_CAPTURE_ONLY&&!payReadyRef.current){
      setPayError(_t(lang,"Le paiement sécurisé se charge… patiente un instant.","Secure checkout is loading… one moment.","El pago seguro está cargando… un momento."))
      return
    }
    const email=(payEmailRef.current?.value||"").trim()
    // Décision fondateur 2026-12-15 : sur Mollie, l'email n'est plus demandé
    // AVANT le paiement (la caisse carte ne le collecte pas) ; il est demandé
    // APRÈS, sur la page de retour. Il reste requis là où il EST l'accès
    // (mode capture) ou pour les providers legacy (Stripe/PayPal).
    const emailRequired=PAY_CAPTURE_ONLY||PAY_PROVIDER!=="mollie"
    if(emailRequired&&(!email||!email.includes("@")||!email.includes("."))){
      setPayError(_t(lang,"Entre ton email pour recevoir ton accès.","Enter your email to receive your access.","Introduce tu email para recibir tu acceso."))
      return
    }
    // Consentement requis sur le chemin Pass B2C payant (renonciation rétractation 14 j).
    // Pas de gate en capture (offre gratuite, pas de paiement),
    // ni si le flag ?consent=0 désactive la case.
    if(consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&!consentOk){
      setPayError(_t(lang,"Coche la case pour activer ton accès immédiat.","Tick the box to activate your immediate access.","Marca la casilla para activar tu acceso inmediato."))
      return
    }
    // ── Mode CAPTURE : aucun paiement dispo → on enregistre l'email (waitlist) +
    // état succès. Relance à la réouverture (source 'mollie_waitlist'). ──────────
    if(PAY_CAPTURE_ONLY){
      // GAP FREEMIUM : paiements indispo → on OFFRE 7j de premium contre l'email
      // (liste chaude + accroche au produit). Relance à la réouverture (source
      // 'gap_freemium') : « garde ton accès avec un pass ». Accès time-boxé = pas de
      // fuite premium permanente + urgence de conversion.
      setPayBusy(true);setPayError("")
      try{submitLead(email,"gap_freemium")}catch(_){}
      try{localStorage.setItem("sg_email",email)
        localStorage.setItem("sg_premium_pass_end",String(Date.now()+7*86400000))
      }catch(_){}
      track("sg_gap_freemium_unlock",{plan:"capture",pass:passCtxRef.current?passCtxRef.current.pass:null,source:source||"unknown"})
      setPayBusy(false);onActivated&&onActivated();onClose&&onClose();return
    }
    // Paiement unique (2026-12-08) : l'écran de paiement ne s'ouvre plus que
    // pour un pass (passCtxRef posé par PassStorefront / startTripPass / …).
    // Sans pass, pas de paiement possible — erreur explicite, jamais de repli
    // vers un abonnement (l'ancien create_subscription est supprimé).
    if(!passCtxRef.current){
      setPayError(_t(lang,"Choisis d'abord un pass.","Choose a pass first.","Elige primero un pase."))
      return
    }
    // Lane « paiement indirect par mails » : enrôle l'email haute-intention dans le
    // drip AVANT de tenter le paiement → récupérable si carte refusée / 3DS abandonné /
    // fermeture. NON-capture uniquement (en capture, gap_freemium ci-dessus suffit —
    // évite le double submitLead qui gonflait les métriques de 2× par déblocage).
    if(email)try{submitLead(email,"onsite_checkout")}catch(_){}
    // P0.7 (2026-10-22) : début réel du checkout ON-SITE, tous providers. Avant ce
    // fix le funnel Apps Script ne comptait que sg_checkout_redirect (PayPal seul)
    // → métrique checkout=0 malgré les PAID réels. Mesure réparée.
    track("sg_checkout_started",{plan,source:source||"unknown",provider:PAY_PROVIDER})
    // ── Pont Mollie : hosted checkout ─────────────────────────────────────
    // Le Worker Cloudflare crée le paiement Mollie et renvoie l'URL de checkout.
    // Aucun token Mollie Components n'est nécessaire ici : le token était collecté
    // côté navigateur mais ignoré par le Worker, ce qui pouvait bloquer le paiement
    // avant même l'appel serveur. Mollie collecte désormais la carte sur son checkout
    // sécurisé et gère elle-même le 3DS/les wallets.
    if(PAY_PROVIDER==="mollie"){
      setPayBusy(true);setPayError("")
      // 2026-12-20 : diagnostic structure NON-PII des echecs (http_status +
      // reason courts) pour que payment-failure-watch distingue une reponse
      // serveur (400/500) d'une erreur reseau ou d'un refus de paiement.
      let _diagStage="create_payment",_diagHttp=null,_diagReason=null
      try{
        const _pc=passCtxRef.current
        // Parrainage (Mollie) : transmet le code parrain + le mien (attribution
        // enregistrée côté serveur ; la récompense est appliquée au go-live Mollie,
        // cf. MOLLIE_MIGRATION.md — Mollie n'a pas de coupon/balance comme Stripe).
        const _refBy=sgReferredBy(),_myRef=sgMyReferralCode()
        // Paiement unique : create_payment (pass) uniquement.
        const body={action:"create_payment",pass:_pc.pass,cents:_pc.cents,cur:_pc.cur,email,source:source||"unknown",lang,referredBy:_refBy,myReferralCode:_myRef,consent:{accepted:true,v:"2026-06-29",lang}}
         const r=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
         _diagHttp=r.status
         const d=await r.json().catch(()=>({}))
         // ── CONTRÔLE affichage = débit ────────────────────────────────────────
         // Le serveur renvoie le montant EFFECTIF qu'il va débiter (champ
         // `amount`, additif). Si le client a affiché autre chose (ex. bascule
         // de mois côté serveur vs navigateur autour du 1er juin / 1er déc.),
         // on MESURE l'écart au lieu de le laisser invisible.
         if(_pc&&d&&d.amount&&d.amount.value!=null){
           try{
             const _srvCents=Math.round(Number(d.amount.value)*100)
             const _shownCents=_pc.eff||_pc.cents
             if(Number.isFinite(_srvCents)&&_srvCents!==_shownCents){
               track("sg_price_mismatch",{pass:_pc.pass,cur:_pc.cur||d.amount.currency,shown_cents:_shownCents,server_cents:_srvCents,source:source||"unknown"})
             }
           }catch(_){}
         }
         // Une redirection de caisse (checkoutUrl) est une reponse VALIDE meme
         // sans paymentId : Mollie heberge le paiement et gere 3DS de son cote.
         if(!r.ok||d.error||(!d.paymentId&&!d.subscriptionId&&!d.checkoutUrl)){
           const errMsg=d.error||""
           let userMsg
           if(/Unauthorized|Invalid Authorization|api_key/i.test(errMsg)){
             userMsg=_t(lang,"Le paiement est temporairement indisponible. Réessaie dans quelques instants.","Payment is temporarily unavailable. Please try again shortly.","El pago no está disponible temporalmente. Intenta de nuevo en unos instantes.")
           }else if(/price tamper|Prix invalide/i.test(errMsg)){
             userMsg=_t(lang,"Le prix a été modifié. Réessaie depuis le début.","The price was modified. Please restart the checkout.","El precio fue modificado. Reinicia el pago.")
           }else if(/already in progress|déjà en cours/i.test(errMsg)){
             userMsg=_t(lang,"Un paiement est déjà en cours pour cette commande. Attends quelques secondes ou réessaie.","A payment is already in progress for this order. Wait a few seconds or retry.","Ya hay un pago en curso para este pedido. Espera unos segundos o reintenta.")
           }else{
              // Jamais d'impasse : sans détail serveur, copie localisée qui dit
              // quoi faire + qui joindre (aucun statut de débit inventé).
              userMsg=errMsg||paymentErrorCopy("",lang,SUPPORT_EMAIL)
           }
           _diagReason="create_payment:http_"+r.status+":"+String(d.code||d.error_code||d.status||(errMsg?"server_error":"empty_error")).replace(/[^A-Za-z0-9_.-]/g,"_").slice(0,30)
           throw new Error(userMsg)
         }
          if(d.checkoutUrl){ // redirection caisse : le navigateur ne confirme pas le paiement
            if(String(d.checkoutUrl).indexOf("buy.stripe.com")>=0){try{track("checkout_started",{livemode:true,correlation_id:d.orderId||"",provider:"stripe_link"})}catch(_){}}
            try{sessionStorage.setItem("sg_mollie_pending",JSON.stringify({paymentId:d.paymentId,plan,pass:_pc?_pc.pass:null,days:_pc?_pc.days:null,email}));localStorage.setItem("sg_mollie_pending",JSON.stringify({paymentId:d.paymentId,plan,pass:_pc?_pc.pass:null,days:_pc?_pc.days:null,email}))}catch(_){}
            setPayRedirecting(true)
            // Ensure redirect UI shows before navigation
            setTimeout(()=>window.location.href=d.checkoutUrl,50);return
          }
        // Pas de 3DS : confirme côté serveur (source de vérité) puis débloque.
        _diagStage="payment_status";_diagHttp=null
        const cr=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"payment_status",paymentId:d.paymentId,email})})
        _diagHttp=cr.status
        const cd=await cr.json().catch(()=>({}))
        if(cd.terminal&&cd.status){
          _diagReason="payment_status:terminal_"+String(cd.status).replace(/[^a-z_]/gi,"_").slice(0,16)
          const statusMsg={canceled:_t(lang,"Paiement annulé","Payment canceled","Pago cancelado"),expired:_t(lang,"Paiement expiré","Payment expired","Pago expirado"),failed:_t(lang,"Paiement échoué","Payment failed","Pago fallido")}
          throw new Error(statusMsg[cd.status]||_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))
        }
        if(!cd.paid){_diagReason="payment_status:http_"+cr.status+":unpaid";throw new Error(_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))}
        // `paid` seul ne prouve pas le DROIT : exiger le grant serveur.
        if(cd.granted!==true){_diagReason="payment_status:http_"+cr.status+":activation_pending";throw new Error(_t(lang,"Paiement reçu. Activation en cours : reviens dans un instant.","Payment received. Activation in progress: come back in a moment.","Pago recibido. Activación en curso: vuelve en un momento."))}
        localStorage.setItem("sg_email",email)
        if(cd.passEnd)localStorage.setItem("sg_premium_pass_end",String(cd.passEnd));track("sg_conversion",{session_id:d.paymentId,method:"mollie_pass",plan:_pc.pass,pass_days:_pc.days})
        setPayBusy(false)
        setPaySuccess(true)
        setTimeout(()=>{onActivated?.();onClose()},900);return
      }catch(e){
        setPayBusy(false)
        const msg=(e&&e.message)?String(e.message):""
        // Erreur SDK brute (« Components are not yet loaded ») → message clair,
        // jamais de jargon technique devant l'utilisateur.
        setPayError(paymentErrorCopy(msg,lang,SUPPORT_EMAIL))
        const _reason=_diagReason||(_diagStage+":network_or_client")
        track("sg_pay_onsite_error",{plan,provider:"mollie",message:msg.slice(0,90),http_status:_diagHttp,reason:_reason})
        track("sg_payment_failed",{plan,source:source||"unknown",provider:"mollie",http_status:_diagHttp,reason:_reason})
        return
      }
    }
    setPayBusy(true);setPayError("")
    try{
      const{error:subErr}=await elementsRef.current.submit()
      if(subErr)throw subErr
      const{error,setupIntent}=await stripeRef.current.confirmSetup({
        elements:elementsRef.current,clientSecret:setupSecretRef.current,
        redirect:"if_required",
        confirmParams:{return_url:window.location.origin+"/?setup_return=1",payment_method_data:{billing_details:{email}}},
      })
      if(error)throw error
      // PASS one-time (pw_pass_onsite) : MÊME carte collectée, on facture UNE fois (PaymentIntent), pas d'abo.
      const _pc=passCtxRef.current
      if(_pc){
        const pr=await fetch("/api/create-checkout.php",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action:"pay_once",email,pass:_pc.pass,cents:_pc.cents,setupIntentId:setupIntent.id,lang,source:source||"unknown"})})
        const pd=await pr.json().catch(()=>({}))
        if(!pr.ok||pd.error||!pd.paymentIntentId)throw new Error(pd.error||"pay_once failed")
        if(pd.paymentFailed)throw new Error(_t(lang,"Carte refusée. Essaie une autre carte.","Card declined. Try another card.","Tarjeta rechazada. Prueba otra tarjeta."))
        if(pd.requiresAction&&pd.piClientSecret){
          const{error:payErr,paymentIntent}=await stripeRef.current.confirmCardPayment(pd.piClientSecret)
          if(payErr)throw payErr
          if(paymentIntent&&paymentIntent.status!=="succeeded"&&paymentIntent.status!=="processing")throw new Error(_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))
        }
        localStorage.setItem("sg_email",email)
        localStorage.setItem("sg_premium_pass_end",String(Date.now()+(_pc.days||7)*86400000))
        track("sg_conversion",{session_id:pd.paymentIntentId,method:"onsite_pass",plan:_pc.pass,pass_days:_pc.days})
        setPayBusy(false);onActivated?.();onClose();return
      }
      // RETIRÉ 2026-12-08 (paiement unique) : la branche `subscribe` (abonnement
      // Stripe on-site) — le pay_once ci-dessus est le seul chemin carte. Sans
      // pass, le garde en tête de doSubscribe a déjà refusé.
      throw new Error(_t(lang,"Choisis un pass pour payer.","Choose a pass to pay.","Elige un pase para pagar."))
    }catch(e){
      setPayBusy(false)
      const msg=(e&&e.message)?String(e.message):""
      setPayError(msg||_t(lang,"Paiement impossible. Réessaie.","Payment failed. Retry.","Pago imposible. Reintenta."))
      track("sg_pay_onsite_error",{plan,message:msg.slice(0,90)})
      track("sg_payment_failed",{plan,source:source||"unknown",provider:PAY_PROVIDER,reason:msg.slice(0,50)})
    }
  },[lang,source,payBusy,onActivated,onClose,consentFlag,consentOk])
  const doSubscribeRef=useRef(doSubscribe)
  useEffect(()=>{doSubscribeRef.current=doSubscribe},[doSubscribe])
  // Keyboard: Escape ferme, Enter = payer (si payStep et pas busy).
  // Placé APRÈS la déclaration de doSubscribe (TDZ) — avant, le deps array
  // lisait doSubscribe pendant le render → ReferenceError au moindre montage.
  useEffect(()=>{
    const handleKey=(e)=>{
      if(e.key==="Escape") onClose()
      if(e.key==="Enter" && payStep && !payBusy && !payRedirecting) doSubscribe()
    }
    document.addEventListener("keydown", handleKey)
    return ()=>document.removeEventListener("keydown", handleKey)
  },[payStep, payBusy, payRedirecting, onClose, doSubscribe])
  // ── Apple Pay / Google Pay (Mollie) ─────────────────────────────────────────
  // On NE fait PAS l'intégration directe (qui imposerait d'héberger le fichier de
  // vérification de domaine Apple + un test device). On force `method` côté serveur
  // → Mollie renvoie son checkout hébergé où la feuille native du wallet s'affiche
  // (sur LEUR domaine, déjà vérifié chez Apple/Google). Retour ?mollie_return=1 →
  // même confirmation serveur que la 3DS carte. Card reste 100% on-site (Components).
  // Wallet via REDIRECT Mollie (checkout hébergé) — fallback universel : Google Pay, ou
  // Apple Pay quand l'intégration directe n'est pas dispo / domaine pas encore validé.
const walletRedirect=useCallback(async(method)=>{
      const _pc=passCtxRef.current
      const email=((payEmailRef.current&&payEmailRef.current.value)||"").trim()
      const plan=_pc?_pc.pass:"capture"
      setPayBusy(true);setPayError("")
      // Paiement unique (2026-12-08) : le wallet ne paie qu'un pass.
      if(!_pc){setPayBusy(false);setPayError(_t(lang,"Choisis d'abord un pass.","Choose a pass first.","Elige primero un pase."));return}
      if(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){try{submitLead(email,"onsite_wallet")}catch(_){}try{localStorage.setItem("sg_email",email)}catch(_){}}
      // 2026-12-20 : diagnostic structure NON-PII (http_status + reason court).
      let _wStage="create_payment",_wHttp=null,_wReason=null
      try{
        const _refBy=sgReferredBy(),_myRef=sgMyReferralCode()
       // Paiement unique : create_payment (pass) uniquement.
       const body={action:"create_payment",paymentMethod:method,pass:_pc.pass,cents:_pc.cents,cur:_pc.cur,email,source:source||"unknown",lang,referredBy:_refBy,myReferralCode:_myRef,consent:{accepted:true,v:"2026-06-29",lang}}
       const r=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
       _wHttp=r.status
       const d=await r.json().catch(()=>({}))
       if(!r.ok||d.error||(!d.paymentId&&!d.subscriptionId)){
         const errMsg=d.error||""
         let userMsg
         if(/Unauthorized|Invalid Authorization|api_key/i.test(errMsg)){
           userMsg=_t(lang,"Le paiement est temporairement indisponible. Réessaie dans quelques instants.","Payment is temporarily unavailable. Please try again shortly.","El pago no está disponible temporalmente. Intenta de nuevo en unos instantes.")
         }else if(/price tamper|Prix invalide/i.test(errMsg)){
           userMsg=_t(lang,"Le prix a été modifié. Réessaie depuis le début.","The price was modified. Please restart the checkout.","El precio fue modificado. Reinicia el pago.")
         }else if(/already in progress|déjà en cours/i.test(errMsg)){
           userMsg=_t(lang,"Un paiement est déjà en cours pour cette commande. Attends quelques secondes ou réessaie.","A payment is already in progress for this order. Wait a few seconds or retry.","Ya hay un pago en curso para este pedido. Espera unos segundos o reintenta.")
         }else{
           userMsg=d.error||_t(lang,"Paiement impossible. Réessaie.","Payment failed. Retry.","Pago imposible. Reintenta.")
         }
         _wReason="create_payment:http_"+r.status+":"+String(d.code||d.error_code||d.status||(errMsg?"server_error":"empty_error")).replace(/[^A-Za-z0-9_.-]/g,"_").slice(0,30)
         throw new Error(userMsg)
       }
        track("sg_pay_wallet_start",{plan,provider:d.provider||"mollie",method,pass:_pc?_pc.pass:null})
        if(d.checkoutUrl){
          if(String(d.checkoutUrl).indexOf("buy.stripe.com")>=0){try{track("checkout_started",{livemode:true,correlation_id:d.orderId||"",provider:"stripe_link"})}catch(_){}}
          try{sessionStorage.setItem("sg_mollie_pending",JSON.stringify({paymentId:d.paymentId,plan,pass:_pc?_pc.pass:null,days:_pc?_pc.days:null,email}));localStorage.setItem("sg_mollie_pending",JSON.stringify({paymentId:d.paymentId,plan,pass:_pc?_pc.pass:null,days:_pc?_pc.days:null,email}))}catch(_){}
          // État "Redirection…" visible avant de quitter la page
          setPayRedirecting(true)
          window.location.href=d.checkoutUrl;return
        }
        // Pas de 3DS : confirme côté serveur (source de vérité) puis débloque.
        // `email` est transmis pour que le serveur applique le CONTRÔLE
        // PROPRIÉTAIRE (payment_owner_mismatch) : l'email de la commande est
        // exactement celui stocké dans metadata.email par create_payment.
        _wStage="payment_status";_wHttp=null
        const cr=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"payment_status",paymentId:d.paymentId,email})})
        _wHttp=cr.status
        const cd=await cr.json().catch(()=>({}))
        if(cd.terminal&&cd.status){
          _wReason="payment_status:terminal_"+String(cd.status).replace(/[^a-z_]/gi,"_").slice(0,16)
          const statusMsg={canceled:_t(lang,"Paiement annulé","Payment canceled","Pago cancelado"),expired:_t(lang,"Paiement expiré","Payment expired","Pago expirado"),failed:_t(lang,"Paiement échoué","Payment failed","Pago fallido")}
          throw new Error(statusMsg[cd.status]||_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))
        }
        if(!cd.paid){_wReason="payment_status:http_"+cr.status+":unpaid";throw new Error(_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))}
        // `paid` seul ne prouve pas le DROIT : exiger le grant serveur.
        if(cd.granted!==true){_wReason="payment_status:http_"+cr.status+":activation_pending";throw new Error(_t(lang,"Paiement reçu. Activation en cours : reviens dans un instant.","Payment received. Activation in progress: come back in a moment.","Pago recibido. Activación en curso: vuelve en un momento."))}
        if(cd.passEnd)localStorage.setItem("sg_premium_pass_end",String(cd.passEnd))
        setPayBusy(false)
        setPaySuccess(true)
        setTimeout(()=>{onActivated?.();onClose()},900)
     }catch(e){
       setPayBusy(false)
       const msg=(e&&e.message)?String(e.message):""
       setPayError(msg||_t(lang,"Paiement impossible. Réessaie.","Payment failed. Retry.","Pago imposible. Reintenta."))
       try{setPayStep(true)}catch(_){}
       const _reason=_wReason||(_wStage+":network_or_client")
       track("sg_pay_onsite_error",{plan,provider:"mollie",method,message:msg.slice(0,90),http_status:_wHttp,reason:_reason})
       track("sg_payment_failed",{plan,source:source||"unknown",provider:"mollie",method,http_status:_wHttp,reason:_reason})
     }
   },[lang,source,onActivated,onClose])
  // Apple Pay ON-SITE direct + fallback redirect. Pas async : new ApplePaySession()+begin()
  // DOIVENT être synchrones dans le geste utilisateur (sinon Safari refuse la feuille).
  const payWithWallet=useCallback((method)=>{
    if(PAY_PROVIDER!=="mollie"||PAY_CAPTURE_ONLY)return
    const _pc=passCtxRef.current
    if(consentFlag&&_pc&&!consentOk){
      setPayError(_t(lang,"Coche la case pour activer ton accès immédiat.","Tick the box to activate your immediate access.","Marca la casilla para activar tu acceso inmediato."))
      return
    }
    // Paiement unique (2026-12-08) : le wallet ne paie qu'un pass — erreur
    // explicite sans pass (l'ancien repli `?? 799` servait l'entrée abonnement).
    if(!_pc){
      setPayError(_t(lang,"Choisis d'abord un pass.","Choose a pass first.","Elige primero un pase."))
      return
    }
    const email=((payEmailRef.current&&payEmailRef.current.value)||"").trim()
    // ── Apple Pay ON-SITE (direct) : feuille NATIVE sur notre page, zéro redirect ──
    // Nécessite domaine validé chez Apple + Mollie. Si pas validé → fallback hosted.
    const applePayDomainReady = typeof window !== "undefined" && window.__SG_APPLEPAY_DOMAIN_READY === true
    if(method==="applepay"&&typeof window!=="undefined"&&window.ApplePaySession){
      let canAP=false;try{canAP=window.ApplePaySession.canMakePayments()}catch(_){}
      if(canAP && applePayDomainReady){
        try{
          const cents=_pc.cents
          const ses=new window.ApplePaySession(3,{countryCode:"FR",currencyCode:(PAY_CUR==="usd"?"USD":"EUR"),merchantCapabilities:["supports3DS"],
            supportedNetworks:["visa","masterCard","amex","cartesBancaires","maestro"],
            total:{label:_t(lang,"Pass Sargasses","Sargasses Pass","Pase Sargazo"),amount:(cents/100).toFixed(2)},
            requiredBillingContactFields:["email"]})
          setPayBusy(true);setPayError("")
          track("sg_pay_wallet_start",{plan:_pc.pass,provider:"mollie",method:"applepay_native",pass:_pc.pass})
          ses.onvalidatemerchant=async(ev)=>{
            try{
              const r=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"applepay_session",validationUrl:ev.validationURL})})
              const sess=await r.json().catch(()=>null)
              if(!r.ok||!sess||sess.error)throw new Error("validation")
              ses.completeMerchantValidation(sess)
            }catch(_){try{ses.abort()}catch(__){}; walletRedirect("applepay")}
          }
          ses.onpaymentauthorized=async(ev)=>{
            try{
              const token=JSON.stringify(ev.payment.token)
              const apEmail=(ev.payment.billingContact&&ev.payment.billingContact.emailAddress)||email||""
              // Paiement unique : create_payment (pass) uniquement.
              const body={action:"create_payment",applePayPaymentToken:token,pass:_pc.pass,cents:_pc.cents,cur:_pc.cur,email:apEmail,source:source||"unknown",lang,referredBy:sgReferredBy(),myReferralCode:sgMyReferralCode(),consent:{accepted:true,v:"2026-06-29",lang}}
const r=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
              const d=await r.json().catch(()=>({}))
              if(!r.ok||d.error||(!d.paymentId&&!d.subscriptionId)){ses.completePayment(window.ApplePaySession.STATUS_FAILURE);throw new Error(d.error||"payment failed")}
              const cr=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"payment_status",paymentId:d.paymentId,email:apEmail})})
              const cd=await cr.json().catch(()=>({}))
              if(cd.terminal&&cd.status){
                const statusMsg={canceled:_t(lang,"Paiement annulé","Payment canceled","Pago cancelado"),expired:_t(lang,"Paiement expiré","Payment expired","Pago expirado"),failed:_t(lang,"Paiement échoué","Payment failed","Pago fallido")}
                throw new Error(statusMsg[cd.status]||_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."))
              }
              let paid=cd.paid===true
              let granted=cd.granted===true
              let passEnd=Number(cd.passEnd)||0
              if(!paid){for(let a=0;a<3;a++){await new Promise(r=>setTimeout(r,2000));try{const r2=await fetch("/api/mollie.php",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"payment_status",paymentId:d.paymentId,email:apEmail})});const d2=await r2.json().catch(()=>({}));if(d2.paid===true||d2.status==="paid"){paid=true;granted=d2.granted===true;passEnd=Number(d2.passEnd)||0;break}}catch(_){}}if(!paid){ses.completePayment(window.ApplePaySession.STATUS_FAILURE);throw new Error("not paid")}}
              // `paid` seul ne prouve pas le DROIT : sans grant serveur confirmé,
              // aucun déblocage (état « activation en cours » côté erreur).
              if(!granted){ses.completePayment(window.ApplePaySession.STATUS_FAILURE);throw new Error("activation_pending")}
              ses.completePayment(window.ApplePaySession.STATUS_SUCCESS)
              if(apEmail){try{localStorage.setItem("sg_email",apEmail)}catch(_){}}
              if(passEnd)localStorage.setItem("sg_premium_pass_end",String(passEnd));track("sg_conversion",{session_id:d.paymentId,method:"applepay",plan:_pc.pass,pass_days:_pc.days})
              setPayBusy(false)
              setPaySuccess(true)
              setTimeout(()=>{onActivated?.();onClose()},900)
            }catch(e){setPayBusy(false);setPayError(_t(lang,"Paiement non confirmé. Réessaie.","Payment not confirmed. Retry.","Pago no confirmado. Reintenta."));try{setPayStep(true)}catch(_){};track("sg_pay_onsite_error",{provider:"mollie",method:"applepay_native",message:String((e&&e.message)||"").slice(0,90)});track("sg_payment_failed",{plan:_pc.pass,source:source||"unknown",provider:"mollie",reason:String((e&&e.message)||"unknown").slice(0,50)})}
          }
          ses.oncancel=()=>{setPayBusy(false)}
          ses.begin()
          return
        }catch(_){ /* échec init ApplePaySession → fallback redirect ci-dessous */ }
      }
    }
    // ── Fallback / Google Pay : redirect Mollie hébergé (marche sans domaine validé) ──
    walletRedirect(method)
  },[lang,source,onActivated,onClose,walletRedirect,consentFlag,consentOk])
  // RETIRÉ 2026-12-08 (paiement unique) : `startCheckout` (entrée abonnement,
  // passCtxRef.current=null). Les seules entrées vers payStep sont désormais
  // les passes (PassStorefront.onBuy, startTripPass/startTripPassEur,
  // startHotIntentCheckout, onSeason) + la capture (startCapture).
  // NOTE MERGE #1634 : cette fonction contenait sa branche Stripe redirect
  // TEST-only (+19 lignes) — elle devra se rebaser sur ce retrait, son
  // checkout mode=subscription n'ayant de sens que pour un abonnement.
  // A/B test pw_cta_order KILLED 2026-06-09 (scheduled ab-evaluate run):
  // sg_sample_start fired 0 times across 10,738 sessions over ~7 weeks. The
  // sample_first JSX branches + ctaOrder/sampleAvailable consts were removed
  // 2026-06-10 (dead-code cleanup) — paid-first (control) is the only layout.
  // RETIRÉ 2026-12-08 (paiement unique) : Stripe Prelude (preludeVariant,
  // showPrelude, _preludeDates) — l'interstitiel ne servait que l'abonnement.
  // A/B pw_scene : le paywall comme CONTINUATION du monde (en-tête golden-hour + Veilleur +
  // promesse) au lieu d'un mur sombre plat — cible la fuite modal→CTA 2%. N'habille QUE le
  // shell, AUCUN changement à la logique de paiement. Mesurable (modal_open/cta identiques).
  const scenePay=(()=>{try{const s=SG_QS();if(/[?&]pwscene=1/.test(s))return true;if(/[?&]pwscene=0/.test(s))return false;return abVariant("pw_scene",["control","scene"],[.5,.5])==="scene"}catch(_){return false}})()
  // pw_constel : le paywall-constellation golden-hour (niveau home) remplace le hero
  // scenePay. PROMU EN DÉFAUT (verdict design fondateur : la premium DOIT être au niveau
  // home, pas un mur sombre A/B-gaté à une minorité) → 85% voient la scène golden-hour,
  // 15% holdout (mur sombre) = filet sécurité-revenu mesurable. ?pwconstel=0 force le holdout.
  const pwConstel=(()=>{try{const q=SG_QS();if(/[?&]pwconstel=1/.test(q))return true;if(/[?&]pwconstel=0/.test(q))return false;return abVariant("pw_constel",["control","constel"],[.15,.85])==="constel"}catch(_){return false}})()
  // A/B pw_comic — REFONTE PAYWALL « COMIC-BOOK / BD » (PRODUCT.md §6, pivot 19/06).
  // Tue « le paywall blanc générique » (cards translucides sur vert sombre) : remplace
  // TOUT le pitch + l'action par une scène golden-hour comic + cases BD paper/ink (mêmes
  // tokens .lc- que ChasseDetail). Asset validé = design/proto-paywall-comic.html. NE TOUCHE
  // PAS la logique de paiement : le CTA ouvre le storefront des passes (showPass),
  // l'overlay payStep on-site (rendu hors panel) reste monté.
  // PROMU EN DÉFAUT 2026-06-19 (rendu WebKit mobile vérifié OK, 0 erreur JS, smoke) : tous
  // les visiteurs ont le paywall comic — un seul monde, fin de la roulette. Override debug
  // ?pwcomic=0 = revient au PremiumModal legacy (rollback revenu instantané si besoin).
  const pwComic=(()=>{try{return !/[?&]pwcomic=0/.test(SG_QS())}catch(_){return true}})()
  // A/B pw_world — skin « CONTINUITÉ DU MONDE SVG » (gagnant jury). Quand actif, REMPLACE
  // ComicPaywall par WorldPaywall (mêmes props, ZÉRO logique de paiement touchée : le CTA
  // appelle le storefront des passes (showPass). PUBLIÉ 100% (GO fondateur 22/06
  // « passe direct à 100% ») : WorldPaywall = LE paywall par défaut, remplace ComicPaywall pour
  // tous. ROLLBACK INSTANTANÉ = ?pwworld=0 (force le contrôle ComicPaywall) ; surveiller le MRR
  // Stripe (daily-metrics). Asset : design/wow-candidates/paywall-world-continuity.html.
  const pwWorld=(()=>{try{if(/[?&]pwworld=0/.test(SG_QS()))return false}catch(_){}; return true})()
  // Vérif d'abo existant (PWA installée après paiement) — extraite en callback pour
  // que les deux skins (comic + classique) la partagent sans dupliquer la logique.
  const verifyExistingSub=useCallback(()=>{
    track("sg_premium_already_click",{source:source||"unknown"})
    const em=prompt(_t(lang,"Entre l'email utilisé pour ton pass :","Enter the email used for your pass:","Introduce el email usado para tu pase:"))
    if(!em||!em.includes("@"))return
    sgVerifySub(em).then(d=>{
      if(d.active){
        // Pass one-time : accès TIME-BOXÉ (passEnd en ms) — on pose sg_premium_pass_end,
        // PAS le flag permanent sg_premium (un pass n'est pas un abo à vie). Abo = inchangé.
        if(d.passEnd&&d.kind==="pass"){localStorage.setItem("sg_premium_pass_end",String(d.passEnd));localStorage.setItem("sg_premium_email",em);localStorage.setItem("sg_email",em)}
        else{localStorage.setItem("sg_premium","1");localStorage.setItem("sg_premium_email",em);if(d.trialEnd)localStorage.setItem("sg_premium_trial_end",String(d.trialEnd))}
        track("sg_premium_already_success",{source:source||"unknown"});onActivated?.();onClose()}
      else{track("sg_premium_already_failed",{reason:d.reason||d.error||"inactive"})
        sgToast({tone:"error",title:_t(lang,"Aucun pass trouvé","No pass found","No se encontró ningún pase"),msg:_t(lang,"Vérifie l'adresse, ou écris-moi à "+SUPPORT_EMAIL+".","Check the address, or write to me at "+SUPPORT_EMAIL+".","Verifica la dirección, o escríbeme a "+SUPPORT_EMAIL+".")})}
    }).catch(e=>{track("sg_premium_already_failed",{reason:e?.message||"network"})
      sgToast({tone:"error",title:_t(lang,"Connexion impossible","Connection issue","Sin conexión"),msg:_t(lang,"Réessaie dans un instant.","Try again in a moment.","Inténtalo de nuevo en un momento.")})})
  },[lang,source,onActivated,onClose])
  // A/B pw_pass : storefront « paie à l'usage » (passes one-time) en tête du paywall. ?pwpass=1/0.
  // PASS-ONLY + MOLLIE PARTOUT (2026-06-26) : le modèle abo est abandonné (jamais vendu à 49€,
  // mismatch touriste/saisonnier, + wallets on-site = one-time only). PassOffer est désormais
  // MULTI-DEVISE (catalogue eur/usd, prix $ pour les régions touristes) et 100% on-site Mollie
  // (zéro lien buy.stripe.com) → il rend correctement sur TOUTES les régions, EUR comme USD.
  // pwPass défaut = ON (100% pass). ?pwpass=0 = échappe vers l'ancien paywall abo (secours).
  // DÉCIDÉ 2026-06-26 : 100% pass → abVariant retiré, hardcodé true. Rollback : ?pwpass=0
  const pwPass=(()=>{try{const q=SG_QS();if(/[?&]pwpass=0/.test(q))return false;return true}catch(_){return true}})()
  // Paiement on-site one-time des passes — FORCÉ ON (2026-06-24) : Stripe est mort → les liens off-site buy.stripe.com
  // de PassOffer redirigeaient vers un checkout cassé en sautant la capture.
  // DÉCIDÉ 2026-06-24 : 100% on-site → abVariant retiré, hardcodé true. Rollback : ?passonsite=0
  const passOnsite=(()=>{try{const q=SG_QS();if(/[?&]passonsite=0/.test(q))return false;return true}catch(_){return true}})()
  // Mode PASS-ONLY effectif : on n'affiche QUE PassOffer (sombre) et on masque tout l'UI
  // abo (WorldPaywall/ComicPaywall + bloc plans). En capture (PAY_CAPTURE_ONLY) on garde
  // l'ancien flux email-offert (passOnly=false → l'UI abo/capture s'affiche normalement).
  const passOnly=pwPass&&!PAY_CAPTURE_ONLY
  // Storefront des passes : défaut (passOnly) OU révélé par le CTA d'un skin
  // rollback (?pwpass=0). Jamais en capture (région sans caisse : étape email).
  const showPassStorefront=(passOnly||showPass)&&!PAY_CAPTURE_ONLY
  // ── RETIRÉ 2026-11-27 : A/B `pw_pass_seq` + écran preuve séquentiel ──
  // DÉFAUT DORMANT, AUCUN IMPACT LIVE. `PassOffer` (src/PassOffer.jsx) n'accepte
  // QUE {lang,currency,community,freshTs,onBuy,passKey,ctaSource} : les props
  // `seq`/`proof`/`onProofOpen`/`onProofBack` passées ci-dessous étaient ignorées par
  // React → `passSeq` (abVariant 50/50) et le précalcul `_seqProof` tournaient pour
  // RIEN (bras « seq » invisible, `sg_pass_proof_open` / `sg_pass_seq_back` jamais
  // émis). Ni prix, ni paiement, ni copie visible concernés → retrait sans effet
  // observable. Verrouillé par tests/unit/dormant-paywall-defects.test.cjs.
  // Verdict d'origine conservé (panel adverse 2026-07-02, « offre-first ») : le B2C
  // = ask 1-tap WALLET (impulsif), pas un formulaire B2B → séquencer en amont de la
  // grille est friction-négatif, l'offre RESTE l'écran d'atterrissage (0 tap ajouté).
  // Le bras « seq » ne changeait que le lien « voir nos erreurs » (écran preuve
  // in-modal opt-in au lieu d'un onglet /fiabilite/ externe = leak). Ne PAS
  // réintroduire avant d'avoir câblé PassOffer (props + écran + mesure des 2 events).
  // A/B pw_season : surface le SKU « pass saison » dormant (24,99 € paiement UNIQUE,
  // 6 mois d'accès, sans abo) comme alternative dans ComicPaywall. EUR uniquement
  // (allowlist serveur pay_once = [799, 1499, 2499]¢ ; 2499 OK). Cash d'avance + zéro churn.
  // Réversible ?pwseason=0 ; ?pwseason=1 force. Chemin pay_once on-site déjà éprouvé (p30).
  const pwSeason=!IS_NEW_REGION&&(()=>{try{const q=SG_QS();if(/[?&]pwseason=1/.test(q))return true;if(/[?&]pwseason=0/.test(q))return false;return abVariant("pw_season",["control","season"],[.5,.5])==="season"}catch(_){return false}})()
  // A/B pw_trippass (USD only) : propose un accès UNIQUE 7 jours (one-time,
  // aligné séjour, sans abonnement) EN PLUS de l'abo — répond au mismatch
  // abo-mensuel/touriste-5-jours (verdict chantier USA). Inerte si pas de
  // LINK_TRIP. Override URL ?pwtrip=1/0 pour QA. Le CTA Trip Pass a son PROPRE
  // chemin (startTripPass) : ZÉRO contact avec l'ancien état plan (supprimé 2026-12-08).
  // 2026-06-17 — Trip Pass RÉACTIVÉ mais 100% ON-SITE : PaymentIntent one-time
  // (create-checkout.php action:pay_once, devise USD par région), JAMAIS de
  // redirect buy.stripe.com. Gaté aux régions USD avec un prix trip parsable :
  // récupère l'abandon ~$327/30j de la page hébergée + capture email → relance
  // possible (recover-abandoned-cart.cjs). Override QA ?pwtrip=1/0. MQ/GP (EUR)
  // n'affichent jamais ce bloc (PRICE_TRIP null → tripAB false).
  const tripAB=(()=>{try{
    if(!(IS_NEW_REGION&&REGION.currency==="USD"&&TRIP_CENTS>0))return false
    const q=SG_QS()
    if(/[?&]pwtrip=1/.test(q))return true
    if(/[?&]pwtrip=0/.test(q))return false
    return true
  }catch(_){return false}})()
  // Trip Pass ON-SITE : même collecte de carte (SetupIntent → Payment Element)
  // que l'abo, puis facturation UNE fois via action:pay_once (branche _pc de
  // doSubscribe). passCtxRef porte cents/devise/jours pour l'écran de paiement.
  const startTripPass=useCallback(()=>{
    if(TRIP_CENTS<=0)return
    passCtxRef.current={pass:"trip7",cents:passBaseCents("trip7","usd"),eff:passBaseCents("trip7","usd"),days:PASS_DAYS.trip7,cur:"usd"}
    try{track("sg_pass_cta",{pass:"trip7",cents:TRIP_CENTS,source:source||"unknown",onsite:1,kind:"trip"})}catch(_){}
    // Arme la relance panier abandonné (la bannière lit sg_checkout_abandoned).
    try{const _em=localStorage.getItem("sg_email")||"";localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email:_em,ts:Date.now()}))}catch(_){}
    setPayStep(true)
  },[source,setPayStep])
  // ── Trip Pass EUR (MQ/GP) — MIROIR du Trip Pass USD ci-dessus ────────────────
  // Accès UNIQUE 7 jours, 7,99 € one-time (EUR_TRIP_CENTS=799), sans abonnement.
  // EUR uniquement (!IS_NEW_REGION) : les régions USD utilisent tripAB/startTripPass.
  // A/B pw_trippass_eur (override ?pwtripeur=1/0). Chemin de checkout SÉPARÉ de
  // l'abo (passCtxRef + action:pay_once, devise EUR) — ZÉRO contact avec
  // 799¢ DOIT être dans l'allowlist serveur pay_once
  // EUR. Le pass off-site historique (PassOffer/pwPass, p30 1499¢+) reste intact.
  // A/B pw_trippass_eur_ab (override ?pwtripeur=1/0). 50/50 control vs trip.
  // Rollback QA : ?pwtripeur=0 force control, ?pwtripeur=1 force trip.
  const tripEurAB=!IS_NEW_REGION&&(()=>{try{
    const q=SG_QS()
    if(/[?&]pwtripeur=1/.test(q))return true
    if(/[?&]pwtripeur=0/.test(q))return false
    return abVariant("pw_trippass_eur_ab",["control","trip"],[.5,.5])==="trip"
  }catch(_){return false}})()
  const startTripPassEur=useCallback(()=>{
    passCtxRef.current={pass:"trip7",cents:passBaseCents("trip7","eur"),eff:passBaseCents("trip7","eur"),days:PASS_DAYS.trip7,cur:"eur"}
    try{track("sg_pass_cta",{pass:"trip7",cents:EUR_TRIP_CENTS,source:source||"unknown",onsite:1,kind:"trip"})}catch(_){}
    try{const _em=localStorage.getItem("sg_email")||"";localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email:_em,ts:Date.now()}))}catch(_){}
    setPayStep(true)
  },[source,setPayStep])
  // ── pw_hot_intent : CTA = ce que la copie PROMET (BUG-2026-020 b') ─────────
  // Le CTA du panneau chaud annonce « Pass dès 7,99 € · paiement unique, sans
  // abonnement » (l.2925) ; il appelait pourtant startCheckout("monthly") =
  // abonnement récurrent (passCtxRef.current=null → create_subscription). Une
  // promesse et une action contradictoires dans le MÊME bouton. La copie disait
  // la vérité du produit (doctrine PASS-ONLY, 2026-06-26) : c'est l'action qui
  // était fausse. On pose donc le pass ANNRONCÉ (trip7, prix tiré de pricing.js,
  // jamais codé en dur) + relance panier abandonné, puis on révèle l'étape de
  // paiement — exactement le chemin de startTripPass/startTripPassEur. Aucun
  // payPlanRef.current : aucun abonnement ne peut plus être déclenché ici.
  const startHotIntentCheckout=useCallback(()=>{
    const _cur=PAY_CUR==="usd"?"usd":"eur"
    passCtxRef.current={pass:"trip7",cents:passBaseCents("trip7",_cur),eff:passBaseCents("trip7",_cur),days:PASS_DAYS.trip7,cur:_cur}
    try{track("sg_pass_cta",{pass:"trip7",cents:(_cur==="usd"?899:799),source:source||"unknown",onsite:1,kind:"trip",via:"hot_intent"})}catch(_){}
    try{const _em=localStorage.getItem("sg_email")||"";localStorage.setItem("sg_checkout_abandoned",JSON.stringify({email:_em,ts:Date.now()}))}catch(_){}
    setPayStep(true)
  },[source,setPayStep])
  // Seasonal urgency — sargassum season is April-September (peak June-August)
  const now=new Date()
  const m=now.getMonth()
  const inHigh=m>=5&&m<=7 // June-August = peak
  const inSeason=m>=3&&m<=8 // April-September
  const seasonMsg=inHigh
    ?_t(lang,"Pic sargasses en cours · chaque jour sans prévision est un risque","Peak sargassum · every day without forecast is a risk","Pico de sargazo · cada día sin pronóstico es un riesgo")
    :inSeason
    ?_t(lang,"La saison des sargasses est là","Sargassum season is here","La temporada de sargazo ya está aquí")
    :_t(lang,"La prochaine saison approche","Next season is approaching","La próxima temporada se acerca")

  // ── pw_hot_intent : paywall in-scene ancré plage (hot intent + beach ctx) ──
  // A/B 50/50 vs cold modal. Override ?pwhot=1/0. Actif SEULEMENT si source
  // est hot-intent ET que beach est disponible dans le contexte courant.
  // BUG-2026-020 (b', 2026-12-02) : le CTA de ce panneau appelait
  // startCheckout("monthly","hot_intent") — abonnement récurrent — alors que sa
  // copie vend un PASS 7,99 € one-time. Le clic est désormais recâblé sur le
  // pass annoncé (startHotIntentCheckout / startTripPass pour l'USD). Le panneau
  // reste DORMANT : les 8 sources hot n'ont aucun site d'émission vivant
  // (cf. .ai/bugs.md, recensement). Corriger l'action, pas la copie : la copie
  // disait déjà la vérité.
  const HOT_INTENT_SRCS=["forecast_lock","forecast_cta","forecast_scrub","forecast_beat","urgency_banner","list_forecast_lock","rel_hot_cta","beach_dive_footer"]
  const _isHot=!!(beach&&HOT_INTENT_SRCS.includes(source||""))
  const pwHot=_isHot&&(()=>{try{const q=SG_QS();if(/[?&]pwhot=1/.test(q))return true;if(/[?&]pwhot=0/.test(q))return false;return abVariant("pw_hot_intent",["control","hot"],[.5,.5])==="hot"}catch(_){return false}})()
  if(pwHot&&beach){
    const _st=beach.status||"clean"
    const _stCol=_st==="clean"?"#22C55E":_st==="moderate"?"#E8A800":"#E8522A"
    const _stLbl=_st==="clean"?_t(lang,"propre aujourd'hui","clean today","limpia hoy"):_st==="moderate"?_t(lang,"modéré","moderate","moderada"):_t(lang,"à éviter","avoid","evitar")
    const _sargId=BEACH_TO_SARG?.[beach.id]
    const _fc=_sargId?sargData?.weekly?.[_sargId]?.forecast:null
    let _nextDeg=null
    if(_fc&&_fc.length>=2){const RANK={clean:0,moderate:1,avoid:2};const _t0=RANK[_fc[0]?.status]??0;for(let i=1;i<=5&&i<_fc.length;i++){const r=RANK[_fc[i]?.status];if(r!=null&&r>_t0){try{const dow=new Date((_fc[i].date||"")+"T12:00:00Z").toLocaleDateString(lang==="es"?"es-MX":lang==="en"?"en-US":"fr-FR",{weekday:"long"});_nextDeg={when:dow,status:_fc[i].status}}catch(_){}break}}}
    return(
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={_t(lang,"Alerte sargasses","Sargassum alert","Alerta de sargazo")} style={{position:"fixed",inset:0,zIndex:1100,overflow:"hidden"}}>
        <svg style={{position:"absolute",inset:0,width:"100%",height:"100%",display:"block"}} viewBox="0 0 390 720" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="hiSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0B2230"/><stop offset=".46" stopColor="#155A5A"/><stop offset=".74" stopColor="#155A5A"/><stop offset="1" stopColor="#ff9b3d"/></linearGradient>
            <linearGradient id="hiSea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1A5852"/><stop offset="1" stopColor="#08251F"/></linearGradient>
            <radialGradient id="hiSun" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#FFE6A8" stopOpacity=".95"/><stop offset=".4" stopColor="#FFD884" stopOpacity=".55"/><stop offset="1" stopColor="#FFD884" stopOpacity="0"/></radialGradient>
            <linearGradient id="hiLand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1C3138"/><stop offset="1" stopColor="#16242A"/></linearGradient>
            <radialGradient id="hiGlow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#FFE6A8" stopOpacity=".5"/><stop offset="1" stopColor="#FFE6A8" stopOpacity="0"/></radialGradient>
          </defs>
          <rect width="390" height="430" fill="url(#hiSky)"/>
          <circle cx="262" cy="300" r="120" fill="url(#hiSun)"/>
          <circle cx="262" cy="300" r="30" fill="#FFE6A8" opacity=".9"/>
          <path d="M0 300 Q40 286 86 296 L120 300 Z" fill="#0E1F25" opacity=".8"/>
          <path d="M286 282 q14 -40 30 -2 q8 22 4 22 l-44 0 q-2 -10 10 -18 Z" fill="#12262B" opacity=".92"/>
          <rect x="0" y="300" width="390" height="240" fill="url(#hiSea)"/>
          <path d="M232 304 L292 304 L320 540 L204 540 Z" fill="#FFD884" opacity=".10"/>
          <ellipse cx="262" cy="324" rx="40" ry="4" fill="#FFD884" opacity=".30"/>
          <ellipse cx="262" cy="356" rx="58" ry="4.5" fill="#FFD884" opacity=".16"/>
          <path d="M0 470 Q150 446 390 486 L390 720 L0 720 Z" fill="url(#hiLand)"/>
          <path d="M0 470 Q150 446 390 486" fill="none" stroke="#FFD884" strokeWidth="1.4" opacity=".26"/>
          <circle cx="116" cy="372" r="52" fill="url(#hiGlow)"/>
          <circle cx="116" cy="372" r="7.5" fill={_stCol} stroke="#06121A" strokeWidth="1.4"/>
          <circle cx="116" cy="372" r="13" fill="none" stroke="#FFE6A8" strokeWidth="1.2" opacity=".6"/>
        </svg>
        <div style={{position:"absolute",inset:0,background:"linear-gradient(180deg,rgba(4,12,16,0) 0%,rgba(4,12,16,.22) 34%,rgba(4,12,16,.70) 64%,rgba(4,12,16,.93) 100%)"}}/>
        <button onClick={()=>{track("sg_premium_modal_close",{source:source||"unknown",via:"hot_close"});onClose()}}
          style={{position:"absolute",top:"calc(14px + env(safe-area-inset-top))",right:14,width:34,height:34,borderRadius:"50%",
            background:"rgba(10,23,20,.55)",backdropFilter:"blur(8px)",border:"1px solid rgba(255,255,255,.18)",
            color:"#fff",fontSize:18,cursor:"pointer",zIndex:10,fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
        <div style={{position:"absolute",left:0,right:0,bottom:0,padding:"22px 22px calc(26px + env(safe-area-inset-bottom))",color:"#EAF7F4"}}>
          <div style={{display:"inline-flex",alignItems:"center",gap:8,background:"rgba(255,216,132,.12)",border:"1px solid rgba(255,216,132,.30)",borderRadius:999,padding:"6px 12px 6px 9px",marginBottom:16}}>
            <div style={{width:9,height:9,borderRadius:"50%",background:_stCol,boxShadow:`0 0 0 3px ${_stCol}38`}}/>
            <span style={{font:"800 12.5px/1 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".01em"}}>{beach.name}</span>
            <span style={{fontSize:11,opacity:.7,fontWeight:600}}>· {_stLbl}</span>
          </div>
          <div className="anton" style={{fontSize:28,lineHeight:1.06,margin:"0 0 16px",textShadow:"0 2px 18px rgba(0,0,0,.45)"}}>
            {_t(lang,<>Le Veilleur surveille <span style={{color:"#FFC72C"}}>{beach.name}</span> et te prévient.</>,<>The Watcher monitors <span style={{color:"#FFC72C"}}>{beach.name}</span> and alerts you.</>,<>El Vigía vigila <span style={{color:"#FFC72C"}}>{beach.name}</span> y te avisa.</>)}
          </div>
          {_nextDeg&&(
            <div style={{display:"flex",gap:13,alignItems:"flex-start",background:"rgba(232,82,42,.13)",border:"1px solid rgba(232,82,42,.34)",borderRadius:15,padding:"14px 15px",marginBottom:18}}>
              <span style={{fontSize:19,lineHeight:1,flexShrink:0,marginTop:1}}>⚠️</span>
              <div style={{flex:1,minWidth:0}}>
                <div style={{font:"800 13px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#FFB59E",marginBottom:3}}>
                  {_t(lang,`Dégradation prévue : ${_nextDeg.when}`,`Forecast degradation: ${_nextDeg.when}`,`Desmejora prevista: ${_nextDeg.when}`)}
                </div>
                <div style={{font:"600 12.5px/1.45 system-ui,sans-serif",color:"rgba(234,247,244,.92)"}}>
                  {_t(lang,"Le satellite voit les sargasses arriver. Tu seras prévenu avant que ça tourne.","Satellite detects incoming sargassum. You'll be alerted before conditions change.","El satélite detecta sargazo llegando. Recibirás alerta antes del cambio.")}
                </div>
                <span style={{display:"block",marginTop:6,font:"600 10.5px/1 system-ui,sans-serif",color:"rgba(234,247,244,.55)",letterSpacing:".02em"}}>
                  {/* Chiffre RÉEL injecté au build (__REL, même source que /fiabilite/ + badge rel_hot_cta).
                      JAMAIS de "80%" hardcodé : on publie le clean-rate par régime (cf regimeReliability.note). */}
                  {(()=>{
                    if(__REL&&typeof __REL.cleanPct==="number"){const reg=__REL.regime==="high"?_t(lang,"saison haute","high season","temporada alta"):_t(lang,"saison calme","calm season","temporada tranquila");return _t(lang,`Donnée Copernicus · ${__REL.cleanPct}% « mer propre » vérifiées · ${reg}`,`Copernicus data · ${__REL.cleanPct}% “clean water” verified · ${reg}`,`Datos Copernicus · ${__REL.cleanPct}% “agua limpia” verificados · ${reg}`)}
                    if(__REL&&typeof __REL.global==="number")return _t(lang,`Donnée Copernicus · ${__REL.global}% justes / 30 j`,`Copernicus data · ${__REL.global}% accurate / 30d`,`Datos Copernicus · ${__REL.global}% exactos / 30d`)
                    return _t(lang,"Donnée Copernicus · backtest quotidien","Copernicus data · daily backtest","Datos Copernicus · backtest diario")
                  })()}
                </span>
              </div>
            </div>
          )}
          <button onClick={()=>{try{track("sg_premium_modal_cta",{source:source||"unknown",via:"hot_intent_pass"})}catch(_){}(IS_NEW_REGION?startTripPass:startHotIntentCheckout)()}}
            style={{display:"block",width:"100%",border:"none",cursor:"pointer",fontFamily:"inherit",textAlign:"center",borderRadius:15,padding:"16px 18px",
              background:"linear-gradient(135deg,#FFC72C,#E8A800)",color:"#1A2B26",boxShadow:"0 10px 30px rgba(232,168,0,.30)"}}>
            <div style={{font:"800 16.5px/1 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".005em"}}>
              {_t(lang,`Activer l'alerte sur ${beach.name}`,`Activate alert on ${beach.name}`,`Activar alerta en ${beach.name}`)}
            </div>
            <div style={{font:"600 12px/1 system-ui,sans-serif",opacity:.78,marginTop:3}}>
              {PAY_CAPTURE_ONLY?_t(lang,"7 jours premium offerts · juste ton email","7 days premium on us · just your email","7 días premium gratis · solo tu email"):_t(lang,"Pass dès 7,99 € · paiement unique, sans abonnement","Pass from €7.99 · one-time, no subscription","Pase desde 7,99 € · pago único, sin suscripción")}
            </div>
          </button>
          <div style={{textAlign:"center",marginTop:13,font:"600 10.5px/1 system-ui,sans-serif",color:"rgba(234,247,244,.5)",letterSpacing:".015em"}}>
            {PAY_CAPTURE_ONLY?_t(lang,"Sans carte · juste ton email","No card · just your email","Sin tarjeta · solo tu email"):_t(lang,"Sans engagement · Paiement sécurisé "+PAY_LABEL,"No commitment · Secure "+PAY_LABEL+" payment","Sin compromiso · Pago seguro "+PAY_LABEL)}
          </div>
        </div>
      </div>
    )
  }

  return(
    <>
      <div className="backdrop" style={passOnly?{background:"rgba(6,3,14,.80)"}:undefined} onClick={(e)=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);const maxScroll=panelRef.current?Math.round((panelRef.current.scrollTop/(panelRef.current.scrollHeight-panelRef.current.clientHeight||1))*100):0;track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,scroll_depth:maxScroll,via:"backdrop"});const x=e.clientX,y=e.clientY;onClose();/* pass-through : si le clic tombe pile sur un pin de la carte (sous le backdrop), ouvrir cette plage au lieu de juste fermer — sinon le clic paraît "mort" */requestAnimationFrame(()=>{try{const el=document.elementFromPoint(x,y);const pin=el&&el.closest&&el.closest(".leaflet-marker-icon");if(pin)pin.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true,view:window,clientX:x,clientY:y}))}catch(_){}})}}/>
      <div ref={panelRef} className={"sg-modal-panel"+(v2Enabled?(payStep?" sg-v2-checkout-panel":" sg-v2-paywall-panel"):"")} role="dialog" aria-modal="true" aria-label={_t(lang,"Prévisions premium","Premium forecast","Pronóstico premium")} onTouchStart={onTouchStartModal} onTouchMove={onTouchMoveModal} onTouchEnd={onTouchEndModal} style={{
        position:"fixed",bottom:0,left:0,right:0,zIndex:1100,
        // Refonte CONTINUATION DE SCÈNE (arm constellation = défaut) : le golden-hour
        // descend à travers tout le modal (ciel → mer profonde → nuit) → la premium
        // est UNE scène continue, pas une feuille sombre. Holdout garde le sombre.
        /* halftone Ben-Day comic (réf Spider-Verse) par-dessus le dégradé — texte intact */
        background:passOnly
          ? "linear-gradient(145deg,#0B2230,#08251F)"
          : pwComic
          ? "radial-gradient(rgba(13,11,20,.12) 1.4px,transparent 1.5px) 0 0/9px 9px,radial-gradient(rgba(13,11,20,.12) 1.4px,transparent 1.5px) 4.5px 4.5px/9px 9px,linear-gradient(170deg,#ff9b6b,#ff6f9d 30%,#ffb36b 68%,#ff8a3d)"
          : "radial-gradient(rgba(255,255,255,.05) 1.2px,transparent 1.3px) 0 0/8px 8px,radial-gradient(rgba(255,210,90,.06) 1.2px,transparent 1.3px) 4px 4px/8px 8px,"+(pwConstel?"linear-gradient(180deg,#0B2230 0%,#123A34 20%,#08251F 52%,#061813 100%)":"linear-gradient(145deg,#08251F,#061813)"),
        borderRadius:"24px 24px 0 0",padding:"20px 20px 18px",
        color:(pwComic&&!passOnly)?"#0d0b14":"#e6edf3",maxHeight:"92vh",overflowX:"hidden",overflowY:"auto",
      }}>
        {/* Fine poignée 48×5 posée EN LIGNE (plus via la classe globale) :
            .sheet-handle (app-runtime.css:95) gonfle la boîte à 48×44
            (min-height + padding, et background-clip:border-box peint tout le
            padding) et .theme-comic la force en noir (Themes.css:89) — bug
            préexistant documenté dans .ai/bugs.md, corrigé ici uniquement
            pour ne pas rouvrir le gate de release Pages (allowlist de chemins). */}
        <div aria-hidden="true" style={{ width: 48, height: 5, borderRadius: 3, margin: "0 auto 8px", background: (pwComic && !passOnly) ? "rgba(13,11,20,.85)" : "rgba(255,255,255,.28)" }} />
        {/* Close X top-right — resolves Design feedback "no close affordance
            visible, users dismiss by backdrop tap". Sticky so always reachable
            even when modal is scrolled. */}
        <button
          aria-label={_t(lang,"Fermer","Close","Cerrar")}
          onClick={()=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,via:"close_x"});onClose()}}
          style={{position:"absolute",top:14,right:14,width:44,height:44,
            borderRadius:"50%",background:(pwComic&&!passOnly)?"#ffd23f":"rgba(255,255,255,.08)",border:(pwComic&&!passOnly)?"2.5px solid #0d0b14":"none",
            color:(pwComic&&!passOnly)?"#0d0b14":"rgba(255,255,255,.7)",fontSize:18,cursor:"pointer",lineHeight:1,fontWeight:(pwComic&&!passOnly)?800:400,
            boxShadow:(pwComic&&!passOnly)?"2px 2px 0 #0d0b14":"none",forcedColorAdjust:"none",
            zIndex:6,fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center"}}>×</button>
        {/* BANNIÈRE DE RELANCE (retour paiement non abouti) — contrat réparé
            2026-12-17. Visible UNIQUEMENT si un échec réel précède l'ouverture
            (retryCtx), jamais en mode capture (sans caisse), désactivable
            ?payretry=0. Ton carte autonome : lisible sur le panneau sombre
            (constellation, par défaut) COMME sur le golden-hour (skin BD). */}
        {showRetryBanner&&<div className="pww-retry" role="status" aria-live="polite" style={{
          margin:"-2px 0 14px",padding:"12px 14px",borderRadius:14,textAlign:"left",
          background:"rgba(8,24,20,.94)",border:"1px solid rgba(255,210,90,.45)",
          color:"#eaf2ee"}}>
          <div style={{display:"flex",alignItems:"center",gap:7,fontFamily:"'Bricolage Grotesque',system-ui,sans-serif",fontSize:13.5,fontWeight:800,letterSpacing:".2px",color:"#ffd23f"}}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffd23f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>
            {retryCopy.title}
          </div>
          <div style={{marginTop:5,fontSize:12,lineHeight:1.45,color:"rgba(234,242,238,.88)",fontFamily:"inherit",fontWeight:600}}>
            {retryCopy.body}
          </div>
          <div style={{marginTop:6,fontSize:12,lineHeight:1.4,color:"rgba(255,210,90,.92)",fontFamily:"inherit",fontWeight:700}}>
            {_t(lang,"Ton accès premium s'active dès la validation du paiement.","Your premium access activates as soon as the payment is confirmed.","Tu acceso premium se activa en cuanto se confirma el pago.")}
          </div>
        </div>}
        {/* ── PASS-ONLY : seul storefront affiché (sombre, design A). onBuy → Mollie on-site :
            wallet (Apple/Google Pay) = paiement direct ; carte = écran de paiement (email+carte). ── */}
        <Suspense fallback={<PremiumModalSkeleton />}>
        {showPassStorefront&&<PassStorefront lang={lang} currency={PAY_CUR} source={source||"unknown"} setPayStep={setPayStep} passCtxRef={passCtxRef} highlightedKey={_passFromUrl} sargData={sargData} onAlready={verifyExistingSub}/>}
        {!showPassStorefront&&pwComic&&pwWorld&&<WorldPaywall lang={lang} beach={beach} source={source}
          topName={_topName} topScore={_topScore} exSwitch={_exSwitch} wkend={_wkend}
          ctxName={_ctxName} ctxStatus={_ctxStatus} cleanCount={_cleanCount} totalCount={_totalCount}
          recordProof={_recordProof} allCalm={_allCalm} pwCalm={pwCalm}
          seasonMsg={seasonMsg}
          captureMode={PAY_CAPTURE_ONLY}
          onStart={()=>handleSkinStart("world")}
          onAlready={verifyExistingSub}
          onB2B={()=>{try{track("sg_b2b_open",{source:source||"unknown"})}catch(_){}; setShowB2B(true)}}
          onSeason={(!PAY_CAPTURE_ONLY&&pwSeason)?(()=>{try{track("sg_pass_cta",{pass:"season",cents:passBaseCents("season","eur"),source:source||"unknown",onsite:1})}catch(_){}
            passCtxRef.current={pass:"season",cents:passBaseCents("season","eur"),eff:passBaseCents("season","eur"),days:PASS_DAYS.season,cur:"eur"};setPayStep(true)}):undefined}
          onClose={()=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,via:"world_close"});onClose()}}/>}
        {!showPassStorefront&&pwComic&&!pwWorld&&<ComicPaywall lang={lang} beach={beach} source={source}
          topName={_topName} topScore={_topScore} exSwitch={_exSwitch} wkend={_wkend}
          ctxName={_ctxName} ctxStatus={_ctxStatus} cleanCount={_cleanCount} totalCount={_totalCount}
          recordProof={_recordProof} allCalm={_allCalm} pwCalm={pwCalm}
          seasonMsg={seasonMsg}
          captureMode={PAY_CAPTURE_ONLY}
          headerVariant={(typeof window!=="undefined"&&/[?&]pwheader=constel/.test(SG_QS()))?"constel":(typeof window!=="undefined"&&/[?&]pwheader=beat/.test(SG_QS()))?"beat":"scene"}
          onStart={()=>handleSkinStart("comic")}
          onAlready={verifyExistingSub}
          onB2B={()=>{try{track("sg_b2b_open",{source:source||"unknown"})}catch(_){}; setShowB2B(true)}}
          onSeason={(!PAY_CAPTURE_ONLY&&pwSeason)?(()=>{try{track("sg_pass_cta",{pass:"season",cents:passBaseCents("season","eur"),source:source||"unknown",onsite:1})}catch(_){}
            passCtxRef.current={pass:"season",cents:passBaseCents("season","eur"),eff:passBaseCents("season","eur"),days:PASS_DAYS.season,cur:"eur"};setPayStep(true)}):undefined}
          onClose={()=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,via:"comic_close"});onClose()}}/>}
        {showB2B&&<B2BModal lang={lang} sargData={sargData} island={island} beach={beach||null} source={source||"paywall"} onClose={()=>setShowB2B(false)}/>}
        </Suspense>
        {!showPassStorefront&&!pwComic&&(<>
        {!scenePay&&<div style={{borderTop:`3px solid ${C.gold}`,borderRadius:"3px 3px 0 0",
          margin:"-8px -24px 20px",padding:0}}/>}
        {/* A/B pw_scene : le paywall = CONTINUATION du monde golden-hour (Veilleur + promesse),
            pas un mur sombre plat. Calme (statique). Logique de paiement INCHANGÉE en dessous. */}
        {scenePay&&!pwConstel&&(<>
          <div style={{margin:"-12px -24px 0",position:"relative",overflow:"hidden"}}>
            <svg viewBox="0 0 400 120" preserveAspectRatio="xMidYMid slice" style={{width:"100%",height:108,display:"block"}} aria-hidden="true">
              <defs><linearGradient id="pwSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0B2230"/><stop offset=".48" stopColor="#155A5A"/><stop offset=".82" stopColor="#C97E3A"/><stop offset="1" stopColor="#F2B05E"/></linearGradient></defs>
              <rect width="400" height="120" fill="url(#pwSky)"/>
              {[-40,-20,0,20,40].map((a,i)=>(<path key={i} d="M200 116 L192 28 L208 28 Z" fill="#FFD884" opacity=".08" transform={"rotate("+a+" 200 116)"}/>))}
              <circle cx="200" cy="116" r="56" fill="#FFD884" opacity=".22"/><circle cx="200" cy="116" r="30" fill="#FFD884" opacity=".42"/>
              {miVeil(200,52,"#2A6B66","#3fd07f")}
            </svg>
            <div aria-hidden style={{position:"absolute",left:0,right:0,bottom:0,height:46,background:"linear-gradient(180deg,transparent,#0B2230)"}}/>
          </div>
          <div style={{textAlign:"center",margin:"6px 0 16px"}}>
            <div style={{fontSize:16,fontWeight:800,color:"#fff",lineHeight:1.3}}>{_t(lang,"Le Veilleur garde ta côte à l'œil.","The Watchman keeps an eye on your coast.","El Vigía vigila tu costa.")}</div>
            <div style={{fontSize:13,color:"rgba(255,255,255,.62)",marginTop:4}}>{_t(lang,"Chaque matin, tu sais — avant de charger la voiture.","Every morning you know — before you load the car.","Cada mañana lo sabes — antes de cargar el coche.")}</div>
          </div>
        </>)}

        {/* pw_constel — PAYWALL-CONSTELLATION golden-hour (niveau home). La scène
            d'accueil réincarnée : tes plages = points lumineux sur la mer, le Veilleur
            (humeur data-driven) veille, le compte propre LIVE gravé dans l'écume, une
            promesse calme-positive + une preuve du jour. Reveal one-shot à l'ouverture,
            zéro idle, reduced-motion = tout visible. Paiement INTOUCHÉ (CTA en aval). */}
        {pwConstel&&(()=>{
          const m=_constelMood,propres=_t(lang,"propres","clean","limpias")
          const fc=(()=>{try{return sargData?.weekly?.[_topBeach?.id]?.forecast}catch(_){return null}})()
          const spark=(Array.isArray(fc)&&fc.length>=2)?fc.slice(0,4).map((d,i)=>({x:148+i*38,y:101-(d.status==="clean"?0:d.status==="moderate"?5:9)})):null
          const sparkPath=spark?("M"+spark.map(p=>p.x.toFixed(0)+" "+p.y.toFixed(0)).join(" L")):null
          const guide=_constel.find(p=>p.top)
          const G={background:"linear-gradient(135deg,#FFE47A,#FFC72C 55%,#E89400)",WebkitBackgroundClip:"text",backgroundClip:"text",WebkitTextFillColor:"transparent",color:"transparent"}
          const promiseEl=_ctxName
            ?(lang==="es"?(<><span style={G}>{_ctxName}</span>. ¿Y mañana? Ya lo he visto.</>):lang==="en"?(<><span style={G}>{_ctxName}</span>. And tomorrow? I've already seen it.</>):(<><span style={G}>{_ctxName}</span>. Et demain ? Je l'ai déjà vu.</>))
            :_allCalm
              ?(lang==="es"?(<>Todo en calma. ¿Y <span style={G}>mañana</span>? Ya lo he visto.</>):lang==="en"?(<>All calm. And <span style={G}>tomorrow</span>? I've already seen it.</>):(<>Tout est calme. Et <span style={G}>demain</span> ? Je l'ai déjà vu.</>))
              :(lang==="es"?(<>Sabe dónde estará el mar <span style={G}>mañana</span>, no solo hoy</>):lang==="en"?(<>Know where the sea will be <span style={G}>tomorrow</span>, not just today</>):(<>Sache où sera la mer <span style={G}>demain</span>, pas juste aujourd'hui</>))
          const _pName=_ctxName||_topName, _pScore=_ctxScore||_topScore
          const _baseProof=(_pName&&_pScore)
            ?_t(lang,`${_pName} · ${_pScore}/100 · vérifié satellite`,`${_pName} · ${_pScore}/100 · satellite-verified`,`${_pName} · ${_pScore}/100 · verificado por satélite`)
            :_t(lang,"Toute ta côte · dernière observation satellite","Your whole coast · latest satellite observation","Toda tu costa · última observación satelital")
          // A/B pw_proof : au point de décision, remplace le snapshot du jour par
          // le PALMARÈS auditable (preuve « Airbnb » = note + volume + public).
          const proof=(pwProof&&_recordProof)||_baseProof
          return(<>
            <style>{`@keyframes pcDot{from{opacity:0;transform:translateY(2px)}to{opacity:1;transform:translateY(0)}}.pc-dot{animation:pcDot .42s ease-out both}@keyframes pcStar{0%{transform:scale(1)}45%{transform:scale(1.18)}100%{transform:scale(1)}}.pc-star{animation:pcStar .7s ease-out 1 both;transform-origin:center;transform-box:fill-box}@media(prefers-reduced-motion:reduce){.pc-dot,.pc-star{animation:none}}`}</style>
            <div style={{margin:"-12px -24px 0",position:"relative",overflow:"hidden"}}>
              <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" style={{width:"100%",height:142,display:"block"}} aria-hidden="true">
                <defs>
                  <linearGradient id="pcSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0B2230"/><stop offset=".48" stopColor="#155A5A"/><stop offset=".82" stopColor="#C97E3A"/><stop offset="1" stopColor="#F2B05E"/></linearGradient>
                  <linearGradient id="pcSea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1A5852"/><stop offset="1" stopColor="#08251F"/></linearGradient>
                </defs>
                <rect width="400" height="150" fill="url(#pcSky)"/>
                <circle cx="200" cy="106" r="58" fill="#FFD884" opacity=".2"/><circle cx="200" cy="106" r="32" fill="#FFD884" opacity=".4"/>
                <rect y="106" width="400" height="44" fill="url(#pcSea)"/>
                <line x1="0" y1="106" x2="400" y2="106" stroke="#FFD884" strokeWidth="1" opacity=".5"/>
                <line x1="200" y1="106" x2="186" y2="150" stroke="#FFD884" strokeWidth="3" strokeDasharray="2 7" opacity=".28"/>
                <line x1="200" y1="106" x2="214" y2="150" stroke="#FFD884" strokeWidth="3" strokeDasharray="2 7" opacity=".28"/>
                {sparkPath&&<path d={sparkPath} fill="none" stroke="#FFE08A" strokeWidth="1.6" opacity=".55" strokeLinecap="round"/>}
                {guide&&<circle className="pc-star" cx={guide.x} cy={guide.y} r="9" fill={m.lens} opacity=".22"/>}
                {_constel.map((p,i)=>(<circle key={i} className="pc-dot" style={{animationDelay:(i*38)+"ms"}} cx={p.x} cy={p.y} r={p.top?4:2.4} fill={p.col}/>))}
                <g>{miVeil(200,48,m.wing,m.lens)}</g>
                <g><rect x="128" y="120" width="144" height="18" rx="9" fill="#0D0D0D" opacity=".4"/><text x="200" y="133" fontFamily="ui-monospace,monospace" fontSize="11" fill="#9ADCD4" opacity=".92" textAnchor="middle">{_cleanCount}/{_totalCount} {propres}</text></g>
              </svg>
              <div aria-hidden style={{position:"absolute",left:0,right:0,bottom:0,height:42,background:"linear-gradient(180deg,transparent,#0B2230)"}}/>
            </div>
            <div style={{textAlign:"center",margin:"8px 0 16px"}}>
              <div style={{fontSize:15.5,fontWeight:800,color:"#fff",lineHeight:1.32}}>{promiseEl}</div>
              <div style={{fontSize:12,color:"rgba(255,255,255,.55)",marginTop:5}}>{proof}</div>
            </div>
          </>)})()}

        {/* Seasonal eyebrow — Design v1 spec: gold dot + white text UPPERCASE tracking,
            replaces the old orange-on-dark badge which was unreadable (Design feedback #2).
            Pulsing dot = signal, text = fact. No box border competing with the card stack. */}
        <div style={{marginBottom:14,fontFamily:"'Anton',sans-serif",
          fontSize:10.5,color:"#FFC72C",letterSpacing:".14em",textTransform:"uppercase",
          display:"flex",alignItems:"center",gap:8}}>
          <span style={{display:"inline-block",width:6,height:6,borderRadius:"50%",
            background:"#FFC72C",boxShadow:"0 0 8px rgba(255,199,44,.8)",
            animation:"pwDot 1.6s ease-in-out 1 both"}}/>
          <span>{seasonMsg}</span>
        </div>
        <style>{`@keyframes pwDot{0%,100%{opacity:1}50%{opacity:.4}}`}</style>

        {/* Repositionnement (audit funnel) : le titre vendait "ta reco du matin"
            = exactement ce que le GRATUIT donne déjà (HeroReco) → cannibalisation,
            modal→CTA à 1,1%. On vend ce que le free n'a PAS : l'alerte AVANT que
            la plage tourne. La reco du matin reste listée dans les value-cards. */}
        <h2 className="anton" style={{fontSize:"clamp(22px,6vw,28px)",color:"#fff",marginBottom:18,lineHeight:1.1,letterSpacing:"-.015em"}}>
          {(()=>{const G={background:"linear-gradient(135deg,#FFE47A,#FFC72C 55%,#E89400)",WebkitBackgroundClip:"text",backgroundClip:"text",WebkitTextFillColor:"transparent",color:"transparent"};
            if(pwCalm&&_allCalm)
              return lang==="es"?(<>Sabe dónde estará el mar <span style={G}>mañana</span>, no solo hoy</>)
                :lang==="en"?(<>Know where the sea will be <span style={G}>tomorrow</span>, not just today</>)
                :(<>Sache où sera la mer <span style={G}>demain</span>, pas juste aujourd'hui</>)
            return lang==="es"?(<><span style={G}>Entérate</span> antes de que tu playa cambie</>)
              :lang==="en"?(<><span style={G}>Know</span> before your beach turns</>)
              :(<>Sois <span style={G}>prévenu</span> avant que ta plage tourne</>)})()}
        </h2>

        {/* Value cards stack — wrapped in a relative container so we can lay
            a soft gold halo behind all 3 cards. Why: the dark modal needs one
            warm focal area to anchor the eye on the promise. (sample_first
            dead branches removed 2026-06-10 — A/B pw_cta_order killed.) */}
        <div style={{position:"relative",marginBottom:16}}>
          <div aria-hidden style={{
            position:"absolute",inset:"-8px -20px",borderRadius:24,
            background:"radial-gradient(60% 70% at 50% 0%, rgba(255,199,44,.09) 0%, transparent 70%)",
            pointerEvents:"none",
          }}/>

          {/* Card 01 — morning brief (gold accent, the hero promise) */}
          <div style={{position:"relative",
            background:"linear-gradient(180deg,rgba(255,199,44,.09),rgba(255,199,44,.04))",
            border:"1px solid rgba(255,199,44,.28)",
            borderRadius:18,padding:"14px 16px 14px 18px",marginBottom:10,
            boxShadow:"0 8px 24px -14px rgba(255,199,44,.3), inset 0 1px 0 rgba(255,255,255,.06)",
            display:"flex",alignItems:"center",gap:14}}>
            <div style={{
              fontFamily:"'Anton',sans-serif",fontSize:30,lineHeight:1,
              color:"transparent",
              background:"linear-gradient(135deg,#FFE47A,#FFC72C 50%,#E89400)",
              WebkitBackgroundClip:"text",backgroundClip:"text",
              letterSpacing:"-.02em",flexShrink:0,width:30,textAlign:"center",
            }}>01</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:9.5,color:"rgba(255,199,44,.75)",marginBottom:4,fontWeight:800,letterSpacing:".08em"}}>
                {_t(lang,"CHAQUE MATIN · 7H","EVERY MORNING · 7AM","CADA MAÑANA · 7AM")}
              </div>
              <div style={{fontSize:14.5,fontWeight:700,color:"#fff",lineHeight:1.25}}>
                {_topName
                  ?_t(lang,`Ta meilleure plage : ${_topName}`,`Your best beach today: ${_topName}`,`Tu mejor playa hoy: ${_topName}`)
                  :IS_NEW_REGION
                  ?_t(lang,`Ta meilleure plage : ${REGION.beaches?.[0]?.name||REGION.name}`,`Your best beach today: ${REGION.beaches?.[0]?.name||REGION.name}`,`Tu mejor playa hoy: ${REGION.beaches?.[0]?.name||REGION.name}`)
                  :_t(lang,"Ta meilleure plage : Anse Dufour","Your best beach today: Anse Dufour","Tu mejor playa hoy: Anse Dufour")}
              </div>
              <div style={{fontSize:12,color:"rgba(255,255,255,.5)",marginTop:3}}>
                {_topScore
                  ?_t(lang,`Score ${_topScore}/100 · satellite`,`Score ${_topScore}/100 · satellite-verified`,`Score ${_topScore}/100 · verificado por satélite`)
                  :_t(lang,"Propre · 12 min · mer calme","Clean · 12 min drive · calm sea","Limpia · a 12 min · mar tranquilo")}
              </div>
            </div>
          </div>

          {/* Card 02 — instant alert */}
          <div style={{position:"relative",
            background:"linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.02))",
            border:"1px solid rgba(255,255,255,.1)",
            borderRadius:18,padding:"14px 16px 14px 18px",marginBottom:10,
            boxShadow:"inset 0 1px 0 rgba(255,255,255,.05)",
            display:"flex",alignItems:"center",gap:14}}>
            <div style={{
              fontFamily:"'Anton',sans-serif",fontSize:30,lineHeight:1,
              color:"rgba(255,255,255,.22)",
              letterSpacing:"-.02em",flexShrink:0,width:30,textAlign:"center",
            }}>02</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:9.5,color:"rgba(255,255,255,.42)",marginBottom:4,fontWeight:800,letterSpacing:".08em"}}>
                {_t(lang,"ALERTE INSTANTANÉE","INSTANT ALERT","ALERTA INSTANTÁNEA")}
              </div>
              {/* Titre générique (plus de changement d'état fabriqué sur une
                  plage nommée) ; destination = vraie plage propre du jour. */}
              <div style={{fontSize:14.5,fontWeight:700,color:"#fff",lineHeight:1.25}}>
                {_t(lang,"Ta plage favorite a changé","Your saved beach just changed","Tu playa favorita cambió")}
              </div>
              <div style={{fontSize:12,color:"rgba(255,255,255,.5)",marginTop:3}}>
                {_exSwitch
                  ?_t(lang,`Propre → Modéré — va à ${_exSwitch}`,`Clean → Moderate — switch to ${_exSwitch}`,`Limpia → Moderada — mejor ve a ${_exSwitch}`)
                  :_t(lang,"Propre → Modéré","Clean → Moderate","Limpia → Moderada")}
              </div>
            </div>
          </div>

          {/* Card 03 — weekend daily pick */}
          <div style={{position:"relative",
            background:"linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.02))",
            border:"1px solid rgba(255,255,255,.1)",
            borderRadius:18,padding:"14px 16px 14px 18px",
            boxShadow:"inset 0 1px 0 rgba(255,255,255,.05)",
            display:"flex",alignItems:"center",gap:14}}>
            <div style={{
              fontFamily:"'Anton',sans-serif",fontSize:30,lineHeight:1,
              color:"rgba(255,255,255,.22)",
              letterSpacing:"-.02em",flexShrink:0,width:30,textAlign:"center",
            }}>03</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:9.5,color:"rgba(255,255,255,.42)",marginBottom:4,fontWeight:800,letterSpacing:".08em"}}>
                {_t(lang,"LE WEEKEND","WEEKEND FORECAST","EL FIN DE SEMANA")}
              </div>
              {/* Vraie meilleure plage du samedi (forecast hebdo). "Propre tout
                  le weekend" seulement si sam+dim réellement clean ; suffixe
                  enfants seulement si kids:true dans la donnée région. */}
              <div style={{fontSize:14.5,fontWeight:700,color:"#fff",lineHeight:1.25}}>
                {_wkend
                  ?_t(lang,`Samedi : ${_wkend.name}`,`Best for Saturday: ${_wkend.name}`,`El sábado: ${_wkend.name}`)
                  :_t(lang,"Samedi : ta meilleure plage","Best for Saturday: your top beach","El sábado: tu mejor playa")}
              </div>
              <div style={{fontSize:12,color:"rgba(255,255,255,.5)",marginTop:3}}>
                {_wkend
                  ?(_wkend.allClean
                    ?_t(lang,`Propre tout le weekend${_wkend.kids?" · idéal enfants":""}`,`Clean all weekend${_wkend.kids?" · great for kids":""}`,`Limpia todo el fin de semana${_wkend.kids?" · ideal con niños":""}`)
                    :_t(lang,`${LL[_wkend.sat]||_wkend.sat} samedi`,`${LL[_wkend.sat]||_wkend.sat} on Saturday`,`${LL[_wkend.sat]||_wkend.sat} el sábado`))
                  :_t(lang,"Calculée depuis la prévision 7 jours","From the 7-day forecast","Según el pronóstico de 7 días")}
              </div>
            </div>
          </div>
        </div>

        {/* Ligne de preuve — chiffres réels uniquement : compte clean live ou,
            à défaut, le nombre réel de plages suivies dans le JSON région
            (le "135 plages surveillées" inventé est sorti). Data absente → rien. */}
        {_totalCount>0&&(
        <div style={{textAlign:"center",fontSize:12,color:"rgba(255,255,255,.4)",marginBottom:16}}>
          {_cleanCount>0
            ?_t(lang,`${_cleanCount}/${_totalCount} plages propres en ce moment · satellite 24/7`,`${_cleanCount}/${_totalCount} beaches clean right now · satellite 24/7`,`${_cleanCount}/${_totalCount} playas limpias ahora mismo · satélite 24/7`)
            :_t(lang,`Copernicus Sentinel · 4 analyses satellite/jour · ${_totalCount} plages suivies · prévisions 7 jours`,`Copernicus Sentinel · 4 satellite updates a day · ${_totalCount} beaches tracked · 7-day forecast`,`Copernicus Sentinel · 4 análisis satelitales al día · ${_totalCount} playas monitoreadas · pronóstico de 7 días`)}
        </div>
        )}

        {/* CTA section — sticky so it's always visible even if user hasn't scrolled.
            Solid #0B2230 bg + fade-in shadow ABOVE so card 03 doesn't bleed through
            (was: transparent→ink gradient that made WEEKEND card visible under the
            plan toggle per screenshot 05-paywall-control.png). */}
        <div style={{position:"sticky",bottom:0,background:"#0B2230",
          paddingTop:12,paddingBottom:12,marginLeft:-24,marginRight:-24,paddingLeft:24,paddingRight:24,
          boxShadow:"0 -12px 16px -8px rgba(10,23,20,.85)"}}>

        {/* CTA — paiement unique (2026-12-08) : en capture, l'étape email
            offerte ; sinon, le CTA révèle le storefront des passes (le skin
            classique n'est plus qu'un habillage rollback ?pwpass=0&pwcomic=0). */}
        {PAY_CAPTURE_ONLY
          ?<button key="paid" onClick={()=>{track("sg_premium_modal_cta",{source:source||"unknown",via:"capture_classic"});startCapture()}}
            className="gbtn" style={{width:"100%",textAlign:"center",fontSize:17,
              padding:"16px 24px",display:"block",cursor:"pointer",fontFamily:"inherit",lineHeight:1.2,
              background:"linear-gradient(180deg,#FFE07A,#FFC72C)",color:"#0d0b14",
              border:"2.5px solid #0d0b14",borderRadius:14,
              boxShadow:"0 4px 0 #0d0b14,0 9px 18px rgba(13,11,20,.32)",transform:"rotate(-.8deg)"}}>
              <div>{_t(lang,"Débloquer 7 jours — offert →","Unlock 7 days — on us →","Desbloquear 7 días — gratis →")}</div>
              <div style={{fontSize:12,opacity:.8,fontWeight:400,marginTop:4}}>
                {_t(lang,"Juste ton email · sans carte","Just your email · no card","Solo tu email · sin tarjeta")}
              </div>
            </button>
          :<button key="paid" onClick={()=>{track("sg_premium_modal_cta",{source:source||"unknown",via:"show_pass_classic"});setShowPass(true)}}
            className="gbtn" style={{width:"100%",textAlign:"center",fontSize:17,
              padding:"16px 24px",display:"block",cursor:"pointer",fontFamily:"inherit",lineHeight:1.2,
              background:"linear-gradient(180deg,#FFE07A,#FFC72C)",color:"#0d0b14",
              border:"2.5px solid #0d0b14",borderRadius:14,
              boxShadow:"0 4px 0 #0d0b14,0 9px 18px rgba(13,11,20,.32)",transform:"rotate(-.8deg)"}}>
              <div>{_t(lang,"Voir les passes →","See the passes →","Ver los pases →")}</div>
              <div style={{fontSize:12,opacity:.8,fontWeight:400,marginTop:4}}>
                {PAY_CUR==="usd"
                  ?_t(lang,"Dès 8,99 $ · paiement unique, sans abonnement","From $8.99 · one-time, no subscription","Desde 8,99 $ · pago único, sin suscripción")
                  :_t(lang,"Dès 7,99 € · paiement unique, sans abonnement","From €7.99 · one-time, no subscription","Desde 7,99 € · pago único, sin suscripción")}
              </div>
            </button>}

        {/* Trip Pass (A/B pw_trippass, USD) : alternative one-time sous le CTA
            abo. Chemin de checkout SÉPARÉ (startTripPass). Calme : zéro anim. */}
        {tripAB&&(
          <div style={{marginTop:14,padding:"14px 16px",borderRadius:14,
            border:`1px solid ${C.gold}`,background:"rgba(245,158,11,.07)"}}>
            <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:10,marginBottom:2}}>
              <span style={{fontSize:12.5,fontWeight:700,color:C.gold,letterSpacing:".01em"}}>
                {_t(lang,"Juste pour ton séjour ?","Just here for your trip?","¿Solo por tu viaje?")}
              </span>
              <span style={{fontSize:11,color:"rgba(255,255,255,.55)"}}>
                {_t(lang,"sans abonnement","no subscription","sin suscripción")}
              </span>
            </div>
            <div style={{fontSize:13,color:"rgba(255,255,255,.82)",lineHeight:1.35,marginBottom:10}}>
              {_t(lang,
                `Pass 7 jours — ${PRICE_TRIP} une seule fois. Accès complet pendant ton voyage, rien à annuler.`,
                `7-Day Trip Pass — ${PRICE_TRIP} once. Full access for your trip, nothing to cancel.`,
                `Pase de 7 días — ${PRICE_TRIP} una sola vez. Acceso completo durante tu viaje, nada que cancelar.`)}
            </div>
            <button onClick={startTripPass} style={{width:"100%",textAlign:"center",
              fontSize:14.5,fontWeight:700,padding:"12px 18px",borderRadius:11,cursor:"pointer",
              fontFamily:"inherit",border:`1px solid ${C.gold}`,background:"transparent",color:C.gold}}>
              {_t(lang,`Prendre le pass 7 jours · ${PRICE_TRIP}`,`Get the 7-day pass · ${PRICE_TRIP}`,`Obtener el pase de 7 días · ${PRICE_TRIP}`)}
            </button>
          </div>
        )}

        {/* Trip Pass EUR (A/B pw_trippass_eur_ab, MQ/GP) — MIROIR EXACT du bloc USD
            ci-dessus, devise EUR, chemin de checkout SÉPARÉ (startTripPassEur →
            passCtxRef + action:pay_once). N'apparaît PAS si le storefront pass
            off-site (pwPass/PassOffer) est déjà affiché (évite deux surfaces
            "pass" concurrentes). Calme : zéro anim. */}
        {!PAY_CAPTURE_ONLY&&tripEurAB&&!pwPass&&(
          <div style={{marginTop:14,padding:"14px 16px",borderRadius:14,
            border:`1px solid ${C.gold}`,background:"rgba(245,158,11,.07)"}}>
            <div style={{fontSize:12.5,fontWeight:700,color:C.gold,letterSpacing:".01em",marginBottom:8}}>
              {_t(lang,"7,99 € · 7 jours","€7.99 · 7 days","7,99 € · 7 días")}
            </div>
            <div style={{fontSize:13,color:"rgba(255,255,255,.82)",lineHeight:1.35,marginBottom:10}}>
              {_t(lang,
                `Pass 7 jours — ${PRICE_TRIP_EUR} une seule fois. Accès complet pendant ton séjour, rien à annuler.`,
                `7-Day Trip Pass — ${PRICE_TRIP_EUR} once. Full access for your trip, nothing to cancel.`,
                `Pase de 7 días — ${PRICE_TRIP_EUR} una sola vez. Acceso completo durante tu viaje, nada que cancelar.`)}
            </div>
            <button onClick={startTripPassEur} style={{width:"100%",textAlign:"center",
              fontSize:14.5,fontWeight:700,padding:"12px 18px",borderRadius:11,cursor:"pointer",
              fontFamily:"inherit",border:`1px solid ${C.gold}`,background:"transparent",color:C.gold}}>
              {_t(lang,`Prendre le pass 7 jours · ${PRICE_TRIP_EUR}`,`Get the 7-day pass · ${PRICE_TRIP_EUR}`,`Obtener el pase de 7 días · ${PRICE_TRIP_EUR}`)}
            </button>
          </div>
        )}

        {/* Micro-réassurance — répond à LA peur n°1 documentée ("je vais
            oublier d'annuler"). "2 clics" = le portail Stripe réel ("1 clic"
            était invérifiable). Une seule occurrence de l'idée d'annulation
            sous le CTA (remplace l'ancien trust foot dupliqué). */}
        <div style={{textAlign:"center",marginTop:12,fontSize:12,
          color:"rgba(255,255,255,.48)",letterSpacing:".01em"}}>
          {_t(lang,"Paiement unique · Sans abonnement · Paiement sécurisé "+PAY_LABEL,"One-time payment · No subscription · Secure "+PAY_LABEL+" payment","Pago único · Sin suscripción · Pago seguro "+PAY_LABEL)}
        </div>
        {/* 2026-06-29 — Garantie « satisfait ou remboursé » RETIRÉE (pass one-time, accès
            numérique immédiat). Réassurance = paiement unique / sans abonnement / accès direct,
            ton calme. (Renversement de risque assuré par le verdict gratuit + le prix bas.) */}
        <div style={{display:"flex",alignItems:"center",gap:10,marginTop:12,
          padding:"11px 13px",borderRadius:13,background:"#0e3a28",forcedColorAdjust:"none",
          border:"2.5px solid #0d0b14",boxShadow:"2px 2px 0 #0d0b14"}}>
          <span style={{fontSize:18,lineHeight:1,flexShrink:0}}>⚡</span>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontSize:12.5,fontWeight:700,color:"#fff",lineHeight:1.25}}>
              {_t(lang,"Paiement unique, sans abonnement","One-time payment, no subscription","Pago único, sin suscripción")}
            </div>
            <div style={{fontSize:11,color:"rgba(255,255,255,.6)",marginTop:2,lineHeight:1.3}}>
              {_t(lang,"Tu paies une fois, tu accèdes tout de suite. Rien à résilier.","Pay once, access right away. Nothing to cancel.","Pagas una vez, accedes enseguida. Nada que cancelar.")}
            </div>
          </div>
        </div>
        {/* RETIRÉ 2026-11-27 : bandeau « Tarif haute saison · +15 % » (USD).
            OBSOLÈTE — la surcharge USD de haute saison n'existe PLUS côté serveur
            depuis 2026-11-09 (src/lib/pricing.js : base = montant réellement débité ;
            cf. aussi src/PassOffer.jsx). Annoncer un « +15 % » jamais facturé aurait
            menti sur le prix → retrait.
            DÉFAUT DORMANT : ce bloc vivait dans la branche legacy `!passOnly && !pwComic`
            (jamais rendue en mode pass-only) → AUCUN impact live aujourd'hui. */}
        <div style={{display:"flex",justifyContent:"center",alignItems:"center",gap:6,marginTop:8}}>
          <span style={{display:"inline-flex",alignItems:"center",gap:4,
            fontSize:12,color:"rgba(255,255,255,.6)",fontWeight:500}}>
            <span>🔒</span>{_t(lang,"Paiement sécurisé "+PAY_LABEL,"Secure "+PAY_LABEL+" payment","Pago seguro "+PAY_LABEL)}
          </span>
        </div>
        {/* Lien "À propos" retiré du paywall (demande user 2026-06-11 — épuré).
            La page /a-propos/ reste accessible via le chat (branche fiabilité). */}

        {/* Already subscribed — for users who installed the PWA after paying.
            iOS PWA and Safari have separate localStorage, so the ?premium_email=
            link from the welcome email opens in Safari and never reaches the PWA.
            This button lets them re-validate their sub from INSIDE the PWA. */}
        <button onClick={()=>{
          track("sg_premium_already_click",{source:source||"unknown"})
          const em=prompt(_t(lang,"Entre l'email utilisé pour ton pass :","Enter the email used for your pass:","Introduce el email usado para tu pase:"))
          if(!em||!em.includes("@"))return
          sgVerifySub(em).then(d=>{
            if(d.active){
              // Pass one-time : accès TIME-BOXÉ (passEnd en ms) → sg_premium_pass_end,
              // pas le flag permanent sg_premium. Abo (sg_premium=1) = comportement inchangé.
              if(d.passEnd&&d.kind==="pass"){
                localStorage.setItem("sg_premium_pass_end",String(d.passEnd))
                localStorage.setItem("sg_premium_email",em)
                localStorage.setItem("sg_email",em)
              }else{
                localStorage.setItem("sg_premium","1")
                localStorage.setItem("sg_premium_email",em)
                if(d.trialEnd)localStorage.setItem("sg_premium_trial_end",String(d.trialEnd))
              }
              track("sg_premium_already_success",{source:source||"unknown"})
              onActivated?.()
              onClose()
            }else{
              track("sg_premium_already_failed",{reason:d.reason||d.error||"inactive"})
              sgToast({tone:"error",
                title:_t(lang,"Aucun pass trouvé","No pass found","No se encontró ningún pase"),
                msg:_t(lang,
                  "Vérifie l'adresse, ou écris-moi à "+SUPPORT_EMAIL+".",
                  "Check the address, or write to me at "+SUPPORT_EMAIL+".",
                  "Verifica la dirección, o escríbeme a "+SUPPORT_EMAIL+".")})
            }
          }).catch(e=>{
            track("sg_premium_already_failed",{reason:e?.message||"network"})
            sgToast({tone:"error",title:_t(lang,"Connexion impossible","Connection issue","Sin conexión"),msg:_t(lang,"Réessaie dans un instant.","Try again in a moment.","Inténtalo de nuevo en un momento.")})
          })
        }} style={{
          width:"100%",padding:"10px",marginTop:10,background:"none",
          border:"1px dashed rgba(255,255,255,.2)",borderRadius:14,
          color:"rgba(255,255,255,.55)",fontSize:12,cursor:"pointer",fontFamily:"inherit",
        }}>{_t(lang,"J'ai déjà un pass","I already have a pass","Ya tengo un pase")}</button>

        <button onClick={()=>{const ts=Math.round((Date.now()-modalOpenedAt.current)/1000);track("sg_premium_modal_close",{source:source||"unknown",time_spent:ts,via:"footer_close"});onClose()}} style={{
          width:"100%",padding:"12px",marginTop:8,background:"none",
          border:"1px solid rgba(255,255,255,.15)",borderRadius:16,
          color:"#8b949e",fontSize:13,cursor:"pointer",fontFamily:"inherit",
        }}>{LL.close}</button>
        </div>{/* end sticky CTA section */}
        </>)}{/* end !pwComic classic skin */}
      </div>
      {/* Étape paiement ON-SITE — overlay sombre au-dessus du modal (z 1300),
          design maison : email + Apple/Google Pay + Payment Element (carte).
          TOUJOURS rendu (caché) pour que les Elements montés persistent. */}
      <div ref={payScrollRef} onTouchStart={onTouchStartPay} onTouchMove={onTouchMovePay} onTouchEnd={onTouchEndPay}
        style={{position:"fixed",inset:0,zIndex:1300,background:PAY_CAPTURE_ONLY?"linear-gradient(168deg,#0B2230 0%,#0D1E1C 58%,#0A1714 100%)":"linear-gradient(145deg,#0B2230,#08251F)",
        display:"flex",flexDirection:"column",overflowX:"hidden",overflowY:"auto",
        // hors-écran (PAS visibility:hidden : les iframes Stripe ne bootent pas
        // dans un conteneur hidden — le pré-mount resterait gelé)
        transform:payStep?"none":"translateX(-200vw)",
        pointerEvents:payStep?"auto":"none"}}>
        {/* padding-top safe-area : sinon en PWA standalone iOS le bouton « Retour »
            est coincé sous la barre d'état système (taps interceptés) → injoignable. */}
        <div ref={payContentRef} style={{maxWidth:480,width:"100%",margin:"0 auto",padding:"calc(16px + env(safe-area-inset-top)) 20px calc(28px + env(safe-area-inset-bottom))",flex:1,display:"flex",flexDirection:"column"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
            <button onClick={()=>{track("sg_pay_onsite_back",{plan:passCtxRef.current?passCtxRef.current.pass:"capture"});setPayStep(false)}}
              className="sg-payplain"
              style={{background:"none",border:"none",color:"rgba(255,255,255,.65)",fontSize:14,cursor:"pointer",
                fontFamily:"inherit",display:"flex",alignItems:"center",gap:6,padding:"8px 0"}}>
              ← {_t(lang,"Retour","Back","Atrás")}
            </button>
            <span style={{fontSize:14,color:"rgba(255,255,255,.45)",display:"flex",alignItems:"center",gap:8}}>
              {/* Marque sur l'écran paiement (audit : full-screen sans aucun nom de site) */}
              {IS_NEW_REGION&&<span style={{fontFamily:"'Anton',sans-serif",fontSize:14,letterSpacing:".12em",color:"rgba(255,255,255,.8)"}}>
                {((lang==="es"?"SARGAZO ":"SARGASSUM ")+String(REGION.name||"")).toUpperCase()}
              </span>}
              🔒 {PAY_CAPTURE_ONLY?_t(lang,"Sans carte","No card","Sin tarjeta"):PAY_PROVIDER==="mollie"?"Mollie":PAY_PROVIDER==="paypal"?"PayPal":"Stripe"}
            </span>
          </div>
          <h3 className="anton" style={{fontSize:22,color:"#fff",margin:"0 0 4px",letterSpacing:"-.01em"}}>
            {PAY_CAPTURE_ONLY
              ?_t(lang,"Débloque ta semaine — c'est offert","Unlock your week — on us","Desbloquea tu semana — gratis")
              :passCtxRef.current
              ?_t(lang,`Active ton pass ${passCtxRef.current.days} jours`,`Activate your ${passCtxRef.current.days}-day pass`,`Activa tu pase ${passCtxRef.current.days} días`)
              :_t(lang,"Active ton pass","Activate your pass","Activa tu pase")}
          </h3>
          <div style={{fontSize:14,color:"rgba(255,255,255,.6)",marginBottom:18}}>
            {PAY_CAPTURE_ONLY
              ?_t(lang,"Paiements en maintenance quelques jours. En attendant, ton accès premium 7 jours est OFFERT — ton email et tu profites tout de suite.","Payments down for a few days. Meanwhile your 7-day premium access is ON US — your email and you're in.","Pagos en mantenimiento unos días. Mientras, tu acceso premium 7 días es GRATIS — tu email y listo.")
              :passCtxRef.current
              ?_t(lang,`${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"fr")} · ${passCtxRef.current.days} jours d'accès complet · paiement unique`,`${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"en")} · ${passCtxRef.current.days} days full access · one-time`,`${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"es")} · ${passCtxRef.current.days} días · pago único`)
              :_t(lang,"Paiement unique · sans abonnement","One-time payment · no subscription","Pago único · sin suscripción")}
          </div>
          {/* Preuve sociale au moment d'imaximum d'anxiété (saisie email/carte) — levier
              conversion. Affiche le nombre de leads communautaires (__COMM = plancher). */}
          {__COMM>0&&(
            <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:6,marginBottom:14,fontSize:14,fontWeight:600,color:"rgba(255,199,44,.75)"}}>
              <span style={{width:6,height:6,borderRadius:"50%",background:"#22C55E",flexShrink:0}}/>
              {_t(lang,`Déjà ${__COMM}+ qui suivent leurs plages`,`${__COMM}+ people track their beaches`,`${__COMM}+ personas rastrean sus playas`)}
            </div>
          )}
          {/* Comparatif honnête sur l'étape CAPTURE (Tulum) : en capture, le
              storefront PassStorefront n'est PAS rendu → sans ce rendu,
              l'utilisateur Tulum ne verrait JAMAIS le comparatif honnête.
              Même table, mêmes 4 lignes (définition unique CompareTable) ; le
              pass 7 j offert débloque exactement la colonne Premium.
              Rollback : ?premiumcompare=0. */}
          {PAY_CAPTURE_ONLY&&compareTableOn&&<CompareTable lang={lang}/>}
          {/* Décision fondateur 2026-12-15 : AUCUN email AVANT le paiement sur
              Mollie. La caisse carte ne collecte pas l'email ; il est demandé
              APRÈS paiement, sur la page de retour (/api/mollie-return), où le
              grant est créé après confirmation serveur. Le champ reste rendu
              pour les providers legacy / le mode capture (branche plus bas). */}
          {/* Wallets express (Apple Pay / Google Pay) — Mollie, hors capture. Tap →
              feuille native via le checkout hébergé Mollie (payWithWallet). Affichés
              uniquement si le device les supporte (state `wallet`, résolu par
              effet — JAMAIS `walletAvail()` dans le rendu : c'est une Promise).
              Carte = repli on-site. */}
          {!PAY_CAPTURE_ONLY&&PAY_PROVIDER==="mollie"&&(()=>{
            const w=wallet||{apple:false,google:false}
            if(!w.apple&&!w.google)return null
            // SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01 : le device peut
            // supporter le wallet, Mollie doit aussi l'accepter. Tant que le profil
            // Mollie LIVE n'active pas Apple/Google Pay (GET /v2/methods), on ne
            // propose pas un bouton qui échouerait. Rollback ?pwhonest=0.
            if(PAY_PROMISE_HONEST&&!MOLLIE_WALLETS_ENABLED)return null
            // Paiement unique (2026-12-08) : le wallet ne paie qu'un pass —
            // sans pass, pas de boutons express (l'ancien repli ?? 799 servait
            // l'entrée abonnement, supprimée).
            if(!passCtxRef.current)return null
            const cents = passCtxRef.current.cents
            const amountStr = (cents/100).toFixed(2) + (PAY_CUR==="usd"?" $":" €")
            // Ordre : device natif en premier
            const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
            const isAndroid = /Android/.test(navigator.userAgent)
            const order = isIOS ? ["apple","google"] : isAndroid ? ["google","apple"] : ["apple","google"]
            return(
              <div style={{marginBottom:14}}>
                {order.includes("apple") && w.apple && (
                  <button type="button" aria-label="Apple Pay" disabled={payBusy} onClick={()=>payWithWallet("applepay")}
                    className="sg-wbtn sg-wbtn-dark"
                    style={{width:"100%",padding:"14px",borderRadius:12,border:"none",background:"#000",color:"#fff",
                      fontFamily:"inherit",fontWeight:600,fontSize:17,cursor:payBusy?"wait":"pointer",opacity:payBusy?.6:1,
                      display:"flex",alignItems:"center",justifyContent:"center",gap:6,marginBottom:w.google?8:0}}>
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M17.564 13.13c-.03-2.79 2.28-4.13 2.38-4.2-1.3-1.9-3.32-2.16-4.04-2.19-1.72-.17-3.36 1.01-4.23 1.01-.87 0-2.21-.99-3.64-.96-1.87.03-3.6 1.09-4.56 2.77-1.95 3.38-.5 8.38 1.39 11.13.93 1.34 2.03 2.85 3.47 2.8 1.39-.06 1.92-.9 3.6-.9 1.67 0 2.15.9 3.62.87 1.5-.03 2.45-1.37 3.36-2.72 1.06-1.56 1.5-3.07 1.52-3.15-.03-.01-2.92-1.12-2.95-4.44zM14.78 4.62c.77-.93 1.29-2.22 1.15-3.51-1.11.04-2.45.74-3.24 1.67-.71.82-1.33 2.14-1.16 3.4 1.24.1 2.51-.63 3.25-1.56z"/></svg>
                    <span>{_t(lang,`Payer ${amountStr} — Face ID / Touch ID`,`Pay ${amountStr} — Face ID / Touch ID`,`Pagar ${amountStr} — Face ID / Touch ID`)}</span>
                  </button>
                )}
                {order.includes("google") && w.google && (
                  <button type="button" aria-label="Google Pay" disabled={payBusy} onClick={()=>payWithWallet("googlepay")}
                    className="sg-wbtn sg-wbtn-light"
                    style={{width:"100%",padding:"13px",borderRadius:12,border:"none",background:"#fff",color:"#3c4043",
                      fontFamily:"inherit",fontWeight:600,fontSize:15.5,cursor:payBusy?"wait":"pointer",opacity:payBusy?.6:1,
                      display:"flex",alignItems:"center",justifyContent:"center",gap:7}}>
                    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
                    <span>{_t(lang,`Payer ${amountStr} — empreinte / code`,`Pay ${amountStr} — fingerprint / PIN`,`Pagar ${amountStr} — huella / PIN`)}</span>
                  </button>
                )}
                <div style={{display:"flex",alignItems:"center",gap:10,marginTop:14}}>
                  <div style={{flex:1,height:1,background:"rgba(255,255,255,.14)"}}/>
                  <span style={{fontSize:14,color:"rgba(255,255,255,.45)"}}>{_t(lang,"ou par carte","or by card","o con tarjeta")}</span>
                  <div style={{flex:1,height:1,background:"rgba(255,255,255,.14)"}}/>
                </div>
                <div style={{fontSize:14,color:"rgba(255,255,255,.35)",marginTop:10,textAlign:"center"}}>{_t(lang,"Après le paiement, tu indiques ton email pour recevoir ton accès.","After payment, enter your email to receive your access.","Después del pago, indica tu email para recibir tu acceso.")}</div>
                <div style={{fontSize:14,color:"rgba(255,199,44,.6)",marginTop:6,textAlign:"center"}}>
                  🔒 {_t(lang,"Paiement sécurisé par Mollie (PCI-DSS Level 1) · ","Payment secured by Mollie (PCI-DSS Level 1) · ","Pago seguro por Mollie (PCI-DSS Level 1) · ")}
                  <a href="/fiabilite/" target="_blank" rel="noopener" style={{color:"#ffc72c",textDecoration:"underline"}}>{_t(lang,"Pourquoi on est transparents","Why we're transparent","Por qué somos transparentes")}</a>
                </div>
                {/* Compare table Gratuit vs Premium — AUDIT HONNÊTETÉ 2026-12-01 (SG-CRO-AHA-002 / TASK-P1-014).
                    AUDIT ADVERSARIAL 2026-12-01 : preuves recâblées sur le code VIVANT
                    (détail des fichiers/lignes dans le Commentaire de définition
                    CompareTable, en tête de fichier) :
                    · « Verdict jour » gratuit = vrai (verdict rendu à tous, aucun gate).
                    · « Prévision 7 jours » gratuit ✗ : J+0 net, J1..J6 floutés
                      (BeachSheetComic Sargasses_PROD.jsx:4757 — PAS BeachSheet.jsx, fichier mort).
                    · « Alerte si ta plage bascule » gratuit ✗ : réservée Premium par le code
                      (send-notifications.cjs:595-597) et AUCUN cron ne la déclenche
                      (retour anticipé l.1025 avant detectChanges l.1031) ⇒ BUG-2026-019 (P0).
                    · « Détail complet de la plage » gratuit ✓ : bouton « Fiche complète → »
                      sans condition premium (ChasseHome.jsx:873-875) — l'ancien ✗ sous-estimait.
                    SUPPRIMÉ car non honnête : « Prévision 3j » (tiers inexistant : le gratuit
                    n'a pas de palier 3j, il a J+0 + jours floutés), « Historique 30j »
                    (aucune vue, export ou API d'historique dans src/ — fonctionnalité
                    inexistante), « Sans pub » (aucune publicité n'est servie dans l'app).
                    Rollback : ?premiumcompare=0 (compareTableOn, module level). */}
                {compareTableOn && <CompareTable lang={lang}/>}
                {/* Email preview accordion */}
                <details style={{marginTop:12,fontSize:14,color:"rgba(255,255,255,.55)"}}>
                  <summary style={{cursor:"pointer",display:"flex",alignItems:"center",gap:6}}>
                    <span style={{fontWeight:600}}>{_t(lang,"📧 À quoi ressemble l'email de confirmation ?","📧 What the confirmation email looks like?","📧 ¿Cómo es el email de confirmación?")}</span>
                  </summary>
                  <div style={{marginTop:10,padding:12,borderRadius:8,background:"rgba(0,0,0,.3)",border:"1px solid rgba(255,199,44,.15)",fontFamily:"monospace",fontSize:14,color:"#eef2f7",lineHeight:1.6}}>
                    <div style={{color:"#ffc72c",marginBottom:6}}>Objet: ✅ {_t(lang,"Votre accès Premium Sargasses est activé","Your Sargasses Premium access is activated","Tu acceso Premium Sargasses está activado")}</div>
                    <div>{_t(lang,"Votre pass expire le","Your pass expires on","Tu pase expira el")} <strong id="sg-email-preview-date"></strong></div>
                    <div style={{marginTop:10}}><a href="#" style={{color:"#ffc72c"}}>{_t(lang,"Ouvrir l'app →","Open app →","Abrir app →")}</a></div>
                  </div>
                </details>
                {/* SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01 : la garantie
                    « Remboursé sous 48h » contredit /remboursement et le modèle pass
                    (garantie retirée le 2026-06-29). Masquée quand la promesse est
                    honnête. Rollback ?pwhonest=0 = affichage précédent exact. */}
                {!PAY_PROMISE_HONEST&&(
                <div style={{marginTop:12,display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"10px 12px",borderRadius:10,background:"rgba(22,101,52,.15)",border:"1px solid rgba(34,197,94,.2)"}}>
                  <span style={{fontSize:16}}>🔁</span>
                  <span style={{fontSize:14,fontWeight:600,color:"#86efac"}}>{_t(lang,"Pas satisfait ? Remboursé sous 48h — sans justification.","Not happy? Refund within 48h — no questions.","¿No convencido? Reembolso en 48h — sin preguntas.")}</span>
                </div>
                )}
              </div>
            )
          })()}
          {/* Mollie Hosted Checkout : email + résumé, puis redirection vers Mollie.
              Ne jamais afficher de champs carte locaux : le checkout Mollie est la
              surface de paiement sécurisée et gère lui-même 3DS / wallets. */}
          {!PAY_CAPTURE_ONLY&&PAY_PROVIDER==="mollie"?(
            <div style={{background:"linear-gradient(180deg,rgba(255,199,44,.07),rgba(255,255,255,.025))",
              borderRadius:16,border:"1px solid rgba(255,199,44,.18)",padding:"14px",
              boxShadow:"0 8px 30px rgba(0,0,0,.22)"}}>
              {/* SARG-PAYWALL-ONE-EMAIL-20261209 : l'email est déjà demandé UNE fois
                  au-dessus (même ref payEmailRef) ; ce second champ était un doublon. */}
              <div style={{display:"flex",alignItems:"flex-start",gap:9,marginTop:12}}>
                <div style={{width:30,height:30,borderRadius:10,display:"grid",placeItems:"center",
                  flexShrink:0,background:"rgba(124,224,176,.10)",color:"#7CE0B0",fontSize:16}}>🔒</div>
                <div style={{fontSize:14,lineHeight:1.45,color:"rgba(255,255,255,.68)"}}>
                  <strong style={{color:"#fff"}}>{_t(lang,"Paiement sécurisé par Mollie","Secure payment by Mollie","Pago seguro con Mollie")}</strong>
                  <div style={{marginTop:2}}>{_t(lang,
                    "Après « Payer », tu seras redirigé vers la page Mollie pour choisir ta carte ou ton moyen de paiement. 3DS est géré automatiquement.",
                    "After “Pay”, you'll be redirected to Mollie to choose your card or payment method. 3DS is handled automatically.",
                    "Después de « Pagar », serás redirigido a Mollie para elegir tu tarjeta o medio de pago. 3DS se gestiona automáticamente.")}</div>
                </div>
              </div>
              <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:12}}>
                {/* SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01 : moyens RÉELS
                    (profil Mollie LIVE = creditcard : VISA/Mastercard/CB), pas des
                    wallets non activés. Rollback ?pwhonest=0 = anciens badges. */}
                {(PAY_PROMISE_HONEST?["VISA","Mastercard","CB"]:["VISA","Mastercard","Apple Pay","Google Pay"]).map(x=><span key={x} style={{fontSize:14,fontWeight:700,
                  padding:"5px 8px",borderRadius:7,background:"rgba(255,255,255,.14)",
                  border:"1px solid rgba(255,255,255,.28)",color:"#fff"}}>{x}</span>)}
              </div>
            </div>
          ):(
            <>
              <input ref={payEmailRef} type="email" inputMode="email" autoComplete="email"
                onBlur={capturePayEmail} onChange={onPayEmailInput}
                defaultValue={typeof localStorage!=="undefined"?(localStorage.getItem("sg_email")||""):""}
                placeholder={_t(lang,"ton@email.com","you@email.com","tu@email.com")}
                aria-label={_t(lang,"E-mail pour le reçu d'accès","Email for access receipt","Email para el recibo de acceso")}
                style={{width:"100%",boxSizing:"border-box",padding:"13px 14px",borderRadius:12,marginBottom:12,
                  fontSize:16,fontFamily:"inherit",outline:"none",
                  border:"1px solid rgba(255,255,255,.18)",background:"#13261F",color:"#e6edf3"}}/>
              {!PAY_CAPTURE_ONLY&&PAY_PROVIDER!=="paypal"&&<div ref={expressDivRef} style={{marginBottom:10}}/>}
              {!PAY_CAPTURE_ONLY&&PAY_PROVIDER!=="paypal"&&<div ref={payDivRef} style={{minHeight:120}}/>}
            </>
          )}
          {!payReady&&payStep&&(
            <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:10,padding:"26px 0"}}>
              <div style={{width:22,height:22,borderRadius:"50%",border:"2.5px solid rgba(255,255,255,.15)",
                borderTopColor:"#FFC72C",animation:"sgSpin .8s linear infinite"}}/>
              <span style={{fontSize:14,color:"rgba(255,255,255,.55)"}}>
                {PAY_CAPTURE_ONLY?_t(lang,"On t'ouvre l'accès…","Opening your access…","Abriendo tu acceso…"):_t(lang,"Paiement sécurisé…","Secure checkout…","Pago seguro…")}
              </span>
              <style>{`@keyframes sgSpin{to{transform:rotate(360deg)}}`}</style>
            </div>
          )}
          {payRedirecting&&(
            <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:10,padding:"20px 0"}}>
              <div style={{width:32,height:32,borderRadius:"50%",border:"3px solid rgba(255,199,44,.3)",
                borderTopColor:"#FFC72C",animation:"sgSpin .8s linear infinite"}}/>
              <span style={{fontSize:14,color:"rgba(255,255,255,.6)",textAlign:"center"}}>
                {_t(lang,"Tu es redirigé vers Mollie…","You are being redirected to Mollie…","Se te redirige a Mollie…")}
              </span>
              <span style={{fontSize:14,color:"rgba(255,255,255,.35)",textAlign:"center"}}>
                {_t(lang,"Ne ferme pas cette page","Do not close this page","No cierres esta página")}
              </span>
              <style>{`@keyframes sgSpin{to{transform:rotate(360deg)}}`}</style>
            </div>
          )}
          {payError&&(
            <div role="alert" style={{display:"flex",alignItems:"flex-start",gap:9,marginTop:12,padding:"11px 13px",
              borderRadius:12,background:"rgba(232,82,42,.12)",borderLeft:"4px solid #E8522A"}}>
              <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" style={{flexShrink:0,marginTop:1,color:"#F4845F"}}>
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
              </svg>
              <div style={{color:"#FFD9CC",fontSize:15,lineHeight:1.4,fontWeight:600}}>{payError}</div>
            </div>
          )}
          {/* Consentement rétractation 14 j — chemin Pass B2C payant uniquement.
              Case NON pré-cochée ; tant qu'elle n'est pas cochée, le bouton payer est
              désactivé. Flag ?consent=0 → case retirée (comportement d'avant). */}
          {consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&(
            <label style={{display:"flex",alignItems:"flex-start",gap:9,marginTop:16,padding:"11px 13px",
              borderRadius:12,background:"#13261F",border:"1px solid rgba(255,255,255,.14)",cursor:"pointer"}}>
              <input type="checkbox" checked={consentOk} onChange={e=>{setConsentOk(e.target.checked);if(e.target.checked)setPayError("")}}
                style={{flexShrink:0,marginTop:2,width:18,height:18,accentColor:"#FFC72C",cursor:"pointer"}}/>
              <span style={{fontSize:14,lineHeight:1.45,color:"rgba(255,255,255,.72)"}}>
                {_t(lang,
                  "J'accepte que ma prévision 7 jours et mes alertes me soient fournies immédiatement, dès mon paiement, et je reconnais qu'en demandant cet accès immédiat je perds mon droit de rétractation de 14 jours une fois l'accès ouvert (art. L221-28 13° du Code de la consommation). En cas de problème, contactez-nous.",
                  "I agree that my 7-day forecast and alerts are provided immediately upon payment, and I acknowledge that by requesting this immediate access I lose my 14-day right of withdrawal once access is opened (art. L221-28 13° French Consumer Code / Directive 2011/83/EU). If anything goes wrong, just email us.",
                  "Acepto que mi previsión de 7 días y mis alertas se me faciliten de inmediato, en cuanto pague, y reconozco que al solicitar este acceso inmediato pierdo mi derecho de desistimiento de 14 días una vez abierto el acceso (art. L221-28 13° del Código de Consumo francés).")}
              </span>
            </label>
          )}
          {/* SARG-PE2027-D5 (2026-12-16) : si l'observation satellite a ≥ 12 h,
              la prévision 7 jours est en pause (même règle que la fiche). On le
              dit AVANT le récap de ce que le pass débloque, avec la copie
              honnête déjà auditée (lcOfferCtaCopy → pausedNote) : l'offre reste
              ouverte, aucune date de retour inventée, aucun prix affiché ici.
              Toujours affichée quand elle s'applique (découplée du récap
              redondant masqué par défaut depuis 2026-12-21). */}
          {!PAY_CAPTURE_ONLY&&PAY_PROVIDER==="mollie"&&_payPauseNote&&(
            <div data-testid="pay-forecast-paused" role="status" style={{marginTop:16,padding:"11px 13px",borderRadius:12,background:"rgba(255,199,44,.08)",border:"1px solid rgba(255,199,44,.25)",fontSize:14,lineHeight:1.45,color:"rgba(255,255,255,.80)"}}>
              <span style={{fontWeight:800,color:"#FFD27A"}}>⏳ </span>{_payPauseNote}
            </div>
          )}
          {/* SARG-CONV-CHECKOUT-20261215-01 : au moment de payer, le contenu du
              paywall est derrière l'overlay ; ce rappel ne réintroduit que des
              promesses AUDITÉES (TASK-P1-014, CompareTable) et la durée RÉELLE du
              pass (passCtxRef) — jamais un prix en dur, un moyen de paiement ou un
              champ. Affichage seul. Masqué par défaut (redondant, 2026-12-21) ;
              ?payrecap=1 le réaffiche. */}
          {PAY_VALUE_RECAP&&!PAY_CAPTURE_ONLY&&PAY_PROVIDER==="mollie"&&passCtxRef.current&&(
            <div data-testid="pay-unlock-recap" style={{marginTop:16,padding:"11px 13px",borderRadius:12,background:"rgba(124,224,176,.08)",border:"1px solid rgba(124,224,176,.22)"}}>
              <div style={{fontSize:14,fontWeight:800,color:"#7CE0B0",marginBottom:6}}>
                {_t(lang,"Ce que ton pass débloque","What your pass unlocks","Lo que abre tu pase")}
              </div>
              <ul style={{margin:0,padding:0,listStyle:"none",display:"flex",flexDirection:"column",gap:4,fontSize:14,lineHeight:1.4,color:"rgba(255,255,255,.78)"}}>
                <li>{"✓ "}{_t(lang,"Prévision 7 jours, plage par plage","7-day forecast, beach by beach","Pronóstico de 7 días, playa por playa")}</li>
                <li>{"✓ "}{_t(lang,"Alerte si ta plage bascule","Alert if your beach flips","Alerta si tu playa cambia")}</li>
                <li>{"✓ "}{_t(lang,`Toutes les plages pendant ${passCtxRef.current.days} jours`,`All beaches for ${passCtxRef.current.days} days`,`Todas las playas durante ${passCtxRef.current.days} días`)}</li>
              </ul>
            </div>
          )}
          {/* SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01 : récap honnête juste
              avant Payer — jours et prix RÉELS lus depuis passCtxRef (fmtPassPrice),
              paiement unique, sans abonnement. Aucun prix en dur. */}
          {PAY_PROMISE_HONEST&&passCtxRef.current&&(
            <div style={{textAlign:"center",marginTop:16,fontSize:14,fontWeight:600,lineHeight:1.45,color:"rgba(255,255,255,.72)"}}>
              {_t(lang,
                `${passCtxRef.current.days} jours · ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"fr")} · paiement unique · sans abonnement`,
                `${passCtxRef.current.days} days · ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"en")} · one-time payment · no subscription`,
                `${passCtxRef.current.days} días · ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"es")} · pago único · sin suscripción`)}
            </div>
          )}
          <button onClick={()=>doSubscribe()} disabled={payBusy||(consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&!consentOk)} className="gbtn sg-paygold"
            style={{width:"100%",padding:15,borderRadius:14,border:"none",marginTop:16,
              cursor:payBusy?"wait":((consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&!consentOk)?"not-allowed":"pointer"),fontFamily:"inherit",fontWeight:800,fontSize:15.5,
              opacity:(payBusy||(consentFlag&&!PAY_CAPTURE_ONLY&&passCtxRef.current&&!consentOk))?.7:1,display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
            {payBusy
              ?_t(lang,"Activation…","Activating…","Activando…")
              :PAY_CAPTURE_ONLY
              ?_t(lang,"Débloquer gratuitement →","Unlock free →","Desbloquear gratis →")
              :passCtxRef.current
              ?_t(lang,`Payer ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"fr")}`,`Pay ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"en")}`,`Pagar ${fmtPassPrice(passCtxRef.current.cents,passCtxRef.current.cur,"es")}`)
              :_t(lang,"Payer","Pay","Pagar")}
          </button>
          <div style={{textAlign:"center",marginTop:12,fontSize:14,color:"rgba(255,255,255,.4)"}}>
            {PAY_CAPTURE_ONLY
              ?_t(lang,"Offert le temps qu'on rouvre · sans carte · juste ton email","On us while we reopen · no card · just your email","Gratis mientras reabrimos · sin tarjeta · solo tu email")
              :_t(lang,"Paiement unique · Sans abonnement · "+PAY_LABEL+" sécurisé","One-time payment · No subscription · Secured by "+PAY_LABEL,"Pago único · Sin suscripción · "+PAY_LABEL+" seguro")}
          </div>
          {/* Consentement contenu numérique (verdict panel 2026-06-29 : disclosure légère
              cadrée « gain », JAMAIS une case bloquante « je renonce »). Porte les 2 volets
              légaux (accès immédiat demandé + rétractation 14 j caduque) ; le consentement
              est porté par l'acte de paiement, tracé en metadata Mollie (create_payment).
              Masquée si ?consent=1 (case explicite dormante affichée) → pas de doublon. */}
          {!consentFlag&&!PAY_CAPTURE_ONLY&&<div style={{textAlign:"center",marginTop:8,fontSize:14,lineHeight:1.45,color:"rgba(255,255,255,.34)"}}>
            {_t(lang,"Accès immédiat : en payant, vous demandez la livraison tout de suite — le droit de rétractation de 14 j ne s'applique plus une fois l'accès ouvert. En cas de problème, écrivez-nous.","Immediate access: by paying, you request delivery right away — the 14-day right of withdrawal no longer applies once access is open. If anything goes wrong, just email us.","Acceso inmediato: al pagar, solicitas la entrega de inmediato — el derecho de desistimiento de 14 días deja de aplicarse una vez abierto el acceso. Si hay algún problema, escríbenos.")}{" "}
            <a href={_legalHref("terms",lang)||undefined} target="_blank" rel="noopener" style={{display:"inline-flex",alignItems:"center",minHeight:44,padding:"0 8px",margin:"-13px 0",verticalAlign:"middle",color:"rgba(255,255,255,.5)",textDecoration:"underline"}}>{_t(lang,"CGV","Terms","Términos")}</a>
          </div>}
          {/* 2026-06-17 — bouton off-site « continuer sur Stripe » RETIRÉ (checkout
              100% on-site). En cas d'échec de montage : bouton Réessayer (recharge
              propre), jamais de redirect off-site. */}
          {payError&&(
          <button onClick={()=>{location.reload()}} style={{background:"none",border:"1px solid rgba(255,255,255,.25)",
            borderRadius:12,color:"rgba(255,255,255,.8)",fontSize:14,fontWeight:600,padding:"11px 14px",minHeight:44,width:"100%",
            cursor:"pointer",fontFamily:"inherit",marginTop:14}}>
            {_t(lang,"↻ Réessayer le paiement sécurisé","↻ Retry secure checkout","↻ Reintentar el pago seguro")}
          </button>
          )}
        </div>
      </div>
    </>
  )
}
class PremiumRenderGuard extends Component {
  constructor(p){super(p);this.state={err:null,retries:0}}
  static getDerivedStateFromError(_err){return{err:true}}
  componentDidCatch(_err,_info){}
  retry(){this.setState((s)=>({err:null,retries:s.retries+1}))}
  render(){
    const{lang,source,maxRetries=1}=this.props
    if(this.state.err){
      return(<PremiumRenderError lang={lang} source={source} retries={this.state.retries} maxRetries={maxRetries} onRetry={()=>this.retry()}/>)
    }
    return this.props.children
  }
}
function PremiumRenderError({lang,source,retries,maxRetries,onRetry}){
  const id="sg-premium-render-err"
  const canRetry=retries<maxRetries
  return(
    <div role="alert" aria-labelledby={id+"-t"} aria-describedby={id+"-d"}
      style={{display:"flex",alignItems:"flex-start",gap:9,marginTop:12,padding:"11px 13px",
        borderRadius:12,background:"rgba(232,82,42,.12)",borderLeft:"4px solid #E8522A"}}>
      <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" style={{flexShrink:0,marginTop:1,color:"#F4845F"}}>
        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
      </svg>
      <div>
        <div id={id+"-t"} style={{color:"#FFD9CC",fontSize:15,lineHeight:1.4,fontWeight:600}}>
          {_t(lang,"Une erreur est survenue dans le paywall premium.","An error occurred in the premium paywall.","Ha ocurrido un error en el muro de pago premium.")}
        </div>
        <div id={id+"-d"} style={{color:"rgba(255,255,255,.7)",fontSize:12.5,lineHeight:1.4,marginTop:3}}>
          {_t(lang,"L'affichage du paywall a échoué. Vous pouvez réessayer une fois, ou rafraîchir la page.","The paywall failed to display. You can retry once, or refresh the page.","La visualización del muro de pago ha fallado. Puedes reintentar una vez, o refrescar la página.")}
        </div>
        {canRetry?(
          <button onClick={onRetry} style={{marginTop:9,background:"none",border:"1px solid rgba(255,255,255,.25)",borderRadius:10,color:"rgba(255,255,255,.8)",fontSize:12.5,fontWeight:600,padding:"9px 13px",minHeight:44,cursor:"pointer",fontFamily:"inherit"}}>
            {_t(lang,"Réessayer","Retry","Reintentar")}
          </button>
        ):null}
        <button onClick={()=>{location.reload()}} style={{marginTop:canRetry?7:0,background:"none",border:"1px solid rgba(255,255,255,.2)",borderRadius:10,color:"rgba(255,255,255,.5)",fontSize:12,fontWeight:500,padding:"7px 11px",minHeight:44,cursor:"pointer",fontFamily:"inherit"}}>
          {_t(lang,"Rafraîchir la page","Refresh page","Actualizar página")}
        </button>
      </div>
    </div>
  )
}
export default PremiumModalBody
