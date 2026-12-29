'use strict'

const { B2C, PRO, offerLang, currencyOf } = require('./commercial-catalog.cjs')
const { formatObservationHtml } = require('./home-first.cjs')
const { buildLegalLinks } = require('./legal-links-table.cjs')
const { oiStylesheetHref, COMMERCIAL_CSS } = require('./oi-commercial.cjs')
const { shareMetaTags } = require('./share-metadata.cjs')

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Cluster hreflang cross-domaines de /offres/ (S8 SEO, plan CEO 2026-12-20 ;
// baseline live 2026-12-21 : aucun hreflang sur les 6 domaines). La page
// commerciale existe à la racine de chaque domaine live, dans la langue du
// domaine : sans cluster, Google ne relie pas les 6 variantes. Codes
// région-différenciés quand la langue est partagée (fr-MQ/fr-GP, en-US/en-DO) ;
// Cancún et Tulum sont tous deux es-MX → Riviera Maya garde es-MX, Tulum le
// générique es. x-default = Martinique, domaine historique. Le cluster est
// IDENTIQUE sur les 6 pages (réciprocité, self inclus) — verrouillé par
// tests/unit/s8-offres-hreflang-maillage-fr.test.cjs. Barbados (non live)
// n'y figure pas : aucune alternate ne doit pointer une page non livrée.
const OFFRES_HREFLANG = [
  ['fr-MQ', 'https://sargasses-martinique.com/offres/'],
  ['fr-GP', 'https://sargasses-guadeloupe.com/offres/'],
  ['en-US', 'https://sargassummiami.com/offres/'],
  ['en-DO', 'https://sargassumpuntacana.com/offres/'],
  ['es-MX', 'https://sargassumcancun.com/offres/'],
  ['es', 'https://sargazotulum.com/offres/'],
  ['x-default', 'https://sargasses-martinique.com/offres/'],
]
const offresHreflangTags = OFFRES_HREFLANG
  .map(([l, href]) => `<link rel="alternate" hreflang="${l}" href="${href}" />`)
  .join('\n')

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
  return `<section class="oi-section"><h2>${title}</h2><ul>${items}</ul></section>`
}

function buildOffersPage(region, iso) {
  const lang = offerLang(region)
  const cur = currencyOf(region)
  // Domaine sargassumcancun.com : le visiteur cherche Cancún, pas
  // « Riviera Maya » (nom interne de la région rivieramaya, constaté live
  // 2026-12-22 sur titre/H1/meta). Nom d'affichage commercial = Cancún ;
  // id, données et plages couverts inchangés.
  const name = region.id === 'rivieramaya' ? 'Cancún' : (region.name || region.id)
  const domain = region.domain || 'sargasses-martinique.com'
  const passes = B2C[cur]
  const pro = PRO[cur]
  const obs = formatObservationHtml(iso, lang)
  const copy = lang === 'es' ? {
    title: `Pase de sargazo en ${name}: pronóstico 7 días y alertas`,
    desc: `Qué es gratis y qué es de pago en ${name}. Pases de un solo pago y Pro para hoteles, con la hora de la observación satelital.`,
    h1: `Ofertas para ${name}`,
    freeH: 'Gratis',
    freeP: 'El mapa y el veredicto fechado, con la hora de la observación. Si pasan más de 36 h sin nueva lectura, el veredicto se suspende en vez de inventarse.',
    story: 'El Vigía lee el mar antes que tú y fecha la lectura: qué playa elegir, cuál evitar. Gratis hoy; el pase abre mañana.',
    cmpFree: 'Veredicto fechado de hoy, playa por playa',
    cmpPass: 'Pronóstico 7 días + alerta si tu playa cambia',
    cmpPro: 'Widget fechado + alertas para tus clientes',
    take: 'Tomar',
    paidH: 'De pago — viajeros',
    paidP: 'Un pase es un pago único, sin renovación. Abre el pronóstico de los días siguientes y las alertas en las playas cubiertas de esta región.',
    proH: 'Hoteles, alquileres, clubs de playa',
    proP: `Después de la confirmación del pago, un correo envía el enlace de acceso Pro, el código del widget para pegar en el sitio y la forma de cancelar. Una pregunta: usa el formulario de abajo, confirmado solo si el servidor lo registra.`,
    ctaMonth: 'Mensual',
    ctaYear: 'Anual',
    proRecap: (m,y)=>`Resumen antes de pagar: Mensual sin compromiso (precio en el botón), suscripción sin compromiso, cancelable; o Anual ${y} en un solo pago por 12 meses. Todo en línea, sin llamada ni cita. Alertas por correo (sin SMS), veredicto fechado suspendido si pasan más de 36 h sin nueva observación. Fiabilidad validada en Martinica y Guadalupe; en esta región, la lectura satelital fechada de las playas cubiertas, sin tasa local validada todavía.`,
    proCta: 'Ver el resumen Pro y pagar en línea',
    formH: 'Una pregunta antes de pagar (opcional)',
    hotel: 'Nombre del hotel o de la actividad',
    email: 'Email',
    beach: 'Playa (opcional)',
    send: 'Enviar la solicitud',
    legal: 'La solicitud solo se confirma si el servidor la registra. Sin llamada.',
    same: 'Los tres pases abren exactamente las mismas funciones — solo cambia la duración.',
    ctaPremium: (p) => `Ver los 3 pases — desde ${p} y pagar en línea`,
    howH: 'Cómo funciona, en la práctica',
    how1: 'Elige tu pase: 7 días, 30 días o la temporada (210 días).',
    how2: 'Pagas una sola vez con tarjeta. Sin suscripción, sin renovación automática.',
    how3: 'Tu acceso se abre con el email introducido al pagar: mapa satelital, previsiones 7 días, alertas.',
    termsL: 'Términos',
    refundL: 'Reembolso',
    privacyL: 'Privacidad',
    mapL: 'Mapa',
    passL: 'Pases',
    skipL: 'Ir al contenido',
    brand: 'Sargazo',
  } : lang === 'en' ? {
    title: `Sargassum pass for ${name}: 7-day forecast & beach alerts`,
    desc: `What is free and what is paid in ${name}. One-time passes and Pro for hotels, with the satellite observation time.`,
    h1: `Offers for ${name}`,
    freeH: 'Free',
    freeP: 'The map and the dated verdict, with the observation time. Past 36 h without a new reading, the verdict is paused rather than invented.',
    story: 'The Watchman reads the sea before you do and dates the reading: which beach to pick, which to skip. Free today; the pass opens tomorrow.',
    cmpFree: 'Today\'s dated verdict, beach by beach',
    cmpPass: '7-day forecast + alert if your beach turns',
    cmpPro: 'Dated widget + alerts for your guests',
    take: 'Get',
    paidH: 'Paid — travelers',
    paidP: 'A pass is a one-time payment, with no renewal. It opens the forecast for the following days and alerts for the beaches covered in this region.',
    proH: 'Hotels, rentals, beach clubs',
    proP: `After the payment is confirmed, an email sends the Pro access link, the widget code to paste on the site, and how to cancel. Questions: use the form below, confirmed only after the server stores it.`,
    ctaMonth: 'Monthly',
    ctaYear: 'Annual',
    proRecap: (m,y)=>`Summary before you pay: Monthly, no commitment (price on the button), a subscription you can cancel; or Annual ${y} paid once for 12 months. Everything online, no call, no meeting. Email alerts (no SMS), dated verdict paused past 36 h without a new observation. Reliability validated in Martinique & Guadeloupe; in this region, the dated satellite reading for covered beaches, with no locally validated rate yet.`,
    proCta: 'See the Pro summary and pay online',
    formH: 'A question before you pay (optional)',
    hotel: 'Hotel or activity name',
    email: 'Email',
    beach: 'Beach (optional)',
    send: 'Send the request',
    legal: 'The request is confirmed only after the server stores it. No call.',
    same: 'All three passes unlock exactly the same features — only the duration changes.',
    ctaPremium: (p) => `See all 3 passes — from ${p} and pay online`,
    howH: 'How it works, in practice',
    how1: 'Pick your pass: 7 days, 30 days, or the season (210 days).',
    how2: 'Pay once by card. No subscription, no automatic renewal.',
    how3: 'Your access opens with the email entered at payment: satellite map, 7-day forecasts, alerts.',
    termsL: 'Terms',
    refundL: 'Refund',
    privacyL: 'Privacy',
    mapL: 'Map',
    passL: 'Passes',
    skipL: 'Skip to content',
    brand: 'Sargassum',
  } : {
    title: `Pass sargasses ${name} : prévisions 7 jours et alertes`,
    desc: `Ce qui est gratuit et ce qui est payant à ${name}. Pass à paiement unique et Pro pour les hôtels, avec l'heure de l'observation satellite.`,
    h1: `Offres pour ${name}`,
    freeH: 'Gratuit',
    freeP: 'La carte et le verdict daté, avec l\'heure d\'observation. Au-delà de 36 h sans nouvelle lecture, le verdict est suspendu plutôt qu\'inventé.',
    story: 'Le Veilleur lit la mer avant toi et date la lecture : quelle plage choisir, laquelle éviter. Gratuit aujourd\'hui ; le pass ouvre demain.',
    cmpFree: 'Verdict daté du jour, plage par plage',
    cmpPass: 'Prévision 7 jours + alerte si ta plage bascule',
    cmpPro: 'Widget daté + alertes pour tes clients',
    take: 'Prendre',
    paidH: 'Payant — voyageurs',
    paidP: 'Un pass est un paiement unique, sans reconduction. Il ouvre la prévision des jours suivants et les alertes sur les plages couvertes de cette région.',
    proH: 'Hôtels, locations, clubs de plage',
    proP: `Après confirmation du paiement, un e-mail envoie le lien d'accès Pro, le code du widget à coller sur le site, et le moyen de résilier. Une question : utilise le formulaire ci-dessous, confirmé uniquement si le serveur l'enregistre.`,
    ctaMonth: 'Mensuel',
    ctaYear: 'Annuel',
    proRecap: (m,y)=>`Récap avant de payer : Mensuel sans engagement (prix sur le bouton), abonnement sans engagement, résiliable ; ou Annuel ${y} en un seul paiement pour 12 mois. Tout en ligne, sans appel ni rendez-vous. Alertes par e-mail (pas de SMS), verdict daté suspendu au-delà de 36 h sans nouvelle observation. Fiabilité validée en Martinique et en Guadeloupe ; dans cette région, la lecture satellite datée des plages couvertes, sans taux local validé pour l'instant.`,
    proCta: 'Voir le récap Pro et payer en ligne',
    formH: 'Une question avant de payer (facultatif)',
    hotel: 'Nom de l\'hôtel ou de l\'activité',
    email: 'Email',
    beach: 'Plage (facultatif)',
    send: 'Envoyer la demande',
    legal: 'La demande n\'est confirmée que si le serveur l\'enregistre. Aucun appel.',
    same: 'Les trois passes ouvrent exactement les mêmes fonctions — seule la durée change.',
    ctaPremium: (p) => `Voir les 3 passes — dès ${p} et payer en ligne`,
    howH: 'Comment ça marche, concrètement',
    how1: 'Tu choisis ton pass : 7 jours, 30 jours ou la saison (210 jours).',
    how2: 'Tu paies une seule fois par carte. Aucun abonnement, aucun renouvellement automatique.',
    how3: 'Ton accès s\'ouvre avec l\'email saisi au paiement : carte satellite, prévisions 7 jours, alertes.',
    termsL: 'CGV',
    refundL: 'Remboursement',
    privacyL: 'Confidentialité',
    mapL: 'Carte',
    passL: 'Pass',
    skipL: 'Aller au contenu',
    brand: 'Sargasses',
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
  const legalLink = (href, label) => href ? `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>` : ''
  const reassure = lang === 'es' ? 'Pago único · sin suscripción · nada que cancelar.' : lang === 'en' ? 'One-time payment · no subscription · nothing to cancel.' : 'Paiement unique · sans abonnement · rien à annuler.'
  const cards = passes.map((o) => {
    const days = lang === 'es' ? `${o.days} días` : lang === 'en' ? `${o.days} days` : `${o.days} jours`
    // PARCOURS UNIQUE (decision fondateur 2026-12-23) : les cartes B2C menent a
    // /premium/ (recap + email + Mollie), jamais directement a la caisse.
    // L'ancien href /api/mollie-pay ouvrait un paiement sans email ni recap,
    // en concurrence avec /premium/ (double chemin). Les CTA Pro (B2B, plus
    // bas) restent inchanges : c'est une autre offre.
    // CHOIX CONSERVE (2026-12-28) : la carte transmet le pass choisi en
    // ?pass= (whitelist stricte) pour que /premium/ le preselectionne et
    // aligne le prix du bouton Payer — avant, le choix etait perdu et le
    // pass 30 jours etait toujours preselectionne. Preselection visuelle
    // uniquement : aucun droit, aucun prix, aucun checkout modifie.
    const href = ['trip7', 'p30', 'season'].includes(o.pass) ? `/premium/?pass=${o.pass}` : '/premium/'
    const perDay = perDayLabel(o, lang)
    const cta = `${copy.take} ${days} — ${o.price}`
    return `<article${o.days === 30 ? ' class="is-stay"' : ''}><h3>${escapeHtml(o.price)}</h3><p>${days}</p>${perDay ? `<p class="perday">${escapeHtml(perDay)}</p>` : ''}<a class="oi-btn oi-btn--gold oi-btn--block" href="${escapeHtml(href)}">${escapeHtml(cta)}</a></article>`
  }).join('')
  return `<!DOCTYPE html>
<html lang="${lang}" data-oi-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(copy.title)}</title>
<meta name="description" content="${escapeHtml(copy.desc)}">
<link rel="canonical" href="https://${escapeHtml(domain)}/offres/">
${offresHreflangTags}
${shareMetaTags({ title: copy.title, description: copy.desc, url: `https://${domain}/offres/`, domain, lang })}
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
      "name": lang === 'en' ? `${p.days}-day pass - Sargassum ${name}` : lang === 'es' ? `Pase de ${p.days} días - Sargazo ${name}` : `Pass ${p.days} jours - Sargasses ${name}`,
      "description": lang === 'en' ? `${p.days} days of sargassum forecasts and alerts.` : lang === 'es' ? `${p.days} días de pronósticos de sargazo y alertas.` : `${p.days} jours d acces aux previsions sargasses et alertes.`,
      "url": `https://${domain}/premium/`,
      "brand": { "@type": "Brand", "name": `${copy.brand} ${name}` },
      "offers": {
        "@type": "Offer",
        "price": p.price.replace(/[^\d.,]/g, "").replace(",", "."),
        "priceCurrency": cur === "usd" ? "USD" : "EUR",
        "availability": "https://schema.org/InStock",
        "url": `https://${domain}/premium/`,
        "seller": { "@type": "Organization", "name": `${copy.brand} ${name}` },
        // Pass a paiement unique : la duree d acces est machine-readable,
        // sans laisser croire a un abonnement (aucun billingDuration ici).
        "eligibleDuration": { "@type": "QuantitativeValue", "value": p.days, "unitCode": "DAY" }
      }
    }
  })).concat([{
    "@type": "ListItem",
    "position": passes.length + 1,
    "item": {
      "@type": "Product",
      "name": `${copy.brand} Pro - ${name}`,
      "description": lang === 'en' ? "Professional access for hotels and beach clubs." : lang === 'es' ? "Acceso profesional para hoteles y clubs de playa." : "Acces professionnel hotels et clubs de plage.",
      "url": `https://${domain}/pro/`,
      "brand": { "@type": "Brand", "name": `Sargasses ${name}` },
      // Pro est un abonnement : mensuel ET annuel, chacun avec sa periode
      // de facturation machine-readable. Avant, seul le mensuel etait emis
      // sans periode — un agent le lisait comme un prix unique. Montants
      // inchanges, lus du catalogue commercial (PRO), aucun prix invente.
      "offers": [
        {
          "@type": "Offer",
          "name": lang === 'en' ? "Pro monthly" : lang === 'es' ? "Pro mensual" : "Pro mensuel",
          "price": String(pro.monthAmount),
          "priceCurrency": cur === "usd" ? "USD" : "EUR",
          "availability": "https://schema.org/InStock",
          "url": `https://${domain}/pro/`,
          "seller": { "@type": "Organization", "name": `${copy.brand} ${name}` },
          "priceSpecification": {
            "@type": "UnitPriceSpecification",
            "price": String(pro.monthAmount),
            "priceCurrency": cur === "usd" ? "USD" : "EUR",
            "billingDuration": "P1M"
          }
        },
        {
          "@type": "Offer",
          "name": lang === 'en' ? "Pro annual" : lang === 'es' ? "Pro anual" : "Pro annuel",
          "price": String(pro.yearAmount),
          "priceCurrency": cur === "usd" ? "USD" : "EUR",
          "availability": "https://schema.org/InStock",
          "url": `https://${domain}/pro/`,
          "seller": { "@type": "Organization", "name": `${copy.brand} ${name}` },
          "priceSpecification": {
            "@type": "UnitPriceSpecification",
            "price": String(pro.yearAmount),
            "priceCurrency": cur === "usd" ? "USD" : "EUR",
            "billingDuration": "P1Y"
          }
        }
      ]
    }
  }])
})}
</script>
<link rel="stylesheet" href="/fonts/fonts.css">
<link rel="stylesheet" href="${oiStylesheetHref()}">
<style>
${COMMERCIAL_CSS}
/* ── /offres/ : composition de la page (tokens --oi-*, aucun prix ici) ── */
.oi-alert{margin:var(--oi-s-4) 0}
.obs{margin:0;font-weight:700;font-size:14px;color:var(--oi-ink)}
.grid{display:grid;gap:var(--oi-s-3);margin:var(--oi-s-4) 0}
@media (min-width:768px){.grid{grid-template-columns:repeat(3,1fr)}}
#pass article{display:flex;flex-direction:column;gap:var(--oi-s-2);background:var(--oi-surface);border:1px solid var(--oi-line);border-radius:var(--oi-r-card);padding:var(--oi-s-4);box-shadow:var(--oi-shadow-1)}
#pass h3{font-family:var(--oi-font-mono);font-size:clamp(26px,6vw,32px);line-height:1;margin:0;color:var(--oi-ink);white-space:nowrap;letter-spacing:0;font-variant-numeric:tabular-nums}
.methods{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:var(--oi-s-3) 0}
.methods .m{border:1px solid var(--oi-line-strong);border-radius:6px;padding:3px 8px;font-size:14px;font-weight:800;letter-spacing:.03em;color:var(--oi-ink);background:var(--oi-surface)}
#pass p{margin:0;color:var(--oi-ink-2);font-size:14px}
#pass .perday{font-family:var(--oi-font-mono);color:var(--oi-ink-3)}
#pass a{margin-top:auto}
.oi-cta{margin:var(--oi-s-4) 0 var(--oi-s-2)}
.story{background:var(--oi-surface);border:2px solid var(--oi-ink);border-left:8px solid var(--oi-gold);border-radius:var(--oi-r-card);padding:var(--oi-s-4);margin:var(--oi-s-4) 0;box-shadow:var(--oi-shadow-1)}
.story p{margin:0;font-size:16px;line-height:1.5;color:var(--oi-ink)}
.cmp{display:grid;gap:var(--oi-s-2);margin:var(--oi-s-4) 0}
@media (min-width:768px){.cmp{grid-template-columns:repeat(3,1fr)}}
.cmp article{display:flex;align-items:baseline;gap:var(--oi-s-3);background:var(--oi-surface-2);border:1px solid var(--oi-line);border-radius:var(--oi-r-card);padding:var(--oi-s-3) var(--oi-s-4)}
.cmp strong{min-width:64px;font-size:15px;text-transform:uppercase;letter-spacing:.04em}
.cmp p{margin:0;font-size:15px;line-height:1.45;color:var(--oi-ink-2)}
.cmp .is-pass{border:2px solid var(--oi-gold);background:var(--oi-surface)}
#pass article.is-stay{border:2px solid var(--oi-gold)}
@media (max-width:767px){.story{padding:var(--oi-s-3);margin:var(--oi-s-3) 0}.story p{font-size:15px}.cmp{gap:var(--oi-s-1);margin:var(--oi-s-3) 0}.cmp article{padding:var(--oi-s-2) var(--oi-s-3)}.oi-section{margin:var(--oi-s-3) 0}.grid{margin:var(--oi-s-3) 0}#pass article{padding:var(--oi-s-3)}}
.note{font-size:14px;color:var(--oi-ink-2);margin:var(--oi-s-2) 0}
.oi-header .oi-brand{min-height:44px}
.note a[href^="#"]{display:inline-flex;align-items:center;min-height:44px}
#pass{scroll-margin-top:132px}
#how{margin-top:var(--oi-s-5)}
#how h3{margin:0 0 var(--oi-s-2)}
#how ol{margin:0;padding-left:var(--oi-s-5);font-size:14px;line-height:1.5;color:var(--oi-ink-2)}
#how li{margin-bottom:var(--oi-s-2)}
#pro{margin-top:var(--oi-s-6)}
#pro .oi-btn{margin-bottom:var(--oi-s-2)}
.lead-form{display:grid;gap:var(--oi-s-3);margin:var(--oi-s-3) 0;max-width:560px}
.lead-form label{display:grid;gap:6px;font-weight:800;font-size:14px;color:var(--oi-ink-2)}
.oi-section ul{padding-left:var(--oi-s-5);color:var(--oi-ink-2)}
</style>
</head>
<body class="oi">
<a class="oi-skip" href="#main">${escapeHtml(copy.skipL)}</a>
<header class="oi-header">
  <div class="oi-header__row">
    <a class="oi-brand" href="/">
      <span class="oi-brand__mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M3 15c3-4 6 2 9-2s6 2 9-2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 9c3-4 6 2 9-2s6 2 9-2" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".55"/></svg></span>
      <span class="oi-brand__name">${escapeHtml(copy.brand)} ${escapeHtml(name)}</span>
    </a>
    <div class="oi-header__tools">
      <a class="oi-icon-btn" href="/premium/"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/></svg>${escapeHtml(copy.passL)}</a>
      <a class="oi-icon-btn" href="/"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/></svg>${escapeHtml(copy.mapL)}</a>
    </div>
  </div>
</header>
<main id="main" class="oi-page">
<div class="oi-alert oi-alert--dated" role="status"><span class="oi-alert__dot" aria-hidden="true"></span><p class="obs">${obs}</p></div>
<h1>${escapeHtml(copy.h1)}</h1>
<div class="story"><p>${escapeHtml(copy.story)}</p></div>
<div class="cmp">
  <article><strong>${escapeHtml(copy.freeH)}</strong><p>${escapeHtml(copy.cmpFree)}</p></article>
  <article class="is-pass"><strong>Pass</strong><p>${escapeHtml(copy.cmpPass)}</p></article>
  <article><strong>Pro</strong><p>${escapeHtml(copy.cmpPro)}</p></article>
</div>
<section class="oi-section">
  <h2>${escapeHtml(copy.paidH)}</h2>
  <!-- anchor cible des liens de récupération de panier : la grille des passes B2C -->
  <div class="grid" id="pass">${cards}</div>
  <!-- Offre unique, sans doublon (2026-12-28) : les 3 cartes ci-dessus sont
       LA seule entrée /premium/ (chacune transmet son pass en ?pass=) ; le
       grand CTA générique « voir les 3 passes » dupliquait la grille et
       perdait le choix. Liens entrants /premium/ = 3 cartes + en-tête. -->
  <p class="methods" aria-label="${lang === 'es' ? 'Métodos de pago aceptados' : lang === 'en' ? 'Accepted payment methods' : 'Moyens de paiement acceptés'}"><span aria-hidden="true">🔒</span><span class="m">Mollie</span><span class="m">VISA</span><span class="m">Mastercard</span><span class="m">CB</span></p>
  <p class="note">${escapeHtml(copy.same)}</p>
  <p class="note">${escapeHtml(reassure)}</p>
  <p class="note">${escapeHtml(copy.paidP)}</p>
  <p class="note"><strong>${escapeHtml(copy.freeH)} —</strong> ${escapeHtml(copy.freeP)}</p>
</section>
<section id="how" class="oi-card oi-section">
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
  <!-- Pro honnete 2026-12-28 : recap + perimetre AVANT la caisse, un seul
       chemin vers /pro/pricing/ (recap detaille puis Mollie). Fini le double
       lien Mollie direct sans recap depuis /offres/. Prix/mecanisme inchanges. -->
  <p class="note">${escapeHtml(copy.proRecap(pro.month, pro.year))}</p>
  <p><a class="oi-btn oi-btn--ghost oi-btn--block" href="${lang === 'en' ? '/pro/en/pricing/#plan-pro' : lang === 'es' ? '/pro/es/pricing/#plan-pro' : '/pro/pricing/#plan-pro'}">${escapeHtml(copy.proCta)} · ${escapeHtml(pro.month)}${lang === 'en' ? '/month' : lang === 'es' ? '/mes' : '/mois'}</a></p>
  <h3>${escapeHtml(copy.formH)}</h3>
  <form class="lead-form" id="pro-question" data-sg-lead data-region="${escapeHtml(region.id || 'mq')}" data-lang="${lang}">
    <label>${escapeHtml(copy.hotel)}<input class="oi-input" name="organization" required maxlength="120"></label>
    <label>${escapeHtml(copy.email)}<input class="oi-input" name="email" type="email" required></label>
    <label>${escapeHtml(copy.beach)}<input class="oi-input" name="beach" maxlength="80"></label>
    <button class="oi-btn oi-btn--primary oi-btn--block" type="submit">${escapeHtml(copy.send)}</button>
  </form>
  <p class="note">${escapeHtml(copy.legal)} <a href="#pro-question">${escapeHtml(copy.formH)}</a></p>
</section>
${affiliateHtml(lang)}
</main>
<footer class="oi-foot">
  <div class="oi-foot__row">
    <span class="oi-foot__brand">${escapeHtml(copy.brand)} ${escapeHtml(name)}</span>
    <a href="${escapeHtml(termsHref)}">${escapeHtml(copy.termsL)}</a>
    ${legalLink(legalPages.refund, copy.refundL)}
    ${legalLink(legalPages.privacy, copy.privacyL)}
    <a href="/">${escapeHtml(copy.mapL)}</a>
  </div>
</footer>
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
