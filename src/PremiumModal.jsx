/* PremiumModal — surface de paiement (PASS-ONLY Mollie on-site) + paywalls associés.
 * EXTRAIT de Sargasses_PROD.jsx (perf #173) pour sortir ~215 Ko de JS du chemin
 * critique : ce module est chargé en LAZY (lazyWithRetry) à l'ouverture du paywall.
 * ⚠️ CHEMIN DE L'ARGENT — code déplacé À L'IDENTIQUE. Les helpers/constantes partagés
 * (track, _t, C, T, abVariant, loadMollieJs/Stripe, pricing…) sont importés depuis
 * Sargasses_PROD.jsx via exports nommés (mêmes singletons).
 * 2026-12-08 — PAIEMENT UNIQUE : l'abonnement 4,99 €/49 € est retiré (aucun
 * checkout fonctionnel, diagnostic sargagame-paywall). Seule offre : les passes.
 * 2026-12-26 — WRAPPER MINCE : PremiumModalBody (corps du paywall) est chargé en
 * lazy ; B2BModal est ré-exporté depuis ./B2BModal.jsx. Les sous-chunks
 * (PassStorefront, WorldPaywall, ComicPaywall) sont chargés en lazy par
 * PremiumModalBody — seul le code du variant ouvert est téléchargé. */
import React,{Component,Suspense,lazy} from "react"
import * as SG from "./Sargasses_PROD.jsx"
const { _t } = SG
import { B2BModal } from "./B2BModal.jsx"

// ── PremiumRenderGuard — frontière d'erreur du paywall (à l'identique) ─────────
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

const PremiumModalBody=lazy(()=>import("./PremiumModalBody.jsx"))

function PremiumModal({onClose,lang,source,onActivated,sargData,island,beach,retryCtx}){
  return(
    <PremiumRenderGuard lang={lang} source={source} maxRetries={1}>
      <Suspense fallback={null}>
        <PremiumModalBody onClose={onClose} lang={lang} source={source} onActivated={onActivated} sargData={sargData} island={island} beach={beach} retryCtx={retryCtx}/>
      </Suspense>
    </PremiumRenderGuard>
  )
}

export default PremiumModal
export { B2BModal }
