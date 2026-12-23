'use strict'
/**
 * alerts-page.cjs — Pages alertes localisées des régions USD (404 prouvés
 * 2026-12-22 : /en/sargassum-alerts/ Miami et /es/alertas-sargazo/ Tulum,
 * en fait les 4 domaines EN/ES sur les 2 variantes, MQ/GP étant servies).
 * Même mécanique que health-page.cjs (vite closeBundle IS_NEW_REGION) +
 * réécriture au packaging (prepare-ftp) : le préfixe de la langue PRIMAIRE
 * (/en/ Miami, /es/ Tulum) est purgé par prepare-ftp (landing MQ), donc la
 * page générée au build seule resterait 404 en live — cas vécu /veille/ #2027.
 *
 * Honnêteté : observation satellite DATÉE (âge réel, jamais « temps réel »),
 * verdict suspendu au-delà de 36 h (contrat fondateur 2026-12-21), cadence
 * quotidienne énoncée. Prix CTA dérivé de commercial-catalog (B2C usd p30),
 * aucun montant en dur, aucun « jours gratuits ». MQ/GP : no-op.
 */
const fs = require('fs')
const path = require('path')
const { B2C, currencyOf } = require('./commercial-catalog.cjs')
const { PUBLIC_SHOWABLE_MINUTES } = require('./satellite-freshness.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const SLUGS = { en: 'en/sargassum-alerts', es: 'es/alertas-sargazo' }

/** État daté de l'observation régionale — jamais présenté comme du direct. */
function observationState(data, now = Date.now()) {
  const ts = data && String(data.source ?? '').toLowerCase() === 'erddap-live'
    ? Date.parse(String(data.erddapTimestamp ?? '')) : NaN
  if (!Number.isFinite(ts) || ts <= 0 || ts > now) return { state: 'unknown', ts: null, ageH: null }
  const ageMin = (now - ts) / 60000
  if (data.stale === true || ageMin >= PUBLIC_SHOWABLE_MINUTES) return { state: 'suspended', ts, ageH: ageMin / 60 }
  return { state: ageMin >= 720 ? 'dated' : 'fresh', ts, ageH: ageMin / 60 }
}

function loadObservation(regionId) {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'public/api/copernicus', regionId, 'sargassum.json'), 'utf-8'))
  } catch { return null }
}

function content(lang, regionName, obs, pass) {
  const date = obs.ts ? new Date(obs.ts).toISOString().slice(0, 10) : null
  const age = obs.ageH == null ? null : Math.max(1, Math.round(obs.ageH))
  if (lang === 'es') return {
    title: `Alertas de sargazo en ${regionName} — aviso datado, sin humo`,
    desc: `Alertas de sargazo para ${regionName}: observación satelital diaria, siempre fechada con su edad real. Entérate antes de ir a la playa.`,
    back: 'Volver al mapa', lbl: 'Alertas · observación datada',
    h1: `Alertas de sargazo en <em>${esc(regionName)}</em>`,
    lead: 'Un satélite observa la costa cada día. Cuando una nueva observación cambia el estado de tus playas, lo sabes — con la fecha y la edad reales de la observación, nunca disfrazado de directo.',
    obsTitle: 'Última observación publicada',
    obs: obs.state === 'suspended'
      ? `Observación del ${date} suspendida: supera las 36 h, así que no mostramos ningún veredicto como si fuera actual. La próxima observación diaria lo reactivará.`
      : obs.state === 'unknown'
        ? 'Sin observación satelital publicable por ahora: preferimos decirlo a inventar un estado.'
        : `Observación satelital del ${date} (hace unas ${age} h). Es un veredicto datado, no en directo: la cadencia de la fuente es diaria.`,
    howTitle: 'Cómo funciona',
    how: [
      ['1 · Observación diaria', 'Copernicus/ERDDAP publica una observación por día; la fechamos siempre.'],
      ['2 · Veredicto por playa', 'Cada playa recibe un estado limpio / moderado / evitar a partir de esa observación.'],
      ['3 · Aviso cuando cambia', 'La vigilancia gratuita te avisa por email; el pase añade el pronóstico de 7 días para planificar.'],
    ],
    cta: `Alertas + pronóstico 7 días — ${pass.days} días, ${pass.price} →`,
    ctaNote: 'Pago único, sin suscripción. El precio mostrado es el precio cobrado.',
    free: 'O empieza con la vigilancia gratuita por email →',
    faq: [
      ['¿Las alertas son instantáneas?', 'No, y no lo pretendemos: la fuente satelital publica una observación diaria. Cada aviso lleva la fecha y la edad reales de la observación; más allá de 36 h, el veredicto se suspende en lugar de fingir frescura.'],
      ['¿Qué añade el pase?', `El pronóstico de 7 días playa por playa y el acceso completo durante ${pass.days} días, en un solo pago de ${pass.price}, sin suscripción.`],
    ],
    foot: 'Observación satelital datada · cadencia diaria · nunca presentado como directo',
  }
  return {
    title: `Sargassum alerts in ${regionName} — dated observation alerts`,
    desc: `Sargassum alerts for ${regionName}: a daily satellite observation, always dated with its real age. Know before you go to the beach.`,
    back: 'Back to the map', lbl: 'Alerts · dated observation',
    h1: `Sargassum alerts in <em>${esc(regionName)}</em>`,
    lead: 'A satellite watches the coast every day. When a new observation changes the status of your beaches, you hear about it — with the real date and age of the observation, never dressed up as live.',
    obsTitle: 'Latest published observation',
    obs: obs.state === 'suspended'
      ? `Observation from ${date} suspended: it is over 36 hours old, so we show no verdict as if it were current. The next daily observation will reactivate it.`
      : obs.state === 'unknown'
        ? 'No publishable satellite observation right now: we would rather say so than invent a status.'
        : `Satellite observation from ${date} (about ${age} h ago). This is a dated verdict, not a live feed: the source publishes daily.`,
    howTitle: 'How it works',
    how: [
      ['1 · Daily observation', 'Copernicus/ERDDAP publishes one observation a day; we always date it.'],
      ['2 · Verdict per beach', 'Each beach gets a clean / moderate / avoid status from that observation.'],
      ['3 · Told when it changes', 'The free watch emails you; the pass adds the 7-day forecast so you can plan ahead.'],
    ],
    cta: `Alerts + 7-day forecast — ${pass.days} days, ${pass.price} →`,
    ctaNote: 'One-time payment, no subscription. The price shown is the price charged.',
    free: 'Or start with the free email watch →',
    faq: [
      ['Are the alerts instant?', 'No, and we do not pretend otherwise: the satellite source publishes one observation a day. Every alert carries the real date and age of the observation; beyond 36 hours the verdict is suspended instead of faking freshness.'],
      ['What does the pass add?', `The 7-day forecast beach by beach and full access for ${pass.days} days, in one payment of ${pass.price}, with no subscription.`],
    ],
    foot: 'Dated satellite observation · daily cadence · never presented as live',
  }
}

function renderPage({ lang, region, obs, pass }) {
  const c = content(lang, region.name, obs, pass)
  const slug = SLUGS[lang]
  const canonical = `https://${region.domain}/${slug}/`
  const siteName = lang === 'es' ? `Sargazo ${region.name}` : `Sargassum ${region.name}`
  const ldFaq = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: c.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) })
  const how = c.how.map(([t, d]) => `<div class="qa"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('\n')
  const faq = c.faq.map(([q, a]) => `<div class="qa"><h3>${esc(q)}</h3><p>${esc(a)}</p></div>`).join('\n')
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.desc)}"/>
<link rel="canonical" href="${canonical}"/>
<link rel="alternate" hreflang="en" href="https://${region.domain}/${SLUGS.en}/"/>
<link rel="alternate" hreflang="es" href="https://${region.domain}/${SLUGS.es}/"/>
<link rel="alternate" hreflang="x-default" href="https://${region.domain}/${SLUGS[region.primaryLang === 'es' ? 'es' : 'en']}/"/>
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
  h2{font-size:22px;text-transform:uppercase;letter-spacing:-.01em;margin-bottom:8px;font-weight:800}
  p{color:var(--mut);font-size:14px;margin-bottom:10px}
  .obs{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--gold);border-radius:0 12px 12px 0;padding:14px 16px}
  .obs p{margin:0}
  .qas{display:flex;flex-direction:column;gap:12px;margin-top:14px}
  .qa{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 18px}
  .qa h3{font-size:15.5px;font-weight:800;color:#fff;margin-bottom:6px;line-height:1.3}
  .qa p{font-size:13.5px;margin-bottom:0}
  .cta{display:inline-block;margin-top:18px;background:var(--gold);color:var(--ink);font-weight:800;font-size:14px;padding:13px 22px;border-radius:16px;text-decoration:none}
  .note{font-size:12.5px;margin-top:10px}
  .free{display:inline-block;margin-top:14px;color:var(--teal);text-decoration:none;font-size:13.5px;font-weight:600}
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
    <h2>${esc(c.obsTitle)}</h2>
    <div class="obs"><p>${esc(c.obs)}</p></div>
    <a class="cta" data-testid="alerts-pass-cta" href="/premium/?utm_source=alerts_${lang}&amp;utm_medium=landing">${esc(c.cta)}</a>
    <p class="note">${esc(c.ctaNote)}</p>
    <a class="free" href="/veille/?utm_source=alerts_${lang}">${esc(c.free)}</a>
  </section>
  <section>
    <h2>${esc(c.howTitle)}</h2>
    <div class="qas">
${how}
    </div>
  </section>
  <section>
    <div class="qas">
${faq}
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
function generateAlertsPages(region, distDir, now = Date.now()) {
  if (!region || region.id === 'mq' || region.id === 'gp') return []
  const pass = B2C[currencyOf(region)].find(o => o.pass === 'p30')
  const obs = observationState(loadObservation(region.id), now)
  const written = []
  for (const lang of ['en', 'es']) {
    const dir = path.join(distDir, SLUGS[lang])
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), renderPage({ lang, region, obs, pass }), 'utf-8')
    appendToRegionSitemap(distDir, region.domain, SLUGS[lang])
    written.push(SLUGS[lang])
  }
  console.log(`   → /${SLUGS.en}/ + /${SLUGS.es}/ générées (${region.id}, observation ${obs.state})`)
  return written
}

module.exports = { generateAlertsPages, observationState, renderPage, SLUGS }
