/* loadStripeJs — charge js.stripe.com/v3 à la demande (lazy).
 * Extrait de Sargasses_PROD.jsx pour le lazy-loading des providers de paiement
 * dans PremiumModal (P1 : réduire le chunk critique du paywall).
 * Cache au niveau du module pour éviter les rechargements. */
let _stripeJsPromise=null
export function loadStripeJs(){
  if(typeof window!=="undefined"&&window.Stripe)return Promise.resolve()
  if(_stripeJsPromise)return _stripeJsPromise
  _stripeJsPromise=new Promise((res,rej)=>{
    const sc=document.createElement("script")
    sc.src="https://js.stripe.com/v3"
    sc.onload=res
    sc.onerror=(e)=>{_stripeJsPromise=null;rej(e)}
    document.head.appendChild(sc)
  })
  return _stripeJsPromise
}
