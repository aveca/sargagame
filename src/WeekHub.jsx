// WeekHub — « La Vigie » : hub prévision premium « Le Veilleur ». Ouvert au tap sur l'encart
// digest « Ta semaine » de la carte (WorldMapView). Vend une DÉCISION (où aller / où ne pas
// aller / quel jour), pas de la data brute. UN écran day-tripper-first : la réponse en haut
// sans scroll, la profondeur planner en opt-in scroll.
//
// Issu du panel adverse 2026-06-30 (« La Vigie », ossature planner-horizon + grafts). 3 lois :
//  • Le mur d'honnêteté coupe l'ACTION, pas la couleur : au-delà de reliableHorizon (déf 3),
//    aucune plage n'est un CTA « vas-y », aucune bascule n'affiche de date sèche, le chiffre or
//    ne compte QUE les jours ≤horizon (« 4/4 confirmés (+2 tendance) »).
//  • Tout par plage, data 100% ERDDAP réelle, ZÉRO fabrication ; unknown jamais compté propre.
//  • Saison (>7j) = pas de chiffre de risque fabriqué : stabilité-côte mesurée + engagement daté.
// Lazy → hors budget eager. a11y plancher : role=dialog, Échap, focus piégé+restauré,
// ruban clavier ←/→, prefers-reduced-motion (fallback statique). Flags ?weekhub=0 / ?weekhubseason=0 /
// ?whanchor=0 (V-03 : neutralise l'ancre prix hub → paywall, pas la porte).
import React, { useEffect, useRef, useMemo, useState, useCallback } from "react"
import { useSwipeClose } from "./useSwipeClose"
// Prix d'entrée ANNONCÉ (V-01, revue CRO REV-3) : dérivé À L'EXÉCUTION de la source
// de vérité client (src/lib/pricing.js — miroir exact du worker de paiement
// sg-payments, parité verrouillée par tests/unit/price-parity.test.cjs). AUCUN
// montant figé ici : la grille serveur peut évoluer, le hub suit sans rebuild.
// WeekHub est LAZY (chunk hors budget eager) → cet import est gratuit pour le
// chemin critique (contrairement à Sargasses_PROD, eager : y importer pricing.js
// tirait PassOffer + le module prix dans le chunk eager, +0,6 Ko gzip au-dessus
// du budget CI de 210 Ko).
import { passBaseCents, formatCents } from "./lib/pricing.js"

const DAY_LBL = [["Auj","Today","Hoy"],["+1j","+1d","+1d"],["+2j","+2d","+2d"],["+3j","+3d","+3d"],["+4j","+4d","+4d"],["+5j","+5d","+5d"]]
const ti = (lang, a) => lang === "en" ? a[1] : lang === "es" ? a[2] : a[0]
const _t = (lang, fr, en, es) => lang === "es" ? es : lang === "en" ? en : fr
const STATUS_C = { clean:"#22C55E", moderate:"#B87A00", avoid:"#E8522A" }
const STATUS_LBL = { clean:["Propre","Clean","Limpia"], moderate:["Modéré","Moderate","Moderado"], avoid:["À éviter","Avoid","Evitar"] }
// Phases saisonnières (season-climatology.cjs) : couleur + libellé court, du plus calme au
// plus chargé. Sert le planner « quand réserver » — tendance sourcée, jamais un verdict daté.
const PHASE_META = {
  "hors-saison":     { c:"#22C55E", lbl:["Calme","Calm","Tranquilo"] },
  "approche-saison": { c:"#D9920A", lbl:["Épaule","Shoulder","Transición"] },
  "pleine-saison":   { c:"#E8522A", lbl:["Chargé","Busy","Cargado"] },
}
// Fonds pastel des cellules mois (jury design 2026-07-02) : tint ~12 % du trio statut sur
// paper — 12 cellules côte à côte en saturé étaient criardes ; la phase est REDONDÉE par la
// forme dessinée (ligne plate / vaguelette + points / houle + bande dense), jamais le fond seul.
const PHASE_PASTEL = { "hors-saison":"#E1F3E6", "approche-saison":"#F6EBD2", "pleine-saison":"#FBE5DC" }
// Mini-état de mer du mois (« ligne claire », source standalone design/obs-scenes-ligne-claire.html).
// Statique (doctrine calme) ; ancré en bas — le tiers haut de la cellule reste au label mois.
function MonthCell({ phase }){
  return (
    <svg viewBox="0 0 56 40" aria-hidden="true" style={{display:"block",width:"100%",height:"auto"}}>
      {phase==="pleine-saison" ? <>
        <path d="M0 24q14-9 28 0t28 0v16h-56z" fill="#009E8E"/>
        <path d="M0 24q14-9 28 0t28 0" fill="none" stroke={INK} strokeWidth="2"/>
        <path d="M3 31q6.25-6 12.5 0t12.5 0t12.5 0t12.5 0v5h-50z" fill="#5a5233" stroke={INK} strokeWidth="2" strokeLinejoin="round"/>
      </> : phase==="approche-saison" ? <>
        <path d="M0 28q7-5 14 0t14 0t14 0t14 0v12h-56z" fill="#009E8E"/>
        <path d="M0 28q7-5 14 0t14 0t14 0t14 0" fill="none" stroke={INK} strokeWidth="2"/>
        <circle cx="13" cy="25" r="2" fill="#5a5233" stroke={INK} strokeWidth="1"/>
        <circle cx="28" cy="27" r="2" fill="#5a5233" stroke={INK} strokeWidth="1"/>
        <circle cx="43" cy="25" r="2" fill="#5a5233" stroke={INK} strokeWidth="1"/>
      </> : <>
        <rect y="27" width="56" height="13" fill="#009E8E"/>
        <line x1="0" y1="27" x2="56" y2="27" stroke={INK} strokeWidth="2"/>
        <path d="M20 33h9" fill="none" stroke="#FDFCF7" strokeWidth="2" strokeLinecap="round"/>
      </>}
    </svg>
  )
}
const monthName = (mi, lang, style="long") => { try{ return new Date(2000,mi,1).toLocaleDateString(lang==="en"?"en-US":lang==="es"?"es-ES":"fr-FR",{month:style}).replace(/\.$/,"") }catch(_){ return "" } }
const INK = "#0d0b14", PAPER = "#fdf6e3", GOLD = "#FFC72C"

function haversineKm(a, b){
  if(!a||!b||a.lat==null||a.lng==null||b.lat==null||b.lng==null) return Infinity
  const R=6371, r=x=>x*Math.PI/180
  const dLat=r(b.lat-a.lat), dLng=r(b.lng-a.lng)
  const s=Math.sin(dLat/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dLng/2)**2
  return 2*R*Math.asin(Math.min(1,Math.sqrt(s)))
}
function freshLabel(updatedAt, lang){
  try{ const h=(Date.now()-new Date(updatedAt).getTime())/3.6e6
    if(!(h>=0)) return null
    if(h<1.5) return _t(lang,"mesuré à l'instant","measured just now","medido ahora")
    return _t(lang,`mesuré il y a ${Math.round(h)} h`,`measured ${Math.round(h)}h ago`,`medido hace ${Math.round(h)} h`)
  }catch(_){ return null }
}

// Mascotte Veilleur — markup CANON copié de ChasseHome.jsx `Veilleur` (satellite-œil) ; autonome
// pour éviter l'import circulaire. Panneaux bleus #1c7fb0, corps crème, antenne or, iris FIXE or
// (aucune humeur : la mascotte ne suggère jamais un verdict que la data ne dit pas).
function Watcher({ size=42 }){
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" style={{flexShrink:0}}>
      {/* panneaux solaires */}
      <g stroke={INK} strokeWidth="2.5">
        <rect x="6" y="50" width="20" height="22" rx="2" fill="#1c7fb0"/>
        <rect x="94" y="50" width="20" height="22" rx="2" fill="#1c7fb0"/>
        <line x1="26" y1="61" x2="40" y2="61"/><line x1="94" y1="61" x2="80" y2="61"/>
      </g>
      {/* corps */}
      <circle cx="60" cy="62" r="34" fill={PAPER} stroke={INK} strokeWidth="3"/>
      {/* antenne */}
      <line x1="60" y1="28" x2="60" y2="14" stroke={INK} strokeWidth="3"/>
      <circle cx="60" cy="11" r="5" fill="#ffd23f" stroke={INK} strokeWidth="2.5"/>
      {/* œil / iris (fixe) + reflet */}
      <circle cx="60" cy="62" r="20" fill={INK}/>
      <circle cx="60" cy="62" r="14" fill="#ffd23f"/>
      <circle cx="60" cy="62" r="6" fill={INK}/>
      <circle cx="64" cy="58" r="2.5" fill="#fff"/>
      {/* sourcil + sourire */}
      <path d="M44 40 Q60 34 76 40" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round"/>
      <path d="M50 86 Q60 92 70 86" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round"/>
    </svg>
  )
}

// Pastille statut (grammaire de la frise carte) : carré ink, hachuré si unknown, point tier.
function DayCell({ st, tier, active, label, sub }){
  const bg = st ? STATUS_C[st] : null
  return (
    <span style={{display:"flex",flexDirection:"column",alignItems:"center",gap:3}}>
      <span style={{font:"700 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#4a4458"}}>{label}</span>
      <span style={{width:22,height:22,borderRadius:5,boxSizing:"border-box",
        background:bg||"#efe9da",
        backgroundImage:bg?"none":"repeating-linear-gradient(45deg,#d2ccbd 0 3px,#efe9da 3px 6px)",
        border:active?`3px solid ${GOLD}`:`2px solid ${INK}`,
        boxShadow:active?`0 0 0 1.5px ${INK}`:"none"}}/>
      <span aria-hidden="true" style={{width:5,height:5,borderRadius:"50%",boxSizing:"border-box",
        background:tier==="high"?INK:"transparent",
        backgroundImage:tier==="med"?`linear-gradient(90deg,${INK} 0 50%,transparent 50%)`:"none",
        border:tier==="low"?`1px dotted ${INK}`:tier==="med"?`1px solid ${INK}`:"none"}}/>
      {sub&&<span style={{font:"600 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif",color:"#6b6478"}}>{sub}</span>}
    </span>
  )
}

export default function WeekHub({
  lang="fr", onClose, beachList=[], weekDigest=null, updatedAt=null,
  reliableHorizon=3, pos=null, seasonOff=false, seasonOutlook=null, island="mq",
  onSelectBeach, onPickDay, onPlannerOptin, track,
  onPremium=null, isPremium=false, whctaOff=false,
}){
  const panelRef = useRef(null)
  const closeRef = useRef(null)
  const reduced = useRef(false)
  // Convention UX (loi du repo) : toute feuille plein écran se ferme par swipe-down depuis le
  // haut. Hook canonique useSwipeClose (guardInput → pas de fermeture en pleine saisie du planner).
  const swipe = useSwipeClose(onClose, { guardInput:true })
  const setPanel = useCallback((el)=>{ panelRef.current=el; swipe.ref.current=el },[swipe])
  const REL = Math.max(1, Math.min(5, reliableHorizon||3))
  const D = [0,1,2,3,4,5]
  // Preuve d'honnêteté SURFACÉE in-app (le moat) : l'asymétrie régime calme — nos « mer propre »
  // sont quasi infaillibles, mais les rares alertes de saison calme sont peu fiables → on les
  // donne à faible confiance, « on ne crie pas au loup ». Source = track-record.json (public,
  // auditable, même que /fiabilite/). Affiché seulement en saison calme, avec N réel.
  const [calmProof, setCalmProof] = useState(null)
  useEffect(()=>{ let ok=true
    fetch("/api/copernicus/track-record.json").then(r=>r.json()).then(d=>{
      try{ const c=d&&d.byRegime&&d.byRegime.calm
        if(ok&&c&&c.cleanReliabilityPct!=null&&c.cleanSamples>=20) setCalmProof({pct:c.cleanReliabilityPct, n:c.cleanSamples, fa:c.falseAlarmRatePct})
      }catch(_){}
    }).catch(()=>{})
    return ()=>{ ok=false }
  },[])

  // Climatologie OBSERVÉE (état B planner) : pour une date future, on donne l'estimation
  // approximative demandée par le fondateur — le taux propre RÉELLEMENT observé pour ce
  // mois sur la côte, étiqueté « observé, pas prédit » + N. Honnête : si pas assez
  // d'historique pour ce mois → on ne fabrique rien, on retombe sur la tendance récente.
  const [climatology, setClimatology] = useState(null)
  useEffect(()=>{ let ok=true
    fetch("/api/copernicus/climatology.json").then(r=>r.json()).then(d=>{ if(ok&&d&&Array.isArray(d.cells)) setClimatology(d) }).catch(()=>{})
    return ()=>{ ok=false }
  },[])
  const tierOf = (d, cf) => d>=4 ? "low" : (cf>=55?"high":cf>=38?"med":"low")

  const [activeDay, setActiveDay] = useState(()=>{
    const bd = weekDigest && weekDigest.bestDay
    return (bd!=null && bd<=REL) ? bd : 0  // jamais ouvrir sur un jour horizon
  })

  useEffect(()=>{ try{ reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches }catch(_){} },[])

  useEffect(()=>{
    try{ track && track("sg_weekhub_open", {premium:!!isPremium}) }catch(_){}
    const t = setTimeout(()=>{ try{ closeRef.current && closeRef.current.focus() }catch(_){} }, 30)
    const onKey = (e)=>{
      if(e.key === "Escape"){ e.stopPropagation(); onClose && onClose(); return }
      if(e.key === "Tab"){
        const root = panelRef.current; if(!root) return
        const f = root.querySelectorAll('button,a[href],input,[tabindex]:not([tabindex="-1"])')
        if(!f.length) return
        const first=f[0], last=f[f.length-1]
        if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus() }
        else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener("keydown", onKey, true)
    return ()=>{ clearTimeout(t); document.removeEventListener("keydown", onKey, true) }
  },[onClose, track])

  const pickBeach = useCallback((b)=>{ if(!b) return; try{ track && track("sg_weekhub_select_beach",{}) }catch(_){}; onSelectBeach && onSelectBeach(b) },[onSelectBeach, track])
  const seeOnMap = useCallback((d)=>{ try{ track && track("sg_weekhub_seemap",{day:d}) }catch(_){}; onPickDay && onPickDay(d) },[onPickDay, track])
  // Porte conversion UNIQUE du hub (levier CRO n°1, panel 2026-07-01) : WeekHub DÉMONTRE la
  // prévision que le paywall vend et PROMET l'alerte (« tu seras prévenu le matin où ça
  // bascule ») sans jamais offrir de bouton pour l'obtenir. Ce hook sobre relie la promesse à
  // la porte openPremium (feature #6 « Le Veilleur personnel »). Ferme le hub d'abord pour ne
  // pas empiler deux modales. Sobre, positif (jamais « débloque J+2-7 »), rollback ?whcta=0.
  const goPremium = useCallback(()=>{
    try{ track && track("sg_weekhub_premium_cta",{}) }catch(_){}
    // ── V-03 : ANCRAGE PRIX hub → paywall ──────────────────────────────────
    // Le hub ANNONCE le prix d'entrée trip7 (« À partir de 7,99 € / $8,99 »,
    // dérivé de src/lib/pricing.js — V-01). À l'ouverture, le paywall met en
    // vedette p30 (14,99 € / $16,99, offre validée 2026-11-09) : le prix du
    // clic sautait de 7,99 à 14,99 SANS l'avoir annoncé — le trad du moat
    // d'honnêteté, sur le chemin de l'argent.
    // On pose donc `?pass=trip7` AVANT l'ouverture : `_passFromUrl`
    // (PremiumModal L1935) le résout et la carte trip7 reçoit le CTA surligné
    // (`highlighted = key===highlightedKey && !featured` L131/223).
    //   • PremiumModal.jsx n'est PAS touché (zone interdite SG-P1-002) ;
    //   • p30 RESTE la vedette (`featuredKey` L70) : on surligne, on ne déloge
    //     pas — les 3 passes restent listées, aucune fausse promesse ;
    //   • `resolvePass` (pricing.js L116-119) retombe sur p30 si le pass
    //     demandé n'était pas vendu dans la devise → trip7 l'est dans les deux
    //     (799 eur / 899 usd, `PAY_CUR` dérivé de la région Sargasses_PROD
    //     L1815) → jamais un prix non débitable affiché ;
    //   • `replaceState` et non `pushState` : aucune entrée d'historique
    //     parasite dans un modal de paiement (le back doit fermer, pas
    //     naviguer). Vérifié : `?pass=trip7` NE ré-arme pas l'accueil
    //     onboarding (Sargasses_PROD L11744 teste `trip` ou `^p\d{1,3}$`,
    //     « trip7 » ne matche pas) ;
    //   • `PassOffer.jsx` ne lit PAS l'URL : `passKey` est une PROP (L20,
    //     défaut "p30"), L36 fait `resolvePass(passKey, cur)` sans aucune
    //     lecture d'URL, et le composant n'est rendu nulle part en JSX (les
    //     2 occurrences de `<PassOffer` dans src/ sont des commentaires ;
    //     Sargasses_PROD L16-19 documente l'import mort retiré — +0,6 Ko gzip
    //     eager au-dessus du budget 210 Ko). Le SEUL lecteur de `?pass=` est
    //     `_passFromUrl` (PremiumModal L1935) → `highlightedKey`.
    // Limite honnête (P2.2, panel adverse 2026-11-29) : `pass` n'est effacé
    // par AUCUN chemin de boot — les nettoyages de query sont TOUS
    // conditionnés (paywall=1 / paywall=cancel → Sargasses_PROD L11762-11764
    // et L13811-13817 ; pro=1 → L13818) et il n'existe aucun
    // `searchParams.delete("pass")` dans src/. L'ancre est donc COLLANTE :
    // réouvrir le paywall depuis un autre point d'entrée (Header, exit-cap,
    // WorldMapView) resurligne trip7 ; une URL copiée-collée transmet l'ancre
    // (le paywall ne s'auto-ouvre jamais sans `paywall=1` → aucune fausse
    // promesse) ; un reload fait porter `pass=trip7` dans le `page_location`
    // GA4. Le nettoyer après l'ouverture le ferait reperdre au render suivant
    // (`_passFromUrl` est une IIFE au render, pas un état) → compromis assumé :
    // une ancre visible vaut mieux qu'un prix annoncé non rappelé.
    // Rollback DÉDIÉ V-03 : `?whanchor=0` neutralise l'ANCRE (le paywall reprend
    // son comportement d'avant V-03 : p30 en vedette, aucune carte surlignée) —
    // JAMAIS la porte elle-même : on ne coupe pas la conversion pour annuler une
    // surbrillance. Lecture (`__SG_INITIAL_QS || location.search`) : pattern du
    // dépôt pour les chunks LAZY (main.jsx L14, PremiumModal L81) — le snapshot
    // survit au replaceState de nettoyage des deep-links au boot, alors que
    // `location.search` seul serait déjà vidé pour un pays de campagne.
    const whAnchorOff = (()=>{ try{ const q=(window.__SG_INITIAL_QS||window.location.search)||""; return /[?&]whanchor=0(?:&|$)/.test(q) }catch(_){ return false } })()
    if(!whAnchorOff){
      try{
        const u = new URL(window.location.href)
        u.searchParams.set("pass","trip7")
        window.history.replaceState({},"",""+u.pathname+u.search+u.hash)
      }catch(_){}
    }
    onClose && onClose(); if(onPremium) setTimeout(()=>{ try{ onPremium("weekhub_alert") }catch(_){} }, 60) },[onPremium, onClose, track])
  const showWhCta = !!onPremium && !isPremium && !whctaOff
  // V-02 (REV-4) — HORIZON EFFECTIF : la fenêtre MESURÉE publique est J0/J+1 (le JSON
  // public ne porte rien de plus) ; les jours J+2..J+5 visibles sur la carte sont des
  // reports de persistance (dernier jour mesuré reconduit, confiance dégradée — jamais
  // la vraie prévision premium). La porte teste isPremium AVANT la donnée : un abonné
  // dont le fetch forecast complet a timeout (race 4 s, Sargasses_PROD L13043) garde
  // J+3 actionnable — pas de régression premium silencieuse (panel, garde G1).
  const effRel = isPremium ? REL : 1
  // PRIX ANNONCÉ (V-01, REV-3) : le montant n'était découvert qu'après ouverture du
  // paywall — le clic engageait avant de savoir. On annonce maintenant le prix
  // d'ENTRÉE sur la carte : trip7, vendu dans les DEUX devises → « à partir de »
  // est toujours un prix réellement débitable (les 3 passes sont listées au paywall,
  // p30 en avant — une évolution de grille ne peut pas rendre cette ligne fausse).
  // Dérivé à l'exécution de src/lib/pricing.js (source de vérité serveur) + devise
  // de la région (MQ/GP = EUR, régions US = USD — même règle que la carte, WorldMapView).
  const whCurrency = island === "mq" || island === "gp" ? "eur" : "usd"
  const priceFrom = formatCents(passBaseCents("trip7", whCurrency), whCurrency, lang)

  // ── HERO « le coup sûr » : valeur sûre + meilleur jour, chiffre or BORNÉ aux jours ≤horizon ──
  const hero = useMemo(()=>{
    if(!weekDigest) return null
    const safe = weekDigest.safe
    let confirmed=0, trend=0
    if(safe && safe.days){
      // V-02 : la « tendance » ne compte QUE les jours MESURÉS — pour un gratuit,
      // J+2..J+5 sont des reports de persistance : les afficher en « tendance »
      // serait une promesse sur une donnée qu'on n'a pas (C1 stricte).
      for(const d of D){ if(safe.days[d]==="clean"){ if(d<=effRel) confirmed++; else if(isPremium) trend++ } }
    }
    const bd = weekDigest.bestDay
    const bestIsHorizon = bd>effRel
    return { safe, confirmed, trend, N: effRel+1, bestDay: bd, bestN: weekDigest.bestN, bestIsHorizon, calm: weekDigest.calm }
  },[weekDigest, REL, effRel, isPremium])

  // ── OÙ ALLER (jour actif) : top 3 plages propres, triées score puis distance si géoloc ──
  const goTo = useMemo(()=>{
    const list = beachList.filter(b=>b.days && b.days[activeDay]==="clean")
    list.sort((x,y)=>{
      const ds=(y.score||0)-(x.score||0); if(ds) return ds
      if(pos){ return haversineKm(pos,x)-haversineKm(pos,y) }
      return 0
    })
    return list.slice(0,3)
  },[beachList, activeDay, pos])
  const activeIsHorizon = activeDay>REL
  // V-02 : jour CADENASSÉ pour un gratuit (J+2..J+5 = reports, jamais la vraie série).
  const activeLocked = !isPremium && activeDay>effRel

  // ── OÙ NE PAS ALLER : bascules. ≤horizon = actionable (jour + plan B) ; >horizon = à surveiller ──
  const avoidList = useMemo(()=>{
    const cleansToday = beachList.filter(b=>b.days && b.days[0]==="clean")
    const planB = (beach)=>{ let best=null,bd=Infinity; for(const c of cleansToday){ if(c.id===beach.id) continue; const dd=haversineKm(beach,c); if(dd<bd){bd=dd;best=c} } return best?{beach:best,km:bd}:null }
    return beachList
      // V-02 : gratuit → seules les bascules MESURÉES (J0/J+1) ; un report de persistance
      // ne fait jamais naître une ligne « bascule J+X » chez un gratuit (C1 stricte).
      .filter(b=> b.days && (b.days[0]==="avoid" || (b.firstHit!=null && b.firstHit>=1 && (isPremium || b.firstHit<=effRel))))
      .map(b=>{ const flip=b.days[0]==="avoid"?0:b.firstHit; return { b, flip, actionable: flip<=effRel, alt: flip<=effRel?planB(b):null } })
      .sort((x,y)=> x.flip-y.flip)
      .slice(0,4)
  },[beachList, REL, effRel, isPremium])

  // ── Ruban 6 jours (île) : nb propres connus + tier ──
  const strip = useMemo(()=> D.map(d=>{
    const known = beachList.filter(b=>{const s=b.days&&b.days[d]; return s==="clean"||s==="moderate"||s==="avoid"}).length
    const clean = beachList.filter(b=>b.days&&b.days[d]==="clean").length
    let cfSum=0,cfN=0; for(const b of beachList){ const c=b.conf&&b.conf[d]; if(c!=null){cfSum+=c;cfN++} }
    const cf = cfN?cfSum/cfN:0
    return { d, known, clean, tier: tierOf(d, cf) }
  }), [beachList])
  // V-02 : l'échelle des barres ne se mesure QUE sur les jours affichés — pour un
  // gratuit, un report de persistance ne doit pas dicter la hauteur des barres.
  const maxClean = Math.max(1, ...strip.filter(w=>isPremium||w.d<=effRel).map(w=>w.clean))

  // ── BLOC 5 stabilité-côte : combien de plages basculent par façade sur la fenêtre 6j (mesuré) ──
  const coastStab = useMemo(()=>{
    const valid = beachList.filter(b=>b.lng!=null)
    if(valid.length<4) return null
    const lngs=valid.map(b=>b.lng).sort((a,b)=>a-b); const med=lngs[Math.floor(lngs.length/2)]
    const east = valid.filter(b=>b.lng>=med), west = valid.filter(b=>b.lng<med)
    // V-02 : même borne — pour un gratuit, un report de persistance ne compte pas
      // comme une bascule « mesurée » (la copie annonce la fenêtre mesurée).
      const flips = arr => arr.filter(b=>b.firstHit!=null?(isPremium||b.firstHit<=effRel):(b.days&&b.days[0]==="avoid")).length
    return { eastFlips:flips(east), westFlips:flips(west), eastN:east.length, westN:west.length }
  },[beachList, effRel, isPremium])

  // Engagement daté planner — DIRECT, zéro email (décision fondateur) : la date choisie affiche
  // immédiatement l'estimation OBSERVÉE (planEstimate) sans rien demander. Pas de champ email,
  // pas de rappel J-7 par mail — la valeur vient à l'utilisateur, on ne quémande pas d'adresse.
  const [planDate, setPlanDate] = useState("")
  const [planSent, setPlanSent] = useState(false)
  // Sélection MOIS-FIRST (panel 2026-07-02) : le voyageur choisit une PÉRIODE, pas un jour —
  // la réponse (phase saisonnière + observé) ne dépend QUE du mois. planMonth = index de mois
  // absolu (0-11) tapé sur la grille ; le jour exact reste en divulgation progressive car le
  // message J-7 / l'optin n'ont de sens QUE sur une vraie date saisie (jamais fabriquée).
  // Rollback ?plmois=0 → layout historique input-date-primaire.
  const plmoisOff = useMemo(()=>{ try{ return /[?&]plmois=0/.test(window.location.search) }catch(_){ return false } },[])
  // Cellules mois « ligne claire » (dessin état de mer + fond pastel) vs chips plates.
  const svgMois = useMemo(()=>{ try{ return !/[?&]svgmois=0/.test(window.location.search) }catch(_){ return true } },[])
  const [planMonth, setPlanMonth] = useState(null)
  const [showExactDate, setShowExactDate] = useState(false)
  // Mois effectif de la réponse : la date exacte saisie prime, sinon le mois tapé.
  const effMi = useMemo(()=>{
    if(planDate){ try{ const d=new Date(planDate+"T12:00:00"); if(!isNaN(d)) return d.getMonth() }catch(_){} }
    return planMonth
  },[planDate, planMonth])
  const planMsg = useMemo(()=>{
    if(!planDate) return null
    try{
      const target=new Date(planDate+"T12:00:00"); const open=new Date(target.getTime()-7*864e5)
      const fmt=dt=>dt.toLocaleDateString(lang==="en"?"en-GB":lang==="es"?"es-ES":"fr-FR",{day:"numeric",month:"long"})
      const days=Math.ceil((target.getTime()-Date.now())/864e5)
      if(days<=7) return _t(lang,"Ta date est déjà dans notre fenêtre fiable — le verdict jour par jour est ouvert sur la carte.","Your date is already in our reliable window — the day-by-day verdict is open on the map.","Tu fecha ya está en nuestra ventana fiable — el veredicto diario está abierto en el mapa.")
      // Honnêteté (moat) : on énonce QUAND la fenêtre fiable s'ouvre, sans promettre un
      // ping automatique tant que le rappel J-7 (cron planner-alerts.cjs) n'émet pas —
      // on ne promet jamais ce qu'on ne délivre pas encore.
      return _t(lang,
        `Ton verdict jour par jour s'ouvre le ${fmt(open)} (J-7) — reviens le consulter à ce moment-là.`,
        `Your day-by-day verdict opens on ${fmt(open)} (D-7) — come back then to read it.`,
        `Tu veredicto diario se abre el ${fmt(open)} (D-7) — vuelve entonces a consultarlo.`)
    }catch(_){ return null }
  },[planDate, lang])
  // Estimation OBSERVÉE pour le mois choisi (le « à peu près » demandé) : taux propre réel
  // du mois, par côte, depuis la climatologie. « Observé », jamais « prédit ». Dérive du mois
  // effectif (date exacte OU mois tapé) — la donnée est mensuelle, aucun jour requis.
  const planEstimate = useMemo(()=>{
    if(effMi==null || !climatology) return null
    const m = effMi+1
    const mName = (()=>{ try{ return new Date(2000,effMi,1).toLocaleDateString(lang==="en"?"en-US":lang==="es"?"es-ES":"fr-FR",{month:"long"}) }catch(_){ return "" } })()
    const cells = climatology.cells.filter(c=>c.island===island && c.month===m)
    if(!cells.length) return { none:true, monthName:mName }
    const atl = cells.find(c=>c.coast==="atlantic"), shel = cells.find(c=>c.coast==="sheltered")
    return { none:false, monthName:mName, atl, shel }
  },[effMi, climatology, island, lang])
  // Tendance SAISONNIÈRE pour la date choisie (le « quand réserver » demandé) : phase
  // climatologique SOURCÉE du mois de la date + les mois les plus calmes à venir. Couvre TOUS
  // les mois (même à plusieurs mois de la date), là où planEstimate (observé) manque encore
  // d'historique. Honnête : « tendance saisonnière (littérature publiée), pas une prévision datée ».
  const seasonMonths = seasonOutlook && Array.isArray(seasonOutlook.months) ? seasonOutlook.months : null
  const seasonForDate = useMemo(()=>{
    if(effMi==null || !seasonMonths) return null
    const mi = effMi
    const phase = seasonMonths[mi] || "hors-saison"
    const nowM = new Date().getMonth()
    const calm = []
    for(let k=0;k<12;k++){ const idx=(nowM+k)%12; if(seasonMonths[idx]==="hors-saison") calm.push(idx) }
    const calmNames = calm.slice(0,4).map(idx=>monthName(idx, lang)).filter(Boolean)
    return { phase, mName: monthName(mi, lang), mi, calmNames, isCalm: phase==="hors-saison" }
  },[effMi, seasonMonths, lang])
  // Calendrier 12 mois à venir (depuis le mois courant) : phase par mois, mois choisi surligné.
  const seasonStrip = useMemo(()=>{
    if(!seasonMonths) return null
    const nowM = new Date().getMonth()
    const chosenMi = seasonForDate ? seasonForDate.mi : -1
    // Label tronqué à 4 lettres SANS point final : 3 lettres rendait juin/juillet
    // identiques (« jui ») en FR ; 4 = 12 labels uniques en FR/EN/ES (vérifié Intl).
    return Array.from({length:12},(_,k)=>{ const idx=(nowM+k)%12; return { idx, phase:seasonMonths[idx]||"hors-saison", label:monthName(idx,lang,"short").slice(0,4).replace(/\.$/,""), chosen: idx===chosenMi } })
  },[seasonMonths, seasonForDate, lang])
  // NB : l'opt-in planner se déclenche désormais directement au choix de la date (input onChange
  // ci-dessous) — DIRECT, zéro email, zéro ping. planSent sert juste à ne l'émettre qu'une fois.
  // Tap d'un mois sur la grille : réponse immédiate (seasonForDate/planEstimate dérivent du mois).
  // Ne pose JAMAIS de planDate fabriquée (« le 15 ») : le J-7/optin exigent un vrai jour saisi.
  const pickMonth = useCallback((idx)=>{
    setPlanMonth(idx)
    if(planDate){ try{ const d=new Date(planDate+"T12:00:00"); if(isNaN(d)||d.getMonth()!==idx) setPlanDate("") }catch(_){ setPlanDate("") } }
    try{ track && track("sg_weekhub_planner_month",{}) }catch(_){}
  },[planDate, track])
  // Bornes de l'input jour scopées au mois tapé (∩ [aujourd'hui, +330 j]) — dates en fuseau
  // LOCAL (toISOString glisserait d'un jour en UTC-4/-5). Mois entièrement hors fenêtre → null
  // (l'input retombe sur les bornes globales).
  const monthInputBounds = useMemo(()=>{
    if(planMonth==null) return null
    try{
      const now=new Date(), nowM=now.getMonth()
      const k=(planMonth-nowM+12)%12
      const y=now.getFullYear()+(nowM+k>=12?1:0)
      const first=new Date(y,planMonth,1), last=new Date(y,planMonth+1,0)
      const today=new Date(); today.setHours(0,0,0,0)
      const capEnd=new Date(Date.now()+330*864e5)
      const lo=first<today?today:first
      const hi=last<capEnd?last:capEnd
      if(lo>hi) return null
      const fmt=d=>{const p=n=>String(n).padStart(2,"0");return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())}
      return { min:fmt(lo), max:fmt(hi) }
    }catch(_){ return null }
  },[planMonth])

  const card = { background:PAPER, border:`2.5px solid ${INK}`, boxShadow:`3px 3px 0 ${INK}`, borderRadius:14, padding:"13px 14px" }
  const h2 = { font:"400 15px/1 'Anton','Bricolage Grotesque',sans-serif", letterSpacing:".01em" }
  const fresh = freshLabel(updatedAt, lang)
  // Sélecteur mois-first actif (grille tappable) vs layout historique (input date primaire).
  const monthFirst = !plmoisOff && !!seasonStrip
  // Champ jour exact — UNE seule instance (positionnée différemment selon la branche) : le
  // J-7/optin ne partent QUE d'ici (vraie saisie), jamais du tap mois. Bornes scopées au mois
  // tapé quand dispo, sinon bornes globales historiques.
  const planDateField = (
    <div>
      <label style={{display:"block", font:"700 11px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginBottom:5}}>{_t(lang,"Ta date d'arrivée (même dans plusieurs mois) :","Your arrival date (even months away):","Tu fecha de llegada (aunque falten meses):")}</label>
      <input type="date" value={planDate}
        onChange={e=>{ const v=e.target.value; setPlanDate(v); if(v && !planSent){ try{ track && track("sg_weekhub_planner_optin",{}) }catch(_){}; try{ onPlannerOptin && onPlannerOptin({source:"weekhub_planner",date:v}) }catch(_){}; setPlanSent(true) } }}
        min={monthInputBounds?monthInputBounds.min:(()=>{try{return new Date().toISOString().slice(0,10)}catch(_){return undefined}})()}
        max={monthInputBounds?monthInputBounds.max:(()=>{try{return new Date(Date.now()+330*864e5).toISOString().slice(0,10)}catch(_){return undefined}})()}
        style={{width:"100%", boxSizing:"border-box", minHeight:44, fontSize:16, padding:"8px 10px", border:`2px solid ${INK}`, borderRadius:10, background:"#fffbf0", color:INK, fontFamily:"'Bricolage Grotesque',system-ui,sans-serif"}}/>
    </div>
  )
  // Légende des 3 phases — partagée grille (mois-first) / strip décoratif (historique).
  const phaseLegend = (
    <div style={{display:"flex", gap:10, justifyContent:"center", marginTop:8, flexWrap:"wrap"}}>
      {["hors-saison","approche-saison","pleine-saison"].map(p=>(
        <span key={p} style={{display:"inline-flex", alignItems:"center", gap:4, font:"600 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458"}}>
          <span style={{width:9,height:9,borderRadius:3,background:PHASE_META[p].c,border:`1px solid rgba(13,11,20,.4)`}}/>
          {_t(lang,PHASE_META[p].lbl[0],PHASE_META[p].lbl[1],PHASE_META[p].lbl[2])}
        </span>
      ))}
    </div>
  )
  const seasonDisclaimer = (
    <div style={{font:"600 10.5px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color:"#6b6478", textAlign:"center", marginTop:6}}>{_t(lang,"Tendance saisonnière (littérature publiée) — pas une prévision de ta date.","Seasonal trend (published literature) — not a forecast for your date.","Tendencia estacional (literatura publicada) — no un pronóstico de tu fecha.")}</div>
  )

  return (
    <div role="dialog" aria-modal="true" className="sg-onink-scope" data-sg-live="1" aria-label={_t(lang,"Hub prévision de ta semaine","Your week forecast hub","Tu centro de pronóstico semanal")}
      style={{position:"fixed", inset:0, zIndex:1300, background:"rgba(13,11,20,.55)", display:"flex", justifyContent:"center", alignItems:"flex-end"}}
      onClick={(e)=>{ if(e.target===e.currentTarget){ onClose && onClose() } }}>
      <div ref={setPanel} data-wkhub="1"
        onTouchStart={swipe.onTouchStart} onTouchMove={swipe.onTouchMove} onTouchEnd={swipe.onTouchEnd}
        style={{
        width:"100%", maxWidth:560, maxHeight:"94vh", overflowY:"auto", WebkitOverflowScrolling:"touch",
        background:`linear-gradient(180deg,#2bb6ef 0%,#62c8ee 28%,#ffc187 78%,#ff944a 100%)`,
        borderTopLeftRadius:22, borderTopRightRadius:22, border:`3px solid ${INK}`, borderBottom:"none",
        padding:"0 0 calc(22px + env(safe-area-inset-bottom))",
        animation: reduced.current ? "none" : "wkhubIn .26s cubic-bezier(.34,1.4,.5,1) both",
        fontFamily:"'Bricolage Grotesque',system-ui,sans-serif", color:INK,
      }}>
        <style>{`@keyframes wkhubIn{from{transform:translateY(28px);opacity:.4}to{transform:translateY(0);opacity:1}}
          [data-wkhub] .wk-chip{transition:transform .15s ease}
          [data-wkhub] .wk-chip:active{transform:scale(.96)}
          [data-wkhub] .wk-chip span{transition:border-color .15s ease,box-shadow .15s ease,background-color .15s ease,color .15s ease}
          /* ⚠️ RE-SPÉCIFICATION chrome (piège onink-scope) : le hub est portalisé sous
             body.theme-comic avec .sg-onink-scope → la règle .theme-comic .sg-onink-scope
             button{background:unset!important…} (0,2,1, app-runtime.css) EFFACE les fonds/
             bordures INLINE de tous les <button> (le ✕ doré, « Voir sur la carte », les
             lignes plage… rendaient nus). Fix = pattern .sg-mapchip : classes dédiées à
             spécificité (0,3,0) + !important qui re-forcent le look voulu. Les chips jour
             (.wk-chip, fond none) sont voulues transparentes → pas de règle. */
          [data-wkhub] .wk-close.wk-close{background:#FFC72C!important;color:#0d0b14!important;border:2.5px solid #0d0b14!important;border-radius:999px!important;box-shadow:2px 2px 0 #0d0b14!important}
          [data-wkhub] .wk-gold.wk-gold{background:#FFC72C!important;color:#0d0b14!important;border:2px solid #0d0b14!important;border-radius:999px!important;box-shadow:2px 2px 0 #0d0b14!important}
          [data-wkhub] .wk-card.wk-card{background:linear-gradient(135deg,#fff6d8,#fdf6e3 60%)!important;color:#0d0b14!important;border:2.5px solid #0d0b14!important;border-radius:14px!important;box-shadow:3px 3px 0 #0d0b14!important}
          [data-wkhub] .wk-item.wk-item{background:#fffbf0!important;color:#0d0b14!important;border:2px solid #0d0b14!important;border-radius:10px!important;box-shadow:none!important}
          [data-wkhub] .wk-item.wk-item[disabled]{background:#f4efe2!important}
          [data-wkhub] .wk-planb.wk-planb{background:#0f5132!important;color:#eafaf0!important;border:2px solid #0d0b14!important;border-radius:999px!important;box-shadow:2px 2px 0 #0d0b14!important}
          [data-wkhub] .wk-link.wk-link{background:none!important;border:none!important;box-shadow:none!important;color:#0d0b14!important;border-radius:0!important}
          /* Chips mois : la couleur de PHASE arrive par custom prop inline (--wkm) — les
             custom props ne sont PAS strippées par le unset, seul le background l'est. */
          [data-wkhub] .wk-mois.wk-mois{background:var(--wkm,#efe9da)!important;color:#0d0b14!important;border:1.5px solid rgba(13,11,20,.35)!important;border-radius:8px!important;box-shadow:none!important}
          [data-wkhub] .wk-mois.wk-mois[aria-pressed="true"]{border:2.5px solid #0d0b14!important;box-shadow:0 0 0 2px #FFC72C!important}
          @media (prefers-reduced-motion: reduce){[data-wkhub]{animation:none!important}
            [data-wkhub] .wk-chip,[data-wkhub] .wk-chip span{transition:none!important}
            [data-wkhub] .wk-chip:active{transform:none!important}}`}</style>

        {/* HEADER sticky */}
        <div style={{position:"sticky", top:0, zIndex:2, display:"flex", alignItems:"center", gap:11,
          background:PAPER, backgroundImage:"radial-gradient(rgba(13,11,20,.06) 1.1px,transparent 1.3px)", backgroundSize:"9px 9px",
          borderBottom:`2.5px solid ${INK}`, padding:"max(12px,env(safe-area-inset-top)) 14px 11px"}}>
          <Watcher size={40}/>
          <div style={{flex:1, minWidth:0}}>
            <div style={{font:"400 22px/1.05 'Anton','Bricolage Grotesque',sans-serif"}}>{_t(lang,"Ta semaine","Your week","Tu semana")}</div>
            <div style={{font:"500 11px/1.2 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginTop:2}}>
              {isPremium?_t(lang,"Mesuré au satellite à J0, tendance jusqu'à J+3, incertain au-delà.","Satellite-measured at D0, trend to D+3, uncertain beyond.","Medido por satélite en D0, tendencia hasta D+3, incierto más allá."):_t(lang,"Mesuré au satellite à J0 et J+1 · J+2 et au-delà avec Le Veilleur.","Satellite-measured at D0 and D+1 · D+2 and beyond with the Watcher.","Medido por satélite en D0 y D+1 · D+2 en adelante con el Vigía.")}{fresh?` · ${fresh}`:""}
            </div>
          </div>
          <button ref={closeRef} className="wk-close" onClick={()=>onClose&&onClose()} aria-label={_t(lang,"Fermer","Close","Cerrar")}
            style={{flexShrink:0, width:44, height:44, borderRadius:999, border:`2.5px solid ${INK}`, background:GOLD, color:INK, font:"800 17px/1 system-ui", cursor:"pointer", boxShadow:`2px 2px 0 ${INK}`}}>✕</button>
        </div>

        <div style={{padding:"13px", display:"flex", flexDirection:"column", gap:11}}>

          {/* BLOC 1 — LE COUP SÛR (hero) */}
          {hero && (
            <button className="wk-card" onClick={()=>hero.safe&&pickBeach(hero.safe)} disabled={!hero.safe}
              style={{...card, textAlign:"left", width:"100%", cursor:hero.safe?"pointer":"default", background:"linear-gradient(135deg,#fff6d8,#fdf6e3 60%)", outline:`2px solid ${GOLD}`, outlineOffset:-6}}>
              {hero.calm ? (
                <>
                  <div style={{font:"400 18px/1.05 'Anton',sans-serif"}}>🌴 {_t(lang,"Toute ta semaine au vert","Your whole week is green","Toda tu semana en verde")}</div>
                  <div style={{font:"500 12px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginTop:5}}>{_t(lang,"On surveille la mer pour toi — alerte à la seconde où ça bascule.","We watch the sea for you — alerted the second it shifts.","Vigilamos el mar por ti — aviso en cuanto cambie.")}</div>
                  {calmProof && (
                    <div style={{font:"600 10.5px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color:"#3a3548", marginTop:8, paddingTop:8, borderTop:`1.5px dashed rgba(13,11,20,.22)`}}>{_t(lang,
                      `En saison calme, ${calmProof.pct}% de nos « mer propre » se sont vérifiées (${calmProof.n.toLocaleString("fr-FR")} cas). Les rares alertes, on les donne à faible confiance — on ne crie pas au loup. 76-79% tous régimes confondus, détail sur /fiabilite/.`,
                      `In calm season, ${calmProof.pct}% of our “clean water” calls held up (${calmProof.n.toLocaleString("en-US")} cases). The rare alerts we give low-confidence — we don't cry wolf. 76-79% across all regimes, details on /reliability/.`,
                      `En temporada calma, ${calmProof.pct}% de nuestros “agua limpia” se cumplieron (${calmProof.n.toLocaleString("es-ES")} casos). Las raras alertas las damos con baja confianza — no gritamos lobo. 76-79% en todos los regímenes, detalle en /fiabilidad/.`)}</div>
                  )}
                </>
              ) : hero.safe ? (
                <>
                  <div style={{font:"800 11px/1 'Bricolage Grotesque',system-ui,sans-serif", color:"#0a7d33", letterSpacing:".04em", textTransform:"uppercase"}}>{_t(lang,"Ton coup sûr","Your safe bet","Tu apuesta segura")}</div>
                  <div style={{font:"400 22px/1.05 'Anton',sans-serif", marginTop:4}}>{hero.safe.name}</div>
                  <div style={{font:"700 12px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginTop:4}}>
                    {_t(lang,`Propre ${hero.confirmed}/${hero.N} jours confirmés`,`Clean ${hero.confirmed}/${hero.N} days confirmed`,`Limpia ${hero.confirmed}/${hero.N} días confirmados`)}{hero.trend>0?_t(lang,` (+${hero.trend} en tendance)`,` (+${hero.trend} trend)`,` (+${hero.trend} tendencia)`):""}
                    {hero.bestN>0 && ` · ${hero.bestIsHorizon?_t(lang,"fenêtre la plus favorable","most favourable window","ventana más favorable"):_t(lang,"meilleur jour","best day","mejor día")} ${ti(lang,DAY_LBL[hero.bestDay]||DAY_LBL[0])}`}
                  </div>
                </>
              ) : (
                <>
                  <div style={{font:"400 18px/1.05 'Anton',sans-serif"}}>{_t(lang,"Pas de valeur sûre cette semaine","No safe bet this week","Sin apuesta segura esta semana")}</div>
                  <div style={{font:"600 12px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginTop:5}}>{_t(lang,`Vise plutôt ${ti(lang,DAY_LBL[hero.bestDay]||DAY_LBL[0])} — la fenêtre la plus propre.`,`Aim for ${ti(lang,DAY_LBL[hero.bestDay]||DAY_LBL[0])} — the cleanest window.`,`Apunta a ${ti(lang,DAY_LBL[hero.bestDay]||DAY_LBL[0])} — la ventana más limpia.`)}</div>
                </>
              )}
            </button>
          )}

          {/* BLOC 2 — OÙ ALLER (jour actif) */}
          <div style={card}>
            <div style={{display:"flex", alignItems:"baseline", justifyContent:"space-between", gap:8, marginBottom:9}}>
              <span style={h2}>{_t(lang,"Où aller","Where to go","Adónde ir")}</span>
              <span style={{font:"700 11px/1 'Bricolage Grotesque',system-ui,sans-serif", color:"#6b6478"}}>{ti(lang,DAY_LBL[activeDay])}{activeLocked?` · ${_t(lang,"verrouillé","locked","bloqueado")}`:activeIsHorizon?` · ${_t(lang,"horizon incertain","uncertain horizon","horizonte incierto")}`:""}</span>
            </div>
            {activeLocked ? (
              <div data-testid="wk-day-locked" style={{display:"flex", alignItems:"center", gap:10, background:"#f4efe2", border:`2px dashed ${INK}`, borderRadius:10, padding:"10px 11px"}}>
                <span aria-hidden="true" style={{flexShrink:0, display:"inline-flex"}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span>
                <span style={{flex:1, minWidth:0}}>
                  <span style={{display:"block", font:"800 12.5px/1.2 'Bricolage Grotesque',system-ui,sans-serif"}}>{_t(lang,"Prévision détaillée J+2 à J+5","Detailed forecast D+2 to D+5","Pronóstico detallado D+2 a D+5")} · <span style={{color:"#9a5a00"}}>{_t(lang,"Le Veilleur","The Watcher","El Vigía")}</span></span>
                  <span style={{display:"block", font:"600 10.5px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginTop:3}}>{_t(lang,"La vraie série plage par plage, et l'alerte la veille d'une bascule.","The real beach-by-beach series, and an alert the day before a flip.","La serie real playa por playa, y el aviso la víspera de un cambio.")}</span>
                </span>
              </div>
            ) : goTo.length>0 ? (
              <div style={{display:"flex", flexDirection:"column", gap:7}}>
                {activeIsHorizon && <div style={{font:"600 10.5px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:"#9a5a00", marginBottom:2}}>{_t(lang,"Au-delà de J+3 : des pistes à reconfirmer, pas une destination sûre.","Beyond D+3: leads to reconfirm, not a sure bet.","Más allá de D+3: pistas por reconfirmar, no un destino seguro.")}</div>}
                {goTo.map(b=>(
                  <button key={b.id} className="wk-item" onClick={()=>!activeIsHorizon&&pickBeach(b)} disabled={activeIsHorizon}
                    style={{display:"flex", alignItems:"center", gap:9, textAlign:"left", width:"100%", minHeight:44,
                      background: activeIsHorizon?"#f4efe2":"#fffbf0", border:`2px solid ${INK}`, borderRadius:10, padding:"7px 10px",
                      cursor:activeIsHorizon?"default":"pointer", opacity:activeIsHorizon?.8:1}}>
                    <span style={{width:11, height:11, borderRadius:"50%", background:STATUS_C.clean, border:`1.5px solid ${INK}`, flexShrink:0}}/>
                    <span style={{flex:1, minWidth:0}}>
                      <span style={{font:"800 13.5px/1.1 'Bricolage Grotesque',system-ui,sans-serif", display:"block", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis"}}>{b.name}</span>
                      {b.commune && <span style={{font:"600 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif", color:"#6b6478"}}>{b.commune}</span>}
                    </span>
                    {!activeIsHorizon && <span aria-hidden="true" style={{font:"800 14px/1 'Bricolage Grotesque',system-ui,sans-serif", color:INK}}>›</span>}
                  </button>
                ))}
              </div>
            ) : (
              <div style={{font:"600 12px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458"}}>
                {(hero&&hero.bestN>0&&!hero.bestIsHorizon)
                  ? _t(lang,`Rien de propre ${ti(lang,DAY_LBL[activeDay])}. Vise ${ti(lang,DAY_LBL[hero.bestDay])} →`,`Nothing clean ${ti(lang,DAY_LBL[activeDay])}. Aim for ${ti(lang,DAY_LBL[hero.bestDay])} →`,`Nada limpio ${ti(lang,DAY_LBL[activeDay])}. Apunta a ${ti(lang,DAY_LBL[hero.bestDay])} →`)
                  : _t(lang,"Rien de propre confirmé ce jour-là.","Nothing clean confirmed that day.","Nada limpio confirmado ese día.")}
              </div>
            )}
          </div>

          {/* BLOC 3 — RUBAN 6 JOURS (tap re-cale BLOC 2 ; clavier ←/→ ; voir sur la carte) */}
          <div style={card} role="group" aria-label={_t(lang,"Choisir le jour","Choose the day","Elegir el día")}>
            <div style={{...h2, marginBottom:10}}>{_t(lang,"La semaine d'un coup d'œil","The week at a glance","La semana de un vistazo")}</div>
            <div style={{display:"flex", alignItems:"flex-end", justifyContent:"space-between", gap:3}}
              onKeyDown={(e)=>{ if(e.key==="ArrowRight"){e.preventDefault();setActiveDay(d=>Math.min(5,d+1))} else if(e.key==="ArrowLeft"){e.preventDefault();setActiveDay(d=>Math.max(0,d-1))} }}>
              {strip.map(w=>{const locked=!isPremium&&w.d>effRel;return(
                <button key={w.d} className="wk-chip" onClick={()=>setActiveDay(w.d)} aria-pressed={activeDay===w.d}
                  aria-label={locked?`${ti(lang,DAY_LBL[w.d])} · ${_t(lang,"prévision verrouillée","forecast locked","pronóstico bloqueado")} · ${_t(lang,"Le Veilleur","The Watcher","El Vigía")}`:`${ti(lang,DAY_LBL[w.d])} · ${w.known?w.clean+" "+_t(lang,"propres","clean","limpias"):_t(lang,"inconnu","unknown","desconocido")} · ${w.tier==="high"?_t(lang,"confiance forte","strong confidence","confianza alta"):w.tier==="med"?_t(lang,"tendance","trend","tendencia"):_t(lang,"horizon incertain","uncertain horizon","horizonte incierto")}`}
                  style={{flex:1, minHeight:44, display:"flex", flexDirection:"column", alignItems:"center", gap:5, background:"none", border:"none", cursor:"pointer", padding:"2px 0"}}>
                  <span style={{font:"800 11px/1 'Bricolage Grotesque',system-ui,sans-serif"}}>{(locked||!w.known)?"—":w.clean}</span>
                  <span style={{width:"80%", height:locked?8:Math.max(8, Math.round(40*(w.known?w.clean:0)/maxClean)),
                    background:w.known&&!locked?"#22C55E":"transparent",
                    backgroundImage:w.known&&!locked?"none":"repeating-linear-gradient(45deg,#d2ccbd 0 3px,#efe9da 3px 6px)",
                    border:`${activeDay===w.d?3:2}px ${locked?"dashed":"solid"} ${activeDay===w.d?GOLD:INK}`, borderRadius:5, boxSizing:"border-box",
                    boxShadow:activeDay===w.d?`0 0 0 1.5px ${INK}`:"none"}}/>
                  <span style={{font:"700 11px/1 'Bricolage Grotesque',system-ui,sans-serif", color:activeDay===w.d?INK:"#4a4458"}}>{ti(lang,DAY_LBL[w.d])}</span>
                  {!locked&&<span aria-hidden="true" style={{width:5, height:5, borderRadius:"50%", boxSizing:"border-box",
                    background:w.tier==="high"?INK:"transparent",
                    backgroundImage:w.tier==="med"?`linear-gradient(90deg,${INK} 0 50%,transparent 50%)`:"none",
                    border:w.tier==="low"?`1px dotted ${INK}`:w.tier==="med"?`1px solid ${INK}`:"none"}}/>}
                </button>)})}
            </div>
            <div style={{display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, marginTop:9}}>
              <span style={{font:"600 10.5px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458"}}>{_t(lang,"plein = mesuré · demi = tendance · pointillé = horizon","filled = measured · half = trend · dotted = horizon","lleno = medido · medio = tendencia · punteado = horizonte")}{isPremium?"":_t(lang," · hachuré = Le Veilleur"," · hatched = the Watcher"," · rallado = el Vigía")}</span>
              <button className="wk-gold" onClick={()=>seeOnMap(activeDay)} style={{flexShrink:0, font:"800 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif", color:INK, background:GOLD, border:`2px solid ${INK}`, borderRadius:999, padding:"6px 10px", cursor:"pointer", minHeight:36, boxShadow:`2px 2px 0 ${INK}`}}>{_t(lang,"Voir sur la carte","See on map","Ver en el mapa")}</button>
            </div>
          </div>

          {/* BLOC 4 — OÙ NE PAS ALLER + Plan B */}
          {avoidList.length>0 && (
            <div style={{...card, background:"#fff3e0"}}>
              <div style={{...h2, marginBottom:9}}>{_t(lang,"À surveiller · ton plan B","Keep an eye · your plan B","A vigilar · tu plan B")}</div>
              <div style={{display:"flex", flexDirection:"column", gap:8}}>
                {avoidList.map(({b,flip,actionable,alt})=>(
                  <div key={b.id} style={{background:"#fffaf3", border:`2px solid ${INK}`, borderRadius:10, padding:"8px 10px"}}>
                    <div style={{display:"flex", alignItems:"center", gap:9}}>
                      <span style={{width:11, height:11, borderRadius:"50%", background:STATUS_C.avoid, border:`1.5px solid ${INK}`, flexShrink:0}}/>
                      <span style={{flex:1, minWidth:0, font:"800 13px/1.1 'Bricolage Grotesque',system-ui,sans-serif", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis"}}>{b.name}</span>
                      <span style={{font:"800 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif", color:actionable?"#b5341a":"#6b6478", whiteSpace:"nowrap"}}>
                        {actionable
                          ? (flip===0?_t(lang,"à éviter","avoid","evitar"):`${_t(lang,"bascule","flips","cambia")} ${ti(lang,DAY_LBL[flip])}${b.drift==="up"?" ↗":b.drift==="down"?" ↘":""}`)
                          : _t(lang,"à surveiller","watch","a vigilar")}
                      </span>
                    </div>
                    {actionable && alt ? (
                      <button className="wk-planb" onClick={()=>pickBeach(alt.beach)} style={{marginTop:7, display:"flex", alignItems:"center", gap:6, textAlign:"left", width:"100%", minHeight:40,
                        background:"#0f5132", color:"#eafaf0", border:`2px solid ${INK}`, borderRadius:999, padding:"6px 10px", cursor:"pointer",
                        font:"800 11px/1.15 'Bricolage Grotesque',system-ui,sans-serif", boxShadow:`2px 2px 0 ${INK}`}}>
                        <span aria-hidden="true" style={{fontSize:13}}>→</span>
                        <span>{_t(lang,`Vise plutôt ${alt.beach.name} · ${alt.km<1?"< 1":Math.round(alt.km)} km, c'est propre`,`Aim for ${alt.beach.name} instead · ${alt.km<1?"< 1":Math.round(alt.km)} km, it's clean`,`Mejor ${alt.beach.name} · ${alt.km<1?"< 1":Math.round(alt.km)} km, está limpia`)}</span>
                      </button>
                    ) : !actionable ? (
                      <div style={{marginTop:5, font:"600 10.5px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:"#6b6478"}}>{_t(lang,"Faible certitude à cet horizon — on garde l'œil et on te préviendra.","Low certainty at this range — we keep watch and will warn you.","Baja certeza a este horizonte — seguimos vigilando y te avisaremos.")}</div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* État calme : pas de trou silencieux — on rassure (s'enchaîne avec la proactivité). */}
          {avoidList.length===0 && (
            <div style={{...card, background:"#eafaf1"}}>
              <div style={{font:"800 12.5px/1.3 'Bricolage Grotesque',system-ui,sans-serif", color:"#0a7d33"}}>✓ {_t(lang,"Aucune plage à éviter cette semaine","No beach to avoid this week","Ninguna playa a evitar esta semana")}</div>
              <div style={{font:"500 11px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginTop:4}}>{_t(lang,"On garde l'œil ouvert — tu seras prévenu le matin où ça bascule.","We keep watch — you'll be warned the morning it shifts.","Seguimos vigilando — te avisaremos la mañana en que cambie.")}</div>
            </div>
          )}

          {/* PORTE PREMIUM (sobre) — « Le Veilleur personnel » : convertit la promesse d'alerte
              déjà présente dans le hub en une action. Positif (statut, pas déblocage négatif),
              une seule porte (openPremium), caché aux abonnés, rollback ?whcta=0. */}
          {showWhCta && (
            <button className="wk-card" onClick={goPremium}
              style={{...card, textAlign:"left", width:"100%", cursor:"pointer", display:"flex", alignItems:"center", gap:11,
                background:"linear-gradient(135deg,#fff6d8,#fdf6e3 60%)", outline:`2px solid ${GOLD}`, outlineOffset:-6}}>
              <Watcher size={40}/>
              <span style={{flex:1, minWidth:0}}>
                <span style={{display:"block", font:"400 16px/1.05 'Anton','Bricolage Grotesque',sans-serif"}}>{_t(lang,"Ton Veilleur personnel","Your personal Watcher","Tu Vigía personal")}</span>
                <span style={{display:"block", font:"600 11.5px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginTop:4}}>{_t(lang,
                  "Sois prévenu la veille du jour où ta plage bascule — deviens celui qui ne se trompe jamais de crique.",
                  "Get warned the day before your beach turns — be the one who never picks the wrong cove.",
                  "Recibe el aviso la víspera del día en que tu playa cambia — sé quien nunca se equivoca de cala.")}</span>
                {/* PRIX ANNONCÉ AVANT LE CLIC (V-01, REV-3) : sobre, DANS le bouton →
                    dans le NOM ACCESSIBLE du CTA (lecteur d'écran inclus). Dérivé de
                    src/lib/pricing.js (jamais un montant figé). Verrou :
                    tests/unit/weekhub-premium-price.test.cjs. */}
                <span data-testid="wk-premium-price" style={{display:"block", font:"700 12px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color:"#3a3548", marginTop:7}}>
                  {_t(lang,`À partir de ${priceFrom} · paiement unique, sans abonnement`,`From ${priceFrom} · one-time payment, no subscription`,`Desde ${priceFrom} · pago único, sin suscripción`)}
                </span>
                <span style={{display:"inline-block", marginTop:8, font:"800 11.5px/1 'Bricolage Grotesque',system-ui,sans-serif", color:INK, background:GOLD, border:`2px solid ${INK}`, borderRadius:999, padding:"7px 12px", boxShadow:`2px 2px 0 ${INK}`}}>{_t(lang,"Activer mon alerte","Turn on my alert","Activar mi aviso")} →</span>
              </span>
            </button>
          )}

          {/* SÉPARATEUR HONNÊTETÉ (sobre) */}
          {!seasonOff && (
            <div style={{display:"flex", flexDirection:"column", gap:6, padding:"4px 2px"}}>
              <div style={{borderTop:`1.5px dashed ${INK}`, opacity:.45}}/>
              <div style={{font:"600 11px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color:"#3a3548", textAlign:"center"}}>{_t(lang,"Au-delà de 7 jours, on ne prédit plus le jour — ce serait te mentir.","Beyond 7 days we don't predict the day — that would be lying.","Más allá de 7 días no predecimos el día — sería mentirte.")}</div>
            </div>
          )}

          {/* BLOC 5 — RÉSERVER PLUS TARD (planner saisonnier). Au-delà de 7 j on ne prédit pas
              le jour ; on donne la TENDANCE saisonnière SOURCÉE (season-climatology) pour choisir
              SA période — « quand est le bon moment ». Zéro prévision datée, zéro chiffre inventé. */}
          {!seasonOff && (
            <div style={{...card, background:"#fff8e8"}}>
              <div style={{...h2, marginBottom:6}}>{_t(lang,"Tu réserves pour plus tard ?","Booking for later?","¿Reservas para más adelante?")}</div>
              <div style={{font:"600 11px/1.4 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginBottom:9}}>{monthFirst
                ? _t(lang,"Tape ton mois de voyage, même dans plusieurs mois : on te dit si la période est historiquement calme ou chargée — pour réserver au bon moment.","Tap your travel month, even months out: we tell you whether that time of year is historically calm or busy — so you book at the right moment.","Toca tu mes de viaje, aunque sea dentro de meses: te decimos si esa época es históricamente tranquila o cargada — para reservar en el momento justo.")
                : _t(lang,"Choisis ta date, même dans plusieurs mois : on te dit si la période est historiquement calme ou chargée — pour réserver au bon moment.","Pick your date, even months out: we tell you whether that time of year is historically calm or busy — so you book at the right moment.","Elige tu fecha, aunque sea dentro de meses: te decimos si esa época es históricamente tranquila o cargada — para reservar en el momento justo.")}</div>
              {coastStab && (coastStab.eastFlips!==coastStab.westFlips) && (
                <div style={{font:"600 12px/1.4 'Bricolage Grotesque',system-ui,sans-serif", color:"#4a4458", marginBottom:9}}>
                  {(()=>{ const stableEast=coastStab.eastFlips<coastStab.westFlips
                    return _t(lang,
                      `Lecture de tendance (sur la fenêtre mesurée, pas ta date) : la côte ${stableEast?"au vent":"sous le vent"} tient mieux (${Math.min(coastStab.eastFlips,coastStab.westFlips)} bascule vs ${Math.max(coastStab.eastFlips,coastStab.westFlips)}). Si tu réserves, vise ce côté.`,
                      `Trend reading (over the measured window, not your date): the ${stableEast?"windward":"leeward"} coast holds better (${Math.min(coastStab.eastFlips,coastStab.westFlips)} flip vs ${Math.max(coastStab.eastFlips,coastStab.westFlips)}). If you book, aim that side.`,
                      `Lectura de tendencia (sobre la ventana medida, no tu fecha): la costa ${stableEast?"de barlovento":"de sotavento"} aguanta mejor (${Math.min(coastStab.eastFlips,coastStab.westFlips)} vs ${Math.max(coastStab.eastFlips,coastStab.westFlips)}). Si reservas, apunta a ese lado.`)
                  })()}
                </div>
              )}
              {/* Branche historique (?plmois=0 ou pas de data saison) : input date primaire. */}
              {!monthFirst && planDateField}

              {/* Sélecteur MOIS-FIRST (panel 2026-07-02) : 12 mois à venir tappables (≥44px),
                  phase par mois, réponse immédiate au tap. Rollback ?plmois=0. Rendu
                  « ligne claire » (jury 2026-07-02) : chaque cellule dessine l'état de mer
                  du mois (forme = phase, fond pastel) — rollback ?svgmois=0 → chips plates. */}
              {monthFirst && (
                <>
                  <div role="group" aria-label={_t(lang,"Choisir ton mois de voyage","Choose your travel month","Elegir tu mes de viaje")}
                    style={{display:"grid", gridTemplateColumns:"repeat(6,1fr)", gap:4}}>
                    {seasonStrip.map(m=>{
                      const phLbl=(PHASE_META[m.phase]||PHASE_META["hors-saison"]).lbl
                      return (
                      <button key={m.idx} type="button" className="wk-chip wk-mois" aria-pressed={m.chosen} onClick={()=>pickMonth(m.idx)}
                        aria-label={`${monthName(m.idx,lang)} · ${_t(lang,phLbl[0],phLbl[1],phLbl[2])}`}
                        style={{minHeight:svgMois?56:48, borderRadius:8, boxSizing:"border-box", cursor:"pointer", padding:0, overflow:"hidden",
                          "--wkm":svgMois?(PHASE_PASTEL[m.phase]||PHASE_PASTEL["hors-saison"]):(PHASE_META[m.phase]||PHASE_META["hors-saison"]).c,
                          background:svgMois?(PHASE_PASTEL[m.phase]||PHASE_PASTEL["hors-saison"]):(PHASE_META[m.phase]||PHASE_META["hors-saison"]).c,
                          border:m.chosen?`2.5px solid ${INK}`:"1.5px solid rgba(13,11,20,.35)",
                          boxShadow:m.chosen?`0 0 0 2px ${GOLD}`:"none",
                          display:svgMois?"flex":undefined, flexDirection:svgMois?"column":undefined, justifyContent:svgMois?"space-between":undefined,
                          font:`${m.chosen?"800":"700"} 11.5px/1 'Bricolage Grotesque',system-ui,sans-serif`, color:INK}}>
                        {svgMois?<>
                          <span style={{display:"block", padding:"5px 0 2px"}}>{m.label}</span>
                          <MonthCell phase={m.phase}/>
                        </>:m.label}
                      </button>
                    )})}
                  </div>
                  {phaseLegend}
                  {seasonDisclaimer}
                </>
              )}

              {/* Réponse SAISONNIÈRE pour la date choisie (le « quand ») */}
              {seasonForDate && (
                <div style={{marginTop:9, padding:"9px 11px", borderRadius:10, border:`2px solid ${INK}`,
                  background: seasonForDate.isCalm?"#eafaf1":seasonForDate.phase==="pleine-saison"?"#fdeee7":"#fdf6e3"}}>
                  <div style={{font:"800 12px/1.4 'Bricolage Grotesque',system-ui,sans-serif", color:INK}}>
                    {(()=>{ const cn=seasonForDate.calmNames.join(", "), M=seasonForDate.mName
                      if(seasonForDate.phase==="pleine-saison") return "⚠️ "+_t(lang,
                        `${M} tombe en pleine saison sargasses par ici : historiquement, c'est là que les afflux aux côtes sont les plus fréquents.${cn?` Si tu peux choisir ta période, les mois les plus calmes sont ${cn}.`:""}`,
                        `${M} falls in peak sargassum season here: historically when coastal arrivals are most frequent.${cn?` If you can pick your dates, the calmest months are ${cn}.`:""}`,
                        `${M} cae en plena temporada de sargazo aquí: históricamente cuando las llegadas a la costa son más frecuentes.${cn?` Si puedes elegir, los meses más tranquilos son ${cn}.`:""}`)
                      if(seasonForDate.phase==="approche-saison") return _t(lang,
                        `${M} est une épaule de saison : ça peut commencer à bouger, sans la pression du pic.${cn?` Les mois les plus calmes : ${cn}.`:""}`,
                        `${M} is a shoulder month: things may start to move, without the peak's pressure.${cn?` Calmest months: ${cn}.`:""}`,
                        `${M} es un mes de transición: puede empezar a moverse, sin la presión del pico.${cn?` Meses más tranquilos: ${cn}.`:""}`)
                      return "✓ "+_t(lang,
                        `Bon créneau : ${M} est hors saison sargasses par ici — historiquement, les afflux aux côtes y sont rares.`,
                        `Good window: ${M} is out of sargassum season here — historically, coastal arrivals are rare then.`,
                        `Buena ventana: ${M} está fuera de temporada de sargazo aquí — históricamente, las llegadas a la costa son raras entonces.`)
                    })()}
                  </div>
                  {/* Bonus si historique OBSERVÉ dispo pour ce mois (sinon on ne fabrique rien) */}
                  {planEstimate && !planEstimate.none && (
                    <div style={{font:"600 10.5px/1.4 'Bricolage Grotesque',system-ui,sans-serif", color:"#3a3548", marginTop:7, paddingTop:7, borderTop:`1.5px dashed rgba(13,11,20,.22)`}}>
                      {_t(lang,
                        `Observé en ${planEstimate.monthName}${planEstimate.atl?` — côte au vent : ${planEstimate.atl.clean_rate}% de jours propres (${planEstimate.atl.n_samples} relevés)`:""}${planEstimate.shel?` · côte abritée : ${planEstimate.shel.clean_rate}%`:""}.`,
                        `Observed in ${planEstimate.monthName}${planEstimate.atl?` — windward coast: ${planEstimate.atl.clean_rate}% clean days (${planEstimate.atl.n_samples} records)`:""}${planEstimate.shel?` · sheltered coast: ${planEstimate.shel.clean_rate}%`:""}.`,
                        `Observado en ${planEstimate.monthName}${planEstimate.atl?` — costa de barlovento: ${planEstimate.atl.clean_rate}% días limpios (${planEstimate.atl.n_samples} registros)`:""}${planEstimate.shel?` · costa abrigada: ${planEstimate.shel.clean_rate}%`:""}.`)}
                    </div>
                  )}
                </div>
              )}

              {/* MOIS-FIRST : le jour exact reste disponible en divulgation progressive — le
                  message J-7 + l'optin planner n'ont de sens que sur un VRAI jour saisi. */}
              {monthFirst && planMonth!=null && !(showExactDate||planDate) && (
                <button type="button" className="wk-link" onClick={()=>setShowExactDate(true)}
                  style={{marginTop:9, width:"100%", minHeight:44, textAlign:"left", background:"none", border:"none", padding:"6px 2px", cursor:"pointer",
                    font:"700 11.5px/1.4 'Bricolage Grotesque',system-ui,sans-serif", color:INK, textDecoration:"underline"}}>
                  {_t(lang,"Tu connais ton jour d'arrivée ? Précise-le — ton verdict fiable s'ouvre 7 jours avant.","Know your arrival day? Set it — your reliable verdict opens 7 days before.","¿Sabes tu día de llegada? Indícalo — tu veredicto fiable se abre 7 días antes.")}
                </button>
              )}
              {monthFirst && planMonth!=null && (showExactDate||planDate) && (
                <div style={{marginTop:9}}>{planDateField}</div>
              )}

              {/* Calendrier 12 mois décoratif — branche historique uniquement (?plmois=0). */}
              {!monthFirst && seasonStrip && (
                <div style={{marginTop:10}}>
                  <div style={{display:"flex", gap:3, alignItems:"flex-end"}}>
                    {seasonStrip.map(m=>(
                      <div key={m.idx} style={{flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:3}}>
                        <span style={{width:"100%", height:14, borderRadius:4, boxSizing:"border-box",
                          background:(PHASE_META[m.phase]||PHASE_META["hors-saison"]).c,
                          border: m.chosen?`2.5px solid ${INK}`:`1px solid rgba(13,11,20,.3)`,
                          boxShadow: m.chosen?`0 0 0 1.5px ${GOLD}`:"none"}}/>
                        <span style={{font:`${m.chosen?"800":"600"} 10.5px/1 'Bricolage Grotesque',system-ui,sans-serif`, color:m.chosen?INK:"#6b6478"}}>{m.label}</span>
                      </div>
                    ))}
                  </div>
                  {phaseLegend}
                  {seasonDisclaimer}
                </div>
              )}

              {/* Le jour EXACT reste gaté à J-7 : on dit quand la fenêtre fiable s'ouvre */}
              {planMsg && <div style={{font:"600 10.5px/1.35 'Bricolage Grotesque',system-ui,sans-serif", color:"#3a3548", marginTop:9, paddingTop:8, borderTop:`1.5px dashed rgba(13,11,20,.22)`}}>{planMsg}</div>}
            </div>
          )}

          {/* PIED honnêteté */}
          <div style={{textAlign:"center", padding:"2px 4px 0"}}>
            <a href="/fiabilite/" style={{font:"800 11.5px/1 'Bricolage Grotesque',system-ui,sans-serif", color:INK, textDecoration:"underline"}}>{_t(lang,"Va voir ce qu'on vaut vraiment →","See what we're really worth →","Mira lo que valemos de verdad →")}</a>
            <div style={{font:"600 10.5px/1.4 'Bricolage Grotesque',system-ui,sans-serif", color:"#3a3548", marginTop:6}}>{_t(lang,"76 à 79 % de justesse selon la saison · confiance forte J0-J3, indicative au-delà.","76-79% accuracy by season · strong confidence D0-D3, indicative beyond.","76-79 % de acierto según temporada · confianza alta D0-D3, indicativa más allá.")}</div>
          </div>

        </div>
      </div>
    </div>
  )
}
