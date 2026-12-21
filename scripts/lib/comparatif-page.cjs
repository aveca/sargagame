'use strict'

/**
 * comparatif-page.cjs — page comparatif honnête à intent d'achat (2026-12-21).
 * Baseline live mesurée le 2026-12-21 : /comparatif/ = 404 sur les 6 domaines,
 * alors que l'intention « alternative / comparatif / meilleur suivi sargasses »
 * est commerciale. Chaque fait concurrent ci-dessous vient d'une source
 * publique consultée le 2026-12-21 et citée sur la page ; aucun prix, aucune
 * note et aucune fonction concurrente n'est inventé (quand la source ne dit
 * pas, la page dit « non précisé »). Prix = commercial-catalog, inchangés.
 * Slug localisé racine (fr comparatif / en comparison / es comparativa),
 * cluster hreflang cross-domaines réciproque comme /offres/ (S8).
 */
const { B2C, PRO, offerLang, currencyOf } = require('./commercial-catalog.cjs')
const { formatObservationHtml } = require('./home-first.cjs')
const { oiStylesheetHref, COMMERCIAL_CSS } = require('./oi-commercial.cjs')
const { shareMetaTags } = require('./share-metadata.cjs')

const COMPARATIF_SLUG = Object.freeze({ fr: 'comparatif', en: 'comparison', es: 'comparativa' })

const HREFLANG = [
  ['fr-MQ', 'https://sargasses-martinique.com/comparatif/'],
  ['fr-GP', 'https://sargasses-guadeloupe.com/comparatif/'],
  ['en-US', 'https://sargassummiami.com/comparison/'],
  ['en-DO', 'https://sargassumpuntacana.com/comparison/'],
  ['es-MX', 'https://sargassumcancun.com/comparativa/'],
  ['es', 'https://sargazotulum.com/comparativa/'],
  ['x-default', 'https://sargasses-martinique.com/comparatif/'],
]

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function copyFor(lang, name, passPrice, proPrice) {
  if (lang === 'en') return {
    title: `Sargassum tracker comparison — ${name}, honestly`,
    desc: `Météo-France, USF SaWS, SargaMap, SargassumControl, HowIsTheSargassum and us: what each source really covers in ${name}, checked December 21, 2026.`,
    h1: `Which sargassum source for ${name}? An honest comparison`,
    intro: `No single source does everything. Below is what each known service actually publishes — granularity, horizon and access — from public sources checked on December 21, 2026. Where a source does not state something, we say so instead of guessing.`,
    cols: ['Source', 'Granularity', 'Horizon', 'Access'],
    rows: [
      ['Météo-France (Martinique & Guadeloupe)', 'Coastline zones, not named beaches', 'Stranding risk for the next 4 days + 2-week trend', 'Public bulletin'],
      ['USF SaWS (University of South Florida)', 'Wide regions (Caribbean, Gulf); its own bulletin says it should not be used to predict a specific beach', 'Monthly outlook bulletins + satellite imagery', 'Public bulletins'],
      ['Sargawatt — SargaMap', 'Stranding forecast tool (currents/wind models, particle dispersion), Martinique company focused on at-sea collection', 'Models up to 10 days, per its public presentation', 'Public access not stated in the source checked'],
      ['SargassumControl', 'Beach-level influx for hotels, with cleanup dispatch plans and beach cameras, per its website', '1–3 days, per its website', 'B2B pilot presented on its website; price not stated there'],
      ['HowIsTheSargassum', '10 named beaches in Cancún & Riviera Maya, daily status from satellite (USF/NOAA) and on-site reports', 'Daily status + 7-day outlook', 'Public website'],
      [`Us — Sargasses ${name}`, 'Named beaches in 6 regions, timestamped satellite observation; verdict paused when the observation is 36 h old or more — never dressed up as current', 'Free map today; pass opens the following days and alerts', `Free map; one-time pass from ${passPrice}, Pro ${proPrice}/month for hotels`],
    ],
    verdictH: 'How to choose, in practice',
    verdict: [
      'Planning weeks ahead or watching the season: the USF monthly bulletins give the big picture.',
      'In Martinique or Guadeloupe, the Météo-France bulletin is the official 4-day stranding risk by coastline.',
      'Deciding which named beach to go to tomorrow, and being alerted: that is exactly what our pass is for — with the observation time shown, and the verdict paused rather than invented when data is late.',
      'Running a hotel beachfront with cleanup crews: SargassumControl presents a dispatch-oriented B2B platform; our Pro gives your guests a dated beach verdict and widget.',
    ],
    faq: [
      ['Is the map free?', `Yes. The map and today's verdict are free when the satellite observation is valid. If it is 36 h old or more, the verdict is paused: no status is invented.`],
      ['What does the pass add?', `The forecast for the following days and alerts on covered beaches, from ${passPrice} one-time, no subscription and no automatic renewal.`],
      ['Are competitor prices listed here?', 'No. We only state what public sources checked on December 21, 2026 actually say; unstated prices are marked as not stated.'],
    ],
    ctaOffers: `See offers — pass from ${passPrice}`,
    ctaPremium: 'See the 3 passes and pay online',
    ctaPro: `Hotels: Pro ${proPrice}/month`,
    sourcesH: 'Sources checked on December 21, 2026',
    skip: 'Skip to content', map: 'Map', pass: 'Passes',
  }
  if (lang === 'es') return {
    title: `Comparativa de sargazo en ${name}: fuentes honestas`,
    desc: `Météo-France, USF SaWS, SargaMap, SargassumControl, HowIsTheSargassum y nosotros: qué cubre realmente cada fuente en ${name}, consultado el 21 de diciembre de 2026.`,
    h1: `¿Qué fuente de sargazo para ${name}? Comparativa honesta`,
    intro: `Ninguna fuente lo hace todo. Esto es lo que publica realmente cada servicio conocido — granularidad, horizonte y acceso — según fuentes públicas consultadas el 21 de diciembre de 2026. Cuando una fuente no dice algo, lo decimos en vez de adivinar.`,
    cols: ['Fuente', 'Granularidad', 'Horizonte', 'Acceso'],
    rows: [
      ['Météo-France (Martinica y Guadalupe)', 'Zonas de costa, no playas con nombre', 'Riesgo de llegada para los próximos 4 días + tendencia a 2 semanas', 'Boletín público'],
      ['USF SaWS (University of South Florida)', 'Regiones amplias (Caribe, Golfo); su propio boletín dice que no debe usarse para predecir una playa concreta', 'Boletines mensuales + imágenes satelitales', 'Boletines públicos'],
      ['Sargawatt — SargaMap', 'Herramienta de pronóstico de llegada (corrientes/viento, dispersión), empresa de Martinica centrada en la recogida en el mar', 'Modelos hasta 10 días, según su presentación pública', 'Acceso público no precisado en la fuente consultada'],
      ['SargassumControl', 'Llegada por playa para hoteles, con planes de limpieza y cámaras, según su sitio', '1–3 días, según su sitio', 'Piloto B2B presentado en su sitio; precio no precisado allí'],
      ['HowIsTheSargassum', '10 playas con nombre en Cancún y Riviera Maya, estado diario por satélite (USF/NOAA) e informes locales', 'Estado diario + pronóstico de 7 días', 'Sitio público'],
      [`Nosotros — Sargasses ${name}`, 'Playas con nombre en 6 regiones, observación satelital con hora; veredicto en pausa si la observación tiene 36 h o más, nunca disfrazado de actual', 'Mapa gratuito hoy; el pase abre los días siguientes y las alertas', `Mapa gratuito; pase único desde ${passPrice}, Pro ${proPrice}/mes para hoteles`],
    ],
    verdictH: 'Cómo elegir, en la práctica',
    verdict: [
      'Planificar con semanas de antelación o seguir la temporada: los boletines mensuales de USF dan el panorama.',
      'En Martinica o Guadalupe, el boletín de Météo-France es el riesgo oficial a 4 días por costa.',
      'Decidir a qué playa con nombre ir mañana y recibir alertas: para eso es nuestro pase, con la hora de observación visible y el veredicto en pausa en vez de inventado si el dato llega tarde.',
      'Gestionar la playa de un hotel con equipos de limpieza: SargassumControl presenta una plataforma B2B de despacho; nuestro Pro da a tus huéspedes un veredicto fechado y un widget.',
    ],
    faq: [
      ['¿El mapa es gratuito?', 'Sí. El mapa y el veredicto de hoy son gratuitos cuando la observación satelital es válida. Si tiene 36 h o más, el veredicto se pausa: no se inventa ningún estado.'],
      ['¿Qué añade el pase?', `El pronóstico de los días siguientes y las alertas en las playas cubiertas, desde ${passPrice} en un solo pago, sin suscripción ni renovación automática.`],
      ['¿Se listan precios de la competencia?', 'No. Solo afirmamos lo que dicen las fuentes públicas consultadas el 21 de diciembre de 2026; lo no precisado se marca como tal.'],
    ],
    ctaOffers: `Ver ofertas — pase desde ${passPrice}`,
    ctaPremium: 'Ver los 3 pases y pagar en línea',
    ctaPro: `Hoteles: Pro ${proPrice}/mes`,
    sourcesH: 'Fuentes consultadas el 21 de diciembre de 2026',
    skip: 'Ir al contenido', map: 'Mapa', pass: 'Pases',
  }
  return {
    title: `Comparatif sargasses ${name} : sources et prévisions`,
    desc: `Météo-France, USF SaWS, SargaMap, SargassumControl, HowIsTheSargassum et nous : ce que chaque source couvre vraiment à ${name}, consulté le 21 décembre 2026.`,
    h1: `Quelle source sargasses pour ${name} ? Comparatif honnête`,
    intro: `Aucune source ne fait tout. Voici ce que chaque service connu publie réellement — granularité, horizon, accès — d'après les sources publiques consultées le 21 décembre 2026. Quand une source ne dit pas quelque chose, nous l'écrivons au lieu de deviner.`,
    cols: ['Source', 'Granularité', 'Horizon', 'Accès'],
    rows: [
      ['Météo-France (Martinique et Guadeloupe)', 'Zones de façade, pas des plages nommées', 'Risque d’échouage pour les 4 prochains jours + tendance 2 semaines', 'Bulletin public'],
      ['USF SaWS (University of South Florida)', 'Grandes régions (Caraïbe, Golfe) ; son propre bulletin dit de ne pas l’utiliser pour prédire une plage précise', 'Bulletins mensuels + imagerie satellite', 'Bulletins publics'],
      ['Sargawatt — SargaMap', 'Outil de prévision d’échouement (modèles courants/vents, dispersion de particules), entreprise martiniquaise centrée sur la collecte en mer', 'Modèles jusqu’à 10 jours, selon sa présentation publique', 'Accès public non précisé dans la source consultée'],
      ['SargassumControl', 'Influx par plage pour hôtels, plans de dispatch nettoyage et caméras de plage, selon son site', '1–3 jours, selon son site', 'Pilote B2B présenté sur son site ; prix non précisé là'],
      ['HowIsTheSargassum', '10 plages nommées à Cancún et Riviera Maya, statut quotidien satellite (USF/NOAA) + rapports terrain', 'Statut quotidien + prévision 7 jours', 'Site public'],
      [`Nous — Sargasses ${name}`, 'Plages nommées dans 6 régions, observation satellite horodatée ; verdict suspendu si l’observation a 36 h ou plus, jamais déguisé en état actuel', 'Carte gratuite aujourd’hui ; le pass ouvre les jours suivants et les alertes', `Carte gratuite ; pass unique dès ${passPrice}, Pro ${proPrice}/mois pour les hôtels`],
    ],
    verdictH: 'Comment choisir, en pratique',
    verdict: [
      'Préparer un séjour des semaines à l’avance ou suivre la saison : les bulletins mensuels USF donnent la vue d’ensemble.',
      'En Martinique ou Guadeloupe, le bulletin Météo-France est le risque officiel d’échouage à 4 jours par façade.',
      'Choisir quelle plage nommée viser demain et être alerté : c’est exactement le rôle de notre pass, avec l’heure d’observation affichée et le verdict suspendu plutôt qu’inventé quand la donnée est en retard.',
      'Gérer le front de mer d’un hôtel avec équipes de nettoyage : SargassumControl présente une plateforme B2B orientée dispatch ; notre Pro donne à vos clients un verdict daté et un widget.',
    ],
    faq: [
      ['La carte est-elle gratuite ?', 'Oui. La carte et le verdict du jour sont gratuits quand l’observation satellite est valide. Si elle a 36 h ou plus, le verdict est suspendu : aucun état n’est inventé.'],
      ['Qu’ajoute le pass ?', `La prévision des jours suivants et les alertes sur les plages couvertes, dès ${passPrice} en paiement unique, sans abonnement ni reconduction automatique.`],
      ['Les prix des concurrents sont-ils listés ?', 'Non. Nous n’affirmons que ce que disent les sources publiques consultées le 21 décembre 2026 ; ce qui n’est pas précisé est marqué comme tel.'],
    ],
    ctaOffers: `Voir les offres — pass dès ${passPrice}`,
    ctaPremium: 'Voir les 3 passes et payer en ligne',
    ctaPro: `Hôtels : Pro ${proPrice}/mois`,
    sourcesH: 'Sources consultées le 21 décembre 2026',
    skip: 'Aller au contenu', map: 'Carte', pass: 'Pass',
  }
}

const SOURCES = [
  ['Météo-France Martinique — bulletin de prévision d’échouement', 'https://meteofrance.mq/fr/sargasses'],
  ['EWAG — Sargawatt / SargaMap (23 novembre 2026)', 'https://www.ewag.fr/articles/sargawatt-creer-le-marche-de-la-sargasse-seche/'],
  ['SargassumControl — site public', 'https://www.sargassumcontrol.com/'],
  ['HowIsTheSargassum — forecast', 'https://www.howisthesargassum.com/forecast'],
]

function buildComparatifPage(region, iso) {
  const lang = offerLang(region)
  const cur = currencyOf(region)
  const name = region.name || region.id
  const domain = region.domain || 'sargasses-martinique.com'
  const slug = COMPARATIF_SLUG[lang]
  const url = `https://${domain}/${slug}/`
  const copy = copyFor(lang, name, B2C[cur][0].price, PRO[cur].month)
  const obs = formatObservationHtml(iso, lang)
  const hreflang = HREFLANG.map(([l, href]) => `<link rel="alternate" hreflang="${l}" href="${href}" />`).join('\n')
  const rows = copy.rows.map(r => `<tr>${r.map((c, i) => i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`).join('')}</tr>`).join('\n')
  const faqLd = {
    '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: lang,
    mainEntity: copy.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  }
  const crumbLd = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: copy.map, item: `https://${domain}/` },
      { '@type': 'ListItem', position: 2, name: copy.h1, item: url },
    ],
  }
  return `<!DOCTYPE html>
<html lang="${lang}" data-oi-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(copy.title)}</title>
<meta name="description" content="${esc(copy.desc)}">
<link rel="canonical" href="${esc(url)}">
${hreflang}
${shareMetaTags({ title: copy.title, description: copy.desc, url, domain, lang })}
<script type="application/ld+json">${JSON.stringify(faqLd)}</script>
<script type="application/ld+json">${JSON.stringify(crumbLd)}</script>
<link rel="stylesheet" href="/fonts/fonts.css">
<link rel="stylesheet" href="${oiStylesheetHref()}">
<style>
${COMMERCIAL_CSS}
.obs{margin:0;font-weight:700;font-size:14px;color:var(--oi-ink)}
.cmp-wrap{overflow-x:auto;margin:var(--oi-s-4) 0}
table.cmp{border-collapse:collapse;width:100%;font-size:14px}
table.cmp th,table.cmp td{border:1px solid var(--oi-line);padding:10px;text-align:left;vertical-align:top;color:var(--oi-ink-2)}
table.cmp thead th{background:var(--oi-surface);color:var(--oi-ink)}
table.cmp tbody th{color:var(--oi-ink);min-width:140px}
.note{font-size:14px;color:var(--oi-ink-2);line-height:1.55}
.oi-cta{margin:var(--oi-s-3) 0}
</style>
</head>
<body class="oi">
<a class="oi-skip" href="#main">${esc(copy.skip)}</a>
<header class="oi-header"><div class="oi-header__row">
<a class="oi-brand" href="/"><span class="oi-brand__name">Sargasses ${esc(name)}</span></a>
<div class="oi-header__tools"><a class="oi-icon-btn" href="/premium/">${esc(copy.pass)}</a><a class="oi-icon-btn" href="/">${esc(copy.map)}</a></div>
</div></header>
<main id="main" class="oi-page">
<div class="oi-alert oi-alert--dated" role="status"><span class="oi-alert__dot" aria-hidden="true"></span><p class="obs">${obs}</p></div>
<h1>${esc(copy.h1)}</h1>
<p class="note">${esc(copy.intro)}</p>
<div class="cmp-wrap"><table class="cmp"><thead><tr>${copy.cols.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>
${rows}
</tbody></table></div>
<section class="oi-section"><h2>${esc(copy.verdictH)}</h2><ul>${copy.verdict.map(v => `<li>${esc(v)}</li>`).join('')}</ul></section>
<p class="oi-cta"><a class="oi-btn oi-btn--primary oi-btn--block" href="/offres/">${esc(copy.ctaOffers)}</a></p>
<p class="oi-cta"><a class="oi-btn oi-btn--gold oi-btn--block" href="/premium/">${esc(copy.ctaPremium)}</a></p>
<p class="oi-cta"><a class="oi-btn oi-btn--ghost oi-btn--block" href="/pro/">${esc(copy.ctaPro)}</a></p>
<section class="oi-section">${copy.faq.map(([q, a]) => `<h2>${esc(q)}</h2><p class="note">${esc(a)}</p>`).join('')}</section>
<section class="oi-section"><h2>${esc(copy.sourcesH)}</h2><ul>${SOURCES.map(([label, href]) => `<li><a href="${esc(href)}" rel="noopener">${esc(label)}</a></li>`).join('')}</ul></section>
</main>
<footer class="oi-foot"><div class="oi-foot__row"><span class="oi-foot__brand">Sargasses ${esc(name)}</span><a href="/offres/">${esc(copy.ctaOffers)}</a><a href="/">${esc(copy.map)}</a></div></footer>
</body>
</html>`
}

module.exports = { buildComparatifPage, COMPARATIF_SLUG }
