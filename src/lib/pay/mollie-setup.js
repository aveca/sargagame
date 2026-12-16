/* loadMollieJs — charge js.mollie.com/v1/mollie.js à la demande (lazy).
 * Extrait de Sargasses_PROD.jsx pour le lazy-loading des providers de paiement
 * dans PremiumModal (P1 : réduire le chunk critique du paywall).
 * Cache au niveau du module pour éviter les rechargements. */
let _mollieJsPromise=null
export function loadMollieJs(){
  if(typeof window!=="undefined"&&window.Mollie)return Promise.resolve()
  if(_mollieJsPromise)return _mollieJsPromise
  _mollieJsPromise=new Promise((res,rej)=>{
    const sc=document.createElement("script")
    sc.src="https://js.mollie.com/v1/mollie.js"
    sc.onload=res
    sc.onerror=(e)=>{_mollieJsPromise=null;rej(e)}
    document.head.appendChild(sc)
  })
  return _mollieJsPromise
}
