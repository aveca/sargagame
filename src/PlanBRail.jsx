import React,{useMemo}from"react"
import {isSatelliteShowable36h}from"./lib/format-freshness.mjs"

/* ════════════════════════════════════════════════════════════════════════════
   PLAN-B « OÙ ALLER MAINTENANT » (feature SARGASSES #2, levier revenu) —
   extrait de Sargasses_PROD.jsx vers un chunk LAZY (SG-CRO-AHA-002, P1).
   Pourquoi : le budget eager CI est de 210 Ko gzip et la marge réelle mesurée
   était de 28 octets (210,0/210) — aucune surface P1 ne pouvait entrer dans le
   chemin critique. Sortir ce rail du chunk eager libère ces octets ; le rail
   reste chargé sous <Suspense fallback={null}> au moment d'afficher la fiche.
   Vignette SVG déterministe (zéro innerHTML, zéro IA). Exposition par défaut,
   rollback `?planb=0` (flag unique `PLANB_ON` au niveau module de
    Sargasses_PROD.jsx — la fiche vivante et le filet partagent le même état).
   ════════════════════════════════════════════════════════════════════════════ */
function PlanBThumb({i}){
  const palms=i%3===0?2:i%2===0?1:0
  const pos=[{x:46,y:48},{x:120,y:46}]
  return(
    <svg viewBox="0 0 172 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true"
      style={{width:"100%",height:"100%",display:"block"}}>
      <rect width="172" height="90" fill="#FFE9B0"/>
      <circle cx="132" cy="22" r="13" fill="#FFF1C4"/>
      <rect y="34" width="172" height="34" fill="#1c7fb0"/>
      <rect y="33" width="172" height="2" fill="#fff" opacity=".5"/>
      <path d="M0,62 Q86,56 172,62 L172,90 L0,90 Z" fill="#F2D9A0"/>
      {Array.from({length:palms}).map((_,k)=>(
        <g key={k} transform={`translate(${pos[k].x},${pos[k].y})`}>
          <path d="M0,0 q-2,-14 -1,-26" stroke="#13514c" strokeWidth="3" fill="none"/>
          <path d="M-1,-26 q-12,-2 -20,4 M-1,-26 q12,-2 20,4 M-1,-26 q-6,-9 -14,-12 M-1,-26 q6,-9 14,-12"
            stroke="#1a6b5f" strokeWidth="2.4" fill="none" strokeLinecap="round"/>
        </g>
      ))}
    </svg>
  )
}
// Copie locale (POST-EXTRACTION) du soft-ask géoloc de la fiche : la version
// partagée reste dans Sargasses_PROD.jsx (utilisée par beach_sheet et
// beach_dive), ce module lazy ne peut pas l'importer sans la remonter dans le
// chunk eager. Rendu identique, même tracker en aval (`src` fourni par l'appelant).
function GeoSoftAsk({lang,onAsk,label,src,style}){
  if(typeof navigator!=="undefined"&&!navigator.geolocation)return null
  const _t=(l,fr,en,es)=>l==="es"?es:l==="en"?en:fr
  return(
    <button type="button" onClick={e=>{e.stopPropagation();try{onAsk&&onAsk(src||"softask")}catch(_){}}}
      style={{display:"inline-flex",alignItems:"center",gap:5,padding:"4px 10px",borderRadius:999,
        border:"1px solid var(--sg-border,rgba(13,13,13,.14))",background:"var(--sg-card,rgba(255,255,255,.55))",
        color:"var(--sg-mid,#5A5A5A)",fontSize:12,fontWeight:600,fontFamily:"inherit",cursor:"pointer",lineHeight:1.1,...(style||{})}}>
      📍 {label||_t(lang,"Voir la distance","Show distance","Ver distancia")}
    </button>
  )
}
export default function PlanBPanel({beach,allBeaches,userPos,lang,sargData,onBeachClick,onClose,onRequestGeo,track}){
  const _t=(l,fr,en,es)=>l==="es"?es:l==="en"?en:fr
  const haversine=(lat1,lon1,lat2,lon2)=>{
    const R=6371,dLat=(lat2-lat1)*Math.PI/180,dLon=(lon2-lon1)*Math.PI/180
    const a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2
    return R*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a))
  }
  // plages PROPRES proches : on prend les 3 plus PROCHES (ou meilleur score sans
  // géoloc), puis on met la meilleure note en carte #1 (ruban « le + sûr »).
  const clean=useMemo(()=>{
    if(!beach||!allBeaches)return[]
    const geo=!!(userPos&&beach.lat)
    let list=allBeaches
      .filter(b=>b.id!==beach.id&&b.island===beach.island&&b.status==="clean"&&b.lat&&b.lng)
      .map(b=>({...b,_dist:geo?haversine(userPos.lat,userPos.lng,b.lat,b.lng):null,_distBeach:beach.lat?haversine(beach.lat,beach.lng,b.lat,b.lng):null}))
      // Reco géographique honnête : jamais au-delà de 60 km de la plage
      // concernée (avant : autre bout de l'île/État présenté « près de toi »).
      .filter(b=>b._distBeach==null||b._distBeach<=60)
    list.sort((a,b)=> geo ? (a._dist-b._dist) : ((a._distBeach??1e9)-(b._distBeach??1e9)))
    list=list.slice(0,3)
    list.sort((a,b)=>(b.score||0)-(a.score||0)) // best-first dans le rail
    return list
  },[beach?.id,allBeaches,userPos])
  if(!clean.length)return null
  // Observation satellite SEULE pour le badge EN DIRECT du rail (jamais updatedAt).
  const fresh=(()=>{try{const ts=sargData?.erddapTimestamp;if(!ts)return null;const h=(Date.now()-new Date(ts).getTime())/3.6e6;if(!isSatelliteShowable36h(sargData))return null;return _t(lang,"Observation satellite · il y a "+Math.max(1,Math.floor(h))+" h","Satellite observation · "+Math.max(1,Math.floor(h))+"h ago","Observación satelital · hace "+Math.max(1,Math.floor(h))+" h")}catch(_){return null}})()
  const card={scrollSnapAlign:"start",flex:"0 0 158px",borderRadius:14,overflow:"hidden",cursor:"pointer",
    background:"var(--sg-card,#fff)",border:"1px solid var(--sg-border,rgba(13,13,13,.10))",
    padding:0,textAlign:"left",fontFamily:"inherit",position:"relative",
    boxShadow:"0 6px 18px -12px rgba(13,13,13,.4)"}
  return(
    <div data-planb-rail="comic" style={{margin:"6px 0 16px",padding:"13px 13px 4px",borderRadius:18,
      background:"linear-gradient(180deg,rgba(232,82,42,.07),rgba(232,82,42,.02))",
      border:"1px solid rgba(232,82,42,.18)"}}>
      <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:6,
        fontSize:11,fontWeight:800,letterSpacing:".12em",textTransform:"uppercase",color:"#C2410C"}}>
        <span style={{width:8,height:8,borderRadius:4,background:"#E8522A",animation:"pulse 2.6s ease-out infinite"}}/>
        {_t(lang,"Sargasses sur ta plage aujourd'hui","Sargassum on your beach today","Sargazo en tu playa hoy")}
      </div>
      <h3 className="anton" style={{margin:"0 0 2px",fontSize:"clamp(19px,5vw,23px)",lineHeight:1.05,color:"var(--sg-ink)"}}>
        {_t(lang,"Pas grave — ","It's ok — ","Tranquilo — ")}
        <span style={{color:"#E8A800"}}>{_t(lang,clean.length+" plages propres",clean.length+" clean beaches",clean.length+" playas limpias")}</span>
        {userPos?_t(lang," près de toi"," near you"," cerca de ti"):_t(lang," à portée de ta plage"," within reach of your beach"," cerca de tu playa")}
      </h3>
      {fresh&&<div style={{fontSize:12,fontWeight:700,color:"var(--sg-mid,#5A5A5A)",margin:"0 0 10px"}}>{fresh}</div>}
      {/* Soft-ask géoloc : sans position, le rail est trié par score → on propose de
          trier par proximité (prompt natif au tap seulement). */}
      {!userPos&&onRequestGeo&&<div style={{margin:"0 0 10px"}}>
        <GeoSoftAsk lang={lang} onAsk={onRequestGeo} src="planb"
          label={_t(lang,"Trier par distance","Sort by distance","Ordenar por distancia")}/>
      </div>}
      <div style={{display:"flex",gap:11,overflowX:"auto",scrollSnapType:"x mandatory",
        padding:"2px 0 10px",margin:"0 -2px",WebkitOverflowScrolling:"touch",scrollbarWidth:"none"}}>
        {clean.map((b,i)=>(
          <button key={b.id} style={{...card}} aria-label={`${b.name} ${b.commune||""}, ${_t(lang,"propre","clean","limpia")}, score ${b.score}/100`}
            onClick={()=>{track&&track("sg_planb_pick",{from:beach.id,to:b.id,rank:i,dist:b._dist!=null?Math.round(b._dist):null});onBeachClick&&onBeachClick(b)}}>
            <div style={{position:"relative",height:74,background:"#FFE9B0"}}>
              <PlanBThumb i={i}/>
              <span style={{position:"absolute",top:7,left:7,fontSize:9,fontWeight:800,letterSpacing:".06em",
                color:"#0D0D0D",background:"#22C55E",borderRadius:6,padding:"3px 6px"}}>{_t(lang,"PROPRE","CLEAN","LIMPIA")}</span>
              {i===0&&<span style={{position:"absolute",top:7,right:7,fontSize:9,fontWeight:800,letterSpacing:".04em",
                color:"#1A2B26",background:"#FFC72C",borderRadius:6,padding:"3px 6px"}}>{_t(lang,"le + sûr","best pick","mejor")}</span>}
            </div>
            <div style={{padding:"9px 11px 11px"}}>
              <div style={{fontSize:13.5,fontWeight:800,color:"var(--sg-ink)",lineHeight:1.15}}>{b.name}</div>
              <div style={{fontSize:12,color:"var(--sg-mid,#5A5A5A)",marginTop:2}}>{b.commune||({mq:"Martinique",gp:"Guadeloupe",florida:"Florida","punta-cana":"Punta Cana",cancun:"Cancún","riviera-maya":"Riviera Maya",tulum:"Tulum"}[b.island]||beach.commune||"")}</div>
              <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",marginTop:8}}>
                <span style={{fontSize:12,fontWeight:700,color:"var(--sg-mid,#5A5A5A)"}}>
                  {b._dist!=null?_t(lang,"vers "+Math.round(b._dist)+" km","~"+Math.round(b._dist)+" km away","a "+Math.round(b._dist)+" km")
                    :(b._distBeach!=null?_t(lang,"à "+Math.max(1,Math.round(b._distBeach))+" km de ta plage",Math.max(1,Math.round(b._distBeach))+" km from your beach","a "+Math.max(1,Math.round(b._distBeach))+" km de tu playa")
                    :(typeof b.drive==="number"?_t(lang,"env. "+b.drive+" min","~"+b.drive+" min","~"+b.drive+" min"):""))}
                </span>
                {typeof b.score==="number"&&<span style={{fontWeight:800,color:"#15803D",fontSize:13}}>{b.score}<span style={{fontSize:10,opacity:.7,fontWeight:700}}>/100</span></span>}
              </div>
              <div style={{marginTop:9,fontSize:12,fontWeight:800,color:"#156a96"}}>{_t(lang,"M'y emmener","Take me there","Llévame")} →</div>
            </div>
          </button>
        ))}
        <button style={{...card,flex:"0 0 120px",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:8,
          background:"transparent",border:"1px dashed rgba(13,13,13,.2)",boxShadow:"none",color:"var(--sg-mid,#5A5A5A)"}}
          onClick={()=>{track&&track("sg_planb_more",{from:beach.id});onClose&&onClose()}}>
          <span style={{fontSize:22}}>🗺️</span>
          <span style={{fontSize:12,fontWeight:700,textAlign:"center",padding:"0 8px"}}>{_t(lang,"Voir sur la carte","See on the map","Ver en el mapa")}</span>
        </button>
      </div>
    </div>
  )
}