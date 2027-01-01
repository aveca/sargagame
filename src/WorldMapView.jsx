/**
 * WorldMapView — Carte SVG monde golden-hour
 * Port du proto design/proto-map-v2.html en React.
 * A/B `map_world` (variant) — control = ArchipelView (intact).
 * Region-aware : charge /data/region-outlines/<island>.json.
 * 5 régions : mq · gp · florida · puntacana · rivieramaya
 *
 * Props : beaches, island, updatedAt, lang, onOpenBeach, onPremium,
 *         onClose, rootMode, track
 */
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback, Suspense } from "react"
import { createPortal } from "react-dom"
import { COAST_ZONES } from "../scripts/lib/coast-zones.js"
import { worldMapFreshness } from "./lib/world-map-freshness.mjs"
import { datedObservationView, formatObservationTimestamp, satelliteAgeHours } from "./lib/format-freshness.mjs"
import { afaiGridDisplayState } from "./lib/afai-grid-dated.mjs"
import { summarizeBeachStatuses } from "./lib/map-day-summary.mjs"
import { lowConfidenceAlertLabel, lowConfidenceAlertText } from "./lib/forecast-alert-honesty.mjs"
import { nextPinIndex, pinAccessibleLabel } from "./lib/map-keyboard.mjs"
import "./WorldMapView.css"

// Hub prévision premium « Ma semaine » — lazy (hors budget eager) ; ouvert au tap sur l'encart digest.
const LazyWeekHub = React.lazy(()=>import("./WeekHub"))


const STATUS_C = { clean: "#22C55E", moderate: "#B87A00", avoid: "#E8522A" }
const INK = "#0d0b14"
// Monde GTA : chrome en verre sombre (glass) + boutons primaires or (cohérence hero).
// Base ENCRE (plus de teinte violette : palette golden-hour uniquement).
const GLASS = { background:"rgba(13,11,20,.46)", border:"1px solid rgba(255,255,255,.22)", boxShadow:"0 8px 26px rgba(0,0,0,.42)", backdropFilter:"blur(11px)", WebkitBackdropFilter:"blur(11px)" }
const GOLD  = { background:"linear-gradient(180deg,#ffe07a,#ffb338)", border:"1px solid rgba(0,0,0,.18)", boxShadow:"0 8px 22px rgba(255,150,60,.45)" }
const STATUS_LBL = {
  clean:    ["GO","GO","IR A PLAYA"],
  moderate: ["ATTENTION","ATTENTION","ATTENTION"],
  avoid:    ["ÉVITER","AVOID","EVITAR"]
}
const DAY_LBL  = [
  ["Auj","Today","Hoy"],
  ["+1j","+1d","+1d"],["+2j","+2d","+2d"],
  ["+3j","+3d","+3d"],["+4j","+4d","+4d"],["+5j","+5d","+5d"],
]

function ti(lang, arr){ return lang==="en"?arr[1]:lang==="es"?arr[2]:arr[0] }
function _t(lang, fr, en, es){ return lang==="es"?es:lang==="en"?en:fr }

// Teinte SÛRE (sans color-mix, que les vieux Safari ignorent) : mélange d'une couleur
// de fraîcheur vers le papier crème. Sert aux pastilles de la pill EN DIRECT — le texte
// reste ENCRE sur fond clair (loi palette), la teinte porte l'info de fraîcheur.
function wmTint(hex, bg, a){
  const al = (a==null?.16:a)
  try{
    const h=String(hex).replace("#",""), b=String(bg||"#fdf6e3").replace("#","")
    if(h.length!==6||b.length!==6) return bg||"#fdf6e3"
    const P=s=>[parseInt(s.slice(0,2),16),parseInt(s.slice(2,4),16),parseInt(s.slice(4,6),16)]
    const[r1,g1,b1]=P(h), [r2,g2,b2]=P(b), M=(x,y)=>Math.round(x+(y-x)*al)
    return `rgb(${M(r1,r2)} ${M(g1,g2)} ${M(b1,b2)})`
  }catch(_){ return bg||"#fdf6e3" }
}


// Honnêteté fraîcheur (mission #39) : la pill carte utilise désormais les prédicats
// partagés 12h/36h (isSatelliteFresh12h / isSatelliteStale36h) calculés sur l'observation
// erddap — l'ancien prédicat local isStale(36h) laissait « EN DIRECT » entre 12 et 36 h.

// Distance grand-cercle (km) entre 2 plages {lat,lng} — pour « où aller plutôt » (plan B).
function haversineKm(a, b){
  if(a==null||b==null||a.lat==null||a.lng==null||b.lat==null||b.lng==null) return Infinity
  const R=6371, toR=x=>x*Math.PI/180
  const dLat=toR(b.lat-a.lat), dLng=toR(b.lng-a.lng)
  const s=Math.sin(dLat/2)**2+Math.cos(toR(a.lat))*Math.cos(toR(b.lat))*Math.sin(dLng/2)**2
  return 2*R*Math.asin(Math.min(1,Math.sqrt(s)))
}

// Couleur antenne Veilleur selon proportion propres
function vantColor(beachList, day){
  // Compte parmi les statuts CONNUS uniquement : tant que rien n'est chargé, œil NEUTRE (gris),
  // sinon on flasherait vert ou rouge à tort pendant le loading.
  const known=beachList.filter(b=>{const s=b.days[day];return s==="clean"||s==="moderate"||s==="avoid"})
  const n=known.length; if(!n) return "#9aa0a8"
  const c=known.filter(b=>b.days[day]==="clean").length
  return c/n>=.6?"#22C55E":c/n>=.35?"#B87A00":"#E8522A"
}

// ── Splat de sargasse : blob comic seedé, lissé (quadratique par milieux). Déterministe
// (seed ← position) → le `d` est stable, donc bakable comme attribut statique. ────────────
function _rng(seed){ let s=((seed%233280)+233280)%233280; return ()=> (s=(s*9301+49297)%233280)/233280 }
function _splatPath(cx,cy,r,seed,N,jag){
  N=N||9; jag=jag==null?0.7:jag; const rand=_rng(seed), pts=[]
  for(let i=0;i<N;i++){ const a=(i/N)*Math.PI*2, rr=r*(1-jag*0.5+rand()*jag); pts.push([cx+Math.cos(a)*rr, cy+Math.sin(a)*rr]) }
  let d=`M${((pts[0][0]+pts[N-1][0])/2).toFixed(1)} ${((pts[0][1]+pts[N-1][1])/2).toFixed(1)}`
  for(let i=0;i<N;i++){ const p=pts[i], n=pts[(i+1)%N]
    d+=`Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${((p[0]+n[0])/2).toFixed(1)} ${((p[1]+n[1])/2).toFixed(1)}` }
  return d+"Z"
}

// ── EFFET D'ÉCHOUAGE "Le Grand Splat" (gagnant jury wapon6g69 + 5 greffes), porté du proto
// design/proto-sarga-beaching-wow.html. Couche LIVE au-dessus du monde baké, à un point de plage
// (ax,ay) PRÉVU touché. Construit des nœuds SVG impératifs dans `layer` → renvoie {render(t),frozen()}.
// Pas de pin (le pin de la carte sert de verdict). Banc dérive du large → s'écrase (anticipation)
// → EXPLOSE (splat pop overshoot + onde concentrique + speed-lines + écume + spray dont une partie
// s'absorbe le long du rivage) → dépôt figé incliné le long de la côte (halftone révélé) → fade → reboucle.
// STRICTEMENT transform+opacity (zéro filtre/blur, zéro mutation de 'd' par frame). seed → déterministe.
const _NSV="http://www.w3.org/2000/svg"
const _e=(n,a)=>{const x=document.createElementNS(_NSV,n);for(const k in a)x.setAttribute(k,a[k]);return x}
const _clmp=(v,a,b)=>v<a?a:v>b?b:v
const _ease=p=>p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2
const _eOut=p=>1-Math.pow(1-p,3)
function _spawnBeaching(layer, ax, ay, cx, cy, S, seed, eta, lang){
  const oa=Math.atan2(ay-cy, ax-cx)                 // "vers le large" (depuis le centre de l'île)
  const ox=ax+Math.cos(oa)*130, oy=ay+Math.sin(oa)*130
  const ta=oa+Math.PI/2, TANx=Math.cos(ta), TANy=Math.sin(ta)   // tangente du rivage
  const SKx=-Math.cos(oa), SKy=-Math.sin(oa)        // vers la terre (absorption)
  const coastDeg=(ta*180/Math.PI).toFixed(1)
  // BANC
  const bank=_e("g",{}); { const R=22*S, sil=_splatPath(0,0,R,seed,11,0.55)
    bank.appendChild(_e("path",{d:sil,fill:INK,opacity:".3",transform:"translate(2 3)"}))
    bank.appendChild(_e("path",{d:sil,fill:"url(#wmSarg)",stroke:INK,"stroke-width":2*S,"stroke-linejoin":"round"}))
    bank.appendChild(_e("path",{d:_splatPath(-R*0.22,-R*0.28,R*0.5,seed+3,7,0.5),fill:"#FFE9A8",opacity:".5"})) }
  // DÉPÔT (+ halftone révélé)
  const dep=_e("g",{opacity:"0"}); let depHt
  { const R=32*S, sil=_splatPath(0,0,R,seed,13,0.78)
    dep.appendChild(_e("path",{d:sil,fill:INK,opacity:".26",transform:"translate(2 3)"}))
    dep.appendChild(_e("path",{d:sil,fill:"url(#wmSarg)",stroke:INK,"stroke-width":2.2*S,"stroke-linejoin":"round"}))
    const rl=_rng(seed*7+3)
    for(let i=0;i<2;i++){const a=(0.15+rl()*0.7)*Math.PI, len=R*(0.9+rl()*0.6)
      dep.appendChild(_e("path",{d:_splatPath(Math.cos(a)*len,Math.abs(Math.sin(a))*len*0.7+R*0.3,(8+rl()*7)*S,seed*13+i*5,7,0.7),fill:"url(#wmSarg)",stroke:INK,"stroke-width":1.4*S,"stroke-linejoin":"round"}))}
    const rd=_rng(seed*11+2)
    for(let i=0;i<3;i++){dep.appendChild(_e("path",{d:_splatPath((rd()-.5)*R*1.1,(rd()-.5)*R*0.9,R*(0.18+rd()*0.12),seed*17+i*9,7,0.6),fill:"#5d5a1e",opacity:".5"}))}
    depHt=_e("path",{d:sil,fill:"url(#wmSargHalf)",opacity:"0"}); dep.appendChild(depHt)
    dep.appendChild(_e("path",{d:_splatPath(-R*0.28,-R*0.34,R*0.42,seed+5,8,0.5),fill:"#FFE9A8",opacity:".45"})) }
  // ÉCUME
  const foam=_e("g",{opacity:"0"}); { const r=40*S
    foam.appendChild(_e("path",{d:_splatPath(0,4*S,r,seed+1,12,0.6),fill:"none",stroke:"#eafcff","stroke-width":6*S,opacity:".9","stroke-linejoin":"round"}))
    const rf=_rng(seed*3+4)
    for(let i=0;i<5;i++){const a=(i/5)*6.28+rf()*0.4, rr=(46+rf()*16)*S
      foam.appendChild(_e("circle",{cx:(Math.cos(a)*rr).toFixed(1),cy:(Math.sin(a)*rr*0.7+6*S).toFixed(1),r:((2+rf()*2)*S).toFixed(1),fill:"#fff",opacity:".85"}))} }
  // ONDE concentrique
  const ripple=_e("g",{opacity:"0"})
  ripple.appendChild(_e("path",{d:_splatPath(0,0,28*S,seed+9,14,0.18),fill:"none",stroke:INK,"stroke-width":2.6*S,opacity:".7"}))
  ripple.appendChild(_e("path",{d:_splatPath(0,0,28*S,seed+9,14,0.18),fill:"none",stroke:"#FFE9A8","stroke-width":1.3*S,opacity:".9"}))
  // SPEED-LINES
  const lineG=_e("g",{}), lines=[]; { const rl=_rng(seed+99)
    for(let i=0;i<6;i++){const a=(i/6)*6.28+rl()*0.25
      const ln=_e("line",{x1:(Math.cos(a)*26*S).toFixed(1),y1:(Math.sin(a)*26*S).toFixed(1),x2:(Math.cos(a)*(62+rl()*30)*S).toFixed(1),y2:(Math.sin(a)*(62+rl()*30)*S).toFixed(1),stroke:"#FFE9A8","stroke-width":(2.4*S).toFixed(1),"stroke-linecap":"round",opacity:"0"})
      lineG.appendChild(ln); lines.push(ln)} }
  // GOUTTES : 4 tangente (absorb) + 3 splash
  const dropG=_e("g",{}), drops=[]
  { for(let i=0;i<4;i++){const sd=seed+i*37+11, rand=_rng(sd), L=(i/3-0.5)*2, dist=(40+Math.abs(L)*90)*S
      const tx=ax+TANx*L*dist+SKx*(Math.abs(L)*9*S), ty=ay+TANy*L*dist+SKy*(Math.abs(L)*9*S)
      const g=_e("g",{opacity:"0"}); g.appendChild(_e("path",{d:_splatPath(0,0,(2.4+rand()*3)*S,sd,7,0.55),fill:"url(#wmSarg)",stroke:INK,"stroke-width":1*S,"stroke-linejoin":"round"})); dropG.appendChild(g)
      drops.push({g,type:"shore",tx,ty,delay:Math.abs(L)*0.06,rot:(rand()*2-1)*120})}
    for(let i=0;i<3;i++){const sd=seed+i*53+200, rand=_rng(sd), ang=-2.5+rand()*1.9, spd=(80+rand()*120)*S
      const g=_e("g",{opacity:"0"}); g.appendChild(_e("path",{d:_splatPath(0,0,(2.2+rand()*3)*S,sd,7,0.55),fill:"url(#wmSarg)",stroke:INK,"stroke-width":1*S,"stroke-linejoin":"round"})); dropG.appendChild(g)
      drops.push({g,type:"splash",vx:Math.cos(ang)*spd,vy:Math.sin(ang)*spd,delay:rand()*0.05,rot:(rand()*2-1)*180})} }
  dep.setAttribute("transform",`translate(${ax} ${ay})`); foam.setAttribute("transform",`translate(${ax} ${ay})`)
  ripple.setAttribute("transform",`translate(${ax} ${ay})`); lineG.setAttribute("transform",`translate(${ax} ${ay})`)
  layer.appendChild(dep); layer.appendChild(foam); layer.appendChild(ripple); layer.appendChild(dropG); layer.appendChild(bank); layer.appendChild(lineG)
  // BADGE « J+N » (ETA arrivée, action #2) — SANS FOND (préférence fondateur 22/06) : juste le texte,
  // contour encre (paint-order:stroke) → lisible sur n'importe quel fond, pas de panneau. Or = à venir
  // (J+1..3), corail = déjà là (J+0 « AUJ »). Pop à l'impact, persiste avec le dépôt. eta=null → pas de badge.
  let badge=null
  if(eta!=null){
    const label=eta<=0?_t(lang,"AUJ","TODAY","HOY"):(lang==="fr"?"J+"+eta:"+"+eta+"d"), col=eta<=0?"#E8522A":"#FFC72C"
    badge=_e("g",{opacity:"0"})
    // taille FIXE (pas ×S) : c'est un LABEL, il doit rester lisible même à la vue régionale où le
    // splat est petit. Léger fond-ombre encre derrière (2e text décalé) pour décoller du fond.
    const sh=_e("text",{x:0,y:2,"text-anchor":"middle","font-family":"'AntonLC','Anton',sans-serif","font-weight":"400","font-size":"34",fill:INK,opacity:".35"}); sh.textContent=label; badge.appendChild(sh)
    const txt=_e("text",{x:0,y:0,"text-anchor":"middle","font-family":"'AntonLC','Anton',sans-serif","font-weight":"400","font-size":"34",fill:col,stroke:INK,"stroke-width":"4.5","paint-order":"stroke","stroke-linejoin":"round"})
    txt.textContent=label
    badge.appendChild(txt)
    layer.appendChild(badge)
  }
  const BY=ay-38 // position du badge (au-dessus de l'impact), décalage fixe
  const T_AP=1.10,T_IM=1.18,T_SE=1.55,T_FA=3.05,T_LP=3.35
  function render(t){
    if(t<T_IM){ const p=_ease(_clmp(t/T_AP,0,1)), x=ox+(ax-ox)*p, y=oy+(ay-oy)*p, sc=0.7+p*0.55
      const sq=t>T_AP?1+(t-T_AP)/(T_IM-T_AP)*0.7:1, bob=Math.sin(t*5)*4*S*(1-p)
      bank.setAttribute("transform",`translate(${x.toFixed(1)} ${(y+bob).toFixed(1)}) scale(${(sc*sq).toFixed(3)} ${(sc/sq).toFixed(3)})`)
      bank.setAttribute("opacity",t>T_AP?(1-(t-T_AP)/(T_IM-T_AP)).toFixed(2):"1")
    } else bank.setAttribute("opacity","0")
    if(t>=T_IM){ const pg=_clmp((t-T_IM)/(T_SE-T_IM),0,1), sc=(0.25+_eOut(pg)*0.75)*(1+0.12*Math.sin(pg*Math.PI))
      let op=1; if(t>T_FA) op=_clmp(1-(t-T_FA)/(T_LP-T_FA),0,1)
      dep.setAttribute("transform",`translate(${ax} ${ay}) rotate(${coastDeg}) scale(${sc.toFixed(3)})`)
      dep.setAttribute("opacity",op.toFixed(2)); depHt.setAttribute("opacity",(_eOut(pg)*0.34*op).toFixed(2))
    } else dep.setAttribute("opacity","0")
    { const dt=t-T_IM; let lp=dt<0?0:dt<0.05?dt/0.05:dt<0.30?1-(dt-0.05)/0.25:0; lp=_clmp(lp,0,1)
      lineG.setAttribute("transform",`translate(${ax} ${ay}) scale(${(0.6+lp*0.6).toFixed(3)})`)
      for(const ln of lines) ln.setAttribute("opacity",(lp*0.9).toFixed(2)) }
    { const dt=t-T_IM, rp=dt<0||dt>0.26?0:1-dt/0.26, rsc=1+_eOut(_clmp(dt/0.26,0,1))*3
      ripple.setAttribute("transform",`translate(${ax} ${ay}) scale(${rsc.toFixed(3)})`); ripple.setAttribute("opacity",_clmp(rp,0,1).toFixed(2)) }
    { const dt=t-T_IM; let fp=dt<0?0:dt<0.5?Math.sin((dt/0.5)*Math.PI*0.9):0; fp=_clmp(fp,0,1)
      foam.setAttribute("transform",`translate(${ax} ${ay}) scale(${(0.5+_eOut(_clmp(dt/0.5,0,1))*0.9).toFixed(3)})`); foam.setAttribute("opacity",fp.toFixed(2)) }
    { const dt=t-T_IM
      for(const d of drops){ const lt=dt-d.delay
        if(lt<0||lt>0.9){ d.g.setAttribute("opacity","0"); continue }
        if(d.type==="shore"){ const fly=_eOut(_clmp(lt/0.34,0,1)), x=ax+(d.tx-ax)*fly, y=ay+(d.ty-ay)*fly, ab=_clmp((lt-0.55)/0.3,0,1)
          d.g.setAttribute("transform",`translate(${x.toFixed(1)} ${(y+ab*4*S).toFixed(1)}) scale(${(_clmp(1-lt*0.45,0.4,1)*(1-ab*0.55)).toFixed(2)}) rotate(${(d.rot*fly).toFixed(0)})`)
          d.g.setAttribute("opacity",_clmp(ab<1?1-ab:0,0,1).toFixed(2))
        } else { const x=ax+d.vx*lt, y=ay+d.vy*lt+320*S*lt*lt, op=lt<0.6?1:1-(lt-0.6)/0.25
          d.g.setAttribute("transform",`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${_clmp(1-lt*0.5,0.4,1).toFixed(2)}) rotate(${(d.rot*lt).toFixed(0)})`)
          d.g.setAttribute("opacity",_clmp(op,0,1).toFixed(2)) } } }
    if(badge){ const dt=t-T_IM; let bp=dt<0?0:dt<0.25?dt/0.25:1; if(t>T_FA) bp*=_clmp(1-(t-T_FA)/(T_LP-T_FA),0,1)
      const bs=0.5+_eOut(_clmp(dt/0.3,0,1))*0.5
      badge.setAttribute("transform",`translate(${ax} ${BY}) scale(${bs.toFixed(3)})`); badge.setAttribute("opacity",bp.toFixed(2)) }
  }
  function frozen(){
    bank.setAttribute("opacity","0"); ripple.setAttribute("opacity","0")
    for(const ln of lines) ln.setAttribute("opacity","0"); for(const d of drops) d.g.setAttribute("opacity","0")
    dep.setAttribute("transform",`translate(${ax} ${ay}) rotate(${coastDeg}) scale(1)`); dep.setAttribute("opacity","1"); depHt.setAttribute("opacity","0.34")
    if(badge){ badge.setAttribute("transform",`translate(${ax} ${BY}) scale(1)`); badge.setAttribute("opacity","1") }
    foam.setAttribute("transform",`translate(${ax} ${ay}) scale(1.1)`); foam.setAttribute("opacity",".3")
  }
  return {render, frozen}
}

// Ellipses de relief (Martinique uniquement)
const MQ_RELIEF = [[14.79,-61.10,24],[14.74,-61.10,18],[14.70,-61.07,20],[14.52,-61.06,15],[14.47,-60.92,12]]

export default function WorldMapView({
  beaches, island, updatedAt, erddapTimestamp, source, lang, onOpenBeach, onPremium, onClose, rootMode, track, initialZone, warm, onCaptureEmail, arrivals, topInset=0, onOpenPro, isPremium=false, forecastByBeach=null, onShare=null, seasonOutlook=null,
  staleOfferSuppressed=false,
  onAccess=null, onEnableNotif=null, alertsOn=null, dataReady=true, previewBeach=null,
  onFind=null,
  // SARG-8H-H6 : contrôles migrés du Header (invisible sous cette racine z1020).
  // null = non transmis (rollback ?mapchrome=0 côté parent) → chrome inchangée.
  onIslandChange=null, onLangToggle=null, langNext=null, theme=null, onThemeToggle=null,
}){
  // Fraîcheur satellite (mission #39) : prédicats partagés 12h/36h sur l'observation erddap —
  // plus de prédicat local divergent ; âge affiché = observation satellite uniquement.
  const [wmDecisionAvailable, wmSatColor, wmSatLbl, wmSatAge, wmFreshDelay] = worldMapFreshness(source, erddapTimestamp, lang);
  // État DATÉ (12–36 h) : la mesure n'est plus courante mais reste réelle. On
  // garde l'information plage (nom + DERNIER état observé + âge), toujours datée
  // et jamais présentée comme actuelle. >=36 h / inconnu → null (masquage
  // historique inchangé : aucun état daté n'est inventé). Rollback : ?datedobs=0.
  const datedObsOff = (()=>{try{return /[?&]datedobs=0/.test(window.location.search)}catch(_){return false}})();
  const wmDated = datedObsOff ? null : datedObservationView({ source, erddapTimestamp }, lang);
  // Scalaire pour les deps de useMemo : wmDated est un objet recréé à chaque rendu.
  const wmDatedActive = wmDated != null;
  // Montrable DATÉ <36 h (décision 2026-12-21) : verdict/prévision/pins affichés
  // avec âge réel ; suspension seulement >=36 h/inconnu. wmDecisionAvailable
  // (<12 h) reste le marqueur « courant/en direct » pour les libellés live.
  const wmShowable = wmDecisionAvailable || wmDatedActive;
  const [, setMapFreshnessTick] = useState(false);
  useEffect(()=>{if(wmFreshDelay!=null){const timer=setTimeout(()=>setMapFreshnessTick(tick=>!tick),wmFreshDelay);return()=>clearTimeout(timer)}},[wmFreshDelay]);
  // V2 est reversible sans redeploy: le holdout conserve la surface historique.
  const mapV2=(()=>{try{return !/[?&]sguxv2=0(?:&|$)/.test(window.location.search)}catch(_){return true}})()
  // Entrée B2B discrète sur la carte (découvrabilité Pro). Rollback : ?promap=0.
  const proMapOff = (()=>{try{return /[?&]promap=0/.test(window.location.search)}catch(_){return false}})()
  // Prévision 7j sur la carte = bénéfice Premium n°1 (le « waouh » qui retire les
  // cadenas pour un client payant). Rollback : ?mapforecast=0 → revient au teaser
  // verrouillé pour TOUT le monde. La donnée affichée reste 100% RÉELLE (forecastByBeach,
  // composite ERDDAP+forecast) ou absente (pin gris) — JAMAIS fabriquée (loi du moat).
  const mapForecastOff = (()=>{try{return /[?&]mapforecast=0/.test(window.location.search)}catch(_){return false}})()
  const mapPremium = !!isPremium && !mapForecastOff && wmShowable
  // Contrôles compte + notifications VISIBLES sur l'accueil-carte. Avant : le Header
  // standard (cloche + « Mon accès ») était rendu SOUS la chrome fixed de la carte
  // (zIndex 10) → invisible ; on ne pouvait ni activer les alertes ni gérer/résilier
  // son abonnement depuis l'écran principal. Verdict panel adverse : NE PAS enterrer
  // sous un menu ≡ (ça recrée l'invisibilité + cache la résiliation) → 2 boutons
  // sticker DIRECTEMENT visibles. Rollback : ?mapnav=0. rootMode only (accueil-carte ;
  // hors rootMode le Header réel est visible au-dessus).
  const mapNavOff = (()=>{try{return /[?&]mapnav=0/.test(window.location.search)}catch(_){return false}})()
  const showMapNav = rootMode && !mapNavOff && (onAccess || onEnableNotif)
  // SARG-8H-H6 : suite de la migration ci-dessus — le Header standard perdait
  // AUSSI segment îles / langue / thème sous la racine fixed de la carte (même
  // cause, mesurée en prod 6 domaines : clics réels en timeout). On les rend
  // dans la chrome carte : segment MQ/GP à gauche de la rangée cluster (zone
  // libre, même top que le cluster), stickers thème+langue dans le cluster.
  // rootMode only (même garde que showMapNav) ; props nulles = pas de rendu.
  const showMapIsland = rootMode && !!onIslandChange
  const showMapLang = rootMode && !!onLangToggle && !!langNext
  const showMapTheme = rootMode && !!onThemeToggle
  const notifGranted = (()=>{try{return typeof Notification!=="undefined" && Notification.permission==="granted"}catch(_){return false}})()
  // Cloche = interrupteur ON/OFF : plein si alertes actives (permission + pas opt-out), barré
  // sinon. `alertsOn` (piloté par le parent) prime ; fallback = permission navigateur seule.
  const bellOn = alertsOn!=null ? !!alertsOn : notifGranted
  const [premiumHint, setPremiumHint] = useState(false)
  // Mode « dérive Premium » sur les jours futurs : échouage en BOUCLE (sensation
  // d'arrivée continue) + halo qui pulse sur les plages prévues touchées + badge
  // « touchée J+N » + sens de dérive. Tout piloté par la donnée RÉELLE (days[day]/drift/
  // firstHit) — jamais de trajectoire inventée. Rollback : ?mapdrift=0 → retombe sur
  // l'échouage once+fade + pins statiques (= comportement gratuit/aujourd'hui).
  const mapDriftOff = (()=>{try{return /[?&]mapdrift=0/.test(window.location.search)}catch(_){return false}})()
  // « La Frise » (panel UX 2026-06-30) : prévision 7j GLANCEABLE sans slider — frise
  // 6 cases dans le tooltip de la plage tapée + badge « bascule J+N » ambiant sur les
  // pins. Supprime les 2 bannières superposées + le hint « fais glisser ». Le slider
  // reste câblé mais OPTIONNEL. Rollback : ?mapfrise=0 → ancien comportement (slider
  // primaire + 2 bannières). Donnée 100% réelle (days/conf/firstHit/drift), 0 fabrication.
  const mapFriseOff = (()=>{try{return /[?&]mapfrise=0/.test(window.location.search)}catch(_){return false}})()
  const friseOn = mapPremium && !mapFriseOff
  // Couche DÉCISION — « où aller plutôt » (plan B, loi anti-cul-de-sac) : si la plage
  // tapée est moderate/avoid le jour AFFICHÉ, on propose la plage PROPRE la plus proche
  // (haversine), tapable. Basé sur le statut du jour VISIBLE uniquement (gratuit = figé
  // J0 = data publique, zéro fuite de prévision premium). Rollback : ?mapdecide=0.
  const mapDecideOff = (()=>{try{return /[?&]mapdecide=0/.test(window.location.search)}catch(_){return false}})()
  // Carte partageable (boucle virale, growth) : bouton « partager ma plage » sur la plage
  // sélectionnée → carte canvas golden-hour spoiler-free (réutilise shareBeachCard du parent,
  // navigator.share natif). Rollback : ?mapshare=0.
  const mapShareOff = (()=>{try{return /[?&]mapshare=0/.test(window.location.search)}catch(_){return false}})()
  // Dead/rage-click carte (audit : carte = surface la + tapée-sans-réponse) : cibles tactiles
  // pins ≥44px (hit-zone transparente élargie, art inchangé) + noms de plage TAPABLES (le nom
  // à côté du pin invite le tap → ouvre la fiche). Purement additif. Rollback : ?mappinhit=0 / ?maplabeltap=0.
  const mapPinHitOff = (()=>{try{return /[?&]mappinhit=0/.test(window.location.search)}catch(_){return false}})()
  const mapLabelTapOff = (()=>{try{return /[?&]maplabeltap=0/.test(window.location.search)}catch(_){return false}})()
  // Clavier/lecteur d'écran : les pins SVG sont pointer-only par nature. Une couche
  // HTML invisible (1 seul arrêt de tabulation, flèches = navigation, Entrée = fiche)
  // rend TOUTES les plages atteignables au clavier et nommées pour les lecteurs d'écran.
  // Purement additive : aucun changement visuel ni tactile. Rollback : ?mappinkbd=0.
  const mapPinKbdOff = (()=>{try{return /[?&]mappinkbd=0/.test(window.location.search)}catch(_){return false}})()
  // Dead-click chrome carte : la pastille EN-DIRECT (preuve) et le sticker compte-propres
  // sont tapés-sans-réponse → pill → page fiabilité (région-correcte) ; sticker → nearMe().
  const mapLiveTapOff = (()=>{try{return /[?&]maplivetap=0/.test(window.location.search)}catch(_){return false}})()
  const mapCleanTapOff = (()=>{try{return /[?&]mapcleantap=0/.test(window.location.search)}catch(_){return false}})()
  // Porte d'offre honnête quand le verdict satellite est suspendu (mission
  // SARG-STALE-OFFER-CTA-6DOMAINS-20261124). Correctif UNIQUE ici : les six domaines
  // rendent ce même composant partagé. Quand wmDecisionAvailable=false (observation
  // stale ou inconnue), aucun verdict/prévision n'est publié et un non-Premium voit
  // une entrée vers l'offre EXISTANTE via onPremium. Rollback : ?wmstaleoffer=0.
  // SARG-CRO-PAYWALL-TRIGGER-20261210-01 : en variante value, le bandeau stale
  // est supprimé APRÈS que l'offre du moment de valeur a réellement été montrée
  // (sinon il reste la porte de secours). ?wmstaleoffer=0 le coupe toujours.
  const staleOfferOff = staleOfferSuppressed===true || (()=>{try{return /[?&]wmstaleoffer=0/.test(window.location.search)}catch(_){return false}})()
  // Lisibilité labels carte (grief fondateur 2026-07-02) : le nom blanc + le statut sont posés
  // sur le fond carte (vert/violet/orange) avec un simple glow d'ombre → lavés sur les zones
  // claires. Scrim sombre translucide DERRIÈRE le texte = contraste garanti quelle que soit la
  // zone (loi plancher contraste). Posé sur un WRAPPER interne (l'outer .sg-maplabel est
  // force-strippé sans fond par le skin comic, cf. app-runtime.css:217). Rollback ?maplabelscrim=0.
  const mapLabelScrimOff = (()=>{try{return /[?&]maplabelscrim=0/.test(window.location.search)}catch(_){return false}})()
  // Anti dual-H1 (grief fondateur 2026-07-02) : quand une fiche plage est ouverte (selected), le
  // titre île « RÉGION NJ » + la jauge « N plages propres » se masquent → un seul titre dominant
  // à l'écran (la fiche). Réapparaissent dès qu'aucune plage n'est sélectionnée. La géoloc reste
  // joignable par le chip bas « près de moi ». Rollback ?maptitle=0 → toujours visible (état actuel).
  const mapTitleOff = (()=>{try{return /[?&]maptitle=0/.test(window.location.search)}catch(_){return false}})()
  // Dead-click carte (audit UX 2026-07-01 : 56+11 clics morts/rapport sur le fond SVG). Deux causes,
  // deux remèdes : (1) un pan finit par un clic fantôme → il ne fait plus rien (suppressBgClickRef) ;
  // (2) un tap FRANC sans sélection tombait dans le vide (océan / île / tache de sargasses, toutes en
  // pointer-events:none) alors que l'utilisateur visait une plage → on l'accroche à la plage la plus
  // proche du doigt (≤90px écran) : verdict au lieu du vide, jamais un cul-de-sac. Rollback ?mapsnap=0.
  const mapSnapOff = (()=>{try{return /[?&]mapsnap=0/.test(window.location.search)}catch(_){return false}})()
  // Ping de tap fond de carte (audit UX 2026-07-02 : rapport 7j surcompte du legacy pré-fix
  // mapSnap 07-01 — bruit connu, cf. piège lag 7j). MAIS un résidu réel survit : un tap à
  // >90px de tout pin (mapSnapOff mis à part) restait 100% silencieux, zéro feedback. Un ping
  // or (satellite qui « accuse réception ») apparaît sur CHAQUE tap de fond, qu'il accroche une
  // plage ou non → plus jamais un tap dans le vide. Additif, zéro dépendance au snap 90px.
  // Rollback ?maptapfx=0.
  const mapTapFxOff = (()=>{try{return /[?&]maptapfx=0/.test(window.location.search)}catch(_){return false}})()
  // Labels carte (grief fondateur 2026-07-01) : le NOM reste À CÔTÉ DU PIN sur la côte (pas de
  // liste en haut — on se perd). Le nombre est ZOOM-AWARE (arbitré au repos par declutter) : vue
  // large île → 5 plus impactées ; dès qu'on ZOOME → toutes les alertes DANS LE VIEWPORT + les
  // plages PROPRES (vertes) que la place libérée permet d'afficher. Rollback ?maplabelcap=0 → lève
  // le cap large ; ?mapgreen=0 → ne nomme JAMAIS les plages propres (retour aux impactées seules).
  const mapLabelCapOff = (()=>{try{return /[?&]maplabelcap=0/.test(window.location.search)}catch(_){return false}})()
  const mapGreenOff = (()=>{try{return /[?&]mapgreen=0/.test(window.location.search)}catch(_){return false}})()
  // ── ENTRÉE CARTE « Le Veilleur scanne » (moment waouh, additif) ────────────────────────────
  // Balayage satellite qui RÉVÈLE l'île + pop-in séquencé des pins (comic) + iris du Veilleur
  // qui balaie puis se pose. ~1,3 s, UNE SEULE fois par montage, strictement décoratif.
  // Rollback : ?mapscan=0 → pins visibles immédiatement, zéro animation (état historique exact).
  // reduced-motion = PLANCHER DUR : aucune frame d'animation, tout est visible à l'arrivée.
  // Aucune donnée inventée : le balayage ne peint AUCUN pin, nombre ou statut — il révèle
  // uniquement ce qui est déjà câblé (île réelle + pins réels).
  const mapScanOff = (()=>{try{return /[?&]mapscan=0/.test(window.location.search)}catch(_){return false}})()
  // prefers-reduced-motion LU AU RENDU (pas seulement en useEffect) : reduceRef est peuplé
  // après le 1er paint → sans cette lecture synchrone, une frame d'entrée s'animerait quand même.
  const [rmSync] = useState(()=>{ try{ return typeof window!=="undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion:reduce)").matches }catch(_){ return false } })
  const [scanPlayed, setScanPlayed] = useState(false) // une seule fois : le pop-in ne se rejoue pas
  const relHref = (island==="mq"||island==="gp") ? "/fiabilite/" : (lang==="es" ? "/fiabilidad/" : "/reliability/")
  const _relGo = ()=>{ try{track&&track("sg_map_live_tap",{island})}catch(_){}; try{window.location.href=relHref}catch(_){} }
  // INP/perf pan : writeCam lit getBoundingClientRect à CHAQUE frame de pan (reflow). On met
  // en cache le rect UNIQUEMENT pendant un geste actif (frais au pointerdown, purgé au pointerup)
  // → le conteneur ne bouge pas pendant un geste, donc c'est sûr ; hors geste = lecture live.
  // Rollback : ?rectcache=0. (Ne touche PAS la math d'ancrage pinch/wheel, correctness-critique.)
  const rectCacheOff = (()=>{try{return /[?&]rectcache=0/.test(window.location.search)}catch(_){return false}})()
  const gestRectRef = useRef(null)
  // (Swipe-to-scrub retiré 2026-06-30 : conflit avec le pan de la carte, confirmé fondateur.)
  // Hub « Ma semaine » (« La Vigie », panel 2026-06-30) : l'encart digest devient tapable ->
  // ouvre le hub prévision premium (lazy). Rollback : ?weekhub=0 (l'encart redevient un simple
  // résumé non cliquable, état actuel exact) ; ?weekhubseason=0 masque le seul BLOC 5 planner.
  const weekhubOff = (()=>{try{return /[?&]weekhub=0/.test(window.location.search)}catch(_){return false}})()
  const weekhubSeasonOff = (()=>{try{return /[?&]weekhubseason=0/.test(window.location.search)}catch(_){return false}})()
  const whctaOff = (()=>{try{return /[?&]whcta=0/.test(window.location.search)}catch(_){return false}})()
  const [showHub, setShowHub] = useState(false)
  const digestBtnRef = useRef(null) // restauration du focus à la fermeture du hub
  // Aperçu vendeur B2B : ?preview_name=<hôtel> → carte « Partenaire (aperçu) » flottante,
  // pour montrer à un hôtelier (depuis /pro/espace/) comment il apparaîtra. L'argent ne
  // touche JAMAIS le verdict — encart `sponsored`/aperçu, le verdict reste 100% data.
  const previewHotel = (()=>{try{const m=window.location.search.match(/[?&]preview_name=([^&]+)/);return m?decodeURIComponent(m[1]).replace(/[<>]/g,"").slice(0,48):null}catch(_){return null}})()
  const wrapRef    = useRef(null)
  const worldRef   = useRef(null)  // <g id="world"> — transform mis à jour en RAF
  const camRef     = useRef({ tx:0, ty:0, k:1 })
  const rafRef     = useRef(0)
  const animRef    = useRef(0)
  const ptrsRef    = useRef({})
  const pinchRef   = useRef(null)
  const lastTapRef = useRef(0)
  // Un pan se termine par un `click` fantôme sur le SVG → sans garde il compterait comme
  // clic mort ET (pire) déclencherait le snap-plage. Posé au pointerup si le doigt a bougé,
  // purgé au pointerdown suivant et lu (puis reset) par le clic de fond.
  const suppressBgClickRef = useRef(false)
  // Snap-plage différé (~260ms) pour distinguer un tap simple (→ snap) d'un double-tap (→ zoom) :
  // un 2ᵉ clic de fond dans la fenêtre annule le snap et laisse le double-tap-zoom opérer.
  const bgSnapTimerRef = useRef(null)
  const tagTimerRef= useRef(null)
  const hintTimerRef= useRef(null)  // hint Premium one-shot au déverrouillage du scrub
  const reduceRef  = useRef(false)
  const labelLayerRef = useRef(null)
  const bakeRef    = useRef(null)  // <svg> source du monde statique → rasterisé en bitmap (Stage 2)
  const bakedObjUrlRef = useRef(null)  // objectURL du PNG baké (toBlob) → à révoquer (anti-leak)
  const pendingBakedUrlRef = useRef(null) // bitmap prêt, conservé jusqu'au premier geste
  const mapInteractedRef = useRef(false) // le SVG initial reste le rendu LCP ; raster après interaction
  const fxRef      = useRef(null)  // couche live des effets d'échouage (au-dessus du monde baké)
  const fieldRef   = useRef(null)  // couche live du champ de sargasses au large (dérive lente)
  const audioRef   = useRef(null)  // AudioContext (lazy, débloqué au 1er geste)
  const audioUnlockedRef = useRef(false)
  const mutedRef   = useRef(false)
  const [muted, setMuted] = useState(false)
  const [soundReplay, setSoundReplay] = useState(0) // bump au 1er geste → rejoue l'échouage AVEC le son

  // Débloque l'AudioContext (les navigateurs le tiennent « suspended » tant qu'aucun geste
  // utilisateur) — à appeler depuis un handler de geste. Idempotent.
  const ensureAudio = useCallback(()=>{
    try{
      if(!audioRef.current){ const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return null; audioRef.current=new AC() }
      if(audioRef.current.state==="suspended") audioRef.current.resume()
    }catch(_){ return null }
    return audioRef.current
  },[])

  // « BOUMP / SHROUMP » d'échouage : thump grave (sine 155→56 Hz) + lavage de bruit filtré
  // (la sargasse qui s'étale sur le sable). 100 % synthétisé WebAudio — zéro asset, zéro IA.
  // Gaté : audio débloqué (geste) + pas mute + pas reduced-motion. Doux, one-shot, non bloquant.
  const playBoump = useCallback((strength=1)=>{
    if(mutedRef.current||reduceRef.current) return
    const ac=audioRef.current
    if(!ac||ac.state!=="running") return
    try{
      const now=ac.currentTime, s=Math.max(.4,Math.min(1.3,strength))
      const o=ac.createOscillator(), g=ac.createGain()
      o.type="sine"; o.frequency.setValueAtTime(155,now); o.frequency.exponentialRampToValueAtTime(56,now+.19)
      g.gain.setValueAtTime(.0001,now); g.gain.exponentialRampToValueAtTime(.22*s,now+.015); g.gain.exponentialRampToValueAtTime(.0001,now+.33)
      o.connect(g); g.connect(ac.destination); o.start(now); o.stop(now+.35)
      const dur=.26, n=Math.floor(ac.sampleRate*dur), buf=ac.createBuffer(1,n,ac.sampleRate), ch=buf.getChannelData(0)
      for(let i=0;i<n;i++){ const t=i/n; ch[i]=(Math.random()*2-1)*(1-t)*(1-t) } // bruit décroissant = « shhh »
      const ns=ac.createBufferSource(); ns.buffer=buf
      const bp=ac.createBiquadFilter(); bp.type="bandpass"; bp.frequency.value=820; bp.Q.value=.7
      const ng=ac.createGain(); ng.gain.setValueAtTime(.0001,now); ng.gain.exponentialRampToValueAtTime(.17*s,now+.03); ng.gain.exponentialRampToValueAtTime(.0001,now+.28)
      ns.connect(bp); bp.connect(ng); ng.connect(ac.destination); ns.start(now); ns.stop(now+.3)
    }catch(_){}
  },[])

  const [outline, setOutline]   = useState(null)
  const [bakedUrl, setBakedUrl] = useState(null)  // PNG data-URL du monde statique baké (GPU-composité)
  const [pinTier,  setPinTier]  = useState({})    // id→'dot'|'full' : déclutter des pins denses (zoom-aware)
  const [loadErr, setLoadErr]   = useState(false)
  const [outlineRetry, setOutlineRetry] = useState(0) // relance manuelle du contour (bouton « Réessayer » du repli)
  const [outlineDismissed, setOutlineDismissed] = useState(false) // repli refermé par l'utilisateur (✕)
  const [day,     setDay]       = useState(0)
  const [selected, setSelected] = useState(null)  // beach object enrichi
  const [tagPos,  setTagPos]    = useState(null)  // {x,y} screen pixels
  const [query,   setQuery]     = useState("")    // P7 — recherche plage par nom
  const [tapFx,   setTapFx]     = useState([])    // pings tap fond de carte {id,x,y,hit}
  const tapFxIdRef = useRef(0)
  // Couche clavier (cf. mapPinKbdOff) : index roving-tabindex + anneau de focus dessiné
  // sur le pin réellement focalisé (les boutons eux-mêmes sont invisibles).
  const [kbdPin,  setKbdPin]  = useState(0)
  const [kbdRing, setKbdRing] = useState(null)  // {id,x,y} en pixels écran
  const kbdRefs = useRef([])

  // Capture email SUR LA CARTE — la carte SVG est la vue d'accueil validée en prod, donc
  // la surface PAR DÉFAUT (décision fondateur 21/06 : capture = surface par défaut). Mêmes
  // clés que le hero (sg_email / sg_hero_email_dismiss) → capter/rejeter ici vaut partout.
  // L'email remonte via onCaptureEmail → submitLead (pipe résilient sendBeacon, levier #1).
  const [emailVal,   setEmailVal]    = useState("")
  const [emailSent,  setEmailSent]   = useState(false)
  const [emailHidden,setEmailHidden] = useState(()=>{
    try{ return !!localStorage.getItem("sg_email")||!!localStorage.getItem("sg_hero_email_dismiss") }catch{ return false }
  })
  const submitMapEmail = ()=>{
    if(!emailVal||!emailVal.includes("@")) return
    try{ localStorage.setItem("sg_email",emailVal) }catch(_){}
    try{ onCaptureEmail&&onCaptureEmail(emailVal) }catch(_){}
    try{ track&&track("sg_map_email_submit",{island}) }catch(_){}
    setEmailSent(true)
  }

  // prefers-reduced-motion
  useEffect(()=>{
    try{ reduceRef.current=window.matchMedia("(prefers-reduced-motion:reduce)").matches }catch(_){}
  },[])

  // Fin de l'entrée « scan » : le balayage et le pop-in ne vivent qu'une fois. Le minuteur
  // s'arme quand la carte a du VRAI contenu à révéler (contour chargé + pins prêts) — jamais
  // sur un écran vide. Tracking non bloquant, préfixe dédié sg_mapscan_* (whitelist à part,
  // ne touche à aucun événement sg_* existant).
  useEffect(()=>{
    if(mapScanOff||rmSync||scanPlayed) return
    if(!outline||!dataReady) return          // rien à révéler encore (fetch contour / pins)
    try{ track&&track("sg_mapscan_start",{island,lang}) }catch(_){}
    const t=setTimeout(()=>{
      setScanPlayed(true)
      try{ track&&track("sg_mapscan_done",{island,lang}) }catch(_){}
    },1400)
    return ()=>clearTimeout(t)
  },[mapScanOff,rmSync,scanPlayed,outline,dataReady,island,lang,track])

  // Charge le contour côtier régional — avec reprise : un échec réseau
  // transitoire ne doit PAS tuer la carte pour la session. Avant, un seul
  // échec → loadErr → `return null` = carte noire vide, sans recours
  // (constaté en direct 2026-12-10 : aucun contour, aucun marqueur).
  // Reprise : timeout 8 s + 2 relances auto à 1,2 s, puis repli visible
  // avec bouton « Réessayer » (outlineRetry). Aucun verdict/score inventé :
  // le repli dit seulement que le contour est indisponible.
  const OUTLINE_TIMEOUT_MS=8000, OUTLINE_RETRIES=2, OUTLINE_RETRY_DELAY_MS=1200
  useEffect(()=>{
    setOutline(null); setLoadErr(false); setOutlineDismissed(false); setSelected(null); setTagPos(null)
    let cancelled=false, timer=null, ctrl=null
    const load=(attempt)=>{
      ctrl=new AbortController()
      const to=setTimeout(()=>{ try{ctrl.abort()}catch(_){} },OUTLINE_TIMEOUT_MS)
      fetch(`/data/region-outlines/${island}.json`,{signal:ctrl.signal})
        .then(r=>{ if(!r.ok) throw new Error("outline "+r.status); return r.json() })
        .then(d=>{ if(!cancelled) setOutline(d) })
        .catch(()=>{ if(cancelled) return; if(attempt<OUTLINE_RETRIES){ timer=setTimeout(()=>load(attempt+1),OUTLINE_RETRY_DELAY_MS) } else { try{track&&track("sg_map_outline_error",{island})}catch(_){}; setLoadErr(true) } })
        .finally(()=>{ try{clearTimeout(to)}catch(_){} })
    }
    load(0)
    return ()=>{ cancelled=true; if(timer) clearTimeout(timer); try{ctrl&&ctrl.abort()}catch(_){} }
  },[island,outlineRetry])

  // Grille satellite AFAI (la matière sur l'eau) — pour la dessiner sur la carte SVG.
  const[afaiGrid,setAfaiGrid]=useState(null)
  useEffect(()=>{
    fetch("/api/copernicus/sargassum-grid.json").then(r=>r.json())
      .then(d=>{if(d&&d.points&&d.points.length)setAfaiGrid(d)}).catch(()=>{})
  },[])
  // Couche AFAI DATÉE (12–36 h) : la grille porte désormais l'horodatage de
  // l'observation (erddapTimestamp). En 12–36 h on garde la couche VISIBLE mais
  // estompée avec une horloge « il y a X h » ; sans horodatage valide elle reste
  // masquée comme avant (fail-safe). Aucun seuil modifié (12 h/36 h partagés).
  // Rollback : ?afaigrid=0.
  const afaiGridOff = (()=>{try{return /[?&]afaigrid=0/.test(window.location.search)}catch(_){return false}})()
  const afaiGridState = afaiGridDisplayState(afaiGrid, { now: Date.now(), decisionAvailable: wmDecisionAvailable, flagOff: afaiGridOff, lang })
  const afaiGridVisible = afaiGridState.mode !== "hidden"
  const [, setAfaiGridTick] = useState(false)
  useEffect(()=>{
    if(afaiGridState.nextChangeAt==null) return
    const delay=Math.max(0, afaiGridState.nextChangeAt - Date.now() + 50)
    const timer=setTimeout(()=>setAfaiGridTick(tick=>!tick), delay)
    return ()=>clearTimeout(timer)
  },[afaiGridState.nextChangeAt])

  // toVB(lat,lng) → [vx,vy] dans l'espace viewBox 800×600
  const toVB = useMemo(()=>{
    if(!outline) return null
    const{proj,bbox}=outline
    return(lat,lng)=>[
      proj.offX+(lng-bbox.minLng)*proj.kx*proj.sc,
      proj.offY+(bbox.maxLat-lat)*proj.sc,
    ]
  },[outline])

  // Liste des plages enrichies : position viewBox + prévision RÉELLE J0-J5.
  // days[0] = statut du jour autoritatif (b.status, avec override communautaire).
  // days[1..5] = prévision RÉELLE (forecastByBeach, composite ERDDAP+forecast) si
  // disponible, sinon `null` → pin gris « donnée non disponible » (loi du moat :
  // jamais de couleur fabriquée). Ces jours ne sont LUS que par un Premium ayant
  // déverrouillé le scrub → zéro régression pour le gratuit (figé à J0).
  const beachList = useMemo(()=>{
    if(!toVB) return []
    const isEUR = island==="mq"||island==="gp"
    const islandPrefix = isEUR?island:""
    return(beaches||[])
      .filter(b=>b&&b.lat!=null&&b.lng!=null&&(isEUR?b.island.startsWith(island):true))
      .map(b=>{
        const[vx,vy]=toVB(b.lat,b.lng)
        const entry=wmShowable&&forecastByBeach&&forecastByBeach[b.id]
        const fc=entry&&entry.d // série jour-par-jour [{st,c,date}]
        // Décision courante (<12 h) OU dernier état DATÉ (12–36 h, wmDated) : le
        // second n'est jamais un verdict actuel (label = âge, pin daté).
        const datedStatus=!wmDecisionAvailable&&wmDatedActive
        const currentStatus=(wmDecisionAvailable||datedStatus)&&b.status||null
        const days=[currentStatus]
        const conf=[null]
        // PERSISTANCE (décision fondateur 2026-06-30) : un jour sans prévision NE reste
        // PLUS gris muet — on reporte le dernier statut connu (« on s'attend à la même
        // chose »), avec une CONFIANCE BASSE explicite (point creux/pointillé dans la
        // frise + 'indicatif'). C'est une vraie méthode (persistance, comme forecast.cjs),
        // PAS une invention : on n'affiche jamais un statut tiré du néant, seulement la
        // continuité de la mesure du jour, dégradée honnêtement avec l'horizon.
        for(let d=1;d<6;d++){
          const cell=fc&&fc[d]
          let st=cell&&cell.st?cell.st:null
          let cf=cell&&cell.c!=null?cell.c:null
          if(st==null){ st=days[d-1]; if(st!=null) cf=Math.max(8,Math.round((conf[d-1]!=null?conf[d-1]:35)*0.78)) } // report + confiance qui décroît
          days.push(st)
          conf.push(cf)
        }
        // Premier jour d'échouage prévu (réel) : index du 1er 'avoid' dans la série,
        // sinon arrivalDay du signal d'arrivée. Sert au badge « touchée J+N ».
        let firstHit=null
        for(let d=0;d<days.length;d++){ if(days[d]==="avoid"){ firstHit=d; break } }
        if(firstHit==null&&entry&&entry.arrivalDay!=null&&entry.arrivalDay>=1&&entry.arrivalDay<6) firstHit=entry.arrivalDay
        return{
          ...b,
          ...(!wmShowable?{score:null,afai:null}:{}),
          status:currentStatus,vx,vy,days,conf,fc:fc||null,
          drift:(entry&&entry.drift)||null,
          firstHit,
        }
      })
  },[beaches,island,toVB,forecastByBeach,wmDecisionAvailable,wmDatedActive,wmShowable])

  // Retire le tooltip si le modèle cesse de pouvoir justifier une décision.
  useLayoutEffect(()=>{if(!wmShowable)setSelected(null)},[wmShowable])

  // Couche clavier : garde l'index roving dans les bornes quand la liste change
  // (données ou île) et remet le focus au premier pin quand on change d'île.
  useEffect(()=>{ setKbdPin(i=>Math.min(i, Math.max(0, beachList.length-1))) },[beachList.length])
  useEffect(()=>{ setKbdPin(0); setKbdRing(null) },[island])

  // Couche sargasses : points satellite AFAI projetés sur la scène SVG, colorés par
  // intensité. Même filtre île que la carte Leaflet (split lat 15.5 = grille Caraïbe
  // partagée MQ/GP). Seuil 0.10 = on ne dessine QUE le sargasse réel (la mer propre
  // reste propre, pas de voile vert parasite). Filtre viewport = on jette les points
  // hors-écran (la grille couvre toute la Caraïbe).
  // Champ de sargasses NEARSHORE (donnée satellite AFAI) pour la couche LIVE, en vue ÎLE (k=1).
  // Seuil 0.10. Cull SERRÉ-ÎLE : on ne montre QUE le sargasse PROCHE de la côte/île — pas les bancs
  // au large « inutiles » (fondateur 22/06 soir). `near` = LOD détaillé. Cap = anti-clutter.
  const sargCells = useMemo(()=>{
    if(!afaiGridVisible||!toVB||!afaiGrid||!afaiGrid.points) return []
    const isMQGP=island==="mq"||island==="gp"
    const pts=isMQGP?afaiGrid.points.filter(p=>island==="gp"?p[0]>=15.5:p[0]<15.5):afaiGrid.points
    const out=[]
    for(const[lat,lng,afai]of pts){
      if(afai<0.10) continue
      const[vx,vy]=toVB(lat,lng)
      if(vx<-60||vx>860||vy<-60||vy>660) continue // serré-île : nearshore only, pas les bancs au large
      out.push({vx,vy,afai, near:Math.hypot(vx-400,vy-300)<240, seed:Math.round(vx*7+vy*13)})
    }
    out.sort((a,b)=>b.afai-a.afai)
    return out.slice(0,48)
  },[afaiGrid,island,toVB,afaiGridVisible])

  // P7 — recherche : plages dont le nom matche la requête (max 6).
  const matches = useMemo(()=>{
    const lq=query.trim().toLowerCase()
    if(!lq) return []
    return beachList.filter(b=>(b.name||"").toLowerCase().includes(lq)).slice(0,6)
  },[query,beachList])

  // IDs des plages CANDIDATES à un label NOM à côté du pin. Le NOMBRE réellement affiché est
  // arbitré AU REPOS par le déclutter (zoom-aware) : vue large île → 5 plus impactées ; dès qu'on
  // ZOOME → alertes du viewport PUIS plages propres (rank clean=2, donc jamais avant les alertes,
  // ni en vue large où le cap 5 est saturé par les impactées). On rend donc ici toutes les
  // impactées + (sauf ?mapgreen=0) toutes les propres ; le déclutter cache le surplus/le hors-champ.
  const labeledIds = useMemo(()=>{
    const ids=new Set()
    if(!beachList.length) return ids
    beachList.forEach(b=>{ const st=b.days[day]
      if(st==="moderate"||st==="avoid"||(!mapGreenOff&&st==="clean")) ids.add(b.id) })
    return ids
  },[beachList,day,mapGreenOff])

  // Ellipses de relief en coordonnées viewBox (MQ only)
  const reliefEls = useMemo(()=>{
    if(!toVB||island!=="mq") return []
    return MQ_RELIEF.map(([lat,lng,rx])=>{ const[vx,vy]=toVB(lat,lng); return{vx,vy,rx} })
  },[toVB,island])

  // ─── BAKE (Stage 2) : le monde STATIQUE (côte floutée + sargasses + relief + yole) est
  // rasterisé UNE fois en PNG 2.5×, puis affiché comme <image> GPU-composité. Pendant pan/zoom
  // le navigateur ne fait que translater/scaler une texture → zéro re-raster du flou/des cercles
  // (le coût/frame qui ramait sur GPU mobile). Les pins restent SVG vivants (funnel + couleur du
  // jour). Échec (taint canvas / sérialisation) → bakedUrl=null → fallback SVG live (Stage 1).
  useEffect(()=>{
    const svg=bakeRef.current
    if(!svg||!outline){ setBakedUrl(null); return }
    let cancelled=false, idle=null
    // Résolution du bake CALÉE sur le DPR réel de l'appareil (borné [2 ; 2,5]) au lieu
    // d'un 2,5× fixe : un écran 2× (beaucoup d'Android + iPhone SE/anciens) ne PEUT PAS
    // afficher plus de 2× → baker à 2,5× y était du sur-échantillonnage invisible qui
    // coûtait ~36 % de raster en plus (sérialisation + drawImage + encode PNG). On plafonne
    // à 2,5× (inchangé sur les iPhone 3×, nettes) et on plancher à 2× (jamais plus flou
    // qu'avant). Gain main-thread net sur les appareils ≤2,5×, ZÉRO régression visuelle.
    const S=Math.min(2.5,Math.max(2,(typeof devicePixelRatio!=="undefined"&&devicePixelRatio)||2)), W=Math.round(800*S), H=Math.round(600*S)
    // Le bake (sérialisation SVG + Image decode + drawImage 2.5× + toDataURL PNG) est un GROS
    // bloc main-thread — profilé comme le hotspot n°1 du mount (~282 ms non-throttlé, ~1 s sous
    // 4× CPU mobile). On le DIFFÈRE à l'idle : le SVG live (Stage 1) peint et reste interactif
    // d'abord (= le fallback bakedUrl=null déjà en place), puis le bake se fait HORS fenêtre
    // critique et swappe la texture GPU. Rendu final + optim pan/zoom inchangés ; seul le TIMING
    // change → LCP/TTI/TBT améliorés. Échec/annulation → on reste sur le SVG live (zéro régression).
    const runBake=()=>{
      if(cancelled) return
      let xml
      try{ xml=new XMLSerializer().serializeToString(svg) }catch(_){ return }
      xml=xml.replace('<svg ',`<svg width="${W}" height="${H}" `) // viewBox 800×600 reste → raster net 2.5×
      const img=new Image()
      img.onload=()=>{
        if(cancelled) return
        try{
          const cv=document.createElement('canvas'); cv.width=W; cv.height=H
          cv.getContext('2d').drawImage(img,0,0,W,H)
          // toBlob (ASYNC, encode PNG hors-thread principal) au lieu de toDataURL (SYNCHRONE,
          // bloquait ~2,2 s sous 4× CPU = le hotspot du mount). Même image → objectURL au lieu
          // de data-URL (qu'on révoque pour éviter la fuite mémoire). Échec → fallback SVG live.
          cv.toBlob(blob=>{
            if(cancelled){ return }
            if(!blob){ setBakedUrl(null); return }
            const url=URL.createObjectURL(blob)
            if(cancelled){ URL.revokeObjectURL(url); return }
            // Décoder le bitmap AVANT de swapper SVG→<image> : sinon le décodage se fait
            // paresseusement quand le <image> peint la 1re frame → 1 frame de vide (la côte
            // « clignote »). On pré-décode hors-thread puis on commit. Tout échec commit
            // quand même (jamais de carte blanche : sémantique fallback inchangée).
            const commit=()=>{
              if(cancelled){ URL.revokeObjectURL(url); return }
              if(bakedObjUrlRef.current) URL.revokeObjectURL(bakedObjUrlRef.current)
              bakedObjUrlRef.current=url
              // Le bake est une optimisation de pan/zoom, pas le rendu initial. Le laisser
              // remplacer le SVG au repos le faisait devenir le LCP mobile tardif (image
              // blob). On garde donc le même SVG visible jusqu'au premier geste utilisateur;
              // dès ce geste, le bitmap déjà décodé prend le relais sans changer le design.
              if(mapInteractedRef.current) setBakedUrl(url)
              else pendingBakedUrlRef.current=url
            }
            const pre=new Image()
            pre.onload=()=>{ (pre.decode?pre.decode():Promise.resolve()).then(commit,commit) }
            pre.onerror=commit
            pre.src=url
          },'image/png')
        }catch(_){ if(!cancelled) setBakedUrl(null) }
      }
      img.onerror=()=>{ if(!cancelled) setBakedUrl(null) }
      img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml)
    }
    if(typeof requestIdleCallback==="function") idle=requestIdleCallback(runBake,{timeout:2000})
    else idle=setTimeout(runBake,300)
    return ()=>{ cancelled=true; try{ (typeof cancelIdleCallback==="function"?cancelIdleCallback:clearTimeout)(idle) }catch(_){} }
  },[outline,reliefEls,island])  // le champ sargasses n'est plus baké → retiré des deps

  // Révoque l'objectURL du PNG baké au démontage (anti-leak mémoire).
  useEffect(()=>()=>{ if(bakedObjUrlRef.current){ try{ URL.revokeObjectURL(bakedObjUrlRef.current) }catch(_){} bakedObjUrlRef.current=null } },[])

  // ─── CAMÉRA ────────────────────────────────────────────────────────────────
  // Vue par défaut = ÎLE GRANDE et centrée (décision fondateur 22/06 soir : la vue régionale
  // rapetissait trop l'île + montrait des bancs au large « inutiles » → on revient à l'île pleine).
  const K_MIN=0.85, K_MAX=5.0

  const clampCam=useCallback(()=>{
    const c=camRef.current
    c.k=Math.max(K_MIN,Math.min(K_MAX,c.k))
    const m=200
    c.tx=Math.max(400-800*c.k+m,Math.min(m,c.tx))
    c.ty=Math.max(300-600*c.k+m,Math.min(m,c.ty))
  },[])

  // Déclutter screen-space : empêche les labels de se chevaucher (noms + verdicts
  // empilés type « Anse Mitan/Anse Dufour » illisibles). Priorité : plage
  // sélectionnée > pire statut (avoid>moderate>clean) > nord→sud.
  // COÛTEUX : lit offsetWidth/Height → force un reflow. On le SORT du chemin chaud
  // du pan/zoom : writeCam ne fait que repositionner (zéro lecture layout) à chaque
  // frame, et le déclutter ne tourne qu'AU REPOS (débounce 90ms après le dernier
  // geste). Sans ça, sur mobile (Safari) le pan saccadait ET les noms clignotaient
  // frame à frame (recalcul de visibility chaque RAF) → ressenti « carte buggée ».
  const declutterRef=useRef(0)
  const declutter=useCallback(()=>{
    const layer=labelLayerRef.current; if(!layer) return
    const wrap=wrapRef.current
    const W=(wrap&&wrap.clientWidth)||0, H=(wrap&&wrap.clientHeight)||0
    // Zoom-aware (grief fondateur 2026-07-01) : vue LARGE (île entière, k≈1) → cap aux 5 plages
    // les plus impactées, IMPACTÉES SEULES (les vertes n'encombrent pas la côte) ; dès qu'on ZOOME
    // → alertes DU VIEWPORT + plages PROPRES que la place libérée permet. Rollback ?maplabelcap=0
    // → lève le cap large ET montre les vertes quel que soit le zoom.
    const camK=camRef.current.k
    const wide = camK<=1.35
    const MAX = mapLabelCapOff ? Infinity : (wide ? 5 : 14)
    const els=layer.querySelectorAll('[data-vx]')
    const RANK={avoid:0,moderate:1,clean:2}
    const boxes=[]
    els.forEach(el=>{
      const w=el.offsetWidth, h=el.offsetHeight
      const L=parseFloat(el.style.left)||0, T=parseFloat(el.style.top)||0
      // Dans le viewport ? (le label pointe vers le haut depuis le pin → marge tolérante en haut)
      const inView = (W===0||H===0) ? true : (L>=-30 && L<=W+30 && T>=-10 && T<=H+50)
      boxes.push({el, inView, sel:el.dataset.sel==='1', rank:RANK[el.dataset.status]??3,
        vy:parseFloat(el.dataset.vy)||0,
        l:L-w/2-4, r:L+w/2+4, t:T-h-4, b:T+4})
    })
    // Tri = priorité : sélectionnée d'abord, puis GRAVITÉ (avoid=rouge < moderate=jaune < clean=vert),
    // puis nord→sud. Les rouges/jaunes sont donc TOUJOURS traitées avant les vertes.
    boxes.sort((a,b)=> a.sel!==b.sel ? (a.sel?-1:1) : (a.rank!==b.rank ? a.rank-b.rank : a.vy-b.vy))
    const kept=[]
    boxes.forEach(bx=>{
      if(!bx.inView){ bx.el.style.visibility='hidden'; return }
      const impacted = bx.rank<=1  // rouge (avoid) ou jaune (moderate)
      // Vertes/inconnues : nommées UNIQUEMENT en vue zoomée (sauf ?maplabelcap=0). En vue large on
      // garde la côte lisible = impactées seules (décision fondateur).
      if(!mapLabelCapOff && wide && !impacted){ bx.el.style.visibility='hidden'; return }
      // Cap : en vue large, 5 max (impactées seules). En vue zoomée, PRIORITÉ ROUGE/JAUNE — les
      // impactées en champ passent TOUJOURS ; les vertes ne remplissent que la place restante (≤MAX).
      const capped = mapLabelCapOff ? false : (wide ? kept.length>=5 : (!impacted && kept.length>=MAX))
      if(capped){ bx.el.style.visibility='hidden'; return }
      const hit=kept.some(kb=> !(bx.r<kb.l||bx.l>kb.r||bx.b<kb.t||bx.t>kb.b))
      if(hit){ bx.el.style.visibility='hidden' }
      else { bx.el.style.visibility='visible'; kept.push(bx) }
    })
  },[mapLabelCapOff])
  // Déclutter des PINS (bugs « pins superposés / noms illisibles ») : dans un cluster dense au zoom
  // courant, on garde les prioritaires (sélectionné > score) en pin entier, les autres deviennent un
  // petit POINT cliquable. Recalc AU REPOS (jamais pendant le geste). Zoom in → le seuil viewBox
  // rétrécit → les points redeviennent des pins entiers (séparation géographique).
  const recomputeTiers=useCallback(()=>{
    const el=wrapRef.current
    if(!el||!beachList.length){ setPinTier({}); return }
    const k=camRef.current.k
    const s=Math.min(el.clientWidth/800,el.clientHeight/600)||0.5
    const minVB=34/Math.max(0.0001,k*s) // 34px de séparation écran mini entre 2 pins entiers
    const order=[...beachList].sort((a,b)=>
      ((b.id===selected?.id?1e6:0)+(b.score||0))-((a.id===selected?.id?1e6:0)+(a.score||0)))
    const placed=[], tier={}
    for(const b of order){
      let close=false
      for(const p of placed){ const dx=p.vx-b.vx, dy=p.vy-b.vy; if(dx*dx+dy*dy<minVB*minVB){ close=true; break } }
      if(close) tier[b.id]='dot'; else { tier[b.id]='full'; placed.push(b) }
    }
    setPinTier(tier)
  },[beachList,selected])
  const scheduleDeclutter=useCallback(()=>{
    if(declutterRef.current) clearTimeout(declutterRef.current)
    declutterRef.current=setTimeout(()=>{ declutterRef.current=0; recomputeTiers(); declutter() },90)
  },[declutter,recomputeTiers])
  // Recalc quand données/sélection changent. useLayoutEffect = SYNCHRONE avant paint :
  // le 1er rendu des pins a déjà ses bons tiers (dot vs full) → plus de "pin plein qui
  // apparaît puis rétrécit en point" (glitch de chargement). Les gestes pan/zoom passent
  // toujours par scheduleDeclutter (débounce 90ms) ci-dessus, inchangé.
  useLayoutEffect(()=>{ recomputeTiers() },[recomputeTiers])
  // Ré-arbitre les LABELS quand l'ensemble affiché change SANS geste (changement de jour
  // du curseur prévision, sélection, ajout/retrait de plages) : writeCam n'est alors pas
  // rappelé, donc scheduleDeclutter non plus. Comme les labels naissent visibility:hidden,
  // sans ce déclutter les NOUVEAUX labels resteraient masqués jusqu'au prochain geste.
  // Positions inchangées (vx/vy fixes) → un simple declutter() suffit. useLayoutEffect =
  // SYNCHRONE avant paint : les labels gardés sont révélés dans le MÊME frame que leur
  // apparition → plus de "noms qui popent 90ms après les pins" (glitch de chargement).
  useLayoutEffect(()=>{ declutter() },[day,labeledIds,selected,declutter])

  // ── EFFET D'ÉCHOUAGE (live, GATÉ RÉALISME) : seules les plages PRÉVUES touchées (statut `avoid`
  // au jour affiché) voient un banc s'échouer ; plages propres/modérées = rien (jamais de fausse
  // éclaboussure). Couche au-dessus du monde baké, animée par UN rAF dédié, plafonnée à 4 effets,
  // reduced-motion = pose figée, pause onglet caché. Calme (0 avoid) = ZÉRO rAF (tableau, pas
  // aquarium). Override debug `?beachfx=1` (force les 3 pires plages quand tout est propre).
  useEffect(()=>{
    const layer=fxRef.current
    if(!layer) return
    layer.replaceChildren()
    if(!wmShowable||!beachList.length) return
    let cx=0,cy=0; for(const b of beachList){cx+=b.vx;cy+=b.vy}; cx/=beachList.length; cy/=beachList.length
    const force=(()=>{try{return /[?&]beachfx=1/.test(window.location.search)}catch(_){return false}})()
    const arr=b=>arrivals&&arrivals[b.id]
    // GATE RÉALISME : plage `avoid` au jour affiché OU arrivée prévue (arrivalDetected). Jamais de
    // fausse éclaboussure sur une plage propre.
    let hits=beachList.filter(b=>b.days[day]==="avoid" || (day===0 && arr(b)))
    if(force&&!hits.length) hits=[...beachList].sort((a,b)=>(a.score||99)-(b.score||99)).slice(0,3)
    const sevOf=b=>(b.days[day]==="avoid"?1:0)+(((arr(b)&&arr(b).s)||0)*6)
    hits=hits.sort((a,b)=>sevOf(b)-sevOf(a)).slice(0,4) // les plus sévères d'abord, cap 4
    if(!hits.length) return
    // PLAY-ONCE-puis-FADE (fondateur 22/06 soir : le dépôt + badge qui RESTENT « gâchent un peu » →
    // l'échouage joue UNE fois, départ décalé, puis DISPARAÎT entièrement en fondu : il ne reste rien
    // sur la carte (le pin rouge porte le statut). Rejoue seulement au changement de donnée/jour. Quand
    // tout est joué+fadé → le rAF s'éteint (0 % CPU, carte propre). Badge « J+N » = ETA, transitoire.
    const CYCLE=3.35 // durée d'un échouage : banc → splat → dépôt → FADE complet (plus rien à la fin)
    // PREMIUM jour futur : échouage en BOUCLE (arrivée continue) au lieu de once+fade.
    // Délai mort (GAP) entre cycles + période DÉSYNCHRONISÉE par plage → pas de pop
    // collectif (la carte respire). Le gratuit/aujourd'hui garde once+fade (loopMode=false).
    const loopMode = mapPremium && day>=1 && !mapDriftOff
    const GAP=1.15
    const insts=hits.map((b,i)=>{
      const a=arr(b)
      // En loopMode (premium futur), on SUPPRIME le badge ETA natif de l'échouage
      // (eta=null) : il se répétait/chevauchait en boucle (« AUJ AUJ » illisible). Le
      // badge propre « touchée +Nj » sur le pin (firstHit) porte l'info, c'est plus net.
      const eta=loopMode?null:(force?(i+1):(a?a.d:(b.days[day]==="avoid"?0:null))) // 0=déjà là, 1-3=jour prévu, null=aucun
      const inst=_spawnBeaching(layer,b.vx,b.vy,cx,cy,0.85,Math.round(b.vx*7+b.vy*13)+i*131,eta,lang)
      const strength=Math.min(1.3,.72+(((a&&a.s)||0)*3.5)+(b.days[day]==="avoid"?.28:0)) // + sévère = boump + fort
      return {inst,delay:i*0.55,settled:false,boumped:false,strength,period:CYCLE+GAP+(i%3)*0.4}
    })
    if(reduceRef.current){ insts.forEach(o=>o.inst.render(CYCLE)); return ()=>{ while(layer.firstChild) layer.removeChild(layer.firstChild) } } // reduced = rien (fadé), le pin suffit
    let raf=0,t0=0
    const loop=tms=>{ if(!t0)t0=tms; const t=(tms-t0)/1000; let active=false
      for(const o of insts){ if(o.settled) continue
        if(loopMode){
          // BOUCLE : phase locale (modulo période), délai mort = rien affiché (render(CYCLE) = fadé).
          const lt=t-o.delay
          if(lt<0){ active=true; continue }
          const ph=lt%o.period
          o.inst.render(ph<CYCLE?ph:CYCLE)
          if(!o.boumped && lt>=1.18 && lt<o.period){ o.boumped=true; playBoump(o.strength) } // 1 seul boump (1er cycle)
          active=true
          continue
        }
        const lt=t-o.delay
        if(lt<CYCLE){ o.inst.render(Math.max(0,lt)); active=true // joue jusqu'au fondu complet
          if(!o.boumped && lt>=1.18){ o.boumped=true; playBoump(o.strength) } // SON « boump » pile à l'impact (T_IM)
        }
        else { o.inst.render(CYCLE); o.settled=true } // joué + fadé : plus rien, ne rejoue plus
      }
      if(active) raf=requestAnimationFrame(loop); else raf=0 // tout fadé → rAF éteint (carte propre)
    }
    raf=requestAnimationFrame(loop)
    const onVis=()=>{ if(document.hidden){ if(raf){cancelAnimationFrame(raf);raf=0} }
      else if(!raf && (loopMode || insts.some(o=>!o.settled))){ t0=0; insts.forEach(o=>{o.boumped=true}); raf=requestAnimationFrame(loop) } }
    document.addEventListener("visibilitychange",onVis)
    return ()=>{ if(raf)cancelAnimationFrame(raf); document.removeEventListener("visibilitychange",onVis); while(layer.firstChild) layer.removeChild(layer.firstChild) }
  },[beachList,day,soundReplay,mapPremium,mapDriftOff]) // eslint-disable-line

  // ── CHAMP DE SARGASSES AU LARGE (live, dérive LENTE) : les vraies cellules satellite rendues en
  // bancs comic (LOD near/far), qui dérivent doucement vers l'O/N-O (courant Caraïbe) avec WRAP
  // per-cellule (champ toujours peuplé, sans couture). Clippé à la mer. reduced-motion = figé. Un
  // seul rAF, pause onglet caché. La matière au large EXISTE même si aucune plage ne vire au rouge.
  useEffect(()=>{
    const layer=fieldRef.current
    if(!layer) return
    while(layer.firstChild) layer.removeChild(layer.firstChild)
    if(!sargCells.length) return
    const isMobile=(()=>{try{return window.matchMedia("(pointer:coarse)").matches||Math.min(window.innerWidth,window.innerHeight)<540}catch(_){return false}})()
    // far d'abord (derrière), near ensuite (devant) ; cap mobile plus bas
    const cells=[...sargCells].sort((a,b)=>(a.near?1:0)-(b.near?1:0)).slice(0, isMobile?24:42)
    const nodes=cells.map(c=>{
      const near=c.near, R=(near?14:11)+c.afai*(near?34:22)  // taille pour la vue ÎLE (k=1)
      const sil=_splatPath(0,0,R,c.seed,near?11:8,near?0.7:0.5)
      const g=_e("g",{})
      g.appendChild(_e("path",{d:sil,fill:INK,opacity:near?".26":".16",transform:"translate(1.5 2.5)"}))
      g.appendChild(_e("path",{d:sil,fill:"url(#wmSarg)",stroke:INK,"stroke-width":near?1.4:1,"stroke-linejoin":"round",opacity:Math.min(.95,(near?.62:.4)+c.afai*1.1).toFixed(2)}))
      if(near){ const rd=_rng(c.seed*11+2)
        for(let i=0;i<2;i++) g.appendChild(_e("path",{d:_splatPath((rd()-.5)*R,(rd()-.5)*R*0.8,R*0.3,c.seed*9+i*7,7,0.6),fill:"#5d5a1e",opacity:".5"}))
        g.appendChild(_e("path",{d:sil,fill:"url(#wmSargHalf)",opacity:".28"}))
        g.appendChild(_e("path",{d:_splatPath(-R*0.2,-R*0.26,R*0.5,c.seed+3,7,0.5),fill:"#FFE9A8",opacity:".42"})) }
      layer.appendChild(g)
      return {g, bx:c.vx, by:c.vy, seed:c.seed}
    })
    const reduced=reduceRef.current
    // DÉRIVE = sway lent autour de la position RÉELLE de chaque cellule (honnête, jamais de couture),
    // mais NON-RÉPÉTITIF : somme de sinus à périodes INCOMMENSURABLES (ratios irrationnels φ/√2/√3) →
    // jamais deux états identiques (fini la boucle ~35s perceptible = « lassant »). Amplitude faible,
    // chaque cellule déphasée par son seed. (Fix répétition fondateur 22/06.)
    // DÉRIVE PAR JOUR FUTUR (premium) : le banc au large NE reste plus figé quand on
    // scrube les jours. On projette sa position dans la direction RÉELLE du courant
    // Caraïbe (O/N-O, déjà la dérive du champ) — estimation physique (« les radeaux
    // continuent de dériver »), pas une trajectoire inventée. ~7px/jour, subtil.
    // Confiance basse assumée (cf. frise). Jour 0 / gratuit → 0 décalage.
    const dd=(mapPremium&&!mapDriftOff&&day>=1)?day:0
    const DX=-6.6*dd, DY=-3.2*dd
    // En mode premium-scrub (jour futur), on CALME le sway sinusoïdal continu (×0.28) :
    // le déplacement O/N-O par jour suffit à montrer le mouvement, le sway permanent
    // faisait « écran de veille » (revue product-design). Au repos (J0) : sway normal.
    const swayK=dd>0?0.28:1
    const place=(n,t)=>{
      if(reduced){ n.g.setAttribute("transform",`translate(${(n.bx+DX).toFixed(1)} ${(n.by+DY).toFixed(1)})`); return }
      const ph=n.seed*0.137
      const sx=(Math.sin(t*0.061+ph)*7 + Math.sin(t*0.0987+ph*1.31)*4 + Math.sin(t*0.1473+ph*0.71)*2.4)*swayK
      const sy=(Math.sin(t*0.047+ph*1.1)*3.4 + Math.sin(t*0.0814+ph*0.53)*2.1)*swayK
      n.g.setAttribute("transform",`translate(${(n.bx+sx+DX).toFixed(1)} ${(n.by+sy+DY).toFixed(1)})`)
    }
    if(reduced){ nodes.forEach(n=>place(n,0)); return ()=>{ while(layer.firstChild) layer.removeChild(layer.firstChild) } }
    let raf=0,lastPaint=0
    // WOW-DA perf : dérive très lente (périodes ~40-130 s) — 20 fps suffit,
    // 60 fps = setAttribute+paint permanents sur 24-42 nœuds (TBT Lighthouse).
    const loop=tms=>{ raf=requestAnimationFrame(loop); if(tms-lastPaint<50) return; lastPaint=tms; const t=tms/1000; for(const n of nodes) place(n,t) }
    raf=requestAnimationFrame(loop)
    const onVis=()=>{ if(document.hidden){ if(raf){cancelAnimationFrame(raf);raf=0} } else if(!raf){ raf=requestAnimationFrame(loop) } }
    document.addEventListener("visibilitychange",onVis)
    return ()=>{ if(raf)cancelAnimationFrame(raf); document.removeEventListener("visibilitychange",onVis); while(layer.firstChild) layer.removeChild(layer.firstChild) }
  },[sargCells,day,mapPremium,mapDriftOff]) // eslint-disable-line

  const writeCam=useCallback(()=>{
    const g=worldRef.current; if(!g) return
    const{tx,ty,k}=camRef.current
    g.setAttribute("transform",`translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k.toFixed(4)})`)
    const layer=labelLayerRef.current; if(!layer) return
    const r=((!rectCacheOff&&gestRectRef.current)||wrapRef.current?.getBoundingClientRect()); if(!r) return
    const s=Math.min(r.width/800,r.height/600)
    const ox=(r.width-800*s)/2, oy=(r.height-600*s)/2
    const els=layer.querySelectorAll('[data-vx]')
    els.forEach(el=>{
      const vx=parseFloat(el.dataset.vx), vy=parseFloat(el.dataset.vy)
      el.style.left=(ox+(vx*k+tx)*s).toFixed(1)+'px'
      el.style.top=(oy+(vy*k+ty)*s).toFixed(1)+'px'
    })
    scheduleDeclutter()
  },[scheduleDeclutter])

  const schedule=useCallback(()=>{
    if(rafRef.current) return
    rafRef.current=requestAnimationFrame(()=>{ rafRef.current=0; writeCam() })
  },[writeCam])

  // Écran → viewBox (avant transform monde)
  const toSvg=useCallback((cx,cy)=>{
    const r=wrapRef.current?.getBoundingClientRect(); if(!r) return[0,0]
    const s=Math.min(r.width/800,r.height/600)
    const ox=(r.width-800*s)/2, oy=(r.height-600*s)/2
    return[(cx-r.left-ox)/s,(cy-r.top-oy)/s]
  },[])

  // ViewBox beach → pixels écran (après transform monde courant)
  const worldToScreen=useCallback((vx,vy)=>{
    const r=wrapRef.current?.getBoundingClientRect(); if(!r) return[0,0]
    const s=Math.min(r.width/800,r.height/600)
    const ox=(r.width-800*s)/2, oy=(r.height-600*s)/2
    const c=camRef.current
    return[r.left+ox+(vx*c.k+c.tx)*s, r.top+oy+(vy*c.k+c.ty)*s]
  },[])

  const flyTo=useCallback((vx,vy,k)=>{
    const tk=Math.max(K_MIN,Math.min(K_MAX,k))
    const ttx=400-vx*tk, tty=300-vy*tk
    if(reduceRef.current){ camRef.current={tx:ttx,ty:tty,k:tk}; clampCam(); writeCam(); return }
    const s0={...camRef.current}, t0=performance.now(), D=720
    if(animRef.current) cancelAnimationFrame(animRef.current)
    const step=t=>{
      const p=Math.min(1,(t-t0)/D)
      const e=p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2
      camRef.current.tx=s0.tx+(ttx-s0.tx)*e
      camRef.current.ty=s0.ty+(tty-s0.ty)*e
      camRef.current.k =s0.k +(tk -s0.k )*e
      clampCam(); writeCam()
      if(p<1) animRef.current=requestAnimationFrame(step)
    }
    animRef.current=requestAnimationFrame(step)
  },[clampCam,writeCam])

  // Caméra initiale : centre de la bbox de l'outline ou de la zone.
  // useLayoutEffect (pas useEffect) : pose le transform monde + positionne les labels
  // AVANT le paint, sur le commit où outline/beachList arrivent → pins/labels apparaissent
  // déjà centrés (fini le « petit bout de carte + noms en haut-gauche qui sautent »).
  useLayoutEffect(()=>{
    if(!outline) return
    const{proj,bbox}=outline
    let centered = false
    if(initialZone && beachList.length){
      const zoneObj = (COAST_ZONES[island] || []).find(z => z.slug === initialZone)
      if(zoneObj){
        const zoneBeaches = beachList.filter(b => zoneObj.communes.includes(b.commune))
        if(zoneBeaches.length){
          let avgVx = 0, avgVy = 0
          for(const b of zoneBeaches){
            avgVx += b.vx
            avgVy += b.vy
          }
          avgVx /= zoneBeaches.length
          avgVy /= zoneBeaches.length
          
          const tk = 2.0
          camRef.current = {
            tx: 400 - avgVx * tk,
            ty: 300 - avgVy * tk,
            k: tk
          }
          clampCam()
          writeCam()
          centered = true
          try { track && track("sg_zone_click", { zone: initialZone }) } catch(_) {}
        }
      }
    }
    if(!centered){
      // Vue par défaut = ÎLE GRANDE, centrée (k=1) — fondateur 22/06 soir.
      const cx=proj.offX+((bbox.minLng+bbox.maxLng)/2-bbox.minLng)*proj.kx*proj.sc
      const cy=proj.offY+(bbox.maxLat-(bbox.minLat+bbox.maxLat)/2)*proj.sc
      camRef.current={tx:400-cx,ty:300-cy,k:1}; clampCam(); writeCam()
      try{ track&&track("sg_archipel_open",{source:"map_world",island}) }catch(_){}
    }
    // Anti-flash noms (grief fondateur 2026-07-01) : writeCam n'a fait que PLANIFIER le
    // déclutter (scheduleDeclutter, débounce 90ms). Sans ceci, le commit peint TOUS les
    // labels (labeledIds = toutes impactées + propres) puis le débounce en masque la
    // plupart → « tous les noms d'un coup, puis ils disparaissent ». On arbitre donc
    // AVANT le paint (useLayoutEffect) : les labels naissent visibility:hidden et
    // declutter() ne révèle ici QUE le sous-ensemble final (les ~5 plus impactées en vue
    // large). Positions déjà posées par le writeCam ci-dessus. Idempotent avec le
    // débounce différé qui suivra.
    declutter()
  },[outline, initialZone, beachList]) // eslint-disable-line


  // ─── POINTEURS : pan / zoom / pinch ────────────────────────────────────────
  useEffect(()=>{
    const el=wrapRef.current; if(!el||!outline) return
    let moved=false

    const onDown=e=>{
      mapInteractedRef.current=true
      if(pendingBakedUrlRef.current){ setBakedUrl(pendingBakedUrlRef.current); pendingBakedUrlRef.current=null }
      // 1er geste utilisateur : débloque l'AudioContext (exigence navigateurs) + rejoue l'échouage
      // UNE fois AVEC le son (à l'ouverture il a joué muet, audio verrouillé). Ensuite : plus de
      // re-trigger (le drapeau reste). C'est le « shroump » d'arrivée quand l'utilisateur engage.
      ensureAudio()
      if(!audioUnlockedRef.current){ audioUnlockedRef.current=true; setSoundReplay(n=>n+1) }
      // Tap sur un contrôle chrome (CTA « Voir la plage », tooltip, dock) : ne PAS le
      // traiter comme un pan (sinon le jitter du doigt déselectionne + capture le pointeur
      // et vole le clic au bouton → fiche jamais ouverte). Laisse l'événement au bouton.
      if(e.target&&e.target.closest&&e.target.closest('[data-vmui]')) return
      moved=false
      suppressBgClickRef.current=false // nouveau geste : le prochain clic de fond est légitime tant qu'on ne bouge pas
      if(bgSnapTimerRef.current){ clearTimeout(bgSnapTimerRef.current); bgSnapTimerRef.current=null } // un pan annule un snap en attente
      if(!rectCacheOff)gestRectRef.current=el.getBoundingClientRect() // rect frais pour toute la durée du geste
      ptrsRef.current[e.pointerId]={x:e.clientX,y:e.clientY}
      const nptr=Object.keys(ptrsRef.current).length
      if(nptr===2){
        const pts=Object.values(ptrsRef.current)
        pinchRef.current={d:Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y),k0:camRef.current.k}
        try{ e.currentTarget.setPointerCapture(e.pointerId) }catch(_){}
      }
    }
    const onMove=e=>{
      // Survol souris (aucun bouton enfoncé) = JAMAIS un pan. Purge toute entrée pointeur
      // résiduelle (ex. gesture relâchée sur le chrome) → corrige « la carte suit le
      // curseur / se dirige vers la zone survolée, sans clic ».
      if(e.pointerType==="mouse"&&e.buttons===0){
        if(ptrsRef.current[e.pointerId]){delete ptrsRef.current[e.pointerId];if(Object.keys(ptrsRef.current).length<2)pinchRef.current=null}
        return
      }
      if(!ptrsRef.current[e.pointerId]) return
      const prev=ptrsRef.current[e.pointerId]
      ptrsRef.current[e.pointerId]={x:e.clientX,y:e.clientY}
      const pts=Object.values(ptrsRef.current)
      if(pts.length>=2&&pinchRef.current){
        const d=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)
        const mx=(pts[0].x+pts[1].x)/2, my=(pts[0].y+pts[1].y)/2
        if(pinchRef.current.d>0){
          const s=toSvg(mx,my), c=camRef.current
          const wx=(s[0]-c.tx)/c.k, wy=(s[1]-c.ty)/c.k
          c.k=Math.max(K_MIN,Math.min(K_MAX,pinchRef.current.k0*d/pinchRef.current.d))
          c.tx=s[0]-wx*c.k; c.ty=s[1]-wy*c.k; clampCam()
        }
        moved=true; schedule(); return
      }
      const dx=e.clientX-prev.x, dy=e.clientY-prev.y
      if(Math.abs(dx)+Math.abs(dy)>2){
        if(!moved){
          // Setpointer capture SEULEMENT au premier vrai mouvement (piège pointer-capture/click)
          try{ e.currentTarget.setPointerCapture(e.pointerId) }catch(_){}
          setSelected(null); setTagPos(null)
        }
        moved=true
        const r=el.getBoundingClientRect()
        const s=Math.min(r.width/800,r.height/600)
        camRef.current.tx+=dx/s; camRef.current.ty+=dy/s
        clampCam(); schedule()
      }
    }
    const onUp=e=>{
      // TOUJOURS nettoyer le suivi du pointeur, même relâché sur un contrôle chrome —
      // sinon l'entrée ptrsRef survit et le survol suivant pan la carte (bug survol-pan).
      const wasMoved=moved
      // Le doigt a bougé → c'était un pan, pas un tap : le clic fantôme qui va suivre ne doit
      // ni déselectionner à vide ni déclencher le snap-plage.
      if(wasMoved) suppressBgClickRef.current=true
      delete ptrsRef.current[e.pointerId]
      if(Object.keys(ptrsRef.current).length<2) pinchRef.current=null
      if(Object.keys(ptrsRef.current).length===0) gestRectRef.current=null // fin de geste → retour lecture live (inertie incluse)
      // Sur un contrôle chrome (CTA « Voir la plage », dock, capture…) : pas de double-tap
      // zoom ni de vol de clic — mais le nettoyage ci-dessus a déjà eu lieu.
      if(e.target&&e.target.closest&&e.target.closest('[data-vmui]')) return
      // Double-tap zoom UNIQUEMENT sur un vrai pointerup. onUp est AUSSI appelé par onLeave
      // (pointerleave) et par pointercancel : sortir du viewport par un COIN déclenchait
      // alors un faux « tap » → double-tap fantôme = bascule zoom au simple survol.
      // (Bug coin fondateur 22/06, confirmé par MutationObserver : hover → scale 2.5↔0.85.)
      if(e.type!=="pointerup") return
      if(!wasMoved){
        // Double-tap = bascule zoom
        const now=Date.now()
        if(now-lastTapRef.current<300){
          const s=toSvg(e.clientX,e.clientY), c=camRef.current
          const f=c.k<2?2.5/c.k:K_MIN/c.k
          const wx=(s[0]-c.tx)/c.k, wy=(s[1]-c.ty)/c.k
          c.k=Math.max(K_MIN,Math.min(K_MAX,c.k*f))
          c.tx=s[0]-wx*c.k; c.ty=s[1]-wy*c.k; clampCam(); writeCam()
        }
        lastTapRef.current=now
      }
    }
    const onLeave=e=>{ if(e.pointerType==="mouse") onUp(e) }
    const onWheel=e=>{
      e.preventDefault()
      const c=camRef.current
      // BUG TRACKPAD (fondateur 22/06) : un scroll deux-doigts (deltaMode pixel, petits
      // deltas, sans ctrl) déclenchait un ZOOM vers le curseur → « place le curseur dans
      // un coin et la carte zoome/se décale ». Désormais : pinch (ctrlKey) ou molette
      // souris (deltas par lignes / amples ≥50) = ZOOM vers le curseur ; scroll trackpad
      // = PAN naturel de la carte (zéro zoom involontaire).
      const zoomIntent=e.ctrlKey||e.deltaMode!==0||Math.abs(e.deltaY)>=50
      if(zoomIntent){
        const f=e.deltaY<0?1.12:1/1.12
        // ANCRE LE ZOOM AU CENTRE DE L'ÉCRAN, PAS AU CURSEUR (fondateur 22/06, vérifié via
        // event-listener live : un scroll avec le curseur dans un coin fait BONDIR la carte
        // de ~1300px vers ce coin). Zoom au centre = zoom sur place, zéro décalage parasite.
        const r=el.getBoundingClientRect()
        const s=toSvg(r.left+r.width/2, r.top+r.height/2)
        const wx=(s[0]-c.tx)/c.k, wy=(s[1]-c.ty)/c.k
        c.k=Math.max(K_MIN,Math.min(K_MAX,c.k*f))
        c.tx=s[0]-wx*c.k; c.ty=s[1]-wy*c.k; clampCam(); schedule()
      }else{
        const r=el.getBoundingClientRect()
        const sc=Math.min(r.width/800,r.height/600)||1
        c.tx-=e.deltaX/sc; c.ty-=e.deltaY/sc; clampCam(); schedule()
      }
    }
    el.addEventListener("pointerdown",onDown)
    el.addEventListener("pointermove",onMove)
    el.addEventListener("pointerup",onUp)
    el.addEventListener("pointercancel",onUp)
    el.addEventListener("pointerleave",onLeave)
    el.addEventListener("wheel",onWheel,{passive:false})
    return()=>{
      el.removeEventListener("pointerdown",onDown)
      el.removeEventListener("pointermove",onMove)
      el.removeEventListener("pointerup",onUp)
      el.removeEventListener("pointercancel",onUp)
      el.removeEventListener("pointerleave",onLeave)
      el.removeEventListener("wheel",onWheel)
    }
  },[outline,schedule,clampCam,writeCam,toSvg]) // setSelected/setTagPos sont stables

  // Nettoyage RAF + timers au démontage
  useEffect(()=>()=>{
    if(animRef.current)  cancelAnimationFrame(animRef.current)
    if(rafRef.current)   cancelAnimationFrame(rafRef.current)
    if(tagTimerRef.current) clearTimeout(tagTimerRef.current)
    if(declutterRef.current) clearTimeout(declutterRef.current)
    if(bgSnapTimerRef.current) clearTimeout(bgSnapTimerRef.current)
  },[])

  // ─── SÉLECTION PLAGE ───────────────────────────────────────────────────────
  const selectBeach=useCallback(b=>{
    setSelected(b)
    flyTo(b.vx,b.vy,3.0)
    if(tagTimerRef.current) clearTimeout(tagTimerRef.current)
    tagTimerRef.current=setTimeout(()=>{
      const[sx,sy]=worldToScreen(b.vx,b.vy)
      setTagPos({x:sx,y:sy})
    },750)
    try{ track&&track("sg_archipel_tap",{beach_id:b.id,status:b.status,source:"map_world"}) }catch(_){}
  },[flyTo,worldToScreen,track])

  // Ouverture d'une plage DEPUIS la carte (pin, point, label, clavier) : un seul chemin
  // pour que la fiche, le tracking et la sélection restent identiques quelle que soit
  // l'entrée. `e` optionnel = événement pointeur à ne pas propager au fond de carte.
  const openBeachFromMap=useCallback((b, from, e)=>{
    if(e){ try{e.stopPropagation()}catch(_){} }
    selectBeach(b)
    if(onOpenBeach){ try{track&&track("sg_beach_open",{from})}catch(_){}; onOpenBeach(b) }
  },[selectBeach,onOpenBeach,track])

  // Navigation clavier entre les pins (roving tabindex) : flèches/Home/End déplacent le
  // focus RÉEL, Entrée/Espace activent le bouton natif (onClick → openBeachFromMap).
  const onKbdPinKeyDown=useCallback((e,i)=>{
    const next=nextPinIndex(i, beachList.length, e.key)
    if(next==null) return
    e.preventDefault()
    setKbdPin(next)
    const el=kbdRefs.current[next]
    if(el&&el.focus) el.focus()
  },[beachList.length])
  const onKbdPinFocus=useCallback((b,i)=>{
    setKbdPin(i)
    try{ const[x,y]=worldToScreen(b.vx,b.vy); setKbdRing({id:b.id,x,y}) }catch(_){ setKbdRing(null) }
  },[worldToScreen])

  // Le CTA « Voir la plage » ouvre la fiche au pointerdown (réactivité tactile +
  // capture de la plage avant déselection). onClick reste pour le CLAVIER
  // (Enter/Space → click sans pointer event). Sans garde, un tap déclenche
  // pointerdown PUIS click → double ouverture. Ce ref ignore le click qui suit
  // de près un pointerdown ; un click clavier (pas de pointerdown récent) passe.
  const lastPtrOpenRef=useRef(0)
  const openBeach=useCallback(()=>{
    if(!selected) return
    if(Date.now()-lastPtrOpenRef.current < 700) return // déjà ouvert par le pointerdown
    onOpenBeach&&onOpenBeach(selected)
  },[selected,onOpenBeach])

  const nearMe=useCallback(()=>{
    const c=beachList.find(b=>b.days[day]==="clean") // inconnu ≠ propre : ne pas filer sur une plage non chargée
    if(c) selectBeach(c)
    try{ track&&track("sg_map_near_me",{island}) }catch(_){}
  },[beachList,day,selectBeach,track,island])

  // Clic sur le FOND de carte (le SVG lui-même : océan, île, taches de sargasses — tout en
  // pointer-events:none ; les pins/labels stoppent la propagation en amont). Trois cas :
  //  • fantôme post-pan → on ignore (ni déselection à vide, ni snap) ;
  //  • une plage est sélectionnée → tap de fond = fermer le tag (geste de dismiss légitime) ;
  //  • rien de sélectionné → le tap tombait dans le vide (clic mort) : on l'accroche à la plage
  //    la plus proche du doigt en espace écran (≤90px) → fly + verdict, jamais un cul-de-sac.
  const onMapBgClick=useCallback(e=>{
    if(suppressBgClickRef.current){ suppressBgClickRef.current=false; return }
    // 2ᵉ clic de fond alors qu'un snap est en attente = double-tap → on annule le snap et on
    // laisse le double-tap-zoom (géré au pointerup) faire son travail, sans fly parasite.
    if(bgSnapTimerRef.current){ clearTimeout(bgSnapTimerRef.current); bgSnapTimerRef.current=null; return }
    if(selected){ setSelected(null); setTagPos(null); return }
    if(!dataReady||!beachList.length) return
    const cx=e.clientX, cy=e.clientY
    let best=null, bd=Infinity
    for(const b of beachList){
      const[sx,sy]=worldToScreen(b.vx,b.vy)
      const d=Math.hypot(cx-sx,cy-sy)
      if(d<bd){ bd=d; best=b }
    }
    const hit=!!(best&&bd<=120)  // /ux : 1200+ dead-clicks carte = taps près d'une plage non captés → rayon élargi 90→120 (snap doux, réversible ?mapsnap=0)
    if(!mapTapFxOff){
      const id=++tapFxIdRef.current
      setTapFx(cur=>[...cur.slice(-3),{id,x:cx,y:cy,hit}])
      setTimeout(()=>{ setTapFx(cur=>cur.filter(t=>t.id!==id)) },reduceRef.current?460:640)
      if(!hit){ try{ track&&track("sg_map_tap_void",{island,dist:best?Math.round(bd):null}) }catch(_){} }
    }
    if(mapSnapOff) return
    if(hit){
      // Différé : si un 2ᵉ tap arrive (double-tap-zoom), le clic ci-dessus l'annule.
      bgSnapTimerRef.current=setTimeout(()=>{
        bgSnapTimerRef.current=null
        try{ track&&track("sg_map_bg_snap",{island,dist:Math.round(bd)}) }catch(_){}
        selectBeach(best)
      },260)
    }
  },[selected,mapSnapOff,mapTapFxOff,dataReady,beachList,worldToScreen,selectBeach,track,island])

  // « Où aller plutôt » (plan B) — plage PROPRE la plus proche de la plage tapée, le jour
  // affiché. Calcul pur sur lat/lng réels (haversine), zéro fabrication. Null si la plage
  // tapée n'est pas moderate/avoid, ou si aucune plage propre connue ailleurs.
  const planB = useMemo(()=>{
    if(mapDecideOff||!selected) return null
    const st=selected.days&&selected.days[day]
    if(st!=="moderate"&&st!=="avoid") return null
    if(selected.lat==null||selected.lng==null) return null
    let best=null,bestD=Infinity
    for(const b of beachList){
      if(b.id===selected.id||b.days[day]!=="clean") continue
      const d=haversineKm(selected,b)
      if(d<bestD){bestD=d;best=b}
    }
    return best?{beach:best,km:bestD}:null
  },[mapDecideOff,selected,day,beachList])

  // Partage de la plage sélectionnée — délègue à shareBeachCard (parent). Forecast = 3 jours
  // (statut + libellé), statut du jour = days[0]. Spoiler-free, data réelle.
  const onShareSel=useCallback(()=>{
    if(!onShare||!selected) return
    try{
      const fc=[0,1,2].map(d=>({status:(selected.days&&selected.days[d])||"unknown",day:ti(lang,DAY_LBL[d])}))
      onShare({name:selected.name,status:(selected.days&&selected.days[0])||"unknown",score:selected.score},lang,fc)
      try{track&&track("sg_map_share",{island})}catch(_){}
    }catch(_){}
  },[onShare,selected,lang,track,island])

  // Verdict « ma semaine » (Premium) — agrégat île sur days[0..5], calcul PUR (zéro
  // fabrication) : meilleur jour (max plages propres CONNUES) + « valeur sûre » = la plage
  // propre le plus de jours. Glanceable, 1 carte, affichée seulement hors sélection (pas
  // de superposition avec le tooltip). Rollback ?mapdecide=0 (couche décision).
  const weekDigest = useMemo(()=>{
    if(mapDecideOff||!mapPremium||!beachList.length) return null
    const D=[0,1,2,3,4,5]
    let bestDay=-1,bestN=-1
    D.forEach(d=>{
      const known=beachList.filter(b=>{const s=b.days[d];return s==="clean"||s==="moderate"||s==="avoid"}).length
      if(!known) return
      const n=beachList.filter(b=>b.days[d]==="clean").length
      if(n>bestN){bestN=n;bestDay=d}
    })
    if(bestDay<0) return null
    let safe=null,safeK=-1
    for(const b of beachList){
      const k=D.filter(d=>b.days[d]==="clean").length
      if(k>safeK){safeK=k;safe=b}
    }
    // Saison calme valorisée : quasi tout vert sur la semaine + zéro « à éviter » → on
    // retourne le « creux » en bénéfice (la valeur du Veilleur = l'alerte à la bascule),
    // au lieu de laisser le premium penser « tout est vert, pourquoi j'ai payé ».
    let cells=0,cleanCells=0,anyAvoid=false
    for(const b of beachList){ for(const d of D){ const s=b.days[d]
      if(s==="clean"||s==="moderate"||s==="avoid"){ cells++; if(s==="clean")cleanCells++; if(s==="avoid")anyAvoid=true } } }
    const calm = cells>0 && !anyAvoid && cleanCells/cells>=0.9
    // PROACTIVITÉ (grief fondateur) : l'info vient à l'utilisateur. On résume le MOUVEMENT de la
    // semaine — combien de plages basculent en « à éviter » dans l'horizon fiable (J0-J3) et quel
    // jour la 1re bascule. Sert l'encart compact « rien ne bouge » / « N à surveiller, bascule X ».
    const REL=3
    let flips=0, flipDay=-1
    for(const b of beachList){
      let fh=null
      if(b.days[0]==="avoid") fh=0
      else for(let d=1;d<=5;d++){ if(b.days[d]==="avoid"){ fh=d; break } }
      if(fh!=null && fh<=REL){ flips++; if(flipDay<0||fh<flipDay) flipDay=fh }
    }
    return {bestDay,bestN,safe:safeK>=2?safe:null,safeK,calm,flips,flipDay}
  },[mapDecideOff,mapPremium,beachList])

  // ─── RENDER ────────────────────────────────────────────────────────────────
  // Ordre de pop-in des pins à l'entrée « Le Veilleur scanne » : de la gauche vers la
  // droite de la carte (le sens du balayage satellite). Dérivé des positions RÉELLES (vx)
  // — déterministe, aucune donnée inventée. Plafonné à 8 échelons pour que la séquence
  // reste courte (~1,3 s au total) même sur une région très fournie en plages.
  // (Hook AVANT le retour d'erreur : l'ordre des hooks doit rester stable.)
  const pinPopOrder = useMemo(()=>{
    const list=(dataReady?beachList:[]).slice().sort((a,b)=>(a.vx??0)-(b.vx??0))
    const m={}; list.forEach((b,i)=>{ m[b.id]=Math.min(i,8) }); return m
  },[beachList,dataReady])
  const pinPopDelay = id => (0.34 + (pinPopOrder[id]||0)*0.055).toFixed(3)

  // (loadErr ne retourne plus null ici : le repli visible est rendu juste
  // avant le `return` principal, après MAP_BG_* — voir ci-dessous.)

  const noAnim   = reduceRef.current
  // ── Entrée « Le Veilleur scanne » ────────────────────────────────────────────────────────
  // Active = ni ?mapscan=0, ni reduced-motion, ni déjà jouée, ET le vrai contenu est là
  // (contour + pins) → on ne révèle jamais un écran vide. Additive : quand inactive, le
  // rendu est EXACTEMENT celui d'avant (pins visibles, pas de overlay, pas d'animation).
  const mapScan  = !mapScanOff && !noAnim && !rmSync && !scanPlayed && !!outline && dataReady
  // Animation Premium « dérive » sur jour futur : halo qui pulse sur les plages prévues
  // touchées (respecte reduced-motion via !noAnim). Les marqueurs INFO (badge J+N, sens
  // de dérive) restent affichés même en reduced-motion (statiques) = info, pas animation.
  const driftFuture = mapPremium && day>=1 && !mapDriftOff && !noAnim
  const regionName= outline?.name||(island==="mq"?"Martinique":island==="gp"?"Guadeloupe":island)
  const dayStatus = summarizeBeachStatuses(beachList, day)
  const cleanCnt  = dayStatus.clean // rendu uniquement si la source permet une décision
  const avoidCnt  = dayStatus.avoid
  const dayLbl = wmDecisionAvailable ? (day===0?_t(lang,"aujourd'hui","today","hoy"):_t(lang,`dans ${day}j`,`in ${day}d`,`en ${day}d`)) : wmDated ? (day===0?_t(lang,`mesuré ${wmDated.ageLabel}`,`measured ${wmDated.ageLabel}`,`medido ${wmDated.ageLabel}`):_t(lang,`dans ${day}j · prévision datée`,`in ${day}d · dated forecast`,`en ${day}d · pronóstico fechado`)) : _t(lang,"à vérifier","needs checking","por verificar")
  const langIdx = lang==="en"?1:lang==="es"?2:0
  const vant      = wmShowable ? vantColor(beachList,day) : "#9aa0a8"
  const sunPos = useMemo(()=>{const h=new Date(),hr=h.getHours()+h.getMinutes()/60,a=((hr-6)/12)*Math.PI;return{x:400+Math.cos(a)*280,y:300+Math.sin(a)*160,visible:hr>=6&&hr<=18}},[])
  // Fond de carte (mer golden-hour / contrôle teal froid) sorti en constantes : le balayage
  // d'entrée repeint un voile EXACTEMENT identique au fond → l'île est révélée par le scan
  // sans couture ni saut de couleur au passage du faisceau. Valeurs inchangées.
  const MAP_BG_WARM = "linear-gradient(165deg,#FFC72C 0%,#FFE47A 38%,#1EC8B0 68%,#009E8E 100%)"
  const MAP_BG_COLD = "radial-gradient(130% 70% at 76% 4%, rgba(255,224,160,.16), transparent 48%), linear-gradient(162deg,#3aa6c4 0%,#1c6f93 40%,#103f63 72%,#0b2e4d 100%)"

  // Defs partagés (gradients + 2 filtres flous) — rendus à l'identique dans le SVG de bake ET le
  // SVG visible. IDs dupliqués mais définitions identiques → url(#id) résout pareil, inoffensif.
  const mapDefs = (
    <defs>
      <radialGradient id="wmPhalo" cx="50%" cy="50%" r="50%">
        <stop offset="0" stopColor="#FFE6A8" stopOpacity=".55"/>
        <stop offset="1" stopColor="#FFE6A8" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id="wmLand" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#74D89E"/><stop offset=".3" stopColor="#41BE7B"/>
        <stop offset=".62" stopColor="#2BAE66"/><stop offset="1" stopColor="#157F49"/>
      </linearGradient>
      <linearGradient id="wmLandStale" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#D7DCE3"/><stop offset=".3" stopColor="#B9C0CA"/>
        <stop offset=".62" stopColor="#9AA4B2"/><stop offset="1" stopColor="#7C8796"/>
      </linearGradient>
      <linearGradient id="wmWarm" x1="1" y1="0" x2=".2" y2="1">
        <stop offset="0" stopColor="#FFD27A" stopOpacity=".55"/>
        <stop offset=".4" stopColor="#F0A23A" stopOpacity=".14"/>
        <stop offset="1" stopColor="#C97E3A" stopOpacity="0"/>
      </linearGradient>
      <linearGradient id="wmSand" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFEFC4"/><stop offset="1" stopColor="#F4D38C"/>
      </linearGradient>
      <linearGradient id="wmPinClean" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#5FDD93"/><stop offset="1" stopColor="#1E9E54"/>
      </linearGradient>
      <linearGradient id="wmPinMod" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFD25A"/><stop offset="1" stopColor="#E0941A"/>
      </linearGradient>
      <linearGradient id="wmPinAvoid" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FF7A4D"/><stop offset="1" stopColor="#C8351A"/>
      </linearGradient>
      <linearGradient id="wmSailR" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#FF6A3D"/><stop offset="1" stopColor="#D8431F"/>
      </linearGradient>
      <linearGradient id="wmSailY" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#FFD45A"/><stop offset="1" stopColor="#F0A81E"/>
      </linearGradient>
      {/* Banc de sargasses — splat comic/BD golden-brown (encre + reflet + halftone). Chaud sur
          la mer golden-hour, lit sur violet/magenta. Baké avec le monde statique → 0 coût/frame. */}
      <radialGradient id="wmSarg" cx="40%" cy="34%" r="68%">
        <stop offset="0" stopColor="#E3B743"/><stop offset=".5" stopColor="#B08A2A"/><stop offset="1" stopColor="#7C6A22"/>
      </radialGradient>
      <pattern id="wmSargHalf" width="6" height="6" patternUnits="userSpaceOnUse">
        <circle cx="1.5" cy="1.5" r="1" fill="#2c2a12" opacity=".4"/>
      </pattern>
      <radialGradient id="wmSunBg" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#F2B05E" stopOpacity=".35"/><stop offset=".55" stopColor="#C97E3A" stopOpacity=".12"/><stop offset="1" stopColor="#C97E3A" stopOpacity="0"/></radialGradient>
      <filter id="wmSoft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="4"/></filter>
      <filter id="wmShlw" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="8"/></filter>
      {/* Masque MER (greffe honnêteté) : rect viewBox MOINS l'île (evenodd) → le champ de sargasses
          au large est clippé à l'eau, JAMAIS posé sur la terre. */}
      {outline&&<clipPath id="wmSeaClip"><path d={"M-200 -200H1000V1200H-200Z "+outline.path} fillRule="evenodd" clipRule="evenodd"/></clipPath>}
    </defs>
  )

  // Monde STATIQUE (ne dépend PAS du jour) : vagues + côte + sargasses + relief + yole. Source du
  // bake ET fallback live tant que le bitmap n'est pas prêt.
  const staticWorld = (
    <>
      {/* Vagues océan décoratives (traits d'écume comic) */}
      <g stroke="#bfeee8" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity=".14">
        <path d="M40 250 q60 -16 120 -4"/><path d="M70 340 q70 -18 140 -2"/>
        <path d="M30 430 q66 -16 130 -2"/>
        <path d="M520 120 q60 -14 120 0"/><path d="M600 470 q70 -16 130 -2"/>
        <path d="M560 540 q66 -16 130 -2"/>
      </g>
      {/* Contour côtier — couches mer → île ink comic */}
      {outline&&<g>
        <path d={outline.path} fill="none" stroke="#46c8bd" strokeWidth="30" strokeOpacity=".42" filter="url(#wmShlw)"/>
        <path d={outline.path} fill="none" stroke="#a8f0e0" strokeWidth="10" strokeOpacity=".42"/>
        <path d={outline.path} fill="#062033" opacity=".5" filter="url(#wmSoft)" transform="translate(7 13)"/>
        <path d={outline.path} fill="none" stroke="#FFE6A8" strokeWidth="7" strokeOpacity=".38"/>
        <path d={outline.path} fill="url(#wmSand)" stroke="none"/>
        <path d={outline.path} fill={wmShowable ? "url(#wmLand)" : "url(#wmLandStale)"} stroke="none" transform="scale(.985)" style={{transformOrigin:"328px 300px"}}/>
        <path d={outline.path} fill="url(#wmWarm)" opacity=".9" transform="scale(.985)" style={{transformOrigin:"328px 300px"}}/>
        <path d={outline.path} fill="none" stroke={INK} strokeWidth="3" strokeLinejoin="round"/>
      </g>}
      {/* (Le champ de sargasses n'est PLUS baké ici : il est devenu une couche LIVE qui dérive
          lentement au large — voir <g ref={fieldRef}>. Le bake ne garde que l'île + relief + yole.) */}
      {/* Relief Martinique — collines comic */}
      {reliefEls.map(({vx,vy,rx},i)=>(
        <g key={i}>
          <ellipse cx={vx} cy={vy} rx={rx} ry={rx*0.66} fill="#2c5a26" opacity=".5"/>
          <path d={`M${(vx-rx*.72).toFixed(1)} ${(vy+rx*.18).toFixed(1)} Q${vx.toFixed(1)} ${(vy-rx*.78).toFixed(1)} ${(vx+rx*.72).toFixed(1)} ${(vy+rx*.18).toFixed(1)}`}
            stroke="#bfe07a" strokeWidth="2" fill="none" opacity=".55" strokeLinecap="round"/>
          <path d={`M${(vx-rx*.4).toFixed(1)} ${(vy+rx*.05).toFixed(1)} Q${(vx-rx*.05).toFixed(1)} ${(vy-rx*.5).toFixed(1)} ${(vx+rx*.35).toFixed(1)} ${(vy+rx*.02).toFixed(1)}`}
            stroke="#1d4a1c" strokeWidth="1.4" fill="none" opacity=".4" strokeLinecap="round"/>
        </g>
      ))}
      {/* Yole */}
      <g transform="translate(150 470) scale(.58)" opacity=".95">
        <ellipse cx="0" cy="26" rx="46" ry="6" fill="#06201c" opacity=".5"/>
        <g>
          <line x1="-2" y1="4" x2="-2" y2="-64" stroke="#241608" strokeWidth="3"/>
          <path d="M-2 -62 L-2 -6 L42 -6 Z" fill="url(#wmSailR)"/>
          <path d="M-2 -44 L-2 -6 L28 -6 Z" fill="url(#wmSailY)"/>
          <path d="M-4 -52 L-4 -8 L-32 -8 Z" fill="#1c7fb0" opacity=".94"/>
        </g>
        <path d="M-46 4 Q0 24 46 4 Q40 14 32 16 L-32 16 Q-40 14 -46 4 Z" fill="#0f5d54"/>
        <path d="M-46 4 Q0 18 46 4" fill="none" stroke="#B87A00" strokeWidth="1.6" strokeOpacity=".6"/>
      </g>
    </>
  )

  // REPLI CONTOUR INDISPONIBLE — avant, loadErr → `return null` : la carte
  // disparaissait entièrement (fond noir vide, sans recours). Le repli garde
  // le cadre carte (même fond mer, z1020 comme la carte) et dit honnêtement
  // ce qui manque, avec un bouton « Réessayer » (relance le fetch via
  // outlineRetry). La carte message est un second calque fixe (z1450,
  // au-dessus de la bannière premium z1040 et de la pastille z1400) : ancrée
  // en bas de la zone visible, elle serait sinon masquée par le hero (centrée)
  // ou par la bannière (bas). Un ✕ permet de la refermer (la mer seule reste,
  // choix explicite — utile si le paywall s'ouvre par-dessus). Aucun
  // verdict/score/plage inventé : les plages restent joignables par la liste
  // (hors carte). Rollback : git revert.
  if(loadErr && !outlineDismissed){
    return(
      <>
        <div ref={wrapRef} className="sg-onink-scope" aria-hidden="true"
          style={{position:"fixed",zIndex:1020,overflow:"hidden",inset:0,
            background:warm?MAP_BG_WARM:MAP_BG_COLD}} />
        <div data-testid="wm-outline-error" role="status"
          style={{position:"fixed",zIndex:1450,left:"50%",bottom:170,transform:"translateX(-50%)",
            width:"calc(100% - 32px)",maxWidth:360,boxSizing:"border-box",textAlign:"left",
            background:"#fff7ed",color:INK,
            border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:12,padding:"14px 16px"}}>
          <button type="button" data-testid="wm-outline-dismiss"
            aria-label={_t(lang,"Fermer le message d'erreur de la carte","Close the map error message","Cerrar el mensaje de error del mapa")}
            onClick={()=>{ try{track&&track("sg_map_outline_dismiss",{island})}catch(_){}; setOutlineDismissed(true) }}
            style={{position:"absolute",top:5,right:5,width:44,height:44,borderRadius:10,
              background:"rgba(13,11,20,.06)",border:"1.5px solid rgba(13,11,20,.18)",
              color:INK,fontSize:15,lineHeight:1,cursor:"pointer",touchAction:"manipulation",
              display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>✕</button>
          <div style={{font:"800 14px/1.3 'Bricolage Grotesque',system-ui,sans-serif",paddingRight:40}}>
            {_t(lang,"La carte n'a pas pu se charger","The map couldn't load","No se pudo cargar el mapa")}
          </div>
          <div style={{marginTop:6,font:"700 12px/1.4 'Bricolage Grotesque',system-ui,sans-serif",color:"#5b5566"}}>
            {_t(lang,"Le contour de l'île est indisponible pour le moment — les plages restent accessibles depuis la liste.","The island outline is unavailable right now — beaches are still reachable from the list.","El contorno de la isla no está disponible por ahora; las playas siguen accesibles desde la lista.")}
          </div>
          <button type="button" data-testid="wm-outline-retry"
            onClick={()=>{ try{track&&track("sg_map_outline_retry",{island})}catch(_){}; setLoadErr(false); setOutlineRetry(c=>c+1) }}
            style={{marginTop:12,display:"inline-flex",alignItems:"center",gap:7,pointerEvents:"auto",cursor:"pointer",touchAction:"manipulation",background:"#ffd23f",color:INK,border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:10,padding:"9px 14px",minHeight:44,boxSizing:"border-box",font:"800 12.5px/1 'Bricolage Grotesque',system-ui,sans-serif"}}>
            {_t(lang,"Réessayer","Retry","Reintentar")}
          </button>
        </div>
      </>
    )
  }
  if(loadErr){
    // Repli refermé par l'utilisateur : mer seule (choix explicite, pas un
    // vide silencieux subi — le message a été lu, la liste reste utilisable).
    return(
      <div ref={wrapRef} className="sg-onink-scope" aria-hidden="true"
        style={{position:"fixed",zIndex:1020,overflow:"hidden",inset:0,
          background:warm?MAP_BG_WARM:MAP_BG_COLD}} />
    )
  }

  return(
    <div ref={wrapRef} className="sg-onink-scope" data-sg-live="1"
      onClick={e=>{ if(e.target===e.currentTarget){ try{track&&track("sg_map_bg_tap",{})}catch(_){}; e.stopPropagation() }}}
      style={{
      // Safari : inset:0 atteint le vrai bas (au-dessus de la toolbar) → on le garde.
      // iOS standalone SEULEMENT (html.sg-standalone, cf. script index.html) : inset:0
      // clippe au layout viewport (~852) plus court que l'écran réel (896) → bande vide
      // en bas. On force alors la hauteur MESURÉE --sg-vh (= screen.height) pour que le
      // fond de carte descende au bord physique.
      position:"fixed",zIndex:1020,overflow:"hidden",touchAction:"none",userSelect:"none",
      ...((typeof document!=="undefined"&&document.documentElement.classList.contains("sg-standalone"))
        ?{top:0,left:0,right:0,bottom:"auto",width:"100%",height:"var(--sg-vh,100%)"}
        :{inset:0}),
      // forced-color-adjust HÉRITE → préserve les VRAIES couleurs golden-hour de TOUTE la
      // carte (fond + CTA dorés + dots de statut) même si le système force les couleurs
      // (thème contraste Windows / filtre couleur / forced-colors navigateur). Sans ça,
      // les fonds inline (#FFC72C…) étaient remappés en blanc système → boutons/scène délavés
      // (rapport fondateur 18/06). Justifié : la couleur PORTE le sens (statut vert/ambre/corail).
      forcedColorAdjust:"none",
      // A/B `map_warm` : variante golden-hour DIRECTIONNELLE — soleil chaud haut-droite →
      // ombre froide bas-gauche (lumière d'heure dorée crédible, nettement distincte du control
      // teal plat). N'affecte QUE le fond (mer) ; dots statut (#22C55E/#E8A800/#E8522A) + labels
      // vivent sur la terre (dégradé propre) → contraste préservé. Bas profond = dots lisibles.
      // Control = base teal froide (inchangée, ci-dessous).
      background: warm ? MAP_BG_WARM : MAP_BG_COLD,
    }}>

      {/* Bande horizon doré (heure dorée sur la mer) */}
      <div style={{position:"absolute",top:0,left:0,right:0,height:"40%",pointerEvents:"none",zIndex:0,
        background:"linear-gradient(180deg,rgba(255,178,103,.5) 0%,rgba(255,138,61,.24) 34%,rgba(255,138,61,.08) 60%,transparent 100%)",
        mixBlendMode:"screen"}}/>

      {/* Halo soleil large */}
      {!noAnim&&<div style={{position:"absolute",top:"-22%",right:"-12%",width:"80%",height:"58%",
        pointerEvents:"none",zIndex:0,
        background:"radial-gradient(closest-side, rgba(255,236,190,.40), rgba(255,210,130,.16) 48%, transparent 74%)",
        animation:"wmSun 11s ease-in-out infinite"}}/>}

      {/* Sun-glitter scintillement sur la mer (reflet doré du soleil) */}
      <div style={{position:"absolute",top:"6%",right:"2%",width:"46%",height:"60%",
        pointerEvents:"none",zIndex:0,opacity:.5,mixBlendMode:"screen",
        background:"radial-gradient(60% 40% at 78% 16%, rgba(255,224,160,.5), transparent 70%)"}}/>
      {/* Colonne de reflet solaire descendant sur la mer */}
      <div style={{position:"absolute",top:"4%",right:"14%",width:"22%",height:"66%",
        pointerEvents:"none",zIndex:0,opacity:.42,mixBlendMode:"screen",
        background:"radial-gradient(40% 100% at 50% 0%, rgba(255,228,168,.7), rgba(255,210,140,.18) 46%, transparent 78%)"}}/>

      {/* Halftone comic (points subtils, profondeur d'encre douce) */}
      <div style={{position:"absolute",inset:0,pointerEvents:"none",zIndex:0,opacity:.10,
        backgroundImage:"radial-gradient(rgba(8,30,50,.9) 1px, transparent 1.3px)",
        backgroundSize:"7px 7px"}}/>

      {/* Dégradé bas (veil — profondeur encre bas-gauche) */}
      <div style={{position:"absolute",inset:0,pointerEvents:"none",zIndex:2,
        background:"linear-gradient(200deg,rgba(13,13,13,0) 46%,rgba(13,13,13,.18) 100%)"}}/>

      {/* SVG SOURCE DU BAKE (caché 0×0) — rendu une fois, sérialisé+rasterisé par l'effet bake.
          Hors caméra → jamais transformé ni repeint pendant le geste. */}
      <div aria-hidden="true" style={{position:"absolute",width:0,height:0,overflow:"hidden",pointerEvents:"none"}}>
        <svg ref={bakeRef} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
          {mapDefs}
          {staticWorld}
        </svg>
      </div>

      {/* ── SVG monde ──────────────────────────────────────────────────────── */}
      <svg
        style={{position:"absolute",inset:0,width:"100%",height:"100%",display:"block",zIndex:1,touchAction:"none"}}
        viewBox="0 0 800 600"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={wmDecisionAvailable ? _t(lang,`Carte ${regionName} — chaque plage, son verdict du matin. Déplace, zoome, touche une plage.`,`${regionName} map — every beach, its morning verdict. Pan, zoom, tap a beach.`,`Mapa ${regionName} — cada playa, su veredicto de la mañana. Desplaza, zoom, toca una playa.`) : wmDated ? _t(lang,`Carte ${regionName} — verdict daté, mesuré ${wmDated.ageLabel}. Déplace, zoome, touche une plage.`,`${regionName} map — dated verdict, measured ${wmDated.ageLabel}. Pan, zoom, tap a beach.`,`Mapa ${regionName} — veredicto fechado, medido ${wmDated.ageLabel}. Desplaza, zoom, toca una playa.`) : _t(lang,`Carte ${regionName} — observation satellite à vérifier, aucun verdict actuel disponible.`,`Map ${regionName} — satellite observation needs checking; no current verdict is available.`,`Mapa ${regionName} — observación satelital por verificar; no hay veredicto actual disponible.`)}
        data-sg-live="1"
        onClick={onMapBgClick}
      >
        {mapDefs}

        {/* Monde — transform caméra appliqué ici via ref. (will-change retiré : sur GPU mobile
            faible il met la mémoire sous pression et n'aide pas le pinch-zoom ; la vraie promo
            couche = le bake raster du Stage 2.) */}
        <g ref={worldRef}>
          {/* Sun glow behind islands — position determined by hour angle */}
          <g aria-hidden="true" style={{pointerEvents:"none"}}>
            <circle cx={sunPos.x} cy={sunPos.y} r="200" fill="url(#wmSunBg)" opacity=".55"/>
            <ellipse cx={sunPos.x} cy={sunPos.y-120} rx="60" ry="160" fill="url(#wmSunBg)" opacity=".22"/>
            <circle cx={sunPos.x} cy={sunPos.y} r="45" fill="#F2B05E" opacity=".12"/>
          </g>
          {/* Monde statique : bitmap baké (GPU-composité, scalé par la caméra) si prêt ;
              sinon SVG live en fallback (zéro flash : la côte s'affiche tout de suite). */}
          {bakedUrl
            ? <image href={bakedUrl} x="0" y="0" width="800" height="600" preserveAspectRatio="none" style={{pointerEvents:"none"}}/>
            : staticWorld}

          {/* Clouds drifting slowly across the map */}
          <g className="drift wmDrift130" style={{pointerEvents:"none"}} aria-hidden="true">
            <path d="M120 450 Q145 432 170 442 Q195 425 220 435 Q245 422 270 438 Q290 428 310 448 L310 468 Q120 468 120 450Z" fill="#fff" opacity=".12"/>
          </g>
          <g className="drift wmDrift160" style={{pointerEvents:"none"}} aria-hidden="true">
            <path d="M460 200 Q490 178 520 190 Q545 172 570 185 Q600 172 625 188 L625 210 Q460 210 460 200Z" fill="#fff" opacity=".1"/>
          </g>
          <g className="drift wmDrift110" style={{pointerEvents:"none"}} aria-hidden="true">
            <path d="M340 350 Q368 332 392 342 Q418 324 444 338 Q468 324 494 340 L494 362 Q340 362 340 350Z" fill="#fff" opacity=".08"/>
          </g>

          {/* Small sailboat crossing the ocean */}
          <g className="boatPath" style={{pointerEvents:"none",transformBox:"fill-box",transformOrigin:"0 0"}} aria-hidden="true">
            <ellipse cx="0" cy="8" rx="16" ry="3" fill="#062033" opacity=".25"/>
            <path d="M-14 0 L-10 8 L10 8 L14 0 Z" fill="#0d0b14" stroke="#0d0b14" strokeWidth="1.8" strokeLinejoin="round"/>
            <path d="M-12 0 L12 0" stroke="#0d0b14" strokeWidth="1.2" opacity=".5"/>
            <line x1="0" y1="8" x2="0" y2="-14" stroke="#0d0b14" strokeWidth="1.8" strokeLinecap="round"/>
            <path d="M0 -12 L0 5 L11 5 Z" fill="#ffd23f" stroke="#0d0b14" strokeWidth="1.2" strokeLinejoin="round"/>
            <path d="M-1 -10 L-1 3 L-9 3 Z" fill="#fff" stroke="#0d0b14" strokeWidth="1.2" strokeLinejoin="round" opacity=".8"/>
          </g>

          {/* Champ de sargasses au large — couche LIVE qui dérive LENTEMENT (peuplée impérativement).
              Clippée à la mer (jamais sur l'île). Sous les effets d'échouage + pins. Reste visible
              pendant le pan/zoom (les masquer au geste = sargasses qui « disparaissent » = raté UX). */}
          <g ref={fieldRef} clipPath="url(#wmSeaClip)" aria-hidden="true" data-afai-grid-state={afaiGridState.mode} opacity={afaiGridState.opacity} style={{pointerEvents:"none"}}/>

          {/* Couche LIVE des effets d'échouage (peuplée impérativement par l'effet beaching).
              Sous les pins → le pin rouge `avoid` de la plage coiffe son dépôt = le verdict.
              Reste visible pendant le geste (ne PAS masquer : les sargasses ne doivent jamais
              disparaître quand on interagit). */}
          <g ref={fxRef} aria-hidden="true" style={{pointerEvents:"none"}}/>

          {/* Pins plages — marqueurs comic teardrop ink-outline.
              Gate `dataReady` : on ne peint PAS les pins tant que la donnée réelle n'est
              pas prête → apparition UNIQUE et définitive (jamais gris→couleur). Le fond
              de carte baké reste visible en attendant (pas de cul-de-sac). */}
          {(dataReady?beachList:[]).map(b=>{
            const st=b.days[day] // beachList is sanitized before rendering
            const isSel=selected?.id===b.id
            // Rétrogradé en point dans un cluster dense (sauf le sélectionné) → petit point cliquable,
            // hit-zone élargie, pas de label. Tap → ouvre la fiche (funnel préservé).
            if(pinTier[b.id]==="dot"&&!isSel){
              const dotCol=st==="clean"?"#22C55E":st==="moderate"?"#B87A00":st==="avoid"?"#E8522A":"#9aa0a8"
              // Daté (12–36 h) : anneau pointillé autour du point = dernier état observé,
              // jamais confondu avec un verdict courant.
              const datedDot=!wmDecisionAvailable&&st!=null
              return(
                <g key={b.id} data-wm-marker={b.id} transform={`translate(${b.vx.toFixed(1)} ${b.vy.toFixed(1)})`} style={{cursor:"pointer"}}
                  onClick={e=>openBeachFromMap(b,"map_dot",e)}>
                  <circle r={mapPinHitOff?"8":"12"} fill="transparent"/>
                  <circle r="3.2" fill={dotCol} stroke={INK} strokeWidth="1"/>
                  {datedDot&&<circle r="5.6" fill="none" stroke={dotCol} strokeWidth="1.2" strokeDasharray="1.8 1.6"/>}
                </g>
              )
            }
            const fill=st==="clean"?"url(#wmPinClean)":st==="moderate"?"url(#wmPinMod)":st==="avoid"?"url(#wmPinAvoid)":"#9aa0a8"
            const s=isSel?1.18:1
            // Daté (12–36 h) : le pin garde la teinte du DERNIER état observé mais
            // se lit comme historique (estompé + contour pointillé + horloge).
            const dated=!wmDecisionAvailable&&st!=null
            return(
              <g key={b.id} data-wm-marker={b.id}
                transform={`translate(${b.vx.toFixed(1)} ${b.vy.toFixed(1)})`}
                style={{cursor:"pointer"}}
                onClick={e=>{
                  // Tap pin → OUVRE la fiche directement (chemin tactile fiable : le pin est
                  // dans le SVG qui reçoit le touch ; le CTA « Voir la plage » en couche chrome
                  // n'était pas tapable au doigt → funnel cassé, fix P0 audit). La couleur du
                  // pin indique déjà le statut, pas besoin d'aperçu intermédiaire.
                  openBeachFromMap(b,"map_pin",e)
                }}>
                {/* Hit-zone tactile ≥44px (transparente, art inchangé) — fix dead/rage-clicks carte.
                    Reste HORS du groupe animé : la zone cliquable ne bouge jamais, même pendant
                    le pop-in d'entrée (aucun tap perdu). */}
                {!mapPinHitOff&&<circle r="22" cy="-9" fill="transparent"/>}
                {/* ── POP-IN D'ENTRÉE (« Le Veilleur scanne ») ──────────────────────────────────
                    Groupe SANS attribut transform (le CSS transform écraserait le placement) :
                    le pin sort de dessous le faisceau, léger overshoot comic puis se pose.
                    Quand mapScan est faux : ni classe ni style → rendu historique identique. */}
                <g className={mapScan?"wmPinPop":undefined} opacity={1}
                   style={mapScan?{animation:`wmPinPop .52s cubic-bezier(.34,1.56,.64,1) ${pinPopDelay(b.id)}s both`}:undefined}>
                {/* Soft pulsing glow behind alert/moderate markers */}
                {(st==="avoid"||st==="moderate")&&<circle r="18" cy="-9" fill={st==="avoid"?"#E8522A":"#B87A00"} opacity=".12" className="pulseAnim" style={{transformBox:"fill-box",transformOrigin:"center"}}/>}
                {/* halo doux pour les propres / pulsation sélection */}
                {(!noAnim&&st==="clean")&&<circle r="13" cy="-9" fill="url(#wmPhalo)"
                  style={{animation:"wmHalo 3.6s ease-in-out infinite"}}/>}
                {/* PREMIUM — anneau « à éviter » du jour AFFICHÉ : UNIQUEMENT sur le pin
                    SÉLECTIONNÉ (1 à l'écran) — l'anneau pulsant sur N pins faisait « gadget »
                    (revue product-design). Le pin rouge porte déjà le statut ; le badge
                    « bascule J+N » reste le seul signal d'ambiance. Pulse si anim, pointillé
                    statique si reduced-motion (a11y). */}
                {mapPremium&&st==="avoid"&&day>=1&&isSel&&(
                  noAnim
                    ? <circle r="11" cy="-9" fill="none" stroke="#E8522A" strokeWidth="2" strokeDasharray="3 2.4" aria-hidden="true"/>
                    : <circle r="11" cy="-9" fill="none" stroke="#E8522A" strokeWidth="2"
                        style={{transformBox:"fill-box",transformOrigin:"center",animation:"wmAvoidPulse 1.9s ease-out infinite",animationDelay:`${((Math.abs(b.vx*7+b.vy*13))%900)/1000}s`}} aria-hidden="true"/>
                )}
                {/* PREMIUM — badge d'AMBIANCE « bascule J+N » : on lit d'un coup d'œil, sans rien taper,
                    quelles plages basculent et quand. Corail (imminent) / pâle+petit (horizon lointain) /
                    ✓ vert UNIQUEMENT si la semaine entière est mesurée ET propre (jamais sur données
                    partielles). En rollback ?mapfrise=0 → ancien badge or « +Nj ». */}
                {mapPremium&&(()=>{
                  if(mapFriseOff){
                    if(b.firstHit==null||b.firstHit<1)return null
                    return(<g transform="translate(0 -31)" aria-hidden="true" pointerEvents="none">
                      <rect x="-14" y="-7" width="28" height="13.5" rx="6.75" fill="#FFC72C" stroke={INK} strokeWidth="1.4"/>
                      <text x="0" y="2.7" textAnchor="middle" fontSize="8" fontWeight="800" fill="#0d0b14" fontFamily="'Bricolage Grotesque',system-ui,sans-serif">{ti(lang,DAY_LBL[b.firstHit])}</text>
                    </g>)
                  }
                  if(b.firstHit!=null&&b.firstHit>=1){
                    const far=b.firstHit>=4, w=far?25:28
                    return(<g transform="translate(0 -31)" aria-label={`${_t(lang,"bascule","flips","cambia")} ${ti(lang,DAY_LBL[b.firstHit])}`} pointerEvents="none">
                      <rect x={-w/2} y="-7" width={w} height="13.5" rx="6.75" fill={far?"#F2A57A":"#E8522A"} stroke={INK} strokeWidth="1.4"/>
                      <text x="0" y="2.7" textAnchor="middle" fontSize={far?7:8} fontWeight="800" fill="#fff" fontFamily="'Bricolage Grotesque',system-ui,sans-serif">{ti(lang,DAY_LBL[b.firstHit])}</text>
                    </g>)
                  }
                  // Pas de badge « ✓ propre » d'ambiance : en saison calme ce serait sur quasi tous
                  // les pins (clutter). Le pin vert = propre aujourd'hui ; la frise (au tap) montre
                  // la semaine propre complète. On ne marque QUE ce qui mérite l'attention (bascule).
                  return null
                })()}
                {/* Horloge datée : ce pin est le DERNIER état observé (12–36 h),
                    pas un verdict actuel — jamais de mot « aujourd'hui ». */}
                {dated&&(
                  <g transform="translate(0 -31)" aria-hidden="true">
                    <circle r="6" fill="#fdf6e3" stroke={INK} strokeWidth="1.4"/>
                    <path d="M0 -3.2 V0 L2.1 1.5" fill="none" stroke={INK} strokeWidth="1.2" strokeLinecap="round"/>
                  </g>
                )}
                {/* ombre au sol */}
                <ellipse cx="0" cy="1" rx={5*s} ry={2*s} fill="#062033" opacity=".4"/>
                {/* corps teardrop : pointe en bas (cy=0), bulbe au-dessus */}
                <g transform={`scale(${s})`} style={{transition:"transform .16s cubic-bezier(.34,1.56,.64,1)"}}>
                  <path d="M0 0 C-5.4 -7 -8 -10.4 -8 -14.4 A8 8 0 1 1 8 -14.4 C8 -10.4 5.4 -7 0 0 Z"
                    fill={fill} stroke={INK} strokeWidth="1.6" strokeLinejoin="round"
                    strokeDasharray={dated?"2.6 1.8":undefined}/>
                  {/* reflet lumineux (volume comic) */}
                  <ellipse cx="-2.6" cy="-17" rx="2.4" ry="3.2" fill="#fff" opacity=".5"/>
                  {/* score visible quand sélectionné, sinon trou blanc */}
                  {isSel&&b.score!=null
                    ? <text x="0" y="-11.4" textAnchor="middle"
                        fontSize="8.5" fontWeight="800" fill={INK}
                        fontFamily="'AntonLC','Anton',sans-serif">{Math.round(b.score)}</text>
                    : <circle cx="0" cy="-14.4" r="3" fill="#fff" stroke={INK} strokeWidth=".7"/>}
                </g>
                </g>
              </g>
            )
          })}

        </g>

        {/* Veilleur satellite — canonique comic, hors du monde, ne zoome pas, veille la mer */}
        <g transform="translate(666 44) scale(.84)" opacity=".95" aria-hidden="true">
          <circle cx="60" cy="60" r="46" fill="url(#wmPhalo)"/>
          {/* panneaux solaires comic ink — encre + reflet teal (plus de violet : cohérence
              palette golden-hour, lisibilité préservée : contour ink inchangé). */}
          <g stroke="#0d0b14" strokeWidth="2.5">
            <rect x="2"   y="50" width="30" height="20" rx="3" fill="#0d0b14" transform="rotate(-8 17 60)"/>
            <rect x="88"  y="50" width="30" height="20" rx="3" fill="#0d0b14" transform="rotate(8 103 60)"/>
            <path d="M8 66 L26 52" stroke="#1EC8A0" strokeWidth="1.6" opacity=".75" transform="rotate(-8 17 60)"/>
            <path d="M94 66 L112 52" stroke="#1EC8A0" strokeWidth="1.6" opacity=".75" transform="rotate(8 103 60)"/>
            <line x1="32" y1="60" x2="46" y2="60"/><line x1="88" y1="60" x2="74" y2="60"/>
          </g>
          {/* corps crème */}
          <circle cx="60" cy="63" r="34" fill="#fdf6e3" stroke="#0d0b14" strokeWidth="3"/>
          {/* antenne + boule or (gold = accent, jamais sur un statut) */}
          <line x1="60" y1="29" x2="60" y2="14" stroke="#0d0b14" strokeWidth="3"/>
          <circle cx="60" cy="11" r="5" fill="#FFC72C" stroke="#0d0b14" strokeWidth="2"/>
          {/* ŒIL AMICAL — iris selon humeur. À l'entrée « Le Veilleur scanne », l'iris balaie
              puis se pose (amplitude volontairement courte : l'iris ne sort JAMAIS du
              globe oculaire. transform-box fill-box : le CSS ne touche QUE l'iris). */}
          <circle cx="60" cy="63" r="20" fill="#0d0b14"/>
          <circle cx="60" cy="63" r="14" fill={vant}
            className={mapScan?"wmIrisScan":undefined}/>
          {/* ONDE DE SCAN : un seul cercle teal qui part de l'œil et s'évapore (le Veilleur
              vient de mesurer). Parade sur UNE frame, décorative, masquée en reduced-motion
              car tout ce bloc n'est peint que si mapScan. */}
          {mapScan&&<circle cx="60" cy="63" r="17" fill="none" stroke="#1EC8A0" strokeWidth="2"
            className="wmScanRing"/>}
          <circle cx="60" cy="63" r="6"  fill="#0d0b14"/>
          <circle cx="55" cy="58" r="2.5" fill="#fff"/>
          {/* sourcil + sourire */}
          <path d="M44 47 Q60 41 76 47" stroke="#0d0b14" strokeWidth="3" fill="none" strokeLinecap="round"/>
          <path d="M50 89 Q60 95 70 89" stroke="#0d0b14" strokeWidth="3" fill="none" strokeLinecap="round"/>
          {/* Orbital ring around Veilleur */}
          <circle cx="60" cy="60" r="52" fill="none" stroke="#FFC72C" strokeWidth="1" opacity=".12"
            style={{pointerEvents:"none",transformOrigin:"60px 60px",transformBox:"fill-box",animation:noAnim?"none":"bob 6s ease-in-out infinite"}}/>
        </g>
      </svg>

      {/* ══ BALAYAGE SATELLITE D'ENTRÉE — « Le Veilleur scanne » (UNE fois, ~0,75 s) ═══════════
          Voile opaque qui bat en retraite de la gauche vers la droite : l'île, les sargasses
          et les pins sont RÉVÉLÉS au passage du faisceau — pas repeints, le voile porte le
          MÊME dégradé que le fond de carte (MAP_BG_*) donc aucune couture au bord du faisceau.
          Au-dessus de la carte ET des étiquettes (z5.2/5.3), SOUS le chrome (z10) → les noms de
          plages sortent du balayage en même temps que l'île (une seule histoire de reveal),
          et aucun bouton n'est jamais masqué ni retardé.
          Décoratif pur : pointer-events:none, aria-hidden, et RENDU NULL quand le scan est
          off (?mapscan=0) ou en reduced-motion → état historique identique. */}
      {mapScan&&<>
        <div aria-hidden="true" className="wmScanWipe" style={{
          position:"absolute",inset:0,pointerEvents:"none",zIndex:5.2,
          background:warm?MAP_BG_WARM:MAP_BG_COLD,
        }}/>
        {/* Faisceau : bande de lumière + ticks de grille satellite qui glissent avec lui. */}
        <div aria-hidden="true" className="wmScanBeam" style={{
          position:"absolute",top:0,bottom:0,left:0,width:"26%",pointerEvents:"none",zIndex:5.3,
          mixBlendMode:"screen",
          background:"linear-gradient(90deg,rgba(255,255,255,0) 0%,rgba(255,244,214,.16) 40%,rgba(255,250,232,.5) 76%,rgba(255,255,255,.82) 100%)",
        }}>
          <div aria-hidden="true" className="wmScanBeamTicks" style={{position:"absolute",inset:0,
            backgroundImage:"repeating-linear-gradient(90deg,rgba(255,255,255,.5) 0 1px,transparent 1px 26px)",
            opacity:.45}}/>
        </div>
      </>}

      {/* Labels plages — couche HTML screen-space (hors transform SVG → taille pixel constante).
          Nom À CÔTÉ DU PIN, uniquement pour les ~5 plages les plus impactées (labeledIds). */}
      <div ref={labelLayerRef} style={{position:"absolute",inset:0,pointerEvents:"none",zIndex:5,overflow:"hidden"}}>
        {(dataReady?beachList:[]).filter(b=>labeledIds.has(b.id)).map(b=>{
          const st=b.days[day]
          const col=STATUS_C[st]||"#888"
          const li=lang==="en"?1:lang==="es"?2:0
          // Daté (12–36 h) : le libellé porte l'ÂGE de la mesure, jamais le mot de
          // verdict (« GO »/« ÉVITER ») qui se lirait comme une recommandation actuelle.
          const dated=!wmDecisionAvailable&&st!=null
          const openB=e=>openBeachFromMap(b,"map_label",e)
          return(
            <div key={b.id}
              className="sg-maplabel"
              data-vx={b.vx}
              data-vy={b.vy}
              data-status={st}
              data-dated={dated?"1":"0"}
              data-sel={selected?.id===b.id?"1":"0"}
              data-vmui="1"
              {...(mapLabelTapOff?{}:{onClick:openB,
                // Avec la couche clavier (défaut), les pins portent la navigation : le label
                // reste une cible POINTEUR (pas de 2e arrêt de tabulation pour la même plage).
                ...(mapPinKbdOff?{role:"button",tabIndex:0,"aria-label":dated?`${b.name} · ${wmDated.ageLabel}`:b.name,onKeyDown:e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openB(e)}}}:{})})}
              style={{
                position:"absolute",left:0,top:0,
                // Naît MASQUÉ : declutter() révèle (visibility='visible') le seul
                // sous-ensemble gardé, sinon le 1er paint montre TOUS les noms puis le
                // débounce 90ms en masque la plupart (« flash de tous les noms »).
                visibility:"hidden",
                transform:"translate(-50%,-100%)",
                paddingBottom:mapLabelTapOff?8:14,
                textAlign:"center",
                whiteSpace:"nowrap",
                ...(mapLabelTapOff?{}:{pointerEvents:"auto",cursor:"pointer"}),
              }}>
              <div className={"sg-maplabel-scrim"+(mapLabelScrimOff?"":" on")}>
              <div style={{
                font:"800 11px/1 'Bricolage Grotesque',system-ui,sans-serif",
                color:"#fff",
                textShadow:`1px 1px 0 ${INK},0 0 5px ${INK},0 0 9px rgba(13,11,20,.65)`,
              }}>{b.name}</div>
              <div style={{
                // Lisibilite (audit 2026-10-22 : badge de statut en 9px, sous le
                // seuil lisible, surtout « IR A PLAYA »). Plancher 11px sur mobile,
                // jusqu a 12px sur grand ecran. La couche est en HTML screen-space
                // (taille pixel constante) ; declutter() masque les etiquettes qui
                // se chevauchent, donc aucun texte tronque ni superpose n apparait.
                font:"800 clamp(11px,2.9vw,12px)/1 'Bricolage Grotesque',system-ui,sans-serif",
                letterSpacing:".05em",
                textTransform:"uppercase",
                color:col,
                marginTop:2,
                textShadow:`1px 1px 0 ${INK},0 0 4px ${INK}`,
              }}>{dated?`${STATUS_LBL[st]?.[li]||""} · ${wmDated.ageLabel}`:STATUS_LBL[st]?.[li]}</div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Couche CLAVIER / LECTEUR D'ÉCRAN (cf. mapPinKbdOff) : un bouton HTML par plage,
          invisible et empilé. UN SEUL arrêt de tabulation (roving), flèches = plage
          suivante/précédente, Entrée/Espace = fiche (bouton natif). L'anneau de focus est
          dessiné sur le pin RÉEL (coordonnées écran via worldToScreen) puisque les boutons
          n'ont pas de position visuelle propre. Honnêteté : en état DATÉ (12-36 h) le
          libellé annonce l'âge de l'observation, jamais le mot du verdict courant. */}
      {!mapPinKbdOff && dataReady && beachList.length>0 && (
        <div style={{position:"absolute",inset:0,pointerEvents:"none",zIndex:6}}>
          <div role="group" aria-label={_t(lang,
            "Plages de la carte. Flèches pour parcourir, Entrée pour ouvrir la fiche.",
            "Map beaches. Arrow keys to move, Enter to open the beach page.",
            "Playas del mapa. Flechas para recorrer, Intro para abrir la ficha.")}>
            {beachList.map((b,i)=>{
              const st=b.days[day]
              const dated=!wmDecisionAvailable&&st!=null
              const label=pinAccessibleLabel({
                name:b.name,
                dayLabel: day>0 ? ti(lang,DAY_LBL[day]) : null,
                statusLabel: STATUS_LBL[st]?.[langIdx],
                ageLabel: dated&&wmDated ? wmDated.ageLabel : null,
                dated,
                fallbackLabel:_t(lang,"état non disponible","status unavailable","estado no disponible"),
              })
              return(
                <button key={b.id} type="button" data-wm-pin={b.id}
                  ref={el=>{kbdRefs.current[i]=el}}
                  tabIndex={i===kbdPin?0:-1}
                  aria-label={label}
                  onFocus={()=>onKbdPinFocus(b,i)}
                  onBlur={()=>setKbdRing(null)}
                  onKeyDown={e=>onKbdPinKeyDown(e,i)}
                  onClick={()=>openBeachFromMap(b,"map_kbd")}
                  style={{position:"absolute",left:0,top:0,width:44,height:44,opacity:0,
                    border:0,padding:0,margin:0,background:"none",pointerEvents:"none",outline:"none"}}/>
              )
            })}
          </div>
          {kbdRing&&(()=>{
            const b=beachList[kbdPin]
            if(!b||b.id!==kbdRing.id) return null
            const st=b.days[day]
            const dated=!wmDecisionAvailable&&st!=null
            const stateTxt=dated
              ? (wmDated&&wmDated.ageLabel)||_t(lang,"état non disponible","status unavailable","estado no disponible")
              : STATUS_LBL[st]?.[langIdx]||_t(lang,"état non disponible","status unavailable","estado no disponible")
            return(<>
              <div aria-hidden="true" style={{position:"absolute",left:kbdRing.x,top:kbdRing.y,
                transform:"translate(-50%,-50%)",width:48,height:48,borderRadius:"50%",boxSizing:"border-box",
                border:"3px solid var(--oi-focus,#3BD9C5)",boxShadow:`0 0 0 2.5px ${INK}`}}/>
              <div aria-hidden="true" style={{position:"absolute",left:kbdRing.x,
                // Pin près du bord haut (sous la chrome) → l'étiquette passe SOUS l'anneau
                // au lieu de sortir de l'écran.
                top:kbdRing.y+(kbdRing.y<130?30:-30),
                transform:kbdRing.y<130?"translate(-50%,0)":"translate(-50%,-100%)",
                background:"#fdf6e3",
                border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:10,padding:"6px 9px",
                whiteSpace:"nowrap",pointerEvents:"none"}}>
                <div style={{font:"400 14px/1.1 'AntonLC','Anton',sans-serif",color:INK}}>{b.name}</div>
                <div style={{font:"800 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".04em",
                  textTransform:"uppercase",marginTop:3,display:"flex",alignItems:"center",gap:5,color:INK}}>
                  <span style={{width:8,height:8,borderRadius:"50%",background:STATUS_C[st]||"#9aa0a8",border:`1.5px solid ${INK}`}}/>
                  {stateTxt}
                </div>
              </div>
            </>)
          })()}
        </div>
      )}

      {/* ══ CHROME HTML ══════════════════════════════════════════════════════════ */}
      {/* data-vmui : le handler de pan (onDown) ignore les pointeurs qui démarrent ici,
          sinon un tap "tremblé" (>2px) sur un bouton (ex. « Voir la plage ») est traité
          comme un pan → setSelected(null) + setPointerCapture volent le clic au bouton
          → la fiche ne s'ouvrait jamais au doigt (P0 audit). */}
      <div data-vmui="1" style={{position:"fixed",inset:0,pointerEvents:"none",zIndex:10}}>

        {/* Barre top — à l'entrée « Le Veilleur scanne », le chrome descend en douceur APRÈS le
            balayage (le balayage révèle la carte, le chrome se pose ensuite : une seule
            direction de lecture, pas de concours d'animations). Additif : pas de style
            d'animation quand mapScan est faux → rendu historique identique. */}
        <div className={mapScan?"wmChromeIn":undefined} style={{
          position:"absolute",top:0,left:0,right:0,
          display:"flex",alignItems:"center",justifyContent:"space-between",
          padding:"calc(12px + env(safe-area-inset-top)) 16px 12px",
          maxWidth:560,margin:"0 auto",
        }}>
          {/* Pill de fraîcheur satellite — source et ÂGE explicites, sans alarme globale prématurée.
              Recette comic : papier crème, liseré encre, ombre dure. L'ÂGE est du texte sur
              fond clair → ENCRE (loi palette : jamais d'or/teal en texte sur le papier), la
              fraîcheur reste portée par la pastille teintée + le point coloré.
              Couleur verte = satellite <12h ; neutre = 12–36h ; ambre = >=36h. */}
          <div {...(!mapLiveTapOff?{role:"button",tabIndex:0,"aria-label":_t(lang,"Voir notre fiabilité","See our reliability","Ver nuestra fiabilidad"),onClick:_relGo,onKeyDown:e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();_relGo()}}}:{})} className="sg-freshpill" style={{
            display:"inline-flex",alignItems:"center",gap:7,pointerEvents:"auto",
            whiteSpace:"nowrap",flexShrink:0,
            padding:"6px 12px 6px 10px",borderRadius:999,minHeight:mapLiveTapOff?undefined:44,boxSizing:"border-box",
            cursor:mapLiveTapOff?undefined:"pointer",
            background:"#fdf6e3",
            border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,
          }}>
            <div style={{
              width:8,height:8,borderRadius:"50%",background:wmSatColor,border:`1.5px solid ${INK}`,
            }}/>
            {/* flexShrink:0 : à 390 px la recherche (flex:1) doit céder la place,
                pas le libellé de fraîcheur (mesuré : « MESURE SATELLITE » tronqué
                à 44 px au lieu de 116). */}
            <span className="sg-freshlbl" style={{flexShrink:0,font:"800 14px/1 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".06em",textTransform:"uppercase",color:INK}}>{wmSatLbl}</span>
            <span className="sg-freshage" style={{flexShrink:0,font:"700 14px/1 'JetBrains Mono',monospace",color:INK,marginLeft:2,
              background:wmTint(wmSatColor,"#fdf6e3",.16),
              border:`1.5px solid ${INK}`,borderRadius:999,padding:"1.5px 6px"}}>
              {wmSatAge}
            </span>
          </div>
          {/* P7 — Recherche plage par nom (carte-monde) */}
          <div style={{position:"relative",flex:1,minWidth:0,margin:"0 8px",maxWidth:260,pointerEvents:"auto"}}>
            <div style={{display:"flex",alignItems:"center",gap:6,background:"#fdf6e3",border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:10,padding:"6px 10px",minHeight:44,boxSizing:"border-box"}}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" style={{opacity:.5,flexShrink:0}}><circle cx="10" cy="10" r="6.5"/><path d="m20 20-5-5"/></svg>
              <input value={query} onChange={e=>setQuery(e.target.value)}
                aria-label={_t(lang,"Chercher une plage","Search for a beach","Buscar una playa")}
                placeholder={_t(lang,"Chercher…","Search…","Buscar…")}
                /* font-size 16px OBLIGATOIRE : iOS Safari zoome la page dès qu'un <input>
                   focus a un font-size < 16px, et NE réinitialise PAS ce zoom quand l'overlay
                   plein écran (ChasseDetail, position:fixed) s'ouvre au clic d'un résultat →
                   fiche « zoomée »/décalée, interface cassée. Garder ≥16px. */
                style={{flex:1,minWidth:0,minHeight:32,background:"none",border:"none",outline:"none",font:"700 16px/1 'Bricolage Grotesque',system-ui,sans-serif",color:INK}}/>
              {query&&<button type="button" onClick={()=>setQuery("")} aria-label={_t(lang,"Effacer la recherche","Clear search","Borrar búsqueda")} style={{background:"none",border:"none",color:INK,opacity:.5,cursor:"pointer",fontSize:14,lineHeight:1,padding:0,width:32,height:32,flexShrink:0}}>✕</button>}
            </div>
            {matches.length>0&&(
              /* Revue 2026-12-22 : dropdown ancré au bord droit du champ mais
                 élargi (min 340px / viewport-24) — avant, largeur du champ
                 mobile (~140px) enroulait « Grande Anse du Carbet » sur
                 4 lignes (nom 45×60px mesuré). Nom sur 1-2 lignes, commune
                 jamais écrasée, cible ≥44px. */
              <div role="listbox" aria-label={_t(lang,"Résultats de recherche","Search results","Resultados de búsqueda")} style={{position:"absolute",top:"calc(100% + 6px)",left:"auto",right:-8,width:"min(340px,calc(100vw - 24px))",background:"#fdf6e3",border:`2.5px solid ${INK}`,boxShadow:`3px 4px 0 ${INK}`,borderRadius:12,overflow:"hidden",zIndex:20}}>
                {matches.map(b=>(
                  <button type="button" role="option" aria-selected="false" key={b.id} onClick={()=>{try{track&&track("sg_map_search_open",{id:b.id})}catch(_){}; setQuery(""); onOpenBeach&&onOpenBeach(b)}}
                    style={{display:"flex",alignItems:"center",gap:8,width:"100%",minHeight:44,boxSizing:"border-box",textAlign:"left",background:"none",border:"none",borderBottom:"1px solid rgba(13,11,20,.12)",padding:"10px 12px",cursor:"pointer",font:"700 14px/1.25 'Bricolage Grotesque',system-ui,sans-serif",color:INK}}>
                    <span style={{width:9,height:9,borderRadius:"50%",background:STATUS_C[b.status]||"#9aa0a8",flexShrink:0}}/>
                    <span style={{flex:1,minWidth:0}}>{b.name}</span>
                    {b.commune&&<span style={{opacity:.55,fontWeight:600,fontSize:12,flexShrink:0}}>{b.commune}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          {/* Fermer (hors rootMode) */}
          {!rootMode&&<button type="button" onClick={onClose} style={{
            border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,
            background:"#fdf6e3",
            color:INK,font:"800 12px/1 'Bricolage Grotesque',system-ui,sans-serif",
            padding:"8px 12px",borderRadius:10,cursor:"pointer",pointerEvents:"auto",
          }}>✕</button>}
        </div>

        {/* Contrôles PERSO VISIBLES sur l'accueil-carte — cluster vertical top-right,
            SOUS la barre (ne compresse pas la recherche). Notifications + compte
            (gérer/résilier). Classe .sg-mapnav (doublé-classe + !important) : bat le
            skin theme-comic dont le var(--sg-card) est inerte sur body (dette tokens). */}
        {/* SARG-8H-H6 — Segment ÎLES MQ/GP (ex-Header, invisible sous la carte).
            Rangée du cluster, à gauche : même top (inset+62) pour rester SOUS la
            barre fraîcheur+recherche sans la compresser. Recette pill carte
            (#fdf6e3/ink/or actif = sémantique Header « or pleine »), cibles 44px. */}
        {showMapIsland&&(
          <div role="group" aria-label={_t(lang,"Région","Region","Región")} style={{position:"absolute",left:16,
            top:topInset?(topInset+62)+"px":"calc(62px + env(safe-area-inset-top))",
            display:"inline-flex",alignItems:"center",pointerEvents:"auto",zIndex:3,
            background:"#fdf6e3",border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:999}}>
            {["mq","gp"].map(id=>(
              <button key={id} type="button" className="sg-mapisl" aria-pressed={island===id}
                onClick={()=>{try{track&&track("sg_island_switch",{to:id})}catch(_){}; onIslandChange(id)}}
                style={{minWidth:44,minHeight:44,padding:"0 10px",border:"none",borderRadius:999,cursor:"pointer",
                  background:island===id?"#FFC72C":"transparent",color:INK,
                  font:"800 14px/1 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".04em"}}>{id==="mq"?"MQ":"GP"}</button>
            ))}
          </div>
        )}
        {showMapNav&&(
          <div style={{position:"absolute",right:16,
            top:topInset?(topInset+62)+"px":"calc(62px + env(safe-area-inset-top))",
            display:"flex",flexDirection:"row",gap:9,pointerEvents:"auto",zIndex:3}}>
            {onEnableNotif&&(
              <button type="button" className="sg-mapnav" onClick={()=>{try{track&&track("sg_map_notif_click",{on:bellOn?1:0})}catch(_){}; onEnableNotif()}}
                aria-label={bellOn?_t(lang,"Désactiver les alertes sargasses","Turn off sargassum alerts","Desactivar alertas de sargazo"):_t(lang,"Activer les alertes sargasses","Enable sargassum alerts","Activar alertas de sargazo")}
                title={bellOn?_t(lang,"Alertes activées — couper","Alerts on — turn off","Alertas activadas — apagar"):_t(lang,"Alertes","Alerts","Alertas")}>
                <svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true">
                  <path d="M6 9.5a6 6 0 0 1 12 0c0 4.4 1.8 5.5 1.8 5.5H4.2S6 13.9 6 9.5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill={bellOn?"currentColor":"none"}/>
                  <path d="M10 19a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                  {!bellOn&&<path d="M4 4L20 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>}
                </svg>
              </button>
            )}
            {onAccess&&(
              <button type="button" className="sg-mapnav" onClick={()=>{try{track&&track("sg_map_access_click",{premium:!!isPremium})}catch(_){}; onAccess()}}
                aria-label={isPremium?_t(lang,"Mon compte — gérer ou résilier l'abonnement","My account — manage or cancel subscription","Mi cuenta — gestionar o cancelar suscripción"):_t(lang,"Mon accès","My access","Mi acceso")}
                title={isPremium?_t(lang,"Mon compte","My account","Mi cuenta"):_t(lang,"Mon accès","My access","Mi acceso")}
                style={{position:"relative"}}>
                <svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true">
                  <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="2"/>
                  <path d="M5.5 19.5a6.5 6.5 0 0 1 13 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                </svg>
                {isPremium&&<span aria-hidden="true" style={{position:"absolute",top:-4,right:-4,width:13,height:13,borderRadius:"50%",background:"#FFC72C",border:`2px solid ${INK}`}}/>}
              </button>
            )}
            {/* SARG-8H-H6 — Thème (ex-Header) : picto seul, même gabarit sticker.
                Masqué ≤360px par CSS (.sg-mapnav-theme) pour laisser la place au
                segment îles à gauche — à 320px les 4 stickers + segment se
                chevauchaient de ~8px (mesuré). Le thème reste un réglage
                cosmétique ; langue/îles (fonctionnels) priment. */}
            {showMapTheme&&(
              <button type="button" className="sg-mapnav sg-mapnav-theme" onClick={()=>onThemeToggle()}
                aria-label={theme==="dark"?"Light mode":"Dark mode"}>
                {theme==="dark"
                  ?(<svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 7 7 0 1 0 20 14.5z" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>)
                  :(<svg viewBox="0 0 24 24" width="21" height="21" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="2"/><g stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7"/></g></svg>)}
              </button>
            )}
            {/* SARG-8H-H6 — Langue (ex-Header) : label = langue CIBLE (langNext
                calculé par le parent, même formule que le rail : cycle FR→EN→ES
                ou primary↔secondary en nouvelle région). */}
            {showMapLang&&(
              <button type="button" className="sg-mapnav" onClick={()=>onLangToggle()}
                aria-label={langNext==="en"?"Switch to English":langNext==="es"?"Cambiar a español":"Passer en français"}
                style={{font:"800 14px/1 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".03em"}}>{String(langNext).toUpperCase()}</button>
            )}
          </div>
        )}

        {/* H1 + jauge — décalé sous le cluster contrôles quand il est visible (showMapNav)
            → header 2 rangées propre (recherche + contrôles), zéro chevauchement 360/390/430. */}
        <div style={{
          position:"absolute",top:topInset?(topInset+58+(showMapNav?54:0))+"px":`calc(${58+(showMapNav?54:0)}px + env(safe-area-inset-top))`,
          left:0,right:0,maxWidth:560,margin:"0 auto",padding:"0 18px",pointerEvents:"none",
        }}>
          {(mapTitleOff||!selected)&&(<>
          <h2 style={{
            fontFamily:"'AntonLC','Anton',sans-serif",
            fontWeight:400,letterSpacing:"-.01em",textTransform:"uppercase",
            fontSize:"clamp(24px,6.4vw,32px)",lineHeight:.96,color:"#fff",
            textShadow:`2px 2px 0 ${INK},0 3px 14px rgba(0,0,0,.45)`,margin:0,
          }}>
            {regionName} <span style={{color:"#ffd23f"}}>{dayLbl}</span>
          </h2>
          {wmShowable && <div {...(!mapCleanTapOff?{role:"button",tabIndex:0,"aria-label":_t(lang,`Voir les statuts des plages près de moi : ${cleanCnt} propres, ${avoidCnt} à éviter`,`See nearby beach status: ${cleanCnt} clean, ${avoidCnt} to avoid`,`Ver el estado de playas cercanas: ${cleanCnt} limpias, ${avoidCnt} a evitar`),onClick:()=>{try{track&&track("sg_map_cleancount_tap",{island})}catch(_){};nearMe()},onKeyDown:e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();try{track&&track("sg_map_cleancount_tap",{island})}catch(_){};nearMe()}}}:{})} style={{
            marginTop:9,display:"inline-flex",flexWrap:"wrap",alignItems:"center",gap:9,rowGap:6,maxWidth:"calc(100vw - 36px)",pointerEvents:"auto",
            cursor:mapCleanTapOff?undefined:"pointer",
            background:"#fdf6e3",
            border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:12,padding:"8px 13px",
          }}>

              <div style={{display:"inline-flex",alignItems:"center",gap:8,padding:"7px 13px 8px",background:"#eafaf1",
                border:`2.5px solid ${INK}`,borderRadius:12,boxShadow:`3px 3px 0 ${INK}`}}>
                <b style={{fontFamily:"'AntonLC','Anton',sans-serif",fontWeight:400,fontSize:26,lineHeight:1,color:"#177A42"}}>{cleanCnt}</b>
                <span style={{font:"800 12px/1.15 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".04em",
                  textTransform:"uppercase",color:"#0E5C2E"}}>{_t(lang,"plages propres","clean beaches","playas limpias")}<br/>
                  <span style={{fontWeight:700,letterSpacing:".02em",textTransform:"none",color:"#0E5C2E"}}>{dayLbl}</span></span>
              </div>
              <span aria-label={_t(lang,`${avoidCnt} plages à éviter ${dayLbl}`,`${avoidCnt} beaches to avoid ${dayLbl}`,`${avoidCnt} playas que evitar ${dayLbl}`)}
                style={{
                  display:"inline-flex",alignItems:"center",gap:4,whiteSpace:"nowrap",
                  padding:"7px 11px 8px",border:`2.5px solid ${INK}`,borderRadius:12,boxShadow:`3px 3px 0 ${INK}`,
                  background:avoidCnt>0?"#ffe0db":"#e5f8eb",
                  color:avoidCnt>0?"#a62b20":"#177A42",font:"800 12px/1 'Bricolage Grotesque',system-ui,sans-serif",
                  letterSpacing:".04em",textTransform:"uppercase",
                }}>
                <b style={{fontFamily:"'AntonLC','Anton',sans-serif",fontWeight:400,fontSize:22,lineHeight:1}}>{avoidCnt}</b>
                {_t(lang,"à éviter","to avoid","a evitar")}
              </span>

          </div>}
          </>)}

          {/* Capture email — sticker compact, VISIBLE PAR DÉFAUT sur la carte, dismissable 1×.
              Style aligné sur les overlays carte (#fdf6e3 + bord INK + ombre comic). */}
          {(!mapV2||selected)&&!emailHidden&&!emailSent&&(
            <div onPointerDown={e=>{try{e.stopPropagation()}catch(_){}}}
              style={{
                marginTop:9,display:"flex",alignItems:"center",gap:7,pointerEvents:"auto",
                maxWidth:360,background:"#fdf6e3",
                border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:12,padding:"7px 9px",
              }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2" strokeLinejoin="round" style={{flexShrink:0}}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
              <input type="email" inputMode="email" autoComplete="email"
                value={emailVal} onChange={e=>setEmailVal(e.target.value)}
                onKeyDown={e=>{if(e.key==="Enter")submitMapEmail()}}
                placeholder={_t(lang,"ton@email — verdict gratuit","your@email — free verdict","tu@email — veredicto gratis")}
                aria-label={_t(lang,"Ton email pour le verdict gratuit","Your email for free verdict","Tu email para el veredicto gratis")}
                style={{flex:1,minWidth:0,background:"#fff",border:`2px solid ${INK}`,borderRadius:8,
                  padding:"6px 9px",font:"700 16px/1 'Bricolage Grotesque',system-ui,sans-serif",color:INK,outline:"none"}}/>
              <button type="button" onClick={submitMapEmail} disabled={!emailVal||!emailVal.includes("@")}
                style={{flexShrink:0,border:`2px solid ${INK}`,
                  background:(emailVal&&emailVal.includes("@"))?"#ffd23f":"rgba(13,11,20,.08)",
                  color:INK,font:"800 12px/1 'Bricolage Grotesque',system-ui,sans-serif",
                  padding:"7px 11px",borderRadius:8,cursor:(emailVal&&emailVal.includes("@"))?"pointer":"not-allowed"}}>OK</button>
              <button type="button" onClick={()=>{try{localStorage.setItem("sg_hero_email_dismiss","1")}catch(_){}; setEmailHidden(true); try{track&&track("sg_map_email_dismiss",{})}catch(_){}}}
                aria-label={_t(lang,"Fermer","Close","Cerrar")}
                style={{flexShrink:0,background:"none",border:"none",color:INK,opacity:.5,
                  fontSize:16,lineHeight:1,cursor:"pointer",padding:"0 2px"}}>×</button>
            </div>
          )}
          {emailSent&&(
            <div style={{
              marginTop:9,display:"inline-flex",alignItems:"center",gap:7,pointerEvents:"auto",
              background:"#fdf6e3",border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:12,padding:"8px 12px",
            }}>
              <span style={{fontSize:14}}>✅</span>
              <span style={{font:"800 12px/1.2 'Bricolage Grotesque',system-ui,sans-serif",color:"#177A42"}}>
                {_t(lang,"C'est fait. Le verdict du matin t'attend demain — mesuré, pas deviné.","Done. The morning verdict lands tomorrow — measured, not guessed.","Listo. El veredicto de la mañana llega mañana — medido, no adivinado.")}
              </span>
            </div>
          )}

          {/* État DATÉ 12-36 h : explication visible sur la carte même après
              fermeture du bandeau hero (issues E2E #2033/#2034/#2035 : le
              parcours ne trouvait aucune explication, seul l'âge légende
              restait). Verdict daté assumé, jamais présenté en direct ;
              suspension seulement >=36 h (bloc ci-dessous). */}
          {wmDatedActive && (
            <div data-testid="wm-dated-notice" role="status" style={{
              marginTop:9,pointerEvents:"none",maxWidth:360,textAlign:"left",
              background:"#fdf6e3",color:INK,
              border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:12,
              padding:"8px 12px",font:"700 13px/1.35 'Bricolage Grotesque',system-ui,sans-serif",
            }}>
              {_t(lang,
                `Verdict daté, pas en direct — dernière mesure satellite ${wmSatAge}. Prochaine mesure à venir.`,
                `Dated verdict, not live — latest satellite reading ${wmSatAge}. Next reading on its way.`,
                `Veredicto fechado, no en directo — última medición satelital ${wmSatAge}. Próxima medición en camino.`)}
            </div>
          )}

          {/* PORTE D'OFFRE HONNÊTE QUAND LE VERDICT EST SUSPENDU (mission
              SARG-STALE-OFFER-CTA-6DOMAINS-20261124). Rendue UNIQUEMENT quand
              wmDecisionAvailable=false (observation stale/inconnue) et pour un
              utilisateur non Premium. Le message dit explicitement que l'observation
              satellite est en retard/à vérifier et que verdicts + prévisions sont
              suspendus ; aucun statut de plage ni prévision courante n'est exposé ici
              (les pins restent neutres via wmDecisionAvailable) et aucune promesse de
              fraîcheur n'est faite. Le clic réutilise onPremium + le parcours d'offre
              existant : aucun prix, SKU, checkout, paiement ou webhook ajouté.
              Quand wmDecisionAvailable=true, ce bloc n'existe pas → rendu inchangé. */}
          {!wmShowable && !isPremium && !staleOfferOff && (
            <div data-testid="wm-stale-offer" role="status" style={{
              marginTop:9,display:"flex",flexDirection:"column",alignItems:"flex-start",gap:6,
              pointerEvents:"auto",maxWidth:360,textAlign:"left",
              background:"#fff7ed",color:INK,
              border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:12,
              padding:"10px 12px",
            }}>
              <span data-testid="wm-stale-offer-status" style={{
                display:"inline-flex",alignItems:"center",gap:6,
                font:"800 14px/1 'Bricolage Grotesque',system-ui,sans-serif",
                letterSpacing:".06em",textTransform:"uppercase",color:"#a62b20",
              }}>⏳ {wmSatLbl}</span>
              <div data-testid="wm-stale-offer-message" style={{
                font:"800 14px/1.3 'Bricolage Grotesque',system-ui,sans-serif",color:INK,
              }}>
                {(() => { const _ageH = satelliteAgeHours({ erddapTimestamp }, Date.now()); const _dated = _ageH != null && _ageH >= 12 && _ageH < 36; return _dated
                  ? _t(lang,
                    "Dernière mesure satellite datée — verdict daté affiché avec son âge, prochaine mesure à venir.",
                    "Latest satellite reading is dated — dated verdict shown with its age, next reading on its way.",
                    "Última medición satelital fechada — veredicto fechado con su antigüedad, próxima medición en camino.")
                  : _t(lang,
                    "Observation satellite en retard ou en cours de vérification — verdicts et prévisions suspendus.",
                    "Satellite observation delayed or being verified — verdicts and forecasts are paused.",
                    "Observación satelital atrasada o en verificación — veredictos y pronósticos suspendidos."); })()}
              </div>
              {/* Valeur du pass en contexte périmé (baseline 2026-12-19 : 75 %
                  des ouvertures paywall via map_stale_offer, modal→CTA 0,45 %).
                  L'ancienne ligne ne disait que ce qui n'existe pas ; celle-ci
                  assume le daté puis dit ce que le pass apporte quand même —
                  bénéfices déjà audités (CompareTable TASK-P1-014), aucune
                  fraîcheur promise. Rollback : ?wmstaleoffer=0 (carte entière). */}
              <div data-testid="wm-stale-offer-value" style={{
                font:"700 14px/1.35 'Bricolage Grotesque',system-ui,sans-serif",color:"#5b5566",maxWidth:330,
              }}>
                {_t(lang,
                  "Le pass ne crée pas de verdict actuel. Dès la prochaine mesure publiée, il débloque la prévision 7 jours de toutes les plages et l'alerte si ta plage bascule, pendant toute sa durée.",
                  "A pass doesn't create a current verdict. As soon as the next reading is published, it unlocks the 7-day forecast for all beaches and the alert if your beach flips, for as long as it lasts.",
                  "El pase no crea un veredicto actual. En cuanto se publique la próxima medición, desbloquea el pronóstico de 7 días de todas las playas y la alerta si tu playa cambia, mientras siga vigente.")}
              </div>
              <div data-testid="wm-stale-offer-last-observation" style={{
                font:"700 14px/1.35 'Bricolage Grotesque',system-ui,sans-serif",color:"#5b5566",
              }}>
                {_t(lang,
                  `Dernière observation satellite : ${formatObservationTimestamp(erddapTimestamp, "fr")}`,
                  `Last satellite observation: ${formatObservationTimestamp(erddapTimestamp, "en")}`,
                  `Última observación satelital: ${formatObservationTimestamp(erddapTimestamp, "es")}`)}
              </div>
              <button type="button" className="sg-mapstale-cta" data-testid="wm-stale-offer-cta"
                onClick={()=>{
                  try{track&&track("sg_map_stale_offer_cta",{island})}catch(_){}
                  onPremium&&onPremium("map_stale_offer")
                }}
                style={{
                  display:"inline-flex",alignItems:"center",gap:7,
                  pointerEvents:"auto",cursor:"pointer",touchAction:"manipulation",
                  background:"#ffd23f",color:INK,
                  border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:10,
                  padding:"9px 14px",minHeight:44,boxSizing:"border-box",
                  font:"800 14px/1 'Bricolage Grotesque',system-ui,sans-serif",
                }}>
                {_t(lang,"Voir l'offre","See the offer","Ver la oferta")} <span aria-hidden="true">→</span>
              </button>
            </div>
          )}
        </div>

        {/* Aperçu vendeur B2B : carte « Partenaire (aperçu) » flottante (depuis /pro/espace/,
            ?preview_name=). Montre à l'hôtelier son futur encart. Quand ?preview_beach=
            résout SA plage (prop previewBeach, résolue dans Sargasses_PROD), la carte
            devient tappable → ouvre la fiche de LA plage où l'encart vivra (div
            role=button, pas <button> : racine .sg-onink-scope strippe la chrome des
            boutons). Verdict = 100% data, intact. */}
        {previewHotel&&(()=>{
          const openPreviewFiche=previewBeach?(via)=>{try{track&&track("sg_b2b_preview_map_tap",{beach_id:previewBeach.id,via})}catch(_){}; onOpenBeach&&onOpenBeach(previewBeach)}:null
          return (
          <div role={previewBeach?"button":undefined} tabIndex={previewBeach?0:undefined}
            onClick={openPreviewFiche?()=>openPreviewFiche("tap"):undefined}
            onKeyDown={openPreviewFiche?(e)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openPreviewFiche("kbd")}}:undefined}
            style={{position:"absolute",left:"50%",top:"min(33%, 300px)",transform:"translateX(-50%)",
            width:"calc(100% - 40px)",maxWidth:380,pointerEvents:"auto",cursor:previewBeach?"pointer":"default",
            background:"#fff",border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:14,padding:"12px 14px",
            fontFamily:"'Bricolage Grotesque',system-ui,sans-serif"}}>
            <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:7}}>
              <span style={{font:"800 8.5px/1 'Bricolage Grotesque'",letterSpacing:".09em",textTransform:"uppercase",color:"#7a7320",background:"#fbf2c4",border:`1px solid ${INK}`,borderRadius:4,padding:"2px 6px"}}>{_t(lang,"Partenaire","Partner","Socio")}</span>
              <span style={{font:"800 8.5px/1 'Bricolage Grotesque'",letterSpacing:".06em",textTransform:"uppercase",color:"#b4540a"}}>{_t(lang,"aperçu","preview","vista previa")}</span>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:11}}>
              {/* Picto SVG maison — BIBLE : zéro emoji OS. */}
              <span aria-hidden="true" style={{flex:"0 0 auto",width:42,height:42,borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",background:"#f1ede2",border:`1.5px solid ${INK}`}}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1a1726" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 21V5.5A1.5 1.5 0 0 1 5.5 4h8A1.5 1.5 0 0 1 15 5.5V21"/><path d="M15 9.5h3.5A1.5 1.5 0 0 1 20 11v10"/><path d="M2.5 21h19"/><path d="M7.7 8.6h2.3M7.7 12.4h2.3M7.7 16.2h2.3"/></svg>
              </span>
              <div style={{flex:"1 1 auto",minWidth:0}}>
                <div style={{font:"800 14px/1.2 'Bricolage Grotesque'",color:"#1a1726",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{previewHotel}</div>
                <div style={{font:"600 11px/1.35 'Bricolage Grotesque'",color:"#6b6b75",marginTop:2}}>{previewBeach
                  ?_t(lang,`Votre encart, sur la fiche de ${previewBeach.name}. Le verdict reste 100 % data.`,`Your spot, on the ${previewBeach.name} page. The verdict stays 100% data.`,`Tu marca, en la ficha de ${previewBeach.name}. El veredicto sigue 100 % datos.`)
                  :_t(lang,"Votre encart, sur la fiche de votre plage. Le verdict reste 100 % data.","Your spot, on your beach's page. The verdict stays 100% data.","Tu marca, en la ficha de tu playa. El veredicto sigue 100 % datos.")}</div>
                {previewBeach&&<div style={{font:"800 12px/1.2 'Bricolage Grotesque'",color:"#0d2330",marginTop:7,textDecoration:"underline",textUnderlineOffset:2}}>
                  {_t(lang,"Voir votre encart sur la fiche →","See your spot on the page →","Ver tu recuadro en la ficha →")}
                </div>}
              </div>
            </div>
          </div>
          )
        })()}

        {/* Légende — bottom 164px (pas 74px) : depuis la restauration des pastilles
            sg-mapchip (2026-07-01), la chip hôtel est trop large pour cohabiter avec
            le CTA « près de moi » (rangée 74px, reste 123px pour 152px de chip) et à
            124px elle passait sous la barre des jours (y687-724 à 390px). À 164px le
            bas de colonne (680) garde 7px d'air au-dessus de la barre — constant,
            tout le chrome bas étant ancré bottom. PREMIUM : la colonne jours grandit
            (pastille digest « Cette semaine » 32px + gap 7 au-dessus, points de
            confiance +7px sous les jours) → haut de colonne à ~203px du bas ; la
            pastille recouvrait la chip hôtel (grief 2026-07-01, mesuré y642-674 vs
            chip y655-680 à 390×844). → 210px en premium (7px d'air). Clé = mapPremium
            &&!mapDecideOff (synchrones, stables dès le 1er rendu), PAS la truthiness
            de weekDigest : elle est async (null tant que l'outline n'est pas fetchée)
            et ferait sauter la légende de 46px à chaque load/changement d'île (panel
            adverse 2026-07-02). Constant aussi plage sélectionnée (le digest s'y
            cache) : pas de chrome qui saute au tap. */}
        <div style={{
          position:"absolute",left:16,bottom:`calc(${mapPremium&&!mapDecideOff?196:150}px + var(--sg-consent-h,0px) + env(safe-area-inset-bottom))`,
          display:"flex",flexDirection:"column",gap:5,pointerEvents:"none",
          // Contraste 2026-12-22 : texte blanc directement sur la carte
          // (vert/teal clair, ~2:1) illisible. Pastille sombre opaque :
          // blanc sur #06131B ≈ 17:1 quel que soit le fond de carte.
          background:"rgba(6,19,27,.88)",borderRadius:12,padding:"6px 10px",
        }}>
          {/* Couche AFAI en état DATÉ (12–36 h) : la couche est visible mais
              estompée, et cette horloge dit SON âge — jamais « actuel ».
              Masquée hors de la fenêtre (le helper partagé décide, pas ce rendu). */}
          {afaiGridState.mode==="dated"&&(
            <div data-testid="wm-afai-dated" style={{display:"flex",alignItems:"center",gap:6,
              font:"700 14px/1 'Bricolage Grotesque',system-ui,sans-serif",
              color:"#fff",textShadow:`0 1px 0 ${INK},0 0 4px ${INK}`}}>
              <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" style={{flexShrink:0}}>
                <circle cx="12" cy="12" r="9.4" fill="#fdf6e3" stroke={INK} strokeWidth="2.4"/>
                <path d="M12 6.8V12l3.4 2.2" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round"/>
              </svg>
              <span>{afaiGridState.layerLabel}</span>
            </div>
          )}
          {wmShowable && [["#22C55E",_t(lang,"Propre","Clean","Limpia")],
            ["#B87A00",_t(lang,"Modéré","Moderate","Moderado")],
            ["#E8522A",_t(lang,"À éviter","Avoid","Evitar")]].map(([c,l])=>(
            <div key={c} style={{display:"flex",alignItems:"center",gap:7,
              font:"700 14px/1 'Bricolage Grotesque',system-ui,sans-serif",
              color:"#fff",textShadow:`0 1px 0 ${INK},0 0 4px ${INK}`}}>
              <div style={{width:10,height:10,borderRadius:"50%",background:c,border:`1.5px solid ${INK}`}}/>{l}
            </div>
          ))}
          {!proMapOff&&onOpenPro&&(
            <button type="button" className="sg-mapchip" onClick={()=>{try{track&&track("sg_b2b_open",{source:"map_legend"})}catch(_){}; onOpenPro()}}
              style={{pointerEvents:"auto",marginTop:6,display:"inline-flex",alignItems:"center",gap:5,
                cursor:"pointer",textAlign:"left",
                // Pastille sombre OPAQUE + texte blanc plein → lisible quel que soit
                // le fond de carte (solide, pas de semi-transparence qui laisse passer le sombre).
                background:INK,border:`1.5px solid rgba(255,255,255,.28)`,borderRadius:999,
                padding:"4px 10px",
                font:"800 14px/1.2 'Bricolage Grotesque',system-ui,sans-serif",
                color:"#fdfcf7",textShadow:"0 1px 2px rgba(0,0,0,.55)"}}>
              {/* Picto SVG maison (mono-trait clair, pastille sur fond encre) — BIBLE :
                  zéro emoji OS, comme sur le CTA « Trouve ta plage » ci-dessous. */}
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fdfcf7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{flexShrink:0}} aria-hidden="true"><path d="M4 21V5.5A1.5 1.5 0 0 1 5.5 4h8A1.5 1.5 0 0 1 15 5.5V21"/><path d="M15 9.5h3.5A1.5 1.5 0 0 1 20 11v10"/><path d="M2.5 21h19"/><path d="M7.7 8.6h2.3M7.7 12.4h2.3M7.7 16.2h2.3"/></svg>
              {_t(lang,"Vous gérez un hôtel ?","Run a hotel?","¿Gestionas un hotel?")}
            </button>
          )}
        </div>

        {/* CTA PRINCIPAL « Trouve ta plage » (mission P0 refonte UX 2026-10-14) — une seule
            action dominante sur l'accueil : ouvre le parcours TrouvePlage IN-APP via onFind
            (plus d'URL « secrète » ?recommend=1). La peinture (sticker crème = action
            libre SECONDAIRE depuis 2026-12-23, l'or restant au CTA premium du hero)
            vit dans la classe .sg-mapfind (app-runtime.css,
            triple-classe + !important pour survivre au skin .theme-comic/.sg-onink-scope
            qui sinon strippe fond/bordure, cf. note sg-mapchip). Pleine largeur mobile,
            max 380, au-dessus de la frise des jours : bande 76-120px (frise 120-156,
            FAB son 124-166) — flush sans chevauchement ; remonte via --sg-consent-h
            tant que la bannière cookies est affichée.
            Fallback nearMe (pastille géoloc historique) si onFind absent — rollback ?trouveplage=0. */}
        <button type="button" className="sg-mapfind" data-testid="cta-trouve-ta-plage"
          style={{
          position:"absolute",left:0,right:0,maxWidth:380,width:"calc(100% - 32px)",margin:"0 auto",height:48,boxSizing:"border-box",
          bottom:"calc(76px + var(--sg-consent-h,0px) + env(safe-area-inset-bottom))",
          pointerEvents:"auto",display:"flex",alignItems:"center",justifyContent:"center",gap:9,
          font:"800 15.5px/1 'Bricolage Grotesque',system-ui,sans-serif",
          letterSpacing:".02em",padding:"0 18px",cursor:"pointer",
        }} onClick={()=>{ if(onFind){onFind()} else {nearMe()} }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" style={{flexShrink:0}} aria-hidden="true"><circle cx="12" cy="12" r="9.2"/><path d="m15.4 8.6-2.1 4.8-4.8 2.1 2.1-4.8z" fill="#0B2230" stroke="none"/></svg>
          {_t(lang,"Trouve ta plage","Find your beach","Encuentra tu playa")}
        </button>

        {/* Bouton son d'échouage (mute/unmute) — son ON par défaut, débloqué au 1er geste */}
        <button type="button" aria-label={muted?_t(lang,"Activer le son d'échouage","Enable beaching sound","Activar sonido"):_t(lang,"Couper le son d'échouage","Mute beaching sound","Silenciar")}
          onClick={()=>{ const m=!muted; setMuted(m); mutedRef.current=m; if(!m){ ensureAudio(); playBoump(.9) } }}
          style={{
            position:"absolute",right:16,bottom:"calc(124px + var(--sg-consent-h,0px) + env(safe-area-inset-bottom))",
            pointerEvents:"auto",width:42,height:42,display:"inline-flex",alignItems:"center",justifyContent:"center",
            background:"#fdf6e3",color:INK,border:`2.5px solid ${INK}`,fontSize:17,
            borderRadius:999,cursor:"pointer",boxShadow:`3px 3px 0 ${INK}`,
          }}>{muted?<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>:<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>}</button>

        {/* Partager ma plage (carte virale golden-hour) — sur la plage sélectionnée, au-dessus
            du mute dans la pile droite. Pastille encre + picto blanc (recette sg-mapchip,
            lisible garanti). Rollback ?mapshare=0. */}
        {selected&&onShare&&!mapShareOff&&(
          <button type="button" className="sg-mapchip" aria-label={_t(lang,"Partager ma plage","Share my beach","Compartir mi playa")}
            onClick={onShareSel}
            style={{
              position:"absolute",right:16,bottom:"calc(176px + env(safe-area-inset-bottom))",
              pointerEvents:"auto",width:42,height:42,display:"inline-flex",alignItems:"center",justifyContent:"center",
              cursor:"pointer",
            }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fdfcf7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>
          </button>
        )}

        {/* Scrub jours — Gratuit : J0 libre · J1-5 verrouillés → Premium.
            Premium (mapPremium) : 6 jours déverrouillés, prévision RÉELLE par plage,
            ZÉRO cadenas. C'est LE bénéfice premium visible sur la home (la carte). */}
        <div style={{
          /* --sg-consent-h : la frise remonte AVEC Trouve ta plage/légende
             tant que la bannière cookies est là (avant : elle restait à
             120px et le CTA remonté la recouvrait). Pile bas cohérente :
             offre slim 12-72 · Trouve 76-120 · pastilles 120-164 · légende 164+. */
          position:"absolute",left:0,right:0,bottom:"calc(120px + var(--sg-consent-h,0px) + env(safe-area-inset-bottom))",
          display:"flex",flexDirection:"column",alignItems:"center",gap:7,pointerEvents:"none",
        }}>
          {/* DÉCISION — pastille « Ta semaine » COMPACTE + PROACTIVE (griefs fondateur : ne pas
              gâcher l'UI + l'info vient à l'utilisateur). UNE ligne : rien ne bouge / N à surveiller
              + bascule. Le détail vit dans le hub (tap). Se cache derrière le hub quand il est ouvert.
              <div role=button> (PAS <button> : le skin .theme-comic button efface la pastille). */}
          {weekDigest&&!selected&&(()=>{
            const lbl = weekDigest.calm
              ? _t(lang,"Cette semaine : rien en vue","This week: nothing in sight","Esta semana: nada a la vista")
              : weekDigest.flips>0
                ? _t(lang,`Cette semaine : ${weekDigest.flips} à surveiller · bascule ${ti(lang,DAY_LBL[weekDigest.flipDay])}`,`This week: ${weekDigest.flips} to watch · flips ${ti(lang,DAY_LBL[weekDigest.flipDay])}`,`Esta semana: ${weekDigest.flips} a vigilar · cambia ${ti(lang,DAY_LBL[weekDigest.flipDay])}`)
                : _t(lang,`Cette semaine : ${weekDigest.bestN} plages propres · meilleur ${ti(lang,DAY_LBL[weekDigest.bestDay])}`,`This week: ${weekDigest.bestN} clean · best ${ti(lang,DAY_LBL[weekDigest.bestDay])}`,`Esta semana: ${weekDigest.bestN} limpias · mejor ${ti(lang,DAY_LBL[weekDigest.bestDay])}`)
            /* Picto SVG maison (BIBLE : zéro emoji OS) — check / œil / calendrier. */
            const glyph = weekDigest.calm
              ? <path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>
              : weekDigest.flips>0
                ? <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></>
                : <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.6h17M8 3.2v3.4M16 3.2v3.4"/></>
            return (
            <div ref={digestBtnRef}
              role={weekhubOff?undefined:"button"} tabIndex={weekhubOff?undefined:0}
              aria-haspopup={weekhubOff?undefined:"dialog"} aria-expanded={weekhubOff?undefined:showHub}
              aria-label={weekhubOff?undefined:_t(lang,"Ouvrir le hub prévision de ta semaine","Open your week forecast hub","Abrir tu centro de pronóstico")}
              onClick={weekhubOff?undefined:()=>{setShowHub(true);try{track&&track("sg_weekhub_open_cta",{island})}catch(_){}}}
              onKeyDown={weekhubOff?undefined:(e)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setShowHub(true);try{track&&track("sg_weekhub_open_cta",{island})}catch(_){}}}}
              style={{
              pointerEvents:(weekhubOff||showHub)?"none":"auto",cursor:weekhubOff?"default":"pointer",
              opacity:showHub?0:1,transition:"opacity .2s ease",
              display:"inline-flex",alignItems:"center",gap:6,whiteSpace:"nowrap",
              background:"#eafaf1",color:INK,border:`2px solid ${INK}`,boxShadow:`2px 2px 0 ${INK}`,
              borderRadius:999,padding:"7px 13px",
              fontWeight:800,fontSize:12,lineHeight:1,fontFamily:"'Bricolage Grotesque',system-ui,sans-serif",
            }}>
              <span aria-hidden="true" style={{display:"inline-flex",flexShrink:0}}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{glyph}</svg></span>
              <span>{lbl}</span>
              {!weekhubOff&&<span aria-hidden="true" style={{fontWeight:800,color:"#0a7d33"}}>↗</span>}
            </div>
            )
          })()}
          {/* Bandeau confiance (Premium, jour futur sélectionné) — honnêteté : date réelle +
              tier de confiance décroissant (J+5 = faible), « mesuré au satellite ». */}
          {/* Bannières d'origine — UNIQUEMENT en rollback ?mapfrise=0 (sinon l'info vit dans la frise) */}
          {mapPremium&&mapFriseOff&&day>=1&&(()=>{
            const far=day>=4
            const hitCount=beachList.filter(b=>b.days[day]==="avoid").length
            const hitStr=hitCount>0
              ? _t(lang,`${hitCount} ${hitCount>1?"plages touchées":"plage touchée"}`,`${hitCount} ${hitCount>1?"beaches hit":"beach hit"}`,`${hitCount} ${hitCount>1?"playas afectadas":"playa afectada"}`)
              : _t(lang,"aucune plage touchée prévue","no beaches forecast hit","ninguna playa afectada prevista")
            const dateStr=(()=>{try{const c=beachList.find(b=>b.fc&&b.fc[day]&&b.fc[day].date);const ds=c&&c.fc[day].date;if(!ds)return null;const dt=new Date(ds);return dt.toLocaleDateString(lang==="en"?"en-US":lang==="es"?"es-ES":"fr-FR",{weekday:"short",day:"numeric",month:"short"})}catch(_){return null}})()
            return(
              <div role="status" style={{
                pointerEvents:"none",maxWidth:340,textAlign:"center",
                background:far?"#fff3e0":"#eafaf1",color:INK,
                border:`2px solid ${INK}`,boxShadow:`2px 2px 0 ${INK}`,borderRadius:12,
                padding:"6px 12px",font:"700 11px/1.35 'Bricolage Grotesque',system-ui,sans-serif",
              }}>
                <b style={{fontWeight:800}}>{_t(lang,"Prévu","Forecast","Previsto")} {ti(lang,DAY_LBL[day])}{dateStr?` · ${dateStr}`:""} · {hitStr}</b><br/>
                {far
                  ? _t(lang,"Fin de semaine : on lit la tendance, pas encore la certitude. On affine chaque matin.","End of week: we read the trend, not yet certainty. We sharpen it each morning.","Fin de semana: leemos la tendencia, aún no la certeza. La afinamos cada mañana.")
                  : _t(lang,"Confiance forte sur ces jours — fiabilité mesurée, registre daté.","Strong confidence on these days — measured reliability, dated record.","Confianza alta en estos días — fiabilidad medida, registro fechado.")}
              </div>
            )
          })()}
          {/* Hint Premium one-shot — UNIQUEMENT en rollback ?mapfrise=0 (plus de slider à expliquer) */}
          {mapPremium&&mapFriseOff&&premiumHint&&(
            <div role="status" style={{
              pointerEvents:"none",maxWidth:300,textAlign:"center",
              background:"#FFC72C",color:"#0d0b14",
              border:`2px solid ${INK}`,boxShadow:`2px 2px 0 ${INK}`,borderRadius:12,
              padding:"6px 12px",font:"800 11px/1.3 'Bricolage Grotesque',system-ui,sans-serif",
            }}>
              ⭐ {_t(lang,"Premium actif — fais glisser les jours, la prévision est à toi.","Premium active — slide through the days, the forecast is yours.","Premium activo — desliza los días, el pronóstico es tuyo.")}
            </div>
          )}
          {wmShowable&&(<div className="sg-dayscrub" style={{
            pointerEvents:"auto",display:"flex",gap:4,
            background:"#fdf6e3",
            border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:999,padding:4,
          }}>
            {DAY_LBL.map((lbl,i)=>{
              const locked = i>=1 && !mapPremium
              return(
              <button type="button" key={i} aria-label={ti(lang,lbl)+(locked?" — "+_t(lang,"verrouillé","locked","bloqueado"):"")} style={{
                WebkitAppearance:"none",appearance:"none",
                border:day===i?`2px solid ${INK}`:"2px solid transparent",position:"relative",
                background:day===i?"#ff7a2f":(mapPremium&&i>=1?"rgba(255,199,44,.18)":"transparent"),
                color:INK,
                font:"800 12px/1 'Bricolage Grotesque',system-ui,sans-serif",
                padding:"12px 10px",borderRadius:999,cursor:"pointer",
              }} onClick={()=>{
                if(locked){ try{track&&track("sg_map_scrub_locked",{day:i})}catch(_){}; onPremium&&onPremium("map_scrub_forecast"); return }
                setDay(i)
                if(i>=1&&mapPremium&&mapFriseOff){ setPremiumHint(true); try{clearTimeout(hintTimerRef.current)}catch(_){}; hintTimerRef.current=setTimeout(()=>setPremiumHint(false),3200) }
                try{track&&track("sg_map_scrub",{day:i,island,premium:!!mapPremium})}catch(_){}
              }}>
                {ti(lang,lbl)}
                {locked&&<svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.6" style={{position:"absolute",top:1,right:2}}><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>}
                {/* Confiance par jour (premium déverrouillé) : plein J0-2 · demi J3 · pointillé J4-5
                    → l'utilisateur SAIT quand il entre en zone « tendance » (honnêteté, revue design). */}
                {mapPremium&&!locked&&i>=1&&(()=>{const tier=i>=4?"low":i===3?"med":"high";return(
                  <span aria-hidden="true" style={{display:"block",width:4,height:4,borderRadius:"50%",margin:"3px auto 0",boxSizing:"border-box",
                    background:tier==="high"?INK:"transparent",
                    backgroundImage:tier==="med"?`linear-gradient(90deg,${INK} 0 50%,transparent 50% 100%)`:"none",
                    border:tier==="low"?`1px dotted ${INK}`:tier==="med"?`1px solid ${INK}`:"none"}}/>
                )})()}
              </button>
            )})}
          </div>)}
        </div>

        {/* Dock bas — label « Carte » inerte (cursor:default, sans onClick) RETIRÉ :
            on est déjà sur la carte, il ne servait à rien (retour fondateur). On ne garde
            que le ✕ Fermer, et SEULEMENT hors rootMode (en rootMode la carte EST l'app). */}
        {!rootMode&&<div style={{
          position:"absolute",left:0,right:0,bottom:"calc(16px + env(safe-area-inset-bottom))",
          display:"flex",justifyContent:"center",pointerEvents:"none",
        }}>
          <div style={{
            pointerEvents:"auto",display:"flex",gap:3,
            background:"#fdf6e3",
            border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:999,padding:5,
          }}>
            <button type="button" onClick={onClose} style={{
              display:"flex",alignItems:"center",gap:6,border:`2px solid ${INK}`,
              background:"#ffd23f",color:INK,
              font:"800 12px/1 'Bricolage Grotesque',system-ui,sans-serif",
              padding:"8px 14px",borderRadius:999,cursor:"pointer",
            }}>✕ {_t(lang,"Fermer","Close","Cerrar")}</button>
          </div>
        </div>}

        {/* Ping de tap fond de carte — jamais un tap dans le vide (cf. mapTapFxOff plus haut).
            Or = accroche une plage à proximité (about to fly) ; ink/teal = accusé réception,
            rien à ≤90px. Purement décoratif (pointer-events:none), n'intercepte jamais le geste
            suivant. Reduced-motion : fondu statique, pas d'échelle. */}
        {tapFx.map(t=>(
          <div key={t.id} aria-hidden="true" style={{position:"absolute",left:t.x,top:t.y,width:1,height:1,pointerEvents:"none",zIndex:5}}>
            <div style={{position:"absolute",left:0,top:0,width:54,height:54,borderRadius:"50%",
              border:`2px solid ${t.hit?"#FFC72C":"#1EC8B0"}`,
              animation:noAnim?"wmTapPingStatic .46s ease-out forwards":"wmTapPing .64s cubic-bezier(.2,.7,.3,1) forwards"}}/>
            <div style={{position:"absolute",left:0,top:0,width:14,height:14,borderRadius:"50%",
              background:t.hit?"#FFC72C":"#1EC8B0",boxShadow:`0 0 0 2px ${INK}`,
              animation:noAnim?"wmTapPingStatic .46s ease-out forwards":"wmTapCore .64s cubic-bezier(.2,.7,.3,1) forwards"}}/>
          </div>
        ))}

        {/* Tooltip plage sélectionnée */}
        {selected&&tagPos&&(
          <div style={{
            position:"absolute",left:tagPos.x,top:tagPos.y-14,
            transform:"translate(-50%,-100%)",
            background:"#fdf6e3",
            border:`2.5px solid ${INK}`,boxShadow:`3px 3px 0 ${INK}`,borderRadius:12,padding:"8px 11px",
            pointerEvents:"none",whiteSpace:"nowrap",
          }}>
            <div style={{font:"400 14px/1.1 'AntonLC','Anton',sans-serif",letterSpacing:".01em",color:INK}}>{selected.name}</div>
            <div style={{font:"800 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif",letterSpacing:".04em",
              textTransform:"uppercase",marginTop:4,display:"flex",alignItems:"center",gap:5,color:INK}}>
              <div style={{width:8,height:8,borderRadius:"50%",background:STATUS_C[selected.days[day]]||"#9aa0a8",border:`1.5px solid ${INK}`}}/>
              <span>{ti(lang,STATUS_LBL[selected.days[day]]||["—","—","—"])}</span>
            </div>
            {selected.commune&&<div style={{font:"700 10px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#6b6478",marginTop:4}}>{selected.commune}</div>}
            {/* ── LA FRISE (Premium) : 7 jours d'un coup d'œil, sans slider. Statut RÉEL par jour
                (gris hachuré si non mesuré, jamais inventé) + point de confiance (plein/demi/creux
                pointillé en horizon lointain) + 🚩 sur le jour de bascule + sens de dérive. ── */}
            {friseOn&&selected.days&&(
              <div role="group" aria-label={_t(lang,`Prévision 7 jours ${selected.name}`,`7-day forecast ${selected.name}`,`Pronóstico 7 días ${selected.name}`)}
                style={{marginTop:8,display:"flex",alignItems:"flex-start",gap:3}}>
                {[0,1,2,3,4,5].map(d=>{
                  const st=selected.days[d]
                  const isHit=d===selected.firstHit
                  const bg=st?STATUS_C[st]:null
                  const cf=selected.conf?selected.conf[d]:null
                  const tier=cf==null?null:(d>=4?"low":cf>=55?"high":cf>=38?"med":"low")
                  const lbl=ti(lang,DAY_LBL[d])
                  const stLbl=ti(lang,STATUS_LBL[st]||["—","—","—"])
                  /* Alerte à confiance < 40 (justesse mesurée 0 %) : dite incertaine,
                     jamais supprimée, seuils de statut inchangés. */
                  const unc=lowConfidenceAlertLabel(st,cf,lang)
                  return(
                    <div key={d} role="img" aria-label={`${lbl} · ${stLbl}${tier==="low"?" · "+_t(lang,"indicatif","indicative","indicativo"):""}${unc?" · "+unc:""}`}
                      style={{display:"flex",flexDirection:"column",alignItems:"center",gap:2,width:17,position:"relative"}}>
                      {isHit&&<svg aria-hidden="true" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#FFC72C" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{position:"absolute",top:-8}}><path d="M5 21V4"/><path d="M5 4.5h11.5l-2.2 4 2.2 4H5"/></svg>}
                      <span style={{font:"800 7px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#6b6478",marginTop:isHit?3:0}}>{lbl}</span>
                      <div style={{width:15,height:15,borderRadius:4,boxSizing:"border-box",
                        background:bg||"#efe9da",
                        backgroundImage:bg?"none":"repeating-linear-gradient(45deg,#d2ccbd 0 3px,#efe9da 3px 6px)",
                        border:`${st==="avoid"?2.4:1.4}px solid ${INK}`,
                        boxShadow:isHit?`0 0 0 1.6px #FFC72C`:"none"}}/>
                      <span aria-hidden="true" style={{width:5,height:5,borderRadius:"50%",boxSizing:"border-box",
                        background:tier==="high"?INK:"transparent",
                        backgroundImage:tier==="med"?`linear-gradient(90deg,${INK} 0 50%,transparent 50% 100%)`:"none",
                        border:tier==="low"?`1px dotted ${INK}`:tier==="med"?`1px solid ${INK}`:tier?"none":"none",
                        opacity:tier?1:0}}/>
                    </div>
                  )
                })}
                {(selected.drift==="up"||selected.drift==="down")&&(
                  <span aria-label={selected.drift==="up"?_t(lang,"le banc se rapproche","bank approaching","el banco se acerca"):_t(lang,"le banc se disperse","bank dispersing","el banco se dispersa")}
                    style={{font:"800 12px/1 'Bricolage Grotesque',system-ui,sans-serif",color:selected.drift==="up"?"#E8522A":"#22C55E",marginLeft:2,marginTop:8}}>{selected.drift==="up"?"↗":"↘"}</span>
                )}
              </div>
            )}
            {friseOn&&selected.days&&selected.days.some((st,d)=>lowConfidenceAlertLabel(st,selected.conf?selected.conf[d]:null,lang))&&(
              <div role="note" style={{font:"700 7.5px/1.25 'Bricolage Grotesque',system-ui,sans-serif",color:"#b5341a",marginTop:4,maxWidth:170}}>⚠ {lowConfidenceAlertText(lang)}</div>
            )}
            {friseOn&&<div style={{font:"700 7.5px/1.25 'Bricolage Grotesque',system-ui,sans-serif",color:"#6b6478",marginTop:5,maxWidth:160,whiteSpace:"normal"}}>{_t(lang,"Confiance forte J0-J2, tendance au-delà — fiabilité mesurée, registre daté.","Strong confidence days 0-2, trend after — measured reliability, dated record.","Confianza alta días 0-2, tendencia después — fiabilidad medida, registro fechado.")}</div>}
            {/* Décodeur des pastilles de confiance sous la frise — même grammaire que le hub La Vigie
                (finding audit Vague 2 : tiers plein/demi/pointillé montrés mais jamais expliqués). Rollback ?conflegend=0. */}
            {friseOn&&(()=>{ let off=false; try{off=/[?&]conflegend=0/.test(window.location.search)}catch(_){}; if(off) return null
              return <div style={{display:"flex",alignItems:"center",gap:5,marginTop:4,maxWidth:170,flexWrap:"wrap"}} aria-hidden="true">
                <span style={{display:"inline-flex",alignItems:"center",gap:2.5,font:"700 7px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#6b6478"}}><span style={{width:5,height:5,borderRadius:"50%",background:INK}}/>{_t(lang,"mesuré","measured","medido")}</span>
                <span style={{display:"inline-flex",alignItems:"center",gap:2.5,font:"700 7px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#6b6478"}}><span style={{width:5,height:5,borderRadius:"50%",backgroundImage:`linear-gradient(90deg,${INK} 0 50%,transparent 50% 100%)`,border:`1px solid ${INK}`,boxSizing:"border-box"}}/>{_t(lang,"tendance","trend","tendencia")}</span>
                <span style={{display:"inline-flex",alignItems:"center",gap:2.5,font:"700 7px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#6b6478"}}><span style={{width:5,height:5,borderRadius:"50%",border:`1px dotted ${INK}`,boxSizing:"border-box"}}/>{_t(lang,"horizon","horizon","horizonte")}</span>
              </div>
            })()}
            {/* DÉCISION — « où aller plutôt » (plan B, loi anti-cul-de-sac). Tapable :
                sélectionne la plage propre la plus proche. pointerEvents:auto (le tooltip
                est en pointerEvents:none). Vert = « vas-y », data réelle. */}
            {planB&&(()=>{
              const km=planB.km<1?_t(lang,"< 1 km","< 1 km","< 1 km"):`${Math.round(planB.km)} km`
              return(
                <button type="button" onClick={(e)=>{try{e.stopPropagation()}catch(_){}; selectBeach(planB.beach); try{track&&track("sg_map_planb",{island})}catch(_){}}}
                  style={{pointerEvents:"auto",cursor:"pointer",marginTop:7,display:"flex",alignItems:"center",gap:5,
                    background:"#0f5132",color:"#eafaf0",border:`2px solid ${INK}`,borderRadius:999,padding:"5px 9px",
                    textAlign:"left",whiteSpace:"normal",maxWidth:172,
                    font:"800 9.5px/1.15 'Bricolage Grotesque',system-ui,sans-serif",boxShadow:`2px 2px 0 ${INK}`}}>
                  <span aria-hidden="true" style={{fontSize:12,flexShrink:0}}>→</span>
                  <span>{_t(lang,`Plutôt ${planB.beach.name} · ${km}, propre`,`Better: ${planB.beach.name} · ${km}, clean`,`Mejor: ${planB.beach.name} · ${km}, limpia`)}</span>
                </button>
              )
            })()}
          </div>
        )}

        {/* CTA Voir la plage — ouvre la fiche dès le pointerdown, en capturant la plage
            sélectionnée AVANT toute déselection par la couche carte (fix P0 tap au doigt). */}
        {selected&&(
          <button type="button" className="sg-mapcta" onClick={openBeach}
            onPointerDown={(e)=>{ try{e.stopPropagation()}catch(_){}; const sb=selected; if(sb&&onOpenBeach){ lastPtrOpenRef.current=Date.now(); try{track&&track("sg_beach_open",{from:"map_cta"})}catch(_){}; onOpenBeach(sb) } }}
            style={{
            position:"absolute",left:"50%",bottom:"calc(176px + env(safe-area-inset-bottom))",
            transform:"translateX(-50%)",pointerEvents:"auto",touchAction:"manipulation",
            display:"inline-flex",alignItems:"center",gap:8,
            // Fond/texte forcés en CSS (.sg-mapcta) pour battre le skin de thème qui
            // strippait le gradient or → texte noir illisible sur carte sombre (rapport
            // fondateur). Pastille encre + bordure or + TEXTE BLANC = lisible garanti.
            color:"#fdfcf7",
            font:"800 13.5px/1 'Bricolage Grotesque',system-ui,sans-serif",
            padding:"13px 18px",borderRadius:999,cursor:"pointer",
            animation:"wmSlide .25s cubic-bezier(.34,1.56,.64,1) both",
          }}>
            {_t(lang,"Voir la plage","Open beach","Ver la playa")} <span style={{fontWeight:800}}>→</span>
          </button>
        )}

      </div>
      {/* HUB « Ma semaine » (La Vigie) — lazy + PORTAL sur document.body : la carte est en
          touchAction:none avec des handlers de pan ; rendu en descendant, le hub n'aurait pas
          pu scroller au doigt (events captés par le pan). Le portail le sort de cette couche.
          Restaure le focus sur l'encart à la fermeture (a11y). Flag ?weekhub=0. */}
      {showHub && !weekhubOff && typeof document!=="undefined" && createPortal(
        <Suspense fallback={null}>
          <LazyWeekHub
            lang={lang} beachList={beachList} weekDigest={weekDigest} updatedAt={updatedAt}
            reliableHorizon={3} pos={null} seasonOff={weekhubSeasonOff} seasonOutlook={seasonOutlook} island={island} track={track}
            onPremium={onPremium} isPremium={isPremium} whctaOff={whctaOff}
            onClose={()=>{ setShowHub(false); try{ digestBtnRef.current && digestBtnRef.current.focus() }catch(_){} }}
            onSelectBeach={(b)=>{ setShowHub(false); try{ selectBeach(b) }catch(_){} }}
            onPickDay={(d)=>{ setShowHub(false); try{ setDay(d) }catch(_){} }}
            onPlannerOptin={(meta)=>{ try{ track&&track("sg_weekhub_planner",meta||{}) }catch(_){} }}
          />
        </Suspense>,
        document.body
      )}
    </div>
  )
}
