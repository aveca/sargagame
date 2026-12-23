'use strict'
/**
 * faq-page.cjs — Page /faq/ localisée des régions USD (404 prouvés en live
 * 2026-12-22 ~22:00 -04 sur puntacana/miami/cancun/tulum, 200 MQ/GP en FR).
 * Un visiteur EN/ES qui tape /faq/ — le slug universel — tombait sur la 404
 * au lieu des réponses avant paiement. Même mécanique que alerts-page.cjs :
 * génération au build (vite closeBundle, régions USD) + réécriture au
 * packaging (prepare-ftp), car le packaging purge/régénère une partie de
 * dist/ et une page build seule peut rester 404 en live (cas /veille/ #2027).
 *
 * Langue = offerLang(region) (en florida/puntacana, es rivieramaya/tulum),
 * slug unique /faq/, canonique auto-référente par domaine. MQ/GP : no-op,
 * leur /faq/ FR existante n'est pas touchée.
 *
 * Honnêteté : observation satellite DATÉE (état partagé alerts-page,
 * verdict suspendu ≥ 36 h, jamais « temps réel »), prix des 3 passes
 * dérivés de commercial-catalog (aucun montant en dur), aucun « jours
 * gratuits », aucune promesse de remboursement (renvoi à la page légale).
 */
const fs = require('fs')
const path = require('path')
const { B2C, currencyOf, offerLang } = require('./commercial-catalog.cjs')
const { observationState } = require('./alerts-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const SLUG = 'faq'

function loadObservation(regionId) {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'public/api/copernicus', regionId, 'sargassum.json'), 'utf-8'))
  } catch { return null }
}

function content(lang, regionName, obs, passes) {
  const date = obs.ts ? new Date(obs.ts).toISOString().slice(0, 10) : null
  const age = obs.ageH == null ? null : Math.max(1, Math.round(obs.ageH))
  const priceList = passes.map(p => `${p.days} ${lang === 'es' ? 'días' : 'days'} · ${p.price}`).join(' — ')
  const p30 = passes.find(p => p.pass === 'p30')
  if (lang === 'es') return {
    title: `Preguntas frecuentes — sargazo en ${regionName}, pase y alertas`,
    desc: `Respuestas antes de pagar: qué es gratis, qué abre el pase, cómo llega el acceso y cómo fechamos la observación satelital en ${regionName}.`,
    back: 'Volver al mapa', lbl: 'Preguntas frecuentes',
    h1: `Antes de pagar, <em>sin letra pequeña</em>`,
    lead: `Lo esencial sobre el mapa de sargazo de ${regionName}: qué ves gratis, qué añade el pase y cómo tratamos la fecha de la observación.`,
    obsTitle: 'Última observación publicada',
    obs: obs.state === 'suspended'
      ? `Observación del ${date} suspendida: supera las 36 h, así que no mostramos ningún veredicto como si fuera actual. La próxima observación diaria lo reactivará.`
      : obs.state === 'unknown'
        ? 'Sin observación satelital publicable por ahora: preferimos decirlo a inventar un estado.'
        : `Observación satelital del ${date} (hace unas ${age} h). Es un veredicto datado, no en directo: la cadencia de la fuente es diaria.`,
    qa: [
      ['¿Qué puedo ver gratis?', 'El mapa y el veredicto de hoy playa por playa, cuando la observación satelital es válida. El pase abre el pronóstico de los días siguientes y las alertas.'],
      ['¿Es una suscripción?', `No. Pagas una vez y el acceso dura lo elegido (${priceList}), luego se detiene. Sin renovación automática, nada que cancelar.`],
      ['¿Cómo recibo el acceso?', 'Justo después del pago: tu acceso llega por email, a la dirección que indiques al pagar. Guarda ese email, es tu llave.'],
      ['¿Qué duración elijo?', 'Los tres pases abren exactamente lo mismo; solo cambia la duración. 7 días para un viaje, 30 días para un mes en la zona, 210 días para toda la temporada.'],
      ['¿Y si la observación satelital es antigua?', 'El veredicto se suspende y la fecha de la observación sigue visible: no se inventa ningún estado, ni siquiera con pase. Más allá de 36 h, preferimos pausar a fingir frescura.'],
      ['¿Las alertas son instantáneas?', 'No, y no lo pretendemos: la fuente satelital publica una observación diaria. Cada aviso lleva la fecha y la edad reales de la observación.'],
      ['¿Puedo pedir un reembolso?', 'Las condiciones están en la página de reembolso, enlazada abajo. Léela antes de pagar: es la que vale.'],
      ['¿Y para hoteles o profesionales?', 'El plan Pro está pensado para quienes reciben viajeros: pronóstico, alertas y seguimiento para tus playas. Detalles en la página Pro, enlazada abajo.'],
    ],
    cta: `Ver el pase — ${p30.days} días, ${p30.price} una vez →`,
    ctaNote: 'Pago único, sin suscripción. El precio mostrado es el precio cobrado.',
    links: [
      ['/offres/', 'Comparar los pases'],
      ['/es/alertas-sargazo/', 'Cómo funcionan las alertas'],
      ['/fiabilidad/', 'Método y fiabilidad'],
      ['/reembolso/', 'Política de reembolso'],
      ['/pro/', 'Pro para hoteles'],
    ],
    foot: 'Observación satelital datada · cadencia diaria · nunca presentado como directo',
  }
  return {
    title: `FAQ — sargassum in ${regionName}, passes and alerts`,
    desc: `Answers before you pay: what is free, what the pass unlocks, how access arrives and how we date the satellite observation in ${regionName}.`,
    back: 'Back to the map', lbl: 'Frequently asked questions',
    h1: `Before you pay, <em>no small print</em>`,
    lead: `The essentials about the ${regionName} sargassum map: what you see for free, what the pass adds and how we handle the observation date.`,
    obsTitle: 'Latest published observation',
    obs: obs.state === 'suspended'
      ? `Observation from ${date} suspended: it is over 36 hours old, so we show no verdict as if it were current. The next daily observation will reactivate it.`
      : obs.state === 'unknown'
        ? 'No publishable satellite observation right now: we would rather say so than invent a status.'
        : `Satellite observation from ${date} (about ${age} h ago). This is a dated verdict, not a live feed: the source publishes daily.`,
    qa: [
      ['What can I see for free?', 'The map and today’s verdict beach by beach, when the satellite observation is valid. The pass opens the following days’ forecast and the alerts.'],
      ['Is this a subscription?', `No. You pay once and access lasts as long as you chose (${priceList}), then it stops. No automatic renewal, nothing to cancel.`],
      ['How do I get access?', 'Right after payment: your access is sent by email, to the address you enter when paying. Keep that email, it is your key.'],
      ['Which duration should I pick?', 'All three passes unlock exactly the same features; only the duration changes. 7 days for a trip, 30 days for a month on site, 210 days for the whole season.'],
      ['What if the satellite observation is old?', 'The verdict is paused and the observation date stays visible: no status is invented, even for passes. Beyond 36 hours we would rather pause than fake freshness.'],
      ['Are the alerts instant?', 'No, and we do not pretend otherwise: the satellite source publishes one observation a day. Every alert carries the real date and age of the observation.'],
      ['Can I get a refund?', 'The conditions are on the refund page, linked below. Read it before paying: that is the one that counts.'],
      ['What about hotels and pros?', 'The Pro plan is built for people hosting travellers: forecast, alerts and tracking for your beaches. Details on the Pro page, linked below.'],
    ],
    cta: `See the pass — ${p30.days} days, ${p30.price} once →`,
    ctaNote: 'One-time payment, no subscription. The price shown is the price charged.',
    links: [
      ['/offres/', 'Compare the passes'],
      ['/en/sargassum-alerts/', 'How the alerts work'],
      ['/reliability/', 'Method and reliability'],
      ['/refund/', 'Refund policy'],
      ['/pro/', 'Pro for hotels'],
    ],
    foot: 'Dated satellite observation · daily cadence · never presented as live',
  }
}

function renderPage({ lang, region, obs, passes }) {
  const c = content(lang, region.name, obs, passes)
  const canonical = `https://${region.domain}/${SLUG}/`
  const siteName = lang === 'es' ? `Sargazo ${region.name}` : `Sargassum ${region.name}`
  const ldFaq = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: c.qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) })
  const qa = c.qa.map(([q, a]) => `<div class="qa"><h2>${esc(q)}</h2><p>${esc(a)}</p></div>`).join('\n')
  const links = c.links.map(([href, label]) => `<a class="rel" href="${href}">${esc(label)} →</a>`).join('\n')
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.desc)}"/>
<link rel="canonical" href="${canonical}"/>
<link rel="alternate" hreflang="${lang}" href="${canonical}"/>
<link rel="alternate" hreflang="x-default" href="${canonical}"/>
<link rel="icon" type="image/svg+xml" href="/favicon.svg"/>
<meta property="og:title" content="${esc(c.title)}"/>
<meta property="og:description" content="${esc(c.desc)}"/>
<meta property="og:url" content="${canonical}"/>
<meta property="og:type" content="website"/>
<meta property="og:site_name" content="${esc(siteName)}"/>
<script type="application/ld+json">${ldFaq}</script>
<style>
  :root{--ink:#0d0b14;--card:#0B2230;--gold:#FFC72C;--teal:#1c7fb0;--mut:rgba(255,255,255,.62);--line:rgba(255,255,255,.09)}
  *{margin:0;padding:0;box-sizing:border-box}
  body{background:var(--ink);color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;line-height:1.6}
  .page{max-width:560px;margin:0 auto;padding:0 22px calc(40px + env(safe-area-inset-bottom))}
  .tb{display:flex;align-items:center;justify-content:space-between;padding:calc(14px + env(safe-area-inset-top)) 0 14px}
  .tb a{color:#fff;text-decoration:none;font-size:13px;font-weight:600;opacity:.85}
  .wordmark{font-weight:800;font-size:11px;letter-spacing:.16em;opacity:.85}
  h1{font-size:clamp(30px,7vw,42px);line-height:1.02;text-transform:uppercase;letter-spacing:-.01em;margin:34px 0 12px;font-weight:900}
  h1 em{font-style:normal;color:var(--gold)}
  .lead{color:var(--mut);font-size:15px;max-width:460px}
  section{margin-top:40px;padding-top:30px;border-top:1px solid var(--line)}
  .lbl{font-size:10.5px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--gold);margin-bottom:10px}
  p{color:var(--mut);font-size:14px;margin-bottom:10px}
  .obs{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--gold);border-radius:0 12px 12px 0;padding:14px 16px}
  .obs h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px}
  .obs p{margin:0}
  .qas{display:flex;flex-direction:column;gap:12px}
  .qa{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 18px}
  .qa h2{font-size:15.5px;font-weight:800;color:#fff;margin-bottom:6px;line-height:1.3}
  .qa p{font-size:13.5px;margin-bottom:0}
  .cta{display:inline-block;margin-top:18px;background:var(--gold);color:var(--ink);font-weight:800;font-size:14px;padding:13px 22px;border-radius:16px;text-decoration:none}
  .note{font-size:12.5px;margin-top:10px}
  .rels{display:flex;flex-direction:column;gap:10px;margin-top:6px}
  .rel{color:var(--teal);text-decoration:none;font-size:14px;font-weight:600}
  .foot{margin-top:54px;padding-top:24px;border-top:1px solid var(--line);text-align:center;font-size:11px;color:rgba(255,255,255,.38)}
</style>
</head>
<body>
<div class="page">
  <div class="tb"><a href="/">←&nbsp;${esc(c.back)}</a><span class="wordmark">${esc(siteName.toUpperCase())}</span></div>
  <div class="lbl" style="margin-top:26px">${esc(c.lbl)}</div>
  <h1>${c.h1}</h1>
  <p class="lead">${esc(c.lead)}</p>
  <section>
    <div class="obs"><h2>${esc(c.obsTitle)}</h2><p>${esc(c.obs)}</p></div>
    <a class="cta" data-testid="faq-pass-cta" href="/premium/?utm_source=faq_${lang}&amp;utm_medium=landing">${esc(c.cta)}</a>
    <p class="note">${esc(c.ctaNote)}</p>
  </section>
  <section>
    <div class="qas">
${qa}
    </div>
  </section>
  <section>
    <div class="rels">
${links}
    </div>
  </section>
  <div class="foot">${esc(siteName.toUpperCase())} · ${esc(c.foot)}</div>
</div>
</body>
</html>
`
}

function appendToRegionSitemap(distDir, domain, slug) {
  const p = path.join(distDir, 'sitemap.xml')
  let xml
  try { xml = fs.readFileSync(p, 'utf-8') } catch { return false }
  const loc = `https://${domain}/${slug}/`
  if (xml.includes(loc)) return true
  const today = new Date().toISOString().slice(0, 10)
  xml = xml.replace('</urlset>', `  <url><loc>${loc}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq></url>\n</urlset>`)
  fs.writeFileSync(p, xml, 'utf-8')
  return true
}

/** Entrée unique. region null / mq / gp → no-op. Idempotente (build + packaging). */
function generateFaqPage(region, distDir, now = Date.now()) {
  if (!region || region.id === 'mq' || region.id === 'gp') return []
  const lang = offerLang(region)
  if (lang !== 'en' && lang !== 'es') return []
  const passes = B2C[currencyOf(region)]
  const obs = observationState(loadObservation(region.id), now)
  const dir = path.join(distDir, SLUG)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), renderPage({ lang, region, obs, passes }), 'utf-8')
  appendToRegionSitemap(distDir, region.domain, SLUG)
  console.log(`   → /${SLUG}/ générée (${region.id}, ${lang}, observation ${obs.state})`)
  return [SLUG]
}

module.exports = { generateFaqPage, renderPage, SLUG }
