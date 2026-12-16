/* loadPayPalSdk — charge le SDK PayPal (bouton abo, vault + intent=subscription)
 * à la demande (lazy). Extrait de Sargasses_PROD.jsx pour le lazy-loading des
 * providers de paiement dans PremiumModal (P1 : réduire le chunk critique du
 * paywall). Le client-id détermine l'environnement (sandbox vs live).
 * Cache au niveau du module pour éviter les rechargements. */
let _ppSdkPromise=null
export function loadPayPalSdk(clientId){
  if(typeof window!=="undefined"&&window.paypal)return Promise.resolve()
  if(_ppSdkPromise)return _ppSdkPromise
  _ppSdkPromise=new Promise((res,rej)=>{
    const sc=document.createElement("script")
    // intent=subscription : PAS de &currency (défini par le plan) — l'ajouter peut casser le bouton d'abo.
    sc.src="https://www.paypal.com/sdk/js?client-id="+encodeURIComponent(clientId)+"&vault=true&intent=subscription&components=buttons"
    sc.onload=res
    sc.onerror=(e)=>{_ppSdkPromise=null;rej(e)}
    document.head.appendChild(sc)
  })
  return _ppSdkPromise
}
