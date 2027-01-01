/*
 * first-verdict.js — événement `sg_first_verdict_view` (mission A2, « premier
 * aha moment ») : la TOUTE PREMIÈRE fois qu'un utilisateur voit un verdict de
 * plage réel (clean/moderate/avoid) dans une fiche détail.
 *
 * Règles (contrat mission) :
 *  - UNE SEULE FOIS par navigateur : flag localStorage `sg_first_verdict_fired`.
 *  - Reset QA : `?reset_analytics=1` efface le flag (refire à la prochaine vue).
 *  - Payload : { beach_id, island, status, source, ts } — status ∈ clean|moderate|avoid.
 *  - Le `track()` existant reste le seul pipeline (GA4 + file critique + Supabase
 *    via SG_FUNNEL_EVENTS) — aucun nouveau pipeline inventé ici.
 *
 * Module sans dépendance React ni import circulaire : Sargasses_PROD.jsx et
 * ChasseHome.jsx (lazy) l'importent tous les deux.
 */
const FIRST_VERDICT_KEY="sg_first_verdict_fired"
const VERDICT_STATUSES=new Set(["clean","moderate","avoid"])
let memFired=false

function store(){try{return globalThis.localStorage||null}catch(_){return null}}
function search(){try{return (globalThis.window&&window.location&&window.location.search)||(globalThis.location&&globalThis.location.search)||""}catch(_){return ""}}

export function isAnalyticsResetRequested(){return /[?&]reset_analytics=1(?:&|$)/.test(search())}

export function trackFirstVerdictView(trackFn,beach,source){
  try{
    if(typeof trackFn!=="function"||!beach||!beach.id)return false
    if(!VERDICT_STATUSES.has(beach.status))return false
    if(memFired)return false
    const ls=store()
    let already=false
    try{already=!!(ls&&ls.getItem(FIRST_VERDICT_KEY))}catch(_){}
    if(already&&!isAnalyticsResetRequested())return false
    if(isAnalyticsResetRequested()){try{ls&&ls.removeItem(FIRST_VERDICT_KEY)}catch(_){}}
    trackFn("sg_first_verdict_view",{
      beach_id:beach.id,
      island:beach.island??null,
      status:beach.status,
      source:source||null,
      ts:Date.now(),
    })
    memFired=true
    try{ls&&ls.setItem(FIRST_VERDICT_KEY,"1")}catch(_){}
    return true
  }catch(_){return false}
}
