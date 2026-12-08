/* CompareTable / CompareRow — comparatif honnête Gratuit vs Premium.
   Extrait de PremiumModal.jsx (TASK-P2-001). Présentationnel uniquement. */
import React from "react"
import * as SG from "../Sargasses_PROD.jsx"
const { _t } = SG

export const CompareRow = ({ label, free, pro, ink }) => (
  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",padding:"7px 4px",borderBottom:`1px solid ${ink?"rgba(13,11,20,.10)":"rgba(255,255,255,.05)"}`,color:ink?"rgba(13,11,20,.85)":"rgba(255,255,255,.85)"}}>
    <div style={{padding:"0 4px",fontSize:11,fontWeight:600,color:ink?"rgba(13,11,20,.6)":"rgba(255,255,255,.5)"}}>{label}</div>
    <div style={{padding:"0 4px",fontSize:11,textAlign:"center"}}>{free?"✓":"✗"}</div>
    <div style={{padding:"0 4px",fontSize:11,textAlign:"center",color:ink?"#0d0b14":"#fff",fontWeight:600}}>{pro?"✓":"✗"}</div>
  </div>
)

export const CompareTable = ({ lang, ink }) => (
  <div style={{marginTop:12,fontSize:11.5,color:ink?"rgba(13,11,20,.75)":"rgba(234,247,244,.72)",border:`1px solid ${ink?"rgba(13,11,20,.18)":"rgba(255,255,255,.08)"}`,borderRadius:10,overflow:"hidden"}}>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",textAlign:"center",background:ink?"rgba(13,11,20,.05)":"rgba(255,255,255,.03)"}}>
      <div style={{padding:"8px 4px",color:ink?"rgba(13,11,20,.4)":"rgba(255,255,255,.4)"}}></div>
      <div style={{padding:"8px 4px",fontWeight:600,color:ink?"#5A3A00":"#FFC72C"}}>{_t(lang,"Gratuit","Free","Gratis")}</div>
      <div style={{padding:"8px 4px",fontWeight:600,color:ink?"#0d0b14":"#fff"}}>{_t(lang,"Premium","Premium","Premium")}</div>
    </div>
    <CompareRow ink={ink} label={_t(lang,"Verdict jour","Daily verdict","Veredicto diario")} free={true} pro={true}/>
    <CompareRow ink={ink} label={_t(lang,"Prévision 7 jours","7-day forecast","Pronóstico 7 días")} free={false} pro={true}/>
    <CompareRow ink={ink} label={_t(lang,"Alerte si ta plage bascule","Alert when your beach flips","Alerta si tu playa cambia")} free={true} pro={true}/>
    <CompareRow ink={ink} label={_t(lang,"Détail complet de la plage","Full beach detail","Detalle completo de la playa")} free={false} pro={true}/>
  </div>
)
