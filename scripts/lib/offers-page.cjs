'use strict'

const { B2C, PRO, offerLang, currencyOf } = require('./commercial-catalog.cjs')
const { formatObservationHtml } = require('./home-first.cjs')
const { buildLegalLinks } = require('./legal-links-table.cjs')

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Prix par jour : arithmétique sur le prix affiché (aucun prix inventé, aucun
// changement de montant). Aide à comparer 7 j / 30 j / saison d'un coup d'œil.
function perDayLabel(o, lang) {
  const m = String(o.price || '').match(/([0-9]+(?:[.,][0-9]+)?)/)
  if (!m || !o.days) return ''
  const amount = parseFloat(m[1].replace(',', '.'))
  if (!Number.isFinite(amount) || amount <= 0) return ''
  const isUsd = String(o.price).indexOf('$') >= 0
  const day = amount / o.days
  const num = lang === 'en' ? day.toFixed(2) : day.toFixed(2).replace('.', ',')
  const unit = isUsd ? `$${num}` : `${num} €`
  if (lang === 'es') return `es decir ${unit} al día`
  if (lang === 'en') return `that is ${unit}/day`
  return `soit ${unit}/jour`
}

function affiliateHtml(lang) {
  if (process.env.AFFILIATE_ENABLED !== '1') return ''
  let slots = []
  try {
    slots = require('../../public/affiliate-slots.json').slots || []
  } catch (_) {
    slots = []
  }
  const live = slots.filter((s) => s && typeof s.url === 'string' && /^https:\/\//.test(s.url) && s.label)
  if (!live.length) return ''
  const title = lang === 'es' ? 'Actividades' : lang === 'en' ? 'Activities' : 'Activités'
  const items = live.map((s) => `<li><a href="${escapeHtml(s.url)}" rel="sponsored noopener">${escapeHtml(s.label)}</a></li>`).join('')
  return `<section><h2>${title}</h2><ul>${items}</ul></section>`
}

function buildOffersPage(region, iso) {
  const lang = offerLang(region)
  const cur = currencyOf(region)
  const name = region.name || region.id
  const domain = region.domain || 'sargasses-martinique.com'
  const passes = B2C[cur]
  const pro = PRO[cur]
  const obs = formatObservationHtml(iso, lang)
  const support = (region.emails && region.emails.support) || `support@${domain}`
  const copy = lang === 'es' ? {
    title: `Ofertas de sargazo — ${name}`,
    desc: `Qué es gratis y qué es de pago en ${name}. Pases de un solo pago y Pro para hoteles, con la hora de la observación satelital.`,
    h1: `Ofertas para ${name}`,
    freeH: 'Gratis',
    freeP: 'El mapa y el veredicto del día, cuando la observación satelital es válida. Si la observación es antigua, el veredicto se suspende: no se inventa ningún estado.',
    paidH: 'De pago — viajeros',
    paidP: 'Un pase es un pago único, sin renovación. Abre el pronóstico de los días siguientes y las alertas en las playas cubiertas de esta región.',
    proH: 'Hoteles, alquileres, clubs de playa',
    proP: `Después de la confirmación del pago, un correo envía el enlace de acceso Pro, el código del widget para pegar en el sitio y la forma de cancelar. Soporte solo por correo.`,
    ctaMonth: 'Mensual',
    ctaYear: 'Anual',
    formH: 'Una pregunta antes de pagar (opcional)',
    hotel: 'Nombre del hotel o de la actividad',
    email: 'Email',
    beach: 'Playa (opcional)',
    send: 'Enviar la solicitud',
    legal: 'La solicitud solo se confirma si el servidor la registra. Sin llamada.',
    same: 'Los tres pases abren exactamente las mismas funciones — solo cambia la duración.',
    ctaPremium: 'Ver los 3 pases y pagar en línea',
    howH: 'Cómo funciona, en la práctica',
    how1: 'Elige tu pase: 7 días, 30 días o la temporada (210 días).',
    how2: 'Pagas una sola vez con tarjeta. Sin suscripción, sin renovación automática.',
    how3: 'Tu acceso se abre con el email introducido al pagar: mapa satelital, previsiones 7 días, alertas.',
    termsL: 'Términos',
    refundL: 'Reembolso',
    privacyL: 'Privacidad',
    mapL: 'Mapa',
  } : lang === 'en' ? {
    title: `Sargassum offers — ${name}`,
    desc: `What is free and what is paid in ${name}. One-time passes and Pro for hotels, with the satellite observation time.`,
    h1: `Offers for ${name}`,
    freeH: 'Free',
    freeP: 'The map and today\'s verdict, when the satellite observation is valid. If the observation is old, the verdict is paused: no status is invented.',
    paidH: 'Paid — travelers',
    paidP: 'A pass is a one-time payment, with no renewal. It opens the forecast for the following days and alerts for the beaches covered in this region.',
    proH: 'Hotels, rentals, beach clubs',
    proP: `After the payment is confirmed, an email sends the Pro access link, the widget code to paste on the site, and how to cancel. Support is by email only.`,
    ctaMonth: 'Monthly',
    ctaYear: 'Annual',
    formH: 'A question before you pay (optional)',
    hotel: 'Hotel or activity name',
    email: 'Email',
    beach: 'Beach (optional)',
    send: 'Send the request',
    legal: 'The request is confirmed only after the server stores it. No call.',
    same: 'All three passes unlock exactly the same features — only the duration changes.',
    ctaPremium: 'See all 3 passes and pay online',
    howH: 'How it works, in practice',
    how1: 'Pick your pass: 7 days, 30 days, or the season (210 days).',
    how2: 'Pay once by card. No subscription, no automatic renewal.',
    how3: 'Your access opens with the email entered at payment: satellite map, 7-day forecasts, alerts.',
    termsL: 'Terms',
    refundL: 'Refund',
    privacyL: 'Privacy',
    mapL: 'Map',
  } : {
    title: `Offres sargasses — ${name}`,
    desc: `Ce qui est gratuit et ce qui est payant à ${name}. Pass à paiement unique et Pro pour les hôtels, avec l'heure de l'observation satellite.`,
    h1: `Offres pour ${name}`,
    freeH: 'Gratuit',
    freeP: 'La carte et le verdict du jour, quand l\'observation satellite est valide. Si l\'observation est ancienne, le verdict est suspendu : aucun état n\'est inventé.',
    paidH: 'Payant — voyageurs',
    paidP: 'Un pass est un paiement unique, sans reconduction. Il ouvre la prévision des jours suivants et les alertes sur les plages couvertes de cette région.',
    proH: 'Hôtels, locations, clubs de plage',
    proP: `Après confirmation du paiement, un e-mail envoie le lien d'accès Pro, le code du widget à coller sur le site, et le moyen de résilier. Support uniquement par e-mail.`,
    ctaMonth: 'Mensuel',
    ctaYear: 'Annuel',
    formH: 'Une question avant de payer (facultatif)',
    hotel: 'Nom de l\'hôtel ou de l\'activité',
    email: 'Email',
    beach: 'Plage (facultatif)',
    send: 'Envoyer la demande',
    legal: 'La demande n\'est confirmée que si le serveur l\'enregistre. Aucun appel.',
    same: 'Les trois passes ouvrent exactement les mêmes fonctions — seule la durée change.',
    ctaPremium: 'Voir les 3 passes et payer en ligne',
    howH: 'Comment ça marche, concrètement',
    how1: 'Tu choisis ton pass : 7 jours, 30 jours ou la saison (210 jours).',
    how2: 'Tu paies une seule fois par carte. Aucun abonnement, aucun renouvellement automatique.',
    how3: 'Ton accès s\'ouvre avec l\'email saisi au paiement : carte satellite, prévisions 7 jours, alertes.',
    termsL: 'CGV',
    refundL: 'Remboursement',
    privacyL: 'Confidentialité',
    mapL: 'Carte',
  }
  // Pied de page localisé : libellés dans la langue de la page, lien CGV vers
  // la page légale réellement livrée pour cette langue (table unique
  // legal-links-table.cjs) ; repli /cgv.html pour MQ/GP (page FR historique).
  const legalPages = buildLegalLinks(region)?.pages?.[lang] || {}
  const termsHref = lang === 'fr' ? '/cgv.html' : (legalPages.terms || '/cgv.html')
  // La page vend des passes ET collecte un email (formulaire Pro) : le pied de
  // page doit donner accès aux pages légales RÉELLEMENT livrées, pas seulement
  // aux CGV. Liens conditionnés à leur existence (table legal-links-table.cjs)
  // pour ne jamais pointer un 404 sur un domaine sans page.
  const legalLink = (href, label) => href ? ` · <a href="${escapeHtml(href)}">${escapeHtml(label)}</a>` : ''
  const choose = lang === 'es' ? 'Elegir este pase' : lang === 'en' ? 'Choose this pass' : 'Choisir ce pass'
  const reassure = lang === 'es' ? 'Pago único · sin suscripción · nada que cancelar.' : lang === 'en' ? 'One-time payment · no subscription · nothing to cancel.' : 'Paiement unique · sans abonnement · rien à annuler.'
  const cards = passes.map((o) => {
    const days = lang === 'es' ? `${o.days} días` : lang === 'en' ? `${o.days} days` : `${o.days} jours`
    const href = `/api/mollie-pay?plan=${o.pass}&cur=${cur}`
    const perDay = perDayLabel(o, lang)
    return `<article><h3>${escapeHtml(o.price)}</h3><p>${days}</p>${perDay ? `<p class="perday">${escapeHtml(perDay)}</p>` : ''}<a href="${escapeHtml(href)}">${escapeHtml(choose)}</a></article>`
  }).join('')
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(copy.title)}</title>
<meta name="description" content="${escapeHtml(copy.desc)}">
<link rel="canonical" href="https://${escapeHtml(domain)}/offres/">
<style>
body{margin:0;font-family:system-ui,sans-serif;background:#f6f1e6;color:#1a1408}
main{max-width:720px;margin:0 auto;padding:28px 18px 64px}
h1{font-size:clamp(28px,6vw,40px);line-height:1.05;margin:0 0 12px}
a.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 16px;border-radius:12px;background:#1a1408;color:#FFC72C;font-weight:800;text-decoration:none}
.grid{display:grid;gap:12px}
article{background:#fff;border:2px solid #1a1408;border-radius:14px;padding:14px}
input,button{font:inherit}
label{display:block;font-weight:700;margin:10px 0 4px}
input{width:100%;box-sizing:border-box;min-height:44px;padding:8px 10px;border:2px solid #1a1408;border-radius:10px}
button{min-height:48px;margin-top:12px;width:100%;border:0;border-radius:12px;background:#FFC72C;font-weight:800;cursor:pointer}
.obs{font-weight:700}
.note{font-size:14px;margin:12px 2px 0;color:#1a1408}
.perday{font-size:14px;margin:4px 0 0;opacity:.75}
article a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 16px;border-radius:10px;background:#FFC72C;color:#1a1408;font-weight:800;text-decoration:none}
#how{margin:18px 0 0;padding:16px;background:#fff;border:2px solid #1a1408;border-radius:14px}
#how h3{margin:0 0 10px;font-size:16px}
#how ol{margin:0;padding-left:20px;font-size:14px;line-height:1.5}
#how li{margin-bottom:8px}
.links a{display:inline-block;padding:12px 10px;font-weight:700}
</style>
</head>
<body>
<main>
<p class="obs">${obs}</p>
<h1>${escapeHtml(copy.h1)}</h1>
<h2>${escapeHtml(copy.freeH)}</h2>
<p>${escapeHtml(copy.freeP)}</p>
<h2>${escapeHtml(copy.paidH)}</h2>
<p>${escapeHtml(copy.paidP)}</p>
<!-- anchor cible des liens de récupération de panier : la grille des passes B2C -->
<div class="grid" id="pass">${cards}</div>
<!-- Entrée /premium/ : page d'achat des passes (sélection + email + Mollie),
     instrumentée (sg_pass_offer_view → sg_pass_cta → sg_checkout_started).
     Sans ce lien, /premium/ n'avait AUCUN lien entrant (link-graph in=0). -->
<p><a class="btn" href="/premium/">${escapeHtml(copy.ctaPremium)}</a></p>
<p class="note">${escapeHtml(copy.same)}</p>
<p class="note">${escapeHtml(reassure)}</p>
<section id="how">
<h3>${escapeHtml(copy.howH)}</h3>
<ol>
<li>${escapeHtml(copy.how1)}</li>
<li>${escapeHtml(copy.how2)}</li>
<li>${escapeHtml(copy.how3)}</li>
</ol>
</section>
<section id="pro">
<h2>${escapeHtml(copy.proH)}</h2>
<p>${escapeHtml(copy.proP)}</p>
<p><a class="btn" href="/api/mollie-pay?plan=${cur === 'usd' ? 'pro_monthly_usd' : 'pro_monthly'}">${escapeHtml(copy.ctaMonth)} · ${escapeHtml(pro.month)}${lang === 'en' ? '/month' : lang === 'es' ? '/mes' : '/mois'}</a></p>
<p><a class="btn" href="/api/mollie-pay?plan=${cur === 'usd' ? 'pro_annual_usd' : 'pro_annual'}">${escapeHtml(copy.ctaYear)} · ${escapeHtml(pro.year)}${lang === 'en' ? '/year' : lang === 'es' ? '/año' : '/an'}</a></p>
<h3>${escapeHtml(copy.formH)}</h3>
<form data-sg-lead data-region="${escapeHtml(region.id || 'mq')}" data-lang="${lang}">
<label>${escapeHtml(copy.hotel)}<input name="organization" required maxlength="120"></label>
<label>${escapeHtml(copy.email)}<input name="email" type="email" required></label>
<label>${escapeHtml(copy.beach)}<input name="beach" maxlength="80"></label>
<button type="submit">${escapeHtml(copy.send)}</button>
</form>
<p>${escapeHtml(copy.legal)} <a href="mailto:${escapeHtml(support)}">${escapeHtml(support)}</a></p>
</section>
${affiliateHtml(lang)}
<p class="links"><a href="${escapeHtml(termsHref)}">${escapeHtml(copy.termsL)}</a>${legalLink(legalPages.refund, copy.refundL)}${legalLink(legalPages.privacy, copy.privacyL)} · <a href="/">${escapeHtml(copy.mapL)}</a></p>
</main>
<script src="/b2b-capture.js"></script>
<script src="/b2b-lead-form.js"></script>
<script>
(function(){
  var corr="";
  try{corr=sessionStorage.getItem("sg_corr")||"";if(!corr){corr=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():String(Date.now());sessionStorage.setItem("sg_corr",corr)}}catch(e){corr="local"}
  function send(name){
    var body=JSON.stringify({event:name,livemode:true,correlation_id:corr});
    try{navigator.sendBeacon("/api/stripe-track",body)}catch(e){}
  }
  send("pricing_view");
  document.addEventListener("click",function(ev){
    var a=ev.target&&ev.target.closest?ev.target.closest("a"):null;
    if(!a)return;
    var href=a.getAttribute("href")||"";
    if(href.indexOf("/api/mollie-pay")>=0){send("CTA_click");send("checkout_started")}
  });
})();
</script>
</body>
</html>`
}

module.exports = { buildOffersPage }


