/* EngagementOverlays — overlays conditionnels extraits de Sargasses_PROD.jsx
 * (perf 2026-12-21, split JS eager 180,9 -> 168,1 Ko gzip) : CaptureGateModal
 * + ExitEmailBand + ExitVeilleurCard (intention de sortie / interception
 * forecast), FeedbackWidget (visites >= 3), AlertHub (route /alertes/),
 * InlineEmailCapture + AlertCapture + BeachPhotoScan + ScoreReveal (fiche
 * plage ouverte), FavToast (premier favori) et PushPrimer (après 1re fiche).
 * Aucun n'est rendu au premier paint : ce module est chargé en LAZY
 * (lazyWithRetry) au premier montage conditionnel, hors chemin critique.
 * Code déplacé À L'IDENTIQUE ; helpers/constantes partagés importés depuis
 * Sargasses_PROD.jsx via exports nommés (mêmes singletons, patron
 * PremiumModal #173). InstallPrompt reste EAGER volontairement : son
 * listener beforeinstallprompt/sg:alert_intent doit vivre en permanence.
 * Rollback : git revert du commit (aucun flag, comme l'extraction #173). */
import React,{useState,useEffect,useRef} from "react"
import {
  APPS_SCRIPT_URL, AlertScene, BeachScene, BrandIcon, C, IS_NEW_REGION,
  PAY_CAPTURE_ONLY, PAY_CUR, REGION, SARGASSES_SEASON, ScoreBlob, Veilleur, __REL, _t, g, getLang,
  reliabilityHref, s, sgAlertsOff, submitLead, track, verdictMeta,
} from "./Sargasses_PROD.jsx"
import { formatCents, passEffectiveCents } from "./lib/pricing.js"

/* ═══════════════════════════════════════════════════════════════════════════
   CAPTURE GATE MODAL — bras A/B `capture_gate` (50/50).
   Intercepte openPremium("forecast_*") quand aucun email capturé.
   Pitch : email → rapport matin + prévision J+2-J+7. Après submit → PremiumModal.
   ═══════════════════════════════════════════════════════════════════════════ */
export function CaptureGateModal({lang,onSubmit,onClose,onPay,beach}){
  const[email,setEmail]=useState(()=>{try{return localStorage.getItem("sg_email")||""}catch{return ""}})
  const[sent,setSent]=useState(false)
  const[err,setErr]=useState(false)
  const[busy,setBusy]=useState(false)

  function submit(e){
    e.preventDefault()
    if(!email||!email.includes("@")){setErr(true);return}
    setBusy(true)
    setSent(true)
    onSubmit(email)
  }

  const hasBeach=!!(beach?.name)
  
  return(
    <div style={{position:"fixed",inset:0,zIndex:1055,background:"rgba(2,9,7,.85)",
      display:"flex",alignItems:"center",justifyContent:"center",backdropFilter:"blur(12px)"}}
      role="dialog" aria-modal="true"
      aria-label={hasBeach?_t(lang,`Débloque ${beach.name}`,`Unlock ${beach.name}`,`Desbloquea ${beach.name}`):_t(lang,"Reçois le brief sargasses","Get the sargassum brief","Recibe el informe de sargazo")}
      onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
      <div style={{width:"90%",maxWidth:480,borderRadius:PAY_CAPTURE_ONLY?20:24,
        background:PAY_CAPTURE_ONLY?"#fdf6e3":"rgba(10,23,20,.65)",border:PAY_CAPTURE_ONLY?"3px solid #0d0b14":"1px solid rgba(255,255,255,.08)",
        padding:"40px 24px",boxShadow:PAY_CAPTURE_ONLY?"6px 6px 0 #0d0b14":"0 20px 60px rgba(0,0,0,.6)",forcedColorAdjust:"none",
        display:"flex",flexDirection:"column",alignItems:"center",textAlign:"center"}}>
        
        {!sent?(<>
          <div style={{width:54,height:54,borderRadius:"50%",background:"rgba(95,211,201,.15)",
            display:"flex",alignItems:"center",justifyContent:"center",marginBottom:20}}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#3fd07f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path>
              <polyline points="22,6 12,13 2,6"></polyline>
            </svg>
          </div>
          
          <h2 style={{fontSize:26,fontWeight:800,color:PAY_CAPTURE_ONLY?"#0d0b14":"#fff",lineHeight:1.2,margin:"0 0 12px 0",fontFamily:"Bricolage Grotesque,sans-serif"}}>
            {hasBeach 
              ? _t(lang,`Débloque la météo de ${beach.name} pour demain.`,`Unlock tomorrow's forecast for ${beach.name}.`,`Desbloquea el clima de ${beach.name} para mañana.`)
              : _t(lang,"Reçois le rapport sargasses chaque matin.","Get the sargassum report every morning.","Recibe el informe de sargazo cada mañana.")}
          </h2>
          
          {__REL&&typeof __REL.cleanPct==="number"&&(()=>{
            const reg=__REL.regime==="high"?_t(lang,"saison haute","high season","temporada alta"):_t(lang,"saison calme","calm season","temporada tranquila")
            return <a href={reliabilityHref(lang)} onClick={()=>{try{track("sg_reliability_open",{from:"capture_gate"})}catch(_){}}}
              style={{display:"inline-flex",alignItems:"center",gap:7,margin:"0 0 16px",padding:"7px 13px",borderRadius:999,
                background:"rgba(34,197,94,.12)",border:`1px solid rgba(34,197,94,${PAY_CAPTURE_ONLY?".4":".24"})`,textDecoration:"none",
                fontSize:12,fontWeight:600,color:PAY_CAPTURE_ONLY?"#1B7A4B":"#8FE3B0",cursor:IS_NEW_REGION?"default":"pointer"}}>
              <span aria-hidden="true">✅</span>
              <span>{_t(lang,`${__REL.cleanPct}% de nos prévisions « mer propre » vérifiées · ${reg}`,`${__REL.cleanPct}% of our “clean water” forecasts verified · ${reg}`,`${__REL.cleanPct}% de nuestros pronósticos “agua limpia” verificados · ${reg}`)}{!IS_NEW_REGION&&<span style={{opacity:.65}}>  →</span>}</span>
            </a>
          })()}
          <p style={{fontSize:15,color:PAY_CAPTURE_ONLY?"#4a4636":"rgba(255,255,255,.6)",margin:"0 0 22px 0",lineHeight:1.5}}>
            {onPay
              ?_t(lang,"Reçois le brief par email — gratuit. Ou débloque tout de suite par carte.","Get the brief by email — free. Or unlock everything now by card.","Recibe el informe por email — gratis. O desbloquéalo ya con tarjeta.")
              :_t(lang,"Reçois le brief par email — gratuit, sans carte.","Get the brief by email — free, no card.","Recibe el informe por email — gratis, sin tarjeta.")}
          </p>

          <form onSubmit={submit} style={{width:"100%",position:"relative",marginBottom:16}}>
            <input type="email" inputMode="email" autoComplete="email"
              placeholder={_t(lang,"ton@email.com","your@email.com","tu@email.com")}
              aria-label={_t(lang,"Ton email pour le brief","Your email for the brief","Tu email para el informe")}
              value={email} onChange={e=>{setEmail(e.target.value);setErr(false)}}
              style={{width:"100%",boxSizing:"border-box",padding:"16px 64px 16px 20px",borderRadius:999,
                border:`2px solid ${err?"#E8522A":PAY_CAPTURE_ONLY?"#0d0b14":"rgba(255,255,255,.15)"}`,
                fontSize:16,fontFamily:"inherit",background:PAY_CAPTURE_ONLY?"#fff":"rgba(255,255,255,.05)",
                outline:"none",color:PAY_CAPTURE_ONLY?"#0d0b14":"#fff",transition:"border 0.2s ease"}}/>
            <button type="submit" disabled={busy} className="sg-paygold" style={{
              position:"absolute",right:6,top:6,bottom:6,
              width:44,borderRadius:999,border:PAY_CAPTURE_ONLY?"2px solid #0d0b14":"none",cursor:busy?"wait":"pointer",
              background:PAY_CAPTURE_ONLY?"#ffd23f":"linear-gradient(135deg,#3fd07f,#1A5852)",
              display:"flex",alignItems:"center",justifyContent:"center",
              boxShadow:PAY_CAPTURE_ONLY?"2px 2px 0 #0d0b14":"0 2px 10px rgba(59,167,160,.4)",
              opacity:busy?0.6:1}}>
              {busy?"…":<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#061210" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12"></line>
                <polyline points="12 5 19 12 12 19"></polyline>
              </svg>}
            </button>
          </form>

          <div style={{fontSize:12,color:PAY_CAPTURE_ONLY?"#6b6658":"rgba(255,255,255,.4)",display:"flex",alignItems:"center",gap:6,marginBottom:16}}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
            {_t(lang,"Sans spam. Désinscription en 1 clic.","No spam. 1-click unsubscribe.","Sin spam. Baja en 1 clic.")}
          </div>

          {onPay&&(<>
          <div style={{display:"flex",alignItems:"center",gap:10,width:"100%",margin:"2px 0 14px",color:"rgba(255,255,255,.3)",fontSize:11,fontWeight:700,letterSpacing:".1em"}}>
            <div style={{flex:1,height:1,background:"rgba(255,255,255,.12)"}}/>{_t(lang,"OU","OR","O")}<div style={{flex:1,height:1,background:"rgba(255,255,255,.12)"}}/>
          </div>
          <button type="button" onClick={onPay} className="gbtn" style={{width:"100%",padding:"13px",borderRadius:14,border:"none",cursor:"pointer",fontFamily:"inherit",fontWeight:800,fontSize:14.5,marginBottom:7}}>
            {_t(lang,"Voir les passes — dès 7,99 €","See the passes — from €7.99","Ver los pases — desde 7,99 €")}
          </button>
          <div style={{fontSize:11,color:"rgba(255,255,255,.45)",marginBottom:14,lineHeight:1.35}}>
            {_t(lang,"Alertes + reco du jour + prévision 7 jours · accès immédiat · paiement unique","Alerts + daily pick + 7-day forecast · instant access · one-time payment","Alertas + playa del día + pronóstico 7 días · acceso inmediato · pago único")}
          </div>
          </>)}
          
          <div style={{textAlign:"center", width:"100%"}}>
            <button type="button" onClick={onClose} style={{background:"none",border:"none",cursor:"pointer",
              color:PAY_CAPTURE_ONLY?"#6b6658":"rgba(255,255,255,.3)",fontSize:12,padding:"12px 8px",minHeight:44,fontFamily:"inherit"}}>
              {_t(lang,"Non merci, fermer","No thanks, close","No gracias, cerrar")}
            </button>
          </div>
        </>):(<>
          <div style={{fontSize:48,marginBottom:16}}>✅</div>
          <h3 style={{fontSize:24,color:"#fff",margin:"0 0 10px 0"}}>{_t(lang,"La veille est lancée.","Your watch is on.","La vigilancia empezó.")}</h3>
          <p style={{fontSize:15,color:"rgba(255,255,255,.65)",lineHeight:1.5,margin:"0 0 20px"}}>
            {_t(lang,"On t'envoie le brief sargasses par email — ta meilleure plage, les jours propres, et une alerte si ça se dégrade.","We'll email you the sargassum brief — your best beach, clean days, and an alert if it worsens.","Te enviamos el informe de sargazo por email — tu mejor playa, los días limpios y una alerta si empeora.")}
          </p>
          {onPay&&<button onClick={onPay} style={{background:"none",border:"1px solid rgba(255,255,255,.25)",borderRadius:999,color:"rgba(255,255,255,.8)",fontSize:13,fontWeight:600,padding:"11px 20px",cursor:"pointer",fontFamily:"inherit"}}>
            {_t(lang,"Ou débloque tout maintenant →","Or unlock everything now →","O desbloquéalo todo ahora →")}
          </button>}
        </>)}
      </div>
    </div>
  )
}

// Bande de capture email de SORTIE (A/B exitcap). Data-backed : montre la vraie
// meilleure plage du jour + score (jamais affichée si exitcapPick=null). submitLead
// résilient (sendBeacon). Même langage visuel que le SargaCatch toast (pas d'UI dans l'UI).
export function ExitEmailBand({lang,pick,onClose,trigger="exitcap"}){
  const[email,setEmail]=useState("")
  const[done,setDone]=useState(false)
  const[busy,setBusy]=useState(false)
  const submit=e=>{
    e.preventDefault()
    if(!email||!email.includes("@"))return
    setBusy(true)
    s("sg_email",email)
    submitLead(email,"exit_intent")
    track("sg_exitcap_submit",{trigger,beach_id:pick&&pick.id,score:pick&&pick.score})
    setDone(true)
  }
  return(
    <div style={{pointerEvents:"auto",display:"flex",alignItems:"center",gap:10,
      background:"rgba(10,23,20,.96)",border:"1px solid rgba(255,199,44,.45)",borderRadius:16,
      padding:"11px 14px",maxWidth:400,boxShadow:"0 8px 24px rgba(0,0,0,.5)",
      animation:"slideUp .35s cubic-bezier(.22,1,.36,1)"}}>
      {done?(
        <div style={{flex:1,fontSize:12.5,fontWeight:700,color:C.green,textAlign:"center",padding:"3px 0"}}>
          <span style={{fontSize:18,marginRight:6}}>✅</span>
          {_t(lang,"C'est noté — Le Veilleur t'écrit demain matin : le verdict de ta plage, mesuré au satellite cette nuit.","Done — the Watchman writes tomorrow morning: your beach's verdict, measured by satellite overnight.","Listo — el Vigía te escribe mañana: el veredicto de tu playa, medido por satélite esta noche.")}
        </div>
      ):(<>
        <span style={{width:9,height:9,borderRadius:5,background:C.green,flexShrink:0,boxShadow:"0 0 8px "+C.green,marginTop:3,alignSelf:"flex-start"}}/>
        <form onSubmit={submit} style={{flex:1,display:"flex",flexDirection:"column",gap:7,minWidth:0}}>
          <div style={{fontSize:12.5,color:"#fff",lineHeight:1.3}}>
            <b>{pick&&pick.name}</b>{pick&&pick.score!=null&&<span style={{color:C.green}}> · {pick.score}/100</span>}<br/>
            <span style={{color:"rgba(255,255,255,.65)"}}>{_t(lang,"Reçois la prévision de demain matin par email.","Get tomorrow morning's forecast by email.","Recibe el pronóstico de mañana por email.")}</span>
          </div>
          <div style={{display:"flex",gap:7}}>
            <input type="email" inputMode="email" autoComplete="email" placeholder={_t(lang,"ton@email.com","your@email.com","tu@email.com")}
              aria-label={_t(lang,"Ton email pour la prévision","Your email for the forecast","Tu email para el pronóstico")}
              value={email} onChange={e=>setEmail(e.target.value)}
              style={{flex:1,padding:"9px 12px",borderRadius:10,border:"1px solid rgba(255,255,255,.14)",
                fontSize:16,fontFamily:"inherit",background:"rgba(255,255,255,.07)",outline:"none",minWidth:0,color:"#fff"}}/>
            <button type="submit" disabled={busy} style={{padding:"9px 13px",borderRadius:10,border:"none",cursor:busy?"wait":"pointer",
              background:"linear-gradient(158deg,#FFE47A,#FFC72C,#E89400)",color:C.ink,fontSize:12.5,fontWeight:800,whiteSpace:"nowrap",fontFamily:"inherit",opacity:busy?0.6:1}}>
              {busy?"…":_t(lang,"Recevoir →","Get it →","Recibir →")}
            </button>
          </div>
        </form>
        <button onClick={onClose} aria-label={_t(lang,"Fermer","Close","Cerrar")}
          style={{background:"none",border:"none",color:"rgba(255,255,255,.8)",fontSize:20,lineHeight:1,cursor:"pointer",
            padding:0,alignSelf:"flex-start",width:44,height:44,flexShrink:0}}>×</button>
      </>)}
    </div>
  )
}

// Glyphe canonique du Veilleur (œil-satellite golden-hour, porté de VeilleurHero en JSX) —
// défs préfixées evc* pour éviter toute collision si VeilleurHero est monté.
export function VeilleurGlyph(){
  // BIBLE : boîtier scene-ink, capteur TEAL, balise OR, regard mi-clos vers la MER (bas),
  // jamais l'utilisateur. Faisceau de veille descendant = désigne le CTA. Aucun violet.
  return(
    <svg viewBox="-96 -106 192 184" width="112" height="107" style={{display:"block"}} aria-hidden="true">
      <defs>
        <radialGradient id="evcHalo" cx="50%" cy="44%" r="55%">
          <stop offset="0" stopColor="#1EC8B0" stopOpacity=".55"/><stop offset=".6" stopColor="#009E8E" stopOpacity=".16"/><stop offset="1" stopColor="#009E8E" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id="evcIris" cx="42%" cy="34%" r="74%">
          <stop offset="0" stopColor="#aaffe0"/><stop offset=".5" stopColor="#1EC8B0"/><stop offset="1" stopColor="#0A6F63"/>
        </radialGradient>
        <linearGradient id="evcBeam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFE47A" stopOpacity=".5"/><stop offset="1" stopColor="#FFE47A" stopOpacity="0"/>
        </linearGradient>
      </defs>
      <circle r="84" fill="url(#evcHalo)"/>
      {/* faisceau de veille descendant vers la mer / le CTA */}
      <path d="M-15 30 L15 30 L42 86 L-42 86 Z" fill="url(#evcBeam)"/>
      <g stroke="#0A1714" strokeWidth="6.5" strokeLinejoin="round" strokeLinecap="round">
        {/* panneaux solaires */}
        <rect x="-78" y="-14" width="26" height="34" rx="5" fill="#009E8E" transform="rotate(-10 -65 3)"/>
        <rect x="52" y="-14" width="26" height="34" rx="5" fill="#0A6F63" transform="rotate(10 65 3)"/>
        <line x1="-52" y1="3" x2="-34" y2="3"/><line x1="52" y1="3" x2="34" y2="3"/>
        {/* corps */}
        <ellipse cx="0" cy="2" rx="38" ry="36" fill="#FDFCF7"/>
      </g>
      {/* capteur/lentille teal, tourné vers la mer (regard mi-clos, serein) */}
      <circle cx="0" cy="6" r="19" fill="url(#evcIris)" stroke="#0D0D0D" strokeWidth="5.5"/>
      <path d="M-12 6 a12 10 0 0 1 24 0" fill="none" stroke="#0A1714" strokeWidth="4.5" strokeLinecap="round"/>
      <circle cx="6" cy="2" r="4" fill="#EAFFF8"/>
      {/* antenne + balise OR */}
      <path d="M0 -34 q8 -18 -3 -32" stroke="#0D0D0D" strokeWidth="6" fill="none" strokeLinecap="round"/>
      <circle cx="-3" cy="-70" r="10" fill="#FFC72C" stroke="#0D0D0D" strokeWidth="4"/>
    </svg>
  )
}

// Pop-up d'INTENTION DE SORTIE « Ta semaine est prête » (A/B exit_veilleur, variant).
// Le Veilleur tend au partant son calendrier 7 jours : AUJ+DEM = vraies pastilles de
// statut (preuve), 5 jours verrouillés → l'email les ouvre + brief 7h + alerte J-1.
// Données RÉELLES (forecast = sargData.weekly[sargId].forecast). Cadenas = protège de
// vrais services existants, JAMAIS de fausse rareté. onClose(reason) : "dismiss" = snooze.
export function ExitVeilleurCard({lang,pick,forecast,onClose,trigger="exit"}){
  const[email,setEmail]=useState("")
  const[done,setDone]=useState(false)
  // Swipe down pour fermer (guardInput : ne ferme pas si le champ email est focus).
  const sw=useSwipeClose(()=>onClose&&onClose("dismiss"),{guardInput:true,threshold:70})
  const INK="#0D0D0D"
  // BIBLE : purge pirates — clean #22C55E, modéré #B87A00 (jamais l'or), avoid #E8522A.
  const STC={clean:"#22C55E",moderate:"#B87A00",avoid:"#E8522A"}
  const now=new Date()
  const WD=lang==="en"?["SUN","MON","TUE","WED","THU","FRI","SAT"]:lang==="es"?["DOM","LUN","MAR","MIÉ","JUE","VIE","SÁB"]:["DIM","LUN","MAR","MER","JEU","VEN","SAM"]
  const dayLabel=i=>i===0?_t(lang,"AUJ","TODAY","HOY"):i===1?_t(lang,"DEM","TMRW","MAÑ"):WD[new Date(now.getFullYear(),now.getMonth(),now.getDate()+i).getDay()]
  const dateNum=i=>new Date(now.getFullYear(),now.getMonth(),now.getDate()+i).getDate()
  const statusAt=i=>i===0?((forecast&&forecast[0])||(pick&&pick.status)):(forecast&&forecast[i])||null
  const submit=e=>{
    e.preventDefault()
    if(!email||!email.includes("@"))return
    s("sg_email",email)
    submitLead(email,"exit_intent")
    track("sg_exitcap_submit",{trigger,beach_id:pick&&pick.id,score:pick&&pick.score,variant:"veilleur"})
    setDone(true)
    setTimeout(()=>{try{onClose&&onClose("submitted")}catch(_){}}, 2300)
  }
  const hl={background:"#FFC72C",borderRadius:6,padding:"0 .12em"}
  return(
    <div onClick={e=>{if(e.target===e.currentTarget)onClose&&onClose("dismiss")}}
      style={{position:"fixed",inset:0,zIndex:1098,display:"flex",alignItems:"center",justifyContent:"center",padding:16,
        background:"radial-gradient(135% 105% at 50% 12%, rgba(13,30,28,.42), rgba(13,30,28,.62) 70%)",
        animation:"fadeIn .2s ease both"}}>
      <div style={{position:"relative",width:430,maxWidth:"96%"}}>
        <div aria-hidden="true" style={{position:"absolute",top:-72,left:"50%",transform:"translateX(-50%)",zIndex:0,width:112,pointerEvents:"none"}}>
          <VeilleurGlyph/>
        </div>
        <div ref={sw.ref} onTouchStart={sw.onTouchStart} onTouchMove={sw.onTouchMove} onTouchEnd={sw.onTouchEnd}
          style={{position:"relative",zIndex:1,background:"#FDFCF7",border:"2.6px solid "+INK,borderRadius:20,
          boxShadow:"6px 6px 0 "+INK,padding:"46px 22px 18px",overflow:"hidden",
          animation:"slideUp .38s cubic-bezier(.34,1.56,.64,1) both"}}>
          <div aria-hidden="true" style={{position:"absolute",top:0,left:0,right:0,height:12,background:"linear-gradient(90deg,#155A5A,#C97E3A 55%,#F2B05E)"}}/>
          <div aria-hidden="true" style={{position:"absolute",top:20,left:"50%",transform:"translateX(-50%)",width:42,height:5,borderRadius:3,background:"rgba(13,13,13,.18)"}}/>
          <button onClick={()=>onClose&&onClose("dismiss")} aria-label={_t(lang,"Fermer","Close","Cerrar")}
            style={{position:"absolute",top:14,right:14,width:26,height:26,borderRadius:"50%",border:"2px solid "+INK,background:"#FDFCF7",color:INK,cursor:"pointer",fontSize:15,lineHeight:1,padding:0}}>×</button>
          {done?(
            <div style={{textAlign:"center",padding:"6px 0"}}>
              <div style={{display:"flex",justifyContent:"center",gap:6,marginBottom:13}}>
                {[0,1,2,3,4,5,6].map(i=>(
                  <div key={i} style={{width:30,height:30,borderRadius:8,border:"2px solid "+INK,boxShadow:"2px 2px 0 "+INK,background:STC[statusAt(i)]||"#CFC4A6"}}/>
                ))}
              </div>
              <div style={{fontFamily:"'Anton',sans-serif",fontSize:23,color:INK,textTransform:"uppercase",lineHeight:1,marginBottom:6}}>
                {_t(lang,"C'est verrouillé. Je veille.","Locked in. I'm watching.","Listo. Yo vigilo.")}
              </div>
              <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:7,fontFamily:"'Bricolage Grotesque',sans-serif",fontSize:13.5,color:"#3a2f1a"}}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={STC.clean} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flexShrink:0}}>
                  <circle cx="12" cy="12" r="9" stroke={INK} strokeWidth="2.2"/><path d="M8 12.5l2.5 2.5L16 9.5"/>
                </svg>
                <span>{_t(lang,"Demain 7h, le bon plan arrive.","Tomorrow 7am, your plan lands.","Mañana 7h llega tu plan.")}</span>
              </div>
            </div>
          ):(<>
            <div style={{display:"inline-block",background:INK,color:"#FDFCF7",fontFamily:"'Bricolage Grotesque',sans-serif",fontWeight:700,fontSize:11,letterSpacing:".08em",textTransform:"uppercase",padding:"4px 11px",borderRadius:7,marginBottom:11}}>
              {_t(lang,"Le Veilleur a préparé ta semaine","The Watcher prepped your week","El Vigía preparó tu semana")}
            </div>
            <div style={{fontFamily:"'Anton',sans-serif",color:INK,fontSize:28,lineHeight:.94,letterSpacing:"-.015em",textTransform:"uppercase",marginBottom:13}}>
              {_t(lang,<>Ta <span style={hl}>semaine</span> de plages propres est prête.</>,<>Your <span style={hl}>week</span> of clean beaches is ready.</>,<>Tu <span style={hl}>semana</span> de playas limpias está lista.</>)}
            </div>
            {pick&&pick.score!=null&&(
              <div style={{display:"flex",alignItems:"center",gap:9,background:"#fff",border:"1.6px solid "+INK,borderRadius:11,padding:"8px 11px",marginBottom:13}}>
                <span style={{width:11,height:11,borderRadius:"50%",background:STC[pick.status]||"#9aa0a8",border:"1.5px solid "+INK,flexShrink:0}}/>
                <span style={{flex:1,fontFamily:"'Bricolage Grotesque',sans-serif",fontSize:13,color:"#3a2f1a",lineHeight:1.2,minWidth:0}}>
                  {_t(lang,"La plus propre à la dernière mesure","Cleanest at the last measurement","La más limpia en la última medición")} : <b>{pick.name}</b>
                </span>
                <span style={{fontFamily:"'JetBrains Mono',monospace",fontWeight:700,fontSize:16,color:STC[pick.status]||INK,whiteSpace:"nowrap"}}>{pick.score}<span style={{fontSize:10,color:"#6b6478"}}>/100</span></span>
              </div>
            )}
            <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:5,marginBottom:7}}>
              {[0,1,2,3,4,5,6].map(i=>{
                const unlocked=i<=1
                const c=unlocked?(STC[statusAt(i)]||"#9aa0a8"):"#CFC4A6"
                return(
                  <div key={i} style={{textAlign:"center"}}>
                    <div style={{fontFamily:"'Anton',sans-serif",fontSize:11,color:unlocked?INK:"#9a8f7a",marginBottom:3}}>{dayLabel(i)}</div>
                    <div style={{height:38,borderRadius:9,border:"2px solid "+INK,boxShadow:unlocked?"2px 2px 0 "+INK:"none",background:c,display:"flex",alignItems:"center",justifyContent:"center"}}>
                      {unlocked?<span style={{fontFamily:"'Anton',sans-serif",fontSize:14,color:"#0D0D0D",textShadow:"0 1px 0 rgba(255,255,255,.55)"}}>{dateNum(i)}</span>:<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6b5f3f" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0"/></svg>}
                    </div>
                  </div>
                )
              })}
            </div>
            <div style={{fontFamily:"'Bricolage Grotesque',sans-serif",fontSize:12,color:"#6b6478",marginBottom:12}}>
              {_t(lang,"5 jours déverrouillés par e-mail · confiance affichée honnêtement","5 days unlocked by email · confidence shown honestly","5 días por email · confianza mostrada con honestidad")}
            </div>
            <div style={{fontFamily:"'Bricolage Grotesque',sans-serif",fontSize:14,color:"#3a2f1a",lineHeight:1.35,marginBottom:12}}>
              {_t(lang,<>Demain ce sera peut-être une <b>autre</b> plage. Reçois le bon plan chaque matin à <b style={{...hl,color:"#0D0D0D"}}>7h</b>.</>,<>Tomorrow it may be a <b>different</b> beach. Get the plan every morning at <b style={{...hl,color:"#0D0D0D"}}>7am</b>.</>,<>Mañana quizá sea <b>otra</b> playa. Recibe el plan cada mañana a las <b style={{...hl,color:"#0D0D0D"}}>7h</b>.</>)}
            </div>
            <form onSubmit={submit}>
              <div style={{display:"flex",alignItems:"center",gap:8,background:"#fff",border:"2px solid "+INK,borderRadius:12,padding:"3px 4px 3px 12px",marginBottom:10}}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5A5A5A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flexShrink:0}}>
                  <rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 7l9 6 9-6"/>
                </svg>
                <input type="email" inputMode="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}
                  placeholder={_t(lang,"ton@email.com","your@email.com","tu@email.com")}
                  aria-label={_t(lang,"Ton email pour débloquer la semaine","Your email to unlock the week","Tu email para desbloquear la semana")}
                  style={{flex:1,minWidth:0,border:"none",outline:"none",background:"transparent",fontFamily:"'Bricolage Grotesque',sans-serif",fontSize:16,color:INK,padding:"9px 0"}}/>
              </div>
              <button type="submit" className="sg-paygold" style={{width:"100%",display:"flex",alignItems:"center",justifyContent:"center",gap:8,
                background:"linear-gradient(158deg,#FFE47A,#FFC72C 40%,#E89400)",color:"#1a1300",border:"2.4px solid "+INK,borderRadius:100,
                boxShadow:"5px 5px 0 "+INK,fontFamily:"'Anton',sans-serif",fontSize:17,textTransform:"uppercase",padding:"12px 18px",cursor:"pointer"}}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a1300" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flexShrink:0}}>
                  <rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-1.5"/>
                </svg>
                {_t(lang,"Déverrouille ma semaine","Unlock my week","Desbloquea mi semana")}
              </button>
            </form>
            <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:7,fontFamily:"'Bricolage Grotesque',sans-serif",fontSize:12,color:"#6b6478",marginTop:11}}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#6b6478" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flexShrink:0}}>
                <path d="M12 3a6 6 0 0 0-6 6c0 5-2 6-2 6h16s-2-1-2-6a6 6 0 0 0-6-6z"/><path d="M10 20a2 2 0 0 0 4 0"/>
              </svg>
              <span>{_t(lang,"Alerte la veille · 1 brief/matin à 7h · stop quand tu veux","Day-before alert · 1 brief each morning at 7am · stop anytime","Aviso la víspera · 1 brief cada mañana a las 7h · cancela cuando quieras")}</span>
            </div>
            <div style={{textAlign:"center",marginTop:9}}>
            <button onClick={()=>onClose&&onClose("dismiss")} style={{background:"none",border:"none",fontFamily:"'Bricolage Grotesque',sans-serif",fontSize:12,color:"#9a8f7a",textDecoration:"underline",textUnderlineOffset:2,cursor:"pointer",minHeight:44,padding:"10px 0"}}>
                {_t(lang,"Non merci, je pars sans","No thanks, I'll leave without it","No gracias, me voy sin él")}
              </button>
            </div>
          </>)}
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════════════════
   FEEDBACK WIDGET — appears after 3 visits, once only
   ═══════════════════════════════════════════════════════════════════════════ */
export function FeedbackWidget(){
  const lang=getLang()
  const[visible,setVisible]=useState(false)
  const[step,setStep]=useState(0) // 0=rating, 1=text, 2=done
  const[rating,setRating]=useState(0)
  const[text,setText]=useState("")
  const mountedRef=useRef(true)
  useEffect(()=>()=>{mountedRef.current=false},[]) // garde anti setState-après-unmount

  useEffect(()=>{
    if(g("sg_feedback_done",false))return
    const visits=g("sg_visits",0)+1
    s("sg_visits",visits)
    if(visits<3)return
    const t=setTimeout(()=>{if(mountedRef.current)setVisible(true)},30000) // 30s after 3rd visit
    return ()=>clearTimeout(t) // sinon le timer fire sur un composant démonté
  },[])

  if(!visible)return null

  const submit=()=>{
    track("sg_feedback",{rating,text:text.slice(0,200)})
    const island=IS_NEW_REGION?REGION.id.toUpperCase():window.location.hostname.includes("guadeloupe")?"GP":"MQ"
    try{fetch(APPS_SCRIPT_URL,{
      method:"POST",mode:"no-cors",headers:{"Content-Type":"text/plain"},
      body:JSON.stringify({type:"feedback",rating,text:text.slice(0,500),island,date:new Date().toISOString()})
    }).catch(()=>{})}catch{}
    s("sg_feedback_done",true)
    setStep(2)
    setTimeout(()=>{if(mountedRef.current)setVisible(false)},2000)
  }

  return(
    <div style={{position:"fixed",bottom:"calc(60px + max(12px, env(safe-area-inset-bottom,0px)) + 160px)",left:12,right:12,zIndex:755,
      background:"var(--sg-card,#fff)",borderRadius:18,padding:"16px 18px",
      boxShadow:"0 8px 32px rgba(0,0,0,.15),0 0 0 1px var(--sg-border)",
      animation:"slideUp .4s cubic-bezier(.22,1,.36,1)"}}>
      <button onClick={()=>{setVisible(false);s("sg_feedback_done",true)}} aria-label={_t(lang,"Fermer","Close","Cerrar")}
        style={{position:"absolute",top:4,right:4,background:"none",border:"none",
          color:"var(--sg-mid)",cursor:"pointer",fontSize:16,
          width:44,height:44,display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
      {step===0&&(
        <div>
          <div style={{fontSize:13,fontWeight:700,color:"var(--sg-ink)",marginBottom:10}}>
            {_t(lang,"Cette app t'est utile ?","Is this app useful to you?","¿Te resulta útil esta app?")}
          </div>
          <div style={{display:"flex",gap:6,justifyContent:"center"}}>
            {[1,2,3,4,5].map(n=>(
              <button key={n} onClick={()=>{setRating(n);setStep(1)}}
                style={{width:44,height:44,borderRadius:12,border:"1.5px solid var(--sg-border)",
                  background:rating===n?C.goldBg:"var(--sg-card)",cursor:"pointer",
                  fontSize:18,fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",
                  transition:"all .2s"}}>
                {n<=2?"😕":n===3?"😐":n===4?"🙂":"🤩"}
              </button>
            ))}
          </div>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:12,color:"var(--sg-mid)",marginTop:4,padding:"0 4px"}}>
            <span>{_t(lang,"Pas du tout","Not at all","Para nada")}</span><span>{_t(lang,"Indispensable","Essential","Imprescindible")}</span>
          </div>
        </div>
      )}
      {step===1&&(
        <div>
          <div style={{fontSize:13,fontWeight:700,color:"var(--sg-ink)",marginBottom:8}}>
            {rating>=4?_t(lang,"Super ! Qu'est-ce qui te plait le plus ?","Great! What do you like the most?","¡Genial! ¿Qué es lo que más te gusta?"):_t(lang,"Qu'est-ce qui manque ?","What's missing?","¿Qué falta?")}
          </div>
          <textarea value={text} onChange={e=>setText(e.target.value)}
            placeholder={rating>=4?_t(lang,"Ce que j'utilise le plus...","What I use the most...","Lo que más uso..."):_t(lang,"Ce qui me manque...","What I'm missing...","Lo que me falta...")}
            style={{width:"100%",height:60,borderRadius:10,border:"1.5px solid var(--sg-border)",
              padding:"8px 10px",fontSize:16,fontFamily:"inherit",resize:"none",
              background:"var(--sg-bgD)",color:"var(--sg-ink)"}}/>
          <button onClick={submit} style={{width:"100%",marginTop:8,padding:"10px",
            borderRadius:10,border:"none",cursor:"pointer",fontFamily:"inherit",
            background:"linear-gradient(158deg,#FFE47A,#FFC72C,#E89400)",
            fontSize:13,fontWeight:700,color:C.ink}}>{_t(lang,"Envoyer","Send","Enviar")}</button>
        </div>
      )}
      {step===2&&(
        <div style={{textAlign:"center",padding:"8px 0"}}>
          <span style={{fontSize:24}}>🙏</span>
          <div style={{fontSize:13,fontWeight:600,color:"var(--sg-ink)",marginTop:4}}>{_t(lang,"Merci pour ton retour !","Thanks for your feedback!","¡Gracias por tu opinión!")}</div>
        </div>
      )}
    </div>
  )
}

// AlertHub — /alertes/ page view (hub Premium = le veilleur personnel)
export function AlertHub({lang,island,beach,onPremium,onShowMap,onClose,onEnableAlerts}){
  const [email,setEmail]=useState("")
  const [submitted,setSubmitted]=useState(false)
  const [busy,setBusy]=useState(false)

  // Verify if already subscribed
  const isSubscribed = (() => {
    try {
      return !!localStorage.getItem("sg_email")
    } catch (_) {
      return false
    }
  })()

  const dateLong=new Date().toLocaleDateString(lang==="es"?"es-MX":lang==="en"?"en-US":"fr-FR",{weekday:"long",day:"numeric",month:"long"})
  const beachName = beach ? beach.name : (lang === "en" ? "your beach" : lang === "es" ? "tu playa" : "ta plage")

  const handleSubmit = e => {
    e.preventDefault()
    if (!email || !email.includes("@")) return
    setBusy(true)
    track("sg_email_submit", { source: "alertes" })
    try {
      localStorage.setItem("sg_email", email)
    } catch (_) {}

    const islandCode = IS_NEW_REGION ? REGION.id.toUpperCase() : window.location.hostname.includes("guadeloupe") ? "GP" : "MQ"
    fetch(APPS_SCRIPT_URL, {
      method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ email, island: islandCode, source: "alertes", date: new Date().toISOString() })
    })
    .then(() => {
      setSubmitted(true)
      setBusy(false)
    })
    .catch(() => {
      setSubmitted(true)
      setBusy(false)
    })
    // Alerte activée = intention explicite → chaîner la demande de permission push
    // + le nudge install (grief fondateur 2026-07-02). Rollback ?alertpush=0.
    try{onEnableAlerts&&onEnableAlerts()}catch(_){}
  }

  // Bouton push visible quand la permission n'est pas accordée (inscrit ou pas) :
  // l'email est le filet, le PUSH est la promesse « prévenu le matin même ».
  // Gaté sur ?alertpush=0 comme la chaîne (sinon = clic mort, ensurePushAlerts no-op).
  const pushMissing=(()=>{try{if(/[?&]alertpush=0/.test(window.location.search))return false;return typeof Notification==="undefined"||Notification.permission!=="granted"||sgAlertsOff()}catch(_){return true}})()
  const PushCta=onEnableAlerts&&pushMissing?(
    <button onClick={()=>{try{track("sg_alerts_hub_push_cta",{})}catch(_){};onEnableAlerts()}}
      style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,margin:"12px auto 0",
        background:"#FFC72C",color:"#0D0D0D",border:"none",borderRadius:12,padding:"11px 16px",
        fontSize:13.5,fontWeight:800,cursor:"pointer",fontFamily:"inherit"}}>
      🔔 {_t(lang,"Activer les notifications sur ce téléphone","Turn on notifications on this phone","Activar notificaciones en este teléfono")}
    </button>
  ):null

  useEffect(() => {
    track("sg_alerts_view", { variant: "hub", lang })
  }, [lang])

  return (
    <div style={{minHeight:"100svh",background:"linear-gradient(180deg,#0C1D21 0%,#0B2230 100%)",color:"#fff",position:"relative",padding:"40px 16px 60px",fontFamily:"inherit"}}>
      {/* Croix de fermeture */}
      <button onClick={onClose} aria-label={_t(lang,"Fermer","Close","Cerrar")}
        style={{position:"absolute",top:"calc(12px + env(safe-area-inset-top, 0px))",right:16,zIndex:10,background:"rgba(255,255,255,.07)",border:"1px solid rgba(255,255,255,.12)",color:"rgba(255,255,255,.85)",width:34,height:34,borderRadius:"50%",fontSize:20,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"inherit"}}>
        &times;
      </button>

      <div style={{maxWidth:560,margin:"0 auto",display:"flex",flexDirection:"column",alignItems:"stretch"}}>
        {/* Pli 1 — Promesse + Veilleur */}
        <div style={{textAlign:"center",marginBottom:20,marginTop:20}}>
          <div style={{fontSize:10.5,fontWeight:800,color:"#156a96",letterSpacing:".14em",textTransform:"uppercase",marginBottom:8}}>
            {dateLong} · {_t(lang,"LE VEILLEUR PERSONNEL","YOUR PERSONAL WATCHER","TU VIGÍA PERSONAL")}
          </div>
          {/* SARG-8H-O8 : ce heading était un <h1> — la page en rendait DEUX
              (article SSR « Alertes sargasses… » ou sr-only régional, + ce
              panneau, mesuré /alertes/ FR et /en/ : h1=2 dans les deux états).
              Déclassé en <h2> : le <h1> de la page reste l'article (ouvert) ou
              le sr-only (fermé) — exactement un par page. */}
          <h2 style={{fontFamily:"'Anton',sans-serif",fontWeight:400,fontSize:"clamp(28px,6.5vw,42px)",lineHeight:1.02,letterSpacing:".01em",textTransform:"uppercase",margin:"0 0 16px",color:"#fff"}}>
            {_t(lang,"On surveille ta plage pendant que tu dors.","We watch your beach while you sleep.","Vigilamos tu playa mientras duermes.")}
          </h2>
          <div style={{display:"flex",justifyContent:"center",margin:"12px 0 16px"}}>
            <Veilleur mood="serein" size={64} />
          </div>
          <p style={{fontSize:14,lineHeight:1.4,color:"rgba(255,255,255,.7)",maxWidth:460,margin:"0 auto"}}>
            {_t(lang,`Tu n'ouvres l'app que le jour où l'état de ${beachName} change. Le reste du temps, profite.`,`You only open the app the day ${beachName}'s status changes. The rest of the time, enjoy.`,`Solo abres la aplicación el día que el estado de ${beachName} cambie. El resto del tiempo, disfruta.`)}
          </p>
        </div>

        {/* Pli 2 — AlertScene */}
        <div style={{marginBottom:28,borderRadius:20,overflow:"hidden"}}>
          <AlertScene />
        </div>

        {/* Pli 3 — Capture email */}
        <div style={{background:"linear-gradient(135deg,#0B2230,#142824)",border:"1px solid rgba(255,255,255,.08)",borderRadius:18,padding:"18px 20px",marginBottom:28,position:"relative",overflow:"hidden"}}>
          <div style={{position:"absolute",top:"-50%",left:"-20%",width:"60%",height:"200%",background:"radial-gradient(ellipse, rgba(34,197,94,.06) 0%, transparent 70%)",pointerEvents:"none"}}/>
          <div style={{position:"relative"}}>
            {submitted ? (
              <div style={{textAlign:"center",fontSize:14,fontWeight:600,color:"#1c7fb0"}}>
                <span style={{fontSize:22,display:"block",marginBottom:6}}>✅</span>
                {_t(lang,"C'est fait ! Le verdict du matin arrive dans ta boîte.","You're in! The morning verdict will arrive in your inbox.","¡Listo! El veredicto matutino llegará a tu bandeja.")}
                {PushCta}
              </div>
            ) : isSubscribed ? (
              <div style={{textAlign:"center",fontSize:13.5,fontWeight:600,color:"rgba(255,255,255,.85)"}}>
                <span style={{fontSize:18,marginRight:6}}>✓</span>
                {_t(lang,"Tu es déjà inscrit aux alertes quotidiennes.","You are already subscribed to daily alerts.","Ya estás suscrito a las alertas diarias.")}
                {PushCta}
                <button onClick={() => onPremium("alertes_subscribed")}
                  style={{display:"block",margin:"10px auto 0",background:"none",border:"none",color:"#FFC72C",fontWeight:800,fontSize:13,cursor:"pointer",textDecoration:"underline",fontFamily:"inherit"}}>
                  {_t(lang,"Gérer mes alertes Premium →","Manage my Premium alerts →","Gestionar mis alertas Premium →")}
                </button>
              </div>
            ) : (
              <>
                <div style={{fontSize:10,fontWeight:800,color:"rgba(255,255,255,.4)",textTransform:"uppercase",letterSpacing:".08em",marginBottom:6}}>
                  {_t(lang,"GRATUIT","FREE","GRATIS")}
                </div>
                <div style={{fontSize:14.5,fontWeight:700,color:"#fff",marginBottom:6}}>
                  {_t(lang,`Reçois le verdict du matin sur ${beachName}`,`Get the morning verdict for ${beachName}`,`Recibe el veredicto matutino sobre ${beachName}`)}
                </div>
                <div style={{fontSize:12,color:"rgba(255,255,255,.5)",marginBottom:14,lineHeight:1.4}}>
                  {_t(lang,"Bilan matinal chaque jour + alerte immédiate si le statut change.","Daily morning brief + immediate alert if status changes.","Resumen matinal diario + alerta inmediata si el estado cambia.")}
                </div>
                <form onSubmit={handleSubmit} style={{display:"flex",gap:10,alignItems:"center"}}>
                  <input type="email" inputMode="email" autoComplete="email" required placeholder={_t(lang,"ton@email.com","your@email.com","tu@email.com")}
                    aria-label={_t(lang,"Ton email pour le verdict de cette plage","Your email for this beach verdict","Tu email para el veredicto de esta playa")}
                    value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}
                    style={{flex:1,padding:"12px 14px",borderRadius:12,border:"1px solid rgba(255,255,255,.12)",fontSize:16,fontFamily:"inherit",background:"rgba(255,255,255,.06)",outline:"none",minWidth:0,color:"#fff"}}/>
                  <button type="submit" disabled={busy}
                    style={{background:"#1c7fb0",color:"#06231d",border:"none",borderRadius:12,padding:"12px 18px",fontSize:14.5,fontWeight:800,cursor:"pointer",fontFamily:"inherit",opacity:busy?.7:1}}>
                    {busy ? "..." : _t(lang,"S'inscrire","Subscribe","Suscribirme")}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>

        {/* Pli 4 — Preuve de valeur Premium */}
        <div style={{display:"flex",flexDirection:"column",gap:14,marginBottom:32,padding:"0 4px"}}>
          {[
            ["bell", _t(lang,"Alerte la VEILLE quand les sargasses approchent de ta plage","Alert the DAY BEFORE sargassum approaches your beach","Alerta la VÍSPERA cuando el sargazo se acerque a tu playa")],
            ["brief", _t(lang,"Le brief complet du matin : ta meilleure plage du jour","The morning brief: your best clean beach today","El brief matinal: tu mejor playa limpia hoy")],
            ["cal7", _t(lang,"Les 7 jours de prévisions complets, plage par plage","The 7-day forecast, beach by beach","Los 7 días de pronóstico, playa por playa")]
          ].map(([ic,txt],i)=>(
            <div key={i} style={{display:"flex",alignItems:"flex-start",gap:12,fontSize:13.5,fontWeight:600,color:"rgba(255,255,255,.85)",lineHeight:1.35}}>
              <BrandIcon name={ic} size={20} style={{color:"rgba(255,255,255,.92)",marginTop:1}} />
              <span>{txt}</span>
            </div>
          ))}
        </div>

        {/* Pli 5 — CTA conversion UNIQUE.
            Front alertes (2026-12-22) : baseline 7 j source alertes_landing
            = 23 ouvertures modale -> 0 clic CTA ; le CTA historique
            « Découvrir Premium » ne nommait ni durée ni prix, juste après
            une capture email GRATUITE (pli 3) : le visiteur découvrait le
            prix seulement dans la modale. Le CTA nomme désormais la valeur
            concrète (alertes + prévision 7 jours, lignes auditées pli 4),
            la durée et le prix DÉRIVÉS de src/lib/pricing.js (pass p30 mis
            en avant, devise PAY_CUR) — aucun prix en dur, aucun checkout
            touché, source "alertes" inchangée. Mode capture (régions sans
            caisse) : libellé historique, aucune promesse de prix.
            Rollback : git revert du commit. */}
        <button onClick={() => onPremium("alertes")} className="gbtn" data-testid="alerts-hub-pass-cta"
          style={{display:"block",width:"100%",textAlign:"center",background:"#FFC72C",color:"#0D0D0D",border:"none",cursor:"pointer",fontFamily:"inherit",fontWeight:800,fontSize:16,lineHeight:1.3,padding:"16px 24px",borderRadius:18,boxShadow:"0 8px 28px rgba(255,199,44,.25)",marginBottom:10}}>
          {PAY_CAPTURE_ONLY
            ? _t(lang,"Découvrir Premium","Discover Premium","Descubrir Premium")
            : _t(lang,
                `Alertes + prévision 7 jours — 30 jours, ${formatCents(passEffectiveCents("p30",PAY_CUR),PAY_CUR,lang)} →`,
                `Alerts + 7-day forecast — 30 days, ${formatCents(passEffectiveCents("p30",PAY_CUR),PAY_CUR,lang)} →`,
                `Alertas + pronóstico 7 días — 30 días, ${formatCents(passEffectiveCents("p30",PAY_CUR),PAY_CUR,lang)} →`)}
        </button>
        <div style={{textAlign:"center",fontSize:14,fontWeight:600,lineHeight:1.4,color:"rgba(255,255,255,.68)",marginBottom:36}}>
          {PAY_CAPTURE_ONLY?_t(lang,"Sans carte — juste ton email","No card — just your email","Sin tarjeta — solo tu email"):_t(lang,"Paiement unique — sans abonnement, rien à résilier","One-time payment — no subscription, nothing to cancel","Pago único — sin suscripción, nada que cancelar")}
        </div>

        {/* Pli 6 — Sorties */}
        <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:12,borderTop:"1px solid rgba(255,255,255,.07)",paddingTop:24}}>
          <button onClick={onShowMap}
            style={{background:"none",border:"none",color:"#1c7fb0",fontWeight:700,fontSize:13.5,cursor:"pointer",textDecoration:"underline",fontFamily:"inherit"}}>
            {_t(lang,"Voir l'état des plages maintenant →","See beach status now →","Ver el estado de las playas ahora →")}
          </button>
          {!IS_NEW_REGION&&<a href="/previsions/"
            style={{color:"rgba(255,255,255,.5)",fontWeight:600,fontSize:13,textDecoration:"underline",fontFamily:"inherit"}}>
            {_t(lang,"Comment marchent nos prévisions →","How our forecasts work →","Cómo funcionan nuestros pronósticos →")}
          </a>}
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════════════════
   PUSH PRIMER — contextual soft prompt before OneSignal native dialog.
   Why: ga4-diagnose 2026-04-12 measured opt-in = 23/376 = 6%. Industry best
   practice (OneSignal blog, Urban Airship 2025 report): a contextual soft
   prompt before the native browser dialog lifts opt-in 2-3×. The native
   prompt cannot be re-shown if denied, so we filter the audience first.
   Render rules: top banner, slideDown, dismissible, 7-day cooldown.
   ═══════════════════════════════════════════════════════════════════════════ */
export function PushPrimer({lang,onAccept,onDismiss}){
  return(
    <div style={{
      position:"fixed",top:0,left:0,right:0,zIndex:780,
      paddingTop:"env(safe-area-inset-top, 0px)",
      background:"var(--sg-card,#fff)",
      boxShadow:"0 4px 20px rgba(0,0,0,.12),0 0 0 1px rgba(0,0,0,.04)",
      animation:"sg-threat-slide .4s cubic-bezier(.22,1,.36,1)",
    }}>
      <div style={{
        maxWidth:480,margin:"0 auto",padding:"12px 14px",
        display:"flex",alignItems:"center",gap:10,
      }}>
        <div style={{fontSize:22,flexShrink:0}}>{"\ud83d\udd14"}</div>
        <div style={{flex:1,minWidth:0,fontSize:13,fontWeight:600,
          color:"var(--sg-ink,#0D0D0D)",lineHeight:1.3}}>
          {_t(lang,"Sois pr\u00e9venu si tes plages favorites changent.","Get notified when your favorite beaches change.","Ent\u00e9rate si tus playas favoritas cambian.")}
        </div>
        <button onClick={onAccept} style={{
          background:"#16a34a",color:"#fff",border:"none",
          padding:"9px 14px",borderRadius:10,fontSize:13,fontWeight:700,
          cursor:"pointer",flexShrink:0,whiteSpace:"nowrap",
          minHeight:36,
        }}>
          {_t(lang,"Activer","Activate","Activar")}
        </button>
        <button onClick={onDismiss} aria-label={_t(lang,"Plus tard","Dismiss","Ahora no")}
          style={{
            background:"transparent",border:"none",padding:"8px 4px",
            fontSize:18,color:"var(--sg-mid,#5A5A5A)",cursor:"pointer",
            flexShrink:0,minHeight:36,minWidth:32,
          }}>
          {"\u2715"}
        </button>
      </div>
    </div>
  )
}


export function InlineEmailCapture({lang,beachName,source="inline_beach"}){
  const[email,setEmail]=useState("")
  const[submitted,setSubmitted]=useState(false)
  const[busy,setBusy]=useState(false)
  const[dismissed,setDismissed]=useState(false)
  const tracked=useRef(false)
  // Show from first visit (was visit 2+). Already subscribed → hide définitivement
  // (sg_email_prompt, posé au submit). "Plus tard" → snooze 14j (sg_email_snooze),
  // pas un kill perma. Le garde NE masque PAS quand submitted : sinon l'état succès
  // (timeline em2) ne rendait jamais — handleSubmit pose sg_email_prompt avant le
  // re-render, ce qui court-circuitait la confirmation au tout premier render post-submit.
  if(!submitted&&(dismissed||g("sg_email_prompt",false)||g("sg_email_snooze",0)>Date.now()))return null
  // em1 test: control (loss-frame "know before you go") vs curiosity ("where's the best beach today?")
  const em1V="control"
  // em2 test (capture = levier #1 funnel, mesuré 0,35%) : control vs "progressive" —
  // vend le déblocage de valeur GRATUITE jour après jour (drip réel : confirmation →
  // plages propres J+3 → récap hebdo + alerte). État de succès multi-étapes ("plein de
  // state") qui matérialise la progression. Copy honnête (jamais plus que ce que le drip envoie).
  const em2V="progressive"
  if(!tracked.current){tracked.current=true;track("sg_smart_email_trigger",{visit_count:g("sg_visit_count",0)});track("sg_email_view")}

  const handleSubmit=e=>{
    e.preventDefault()
    if(!email||!email.includes("@"))return
    setBusy(true)
    track("sg_email_submit",{source,variant:em1V})
    s("sg_email",email)
    s("sg_email_prompt",true)
    setSubmitted(true)
    submitLead(email,source)
  }

  if(submitted&&em2V==="progressive"){
    // "Plein de state" : on matérialise la veille gratuite qui se déroule jour après
    // jour. Chaque ligne = un envoi RÉEL du drip (pas de promesse fictive).
    const watch=beachName||_t(lang,"ta plage","your beach","tu playa")
    const steps=[
      {d:_t(lang,"Maintenant","Now","Ahora"), t:_t(lang,`On commence à veiller ${watch}.`,`We start watching ${watch}.`,`Empezamos a vigilar ${watch}.`)},
      {d:_t(lang,"Dans 3 jours","In 3 days","En 3 días"), t:_t(lang,"Les plages propres de la semaine, par email.","This week's clean beaches, by email.","Las playas limpias de la semana, por email.")},
      {d:_t(lang,"Chaque semaine","Every week","Cada semana"), t:_t(lang,"Ton récap + une alerte si ça se dégrade.","Your recap + an alert if it worsens.","Tu resumen + una alerta si empeora.")},
    ]
    return(
      <div style={{margin:"0 0 12px",padding:"16px",borderRadius:16,
        background:"linear-gradient(135deg,#0B2230,#142824)",border:"1px solid rgba(255,199,44,.18)"}}>
        <div style={{fontSize:13.5,fontWeight:800,color:C.green,marginBottom:12,display:"flex",alignItems:"center",gap:7}}>
          <span style={{fontSize:18}}>✅</span>{_t(lang,"La veille est lancée.","Your watch is on.","La vigilancia empezó.")}
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:0}}>
          {steps.map((s,i)=>(
            <div key={i} style={{display:"flex",gap:11,alignItems:"flex-start",paddingBottom:i<steps.length-1?12:0}}>
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",flexShrink:0}}>
                <div style={{width:11,height:11,borderRadius:6,marginTop:2,
                  background:i===0?"linear-gradient(180deg,#FFE47A,#E8A800)":"rgba(255,255,255,.18)"}}/>
                {i<steps.length-1&&<div style={{width:2,flex:1,minHeight:18,background:"rgba(255,255,255,.12)",marginTop:3}}/>}
              </div>
              <div style={{paddingTop:0}}>
                <div style={{fontSize:10.5,fontWeight:800,letterSpacing:".06em",textTransform:"uppercase",color:i===0?"#FFC72C":"rgba(255,255,255,.4)"}}>{s.d}</div>
                <div style={{fontSize:12.5,color:"rgba(255,255,255,.8)",lineHeight:1.4,marginTop:1}}>{s.t}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }
  if(submitted)return(
    <div style={{margin:"0 0 12px",padding:"14px 16px",borderRadius:16,
      background:"linear-gradient(135deg,#0B2230,#142824)",
      textAlign:"center",fontSize:13,fontWeight:600,color:C.green}}>
      <span style={{fontSize:20,display:"block",marginBottom:4}}>✅</span>
      {_t(lang,"C'est fait ! Premier email dans 3 jours.","You're in! First email in 3 days.","¡Listo! Primer email en 3 días.")}
    </div>
  )

  if(em2V==="progressive"){
    const chips=[
      _t(lang,"Auj. : c'est lancé","Today: it's on","Hoy: ya está"),
      _t(lang,"J+3 : plages propres","Day 3: clean beaches","Día 3: playas limpias"),
      _t(lang,"Hebdo : récap + alerte","Weekly: recap + alert","Semanal: resumen + alerta"),
    ]
    return(
      <div style={{margin:"0 0 12px",padding:"15px 16px",borderRadius:16,
        background:"linear-gradient(135deg,#0B2230,#142824)",
        border:"1px solid rgba(255,199,44,.2)",position:"relative",overflow:"hidden"}}>
        <div style={{position:"absolute",top:"-60%",right:"-15%",width:"55%",height:"220%",
          background:"radial-gradient(ellipse,rgba(255,199,44,.08) 0%,transparent 70%)",pointerEvents:"none"}}/>
        <div style={{position:"relative"}}>
          <div style={{fontSize:10,fontWeight:800,color:"#FFC72C",textTransform:"uppercase",letterSpacing:".09em",marginBottom:6}}>
            {_t(lang,"Gratuit · sans carte","Free · no card","Gratis · sin tarjeta")}
          </div>
          <div style={{fontSize:14.5,fontWeight:800,color:"#fff",marginBottom:4,lineHeight:1.25}}>
            {beachName
              ?_t(lang,`Fais veiller ${beachName} pour toi`,`Have ${beachName} watched for you`,`Haz que vigilen ${beachName} por ti`)
              :_t(lang,"Fais veiller ta plage pour toi","Have your beach watched for you","Haz que vigilen tu playa por ti")}
          </div>
          <div style={{fontSize:12,color:"rgba(255,255,255,.55)",marginBottom:11,lineHeight:1.4}}>
            {_t(lang,"La veille démarre tout de suite, et la valeur arrive jour après jour.",
                    "The watch starts now, and value lands day after day.",
                    "La vigilancia empieza ya, y el valor llega día tras día.")}
          </div>
          <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:12}}>
            {chips.map((c,i)=>(
              <span key={i} style={{fontSize:10.5,fontWeight:700,color:"rgba(255,255,255,.75)",
                background:"rgba(255,255,255,.06)",border:"1px solid rgba(255,255,255,.1)",
                borderRadius:8,padding:"4px 9px"}}>{c}</span>
            ))}
          </div>
          <form onSubmit={handleSubmit} style={{display:"flex",gap:8,alignItems:"center"}}>
            <input type="email" inputMode="email" autoComplete="email" placeholder={_t(lang,"ton@email.com","your@email.com","tu@email.com")}
              aria-label={_t(lang,"Ton email pour le brief matinal","Your email for morning brief","Tu email para el informe matinal")}
              value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}
              style={{flex:1,padding:"10px 14px",borderRadius:12,border:"1px solid rgba(255,255,255,.12)",
                fontSize:16,fontFamily:"inherit",background:"rgba(255,255,255,.06)",outline:"none",minWidth:0,color:"#fff",opacity:busy?0.6:1}}/>
            <button type="submit" disabled={busy} style={{padding:"10px 16px",borderRadius:12,border:"none",cursor:busy?"wait":"pointer",
              background:"linear-gradient(158deg,#FFE47A,#FFC72C,#E89400)",color:C.ink,fontSize:13,fontWeight:800,
              whiteSpace:"nowrap",fontFamily:"inherit",boxShadow:"0 2px 12px rgba(232,168,0,.3)",opacity:busy?0.6:1}}>
              {busy?"…":_t(lang,"Commencer →","Start →","Empezar →")}
            </button>
          </form>
        <button onClick={()=>{setDismissed(true);s("sg_email_snooze",Date.now()+12096e5);track("sg_email_dismiss")}} style={{
          display:"block",margin:"8px auto 0",background:"none",border:"none",
          cursor:"pointer",color:"rgba(255,255,255,.3)",fontSize:11,padding:"10px 0",minHeight:44}}>
          {_t(lang,"Plus tard","Not now","Ahora no")}
        </button>
        </div>
      </div>
    )
  }
  return(
    <div style={{margin:"0 0 12px",padding:"14px 16px",borderRadius:16,
      background:"linear-gradient(135deg,#0B2230,#142824)",
      border:"1px solid rgba(255,255,255,.08)",position:"relative",overflow:"hidden"}}>
      {/* Ambient glow */}
      <div style={{position:"absolute",top:"-50%",left:"-20%",width:"60%",height:"200%",
        background:"radial-gradient(ellipse, rgba(34,197,94,.06) 0%, transparent 70%)",pointerEvents:"none"}}/>
      <div style={{position:"relative"}}>
        <div style={{fontSize:10,fontWeight:700,color:"rgba(255,255,255,.4)",
          textTransform:"uppercase",letterSpacing:".08em",marginBottom:6}}>
          {_t(lang,"GRATUIT","FREE","GRATIS")}
        </div>
        <div style={{fontSize:14,fontWeight:700,color:"#fff",marginBottom:4}}>
          {beachName
            ?_t(lang,`Verdict de ${beachName} — chaque matin`,`${beachName} — daily verdict`,`${beachName} — veredicto diario`)
            :em1V==="curiosity"
              ?_t(lang,"Où est la plus belle plage aujourd'hui ?","Where's the cleanest beach today?","¿Dónde está la mejor playa hoy?")
              :SARGASSES_SEASON==="high"
                ?_t(lang,"Les plages changent tous les jours","Beaches are changing fast","Las playas cambian todos los días")
                :_t(lang,"Sois prévenu avant de partir","Know before you go","Entérate antes de salir")}
        </div>
        <div style={{fontSize:12,color:"rgba(255,255,255,.5)",marginBottom:12,lineHeight:1.4}}>
          {em1V==="curiosity"
            ?_t(lang,"On te le dit chaque matin. Gratuit.","We tell you every morning. Free.","Te lo decimos cada mañana. Gratis.")
            :SARGASSES_SEASON==="high"
              ?_t(lang,"Reçois une alerte quand ta plage change de statut. Gratuit.","Get alerted when your beach status changes. Free.","Recibe una alerta cuando tu playa cambie de estado. Gratis.")
              :_t(lang,"Bilan hebdo + alerte si ça change. Gratuit.","Weekly beach status + alerts if things change. Free.","Resumen semanal + alerta si algo cambia. Gratis.")}
        </div>
        <form onSubmit={handleSubmit} style={{display:"flex",gap:8,alignItems:"center"}}>
          <input type="email" inputMode="email" autoComplete="email" placeholder={_t(lang,"ton@email.com","your@email.com","tu@email.com")}
            aria-label={_t(lang,"Ton email pour l'alerte","Your email for alerts","Tu email para alertas")}
            value={email} onChange={e=>setEmail(e.target.value)}
            style={{flex:1,padding:"10px 14px",borderRadius:12,
              border:"1px solid rgba(255,255,255,.12)",
              fontSize:16,fontFamily:"inherit",background:"rgba(255,255,255,.06)",
              outline:"none",minWidth:0,color:"#fff"}}/>
          <button type="submit" style={{
            padding:"10px 18px",borderRadius:12,border:"none",cursor:"pointer",
            background:"linear-gradient(158deg,#FFE47A,#FFC72C,#E89400)",
            color:C.ink,fontSize:13,fontWeight:700,whiteSpace:"nowrap",fontFamily:"inherit",
            boxShadow:"0 2px 12px rgba(232,168,0,.3)"}}>
            {_t(lang,"OK","Go","OK")}
          </button>
        </form>
          <button onClick={()=>{setDismissed(true);s("sg_email_snooze",Date.now()+12096e5);track("sg_email_dismiss")}} style={{
            display:"block",margin:"8px auto 0",background:"none",border:"none",cursor:"pointer",
            color:"rgba(255,255,255,.3)",fontSize:11,padding:"10px 0",minHeight:44}}>
            {_t(lang,"Plus tard","Not now","Ahora no")}
          </button>
      </div>
    </div>
  )
}


/* ═══════════════════════════════════════════════════════════════════════════
   FAV TOAST — brief inline toast when user adds first favorite
   ═══════════════════════════════════════════════════════════════════════════ */
export function FavToast({show,lang,onPremiumClick,isPremium}){
  const[visible,setVisible]=useState(false)
  useEffect(()=>{
    if(!show)return
    setVisible(true)
    const t=setTimeout(()=>setVisible(false),isPremium?3000:5000)
    return()=>clearTimeout(t)
  },[show,isPremium])
  if(!visible)return null
  return(
    <div style={{position:"fixed",bottom:"calc(74px + env(safe-area-inset-bottom, 0px))",left:"50%",transform:"translateX(-50%)",
      zIndex:805,background:"var(--sg-card,#fff)",color:"var(--sg-ink)",
      boxSizing:"border-box",
      padding:isPremium?"10px 18px":"12px 16px",borderRadius:14,
      boxShadow:"0 4px 20px rgba(0,0,0,.12),0 0 0 1px var(--sg-border)",
      display:"flex",alignItems:"center",gap:10,maxWidth:"calc(100vw - 32px)",
      animation:"slideUp .3s cubic-bezier(.22,1,.36,1)"}}>
      <span style={{color:C.green,fontSize:16}}>✓</span>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontSize:13,fontWeight:600,whiteSpace:"nowrap"}}>
          {_t(lang,"Ajouté aux favoris","Added to favorites","Agregada a favoritos")}
        </div>
        {!isPremium&&(
          <div style={{fontSize:11,color:"var(--sg-mid,#5A5A5A)",marginTop:2}}>
            {_t(lang,"Reçois une alerte quand ça change","Get alerts when conditions change","Recibe una alerta cuando cambie")}
          </div>
        )}
      </div>
      {!isPremium&&(
        <button onClick={()=>{track("sg_fav_toast_premium_click");onPremiumClick("fav_toast");setVisible(false)}}
          style={{flexShrink:0,background:C.gold,color:C.ink,border:"none",borderRadius:8,
            padding:"6px 12px",fontSize:11,fontWeight:700,fontFamily:"inherit",cursor:"pointer",
            whiteSpace:"nowrap"}}>
          {_t(lang,"Alertes","Alerts","Alertas")}
        </button>
      )}
    </div>
  )
}

/* ── BEACH PHOTO SCAN — tap la photo → HUD satellite cinématique */
export function BeachPhotoScan({beach,lang}){
  const T3=(fr,en,es)=>lang==="en"?en:lang==="es"?es:fr
  const afai=beach.afai
  const zone=afai==null?"_":afai<0.15?"clean":afai<0.40?"moderate":"avoid"
  const zoneColor={clean:"#16A34A",moderate:"#E07800",avoid:"#E8522A","_":"#4ECDC4"}[zone]
  const lat=beach.lat,lng=beach.lng
  const latStr=lat!=null?`${Math.abs(lat).toFixed(4)}°${lat>=0?"N":"S"}`:null
  const lngStr=lng!=null?`${Math.abs(lng).toFixed(4)}°${lng>=0?"E":"O"}`:null
  return(
    <div style={{position:"absolute",inset:0,background:"rgba(0,6,15,.76)",
      backdropFilter:"blur(2px)",WebkitBackdropFilter:"blur(2px)",
      animation:"sgReveal .22s ease",overflow:"hidden"}}>
      {/* Grid */}
      <svg style={{position:"absolute",inset:0,width:"100%",height:"100%",opacity:.14}} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="bpGrid" x="0" y="0" width="36" height="36" patternUnits="userSpaceOnUse">
            <path d="M 36 0 L 0 0 0 36" fill="none" stroke="#4ECDC4" strokeWidth=".6"/>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#bpGrid)"/>
      </svg>
      {/* Scan line */}
      <div style={{position:"absolute",left:0,right:0,height:2,
        background:"linear-gradient(90deg,transparent,#4ECDC4 20%,#4ECDC4 80%,transparent)",
        boxShadow:"0 0 12px #4ECDC4, 0 0 4px #4ECDC4",
        animation:"beachScanLine 1.6s ease-out forwards"}}/>
      {/* HUD corners */}
      {[[{top:10,left:10},{borderTop:"2px solid #4ECDC4",borderLeft:"2px solid #4ECDC4"}],
        [{top:10,right:10},{borderTop:"2px solid #4ECDC4",borderRight:"2px solid #4ECDC4"}],
        [{bottom:10,left:10},{borderBottom:"2px solid #4ECDC4",borderLeft:"2px solid #4ECDC4"}],
        [{bottom:10,right:10},{borderBottom:"2px solid #4ECDC4",borderRight:"2px solid #4ECDC4"}]
      ].map(([pos,border],i)=>(
        <div key={i} style={{position:"absolute",width:18,height:18,...pos,...border,opacity:.7}}/>
      ))}
      {/* Central data */}
      <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",
        alignItems:"center",justifyContent:"center",gap:9}}>
        <div style={{fontSize:9,fontWeight:800,letterSpacing:".2em",color:"#4ECDC4",opacity:.8,
          animation:"sgReveal .3s ease .45s both"}}>
          {T3("ANALYSE SATELLITE","SATELLITE SCAN","ANÁLISIS SATELITAL")}
        </div>
        <div style={{fontFamily:"'Anton',sans-serif",fontSize:19,color:"#fff",letterSpacing:"-.01em",
          textAlign:"center",padding:"0 24px",lineHeight:1.1,
          animation:"sgReveal .3s ease .6s both"}}>
          {beach.name.toUpperCase()}
        </div>
        {latStr&&lngStr&&(
          <div style={{fontSize:11,color:"rgba(255,255,255,.65)",fontFamily:"monospace",
            background:"rgba(78,205,196,.1)",border:"1px solid rgba(78,205,196,.25)",
            borderRadius:6,padding:"3px 10px",
            animation:"sgReveal .3s ease .75s both"}}>
            {latStr} · {lngStr}
          </div>
        )}
        {afai!=null&&(
          <div style={{display:"flex",alignItems:"center",gap:7,
            animation:"sgReveal .3s ease .9s both"}}>
            <span style={{fontSize:10,color:"rgba(255,255,255,.45)",letterSpacing:".04em"}}>AFAI</span>
            <div style={{width:72,height:4,borderRadius:2,background:"rgba(255,255,255,.12)",overflow:"hidden"}}>
              <div style={{width:`${Math.min(100,afai/0.8*100)}%`,height:"100%",
                background:zoneColor,borderRadius:2,boxShadow:`0 0 6px ${zoneColor}`}}/>
            </div>
            <span style={{fontSize:11,fontWeight:700,color:zoneColor,fontFamily:"monospace"}}>
              {afai.toFixed(3)}
            </span>
          </div>
        )}
        <div style={{fontSize:9,color:"rgba(255,255,255,.3)",letterSpacing:".06em",marginTop:2,
          animation:"sgReveal .3s ease 1.05s both"}}>
          AFAI NOAA/AOML ERDDAP · OBSERVATION DATÉE
        </div>
      </div>
      <div style={{position:"absolute",bottom:12,right:14,fontSize:9,
        color:"rgba(255,255,255,.3)",letterSpacing:".05em",
        animation:"sgReveal .3s ease 1.2s both"}}>
        {T3("toucher pour fermer","tap to close","toca para cerrar")}
      </div>
    </div>
  )
}

/* ── SCORE REVEAL — tap le score pour apprendre d'où il vient */
export function ScoreReveal({beach,lang}){
  const T3=(fr,en,es)=>lang==="en"?en:lang==="es"?es:fr
  const afai=beach.afai||0
  const pct=Math.min(100,afai/0.8*100)
  const zone=afai<0.15?"clean":afai<0.40?"moderate":"avoid"
  const zoneColor={clean:"#16A34A",moderate:"#E07800",avoid:"#E8522A"}[zone]
  return(
    <div style={{animation:"sgReveal .22s ease",background:"var(--sg-bgD,#F7F5EF)",
      borderRadius:14,padding:"14px 16px",marginBottom:14,marginTop:-8,
      border:"1px solid var(--sg-border,rgba(0,0,0,.06))"}}>
      <div style={{fontSize:10,fontWeight:700,color:"var(--sg-mid,#5A5A5A)",
        textTransform:"uppercase",letterSpacing:".07em",marginBottom:10}}>
        {T3("Mesure satellite Copernicus","Copernicus satellite reading","Medición satélite Copernicus")}
      </div>
      {/* AFAI bar */}
      <div style={{marginBottom:10}}>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:12,
          color:"var(--sg-mid,#5A5A5A)",marginBottom:4}}>
          <span>{T3("Propre","Clean","Limpia")} ← AFAI</span>
          <span style={{fontWeight:700,color:zoneColor}}>
            {T3("Mesuré :","Read:","Medido:")} {afai.toFixed(3)}
          </span>
          <span>→ {T3("Alerte","Alert","Alerta")}</span>
        </div>
        <div style={{height:8,borderRadius:99,overflow:"hidden",position:"relative",
          background:"linear-gradient(90deg,#16A34A 0%,#16A34A 18.75%,#E07800 18.75%,#E07800 50%,#E8522A 50%)"}}>
          <div style={{position:"absolute",top:-2,bottom:-2,width:3,borderRadius:2,
            background:"#0B2230",left:`calc(${pct.toFixed(1)}% - 1px)`,
            boxShadow:"0 0 0 2px #fff"}}/>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:9,
          color:"var(--sg-mid,#999)",marginTop:3}}>
          <span>0</span><span>0.15</span><span>0.40</span><span>0.8+</span>
        </div>
      </div>
      {/* Factors */}
      <div style={{display:"flex",flexWrap:"wrap",gap:5,marginBottom:8}}>
        {[
          {l:T3("Sargasses","Sargassum","Sargazo"),w:"40%"},
          {l:T3("Vent","Wind","Viento"),w:"20%"},
          {l:"UV",w:"20%"},
          {l:T3("Mer","Waves","Mar"),w:"20%"},
        ].map(f=>(
          <span key={f.l} style={{fontSize:10,fontWeight:600,padding:"3px 9px",borderRadius:100,
            background:"rgba(0,0,0,.06)",color:"var(--sg-ink,#1A2B26)"}}>
            {f.l} <span style={{opacity:.6}}>{f.w}</span>
          </span>
        ))}
      </div>
      <div style={{fontSize:12,color:"var(--sg-mid,#999)",fontStyle:"italic"}}>
        {T3("Recalculé à chaque observation AFAI datée (NOAA/AOML ERDDAP, cadence quotidienne)","Recalculated with each dated AFAI observation (NOAA/AOML ERDDAP, daily cadence)","Recalculado con cada observación AFAI fechada (NOAA/AOML ERDDAP, cadencia diaria)")}
      </div>
    </div>
  )
}

/* ── Capture click-triggered « 🔔 Être prévenu si ça change » — recherche
   orchestration 2026-06 : déclenchée PAR le clic utilisateur ≈ 54 % CVR vs
   ~3-4 % pour les popups. Sous le verdict de la fiche, non-premium, masquée
   si email déjà capturé. Promesse VRAIE par construction : ces leads entrent
   dans l'email verdict du matin (drip-email.cjs accepte source beach_alert). */
export function AlertCapture({beach,lang}){
  const[open,setOpen]=useState(false)
  const[email,setEmail]=useState("")
  const[done,setDone]=useState(false)
  const[busy,setBusy]=useState(false)
  const[hidden]=useState(()=>{try{return !!localStorage.getItem("sg_email")}catch(_){return false}})
  if(hidden)return null
  const submit=e=>{
    e.preventDefault()
    if(!email||!email.includes("@"))return
    setBusy(true)
    track("sg_email_submit",{source:"beach_alert",beach_id:beach.id})
    try{localStorage.setItem("sg_email",email)}catch(_){}
    const island=IS_NEW_REGION?REGION.id.toUpperCase():window.location.hostname.includes("guadeloupe")?"GP":"MQ"
    try{fetch(APPS_SCRIPT_URL,{
      method:"POST",mode:"no-cors",headers:{"Content-Type":"text/plain"},
      body:JSON.stringify({email,island,source:"beach_alert",beach_id:beach.id,date:new Date().toISOString()})
    }).catch(()=>{})}catch(_){}
    setDone(true)
    // Alerte activée = intention explicite → chaîner permission push + nudge install
    // (listener root sg:alert_email_ok → ensurePushAlerts). Rollback ?alertpush=0.
    try{window.dispatchEvent(new Event("sg:alert_email_ok"))}catch(_){}
  }
  if(done)return(
    <div style={{display:"flex",alignItems:"center",gap:9,background:"rgba(46,204,113,.10)",
      border:"1px solid rgba(46,204,113,.35)",borderRadius:14,padding:"11px 13px",margin:"0 0 14px",
      fontSize:12.5,fontWeight:700,color:"#1F8A4C"}}>
      ✓ {_t(lang,"C'est noté — le verdict du matin arrive dans ta boîte. Désinscription en 1 clic.","Done — the morning verdict lands in your inbox. 1-click unsubscribe.","Listo — el veredicto de la mañana llega a tu correo. Baja en 1 clic.")}
    </div>
  )
  if(!open)return(
    <button onClick={()=>{setOpen(true);track("sg_alert_capture_open",{beach_id:beach.id})}}
      style={{display:"flex",alignItems:"center",gap:10,width:"100%",textAlign:"left",cursor:"pointer",
        background:"var(--sg-soft,rgba(0,0,0,.04))",border:"1px solid var(--sg-line,rgba(0,0,0,.10))",
        borderRadius:14,padding:"11px 13px",margin:"0 0 14px",fontFamily:"inherit"}}>
      <span style={{fontSize:16,flexShrink:0}}>🔔</span>
      <span style={{flex:1,fontSize:12.5,fontWeight:600,color:"var(--sg-ink,#1A2B26)"}}>
        {_t(lang,"Être prévenu si ça change","Get notified if this changes","Avísame si cambia")}
      </span>
      <span aria-hidden style={{fontSize:14,fontWeight:800,color:"var(--sg-dim,#7A8A85)"}}>+</span>
    </button>
  )
  return(
    <form onSubmit={submit} style={{display:"flex",gap:8,margin:"0 0 14px"}}>
      <input type="email" inputMode="email" autoComplete="email" required autoFocus
        placeholder={_t(lang,"Ton email — verdict chaque matin","Your email — verdict every morning","Tu email — veredicto cada mañana")}
        aria-label={_t(lang,"Ton email pour le verdict quotidien","Your email for daily verdict","Tu email para el veredicto diario")}
        value={email} onChange={e=>setEmail(e.target.value)}
        style={{flex:1,minWidth:0,padding:"11px 13px",borderRadius:14,fontSize:16,fontFamily:"inherit",
          border:"1px solid var(--sg-line,rgba(0,0,0,.15))",background:"var(--sg-card,#fff)",color:"var(--sg-ink,#1A2B26)"}}/>
      <button type="submit" disabled={busy} style={{flexShrink:0,background:"#FFC72C",color:"#0D0D0D",border:"none",cursor:busy?"wait":"pointer",
        fontFamily:"inherit",fontWeight:800,fontSize:13,padding:"11px 14px",borderRadius:14,opacity:busy?0.6:1}}>{busy?"…":"OK"}</button>
    </form>
  )
}
