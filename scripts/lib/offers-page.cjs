'use strict'

const { B2C, PRO, offerLang, cu
rrencyOf } = require('./commercial-catalog.cj
s')
const { formatObservationHtml } = require
('./home-first.cjs')
const { buildLegalLinks 
} = require('./legal-links-table.cjs')
const 
{ oiStylesheetHref, COMMERCIAL_CSS } = requir
e('./oi-commercial.cjs')

function escapeHtml
(s) {
  return String(s).replace(/&/g, '&amp;
').replace(/</g, '&lt;').replace(/>/g, '&gt;'
).replace(/"/g, '&quot;')
}

// Prix par jour
 : arithmétique sur le prix affiché (aucun 
prix inventé, aucun
// changement de montant
). Aide à comparer 7 j / 30 j / saison d'un 
coup d'œil.
function perDayLabel(o, lang) {

  const m = String(o.price || '').match(/([0-
9]+(?:[.,][0-9]+)?)/)
  if (!m || !o.days) re
turn ''
  const amount = parseFloat(m[1].repl
ace(',', '.'))
  if (!Number.isFinite(amount)
 || amount <= 0) return ''
  const isUsd = St
ring(o.price).indexOf('$') >= 0
  const day =
 amount / o.days
  const num = lang === 'en' 
? day.toFixed(2) : day.toFixed(2).replace('.'
, ',')
  const unit = isUsd ? `$${num}` : `${
num} €`
  if (lang === 'es') return `es dec
ir ${unit} al día`
  if (lang === 'en') retu
rn `that is ${unit}/day`
  return `soit ${uni
t}/jour`
}

function affiliateHtml(lang) {
  
if (process.env.AFFILIATE_ENABLED !== '1') re
turn ''
  let slots = []
  try {
    slots = 
require('../../public/affiliate-slots.json').
slots || []
  } catch (_) {
    slots = []
  
}
  const live = slots.filter((s) => s && typ
eof s.url === 'string' && /^https:\/\//.test(
s.url) && s.label)
  if (!live.length) return
 ''
  const title = lang === 'es' ? 'Activida
des' : lang === 'en' ? 'Activities' : 'Activi
tés'
  const items = live.map((s) => `<li><a
 href="${escapeHtml(s.url)}" rel="sponsored n
oopener">${escapeHtml(s.label)}</a></li>`).jo
in('')
  return `<section class="oi-section">
<h2>${title}</h2><ul>${items}</ul></section>`

}

function buildOffersPage(region, iso) {
 
 const lang = offerLang(region)
  const cur =
 currencyOf(region)
  const name = region.nam
e || region.id
  const domain = region.domain
 || 'sargasses-martinique.com'
  const passes
 = B2C[cur]
  const pro = PRO[cur]
  const ob
s = formatObservationHtml(iso, lang)
  const 
support = (region.emails && region.emails.sup
port) || `support@${domain}`
  const copy = l
ang === 'es' ? {
    title: `Ofertas de sarga
zo — ${name}`,
    desc: `Qué es gratis y 
qué es de pago en ${name}. Pases de un solo 
pago y Pro para hoteles, con la hora de la ob
servación satelital.`,
    h1: `Ofertas para
 ${name}`,
    freeH: 'Gratis',
    freeP: 'E
l mapa y el veredicto del día, cuando la obs
ervación satelital es válida. Si la observa
ción es antigua, el veredicto se suspende: n
o se inventa ningún estado.',
    paidH: 'De
 pago — viajeros',
    paidP: 'Un pase es u
n pago único, sin renovación. Abre el pron�
�stico de los días siguientes y las alertas 
en las playas cubiertas de esta región.',
  
  proH: 'Hoteles, alquileres, clubs de playa'
,
    proP: `Después de la confirmación del
 pago, un correo envía el enlace de acceso P
ro, el código del widget para pegar en el si
tio y la forma de cancelar. Soporte solo por 
correo.`,
    ctaMonth: 'Mensual',
    ctaYea
r: 'Anual',
    formH: 'Una pregunta antes de
 pagar (opcional)',
    hotel: 'Nombre del ho
tel o de la actividad',
    email: 'Email',
 
   beach: 'Playa (opcional)',
    send: 'Envi
ar la solicitud',
    legal: 'La solicitud so
lo se confirma si el servidor la registra. Si
n llamada.',
    same: 'Los tres pases abren 
exactamente las mismas funciones — solo cam
bia la duración.',
    ctaPremium: 'Ver los 
3 pases y pagar en línea',
    howH: 'Cómo 
funciona, en la práctica',
    how1: 'Elige 
tu pase: 7 días, 30 días o la temporada (21
0 días).',
    how2: 'Pagas una sola vez con
 tarjeta. Sin suscripción, sin renovación a
utomática.',
    how3: 'Tu acceso se abre co
n el email introducido al pagar: mapa satelit
al, previsiones 7 días, alertas.',
    terms
L: 'Términos',
    refundL: 'Reembolso',
   
 privacyL: 'Privacidad',
    mapL: 'Mapa',
  
  passL: 'Pases',
    skipL: 'Ir al contenido
',
  } : lang === 'en' ? {
    title: `Sargas
sum offers — ${name}`,
    desc: `What is f
ree and what is paid in ${name}. One-time pas
ses and Pro for hotels, with the satellite ob
servation time.`,
    h1: `Offers for ${name}
`,
    freeH: 'Free',
    freeP: 'The map and
 today\'s verdict, when the satellite observa
tion is valid. If the observation is old, the
 verdict is paused: no status is invented.',

    paidH: 'Paid — travelers',
    paidP: '
A pass is a one-time payment, with no renewal
. It opens the forecast for the following day
s and alerts for the beaches covered in this 
region.',
    proH: 'Hotels, rentals, beach c
lubs',
    proP: `After the payment is confir
med, an email sends the Pro access link, the 
widget code to paste on the site, and how to 
cancel. Support is by email only.`,
    ctaMo
nth: 'Monthly',
    ctaYear: 'Annual',
    fo
rmH: 'A question before you pay (optional)',

    hotel: 'Hotel or activity name',
    emai
l: 'Email',
    beach: 'Beach (optional)',
  
  send: 'Send the request',
    legal: 'The r
equest is confirmed only after the server sto
res it. No call.',
    same: 'All three passe
s unlock exactly the same features — only t
he duration changes.',
    ctaPremium: 'See a
ll 3 passes and pay online',
    howH: 'How i
t works, in practice',
    how1: 'Pick your p
ass: 7 days, 30 days, or the season (210 days
).',
    how2: 'Pay once by card. No subscrip
tion, no automatic renewal.',
    how3: 'Your
 access opens with the email entered at payme
nt: satellite map, 7-day forecasts, alerts.',

    termsL: 'Terms',
    refundL: 'Refund',

    privacyL: 'Privacy',
    mapL: 'Map',
   
 passL: 'Passes',
    skipL: 'Skip to content
',
  } : {
    title: `Offres sargasses — $
{name}`,
    desc: `Ce qui est gratuit et ce 
qui est payant à ${name}. Pass à paiement u
nique et Pro pour les hôtels, avec l'heure d
e l'observation satellite.`,
    h1: `Offres 
pour ${name}`,
    freeH: 'Gratuit',
    free
P: 'La carte et le verdict du jour, quand l\'
observation satellite est valide. Si l\'obser
vation est ancienne, le verdict est suspendu 
: aucun état n\'est inventé.',
    paidH: '
Payant — voyageurs',
    paidP: 'Un pass es
t un paiement unique, sans reconduction. Il o
uvre la prévision des jours suivants et les 
alertes sur les plages couvertes de cette ré
gion.',
    proH: 'Hôtels, locations, clubs 
de plage',
    proP: `Après confirmation du 
paiement, un e-mail envoie le lien d'accès P
ro, le code du widget à coller sur le site, 
et le moyen de résilier. Support uniquement 
par e-mail.`,
    ctaMonth: 'Mensuel',
    ct
aYear: 'Annuel',
    formH: 'Une question ava
nt de payer (facultatif)',
    hotel: 'Nom de
 l\'hôtel ou de l\'activité',
    email: 'E
mail',
    beach: 'Plage (facultatif)',
    s
end: 'Envoyer la demande',
    legal: 'La dem
ande n\'est confirmée que si le serveur l\'e
nregistre. Aucun appel.',
    same: 'Les troi
s passes ouvrent exactement les mêmes foncti
ons — seule la durée change.',
    ctaPrem
ium: 'Voir les 3 passes et payer en ligne',
 
   howH: 'Comment ça marche, concrètement',

    how1: 'Tu choisis ton pass : 7 jours, 30
 jours ou la saison (210 jours).',
    how2: 
'Tu paies une seule fois par carte. Aucun abo
nnement, aucun renouvellement automatique.',

    how3: 'Ton accès s\'ouvre avec l\'email 
saisi au paiement : carte satellite, prévisi
ons 7 jours, alertes.',
    termsL: 'CGV',
  
  refundL: 'Remboursement',
    privacyL: 'Co
nfidentialité',
    mapL: 'Carte',
    passL
: 'Pass',
    skipL: 'Aller au contenu',
  }

  // Pied de page localisé : libellés dans 
la langue de la page, lien CGV vers
  // la p
age légale réellement livrée pour cette la
ngue (table unique
  // legal-links-table.cjs
) ; repli /cgv.html pour MQ/GP (page FR histo
rique).
  const legalPages = buildLegalLinks(
region)?.pages?.[lang] || {}
  const termsHre
f = lang === 'fr' ? '/cgv.html' : (legalPages
.terms || '/cgv.html')
  // La page vend des 
passes ET collecte un email (formulaire Pro) 
: le pied de
  // page doit donner accès aux
 pages légales RÉELLEMENT livrées, pas seu
lement
  // aux CGV. Liens conditionnés à l
eur existence (table legal-links-table.cjs)
 
 // pour ne jamais pointer un 404 sur un doma
ine sans page.
  const legalLink = (href, lab
el) => href ? `<a href="${escapeHtml(href)}">
${escapeHtml(label)}</a>` : ''
  const choose
 = lang === 'es' ? 'Elegir este pase' : lang 
=== 'en' ? 'Choose this pass' : 'Choisir ce p
ass'
  const reassure = lang === 'es' ? 'Pago
 único · sin suscripción · nada que cance
lar.' : lang === 'en' ? 'One-time payment · 
no subscription · nothing to cancel.' : 'Pai
ement unique · sans abonnement · rien à an
nuler.'
  const cards = passes.map((o) => {
 
   const days = lang === 'es' ? `${o.days} d�
�as` : lang === 'en' ? `${o.days} days` : `${
o.days} jours`
    const href = `/api/mollie-
pay?plan=${o.pass}&cur=${cur}`
    const perD
ay = perDayLabel(o, lang)
    return `<articl
e><h3>${escapeHtml(o.price)}</h3><p>${days}</
p>${perDay ? `<p class="perday">${escapeHtml(
perDay)}</p>` : ''}<a class="oi-btn oi-btn--g
old oi-btn--block" href="${escapeHtml(href)}"
>${escapeHtml(choose)}</a></article>`
  }).jo
in('')
  return `<!DOCTYPE html>
<html lang="
${lang}" data-oi-theme="light">
<head>
<meta 
charset="utf-8">
<meta name="viewport" conten
t="width=device-width, initial-scale=1">
<tit
le>${escapeHtml(copy.title)}</title>
<meta na
me="description" content="${escapeHtml(copy.d
esc)}">
<link rel="canonical" href="https://$
{escapeHtml(domain)}/offres/">
<link rel="sty
lesheet" href="/fonts/fonts.css">
<link rel="
stylesheet" href="${oiStylesheetHref()}">
<st
yle>
${COMMERCIAL_CSS}
/* ── /offres/ : c
omposition de la page (tokens --oi-*, aucun p
rix ici) ── */
.oi-alert{margin:var(--oi-
s-4) 0}
.obs{margin:0;font-weight:700;font-si
ze:14px;color:var(--oi-ink)}
.grid{display:gr
id;gap:var(--oi-s-3);margin:var(--oi-s-4) 0}

@media (min-width:768px){.grid{grid-template-
columns:repeat(3,1fr)}}
#pass article{display
:flex;flex-direction:column;gap:var(--oi-s-2)
;background:var(--oi-surface);border:1px soli
d var(--oi-line);border-radius:var(--oi-r-car
d);padding:var(--oi-s-4);box-shadow:var(--oi-
shadow-1)}
#pass h3{font-family:var(--oi-font
-mono);font-size:clamp(26px,6vw,32px);line-he
ight:1;margin:0;color:var(--oi-ink)}
#pass p{
margin:0;color:var(--oi-ink-2);font-size:14px
}
#pass .perday{font-family:var(--oi-font-mon
o);color:var(--oi-ink-3)}
#pass a{margin-top:
auto}
.oi-cta{margin:var(--oi-s-4) 0 var(--oi
-s-2)}
.note{font-size:14px;color:var(--oi-in
k-2);margin:var(--oi-s-2) 0}
#how{margin-top:
var(--oi-s-5)}
#how h3{margin:0 0 var(--oi-s-
2)}
#how ol{margin:0;padding-left:var(--oi-s-
5);font-size:14px;line-height:1.5;color:var(-
-oi-ink-2)}
#how li{margin-bottom:var(--oi-s-
2)}
#pro{margin-top:var(--oi-s-6)}
#pro .oi-b
tn{margin-bottom:var(--oi-s-2)}
.lead-form{di
splay:grid;gap:var(--oi-s-3);margin:var(--oi-
s-3) 0;max-width:560px}
.lead-form label{disp
lay:grid;gap:6px;font-weight:800;font-size:14
px;color:var(--oi-ink-2)}
.oi-section ul{padd
ing-left:var(--oi-s-5);color:var(--oi-ink-2)}

</style>
<script type="application/ld+json">
${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "ItemList",
  "name": copy.title,
  "description": copy.desc,
  "url": `https://${domain}/offres/`,
  "itemListElement": passes.map((p, i) => ({
    "@type": "ListItem",
    "position": i + 1,
    "item": {
      "@type": "Product",
      "name": `Pass ${p.days} jours - Sargasses ${name}`,
      "description": `${p.days} jours d acces aux previsions sargasses et alertes.`,
      "url": `https://${domain}/premium/`,
      "brand": { "@type": "Brand", "name": `Sargasses ${name}` },
      "offers": {
        "@type": "Offer",
        "price": p.price.replace(/[^\d.,]/g, "").replace(",", "."),
        "priceCurrency": cur === "usd" ? "USD" : "EUR",
        "availability": "https://schema.org/InStock",
        "url": `https://${domain}/premium/`,
        "seller": { "@type": "Organization", "name": `Sargasses ${name}` }
      }
    }
  })).concat([{
    "@type": "ListItem",
    "position": passes.length + 1,
    "item": {
      "@type": "Product",
      "name": `Sargasses Pro - ${name}`,
      "description": "Acces professionnel hotels et clubs de plage.",
      "url": `https://${domain}/pro/`,
      "brand": { "@type": "Brand", "name": `Sargasses ${name}` },
      "offers": {
        "@type": "Offer",
        "price": String(pro.monthAmount),
        "priceCurrency": cur === "usd" ? "USD" : "EUR",
        "availability": "https://schema.org/InStock",
        "url": `https://${domain}/pro/`,
        "seller": { "@type": "Organization", "name": `Sargasses ${name}` }
      }
    }
  }])
})}
</script></head>
<body class="oi">
<a class=
"oi-skip" href="#main">${escapeHtml(copy.skip
L)}</a>
<header class="oi-header">
  <div cla
ss="oi-header__row">
    <a class="oi-brand" 
href="/">
      <span class="oi-brand__mark" 
aria-hidden="true"><svg width="18" height="18
" viewBox="0 0 24 24" fill="none"><path d="M3
 15c3-4 6 2 9-2s6 2 9-2" stroke="currentColor
" stroke-width="2" stroke-linecap="round"/><p
ath d="M3 9c3-4 6 2 9-2s6 2 9-2" stroke="curr
entColor" stroke-width="2" stroke-linecap="ro
und" opacity=".55"/></svg></span>
      <span
 class="oi-brand__name">Sargasses ${escapeHtm
l(name)}</span>
    </a>
    <div class="oi-h
eader__tools">
      <a class="oi-icon-btn" h
ref="/premium/"><svg viewBox="0 0 24 24" fill
="none" stroke="currentColor" stroke-width="1
.8" aria-hidden="true"><rect x="3" y="6" widt
h="18" height="12" rx="2"/><path d="M3 10h18"
/></svg>${escapeHtml(copy.passL)}</a>
      <
a class="oi-icon-btn" href="/"><svg viewBox="
0 0 24 24" fill="none" stroke="currentColor" 
stroke-width="1.8" aria-hidden="true"><path d
="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path
 d="M9 4v14M15 6v14"/></svg>${escapeHtml(copy
.mapL)}</a>
    </div>
  </div>
</header>
<ma
in id="main" class="oi-page">
<div class="oi-
alert oi-alert--dated" role="status"><span cl
ass="oi-alert__dot" aria-hidden="true"></span
><p class="obs">${obs}</p></div>
<h1>${escape
Html(copy.h1)}</h1>
<section class="oi-sectio
n">
  <h2>${escapeHtml(copy.freeH)}</h2>
  <p
>${escapeHtml(copy.freeP)}</p>
</section>
<se
ction class="oi-section">
  <h2>${escapeHtml(
copy.paidH)}</h2>
  <p>${escapeHtml(copy.paid
P)}</p>
  <!-- anchor cible des liens de réc
upération de panier : la grille des passes B
2C -->
  <div class="grid" id="pass">${cards}
</div>
  <!-- Entrée /premium/ : page d'acha
t des passes (sélection + email + Mollie),
 
      instrumentée (sg_pass_offer_view → s
g_pass_cta → sg_checkout_started).
       S
ans ce lien, /premium/ n'avait AUCUN lien ent
rant (link-graph in=0). -->
  <p class="oi-ct
a"><a class="oi-btn oi-btn--primary oi-btn--b
lock" href="/premium/">${escapeHtml(copy.ctaP
remium)}</a></p>
  <p class="note">${escapeHt
ml(copy.same)}</p>
  <p class="note">${escape
Html(reassure)}</p>
</section>
<section id="h
ow" class="oi-card oi-section">
  <h3>${escap
eHtml(copy.howH)}</h3>
  <ol>
    <li>${escap
eHtml(copy.how1)}</li>
    <li>${escapeHtml(c
opy.how2)}</li>
    <li>${escapeHtml(copy.how
3)}</li>
  </ol>
</section>
<section id="pro"
>
  <h2>${escapeHtml(copy.proH)}</h2>
  <p>${
escapeHtml(copy.proP)}</p>
  <p><a class="oi-
btn oi-btn--ghost oi-btn--block" href="/api/m
ollie-pay?plan=${cur === 'usd' ? 'pro_monthly
_usd' : 'pro_monthly'}">${escapeHtml(copy.cta
Month)} · ${escapeHtml(pro.month)}${lang ===
 'en' ? '/month' : lang === 'es' ? '/mes' : '
/mois'}</a></p>
  <p><a class="oi-btn oi-btn-
-ghost oi-btn--block" href="/api/mollie-pay?p
lan=${cur === 'usd' ? 'pro_annual_usd' : 'pro
_annual'}">${escapeHtml(copy.ctaYear)} · ${e
scapeHtml(pro.year)}${lang === 'en' ? '/year'
 : lang === 'es' ? '/año' : '/an'}</a></p>
 
 <h3>${escapeHtml(copy.formH)}</h3>
  <form c
lass="lead-form" data-sg-lead data-region="${
escapeHtml(region.id || 'mq')}" data-lang="${
lang}">
    <label>${escapeHtml(copy.hotel)}<
input class="oi-input" name="organization" re
quired maxlength="120"></label>
    <label>${
escapeHtml(copy.email)}<input class="oi-input
" name="email" type="email" required></label>

    <label>${escapeHtml(copy.beach)}<input c
lass="oi-input" name="beach" maxlength="80"><
/label>
    <button class="oi-btn oi-btn--pri
mary oi-btn--block" type="submit">${escapeHtm
l(copy.send)}</button>
  </form>
  <p class="
note">${escapeHtml(copy.legal)} <a href="mail
to:${escapeHtml(support)}">${escapeHtml(suppo
rt)}</a></p>
</section>
${affiliateHtml(lang)
}
</main>
<footer class="oi-foot">
  <div cla
ss="oi-foot__row">
    <span class="oi-foot__
brand">Sargasses ${escapeHtml(name)}</span>
 
   <a href="${escapeHtml(termsHref)}">${escap
eHtml(copy.termsL)}</a>
    ${legalLink(legal
Pages.refund, copy.refundL)}
    ${legalLink(
legalPages.privacy, copy.privacyL)}
    <a hr
ef="/">${escapeHtml(copy.mapL)}</a>
  </div>

</footer>
<script src="/b2b-capture.js"></scr
ipt>
<script src="/b2b-lead-form.js"></script
>
<script>
(function(){
  var corr="";
  try{
corr=sessionStorage.getItem("sg_corr")||"";if
(!corr){corr=(window.crypto&&crypto.randomUUI
D)?crypto.randomUUID():String(Date.now());ses
sionStorage.setItem("sg_corr",corr)}}catch(e)
{corr="local"}
  function send(name){
    var
 body=JSON.stringify({event:name,livemode:tru
e,correlation_id:corr});
    try{navigator.se
ndBeacon("/api/stripe-track",body)}catch(e){}

  }
  send("pricing_view");
  document.addEv
entListener("click",function(ev){
    var a=e
v.target&&ev.target.closest?ev.target.closest
("a"):null;
    if(!a)return;
    var href=a.
getAttribute("href")||"";
    if(href.indexOf
("/api/mollie-pay")>=0){send("CTA_click");sen
d("checkout_started")}
  });
})();
</script>

</body>
</html>`
}

module.exports = { buildO
ffersPage }


