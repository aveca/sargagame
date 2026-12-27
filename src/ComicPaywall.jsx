/* ComicPaywall — skin BD du paywall (A/B pw_comic).
 * Extrait À L'IDENTIQUE de PremiumModal.jsx. Chargé en lazy par PremiumModalBody. */
import React from "react"
import * as SG from "./Sargasses_PROD.jsx"
const { _t, PAY_LABEL, PAY_PROVIDER, track } = SG
import { SG_QS, compareTableOn, CompareTable } from "./PremiumPaywallShared.jsx"
﻿function ComicPaywall({lang,beach,topName,topScore,exSwitch,wkend,ctxName,ctxStatus,cleanCount,totalCount,recordProof,allCalm,pwCalm,seasonMsg,onStart,onAlready,onClose,onB2B,onSeason,captureMode,headerVariant="scene"}){
   const ST=ctxStatus||(beach&&beach.status)||null
   const stCls=ST==="avoid"?"bad":ST==="moderate"?"mod":"ok"
   const iris=ST==="avoid"?"#e8322a":ST==="moderate"?"#ffd23f":"#27c46b"
   const vLbl=ST==="avoid"?_t(lang,"Ã  Ã©viter","avoid","evitar"):ST==="moderate"?_t(lang,"Ã  surveiller","watch it","a vigilar"):_t(lang,"propre","clean","limpia")
   const ctx=ctxName||topName
   const best=topName
   // Pivot saison-calme (A/B pw_calm, calculÃ© dans PremiumModal) : en mer calme (â‰¥80%
  // propre, ~64% du temps) la promesse de PEUR Â« avant que ta plage tourne Â» contredit
  // l'observation â†’ dissonance â†’ pas de clic. On bascule vers la value-prop POSITIVE que
  // le gratuit n'a PAS (la prÃ©vision DEMAIN). HonnÃªte : on n'invente aucun danger.
  const calm=pwCalm&&allCalm===true
  // RETIRÃ‰ 2026-12-08 (paiement unique) : les dÃ©rivations d'abonnement (pMo/pYr/
  // eqMo/perDay/ctaSub) et le toggle Mensuel/Annuel â€” voir WorldPaywall.
  const panel=(num,gold,kicker,line,meta,featureKey)=>(
    <div className={"pwx-panel"+(gold?" gold":"")} onClick={()=>{if(featureKey){try{track("sg_premium_feature_click",{feature:featureKey,source:source||"unknown"})}catch(_){}}}} style={{cursor:pointer}}>
      <span className="pwx-num">{num}</span>
      <span className="pwx-pc">
        <span className="pwx-kick">{kicker}</span>
        <span className="pwx-line">{line}</span>
        {meta&&<span className="pwx-meta">{meta}</span>}
      </span>
    </div>
  )
  return(<>
    <style>{`
      .pwx-wrap{--ink:#0d0b14;--paper:#fdf6e3;--red:#e8322a;--yel:#ffd23f;--org:#ff8a3d;--grn:#27c46b;--punch:cubic-bezier(.34,1.56,.64,1);
        font-family:"Bricolage Grotesque",system-ui,sans-serif;color:var(--ink);margin:-28px -24px -20px;position:relative}
      .pwx-hero{position:relative;height:188px;border-bottom:3px solid var(--ink);overflow:hidden}
      .pwx-hero>svg.sc{position:absolute;inset:0;width:100%;height:100%}
      .pwx-veil{position:absolute;left:50%;top:46%;transform:translate(-50%,-58%);z-index:2;filter:drop-shadow(2px 4px 0 rgba(13,11,20,.4))}
      .pwx-eyebrow{position:absolute;left:12px;top:14px;z-index:3;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:var(--ink);background:var(--yel);border:2px solid var(--ink);padding:3px 9px;border-radius:5px;box-shadow:2px 2px 0 var(--ink)}
      .pwx-verdict{position:absolute;left:12px;bottom:10px;z-index:3;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:12px;color:#fff;border:2.5px solid var(--ink);border-radius:9px;padding:4px 11px;box-shadow:3px 3px 0 var(--ink);transform:rotate(-1.5deg)}
      .pwx-verdict.ok{background:var(--grn)}.pwx-verdict.mod{background:var(--org)}.pwx-verdict.bad{background:var(--red)}
      .pwx-season{position:absolute;right:12px;bottom:10px;z-index:3;font-size:10px;font-weight:800;color:#fff;background:rgba(13,11,20,.7);border:2px solid #fff;border-radius:14px;padding:3px 9px;letter-spacing:.3px}
      .pwx-body{padding:16px 22px 14px}
      @keyframes pwxChroma{0%{text-shadow:-1.5px 0 rgba(255,0,92,.55),1.6px 0 rgba(0,214,255,.55),2px 2px 0 #fff}100%{text-shadow:-2.6px .5px rgba(255,0,92,.6),2.6px -.5px rgba(0,214,255,.6),2px 2px 0 #fff}}
      /* BD motion (one-shot, opt-in @media no-preference) â€” w028yid5c */
      @keyframes pwxSlamFrame{from{opacity:0;transform:translateY(-10px) scale(.985)}60%{opacity:1;transform:translateY(2px) scale(1.004)}to{opacity:1;transform:translateY(0) scale(1)}}
      @keyframes pwxRise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
      @keyframes pwxVeilDrop{from{opacity:0;transform:translate(-50%,-72%)}to{opacity:1;transform:translate(-50%,-58%)}}
      @keyframes pwxStamp{0%{clip-path:inset(0 100% 0 0);transform:rotate(-1.5deg) scale(.94)}70%{clip-path:inset(0 0 0 0);transform:rotate(-1.5deg) scale(1.06)}100%{clip-path:inset(0 0 0 0);transform:rotate(-1.5deg) scale(1)}}
      @keyframes pwxCtaIn{from{opacity:0;transform:translateY(12px) rotate(-.8deg)}to{opacity:1;transform:translateY(0) rotate(-.8deg)}}
      @keyframes pwxInkOdd{0%{opacity:0;transform:translateY(14px) scale(.94) rotate(-3deg);clip-path:inset(0 100% 0 0)}55%{opacity:1}80%{transform:translateY(0) scale(1) rotate(-1.4deg);clip-path:inset(0 0 0 0)}100%{opacity:1;transform:translateY(0) scale(1) rotate(-.7deg);clip-path:inset(0 0 0 0)}}
      @keyframes pwxInkEven{0%{opacity:0;transform:translateY(14px) scale(.94) rotate(3deg);clip-path:inset(0 100% 0 0)}55%{opacity:1}80%{transform:translateY(0) scale(1) rotate(1.4deg);clip-path:inset(0 0 0 0)}100%{opacity:1;transform:translateY(0) scale(1) rotate(.7deg);clip-path:inset(0 0 0 0)}}
      @keyframes pwxIrisVeil{0%{opacity:1}100%{opacity:0}}
      @keyframes pwxPow{0%{opacity:0;transform:scale(0) rotate(-12deg)}45%{opacity:1;transform:scale(1.15) rotate(2deg)}70%{opacity:1;transform:scale(1) rotate(0)}100%{opacity:0;transform:scale(1.04) rotate(0)}}
      .pwx-iris-veil{opacity:0}
      .pwx-title{font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:26px;line-height:1.03;margin:6px 0 8px;color:var(--ink);text-shadow:2px 2px 0 #fff;animation:pwxChroma 1.6s steps(3) 6 alternate}
      .pwx-title em{font-style:normal;color:var(--red)}
      .pwx-sub{font-size:13.5px;font-weight:700;color:#0d2330;margin:0 0 15px;line-height:1.35}
      .pwx-panel{position:relative;display:flex;align-items:center;gap:13px;background:var(--paper);border:2.5px solid var(--ink);border-radius:14px;padding:12px 14px;margin-bottom:11px;box-shadow:4px 4px 0 var(--ink)}
      .pwx-panel:nth-child(odd){transform:rotate(-.7deg)}.pwx-panel:nth-child(even){transform:rotate(.7deg)}
      .pwx-panel.gold{background:linear-gradient(180deg,#fff6d6,#ffe9a6)}
      .pwx-num{flex:0 0 auto;width:38px;text-align:center;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:30px;line-height:1;color:var(--ink);text-shadow:2px 2px 0 var(--yel)}
      .pwx-panel.gold .pwx-num{text-shadow:2px 2px 0 var(--org)}
      .pwx-pc{flex:1;min-width:0}
      .pwx-kick{display:block;font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#9a5b12;margin-bottom:3px;text-transform:uppercase}
      .pwx-line{display:block;font-size:14.5px;font-weight:800;color:var(--ink);line-height:1.2}
      .pwx-meta{display:block;font-size:12px;font-weight:700;color:#5a5566;margin-top:3px}
      .pwx-proof{text-align:center;font-size:12px;font-weight:700;color:#0d2330;margin:4px 0 14px;opacity:.85}
      .pwx-record{display:flex;align-items:center;gap:9px;margin:6px 0 14px;padding:9px 12px;border-radius:12px;background:#fdf6e3;border:2.5px solid var(--ink);box-shadow:3px 3px 0 var(--ink)}
      .pwx-record .pwx-rdot{color:var(--grn);font-size:11px;flex:0 0 auto;filter:drop-shadow(0 0 3px rgba(39,196,107,.7))}
      .pwx-record b{display:block;font-size:12px;font-weight:800;color:var(--ink);line-height:1.25}
      .pwx-record em{display:block;font-style:normal;font-size:10.5px;font-weight:700;color:#1f3a28;margin-top:2px}
      .pwx-perday{text-align:center;font-size:12px;font-weight:800;color:var(--yel);margin-top:9px;letter-spacing:.2px}
      .pwx-act{margin:2px -22px 0;padding:16px 22px 22px;background:linear-gradient(180deg,rgba(13,11,20,0),rgba(13,11,20,.06) 8%,#0d0b14 26%);border-radius:18px 18px 0 0}
      .pwx-plans{display:flex;gap:9px;margin-bottom:13px}
      .pwx-plan{flex:1;border:2.5px solid var(--ink);border-radius:12px;padding:10px 8px;cursor:pointer;position:relative;background:var(--paper);color:var(--ink);box-shadow:2px 2px 0 var(--ink);font-family:inherit;forced-color-adjust:none;transition:transform .1s,box-shadow .1s}
      .pwx-plan.on{background:linear-gradient(180deg,#ffe07a,var(--yel));box-shadow:0 4px 0 var(--ink)}
      .pwx-plan b{display:block;font-size:13px;font-weight:800}
      .pwx-plan .pwx-pr{display:block;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:19px;margin-top:2px;letter-spacing:.3px}
      .pwx-plan .pwx-pr small{font-size:11px;font-weight:400;font-family:"Bricolage Grotesque",system-ui,sans-serif}
      .pwx-plan .pwx-eq{display:block;font-size:9px;font-weight:700;color:#7a6a2a;margin-top:1px}
      .pwx-badge{position:absolute;top:-9px;right:7px;background:var(--red);color:#fff;font-size:9px;font-weight:800;padding:2px 7px;border-radius:100px;border:2px solid var(--ink)}
      .pwx-cta{display:block;width:100%;border:2.5px solid var(--ink);border-radius:14px;padding:15px 18px;cursor:pointer;font-family:"AntonLC","Anton",system-ui,sans-serif;letter-spacing:.5px;text-transform:uppercase;text-align:center;background:linear-gradient(180deg,#ffe07a,var(--yel));color:var(--ink);box-shadow:0 5px 0 var(--ink),0 11px 20px rgba(13,11,20,.4);transform:rotate(-.8deg);forced-color-adjust:none;position:relative;overflow:visible;transition:transform .14s var(--punch),box-shadow .14s ease}
      @media(hover:hover){.pwx-cta:hover{transform:rotate(0deg) translateY(-2px);box-shadow:0 7px 0 var(--ink),0 14px 24px rgba(13,11,20,.45)}}
      .pwx-cta:active{transform:rotate(-.8deg) translateY(5px);box-shadow:0 1px 0 var(--ink);transition:transform .09s ease-out}
      .pwx-pow{position:absolute;left:50%;top:50%;width:130px;height:130px;margin:-65px 0 0 -65px;pointer-events:none;z-index:5;opacity:0;transform:scale(0) rotate(-12deg)}
      .pwx-cta.pow .pwx-pow{animation:pwxPow .42s var(--punch) both;will-change:transform,opacity}
      .pwx-cta .big{display:block;font-size:18px;line-height:1.05}
      .pwx-cta .sm{display:block;font-family:"Bricolage Grotesque",system-ui,sans-serif;font-size:12px;font-weight:700;text-transform:none;opacity:.82;margin-top:4px}
      .pwx-trust{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:14px}
      .pwx-tc{background:var(--paper);border:2.5px solid var(--ink);border-radius:11px;padding:9px 6px;text-align:center;box-shadow:2px 2px 0 var(--ink)}
      .pwx-tc .ic{font-size:17px}.pwx-tc b{display:block;font-size:10.5px;color:var(--ink);margin-top:2px}
      .pwx-tc em{display:block;font-style:normal;font-size:9px;color:#5a5566;font-weight:700;line-height:1.25;margin-top:1px}
      .pwx-guar{display:flex;align-items:center;gap:11px;margin-top:13px;padding:11px 13px;border-radius:13px;background:#fdf6e3;border:2.5px solid var(--ink);box-shadow:3px 3px 0 var(--ink)}
      .pwx-guar .gic{font-size:19px}.pwx-guar b{display:block;font-size:12.5px;color:var(--ink)}
      .pwx-guar em{display:block;font-style:normal;font-size:11px;color:#1f3a28;font-weight:700;margin-top:1px}
      .pwx-foot{display:block;width:100%;margin-top:11px;background:none;border:none;color:#fff;font-weight:800;font-size:12.5px;text-decoration:underline;cursor:pointer;font-family:inherit;opacity:.9}
      .pwx-secure{text-align:center;font-size:10px;color:rgba(255,255,255,.7);font-weight:700;margin-top:9px}
      @media(prefers-reduced-motion:no-preference){
        .pwx-hero{animation:pwxSlamFrame .42s var(--punch) both;will-change:transform}
        .pwx-veil{animation:pwxVeilDrop .42s var(--punch) .05s both}
        .pwx-verdict{animation:pwxStamp .42s cubic-bezier(.34,1.4,.64,1) .1s both;will-change:clip-path,transform}
        .pwx-title{animation:pwxRise .3s ease-out .12s both,pwxChroma 1.6s steps(3) 6 alternate .55s}
        .pwx-sub{animation:pwxRise .3s ease-out .18s both}
        .pwx-panel{animation:pwxInkOdd .34s var(--punch) both;will-change:transform,clip-path}
        .pwx-panel:nth-child(3){animation-delay:.26s}
        .pwx-panel:nth-child(4){animation-delay:.345s;animation-name:pwxInkEven}
        .pwx-panel:nth-child(5){animation-delay:.43s}
        .pwx-iris-veil{animation:pwxIrisVeil .5s ease-out .12s both}
        .pwx-act{animation:pwxRise .34s var(--punch) .5s both}
        .pwx-cta{animation:pwxCtaIn .34s var(--punch) .56s both}
      }
       @media(prefers-reduced-motion:reduce){.pwx-title{animation:none;text-shadow:2px 2px 0 #fff}.pwx-plan{transition:none}.pwx-cta{transition:none}.pwx-pow{display:none}}
     `}</style>
    <div className="pwx-wrap">
      {(()=>{
        // SCENE variant â€” golden-hour scene (original)
        if(headerVariant==="scene"||!headerVariant){
          return(
            <div className="pwx-hero">
              <svg className="sc" viewBox="0 0 430 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <defs><linearGradient id="pwxSky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#0B2230"/><stop offset=".5" stopColor="#155A5A"/>
                  <stop offset=".78" stopColor="#ffb267"/><stop offset="1" stopColor="#ff8a3d"/></linearGradient></defs>
                <rect width="430" height="200" fill="url(#pwxSky)"/>
                <circle cx="330" cy="120" r="46" fill="#ffe08a" opacity=".5"/>
                <circle cx="330" cy="120" r="28" fill="#fff2c4"/>
                <g stroke="#fff" strokeOpacity=".28" strokeWidth="1.6"><line x1="20" y1="36" x2="120" y2="31"/><line x1="14" y1="54" x2="96" y2="50"/></g>
                <path d="M0 138 H430 V200 H0 Z" fill="#1A5852"/>
                <path d="M0 138 q110 -10 215 0 t215 0 V160 H0 Z" fill="#1A5852" opacity=".6"/>
                <path d="M0 176 Q215 168 430 182 V200 H0 Z" fill="#f3d9a3"/>
                <path d="M0 176 Q215 168 430 182" fill="none" stroke="#0d0b14" strokeWidth="1.6"/>
              </svg>
              <span className="pwx-veil">
                <svg viewBox="0 0 120 120" width="72" height="72" aria-hidden="true">
                  <g stroke="#0d0b14" strokeWidth="2.5">
                    <rect x="6" y="50" width="20" height="22" rx="2" fill="#C9971F"/>
                    <rect x="94" y="50" width="20" height="22" rx="2" fill="#C9971F"/>
                    <line x1="26" y1="61" x2="40" y2="61"/><line x1="94" y1="61" x2="80" y2="61"/>
                  </g>
                  <circle cx="60" cy="62" r="34" fill="#fdf6e3" stroke="#0d0b14" strokeWidth="3"/>
                  <line x1="60" y1="28" x2="60" y2="14" stroke="#0d0b14" strokeWidth="3"/>
                  <circle cx="60" cy="11" r="5" fill="#ffd23f" stroke="#0d0b14" strokeWidth="2.5"/>
                  <circle cx="60" cy="62" r="20" fill="#0d0b14"/>
                  <circle cx="60" cy="62" r="14" fill={iris}/>
                  <circle className="pwx-iris-veil" cx="60" cy="62" r="14" fill="#cfc7d8"/>
                  <circle cx="60" cy="62" r="6" fill="#0d0b14"/>
                  <circle cx="64" cy="58" r="2.5" fill="#fff"/>
                  <path d="M44 40 Q60 34 76 40" fill="none" stroke="#0d0b14" strokeWidth="3" strokeLinecap="round"/>
                  <path d="M50 86 Q60 92 70 86" fill="none" stroke="#0d0b14" strokeWidth="3" strokeLinecap="round"/>
                </svg>
              </span>
              <span className="pwx-eyebrow">{_t(lang,"Le Veilleur â€” Pass","The Watcher â€” Pass","El VigÃ­a â€” Pase")}</span>
              {ctx&&<span className={"pwx-verdict "+stCls}>{ctx}{ST?" Â· "+vLbl:""}</span>}
            </div>
          )
        }
        // CONSTEL variant â€” constellation map (from pwConstel)
        if(headerVariant==="constel"){
          const m=VEILLEUR_MOOD[moodFromStatus(_islandLvls.some(b=>b.status==="avoid")?"avoid":_islandLvls.some(b=>b.status==="moderate")?"moderate":"clean")]||VEILLEUR_MOOD.serein
          const propres=_t(lang,"propres","clean","limpias")
          const seed=n=>{const x=Math.sin(n*127.1+74.7)*43758.5453;return x-Math.floor(x)}
          const _constel=[..._islandLvls].sort((a,b)=>((b.status==="avoid")-(a.status==="avoid"))||((b.score||0)-(a.score||0))).slice(0,14)
            .map((b,i)=>{const row=i%3;const x=18+seed(i+1)*364;const y=111+row*10+seed(i+50.3)*5;const col=b.status==="clean"?"#3fd07f":b.status==="moderate"?"#FFD27A":"#F4845F";return{x:+x.toFixed(1),y:+y.toFixed(1),col,top:!!(_topBeach&&b.id===_topBeach.id)}})
          const guide=_constel.find(p=>p.top)
          return(
            <div className="pwx-hero" style={{height:150}}>
              <style>{`@keyframes pcDot{from{opacity:0;transform:translateY(2px)}to{opacity:1;transform:translateY(0)}}.pc-dot{animation:pcDot .42s ease-out both}@keyframes pcStar{0%{transform:scale(1)}45%{transform:scale(1.18)}100%{transform:scale(1)}}.pc-star{animation:pcStar .7s ease-out 1 both;transform-origin:center;transform-box:fill-box}@media(prefers-reduced-motion:reduce){.pc-dot,.pc-star{animation:none}}`}</style>
              <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMid slice" style={{width:"100%",height:"100%",display:"block"}} aria-hidden="true">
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
                {_constel.map((p,i)=>(<circle key={i} className="pc-dot" style={{animationDelay:(i*38)+"ms"}} cx={p.x} cy={p.y} r={p.top?4:2.4} fill={p.col}/>))}
                {guide&&<circle className="pc-star" cx={guide.x} cy={guide.y} r="9" fill={m.lens} opacity=".22"/>}
                <g>{miVeil(200,48,m.wing,m.lens)}</g>
                <g><rect x="128" y="120" width="144" height="18" rx="9" fill="#0D0D0D" opacity=".4"/><text x="200" y="133" fontFamily="ui-monospace,monospace" fontSize="11" fill="#9ADCD4" opacity=".92" textAnchor="middle">{cleanCount}/{totalCount} {propres}</text></g>
              </svg>
              <div aria-hidden style={{position:"absolute",left:0,right:0,bottom:0,height:42,background:"linear-gradient(180deg,transparent,#0B2230)"}}/>
            </div>
          )
        }
        // BEAT variant â€” beat panel (from PanelStoryEngine)
        if(headerVariant==="beat"){
          const rp=recordProof||_t(lang,"76-79% fiabilitÃ© Â· registre public","76-79% reliability Â· public record","76-79% fiabilidad Â· registro pÃºblico")
          const beats=[
            {eyebrow:_t(lang,"LE VEILLEUR","THE WATCHER","EL VIGÃA"),heading:_t(lang,"Ton Pass","Your Pass","Tu Pase"),sub:_t(lang,"7 jours de prÃ©vision + alerte le jour oÃ¹ Ã§a bascule","7-day forecast + alert the day it flips","7 dÃ­as de pronÃ³stico + alerta el dÃ­a que cambia")},
            {eyebrow:_t(lang,"HONNÃŠTETÃ‰","HONESTY","HONESTIDAD"),heading:_t(lang,"On publie nos erreurs","We publish our misses","Publicamos nuestros errores"),sub:rp},
            {eyebrow:_t(lang,"OFFRE","OFFER","OFERTA"),heading:_t(lang,"DÃ©bloque tout","Unlock everything","Desbloquea todo"),sub:_t(lang,"PrÃ©vision 7 j Â· Alerte Â· Brief matin Â· Pas d'abo","7-day forecast Â· Alert Â· Morning brief Â· No subscription","PronÃ³stico 7 d Â· Alerta Â· Brief matutino Â· Sin suscripciÃ³n"),cta:_t(lang,"VÃ©rifier la prÃ©vision de ma plage â†’","Check the forecast for my beach â†’","Ver el pronÃ³stico de mi playa â†’")},
          ]
          return(
            <div className="pwx-hero" style={{height:"auto",minHeight:188,paddingBottom:16}}>
              <style>{`
                .pwx-beat{--ink:#0d0b14;--paper:#fdf6e3;--yel:#ffd23f;--grn:#27c46b;
                  font-family:"Bricolage Grotesque",system-ui,sans-serif;color:var(--ink);
                  padding:16px 22px 12px;background:linear-gradient(180deg,#fff3c8 0%,#ffe9a6 60%,#fdf6e3 100%);
                  border-bottom:3px solid var(--ink)}
                .pwx-beat-head{display:flex;align-items:center;gap:10;margin-bottom:14}
                .pwx-beat-veil{width:56px;height:56px;flex-shrink:0;filter:drop-shadow(2px 4px 0 rgba(13,11,20,.4))}
                .pwx-beat-title{flex:1;font-family:"AntonLC","Anton",system-ui,sans-serif;font-size:26px;line-height:1.03;color:var(--ink);text-shadow:2px 2px 0 #fff}
                .pwx-beat-title em{font-style:normal;color:var(--red)}
                .pwx-beat-sub{font-size:13.5px;font-weight:700;color:#0d2330;line-height:1.35}
                .pwx-beat-row{display:flex;gap:10;margin-top:12}
                .pwx-beat-card{flex:1;background:var(--paper);border:2.5px solid var(--ink);border-radius:14px;padding:12px 14px;box-shadow:4px 4px 0 var(--ink);cursor:pointer}
                .pwx-beat-card:nth-child(odd){transform:rotate(-.7deg)}.pwx-beat-card:nth-child(even){transform:rotate(.7deg)}
                .pwx-beat-card:last-child{transform:rotate(.3deg)}
                .pwx-beat-kick{display:block;font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#9a5b12;margin-bottom:3px;text-transform:uppercase}
                .pwx-beat-line{display:block;font-size:14.5px;font-weight:800;color:var(--ink);line-height:1.2}
                .pwx-beat-meta{display:block;font-size:12px;font-weight:700;color:#5a5566;margin-top:3px}
                .pwx-beat-cta{margin-top:16px;display:block;width:100%;border:2.5px solid var(--ink);border-radius:14px;padding:15px 18px;cursor:pointer;font-family:"AntonLC","Anton",system-ui,sans-serif;letter-spacing:.5px;text-transform:uppercase;text-align:center;background:linear-gradient(180deg,#ffe07a,var(--yel));color:var(--ink);box-shadow:0 5px 0 var(--ink),0 11px 20px rgba(13,11,20,.4);transform:rotate(-.8deg)}
                @media(prefers-reduced-motion:no-preference){
                  .pwx-beat-card{animation:pwxInkOdd .34s var(--punch) both}
                  .pwx-beat-card:nth-child(2){animation-name:pwxInkEven}
                  .pwx-beat-cta{animation:pwxCtaIn .34s var(--punch) .4s both}
                }
              `}</style>
              <div className="pwx-beat">
                <div className="pwx-beat-head">
                  <span className="pwx-beat-veil">
                    <svg viewBox="0 0 120 120" width="56" height="56" aria-hidden="true">
                      <g stroke="#0d0b14" strokeWidth="2.5">
                        <rect x="6" y="50" width="20" height="22" rx="2" fill="#C9971F"/>
                        <rect x="94" y="50" width="20" height="22" rx="2" fill="#C9971F"/>
                        <line x1="26" y1="61" x2="40" y2="61"/><line x1="94" y1="61" x2="80" y2="61"/>
                      </g>
                      <circle cx="60" cy="62" r="34" fill="#fdf6e3" stroke="#0d0b14" strokeWidth="3"/>
                      <line x1="60" y1="28" x2="60" y2="14" stroke="#0d0b14" strokeWidth="3"/>
                      <circle cx="60" cy="11" r="5" fill="#ffd23f" stroke="#0d0b14" strokeWidth="2.5"/>
                      <circle cx="60" cy="62" r="20" fill="#0d0b14"/>
                      <circle cx="60" cy="62" r="14" fill={iris}/>
                      <circle className="pwx-iris-veil" cx="60" cy="62" r="14" fill="#cfc7d8"/>
                      <circle cx="60" cy="62" r="6" fill="#0d0b14"/>
                      <circle cx="64" cy="58" r="2.5" fill="#fff"/>
                      <path d="M44 40 Q60 34 76 40" fill="none" stroke="#0d0b14" strokeWidth="3" strokeLinecap="round"/>
                      <path d="M50 86 Q60 92 70 86" fill="none" stroke="#0d0b14" strokeWidth="3" strokeLinecap="round"/>
                    </svg>
                  </span>
                  <h2 className="pwx-beat-title">{beats[0].heading} <em>{beats[0].eyebrow}</em></h2>
                </div>
                <p className="pwx-beat-sub">{beats[0].sub}</p>
                <div className="pwx-beat-row">
                  {beats.slice(1).map((bt,i)=>(
                    <div key={i} className="pwx-beat-card">
                      <span className="pwx-beat-kick">{bt.eyebrow}</span>
                      <span className="pwx-beat-line">{bt.heading}</span>
                      <span className="pwx-beat-meta">{bt.sub}</span>
                    </div>
                  ))}
                </div>
                <button type="button" className="pwx-beat-cta"
                  onClick={e=>{const b=e.currentTarget;b.classList.remove("pow");void b.offsetWidth;b.classList.add("pow");onStart(e)}}
                  onAnimationEnd={e=>{if(e.animationName==="pwxPow")e.currentTarget.classList.remove("pow")}}>
                  <span className="big">{wkend&&wkend.name
?_t(lang,`VÃ©rifier ${wkend.name} pour ma plage â†’`,`Check ${wkend.name} for my beach â†’`,`Ver ${wkend.name} para mi playa â†’`)
:_t(lang,"VÃ©rifier la prÃ©vision de ma plage â†’","Check the forecast for my beach â†’","Ver el pronÃ³stico de mi playa â†’")}</span>
                  <span className="sm">{PAY_CUR==="usd"
                    ?_t(lang,"Pass dÃ¨s 8,99 $ Â· paiement unique, sans abonnement","Pass from $8.99 Â· one-time, no subscription","Pase desde 8,99 $ Â· pago Ãºnico, sin suscripciÃ³n")
                    :_t(lang,"Pass dÃ¨s 7,99 â‚¬ Â· paiement unique, sans abonnement","Pass from â‚¬7.99 Â· one-time, no subscription","Pase desde 7,99 â‚¬ Â· pago Ãºnico, sin suscripciÃ³n")}</span>
                  <svg className="pwx-pow" viewBox="0 0 130 130" aria-hidden="true">
                    <polygon points="65,4 76,40 112,30 86,58 122,72 84,74 96,112 65,86 34,112 46,74 8,72 44,58 18,30 54,40" fill="var(--yel)" stroke="#0d0b14" strokeWidth="3" strokeLinejoin="round"/>
                    <g fill="#0d0b14"><circle cx="91" cy="65" r="2.4"/><circle cx="83.4" cy="83.4" r="2.4"/><circle cx="65" cy="91" r="2.4"/><circle cx="46.6" cy="83.4" r="2.4"/><circle cx="39" cy="65" r="2.4"/><circle cx="46.6" cy="46.6" r="2.4"/><circle cx="65" cy="39" r="2.4"/><circle cx="83.4" cy="46.6" r="2.4"/></g>
                  </svg>
                </button>
              </div>
            </div>
          )
        }
      })()}
      <div className="pwx-body">
        <h2 className="pwx-title">{calm
          ?_t(lang,<>Sache oÃ¹ sera la mer <em>demain</em><br/>pas juste aujourd'hui</>,<>Know where the sea will be <em>tomorrow</em><br/>not just today</>,<>Sabe dÃ³nde estarÃ¡ el mar <em>maÃ±ana</em><br/>no solo hoy</>)
          :_ctxStatus==="avoid"?_t(lang,<>Ã‰vite les plages <em>chargÃ©es</em><br/>pendant ton sÃ©jour</>,<>Avoid <em>sargassum-heavy</em><br/>beaches on your trip</>,<>Evita playas <em>con sargazo</em><br/>durante tu estancia</>)
          :_ctxStatus==="moderate"?_t(lang,<>Surveille ta plage <em>avant</em><br/>qu'elle ne bascule</>,<>Watch your beach <em>before</em><br/>it flips</>,<>Vigila tu playa <em>antes</em><br/>de que cambie</>)
          :_t(lang,<>Sois <em>prÃ©venu</em><br/>avant que ta plage tourne</>,<>Know <em>before</em><br/>your beach turns</>,<>EntÃ©rate <em>antes</em><br/>de que tu playa cambie</>)}</h2>
        <p className="pwx-sub">{calm
          ?_t(lang,<>Le gratuit te montre aujourd'hui. Le Veilleur te montre les <b>7 prochains jours</b> â€” et t'Ã©crit le matin oÃ¹ Ã§a vaut le dÃ©tour.</>,<>Free shows you today. The Watcher shows you the <b>next 7 days</b> â€” and emails you the morning it's worth the trip.</>,<>Lo gratis te muestra hoy. El VigÃ­a te muestra los <b>prÃ³ximos 7 dÃ­as</b> â€” y te avisa la maÃ±ana que vale la pena.</>)
          :_ctxStatus==="avoid"?_t(lang,<>Cette plage est <b>saturÃ©e</b> aujourd'hui. Le Veilleur te prÃ©vient quand une <b>plage voisine redevient propre</b>.</>,<>This beach is <b>heavy</b> today. The Watcher alerts you when a <b>nearby beach clears up</b>.</>,<>Esta playa estÃ¡ <b>cargada</b> hoy. El VigÃ­a te avisa cuando una <b>playa cercana mejora</b>.</>)
          :_ctxStatus==="moderate"?_t(lang,<>Le gratuit te dit aujourd'hui. Le Veilleur te dit <b>demain</b> â€” et t'alerte le jour oÃ¹ Ã§a bascule.</>,<>Free tells you today. The Watcher tells you <b>tomorrow</b> â€” and alerts you the day it flips.</>,<>Lo gratis te dice hoy. El VigÃ­a te dice <b>maÃ±ana</b> â€” y te avisa el dÃ­a que cambia.</>)
          :_t(lang,<>Le gratuit te dit aujourd'hui. Le Veilleur te dit <b>demain</b> â€” et t'alerte le jour oÃ¹ Ã§a bascule.</>,<>Free tells you today. The Watcher tells you <b>tomorrow</b> â€” and alerts you the day it flips.</>,<>Lo gratis te dice hoy. El VigÃ­a te dice <b>maÃ±ana</b> â€” y te avisa el dÃ­a que cambia.</>)}</p>

        {panel("01",true,_t(lang,"Chaque matin Â· 7h","Every morning Â· 7am","Cada maÃ±ana Â· 7am"),
          best?_t(lang,`Ta meilleure plage : ${best}`,`Your best beach: ${best}`,`Tu mejor playa: ${best}`):_t(lang,"Ta meilleure plage du jour","Your best beach today","Tu mejor playa de hoy"),
          topScore?_t(lang,`Score ${topScore}/100 Â· vÃ©rifiÃ© satellite`,`Score ${topScore}/100 Â· satellite-verified`,`Score ${topScore}/100 Â· verificado satÃ©lite`):_t(lang,"VÃ©rifiÃ© au satellite","Satellite-verified","Verificado por satÃ©lite"),"daily_brief")}
        {calm
          ?panel("02",false,_t(lang,"Quand Ã§a change","When it changes","Cuando cambia"),
            _t(lang,"Tes plages favorites, surveillÃ©es","Your saved beaches, watched","Tus playas favoritas, vigiladas"),
            _t(lang,"Le jour oÃ¹ une bascule, tu le sais avant de partir","The day one flips, you know before you go","El dÃ­a que una cambia, lo sabes antes de salir"),"favorites")
          :panel("02",false,_t(lang,"Alerte instantanÃ©e","Instant alert","Alerta instantÃ¡nea"),
            _t(lang,"Ta plage favorite a changÃ©","Your saved beach just changed","Tu playa favorita cambiÃ³"),
            exSwitch?_t(lang,`Propre â†’ ModÃ©rÃ© â€” va plutÃ´t Ã  ${exSwitch}`,`Clean â†’ Moderate â€” switch to ${exSwitch}`,`Limpia â†’ Moderada â€” mejor ve a ${exSwitch}`):_t(lang,"Propre â†’ ModÃ©rÃ©, on te prÃ©vient","Clean â†’ Moderate, you're warned","Limpia â†’ Moderada, te avisamos"),"alerts")}
        {panel("03",false,_t(lang,"Le weekend","Weekend forecast","El fin de semana"),
          wkend?_t(lang,`Samedi : ${wkend.name}`,`Saturday: ${wkend.name}`,`El sÃ¡bado: ${wkend.name}`):_t(lang,"Samedi : ta meilleure plage","Saturday: your top beach","El sÃ¡bado: tu mejor playa"),
          wkend?(wkend.allClean?_t(lang,`Propre tout le weekend${wkend.kids?" Â· idÃ©al enfants":""}`,`Clean all weekend${wkend.kids?" Â· great for kids":""}`,`Limpia todo el finde${wkend.kids?" Â· ideal niÃ±os":""}`):_t(lang,"CalculÃ© depuis la prÃ©vision 7 jours","From the 7-day forecast","SegÃºn el pronÃ³stico de 7 dÃ­as")):_t(lang,"CalculÃ© depuis la prÃ©vision 7 jours","From the 7-day forecast","SegÃºn el pronÃ³stico de 7 dÃ­as"),"forecast_7d")}

        {/* Preuve au point de dÃ©cision : le PALMARÃˆS auditable (note + volume +
            registre public) > snapshot du jour. Â« mesurÃ© au satellite, pas devinÃ© Â». */}
        {recordProof
          ?<div className="pwx-record"><span className="pwx-rdot">â—</span><span><b>{recordProof}</b><em>{_t(lang,"La seule carte qui publie aussi ses erreurs.","The only map that also publishes its misses.","El Ãºnico mapa que tambiÃ©n publica sus errores.")}</em>{(typeof window==="undefined"||!/[?&]pwrel=0/.test(SG_QS()))&&<a href={_relHref(lang)} target="_blank" rel="noopener noreferrer" onClick={()=>{try{track("sg_reliability_open",{from:"paywall_record"})}catch(_){}}} style={{display:"inline-block",marginTop:4,fontSize:12,fontWeight:800,color:"var(--grn)",textDecoration:"underline"}}>{_t(lang,"VÃ©rifier le registre â†’","Check the record â†’","Ver el registro â†’")}</a>}</span></div>
          :totalCount>0&&<div className="pwx-proof">{cleanCount>0
            ?_t(lang,`${cleanCount}/${totalCount} plages propres en ce moment Â· derniÃ¨re observation satellite`,`${cleanCount}/${totalCount} beaches clean right now Â· latest satellite observation`,`${cleanCount}/${totalCount} playas limpias ahora Â· Ãºltima observaciÃ³n satelital`)
            :_t(lang,`${totalCount} plages suivies Â· derniÃ¨re observation satellite Â· prÃ©vision 7 jours`,`${totalCount} beaches tracked Â· latest satellite observation Â· 7-day forecast`,`${totalCount} playas Â· Ãºltima observaciÃ³n satelital Â· pronÃ³stico 7 dÃ­as`)}</div>}

        <div className="pwx-act">
          <button type="button" className="pwx-cta"
            onClick={e=>{const b=e.currentTarget;b.classList.remove("pow");void b.offsetWidth;b.classList.add("pow");onStart(e)}}
            onAnimationEnd={e=>{if(e.animationName==="pwxPow")e.currentTarget.classList.remove("pow")}}>
            <span className="big">{captureMode
              ?_t(lang,"DÃ©bloquer 7 jours â€” offert â†’","Unlock 7 days â€” on us â†’","Desbloquear 7 dÃ­as â€” gratis â†’")
              :wkend&&wkend.name
?_t(lang,`VÃ©rifier ${wkend.name} pour ma plage â†’`,`Check ${wkend.name} for my beach â†’`,`Ver ${wkend.name} para mi playa â†’`)
:_t(lang,"VÃ©rifier la prÃ©vision de ma plage â†’","Check the forecast for my beach â†’","Ver el pronÃ³stico de mi playa â†’")}</span>
            <span className="sm">{captureMode
              ?_t(lang,"Juste ton email Â· sans carte","Just your email Â· no card","Solo tu email Â· sin tarjeta")
              :PAY_CUR==="usd"
              ?_t(lang,"Pass dÃ¨s 8,99 $ Â· paiement unique, sans abonnement","Pass from $8.99 Â· one-time, no subscription","Pase desde 8,99 $ Â· pago Ãºnico, sin suscripciÃ³n")
              :_t(lang,"Pass dÃ¨s 7,99 â‚¬ Â· paiement unique, sans abonnement","Pass from â‚¬7.99 Â· one-time, no subscription","Pase desde 7,99 â‚¬ Â· pago Ãºnico, sin suscripciÃ³n")}</span>
            <svg className="pwx-pow" viewBox="0 0 130 130" aria-hidden="true">
              <polygon points="65,4 76,40 112,30 86,58 122,72 84,74 96,112 65,86 34,112 46,74 8,72 44,58 18,30 54,40" fill="var(--yel)" stroke="#0d0b14" strokeWidth="3" strokeLinejoin="round"/>
              <g fill="#0d0b14"><circle cx="91" cy="65" r="2.4"/><circle cx="83.4" cy="83.4" r="2.4"/><circle cx="65" cy="91" r="2.4"/><circle cx="46.6" cy="83.4" r="2.4"/><circle cx="39" cy="65" r="2.4"/><circle cx="46.6" cy="46.6" r="2.4"/><circle cx="65" cy="39" r="2.4"/><circle cx="83.4" cy="46.6" r="2.4"/></g>
            </svg>
          </button>
          <div className="pwx-trust">
            <div className="pwx-tc"><span className="ic">{captureMode?"ðŸŽ":"ðŸ›¡"}</span><b>{captureMode?_t(lang,"Offert","On us","Gratis"):(PAY_PROVIDER==="mollie"?"Mollie":"Stripe")}</b><em>{captureMode?_t(lang,"7 jours premium","7 days premium","7 dÃ­as premium"):_t(lang,"Paiement sÃ©curisÃ©","Secure payment","Pago seguro")}</em></div>
            <div className="pwx-tc"><span className="ic">{captureMode?"âœ‰ï¸":"â±"}</span><b>{captureMode?_t(lang,"Sans carte","No card","Sin tarjeta"):_t(lang,"Paiement unique","One-time","Pago Ãºnico")}</b><em>{captureMode?_t(lang,"juste ton email","just your email","solo tu email"):_t(lang,"Sans abonnement","No subscription","Sin suscripciÃ³n")}</em></div>
            <div className="pwx-tc"><span className="ic">âœ•</span><b>{captureMode?_t(lang,"Sans engagement","No strings","Sin compromiso"):_t(lang,"AccÃ¨s immÃ©diat","Instant access","Acceso inmediato")}</b><em>{captureMode?_t(lang,"stop quand tu veux","stop anytime","para cuando quieras"):_t(lang,"DÃ¨s le paiement","Right after payment","Nada mÃ¡s pagar")}</em></div>
          </div>
          {/* Comparatif Gratuit/Premium honnÃªte (dÃ©finition unique CompareTable). */}
          {compareTableOn&&<CompareTable lang={lang} ink/>}
          {/* Garantie Â« satisfait ou remboursÃ© Â» RETIRÃ‰E (dÃ©cision 2026-06-29) : pass one-time,
              accÃ¨s numÃ©rique immÃ©diat â†’ pas de garantie de remboursement volontaire. */}
          {/* A/B pw_season : alternative pass saison 24,99 â‚¬ (paiement unique 6 mois,
              sans abo) â€” cash d'avance, zÃ©ro churn. Chemin pay_once
              on-site existant (onSeason â†’ passCtxRef + payStep). RÃ©versible ?pwseason=0. */}
          {onSeason&&<button type="button" onClick={onSeason} style={{display:"block",width:"100%",marginTop:12,padding:"11px 13px",borderRadius:12,cursor:"pointer",border:"1.5px dashed rgba(13,11,20,.34)",background:"rgba(13,11,20,.04)",fontFamily:"inherit",textAlign:"left"}}>
            <span style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
              <span style={{display:"flex",flexDirection:"column",gap:2,minWidth:0}}>
                <b style={{fontSize:13.5,color:"#0d0b14",fontWeight:800}}>ðŸŒ… {_t(lang,"PlutÃ´t un pass saison ?","Prefer a season pass?","Â¿Mejor un pase de temporada?")}</b>
                <em style={{fontSize:12,color:"rgba(13,11,20,.62)",fontStyle:"normal"}}>{_t(lang,"24,99 â‚¬ une fois Â· soit 0,12 â‚¬/jour Â· toute la saison Â· sans abonnement","â‚¬24.99 once Â· â‚¬0.12/day Â· all season Â· no subscription","24,99 â‚¬ una vez Â· 0,12 â‚¬/dÃ­a Â· toda la temporada Â· sin suscripciÃ³n")}</em>
              </span>
              <span style={{fontSize:18,fontWeight:800,color:"#0d0b14",flexShrink:0}}>â†’</span>
            </span>
          </button>}
           <button type="button" className="pwx-foot" onClick={onAlready}>{_t(lang,"J'ai dÃ©jÃ  un pass","I already have a pass","Ya tengo un pase")}</button>
           {onB2B&&<button type="button" className="pwx-foot" style={{marginTop:7,opacity:.78,fontSize:12}} onClick={onB2B}>ðŸ¨ {_t(lang,"HÃ´tel ou collectivitÃ© ? â†’","Hotel or town? â†’","Â¿Hotel o municipio? â†’")}</button>}
           <div className="pwx-secure">ðŸ”’ {captureMode
             ?_t(lang,"AccÃ¨s offert le temps qu'on rouvre Â· sans carte","Free access while we reopen Â· no card","Acceso gratis mientras reabrimos Â· sin tarjeta")
             :_t(lang,"Paiement sÃ©curisÃ© "+PAY_LABEL+" Â· Sans engagement","Secure "+PAY_LABEL+" payment Â· No commitment","Pago seguro "+PAY_LABEL+" Â· Sin compromiso")}</div>
         </div>
       </div>
     </div>
   </>)
 }
export { ComicPaywall }
