// SargaChat.jsx — assistant guidé « Le Veilleur » (overlay chat), extrait du monolithe
// pour alléger le bundle eager. Overlay hors first-paint (showChat, ouvert au clic).
// Helpers partagés importés via exports nommés du monolithe — zéro duplication.
// v2: Support input texte libre + keyword matching + frustration context
import React,{useState,useEffect,useRef,useMemo}from"react"
import{_t,track,BEACH_TO_SARG,IS_NEW_REGION,PAY_CAPTURE_ONLY,Veilleur,g,s}from"./Sargasses_PROD.jsx"
import{isSatelliteFresh12h,isSatelliteShowable36h,satelliteAgeHours}from"./lib/format-freshness.mjs"
import{isValidLeadEmail,normalizeLeadEmail}from"./lib/lead-email.mjs"
export default function SargaChat({lang,allBeaches,island,sargData,onOpenBeach,onPremium,onClose,frustrationContext,onLead}){
  const t=(fr,en,es)=>_t(lang,fr,en,es)
  // Honnêteté fraîcheur (contrat produit 12h) : seule l'observation satellite
  // (erddapTimestamp) prouve la fraîcheur — updatedAt seul ne prouve jamais rien.
  const dataFresh12h=sargData?.source==="erddap-live"&&sargData?.stale===false&&isSatelliteFresh12h(sargData)
  const dataShowable=sargData?.source==="erddap-live"&&sargData?.stale===false&&isSatelliteShowable36h(sargData)
  const satAgeH=satelliteAgeHours(sargData)
  const datedPrefix=dataShowable&&!dataFresh12h?t(`Verdict daté (mesure il y a ${Math.round(satAgeH)} h, pas en direct) : `,`Dated verdict (reading ${Math.round(satAgeH)}h ago, not live): `,`Veredicto fechado (medición hace ${Math.round(satAgeH)} h, no en directo): `):""
  const helloToday=t(
    "Salut ! Je réponds avec les données satellite du jour — rien d'inventé. Tu veux savoir quoi ?",
    "Hi! I answer with today's satellite data — nothing made up. What do you want to know?",
    "¡Hola! Respondo con los datos satelitales de hoy — nada inventado. ¿Qué quieres saber?")
  const helloLatest=t(
    "Salut ! Je réponds avec les dernières données satellite — rien d'inventé. Tu veux savoir quoi ?",
    "Hi! I answer with the latest satellite data — nothing made up. What do you want to know?",
    "¡Hola! Respondo con los últimos datos satelitales — nada inventado. ¿Qué quieres saber?")
  const helloText=dataFresh12h?helloToday:helloLatest
  const cands=useMemo(()=>(allBeaches||[]).filter(b=>(IS_NEW_REGION||b.island===island)&&b.status),[allBeaches,island])
  const cleans=useMemo(()=>cands.filter(b=>b.status==="clean").sort((a,b)=>(b.score||0)-(a.score||0)),[cands])
  const rootChips=[
    {k:"where",label:t("🏖 Où aller aujourd'hui ?","🏖 Where should I go today?","🏖 ¿Adónde voy hoy?")},
    {k:"tomorrow",label:t("📅 Et demain, ça tient ?","📅 Will it hold tomorrow?","📅 ¿Y mañana?")},
    {k:"premium",label:t("⭐ C'est quoi Premium ?","⭐ What's Premium?","⭐ ¿Qué es Premium?")},
    {k:"trust",label:t("🛰 C'est fiable ?","🛰 Is it reliable?","🛰 ¿Es confiable?")},
  ]
  const hello={who:"bot",text:helloText,chips:rootChips}
  const [msgs, setMsgs] = useState(() => {
    // Personalize opening based on frustration context
    if (frustrationContext) {
      track("sg_chat_auto_opened", { type: frustrationContext.type })
      
      let contextMessage = ""
      if (frustrationContext.type === "rage-click") {
        contextMessage = t(
          "Je vois que tu cherches quelque chose — je peux t'aider ?",
          "I see you're looking for something — can I help?",
          "Veo que buscas algo — ¿puedo ayudarte?"
        )
      } else if (frustrationContext.type === "scroll-frenzy") {
        contextMessage = t(
          "Tu cherches une info en particulier ? Je suis là pour t'aider.",
          "Looking for specific info? I'm here to help.",
          "¿Buscas información específica? Estoy aquí para ayudarte."
        )
      } else if (frustrationContext.type === "hesitation") {
        contextMessage = dataFresh12h ? t(
          "Une question ? Je réponds avec les données satellite du jour.",
          "Got a question? I answer with today's satellite data.",
          "¿Tienes una pregunta? Respondo con los datos satelitales de hoy."
        ) : t(
          "Une question ? Je réponds avec les dernières données satellite.",
          "Got a question? I answer with the latest satellite data.",
          "¿Tienes una pregunta? Respondo con los últimos datos satelitales."
        )
      } else {
        contextMessage = t(
          "Je vois que tu cherches — comment je peux t'aider ?",
          "I see you're searching — how can I help?",
          "Veo que buscas — ¿cómo puedo ayudarte?"
        )
      }
      
      return [{
        who: "bot",
        text: contextMessage,
        chips: rootChips
      }]
    }
    
    // Default hello message
    return [hello]
  })
  const[typing,setTyping]=useState(false)
  const bodyRef=useRef(null)
  useEffect(()=>{if(bodyRef.current)bodyRef.current.scrollTop=bodyRef.current.scrollHeight},[msgs,typing])
  const answer=k=>{
    if(k==="where"){
      if(!dataShowable)return{text:t(
        "Je ne peux pas recommander une plage pour aujourd'hui : la dernière observation satellite n'est pas assez récente ou vérifiée. Vérifie l'heure de la mesure avant de te déplacer.",
        "I can't recommend a beach for today: the latest satellite observation is not recent or verified enough. Check its timestamp before travelling.",
        "No puedo recomendar una playa para hoy: la última observación satelital no es lo bastante reciente o verificada. Comprueba su hora antes de desplazarte."
      ),chips:[{k:"root",label:t("← Autre question","← Another question","← Otra pregunta")}]}
      if(cleans.length){
        const top=cleans.slice(0,3)
        return{text:datedPrefix+t(
          `À la dernière mesure, ${cleans.length} plage${cleans.length>1?"s":""} propre${cleans.length>1?"s":""}. Mon top : ${top.map(b=>`${b.name}${b.score!=null?` (${b.score}/100)`:""}`).join(", ")}.`,
          `${cleans.length} clean beach${cleans.length>1?"es":""} today. My top picks: ${top.map(b=>`${b.name}${b.score!=null?` (${b.score}/100)`:""}`).join(", ")}.`,
          `Hoy hay ${cleans.length} playa${cleans.length>1?"s":""} limpia${cleans.length>1?"s":""}. Mi top: ${top.map(b=>`${b.name}${b.score!=null?` (${b.score}/100)`:""}`).join(", ")}.`),
          chips:[{k:"open:"+top[0].id,label:t("Ouvrir "+top[0].name+" →","Open "+top[0].name+" →","Abrir "+top[0].name+" →")},{k:"root",label:t("← Autre question","← Another question","← Otra pregunta")}]}
      }
      const best=[...cands].sort((a,b)=>(b.score||0)-(a.score||0))[0]
      return{text:datedPrefix+t(
        "Aucune plage 100% propre à la dernière mesure — journée compliquée. La moins touchée reste "+(best?best.name:"…")+".",
        "No fully clean beach today — rough day. The least affected is "+(best?best.name:"…")+".",
        "Ninguna playa 100% limpia hoy — día difícil. La menos afectada es "+(best?best.name:"…")+"."),
        chips:[...(best?[{k:"open:"+best.id,label:t("Voir "+best.name+" →","See "+best.name+" →","Ver "+best.name+" →")}]:[]),{k:"root",label:t("← Autre question","← Another question","← Otra pregunta")}]}
    }
    if(k==="tomorrow"){
      if(!dataShowable)return{text:t(
        "Je ne publie pas de prévision pour demain à partir d'une observation ancienne ou non vérifiée. Reviens lorsque la prochaine observation aura été validée.",
        "I won't publish a forecast for tomorrow from an old or unverified observation. Check again when the next observation has been validated.",
        "No publico un pronóstico para mañana a partir de una observación antigua o no verificada. Vuelve cuando se haya validado la próxima observación."
      ),chips:[{k:"root",label:t("← Autre question","← Another question","← Otra pregunta")}]}
      const wk=sargData?.weekly||{}
      let stay=0,turn=0
      for(const b of cleans){
        const id=IS_NEW_REGION?b.id:BEACH_TO_SARG[b.id]
        const f=id?wk[id]?.forecast?.[1]?.status:null
        if(!f)continue
        if(f==="clean")stay++;else turn++
      }
      const has=stay+turn>0
      return{text:has?datedPrefix+t(
        `Prévision satellite pour demain : ${stay} plage${stay>1?"s":""} propre${stay>1?"s":""} le reste${stay>1?"nt":""}${turn?`, ${turn} se dégrade${turn>1?"nt":""} ⚠️`:" — ça tient."}`,
        `Satellite forecast for tomorrow: ${stay} beach${stay>1?"es":""} stay${stay>1?"":"s"} clean${turn?`, ${turn} turn${turn>1?"":"s"} worse ⚠️`:" — holding."}`,
        `Pronóstico satelital para mañana: ${stay} playa${stay>1?"s":""} sigue${stay>1?"n":""} limpia${stay>1?"s":""}${turn?`, ${turn} empeora${turn>1?"n":""} ⚠️`:" — se mantiene."}`):t(
        "La prévision de demain attend la prochaine observation satellite datée (cadence quotidienne) — repasse après sa publication.",
        "Tomorrow's forecast is waiting for the next dated satellite observation (daily cadence) — check back after it is published.",
        "El pronóstico de mañana espera la próxima observación satelital fechada (cadencia diaria) — vuelve tras su publicación."),
        chips:[{k:"premium",label:t("⭐ Les 7 jours, plage par plage","⭐ The full 7 days, beach by beach","⭐ Los 7 días, playa por playa")},{k:"root",label:t("← Autre question","← Another question","← Otra pregunta")}]}
    }
    if(k==="premium")return{text:t(
      "Premium, c'est ton veilleur personnel : la plage recommandée chaque matin dans ta boîte, une alerte si TA plage change, et la prévision 7 jours plage par plage. "+(PAY_CAPTURE_ONLY?"En ce moment c'est offert 7 jours, juste ton email.":"Paiement unique, sans abonnement."),
      "Premium is your personal watchman: the recommended beach in your inbox every morning, an alert when YOUR beach changes, and the 7-day forecast beach by beach. "+(PAY_CAPTURE_ONLY?"Right now it's 7 days on us, just your email.":"One-time payment, no subscription."),
      "Premium es tu vigía personal: la playa recomendada cada mañana en tu correo, una alerta si TU playa cambia, y el pronóstico de 7 días playa por playa. "+(PAY_CAPTURE_ONLY?"Ahora son 7 días gratis, solo tu email.":"Pago único, sin suscripción.")),
      chips:[{k:"cta",label:t("Voir l'offre ⭐","See the offer ⭐","Ver la oferta ⭐")},{k:"root",label:t("← Autre question","← Another question","← Otra pregunta")}]}
    if(k==="trust")return{text:t(
      "Nous utilisons les observations satellite Copernicus disponibles, plage par plage. L'heure affichée est celle de l'observation, pas celle de la republication du site. Si elle est trop ancienne ou non vérifiée, le Veilleur ne donne pas de verdict actuel.",
      "We use the available Copernicus satellite observations beach by beach. The displayed time is the observation time, not the site republication time. If it is too old or unverified, the Watchman does not give a current verdict.",
      "Usamos las observaciones satelitales Copernicus disponibles, playa por playa. La hora mostrada corresponde a la observación, no a la republicación del sitio. Si es demasiado antigua o no está verificada, el Vigía no emite un veredicto actual."),
      chips:[{k:"about",label:t("La page confiance →","The trust page →","La página de confianza →")},{k:"root",label:t("← Autre question","← Another question","← Otra pregunta")}]}
    return null
  }
  // Capture d'email HONNÊTE (2026-12-11) : l'email validé part par le puits de
  // leads EXISTANT (prop onLead → submitLead : stockage local + Apps Script +
  // sg_email_submit Supabase), aucun fragment d'email n'est envoyé à
  // l'analytics, et aucune promesse de délai de réponse n'est affichée.
  // Renvoie true si un email valide a été traité.
  const captureEmail = raw => {
    const email = normalizeLeadEmail(raw)
    if (!isValidLeadEmail(email)) return false
    try { if (onLead) onLead(email, "chat") } catch (_) {}
    track("sg_chat_email_capture", { source: "chat" })
    setMsgs(m => [...m, { who: "me", text: email }, {
      who: "bot",
      text: t(
        "Merci, c'est noté. Pour une réponse directe, écris à alerte@sargasses-martinique.com. En attendant, regarde les plages propres aujourd'hui 👇",
        "Thanks, noted. For a direct answer, write to alerte@sargasses-martinique.com. Meanwhile, check today's clean beaches 👇",
        "Gracias, anotado. Para una respuesta directa, escribe a alerte@sargasses-martinique.com. Mientras tanto, mira las playas limpias de hoy 👇"
      ),
      chips: [
        { k: "mailto", label: t("✉️ Écrire à l'équipe","✉️ Email the team","✉️ Escribir al equipo") },
        { k: "where", label: t("🏖 Voir les plages propres","🏖 See clean beaches","🏖 Ver playas limpias") },
      ],
    }])
    return true
  }
  const onChip=c=>{
    const lbl=c.label.replace(/^← /,"")
    if(c.k==="root"){setMsgs(m=>[...m,{who:"me",text:lbl},hello]);return}
    if(c.k==="cta"){track("sg_chat_cta",{});onClose();onPremium();return}
    if(c.k==="email"){
      const email = prompt(t("Ton email :","Your email:","Tu email:"))
      if (email == null) return
      if (!captureEmail(email)) {
        setMsgs(m => [...m, { who: "bot", text: t(
          "Cet email ne semble pas valide. Réessaie, ou écris directement à alerte@sargasses-martinique.com.",
          "That email doesn't look valid. Try again, or write directly to alerte@sargasses-martinique.com.",
          "Ese email no parece válido. Inténtalo otra vez o escribe directamente a alerte@sargasses-martinique.com.") }])
      }
      return
    }
    if(c.k==="mailto"){
      track("sg_chat_branch",{branch:"mailto"})
      try{ window.location.href = "mailto:alerte@sargasses-martinique.com" }catch(_){}
      return
    }
    // USD : /about/ (EN/ES, shipped 2026-06-11) — /a-propos/ n'existe que MQ/GP
    // (pointer /a-propos/ sur USD = 404 avalé par le fallback SPA).
    if(c.k==="about"){track("sg_chat_branch",{branch:"about_page"});window.location.href=IS_NEW_REGION?"/about/":"/a-propos/";return}
    if(c.k.startsWith("open:")){
      const b=cands.find(x=>x.id===c.k.slice(5))
      if(b){track("sg_chat_branch",{branch:"open_beach"});onClose();onOpenBeach(b)}
      return
    }
    track("sg_chat_branch",{branch:c.k})
    setMsgs(m=>[...m,{who:"me",text:lbl}])
    setTyping(true)
    setTimeout(()=>{
      setTyping(false)
      const a=answer(c.k)
      if(a)setMsgs(m=>[...m,{who:"bot",text:a.text,chips:a.chips}])
    },650)
  }
  // Keyword matching for free text input
  const matchKeyword = (text) => {
    const lower = text.toLowerCase()
    
    // Beach/plage queries
    if (lower.match(/plage|beach|playa|aller|go|ir|where|où|ou|dónde/)) return "where"
    
    // Tomorrow/forecast queries
    if (lower.match(/demain|tomorrow|mañana|prévision|forecast|pronostico|j\+2|j\+1/)) return "tomorrow"
    
    // Premium queries
    if (lower.match(/premium|pro|abonnement|subscription|abo|offre|offer|oferta|prix|price|precio|pay|payer|pagar/)) return "premium"
    
    // Trust/reliability queries
    if (lower.match(/fiable|reliable|confiable|sûr|sure|seguro|trust|confiance|confianza|satellite|données|data|datos/)) return "trust"
    
    // Specific beach name queries
    const beachMatch = allBeaches?.find(b => lower.includes(b.name.toLowerCase()))
    if (beachMatch) return "open:" + beachMatch.id
    
    return null
  }
  
  // Handle text input submission
  const handleTextSubmit = (text) => {
    if (!text.trim()) return
    // Un email tapé directement dans le champ est un lead : même puits que la
    // puce, et il n'est JAMAIS envoyé brut à l'analytics.
    if (isValidLeadEmail(text)) { captureEmail(text); return }
    
    track("sg_chat_text_input", { text: text.slice(0, 100) })
    setMsgs(m => [...m, { who: "me", text }])
    setTyping(true)
    
    setTimeout(() => {
      setTyping(false)
      const key = matchKeyword(text)
      
      if (key) {
        const a = answer(key)
        if (a) {
          setMsgs(m => [...m, { who: "bot", text: a.text, chips: a.chips }])
          return
        }
      }
      
      // Fallback: offer email capture
      setMsgs(m => [...m, {
        who: "bot",
        text: t(
          "Je n'ai pas bien compris. Tu veux qu'un humain te réponde ? Laisse ton email et on te contacte.",
          "I didn't quite get that. Want a human to respond? Leave your email and we'll get back to you.",
          "No entendí bien. ¿Quieres que un humano te responda? Deja tu email y te contactamos."
        ),
        chips: [
          { k: "email", label: t("📧 Laisser mon email", "📧 Leave my email", "📧 Dejar mi email") },
          { k: "root", label: t("← Autre question", "← Another question", "← Otra pregunta") }
        ]
      }])
    }, 650)
  }
  
  const last=msgs[msgs.length-1]
  return(
    <div role="dialog" aria-modal="true" aria-label={t("Assistant","Assistant","Asistente")} style={{position:"fixed",right:0,bottom:0,left:0,zIndex:1090,display:"flex",justifyContent:"flex-end",pointerEvents:"none"}}>
      <div style={{pointerEvents:"auto",width:"100%",maxWidth:420,margin:"0 10px calc(10px + env(safe-area-inset-bottom))",
        background:"#0B2230",border:"1px solid rgba(255,255,255,.12)",borderRadius:20,overflow:"hidden",
        boxShadow:"0 18px 60px rgba(0,0,0,.55)",display:"flex",flexDirection:"column",maxHeight:"min(72vh,560px)"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"12px 14px",
          borderBottom:"1px solid rgba(255,255,255,.10)"}}>
          <div style={{display:"flex",alignItems:"center",gap:9,minWidth:0}}>
            {/* Le Veilleur miniature (satellite, seul personnage) — humeur calme teal, veille la mer */}
            <svg width="30" height="30" viewBox="0 0 64 64" aria-hidden="true" style={{flexShrink:0,display:"block"}}>
              <g transform="translate(32,33)">
                <circle r="20" fill="#009E8E" opacity=".18"/>
                <rect x="-26" y="-5" width="12" height="11" rx="2.5" fill="#0A1714"/>
                <rect x="14" y="-5" width="12" height="11" rx="2.5" fill="#0A1714"/>
                <rect x="-11" y="-11" width="22" height="22" rx="6" fill="#0A1714"/>
                <rect x="-11" y="-11" width="22" height="6" rx="6" fill="#1EC8B0"/>
                <line x1="0" y1="-11" x2="0" y2="-18" stroke="#009E8E" strokeWidth="1.8" strokeLinecap="round"/>
                <circle cx="0" cy="-19" r="2" fill="#009E8E"/>
                <circle cx="0" cy="2" r="5" fill="#07201E"/>
                <circle cx="0" cy="2" r="3.4" fill="#1EC8B0"/>
                <circle cx="-1.3" cy=".6" r="1.2" fill="#EAFBF8"/>
              </g>
            </svg>
            <div style={{minWidth:0}}>
              <strong style={{fontSize:14,color:"#fff",lineHeight:1.2,display:"block"}}>{t("Le Veilleur","The Watchman","El Vigía")}</strong>
              <span style={{display:"inline-flex",alignItems:"center",gap:5,marginTop:2,fontSize:14,fontWeight:800,letterSpacing:".04em",color:dataFresh12h?"#1EC8B0":"#B87A00",textTransform:"uppercase"}}>
                <span style={{width:6,height:6,borderRadius:"50%",background:dataFresh12h?"#009E8E":"#B87A00"}}/>{dataFresh12h?t("En direct","Live","En vivo"):dataShowable?t(`Verdict daté · il y a ${Math.round(satAgeH)} h`,`Dated verdict · ${Math.round(satAgeH)}h ago`,`Veredicto fechado · hace ${Math.round(satAgeH)} h`):t("Pas de statut actuel","No current status","Sin estado actual")}
              </span>
            </div>
          </div>
          <button onClick={onClose} aria-label={t("Fermer","Close","Cerrar")} style={{background:"none",border:"none",color:"rgba(255,255,255,.6)",
            fontSize:18,cursor:"pointer",padding:12,minWidth:44,minHeight:44,display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
        </div>
        <div ref={bodyRef} style={{overflowY:"auto",overflowX:"hidden",padding:"14px 12px",display:"flex",flexDirection:"column",gap:10}}>
          {msgs.map((m,i)=>(
            <div key={i} style={{alignSelf:m.who==="me"?"flex-end":"flex-start",maxWidth:"86%",
              background:m.who==="me"?"#FFC72C":"rgba(255,255,255,.07)",color:m.who==="me"?"#0D0D0D":"#fff",
              fontSize:14,lineHeight:1.5,padding:"10px 13px",
              borderRadius:m.who==="me"?"16px 16px 4px 16px":"16px 16px 16px 4px"}}>{m.text}</div>
          ))}
          {typing&&<div style={{alignSelf:"flex-start",background:"rgba(255,255,255,.07)",color:"rgba(255,255,255,.7)",
            fontSize:14,padding:"10px 14px",borderRadius:"16px 16px 16px 4px",letterSpacing:2}}>•••</div>}
          {!typing&&last?.who==="bot"&&last.chips&&(
            <div style={{display:"flex",flexWrap:"wrap",gap:8,marginTop:2}}>
              {last.chips.map((c,i)=>(
                <button key={i} onClick={()=>onChip(c)} style={{background:"rgba(255,199,44,.1)",
                  border:"1px solid rgba(255,199,44,.45)",color:"#FFC72C",fontFamily:"inherit",fontWeight:700,
                  fontSize:14,padding:"9px 13px",minHeight:44,borderRadius:999,cursor:"pointer",textAlign:"left"}}>{c.label}</button>
              ))}
            </div>
          )}
        </div>
        {/* Text input for free-form questions */}
        <div style={{padding:"12px",borderTop:"1px solid rgba(255,255,255,.10)"}}>
          <form onSubmit={(e) => {
            e.preventDefault()
            const input = e.target.elements.chatInput
            if (input.value.trim()) {
              handleTextSubmit(input.value)
              input.value = ""
            }
          }} style={{display:"flex",gap:8}}>
            <input 
              name="chatInput"
              type="text"
              placeholder={t("Pose ta question...", "Ask your question...", "Haz tu pregunta...")}
              style={{
                flex:1,
                background:"rgba(255,255,255,.07)",
                border:"1px solid rgba(255,255,255,.20)",
                borderRadius:12,
                padding:"10px 14px",
                color:"#fff",
                fontSize:16,
                fontFamily:"inherit"
              }}
            />
            <button 
              type="submit"
              style={{
                background:"#FFC72C",
                border:"none",
                borderRadius:12,
                padding:"0 18px",
                minHeight:44,
                color:"#0D0D0D",
                fontWeight:700,
                fontSize:14,
                cursor:"pointer",
                fontFamily:"inherit"
              }}
            >
              {t("Envoyer", "Send", "Enviar")}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
