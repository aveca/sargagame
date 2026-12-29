'use strict'

const fs = require('fs')
const path = require('path')
const { B2C, PRO, offerLang, currencyOf } = require('./commercial-catalog.cjs')
// Seuils publics : source unique scripts/lib/satellite-freshness.cjs. Ne jamais
// recopier 720/2160 ici — une copie peut dériver en silence d'une surface à
// l'autre. Le SLA opérationnel pipeline (900 min) ne pilote PAS ce libellé
// public : à 15 h 28 d'âge (cadence quotidienne normale) il affichait encore
// « Donnée satellite non actualisée » sur les 6 homes + /offres/ après #2029
// (incident 2026-12-21 23:28 -04). Contrat public : <12 h courant, 12–36 h
// verdict daté avec date réelle, >=36 h/futur/invalide suspension honnête.
const { PUBLIC_SHOWABLE_MINUTES, PUBLIC_DATED_FROM_MINUTES } = require('./satellite-freshness.cjs')

// Mention publique selon l'âge réel de l'observation (jamais updatedAt).
// 12–36 h : « verdict daté, pas en direct » — honnête sans le vocabulaire
// d'alarme (« non actualisée »/« périmé »/« en retard ») réservé à >=36 h.
function observationNotice(ageMin, lang) {
  if (Number.isFinite(ageMin) && ageMin >= 0 && ageMin < PUBLIC_DATED_FROM_MINUTES) return ''
  if (Number.isFinite(ageMin) && ageMin >= PUBLIC_DATED_FROM_MINUTES && ageMin < PUBLIC_SHOWABLE_MINUTES) {
    return lang === 'es'
      ? ' Veredicto fechado, no en directo.'
      : lang === 'en'
        ? ' Dated verdict, not live.'
        : ' Verdict daté, pas en direct.'
  }
  return lang === 'es'
    ? ' Dato satelital no actualizado.'
    : lang === 'en'
      ? ' Satellite data not updated.'
      : ' Donnée satellite non actualisée.'
}

function readObservationIso(root, regionId) {
  const files = []
  if (regionId) files.push(path.join(root, 'public/api/copernicus', regionId, 'sargassum.json'))
  files.push(path.join(root, 'public/api/copernicus/sargassum.json'))
  for (const file of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
      const iso = raw && raw.erddapTimestamp
      const t = Date.parse(String(iso || ''))
      if (Number.isFinite(t)) return new Date(t).toISOString()
    } catch (_) {}
  }
  return null
}

function formatObservation(iso, lang) {
  if (!iso) {
    return lang === 'es'
      ? 'Hora de la última observación satelital: no disponible en este build (ninguna fecha inventada).'
      : lang === 'en'
        ? 'Latest satellite observation time: unavailable in this build (no date invented).'
        : 'Heure de la dernière observation satellite : indisponible dans ce build (aucune date inventée).'
  }
  const when = new Intl.DateTimeFormat(lang === 'es' ? 'es' : lang === 'en' ? 'en-GB' : 'fr-FR', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC',
  }).format(new Date(iso))
  const ageMin = (Date.now() - new Date(iso).getTime()) / 60000
  // Avis de péremption SANS l'horodatage ISO brut : la date formatée (« when »
  // + « UTC ») est déjà dans la phrase principale ; l'ISO ne doit jamais être
  // affiché à l'utilisateur (audit 2026-12-07 : « 2026-12-06T12:00:00.000Z »
  // sur les /offres/ des six domaines).
  const notice = observationNotice(ageMin, lang)
  return (lang === 'es'
    ? `Última observación satelital: ${when} UTC.`
    : lang === 'en'
      ? `Latest satellite observation: ${when} UTC.`
      : `Dernière observation satellite : ${when} UTC.`) + notice
}

// Variante HTML de formatObservation : même texte visible (jamais d'ISO brut
// affiché), mais la date formatée est enveloppée dans <time datetime="ISO">.
// Le gate predeploy (scripts/autopilot/check-predeploy-satellite-freshness.cjs)
// exige le jour ISO dans le site préparé pour autoriser le stale étiqueté ;
// l'attribut machine-readable satisfait le gate sans réafficher l'horodatage
// brut aux utilisateurs. À utiliser aux points d'injection HTML (first-paint,
// offres) — NE PAS passer le résultat dans escapeHtml().
function formatObservationHtml(iso, lang) {
  if (!iso || !Number.isFinite(Date.parse(String(iso)))) return escapeHtml(formatObservation(null, lang))
  const when = new Intl.DateTimeFormat(lang === 'es' ? 'es' : lang === 'en' ? 'en-GB' : 'fr-FR', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC',
  }).format(new Date(iso))
  const ageMin = (Date.now() - new Date(iso).getTime()) / 60000
  const notice = observationNotice(ageMin, lang)
  const timeHtml = `<time datetime="${escapeHtml(iso)}">${escapeHtml(when)}</time>`
  return (lang === 'es'
    ? `Última observación satelital: ${timeHtml} UTC.`
    : lang === 'en'
      ? `Latest satellite observation: ${timeHtml} UTC.`
      : `Dernière observation satellite : ${timeHtml} UTC.`) + escapeHtml(notice)
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// langOverride : force la langue du premier peint quand la page servie n'est pas
// dans la langue primaire de la région (hubs /en/ et /es/ d'un domaine MQ/GP).
// Sans override, la langue vient de la région (comportement historique).
function firstPaintInner(region, iso, langOverride) {
  const lang = langOverride || offerLang(region || { id: 'mq' })
  const cur = currencyOf(region || { currency: 'EUR' })
  const name = (region && region.name) || 'Martinique'
  const pro = PRO[cur]
  const stay = B2C[cur].find((o) => o.pass === 'p30')
  const trip = B2C[cur].find((o) => o.pass === 'trip7')
  // Conversion premier peint froid (mesuré live 2026-12-28 23:35-23:49 -04) :
  // le CTA principal était Pro (79 €) et le seul pass B2C le 30 j — le pass
  // 7 j, entrée la moins chère, était absent du premier écran. Ordre B2C
  // d'abord : trip7 présélectionné en principal, p30 en secondaire, Pro en
  // lien texte. Prix inchangés, lus du catalogue commercial.
  const obs = formatObservationHtml(iso, lang)
  const place = escapeHtml(name)
  // Valeur gratuite d'abord (défaut live 2026-12-28 23:35-23:49 -04, fallback
  // DOM 9-10 plages vs 53/53 dans l'UI) : le premier peint annonçait « verdict
  // du jour gratuit » sans aucun lien gratuit — seuls les CTA payants étaient
  // tappables avant le bundle JS. Lien hub régional (vérifié HTTP 200 le
  // 2026-12-29 sur les 6 domaines ; les hubs cross-langue sont en 404, d'où le
  // choix par région et non par langue) AVANT les passes : l'utilisateur voit
  // d'abord ses plages, le pass vend ensuite demain/plan B.
  const hub = { mq: '/plages/', gp: '/plages/', florida: '/beaches/', puntacana: '/beaches/', rivieramaya: '/playas/', tulum: '/playas/' }[(region && region.id) || 'mq'] || '/plages/'
  // ── CONTRAT DE PLAN DU DOCUMENT (SG-P1-002) ───────────────────────────────
  // Ce premier peint (#sg-first) est un écran de chargement : React le retire
  // au montage et l'app rend alors son propre <h1>. Il ne doit donc JAMAIS
  // contenir de <h1>, sinon le document servi en compte deux (mesuré sur les
  // 6 accueils : #sg-first + le <noscript> SEO). Le titre d'écran de chargement
  // reste un <p> strictement identique à l'œil — aucune perte d'information.
  // Test verrou : tests/unit/first-paint-document-outline.test.cjs
  if (lang === 'es') {
    return `<p style="margin:0 0 8px;font:800 26px/1.05 system-ui,sans-serif;color:#f4efe4">El estado de cada playa de ${place}, con la hora del satélite.</p>
<p style="margin:0 0 8px;font:800 13px/1.3 system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#FFC72C">Mañana y plan B, antes de salir</p>
<p style="margin:0 0 12px;font:600 15px/1.45 system-ui,sans-serif;color:#f4efe4">${obs} El veredicto del día es gratis cuando la observación es válida. El pronóstico de los días siguientes es un pase de pago único, desde ${escapeHtml(trip.price)} / 7 días (30 días: ${escapeHtml(stay.price)}).</p>
<p style="margin:0 0 12px"><a href="${hub}?utm_source=firstpaint_free" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border-radius:12px;background:#f4efe4;color:#1a1408;font:800 15px/1 system-ui,sans-serif;text-decoration:none">Ver las playas y el veredicto gratis de hoy →</a></p>
<p style="margin:0;display:flex;flex-wrap:wrap;gap:8px;justify-content:center">
<a href="/?paywall=1&amp;pass=trip7&amp;utm_source=landing_pass" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border-radius:12px;background:#FFC72C;color:#1a1408;font:800 15px/1 system-ui,sans-serif;text-decoration:none">Pase 7 días ${escapeHtml(trip.price)}</a>
<a href="/?paywall=1&amp;pass=p30&amp;utm_source=landing_pass" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border-radius:12px;border:2px solid #FFC72C;color:#FFC72C;font:800 15px/1 system-ui,sans-serif;text-decoration:none">Pase 30 días ${escapeHtml(stay.price)}</a>
</p>
<p style="margin:10px 0 0;font:600 13px/1.4 system-ui,sans-serif"><a href="/offres/#pro" style="color:#FFC72C">Pro para hoteles y clubs — ${escapeHtml(pro.month)}/mes / ${escapeHtml(pro.year)}/año</a>
</p>`
  }
  if (lang === 'en') {
    return `<p style="margin:0 0 8px;font:800 26px/1.05 system-ui,sans-serif;color:#f4efe4">Every ${place} beach, with the satellite time on it.</p>
<p style="margin:0 0 8px;font:800 13px/1.3 system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#FFC72C">Tomorrow and plan B, before you leave</p>
<p style="margin:0 0 12px;font:600 15px/1.45 system-ui,sans-serif;color:#f4efe4">${obs} Today's verdict is free when the observation is valid. Later days are a one-time pass, from ${escapeHtml(trip.price)} / 7 days (30 days: ${escapeHtml(stay.price)}).</p>
<p style="margin:0 0 12px"><a href="${hub}?utm_source=firstpaint_free" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border-radius:12px;background:#f4efe4;color:#1a1408;font:800 15px/1 system-ui,sans-serif;text-decoration:none">See the beaches and today’s free verdict →</a></p>
<p style="margin:0;display:flex;flex-wrap:wrap;gap:8px;justify-content:center">
<a href="/?paywall=1&amp;pass=trip7&amp;utm_source=landing_pass" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border-radius:12px;background:#FFC72C;color:#1a1408;font:800 15px/1 system-ui,sans-serif;text-decoration:none">7-day pass ${escapeHtml(trip.price)}</a>
<a href="/?paywall=1&amp;pass=p30&amp;utm_source=landing_pass" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border-radius:12px;border:2px solid #FFC72C;color:#FFC72C;font:800 15px/1 system-ui,sans-serif;text-decoration:none">30-day pass ${escapeHtml(stay.price)}</a>
</p>
<p style="margin:10px 0 0;font:600 13px/1.4 system-ui,sans-serif"><a href="/offres/#pro" style="color:#FFC72C">Pro for hotels & beach clubs — ${escapeHtml(pro.month)}/mo / ${escapeHtml(pro.year)}/yr</a>
</p>`
  }
  return `<p style="margin:0 0 8px;font:800 26px/1.05 system-ui,sans-serif;color:#f4efe4">L'état de chaque plage de ${place}, avec l'heure du satellite.</p>
<p style="margin:0 0 8px;font:800 13px/1.3 system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#FFC72C">Demain et plan B, avant de partir</p>
<p style="margin:0 0 12px;font:600 15px/1.45 system-ui,sans-serif;color:#f4efe4">${obs} Le verdict du jour est gratuit quand l'observation est valide. Les jours suivants sont un pass à paiement unique, dès ${escapeHtml(trip.price)} / 7 jours (30 jours : ${escapeHtml(stay.price)}).</p>
<p style="margin:0 0 12px"><a href="${hub}?utm_source=firstpaint_free" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border-radius:12px;background:#f4efe4;color:#1a1408;font:800 15px/1 system-ui,sans-serif;text-decoration:none">Voir les plages et le verdict gratuit du jour →</a></p>
<p style="margin:0;display:flex;flex-wrap:wrap;gap:8px;justify-content:center">
<a href="/?paywall=1&amp;pass=trip7&amp;utm_source=landing_pass" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border-radius:12px;background:#FFC72C;color:#1a1408;font:800 15px/1 system-ui,sans-serif;text-decoration:none">Pass 7 jours ${escapeHtml(trip.price)}</a>
<a href="/?paywall=1&amp;pass=p30&amp;utm_source=landing_pass" style="display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:12px 16px;border-radius:12px;border:2px solid #FFC72C;color:#FFC72C;font:800 15px/1 system-ui,sans-serif;text-decoration:none">Pass 30 jours ${escapeHtml(stay.price)}</a>
</p>
<p style="margin:10px 0 0;font:600 13px/1.4 system-ui,sans-serif"><a href="/offres/#pro" style="color:#FFC72C">Pro hôtels et clubs de plage — ${escapeHtml(pro.month)}/mois / ${escapeHtml(pro.year)}/an</a>
</p>`
}

function injectFirstPaint(html, region, iso, langOverride) {
  const inner = firstPaintInner(region, iso, langOverride)
  // No-JS : #sg-first masqué par défaut, révélé par le script inline ci-dessous
  // (même pattern que #sg-boot dans index.html). Sans JS, l'article fiche /
  // le <noscript> SEO restent lisibles au lieu d'être masqués par l'overlay
  // fixe (défaut prouvé captures front fiches 2026-12-22, Miami no-JS mobile :
  // chevauchement SOUTH BEACH / statut / CTA). Avec JS, révélation immédiate
  // avant le bundle, React retire le bloc au montage comme avant.
  const boot = `<div id="sg-first" style="display:none;position:fixed;inset:0;z-index:2;overflow:auto;background:#14110e;padding:28px 16px 24px;text-align:center">${inner}</div><script>(function(){var b=document.getElementById('sg-first');if(b)b.style.display='block'})()</script>`
  let out = String(html)
  if (out.includes('id="sg-first"')) {
    out = out.replace(/<div id="sg-first"[\s\S]*?<\/div>(?:<script>\(function\(\)\{var b=document\.getElementById\('sg-first'\);if\(b\)b\.style\.display='block'\}\)\(\)<\/script>)?\s*(?=<div id="sg-boot")/, boot + '\n      ')
  } else {
    out = out.replace('<div id="sg-boot"', boot + '\n      <div id="sg-boot"')
  }
  return out
}

// Prochaine mesure attendue, sans heure inventee : composite quotidien
// etiquete 12:00 UTC, prochaine observation = etiquette J+1, publiee apres
// traitement. Miroir CJS de nextObservationLine (src/lib/format-freshness.mjs)
// pour les pages statiques premium/offres. Iso illisible => null.
function formatNextObservationLine(iso, lang) {
  const ts = Date.parse(String(iso || ''))
  if (!Number.isFinite(ts) || ts <= 0) return null
  const next = new Date(ts + 24 * 3600 * 1000)
  const locale = lang === 'en' ? 'en-GB' : lang === 'es' ? 'es-ES' : 'fr-FR'
  let dateLabel
  try { dateLabel = next.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) }
  catch (_) { dateLabel = next.toISOString().slice(0, 10) }
  if (lang === 'en') return `Next satellite reading expected: observation dated ${dateLabel} (published after processing, no guaranteed time).`
  if (lang === 'es') return `Próxima medición satelital esperada: observación del ${dateLabel} (publicada tras el procesamiento, sin hora garantizada).`
  return `Prochaine mesure satellite attendue : observation du ${dateLabel} (publiée après traitement, sans heure garantie).`
}

module.exports = { readObservationIso, formatObservation, formatObservationHtml, formatNextObservationLine, firstPaintInner, injectFirstPaint }
