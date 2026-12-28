// AccountSheet ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â« Mon accÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â» : feuille compte unifiÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©e ouverte par l'icÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â´ne personnage du
// Header. Remplace le double-piÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨ge (toast ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©phÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©mÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨re quand premium + window.prompt qui RE-DEMANDE
// l'email ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â  chaque clic). Deux griefs fondateur adressÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©s :
//   1) premium ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ AFFICHE l'email liÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© (localStorage), ne le redemande plus ;
//   2) notifications gÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©rÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©es ICI (lÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â  oÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¹ l'email vit), au lieu d'une cloche Header devenue inerte
//      une fois les alertes accordÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©es.
// Doctrine mobile-first du repo : role=dialog, ÃƒÆ’Ã‚Â¢Ãƒâ€¦Ã¢â‚¬Å“ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â°Ãƒâ€šÃ‚Â¥44px, ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â°chap, tap backdrop, swipe-down
// (useSwipeClose) = 4 voies de sortie ; reduced-motion ; jamais de cul-de-sac (restaurer /
// gÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©rer / contact toujours offerts). CohÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©rence visuelle recopiÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©e de WelcomePoste (INK/PAPER/GOLD,
// card, mascotte Watcher). Flag rollback ?account=0 (gÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©rÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© cÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â´tÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© Sargasses_PROD).
import React, { useEffect, useRef, useState, useCallback } from "react"
import { useSwipeClose } from "./useSwipeClose"
import { derivePremiumStatus, premiumPlanKind } from "./lib/premium-status.mjs"
import { gamifOn, evaluate, unlockedCount, reset } from "./lib/logbook.mjs"

const INK = "#0D0D0D", PAPER = "#FDFCF7", GOLD = "#FFC72C", SUB = "#404040"
const _t = (lang, fr, en, es) => lang === "es" ? es : lang === "en" ? en : fr
const card = { background:PAPER, border:`2.5px solid ${INK}`, boxShadow:`3px 3px 0 ${INK}`, borderRadius:14, padding:"14px 15px" }

// Mascotte Veilleur ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â recopiÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©e VERBATIM de WelcomePoste (autonome, anti-import-circulaire / budget lazy).
function Watcher({ size=40 }){
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{flexShrink:0}}>
      <rect x="6" y="20" width="9" height="8" rx="2" fill="#1A5852" stroke={INK} strokeWidth="1.6"/>
      <rect x="33" y="20" width="9" height="8" rx="2" fill="#1A5852" stroke={INK} strokeWidth="1.6"/>
      <path d="M24 12V6" stroke={GOLD} strokeWidth="2.4" strokeLinecap="round"/>
      <circle cx="24" cy="5" r="2.4" fill={GOLD}/>
      <rect x="14" y="14" width="20" height="22" rx="6" fill="#1A5852" stroke={INK} strokeWidth="1.8"/>
      <rect x="14" y="14" width="20" height="7" rx="6" fill={GOLD}/>
      <circle cx="24" cy="27" r="7.5" fill="#07201e" stroke={INK} strokeWidth="1.4"/>
      <circle cx="24" cy="27" r="4.6" fill="#3fd07f"/>
      <circle cx="22" cy="25.2" r="1.8" fill="#eafbf8"/>
    </svg>
  )
}

const lsGet = (k)=>{ try{ return localStorage.getItem(k) }catch(_){ return null } }

export default function AccountSheet({ lang="fr", isPremium=false, onClose, onEnableNotif, onToggleAlerts, alertsOn, onRestore, onManage, onUpgrade, supportEmail="alerte@sargasses-martinique.com", track }){
  const panelRef = useRef(null), closeRef = useRef(null), reduced = useRef(false)
  const swipe = useSwipeClose(()=>{ tk("sg_account_close",{src:"swipe"}); onClose && onClose() })
  const setPanel = useCallback((el)=>{ panelRef.current=el; swipe.ref.current=el },[swipe])
  const tk = (e,p)=>{ try{ track && track(e,p||{}) }catch(_){} }

  // Carnet du Veilleur ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©tat du toast d'unlock + liste des badges
  const [toastBadge, setToastBadge] = useState(null)
  const [badges, setBadges] = useState([])

  // lsSet local (mirroir de lsGet dÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©jÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â  dÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©fini plus haut)
  const lsSetGamif = (k, v)=>{ try{ window.localStorage.setItem(k, String(v)) }catch(_){} }

  // Toast d'unlock : badge dÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©bloquÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© en temps rÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©el (event dispatchÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© par le ledger)
  useEffect(() => {
    if (!gamifOn()) return
    const onUnlock = (ev) => {
      try { setToastBadge(ev.detail.id) } catch (_) {}
    }
    window.addEventListener("sg_badge_unlock", onUnlock)
    return () => window.removeEventListener("sg_badge_unlock", onUnlock)
  }, [])

  // Auto-masquage du toast aprÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s 4 s
  useEffect(() => {
    if (!toastBadge) return
    const t = setTimeout(() => setToastBadge(null), 4000)
    return () => clearTimeout(t)
  }, [toastBadge])

  // Au montage : calcule les badges, dÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©tecte les nouveaux depuis la derniÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨re vue,
  // ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©met la vue du carnet (sg_gamif_view)
  useEffect(() => {
    if (!gamifOn()) return
    const ev = evaluate()
    setBadges(ev)
    try {
      const seenRaw = lsGet("sg_gamif_seen") || "[]"
      const seen = JSON.parse(seenRaw)
      const nowUnlocked = ev.filter((b) => b.unlocked).map((b) => b.id)
      const fresh = nowUnlocked.find((id) => !Array.isArray(seen) || !seen.includes(id))
      if (fresh) setToastBadge(fresh)
      lsSetGamif("sg_gamif_seen", JSON.stringify(nowUnlocked))
      lsSetGamif("sg_gamif_last_view", String(Date.now()))
      tk("sg_gamif_view", { total: unlockedCount() })
    } catch (_) {}
  }, [])

  // ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â°tat premium dÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©rivÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© du localStorage (source de vÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©ritÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© posÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©e par le flux paiement / restore).
  const email = (lsGet("sg_premium_email") || lsGet("sg_email") || "").trim()
  const prem = derivePremiumStatus({ premium: lsGet("sg_premium"), passEnd: lsGet("sg_premium_pass_end"), trialEnd: lsGet("sg_premium_trial_end") })
  const passEndRaw = prem.passEnd
  const passActive = prem.passActive
  const passExpired = prem.passExpired
  // Un abonnÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© reste abonnÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© mÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âªme avec un pass_end rÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©siduel (bonus parrainage/photo,
  // ancien Pass) : sinon ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â« GÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©rer / rÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©silier ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â» disparaissait et le libellÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© mentait.
  const isRecurring = prem.recurring
  const trialEndRaw = prem.trialEnd
  const onTrial = prem.onTrial
  const fmtDate = (ms)=>{ try{ return new Date(ms).toLocaleDateString(lang==="en"?"en-GB":lang==="es"?"es-ES":"fr-FR",{day:"numeric",month:"long",year:"numeric"}) }catch(_){ return "" } }

  // Permission notifications ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©tat re-checkÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© aprÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s un tap ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â« Activer ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â» (le prompt natif est async).
  const readPerm = ()=>{ try{ return (typeof Notification!=="undefined") ? Notification.permission : "default" }catch(_){ return "default" } }
  const [perm, setPerm] = useState(readPerm)
  const notifOn = perm === "granted"
  const iosBrowser = (()=>{ try{ return /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window.navigator.standalone===true || window.matchMedia("(display-mode: standalone)").matches) }catch(_){ return false } })()

  useEffect(()=>{ try{ reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches }catch(_){} },[])

  // Re-lecture de la permission au retour au premier plan (l'utilisateur accepte le prompt natif hors React).
  useEffect(()=>{
    const sync = ()=>setPerm(readPerm())
    const iv = setInterval(sync, 1200)
    window.addEventListener("focus", sync)
    document.addEventListener("visibilitychange", sync)
    return ()=>{ clearInterval(iv); window.removeEventListener("focus", sync); document.removeEventListener("visibilitychange", sync) }
  },[])

  // a11y : focus ÃƒÆ’Ã‚Â¢Ãƒâ€¦Ã¢â‚¬Å“ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢ ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â  l'ouverture, focus-trap 1 niveau, ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â°chap ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ sortie.
  useEffect(()=>{
    tk("sg_account_view",{ premium:isPremium?1:0, notif:notifOn?1:0 })
    const t = setTimeout(()=>{ try{ closeRef.current && closeRef.current.focus() }catch(_){} }, 30)
    const onKey = (e)=>{
      if(e.key==="Escape"){ e.stopPropagation(); exit("esc"); return }
      if(e.key==="Tab"){
        const root=panelRef.current; if(!root) return
        const f=root.querySelectorAll('button,a[href],input,[tabindex]:not([tabindex="-1"])'); if(!f.length) return
        const first=f[0], last=f[f.length-1]
        if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus() }
        else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener("keydown", onKey, true)
    return ()=>{ clearTimeout(t); document.removeEventListener("keydown", onKey, true) }
  // eslint-disable-next-line
  },[])

  const exit = (src)=>{ tk("sg_account_close",{src}); onClose && onClose() }
  const enableAlerts = ()=>{ tk("sg_account_notif_enable",{}); try{ onEnableNotif && onEnableNotif() }catch(_){}; setTimeout(()=>setPerm(readPerm()), 1600) }

  const h2 = { font:"700 17px/1.2 'Bricolage Grotesque',system-ui,sans-serif", color:INK }
  const subTxt = { font:"500 clamp(14px,3.8vw,15px)/1.5 'Bricolage Grotesque',system-ui,sans-serif", color:SUB }
  const goldBtn = { font:"700 clamp(16px,4.2vw,17px)/1.15 'Bricolage Grotesque',system-ui,sans-serif", color:INK, background:GOLD, border:`2.5px solid ${INK}`, borderRadius:999, padding:"14px 16px", cursor:"pointer", minHeight:52, boxShadow:`3px 3px 0 ${INK}`, width:"100%" }
  const resetBtn = { background:"none", border:`2px solid ${INK}`, color:INK, borderRadius:999, padding:"10px 14px", font:"700 13px/1 'Bricolage Grotesque',system-ui,sans-serif", cursor:"pointer", marginTop:8, width:"100%" }
  const ghostBtn = { ...goldBtn, background:PAPER }
  const okBadge = (label)=>(<span style={{display:"inline-flex",alignItems:"center",gap:5,font:"700 14px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#0a5c26"}}><span aria-hidden="true">ÃƒÆ’Ã‚Â¢Ãƒâ€¦Ã¢â‚¬Å“ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œ</span>{label}</span>)

  const planKind = premiumPlanKind(prem)
  const planLabel = planKind === "trial"
    ? _t(lang,"Essai en cours","Trial active","Prueba activa")
    : planKind === "subscription"
      ? _t(lang,"Abonnement actif","Subscription active","SuscripciÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³n activa")
      : planKind === "pass"
        ? _t(lang,"Pass actif","Pass active","Pase activo")
        : planKind === "pass-expired"
          ? _t(lang,"Pass expirÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©","Pass expired","Pase expirado")
          : _t(lang,"Premium actif","Premium active","Premium activo")

  return (
    <div role="dialog" aria-modal="true" className="sg-onink-scope" data-sg-live="1" aria-label={_t(lang,"Mon accÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s","My access","Mi acceso")}>
      {/* Backdrop ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â 4e voie de sortie (tap hors feuille). */}
      <div onClick={()=>exit("backdrop")} data-sg-live="1" style={{position:"fixed", inset:0, zIndex:1440, background:"rgba(10,11,20,.55)",
        animation: reduced.current ? "none" : "asFade .2s ease both"}}/>
      <div ref={setPanel} onTouchStart={swipe.onTouchStart} onTouchMove={swipe.onTouchMove} onTouchEnd={swipe.onTouchEnd}
        style={{position:"fixed", left:0, right:0, bottom:0, zIndex:1445, maxWidth:560, marginInline:"auto", maxHeight:"92vh", overflowY:"auto", WebkitOverflowScrolling:"touch",
          background:PAPER, color:INK, fontFamily:"'Bricolage Grotesque',system-ui,sans-serif",
          borderTopLeftRadius:20, borderTopRightRadius:20, borderTop:`3px solid ${INK}`, boxShadow:`0 -6px 0 rgba(13,11,20,.12)`,
          padding:`0 0 calc(20px + env(safe-area-inset-bottom))`,
          animation: reduced.current ? "none" : "asUp .26s cubic-bezier(.34,1.4,.5,1) both"}}>
        <style>{`@keyframes asUp{from{transform:translateY(30px);opacity:.5}to{transform:translateY(0);opacity:1}}
          @keyframes asFade{from{opacity:0}to{opacity:1}}
          @media (prefers-reduced-motion: reduce){[data-as]{animation:none!important}}`}</style>

        <div data-as="1">
          {/* Toast d'unlock ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â s'affiche 4 s quand un nouveau sceau est dÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©bloquÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©. */}
          {toastBadge && (
            <div style={{position:"sticky",top:0,zIndex:3,background:GOLD,color:INK,padding:"8px clamp(14px,4.5vw,22px)",font:"700 13px/1.3 'Bricolage Grotesque',system-ui,sans-serif",borderBottom:`2px solid ${INK}`, textAlign:"center"}}>
              {_t(lang,"Nouveau sceau : ","New seal: ","Nuevo sello: ")}<b>{badges.find((b)=>b.id===toastBadge)?.title?.[lang] || toastBadge}</b>
            </div>
          )}
          {/* Grip swipe + HEADER */}
          <div style={{position:"sticky", top:0, zIndex:2, background:PAPER, borderBottom:`2.5px solid ${INK}`, padding:`10px clamp(14px,4.5vw,22px) 11px`}}>
            <div aria-hidden="true" style={{width:44, height:5, borderRadius:999, background:"#d8d0bd", margin:"0 auto 10px"}}/>
            <div style={{display:"flex", alignItems:"center", gap:11}}>
              <Watcher size={38}/>
              <div style={{flex:1, minWidth:0}}>
                <div style={{font:"400 clamp(20px,5.4vw,26px)/1.06 'Anton','Bricolage Grotesque',sans-serif", textTransform:"uppercase"}}>{_t(lang,"Mon accÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s","My access","Mi acceso")}</div>
                <div style={{...subTxt, marginTop:2}}>{_t(lang,"Ton compte, tes alertes.","Your account, your alerts.","Tu cuenta, tus alertas.")}</div>
              </div>
              <button ref={closeRef} onClick={()=>exit("close")} aria-label={_t(lang,"Fermer","Close","Cerrar")}
                style={{flexShrink:0, width:48, height:48, borderRadius:999, border:`2.5px solid ${INK}`, background:PAPER, color:INK, font:"700 17px/1 system-ui", cursor:"pointer", boxShadow:`2px 2px 0 ${INK}`}}>ÃƒÆ’Ã‚Â¢Ãƒâ€¦Ã¢â‚¬Å“ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢</button>
            </div>
          </div>

          <div style={{padding:"14px clamp(14px,4.5vw,22px)", display:"flex", flexDirection:"column", gap:"clamp(11px,2.8vw,13px)", maxWidth:520, margin:"0 auto"}}>

            {/* [A] STATUT + EMAIL */}
            {isPremium ? (
              <div style={{...card, background:"linear-gradient(135deg,#fff6d8,#FDFCF7 60%)", outline:`2px solid ${GOLD}`, outlineOffset:-6}}>
                <div style={{display:"flex", alignItems:"center", gap:8, marginBottom:8}}>
                  <span style={{display:"inline-flex", alignItems:"center", gap:5, font:"700 14px/1 'Bricolage Grotesque',system-ui,sans-serif", letterSpacing:".02em", textTransform:"uppercase", color:INK, background:GOLD, border:`2px solid ${INK}`, borderRadius:6, padding:"4px 8px"}}>ÃƒÆ’Ã‚Â¢Ãƒâ€šÃ‚Â­Ãƒâ€šÃ‚Â {planLabel}</span>
                </div>
                {email ? (
                  <>
                    <div style={{...subTxt, marginBottom:3}}>{_t(lang,"Ton accÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s est liÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â  cet email :","Your access is linked to this email:","Tu acceso estÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡ vinculado a este email:")}</div>
                    <div style={{font:"700 clamp(15px,4.4vw,17px)/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:INK, wordBreak:"break-all"}}>{email}</div>
                  </>
                ) : (
                  <div style={subTxt}>{_t(lang,"Premium actif sur cet appareil. Ajoute ton email pour le retrouver partout.","Premium active on this device. Add your email to keep it everywhere.","Premium activo en este dispositivo. AÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â±ade tu email para conservarlo en todas partes.")}</div>
                )}
                {onTrial && trialEndRaw>Date.now() && <div style={{...subTxt, marginTop:6, color:INK}}>{_t(lang,"Essai gratuit jusqu'au ","Free trial until ","Prueba gratis hasta el ")+fmtDate(trialEndRaw)}</div>}
                {!onTrial && passActive && <div style={{...subTxt, marginTop:6, color:INK}}>{_t(lang,"Actif jusqu'au ","Active until ","Activo hasta el ")+fmtDate(passEndRaw)}</div>}
                {!isRecurring && passExpired && <div style={{...subTxt, marginTop:6, color:"#a3320f"}}>{_t(lang,"Ton Pass a expirÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© le ","Your Pass expired on ","Tu Pase expirÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³ el ")+fmtDate(passEndRaw)+"."}</div>}

                <div style={{display:"flex", flexWrap:"wrap", gap:8, marginTop:12}}>
                  {isRecurring && onManage && (
                    <button onClick={()=>{ tk("sg_account_manage",{}); onManage() }} style={{...ghostBtn, width:"auto", flex:"1 1 auto"}}>{_t(lang,"GÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©rer / rÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©silier","Manage / cancel","Gestionar / cancelar")}</button>
                  )}
                  {onRestore && (
                    <button onClick={()=>{ tk("sg_account_restore",{ctx:"premium"}); onRestore() }} style={{background:"none", border:"none", padding:"12px 4px", minHeight:48, font:"700 14px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:INK, textDecoration:"underline", cursor:"pointer", flex:"1 1 auto"}}>{_t(lang,"Ce n'est pas toi ? Restaurer un autre accÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s","Not you? Restore another access","ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¿No eres tÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âº? Restaurar otro acceso")}</button>
                  )}
                </div>
              </div>
            ) : (
              <div style={card}>
                <div style={h2}>{_t(lang,"DÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©jÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â  payÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© ?","Already paid?","ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¿Ya pagaste?")}</div>
                <div style={{...subTxt, margin:"6px 0 11px"}}>{_t(lang,"Retrouve ton Pass sur cet appareil avec l'email de ton paiement.","Restore your Pass on this device with your payment email.","Recupera tu Pase en este dispositivo con el email de tu pago.")}</div>
                {passExpired && <div style={{...subTxt, color:"#a3320f", marginBottom:11}}>{_t(lang,"Ton dernier Pass a expirÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© le ","Your last Pass expired on ","Tu ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âºltimo Pase expirÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³ el ")+fmtDate(passEndRaw)+". "}{_t(lang,"Un accÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s plus rÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©cent ? Retrouve-le avec ton email.","Newer access? Restore it with your email.","ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¿Acceso mÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡s reciente? RecupÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©ralo con tu email.")}</div>}
                {onRestore && <button onClick={()=>{ tk("sg_account_restore",{ctx:"free"}); onRestore() }} style={goldBtn}>{_t(lang,"Retrouver mon accÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s","Restore my access","Recuperar mi acceso")}</button>}
                {onUpgrade && (
                  <button onClick={()=>{ tk("sg_account_upgrade",{}); onUpgrade() }} style={{background:"none", border:"none", padding:"12px 4px", minHeight:48, font:"700 14px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:INK, textDecoration:"underline", cursor:"pointer"}}>{_t(lang,"Pas encore de Pass ? Le dÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©couvrir ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢","No Pass yet? Discover it ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢","ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¿Sin Pase aÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âºn? DescÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âºbrelo ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢")}</button>
                )}
              </div>
            )}

            {/* [B] NOTIFICATIONS ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â interrupteur ON/OFF ICI (lÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â  oÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¹ vit l'email). */}
            {(()=>{
              const on = (alertsOn!=null) ? !!alertsOn : notifOn
              const doToggle = ()=>{ if(onToggleAlerts){ onToggleAlerts() } else if(onEnableNotif){ enableAlerts() } }
              return (
            <div style={card}>
              <div style={{display:"flex", alignItems:"baseline", justifyContent:"space-between", gap:8}}>
                <span style={h2}>{_t(lang,"Alertes sargasses","Sargassum alerts","Alertas de sargazo")}</span>
                {on && okBadge(_t(lang,"activÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©es","on","activadas"))}
              </div>
              <div style={{...subTxt, margin:"6px 0 11px"}}>{_t(lang,"Une alerte le matin oÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¹ ta plage tourne ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â jamais pour rien. En saison calme, on ne te ping pas.","One alert the morning your beach turns ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â never for nothing. In calm season we won't ping you.","Una alerta la maÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â±ana en que tu playa cambia ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â nunca por nada. En temporada calma no te molestamos.")}</div>
              {on ? (
                <>
                  <div style={{...subTxt, color:INK, marginBottom:10}}>{_t(lang,"Le Veilleur t'ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©crit chaque matin ÃƒÆ’Ã‚Â°Ãƒâ€¦Ã‚Â¸ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â€šÂ¬Ã‚Â","Le Veilleur writes you each morning ÃƒÆ’Ã‚Â°Ãƒâ€¦Ã‚Â¸ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â€šÂ¬Ã‚Â","El VigÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­a te escribe cada maÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â±ana ÃƒÆ’Ã‚Â°Ãƒâ€¦Ã‚Â¸ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â€šÂ¬Ã‚Â")}</div>
                  <button onClick={doToggle} style={ghostBtn}>{_t(lang,"DÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©sactiver les alertes","Turn off alerts","Desactivar alertas")}</button>
                </>
              ) : perm==="denied" ? (
                <div style={{...subTxt, color:INK}}>{_t(lang,"Notifications bloquÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©es. RÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©active-les dans les rÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©glages de ton tÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©lÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©phone/navigateur.","Notifications blocked. Re-enable them in your phone/browser settings.","Notificaciones bloqueadas. ReactÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­valas en los ajustes de tu telÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©fono/navegador.")}</div>
              ) : iosBrowser ? (
                <div style={{...subTxt, color:INK}}>{_t(lang,"Sur iPhone : Partager ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â« Sur l'ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©cran d'accueil ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â», puis reviens activer les alertes.","On iPhone: Share ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ 'Add to Home Screen', then come back to enable alerts.","En iPhone: Compartir ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ 'A pantalla de inicio', luego vuelve a activar las alertas.")}</div>
              ) : (
                <button onClick={doToggle} style={ghostBtn}>{_t(lang,"Activer les alertes","Enable alerts","Activar alertas")}</button>
              )}
            </div>
              )
            })()}

            {/* [C] CONTACT ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â jamais de cul-de-sac */}
            <div style={{...card, background:PAPER, borderStyle:"dashed"}}>
              <div style={{...subTxt, color:"#404040"}}>{_t(lang,"Un souci d'accÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¨s ou de paiement ?","Access or payment issue?","ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¿Problema de acceso o pago?")}</div>
              <a href={`mailto:${supportEmail}`} onClick={()=>tk("sg_account_contact",{})}
                style={{display:"inline-flex", alignItems:"center", minHeight:48, marginTop:2, font:"800 14px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:INK, textDecoration:"underline"}}>{supportEmail}</a>
            </div>

            {/* [D] CARNET DU VEILLEUR ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â gamification honnÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âªte, rÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©versible ?gamif=0 */}
            {gamifOn() && (
              <div style={card}>
                <div style={{display:"flex", alignItems:"baseline", justifyContent:"space-between", gap:8}}>
                  <span style={h2}>{_t(lang,"Carnet du Veilleur","Watcher's Logbook","Cuaderno del VigÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­a")}</span>
                  <span style={{font:"700 14px/1 'Bricolage Grotesque'",color:INK,background:GOLD,border:`2px solid ${INK}`, borderRadius:6,padding:"4px 8px"}}>{unlockedCount()} {_t(lang,"sceau","seal","sello")}</span>
                </div>
                <div style={{...subTxt, margin:"6px 0 10px"}}>
                  {_t(lang,"Tes marques symboliques, gagnÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©es en suivant la mer. Aucune monnaie, aucun achat.","Your symbolic marks, earned by watching the sea. No currency, no purchase.","Tus marcas simbÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³licas, ganadas siguiendo el mar. Sin moneda, sin compra.")}
                </div>
                <div style={{display:"flex", flexDirection:"column", gap:7}}>
                  {badges.map((b) => (
                    <div key={b.id} style={{display:"flex", alignItems:"center", gap:10, padding:"7px 4px", borderBottom:`1px solid rgba(13,11,20,.12)`}}>
                      <span style={{fontSize:22, opacity:b.unlocked?1:.4}}>{b.unlocked?"ÃƒÆ’Ã‚Â°Ãƒâ€¦Ã‚Â¸Ãƒâ€šÃ‚ÂÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦":"ÃƒÆ’Ã‚Â¢Ãƒâ€¦Ã‚Â¡Ãƒâ€šÃ‚Âª"}</span>
                      <div style={{flex:1, minWidth:0}}>
                        <div style={{font:"700 13.5px/1.2 'Bricolage Grotesque'",color:INK}}>{_t(lang,b.title.fr,b.title.en,b.title.es)}</div>
                        <div style={{font:"500 12px/1.3 system-ui",color:SUB,marginTop:2}}>{b.why}</div>
                      </div>
                      <span style={{font:"700 12px/1 system-ui",color:b.unlocked?"#0a5c26":SUB}}>{Math.round(b.progress*100)}%</span>
                    </div>
                  ))}
                  {badges.length===0 && <div style={{...subTxt, color:SUB}}>{_t(lang,"Aucun badge pour l'instant. Suis des plages, consulte des verdicts, reviens.","No badges yet. Follow beaches, check verdicts, come back.","AÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âºn no hay insignias. Sigue playas, consulta veredictos, regresa.")}</div>}
                </div>
                <button onClick={()=>{ reset(); tk("sg_gamif_reset",{}) }} style={resetBtn}>{_t(lang,"Remettre mon carnet ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â  zÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©ro","Reset my logbook","Restablecer mi cuaderno")}</button>
              </div>
            )}

            {/* PIED honnÃƒÆ’Ã†â€™Ãƒâ€šÃ‚ÂªtetÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© */}
            <div style={{textAlign:"center", padding:"2px 4px 0"}}>
              <div style={{font:"600 12px/1.45 'Bricolage Grotesque',system-ui,sans-serif", color:"#404040"}}>{_t(lang,"Il regarde la mer, jamais tes vacances.","He watches the sea, never your holiday.","Mira el mar, nunca tus vacaciones.")}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
