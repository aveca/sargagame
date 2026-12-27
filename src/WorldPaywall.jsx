/* WorldPaywall — skin « continuité du monde SVG » (A/B pw_world).
 * Extrait À L'IDENTIQUE de PremiumModal.jsx. Chargé en lazy par PremiumModalBody. */
import React from "react"
import * as SG from "./Sargasses_PROD.jsx"
const { _t, PAY_LABEL, track } = SG
import { SG_QS, compareTableOn, CompareTable } from "./PremiumPaywallShared.jsx"
﻿// â”€â”€ WorldPaywall â€” skin Â« continuitÃ© du monde SVG Â» (A/B pw_world). Jury winner.
// MÃŠME signature de props que ComicPaywall â†’ ZÃ‰RO logique de paiement ici (le CTA
// onStart ouvre le storefront des passes â€” paiement unique, 2026-12-08). Le paywall
// PROLONGE l'univers
// de la carte : mÃªme mer golden-hour, mÃªme langage comic, mÃªme Veilleur. On VEND la prÃ©vision
// en la MONTRANT (aperÃ§u 7 jours, Auj/Dem rÃ©vÃ©lÃ©s verts, J+2â€¦J+6 verrouillÃ©s). Classes .pww-*
// pour ne pas collisionner avec ComicPaywall (.pwx-*). reduced-motion respectÃ© (tableau, pas
// aquarium). Asset validÃ© : design/wow-candidates/paywall-world-continuity.html.
function WorldPaywall({lang,beach,topName,topScore,exSwitch,wkend,ctxName,ctxStatus,cleanCount,totalCount,recordProof,allCalm,pwCalm,seasonMsg,onStart,onAlready,onClose,onB2B,onSeason,captureMode}){
   // Verdict plage (depuis le contexte d'ouverture) â†’ loc affichÃ©e dans l'aperÃ§u 7 jours.
   const ST=ctxStatus||(beach&&beach.status)||null
   const ctxLoc=ctxName||topName||null
   // RETIRÃ‰ 2026-12-08 (paiement unique) : les dÃ©rivations d'abonnement (pMo/pYr/
  // saveYr/eqMo/perDay/ctaSub) et le toggle Mensuel/Annuel. L'abonnement 4,99 â‚¬/49 â‚¬
  // n'a jamais eu de checkout fonctionnel (diagnostic sargagame-paywall) ; le CTA
  // ouvre dÃ©sormais le storefront des passes (onStart â†’ showPass, parent).
  // Cadenas SVG rÃ©utilisÃ© (jours verrouillÃ©s + bandeau + footer secure).
  const Lock=({s})=>(<svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>)
  // AperÃ§u 7 jours = STATIQUE / illustratif (pas de fausse donnÃ©e live), Auj/Dem verts.
  const dayNames=lang==="en"?["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]:lang==="es"?["Lun","Mar","MiÃ©","Jue","Vie","SÃ¡b","Dom"]:["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"]
  const today=new Date().getDay() // 0=Dim
  const dn=i=>{if(i===0)return _t(lang,"Auj","Today","Hoy");if(i===1)return _t(lang,"Dem","Tom","MaÃ±");return dayNames[(today+i)%7]}
  const previewDots=["ok","ok","mod","bad","bad","mod","ok"] // illustratif
  return(<>
    <style>{`
      .pww-wrap{--bg:#FDFCF7;--gold:#E8A800;--goldL:#FFC72C;--goldLL:#FFE47A;--teal:#009E8E;--tealL:#1EC8B0;--green:#22C55E;--coral:#E8522A;--ink:#0D0D0D;--mid:#5A5A5A;
        font-family:"Bricolage Grotesque",system-ui,sans-serif;color:var(--ink);margin:-28px -24px -20px;position:relative;
        background:var(--bg);
        background-image:radial-gradient(rgba(13,13,13,.045) 1.1px,transparent 1.2px) 0 0/7px 7px,radial-gradient(rgba(13,13,13,.045) 1.1px,transparent 1.2px) 3.5px 3.5px/7px 7px}
      .pww-anton{font-family:"AntonLC","Anton",Impact,"Arial Narrow",sans-serif;font-weight:400;text-transform:uppercase;letter-spacing:-.02em}
      /* HERO */
      .pww-hero{position:relative;height:150px;border-bottom:3px solid var(--ink);overflow:hidden}
      .pww-hero>svg.pww-sc{position:absolute;inset:0;width:100%;height:100%;display:block}
      .pww-eyebrow{position:absolute;left:12px;top:12px;z-index:4;font-size:10px;letter-spacing:1.3px;padding:4px 9px;border-radius:6px;color:var(--ink);background:var(--goldL);border:2px solid var(--ink);box-shadow:2px 2px 0 var(--ink)}
      .pww-season{position:absolute;right:12px;top:14px;z-index:4;font-size:9.5px;font-weight:800;color:#fff;background:rgba(13,13,13,.62);border:1.5px solid rgba(255,255,255,.85);border-radius:20px;padding:3px 9px;letter-spacing:.3px}
      .pww-veil{position:absolute;left:50%;bottom:-2px;transform:translateX(-50%);z-index:3;filter:drop-shadow(2px 3px 0 rgba(13,13,13,.45))}
      .pww-vbubble{position:absolute;right:10px;top:30px;z-index:5;max-width:150px;background:#fff;border:2.5px solid var(--ink);border-radius:14px;padding:7px 10px;font-size:11px;font-weight:700;line-height:1.28;color:var(--ink);box-shadow:3px 3px 0 rgba(13,13,13,.9)}
      .pww-vbubble b{color:var(--coral)}
      .pww-vbubble:after{content:"";position:absolute;left:24px;bottom:-12px;width:16px;height:13px;background:#fff;border-left:2.5px solid var(--ink);border-bottom:2.5px solid var(--ink);transform:skewX(-18deg)}
      /* BODY */
      .pww-body{position:relative;z-index:1;padding:15px 17px 16px}
      .pww-title{font-size:30px;line-height:.96;margin:2px 0 8px;color:var(--ink);text-shadow:2px 2px 0 var(--goldLL)}
      .pww-title em{font-style:normal;color:var(--coral);text-shadow:2px 2px 0 var(--goldLL),4px 4px 0 var(--ink)}
      .pww-sub{font-size:13px;font-weight:600;color:#1c2c2c;margin:0 0 13px;line-height:1.32}
      .pww-sub b{color:var(--ink)}
      /* APERÃ‡U 7 JOURS */
      .pww-fcast{position:relative;border:2.5px solid var(--ink);border-radius:16px;overflow:hidden;box-shadow:4px 4px 0 var(--ink);background:#fff;margin-bottom:13px;cursor:pointer}
      .pww-fcast:focus-visible{outline:2px solid var(--gold,#FFC72C);outline-offset:2px}
      .pww-fcast-top{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:linear-gradient(180deg,#10343a,#0c272b);border-bottom:2.5px solid var(--ink)}
      .pww-fcast-top .ttl{font-size:11px;letter-spacing:.6px;color:#fff}
      .pww-fcast-top .loc{font-size:10px;font-weight:800;color:var(--goldL)}
      .pww-fcast-curve{position:absolute;left:0;right:0;top:40px;height:50px;z-index:0;pointer-events:none}
      .pww-days{position:relative;z-index:1;display:grid;grid-template-columns:repeat(7,1fr);gap:0;padding:9px 4px 10px}
      .pww-day{text-align:center;position:relative}
      .pww-day .ddn{font-size:8.5px;font-weight:800;color:var(--mid);text-transform:uppercase;letter-spacing:.1px}
      .pww-day .ddot{width:16px;height:16px;border-radius:50%;border:2px solid var(--ink);margin:6px auto 4px;box-shadow:1.5px 1.5px 0 rgba(13,13,13,.22)}
      .pww-day .dvd{font-size:7.5px;font-weight:800;color:var(--ink);line-height:1}
      .pww-day .ddot.ok{background:var(--green)}.pww-day .ddot.mod{background:var(--goldL)}.pww-day .ddot.bad{background:var(--coral)}
      .pww-day.lock{filter:saturate(.22);opacity:.92}
      .pww-day.lock .ddot{background:repeating-linear-gradient(45deg,#cfcabb,#cfcabb 3px,#e4e0d4 3px,#e4e0d4 6px)}
      .pww-day.lock .dvd{display:flex;justify-content:center;color:#9a9484}
      .pww-lockdiv{position:absolute;z-index:2;top:38px;bottom:9px;left:calc(2/7*100%);border-left:2.5px dashed var(--ink);opacity:.7;pointer-events:none}
      /* .pww-lockbar (ex-.pww-lockcta) : RENOMMÃ‰E pour Ã©chapper Ã  .theme-X [class*="cta"]
         qui en faisait un CTA plein recolorÃ© (manga noir, arcade magenta, sticker rose)
         avec un <b> ink illisible. Garde le bandeau golden + texte ink (>9:1). */
      .pww-lockbar{position:relative;z-index:3;display:flex;align-items:center;justify-content:center;gap:7px;padding:7px 10px;background:linear-gradient(180deg,var(--goldLL),var(--goldL));border-top:2.5px solid var(--ink);color:var(--ink)}
      .pww-lockbar b{font-size:10.5px;font-weight:800;color:var(--ink);letter-spacing:.2px}
      /* PERKS */
      /* Ã‰conomie annuelle (mesurÃ©e, calculÃ©e depuis les prix rÃ©els de la rÃ©gion) */
  .pww-save{display:block;margin-top:3px;font:800 10px/1.25 "Bricolage Grotesque",sans-serif;color:#0b6b3a;letter-spacing:.2px}
  .pww-perks{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}
      .pww-perk{display:flex;align-items:center;gap:10px;background:#fff;border:2.5px solid var(--ink);border-radius:13px;padding:9px 12px;box-shadow:3px 3px 0 var(--ink)}
      .pww-perk .pic{flex:0 0 auto;width:34px;height:34px;border-radius:9px;border:2.5px solid var(--ink);display:grid;place-items:center;box-shadow:2px 2px 0 var(--ink)}
      .pww-perk.a .pic{background:var(--goldLL)}.pww-perk.b .pic{background:var(--tealL)}.pww-perk.c .pic{background:#ffd0c2}
      .pww-perk b{display:block;font-size:13px;font-weight:800;color:var(--ink);line-height:1.15}
      .pww-perk em{display:block;font-style:normal;font-size:11px;font-weight:600;color:var(--mid);margin-top:1px;line-height:1.25}
      .pww-proof{display:flex;align-items:center;justify-content:center;gap:6px;margin:0 0 15px;font-size:11px;font-weight:700;color:#1c2c2c;text-align:center}
      .pww-proof .pls{width:8px;height:8px;border-radius:50%;background:var(--green);flex:0 0 auto;box-shadow:0 0 0 0 rgba(34,197,94,.5);animation:pwwPulse 2.4s infinite}
      /* .pww-record : palmarÃ¨s auditÃ© (moat Â« publie aussi ses erreurs Â», temps #5)
         â€” miroir ADDITIF de .pwx-record (ComicPaywall) aux tokens golden/ink de World. */
      .pww-record{display:flex;align-items:center;gap:9px;margin:0 0 15px;padding:9px 12px;border-radius:12px;background:#fdf6e3;border:2.5px solid var(--ink);box-shadow:3px 3px 0 var(--ink)}
      .pww-record .pww-rdot{color:var(--green);font-size:11px;flex:0 0 auto;filter:drop-shadow(0 0 3px rgba(34,197,94,.7))}
      .pww-record b{display:block;font-size:12px;font-weight:800;color:var(--ink);line-height:1.25}
      .pww-record em{display:block;font-style:normal;font-size:10.5px;font-weight:700;color:#1f3a28;margin-top:2px}
      .pww-record a{display:inline-block;margin-top:4px;font-size:10.5px;font-weight:800;color:var(--green);text-decoration:underline}
      @keyframes pwwPulse{0%{box-shadow:0 0 0 0 rgba(34,197,94,.45)}70%{box-shadow:0 0 0 7px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
      /* PLANS */
      .pww-plans{display:flex;gap:9px;margin-bottom:12px}
      .pww-plan{flex:1;border:2.5px solid var(--ink);border-radius:13px;padding:13px 9px 11px;cursor:pointer;position:relative;text-align:center;background:#fff;color:var(--ink);box-shadow:2px 2px 0 var(--ink);font-family:inherit;forced-color-adjust:none;transition:transform .09s,box-shadow .09s,background .12s}
      .pww-plan:active{transform:translate(1px,1px)}
      .pww-plan.on{background:linear-gradient(180deg,var(--goldLL),var(--goldL));box-shadow:0 4px 0 var(--ink)}
      .pww-plan .pww-pn{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.4px;color:var(--ink)}
      .pww-plan .pww-pr{display:block;margin-top:3px;font-family:"AntonLC","Anton",Impact,sans-serif;font-size:21px;line-height:1}
      .pww-plan .pww-pr small{font-size:11px;font-weight:600;letter-spacing:0;font-family:"Bricolage Grotesque",system-ui,sans-serif}
      .pww-plan .pww-eq{display:block;font-size:9.5px;font-weight:800;color:#8a6a12;margin-top:3px}
      .pww-plan.on .pww-eq{color:#7a5a06}
      .pww-plan .pww-none{display:block;font-size:9.5px;font-weight:700;color:transparent;margin-top:3px;user-select:none}
      .pww-slam{position:absolute;top:-15px;right:-13px;z-index:5;width:50px;height:50px;display:grid;place-items:center;transform:rotate(-14deg);pointer-events:none}
      .pww-slam svg{position:absolute;inset:0;width:100%;height:100%}
      .pww-slam span{position:relative;font-family:"AntonLC","Anton",Impact,sans-serif;font-size:14px;color:#fff;line-height:.9;text-align:center;text-shadow:1.5px 1.5px 0 rgba(0,0,0,.35);letter-spacing:.2px}
      .pww-selck{position:absolute;top:7px;left:7px;width:19px;height:19px;border-radius:50%;border:2.5px solid var(--ink);background:var(--goldL);display:grid;place-items:center;box-shadow:1.5px 1.5px 0 var(--ink);opacity:0;transform:scale(.55);transition:opacity .12s,transform .12s}
      .pww-selck svg{width:11px;height:11px;display:block}
      .pww-plan.on .pww-selck{opacity:1;transform:scale(1)}
      /* CTA */
      /* CTA premium = OR dans TOUS les arms du A/B thÃ¨mes (bible : or = action premium).
         .pww-wrap .pww-gobtn (0,2,0) + !important bat les rÃ¨gles .theme-X button (0,1,1) ;
         le nom sans "cta" Ã©chappe Ã  .theme-X [class*="cta"]. */
      .pww-wrap .pww-gobtn{display:block;width:100%;border:3px solid var(--ink)!important;border-radius:15px!important;padding:14px 16px 13px;cursor:pointer;font-family:inherit;text-align:center;background:linear-gradient(180deg,var(--goldLL) 0%,var(--goldL) 55%,var(--gold) 100%)!important;color:var(--ink)!important;box-shadow:0 6px 0 var(--ink),0 13px 22px rgba(13,13,13,.34)!important;transition:transform .08s,box-shadow .08s}
      .pww-gobtn:active{transform:translateY(5px);box-shadow:0 1px 0 var(--ink),0 4px 10px rgba(13,13,13,.3)}
      .pww-gobtn .big{display:block;font-size:18px;line-height:1.02}
      .pww-gobtn .s1{display:block;font-size:12px;font-weight:800;margin-top:5px}
      .pww-wrap .pww-gobtn .s2{display:block;font-size:10.5px;font-weight:700;color:var(--ink)!important;margin-top:1px;opacity:.82}
      /* TRUST */
      .pww-trust{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:13px}
      .pww-tc{background:#fff;border:2.5px solid var(--ink);border-radius:12px;padding:8px 5px;text-align:center;box-shadow:2px 2px 0 var(--ink)}
      .pww-tc .ic{width:20px;height:20px;margin:0 auto;display:block}
      .pww-tc b{display:block;font-size:10px;font-weight:800;color:var(--ink);margin-top:3px}
      .pww-tc em{display:block;font-style:normal;font-size:8.5px;font-weight:700;color:var(--mid);line-height:1.2;margin-top:1px}
      /* GARANTIE */
      .pww-guar{display:flex;align-items:center;gap:10px;margin-top:12px;padding:10px 12px;border-radius:13px;background:rgba(34,197,94,.13);border:2.5px solid var(--green);box-shadow:3px 3px 0 var(--ink)}
      .pww-guar .gic{flex:0 0 auto;width:34px;height:34px;border-radius:50%;background:var(--green);border:2.5px solid var(--ink);display:grid;place-items:center;box-shadow:1.5px 1.5px 0 var(--ink)}
      .pww-guar .gic svg{width:18px;height:18px;display:block}
      .pww-guar b{display:block;font-size:12px;font-weight:800;color:var(--ink)}
      .pww-guar em{display:block;font-style:normal;font-size:10.5px;font-weight:600;color:#1f5132;margin-top:1px;line-height:1.3}
      /* LIENS */
      .pww-links{display:flex;flex-direction:column;align-items:center;gap:9px;margin-top:14px}
      .pww-link{background:none;border:none;cursor:pointer;font-family:inherit;font-size:12.5px;font-weight:800;color:#16323a;text-decoration:underline;text-underline-offset:2px}
      .pww-link.b2b{color:var(--teal)}
      .pww-season-alt{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;margin-top:12px;padding:11px 13px;border-radius:12px;cursor:pointer;border:1.5px dashed rgba(13,13,13,.34);background:rgba(13,13,13,.04);font-family:inherit;text-align:left}
      .pww-secure{display:flex;align-items:center;justify-content:center;gap:5px;text-align:center;font-size:9.5px;font-weight:700;color:var(--mid);margin-top:13px;letter-spacing:.2px}
      .pww-secure svg{width:11px;height:11px;display:block}
      .pww-breathe{animation:pwwBreathe 6s ease-in-out infinite;transform-origin:60px 70px}
      @keyframes pwwBreathe{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
      @media(prefers-reduced-motion:reduce){.pww-breathe{animation:none}.pww-proof .pls{animation:none}}
      /* â•â•â• BLINDAGE PAYWALL vs A/B THÃˆMES â•â•â•
         Les <button> non-primaires (.pww-plan / .pww-season-alt / .pww-link) sont captÃ©s
         par .theme-X button{bg/color/border !important} â†’ fond imposÃ© (manga noir, arcade
         magenta, sticker rose) avec texte ink hardcodÃ© illisible (â‰ˆ1:1). On RE-SPÃ‰CIFIE
         le fond papier/none + couleur des enfants Ã  spÃ©cificitÃ© (0,2,x) qui bat .theme-X
         button (0,1,1), avec !important. MÃªme stratÃ©gie Ã©prouvÃ©e que .pww-gobtn. */
      .pww-wrap .pww-plan{background:#fff!important;color:var(--ink)!important;border:2.5px solid var(--ink)!important;border-radius:13px!important;box-shadow:2px 2px 0 var(--ink)!important;text-shadow:none!important;text-transform:none!important;letter-spacing:normal!important;font-family:inherit!important}
      .pww-wrap .pww-plan.on{background:linear-gradient(180deg,var(--goldLL),var(--goldL))!important;box-shadow:0 4px 0 var(--ink)!important}
      .pww-wrap .pww-plan .pww-pn,.pww-wrap .pww-plan .pww-pr,.pww-wrap .pww-plan .pww-pr small{color:var(--ink)!important;-webkit-text-fill-color:var(--ink)!important}
      .pww-wrap .pww-plan .pww-eq{color:#8a6a12!important}
      .pww-wrap .pww-plan.on .pww-eq{color:#7a5a06!important}
      .pww-wrap .pww-season-alt{background:rgba(13,13,13,.04)!important;border:1.5px dashed rgba(13,13,13,.34)!important;border-radius:12px!important;box-shadow:none!important;text-shadow:none!important;text-transform:none!important;letter-spacing:normal!important;font-family:inherit!important}
      .pww-wrap .pww-season-alt b,.pww-wrap .pww-season-alt span{color:var(--ink)!important;-webkit-text-fill-color:var(--ink)!important}
      .pww-wrap .pww-season-alt em{color:#5A5A5A!important;-webkit-text-fill-color:#5A5A5A!important}
      /* Les liens secondaires ne doivent JAMAIS devenir des pavÃ©s pleins â†’ fond/bordure neutralisÃ©s,
         couleur encre lisible sur papier (le teal b2b vire encre aussi pour battre arcade/sticker). */
       .pww-wrap .pww-link{background:none!important;border:none!important;box-shadow:none!important;color:#16323a!important;-webkit-text-fill-color:#16323a!important;text-shadow:none!important;text-transform:none!important;letter-spacing:normal!important;border-radius:0!important;font-family:inherit!important}
       .pww-wrap .pww-link.b2b{color:#0f3d38!important;-webkit-text-fill-color:#0f3d38!important}
     `}</style>
    <div className="pww-wrap">
      {/* HERO : la mÃªme mer golden-hour que la carte */}
      <div className="pww-hero">
        <svg className="pww-sc" viewBox="0 0 380 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="pwwSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#0B2230"/><stop offset=".42" stopColor="#155A5A"/>
              <stop offset=".74" stopColor="#C97E3A"/><stop offset="1" stopColor="#F2B05E"/>
            </linearGradient>
            <linearGradient id="pwwSea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#1A5852"/><stop offset="1" stopColor="#08251F"/>
            </linearGradient>
            <radialGradient id="pwwGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#FFE9B0"/><stop offset="1" stopColor="#FFD884" stopOpacity="0"/>
            </radialGradient>
          </defs>
          <rect width="380" height="150" fill="url(#pwwSky)"/>
          <circle cx="276" cy="86" r="58" fill="url(#pwwGlow)"/>
          <circle cx="276" cy="86" r="27" fill="#FFE08A"/>
          <circle cx="276" cy="86" r="27" fill="none" stroke="#0D0D0D" strokeWidth="2.5"/>
          <g stroke="#FFF" strokeOpacity=".22" strokeWidth="2">
            <line x1="20" y1="30" x2="118" y2="24"/><line x1="14" y1="48" x2="92" y2="44"/><line x1="22" y1="66" x2="80" y2="64"/>
          </g>
          <path d="M0 100 H380 V150 H0 Z" fill="url(#pwwSea)"/>
          <path d="M0 100 Q95 90 190 100 t190 0 V118 H0 Z" fill="#0F3D39" opacity=".7"/>
          <g fill="#FFD884" opacity=".8">
            <rect x="266" y="104" width="20" height="3" rx="1.5"/><rect x="262" y="112" width="28" height="3" rx="1.5"/>
            <rect x="258" y="121" width="36" height="3.5" rx="1.5"/><rect x="252" y="131" width="48" height="4" rx="2"/>
          </g>
          <path d="M0 100 H380" stroke="#0D0D0D" strokeWidth="2" opacity=".55"/>
          <g transform="translate(70,112)">
            <path d="M-17 6 Q0 17 17 6 L13 0 H-13 Z" fill="#E8522A" stroke="#0D0D0D" strokeWidth="2"/>
            <path d="M-13 0 H13" stroke="#0D0D0D" strokeWidth="1.5"/>
            <line x1="0" y1="0" x2="0" y2="-16" stroke="#0D0D0D" strokeWidth="2"/>
            <path d="M0 -16 L11 -3 L0 -3 Z" fill="#FFE47A" stroke="#0D0D0D" strokeWidth="1.6"/>
          </g>
        </svg>
        <span className="pww-eyebrow pww-anton">{_t(lang,"Le Veilleur â€” Pass","The Watcher â€” Pass","El VigÃ­a â€” Pase")}</span>
        <span className="pww-season">{seasonMsg||_t(lang,"La saison est lÃ ","Season is here","La temporada estÃ¡ aquÃ­")}</span>
        <div className="pww-vbubble">{_t(lang,<>Ta plage, vÃ©rifiÃ©e chaque matin â€” <b>avant</b> que tu partes.</>,<>Your beach, checked every morning â€” <b>before</b> you leave.</>,<>Tu playa, verificada cada maÃ±ana â€” <b>antes</b> de que salgas.</>)}</div>
        <span className="pww-veil">
          <svg viewBox="0 0 120 90" width="78" height="58" aria-hidden="true">
            <g className="pww-breathe">
              <g stroke="#0D0D0D" strokeWidth="2.5">
                <rect x="6" y="44" width="19" height="20" rx="2" fill="#1EC8B0"/>
                <rect x="95" y="44" width="19" height="20" rx="2" fill="#1EC8B0"/>
                <line x1="15.5" y1="44" x2="15.5" y2="64"/><line x1="104.5" y1="44" x2="104.5" y2="64"/>
                <line x1="25" y1="54" x2="38" y2="54"/><line x1="95" y1="54" x2="82" y2="54"/>
              </g>
              <circle cx="60" cy="56" r="30" fill="#FDFCF7" stroke="#0D0D0D" strokeWidth="3"/>
              <line x1="60" y1="26" x2="60" y2="13" stroke="#0D0D0D" strokeWidth="3"/>
              <circle cx="60" cy="10" r="5" fill="#FFC72C" stroke="#0D0D0D" strokeWidth="2.5"/>
              <path d="M44 52 Q60 44 76 52" fill="none" stroke="#0D0D0D" strokeWidth="3" strokeLinecap="round"/>
              <ellipse cx="62" cy="58" rx="13" ry="9" fill="#0D0D0D"/>
              <circle cx="64" cy="58" r="5.5" fill="#FFC72C"/>
              <circle cx="65.5" cy="56.5" r="1.8" fill="#fff"/>
              <path d="M49 52 Q62 49 75 53" fill="#FDFCF7"/>
              <path d="M49 52 Q62 49 75 53" fill="none" stroke="#0D0D0D" strokeWidth="2.5" strokeLinecap="round"/>
              <path d="M52 72 Q60 78 68 72" fill="none" stroke="#0D0D0D" strokeWidth="2.5" strokeLinecap="round"/>
              <path d="M74 64 L104 86 L84 88 Z" fill="#FFD884" opacity=".5"/>
            </g>
          </svg>
        </span>
      </div>

      {/* BODY */}
      <div className="pww-body">
        <h2 className="pww-title pww-anton">{_t(lang,<>Vois ta plage<br/><em>7 jours d'avance</em></>,<>See your beach<br/><em>7 days ahead</em></>,<>Ve tu playa<br/><em>7 dÃ­as antes</em></>)}</h2>
        <p className="pww-sub">{_t(lang,<>Le gratuit te dit <b>aujourd'hui</b>. Le Veilleur te montre toute ta semaine â€” et t'alerte le jour oÃ¹ Ã§a bascule.</>,<>Free tells you <b>today</b>. The Watcher shows you your whole week â€” and alerts you the day it flips.</>,<>Lo gratis te dice <b>hoy</b>. El VigÃ­a te muestra toda tu semana â€” y te avisa el dÃ­a que cambia.</>)}</p>

        {/* APERÃ‡U PRÃ‰VISION 7 JOURS â€” illustratif (Auj/Dem verts, J+2â€¦J+6 verrouillÃ©s) */}
        <div className="pww-fcast" role="button" tabIndex={0} onClick={()=>onStart()} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onStart()}}} aria-label={_t(lang,"AperÃ§u de la prÃ©vision 7 jours â€” dÃ©bloquer","7-day forecast preview â€” unlock","Vista previa pronÃ³stico 7 dÃ­as â€” desbloquear")}>
          <div className="pww-fcast-top">
            <span className="ttl pww-anton">{_t(lang,"Ta prÃ©vision Â· 7 jours","Your forecast Â· 7 days","Tu pronÃ³stico Â· 7 dÃ­as")}</span>
            {ctxLoc&&<span className="loc">{ctxLoc}</span>}
          </div>
          <svg className="pww-fcast-curve" viewBox="0 0 340 64" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="pwwCv" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#22C55E"/><stop offset=".34" stopColor="#22C55E"/>
                <stop offset=".5" stopColor="#FFC72C"/><stop offset=".72" stopColor="#E8522A"/><stop offset="1" stopColor="#FFC72C"/>
              </linearGradient>
              <linearGradient id="pwwCvf" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FFD884" stopOpacity=".34"/><stop offset="1" stopColor="#FFD884" stopOpacity="0"/>
              </linearGradient>
            </defs>
            <path d="M0 44 C40 42 60 40 97 40 C140 39 150 24 194 22 C235 20 250 8 292 14 C320 18 330 26 340 30 L340 64 L0 64 Z" fill="url(#pwwCvf)"/>
            <path d="M0 44 C40 42 60 40 97 40 C140 39 150 24 194 22 C235 20 250 8 292 14 C320 18 330 26 340 30" fill="none" stroke="url(#pwwCv)" strokeWidth="3.5" strokeLinecap="round"/>
          </svg>
          <div className="pww-days">
            <span className="pww-lockdiv"></span>
            {previewDots.map((st,i)=>(
              <div key={i} className={"pww-day"+(i>=2?" lock":"")}>
                <span className="ddn">{dn(i)}</span>
                <span className={"ddot "+st}></span>
                <span className="dvd">{i<2?_t(lang,"Net","Clear","Limpio"):<Lock s={9}/>}</span>
              </div>
            ))}
          </div>
          <div className="pww-lockbar"><Lock s={13}/><b>{_t(lang,"Vois 5 jours d'avance","See 5 days ahead","Ve 5 dÃ­as por delante")}</b></div>
        </div>

        {/* 3 PERKS */}
        <div className="pww-perks">
          <div className="pww-perk c">
            <span className="pic"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#0D0D0D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="17" rx="2"/><path d="M3 9h18M8 2.5v4M16 2.5v4"/><path d="M7.5 14h3M13.5 14h3M7.5 18h3"/></svg></span>
            <span><b>{wkend?_t(lang,`Samedi : ${wkend.name}`,`Saturday: ${wkend.name}`,`El sÃ¡bado: ${wkend.name}`):_t(lang,"Toute ta semaine, plage par plage","Your whole week, beach by beach","Toda tu semana, playa por playa")}</b><em>{_t(lang,"Cale ton weekend sur 7 jours vÃ©rifiÃ©s satellite.","Plan your weekend on 7 satellite-verified days.","Planifica tu finde con 7 dÃ­as verificados por satÃ©lite.")}</em></span>
          </div>
        </div>
<div className="pww-perk a">
            <span className="pic"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#0D0D0D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 18a5 5 0 0 0-10 0"/><path d="M12 9V2M12 2 9.5 4.5M12 2l2.5 2.5"/><path d="M2 18h2M20 18h2M4.5 11.5 6 13M19.5 11.5 18 13M1 22h22"/></svg></span>
            <span><b>{_t(lang,"Ton brief chaque matin Â· 7h","Your brief every morning Â· 7am","Tu resumen cada maÃ±ana Â· 7h")}</b><em>{_t(lang,"Ta meilleure plage du jour, prÃªte avant ton cafÃ©.","Your best beach of the day, ready before your coffee.","Tu mejor playa del dÃ­a, lista antes de tu cafÃ©.")}</em></span>
          </div>
<div className="pww-perk b">
            <span className="pic"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#0D0D0D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg></span>
            <span><b>{_t(lang,"Alerte le jour oÃ¹ Ã§a bascule","Alert the day it flips","Alerta el dÃ­a que cambia")}</b><em>{exSwitch?_t(lang,`Ta plage favorite change ? Va plutÃ´t Ã  ${exSwitch}.`,`Your favorite beach changes? Switch to ${exSwitch}.`,`Â¿Tu playa favorita cambia? Mejor ve a ${exSwitch}.`):_t(lang,"Ta plage favorite change ? Tu le sais avant d'y aller.","Your favorite beach changes? You know before you go.","Â¿Tu playa favorita cambia? Lo sabes antes de ir.")}</em></span>
          </div>

        {/* PREUVE â€” palmarÃ¨s AUDITÃ‰ prioritaire (le moat : Â« publie aussi ses erreurs Â»,
            doctrine storytelling temps #5), sinon repli sur le clean-count live. Miroir
            ADDITIF du bloc .pwx-record de ComicPaywall pour restaurer la preuve-moat sur
            l'Ã©cran de dÃ©cision de l'arm World (capture/rollback). Gate lien = ?pwrel=0. */}
        {recordProof
          ?<div className="pww-record"><span className="pww-rdot">â—</span><span><b>{recordProof}</b><em>{_t(lang,"La seule carte qui publie aussi ses erreurs.","The only map that also publishes its misses.","El Ãºnico mapa que tambiÃ©n publica sus errores.")}</em>{(typeof window==="undefined"||!/[?&]pwrel=0/.test(SG_QS()))&&<a href={_relHref(lang)} target="_blank" rel="noopener noreferrer" onClick={()=>{try{track("sg_reliability_open",{from:"paywall_world_record"})}catch(_){}}}>{_t(lang,"VÃ©rifier le registre â†’","Check the record â†’","Ver el registro â†’")}</a>}</span></div>
          :totalCount>0&&<div className="pww-proof"><span className="pls"></span>{cleanCount>0
          ?_t(lang,`${cleanCount}/${totalCount} plages propres en ce moment Â· derniÃ¨re observation satellite`,`${cleanCount}/${totalCount} beaches clean right now Â· latest satellite observation`,`${cleanCount}/${totalCount} playas limpias ahora Â· Ãºltima observaciÃ³n satelital`)
          :_t(lang,`${totalCount} plages suivies Â· derniÃ¨re observation satellite`,`${totalCount} beaches tracked Â· latest satellite observation`,`${totalCount} playas seguidas Â· Ãºltima observaciÃ³n satelital`)}</div>}

        {/* PLANS â€” masquÃ©s en mode capture : rien n'est facturÃ© (la 2e Ã©tape offre 7 j
            contre l'email), donc afficher des prix serait du bait-and-switch + plombe le
            clic modalâ†’CTA. RÃ©versible avec tout le reste via ?pay_capture=0. */}

        {/* CTA â€” en capture, framing GRATUIT (juste l'email, sans carte) = exactement ce
            que la 2e Ã©tape dÃ©livre, et lÃ¨ve la friction prix du goulot modalâ†’CTA. */}
        <button type="button" className="pww-gobtn" onClick={()=>onStart()}>
          <span className="big pww-anton">{captureMode
            ?_t(lang,"DÃ©bloquer 7 jours â€” offert â†’","Unlock 7 days â€” on us â†’","Desbloquear 7 dÃ­as â€” gratis â†’")
            :wkend&&wkend.name
?_t(lang,`VÃ©rifier ${wkend.name} pour ma plage â†’`,`Check ${wkend.name} for my beach â†’`,`Ver ${wkend.name} para mi playa â†’`)
:_t(lang,"VÃ©rifier la prÃ©vision de ma plage â†’","Check the forecast for my beach â†’","Ver el pronÃ³stico de mi playa â†’")}</span>
          <span className="s1">{captureMode
            ?_t(lang,"Juste ton email Â· sans carte","Just your email Â· no card","Solo tu email Â· sin tarjeta")
            :PAY_CUR==="usd"
            ?_t(lang,"Pass dÃ¨s 8,99 $ Â· paiement unique, sans abonnement","Pass from $8.99 Â· one-time, no subscription","Pase desde 8,99 $ Â· pago Ãºnico, sin suscripciÃ³n")
            :_t(lang,"Pass dÃ¨s 7,99 â‚¬ Â· paiement unique, sans abonnement","Pass from â‚¬7.99 Â· one-time, no subscription","Pase desde 7,99 â‚¬ Â· pago Ãºnico, sin suscripciÃ³n")}</span>
        </button>

        {/* 3 RASSURANCES â€” en capture, on remplace les rassurances Â« paiement Â» (sÃ©curisÃ© /
            remboursÃ© / annule) par les rassurances Â« gratuit Â» (offert / sans carte / sans
            engagement). MÃªmes icÃ´nes, texte honnÃªte vis-Ã -vis de ce qui se passe rÃ©ellement. */}
        <div className="pww-trust">
          <div className="pww-tc"><svg className="ic" viewBox="0 0 24 24" fill="none" stroke="#0D0D0D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 8.5 8 11 4.6-2.5 8-6 8-11V5l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg><b>{captureMode?_t(lang,"Offert","On us","Gratis"):PAY_LABEL}</b><em>{captureMode?_t(lang,"7 jours premium","7 days premium","7 dÃ­as premium"):_t(lang,"Paiement sÃ©curisÃ©","Secure payment","Pago seguro")}</em></div>
          <div className="pww-tc"><svg className="ic" viewBox="0 0 24 24" fill="none" stroke="#009E8E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/></svg><b>{captureMode?_t(lang,"Sans carte","No card","Sin tarjeta"):_t(lang,"Paiement unique","One-time","Pago Ãºnico")}</b><em>{captureMode?_t(lang,"juste ton email","just your email","solo tu email"):_t(lang,"Sans abonnement","No subscription","Sin suscripciÃ³n")}</em></div>
          <div className="pww-tc"><svg className="ic" viewBox="0 0 24 24" fill="none" stroke="#22C55E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg><b>{captureMode?_t(lang,"Sans engagement","No strings","Sin compromiso"):_t(lang,"AccÃ¨s immÃ©diat","Instant access","Acceso inmediato")}</b><em>{captureMode?_t(lang,"stop quand tu veux","stop anytime","para cuando quieras"):_t(lang,"DÃ¨s le paiement","Right after payment","Nada mÃ¡s pagar")}</em></div>
        </div>

        {/* Comparatif Gratuit/Premium honnÃªte â€” MÃŠME table que PassStorefront
            (CompareTable, dÃ©finition unique des 4 lignes). Rendu AUSSI en mode
            capture (ex. Tulum, rÃ©gion sans caisse Mollie) : les 4 lignes y
            restent exactes â€” le pass 7 j offert dÃ©bloque exactement ce que la
            colonne Premium promet. Rollback : ?premiumcompare=0. */}
        {compareTableOn&&<CompareTable lang={lang} ink/>}

        {/* Garantie Â« satisfait ou remboursÃ© Â» RETIRÃ‰E (dÃ©cision 2026-06-29) : modÃ¨le pass
            one-time, accÃ¨s numÃ©rique consommÃ© immÃ©diatement â†’ pas de garantie de remboursement
            volontaire. RÃ©assurance honnÃªte portÃ©e par le CTA + les 3 badges ci-dessus. */}

        {/* A/B pw_season : alternative pass saison (cash d'avance, zÃ©ro churn) */}
        {onSeason&&<button type="button" className="pww-season-alt" onClick={onSeason}>
          <span style={{display:"flex",flexDirection:"column",gap:2,minWidth:0}}>
            <b style={{fontSize:13.5,color:"#0D0D0D",fontWeight:800}}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0D0D0D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{verticalAlign:"-2px",marginRight:3}}><path d="M12 5v2M6 11l1 1M2 18h20M18 11l-1 1M8.5 18a3.5 3.5 0 0 1 7 0"/></svg>{_t(lang,"PlutÃ´t un pass saison ?","Prefer a season pass?","Â¿Mejor un pase de temporada?")}</b>
            <em style={{fontSize:12,color:"#5A5A5A",fontStyle:"normal"}}>{_t(lang,"24,99 â‚¬ une fois Â· soit 0,12 â‚¬/jour Â· toute la saison Â· sans abonnement","â‚¬24.99 once Â· â‚¬0.12/day Â· all season Â· no subscription","24,99 â‚¬ una vez Â· 0,12 â‚¬/dÃ­a Â· toda la temporada Â· sin suscripciÃ³n")}</em>
          </span>
          <span style={{fontSize:18,fontWeight:800,color:"#0D0D0D",flexShrink:0}}>â†’</span>
        </button>}

        {/* LIENS SECONDAIRES */}
        <div className="pww-links">
          <button type="button" className="pww-link" onClick={onAlready}>{_t(lang,"J'ai dÃ©jÃ  un pass","I already have a pass","Ya tengo un pase")}</button>
          {onB2B&&<button type="button" className="pww-link b2b" onClick={onB2B}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{verticalAlign:"-2px",marginRight:4}}><rect x="6" y="3" width="12" height="18" rx="1"/><path d="M10.5 21v-3h3v3"/></svg>{_t(lang,"HÃ´tel ou collectivitÃ© ? â†’","Hotel or town? â†’","Â¿Hotel o municipio? â†’")}</button>}
        </div>

        <div className="pww-secure"><Lock s={11}/>{captureMode
          ?_t(lang,"AccÃ¨s offert le temps qu'on rouvre Â· sans carte","Free access while we reopen Â· no card","Acceso gratis mientras reabrimos Â· sin tarjeta")
          :_t(lang,"Paiement sÃ©curisÃ© "+PAY_LABEL+" Â· Sans engagement","Secure "+PAY_LABEL+" payment Â· No commitment","Pago seguro "+PAY_LABEL+" Â· Sin compromiso")}</div>
      </div>
    </div>
  </>)
}
export { WorldPaywall }

