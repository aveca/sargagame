/* PayErrorModal — présentationnelle : alerte d'erreur de paiement + bouton Réessayer.
   Extrait de PremiumModal.jsx (TASK-P2-001). Aucun changement de logique de paiement.
   Rollback : ?flag=0 (géré par l'appelant dans PremiumModal). */
import React from "react"
import * as SG from "../Sargasses_PROD.jsx"
const { _t } = SG

export function PayErrorModal({ lang = "fr", payError = "", onRetry }) {
  if (!payError) return null
  return (
    <>
      <div role="alert" style={{display:"flex",alignItems:"flex-start",gap:9,marginTop:12,padding:"11px 13px",borderRadius:12,background:"rgba(232,82,42,.12)",borderLeft:"4px solid #E8522A"}}>
        <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" style={{flexShrink:0,marginTop:1,color:"#F4845F"}}>
          <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        </svg>
        <div style={{color:"#FFD9CC",fontSize:15,lineHeight:1.4,fontWeight:600}}>{payError}</div>
      </div>
      <button onClick={()=>onRetry&&onRetry()} style={{background:"none",border:"1px solid rgba(255,255,255,.25)",borderRadius:12,color:"rgba(255,255,255,.8)",fontSize:12.5,fontWeight:600,padding:"11px 14px",minHeight:44,width:"100%",cursor:"pointer",fontFamily:"inherit",marginTop:14}}>
        {_t(lang,"↻ Réessayer le paiement sécurisé","↻ Retry secure checkout","↻ Reintentar el pago seguro")}
      </button>
    </>
  )
}
