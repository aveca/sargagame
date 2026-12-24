/**
 * region-seo-pages.cjs — Générateur de pages SEO des NOUVELLES régions (EN/ES).
 * Appelé par le plugin seo-pages de vite.config.js (closeBundle) quand
 * IS_NEW_REGION. Ne touche à RIEN du chemin MQ/GP.
 *
 * Stratégie (audit SERP 2026-06-10) : personne sur ces marchés ne combine carte
 * live + donnée par plage + prévision 7j. Pages générées à chaque build à partir des données disponibles ; la date de build
 * ne prouve pas la fraîcheur de l'observation source.
 *
 * Entrées :
 *   regions/seo-content/<id>.json  (copy EN/ES : faq, pages, beachBlurbs, resortPageTpl)
 *   regions/resorts/<id>.json      (long-tail hôtels → plage la plus proche)
 *   public/api/copernicus/<id>/sargassum.json (scores/statuts/forecast du jour)
 *   public/api/copernicus/track-record.json (périmètre et fraîcheur de la validation publiée)
 *   public/data/beaches-images.json (photos gplace)
 *
 * Sorties dans dist/ : <hub-pages>/, beaches|playas/<slug>/, resorts|hoteles/<slug>/,
 * sitemap.xml, patch homepage (FAQPage JSON-LD + réseau inter-sites en noscript).
 */
const fs = require('fs')
const path = require('path')
// HERO SVG golden-hour (flagship mega-loop UX) — rend les pages SEO USD belles
// sans JS. SSR pur, déterministe. Best-effort : si absent, noscript historique.
let _heroLib = null
try { _heroLib = require('./scene-svg.cjs') } catch (e) { /* hero optionnel */ }

const ROOT = path.resolve(__dirname, '..', '..')
const { getCanonicalSlug } = require('./slug-resolver.cjs')
const { resolvePublicAccuracy } = require('./regional-track-record.cjs')
// Bornage SERP : même contrat que les fiches plage MQ/GP (serp-title.cjs).
const { SERP_TITLE_MAX, firstBounded, trimAtWord } = require('./serp-title.cjs')
// SLA opérationnel : source unique scripts/lib/satellite-freshness.cjs (jamais 900 en dur).
const { PUBLIC_SHOWABLE_MINUTES } = require('./satellite-freshness.cjs')
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Video-as-SEO (rail hero-loops prouvé) : ids des plages disposant d'un clip d'ambiance
// /videos/hero/{id}.mp4 (manifest committé, déployé par région via filterHeroLoops).
// Best-effort : manifest absent → Set vide → skip propre (aucune balise vidéo émise).
let _heroIds = new Set()
try { _heroIds = new Set((JSON.parse(fs.readFileSync(path.resolve(ROOT, 'public/videos/hero/manifest.json'), 'utf-8')).ids || []).filter(id => fs.existsSync(path.resolve(ROOT, 'public/videos/hero', `${id}.mp4`)))) } catch (e) { /* pas de clips → pas de balisage vidéo */ } // manifest ≠ fichier (QA liens 2026-12-21)

const STATUS_WORD = {
  en: { clean: 'Clean', moderate: 'Moderate', avoid: 'Avoid' },
  // Accord féminin avec "playa" (Limpia/Moderada) — aligné avec T.es.moderate de l'app.
  es: { clean: 'Limpia', moderate: 'Moderada', avoid: 'Evitar' },
}
// Seuil de suspension public 36 h / 2160 min (décision fondateur 2026-12-21) :
// verdict + prévision publiés DATÉS jusqu'à 36 h, suspendus seulement au-delà.
// Le SLA opérationnel 900 min reste le gate pipeline, pas la publication B2C.
const REGIONAL_OBSERVATION_SLA_MINUTES = PUBLIC_SHOWABLE_MINUTES;

function getSatelliteObservationFreshness(data, now = Date.now()) {
  if (String(data?.source ?? '').toLowerCase() !== 'erddap-live') {
    return { state: 'unknown', timestamp: null, ageMinutes: null };
  }
  const raw = data && data.erddapTimestamp;
  const timestamp = typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
  if (!Number.isFinite(now) || !Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now) {
    return { state: 'unknown', timestamp: null, ageMinutes: null };
  }
  const ageMinutes = (now - timestamp) / 60000;
  if (data?.stale === true || ageMinutes >= REGIONAL_OBSERVATION_SLA_MINUTES) {
    return { state: 'delayed', timestamp, ageMinutes };
  }
  if (ageMinutes >= 12 * 60) return { state: 'dated', timestamp, ageMinutes };
  return { state: 'fresh', timestamp, ageMinutes };
}

function getPublishableBeachDecision(data, level, now = Date.now()) {
  const freshness = getSatelliteObservationFreshness(data, now);
  const status = ['clean', 'moderate', 'avoid'].includes(level?.status) ? level.status : null;
  const score = typeof level?.score === 'number' && Number.isFinite(level.score) ? level.score : null;
  const afai = typeof level?.afai === 'number' && Number.isFinite(level.afai) ? level.afai : null;
  const available = (freshness.state === 'fresh' || freshness.state === 'dated') && status !== null;
  return {
    available,
    freshness,
    status: available ? status : null,
    score: available ? score : null,
    afai: available ? afai : null,
  };
}

function getPublishableTodayRows(beaches, data, now = Date.now()) {
  return (Array.isArray(beaches) ? beaches : [])
    .map(beach => ({
      beach,
      decision: getPublishableBeachDecision(data, beach?.lv || {}, now),
    }))
    .filter(row => row.decision.available)
    .sort((a, b) => (b.decision.score ?? -1) - (a.decision.score ?? -1));
}

function buildBeachIndexItems(beaches, data, { lang = 'en', prefix = '', beachesDir = 'beaches', now = Date.now() } = {}) {
  const locale = lang === 'es' ? 'es' : 'en';
  return (Array.isArray(beaches) ? beaches : [])
    .slice()
    .sort((a, b) => (a.commune || '').localeCompare(b.commune || '') || a.name.localeCompare(b.name))
    .map(beach => {
      const decision = getPublishableBeachDecision(data, beach?.lv || {}, now);
      const statusLabel = decision.available
        ? (STATUS_WORD[locale][decision.status] || decision.status)
        : unavailableBeachDecisionLabel(data, locale, now);
      const score = decision.available && decision.score !== null
        ? ` · ${T[locale].score} ${decision.score}/100`
        : '';
      const commune = beach.commune ? ` <small>· ${esc(beach.commune)}</small>` : '';
      return `<li><a href="${prefix}/${beachesDir}/${beach.slug}/">${esc(beach.name)}</a>${commune} — ${esc(statusLabel)}${score}</li>`;
    })
    .join('');
}

function buildTodayHubState({ regionName, beaches, data, lang = 'en', now = Date.now() }) {
  const rows = getPublishableTodayRows(beaches, data, now);
  const freshness = getSatelliteObservationFreshness(data, now);
  const isSpanish = lang === 'es';

  if (rows.length) {
    // Intention d'achat EN/ES (lot 2026-12-21, miroir FR /sargasses-aujourdhui/) :
    // réponse immédiate d'abord — quelle plage aujourd'hui, laquelle éviter —
    // ancrée dans l'observation datée ci-dessus, jamais « live/en vivo ».
    const cleanRows = rows.filter(row => row.decision.status === 'clean');
    const avoidCount = rows.filter(row => row.decision.status === 'avoid').length;
    const best = cleanRows[0] || rows[0];
    return {
      rows,
      cleanRows,
      cleanCount: cleanRows.length,
      avoidCount,
      best,
      title: isSpanish
        ? `Playas limpias en ${regionName} hoy — veredicto fechado`
        : `Clean beaches in ${regionName} today — dated verdict`,
      desc: isSpanish
        ? `${cleanRows.length} de ${rows.length} playas clasificadas limpias en la última observación satelital fechada en ${regionName}. La mejor opción y las playas a evitar, con la hora exacta de la lectura.`
        : `${cleanRows.length} of ${rows.length} beaches rated clean in the latest dated satellite observation in ${regionName}. The best pick and the beaches to skip, with the exact reading time.`,
      h1: isSpanish
        ? `¿Qué playas de ${regionName} están limpias hoy?`
        : `Which ${regionName} beaches are clean today?`,
      intro: isSpanish
        ? `Cada mañana, el Vigía lee el mar antes que tú: ${cleanRows.length} de ${rows.length} playas salieron limpias en la última observación satelital fechada${avoidCount ? `, y ${avoidCount} conviene evitarlas en esa misma lectura` : ''}. Ese es el trato: no adivinar en la orilla, decidir antes de salir — con la hora exacta de la lectura arriba, porque el satélite pasa por turnos y la arena puede cambiar entre dos pasadas. Si la fuente se retrasa más de 36 h, esta clasificación se suspende en vez de disfrazarse de actual.`
        : `Every morning, the Watcher reads the sea before you do: ${cleanRows.length} of ${rows.length} beaches came out clean in the latest dated satellite observation${avoidCount ? `, and ${avoidCount} are worth skipping in that same reading` : ''}. That is the deal: no guessing at the shoreline, decide before you leave — with the exact reading time above, because the satellite passes in turns and the sand can change between two passes. If the source falls more than 36 h behind, this ranking is suspended rather than dressed up as current.`,
      unavailableMessage: null,
    };
  }

  const unavailableMessage = freshness.state === 'delayed'
    ? (isSpanish
      ? 'No se publica una clasificación actual porque la observación satelital está retrasada. La hora de la última lectura aparece arriba.'
      : 'No current beach ranking is published because the satellite observation is delayed. The last observation time appears above.')
    : freshness.state === 'unknown'
      ? (isSpanish
        ? 'No se publica una clasificación actual porque la observación satelital no se puede verificar. Comprueba la hora de la última lectura antes de decidir.'
        : 'No current beach ranking is published because the satellite observation cannot be verified. Check the last observation time before deciding.')
      : (isSpanish
        ? 'No hay estados actuales de playa validados en la última observación. Revisa la hora de la lectura antes de decidir.'
        : 'No verified current beach statuses are available in the latest observation. Check the reading time before deciding.');

  const unavailableDesc = freshness.state === 'delayed'
    ? (isSpanish
      ? `No se publica una clasificación actual por playa en ${regionName} porque la observación está retrasada. Revisa la hora de la última lectura.`
      : `No current beach ranking is published for ${regionName} because the satellite observation is delayed. Check the last reading time.`)
    : freshness.state === 'unknown'
      ? (isSpanish
        ? `No se publica una clasificación actual por playa en ${regionName} porque la observación no se puede verificar. Revisa la hora de la última lectura.`
        : `No current beach ranking is published for ${regionName} because the satellite observation cannot be verified. Check the last reading time.`)
      : (isSpanish
        ? `No hay estados actuales de playa validados en la última observación de ${regionName}. Revisa la hora y la confianza antes de decidir.`
        : `No verified current beach statuses are available in the latest observation for ${regionName}. Check the reading time and confidence before deciding.`);

  return {
    rows: [],
    cleanRows: [],
    cleanCount: 0,
    avoidCount: 0,
    best: null,
    title: isSpanish
      ? `Sargazo en ${regionName} — estado actual no disponible`
      : `${regionName} sargassum — current status unavailable`,
    desc: unavailableDesc,
    h1: isSpanish
      ? 'Estado actual de playas no disponible'
      : 'Current beach status unavailable',
    intro: `${unavailableMessage} ${isSpanish
      ? 'Los estados y puntuaciones históricos no se presentan como condiciones de hoy.'
      : "Historical statuses and scores are not presented as today's conditions."}`,
    unavailableMessage,
  };
}

function formatSatelliteObservationLabel(data, lang = 'en', now = Date.now()) {
  const freshness = getSatelliteObservationFreshness(data, now);
  const locale = lang === 'es' ? 'es' : lang === 'fr' ? 'fr' : 'en';
  const copy = {
    en: {
      latest: 'Latest satellite observation',
      delayed: ' · delayed',
      unknown: 'Satellite observation timestamp unavailable · status to verify',
    },
    es: {
      latest: 'Última observación satelital',
      delayed: ' · retrasada',
      unknown: 'Hora de observación satelital no disponible · estado por verificar',
    },
    fr: {
      latest: 'Dernière observation satellite',
      delayed: ' · en retard',
      unknown: 'Horodatage satellite indisponible · statut à vérifier',
    },
  }[locale];
  if (freshness.state === 'unknown') return copy.unknown;
  const date = new Date(freshness.timestamp);
  const stamp = [
    String(date.getUTCFullYear()).padStart(4, '0'),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0'),
  ].join('-') + ' ' + String(date.getUTCHours()).padStart(2, '0') + ':' + String(date.getUTCMinutes()).padStart(2, '0');
  return copy.latest + ': ' + stamp + ' UTC' + (freshness.state === 'delayed' ? copy.delayed : freshness.state === 'dated' ? (locale === 'es' ? ' · veredicto fechado' : locale === 'fr' ? ' · verdict daté' : ' · dated verdict') : '');
}

// Partage daté + rituel + CTA pass bénéfice sur la fiche plage statique
// (surface intent Google/no-JS : l'article vit dans <noscript>, donc liens
// directs sans JS — WhatsApp/X/mail — jamais un bouton mort). Honnêteté :
// le texte partagé porte TOUJOURS l'étiquette d'observation datée ; verdict
// suspendu = aucun statut revendiqué. Rollback : revert (aucun flag runtime
// possible dans un noscript). Cibles ≥44px, contrastes ≥4,5:1, focus visible.
function buildBeachShareBlock({ beachName, statusWord, score, available, observationLabel, pageUrl, lang = 'en' }) {
  const es = lang === 'es'
  const shareUrl = pageUrl + '?utm_source=share&utm_medium=beach_fiche&utm_campaign=dated_verdict'
  const text = available
    ? (es
      ? `${beachName}: ${statusWord}${score != null ? ` (Beach Score ${score}/100)` : ''}. ${observationLabel}.`
      : `${beachName}: ${statusWord}${score != null ? ` (Beach Score ${score}/100)` : ''}. ${observationLabel}.`)
    : (es
      ? `El estado de sargazo en ${beachName} está en pausa hasta una observación satelital reciente. ${observationLabel}.`
      : `The sargassum status at ${beachName} is paused until a fresh satellite observation. ${observationLabel}.`)
  const enc = encodeURIComponent(text + ' ' + shareUrl)
  const encUrl = encodeURIComponent(shareUrl)
  const encText = encodeURIComponent(text)
  const btn = 'display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 18px;border-radius:999px;border:2px solid #1b2522;font-weight:800;font-size:15px;line-height:1.2;text-decoration:none;box-sizing:border-box'
  const ritual = es
    ? 'Un nuevo compuesto satelital se publica cada día: vuelve a comprobarlo por la mañana antes de salir.'
    : 'A new satellite composite is published daily — recheck in the morning before you go.'
  const cta = es
    ? 'Recibe el aviso la víspera del cambio — ver el pase único'
    : 'Get warned the day before it changes — see the one-time pass'
  return `<section class="sg-share" aria-label="${es ? 'Compartir este veredicto fechado' : 'Share this dated verdict'}">`
    + `<style>.sg-share a:focus-visible,.sg-nearby a:focus-visible{outline:3px solid #1b6bff;outline-offset:3px}.sg-share a:hover{filter:brightness(1.06)}.sg-nearby{list-style:none;padding:0}.sg-nearby li{display:flex;align-items:center;flex-wrap:wrap;gap:4px;min-height:44px}.sg-nearby a{color:#7dd3fc;font-weight:700;display:inline-flex;align-items:center;min-height:44px}</style>`
    + `<h2>${es ? 'Comparte el veredicto fechado' : 'Share the dated verdict'}</h2>`
    + `<p>${esc(ritual)}</p>`
    + `<p style="display:flex;flex-wrap:wrap;gap:10px;margin:14px 0">`
    + `<a href="https://wa.me/?text=${enc}" target="_blank" rel="noopener" style="${btn};background:#0b6b3a;color:#ffffff">WhatsApp</a>`
    + `<a href="https://twitter.com/intent/tweet?text=${encText}&amp;url=${encUrl}" target="_blank" rel="noopener" style="${btn};background:#1b2522;color:#ffffff">X</a>`
    + `<a href="mailto:?subject=${encodeURIComponent((es ? 'Sargazo en ' : 'Sargassum at ') + beachName)}&amp;body=${enc}" style="${btn};background:#ffffff;color:#1b2522">${es ? 'Correo' : 'Email'}</a>`
    + `</p>`
    + `<p><a href="/offres/?utm_source=beach_fiche&amp;utm_medium=seo&amp;utm_campaign=pass_benefit" style="${btn};background:#ffc72c;color:#1b2522">${esc(cta)} →</a></p>`
    + `</section>`
}

// Partage daté + rituel prochaine mesure sur le hub today/hoy EN/ES
// (Miami, Punta Cana, Cancún, Tulum + secondaires) : baseline live
// 2026-12-23 = 0 lien de partage sur ces pages, alors que le miroir FR
// /sargasses-aujourdhui/ et les fiches plage EN/ES en ont un. Article
// noscript => liens directs sans JS (WhatsApp/X/mail). Honnêteté : le
// texte partagé porte TOUJOURS l'étiquette d'observation datée ; verdict
// suspendu = aucune plage revendiquée propre. Aucun prix/checkout ici.
// KPI J+7 (2026-12-30) : sessions utm_source=share&utm_medium=today_hub
// vs baseline 0. Rollback : revert. Cibles >=44px, focus visible.
function buildTodayShareBlock({ regionName, bestName, bestScore, cleanCount, totalCount, available, observationLabel, pageUrl, lang = 'en' }) {
  const es = lang === 'es'
  const shareUrl = pageUrl + '?utm_source=share&utm_medium=today_hub&utm_campaign=dated_verdict'
  const text = available
    ? (es
      ? `Playas limpias en ${regionName} hoy (veredicto fechado): empieza por ${bestName}${bestScore != null ? ` (Beach Score ${bestScore}/100)` : ''}, ${cleanCount} de ${totalCount} limpias. ${observationLabel}.`
      : `Clean beaches in ${regionName} today (dated verdict): start with ${bestName}${bestScore != null ? ` (Beach Score ${bestScore}/100)` : ''}, ${cleanCount} of ${totalCount} clean. ${observationLabel}.`)
    : (es
      ? `La clasificación de playas limpias en ${regionName} está en pausa hasta una observación satelital reciente. ${observationLabel}.`
      : `The clean-beach ranking in ${regionName} is paused until a fresh satellite observation. ${observationLabel}.`)
  const enc = encodeURIComponent(text + ' ' + shareUrl)
  const encUrl = encodeURIComponent(shareUrl)
  const encText = encodeURIComponent(text)
  const btn = 'display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 18px;border-radius:999px;border:2px solid #1b2522;font-weight:800;font-size:15px;line-height:1.2;text-decoration:none;box-sizing:border-box'
  const ritual = es
    ? 'Un nuevo compuesto satelital se publica cada día: envía este veredicto fechado a tu grupo y vuelve a comprobarlo mañana por la mañana antes de salir.'
    : 'A new satellite composite is published daily: send this dated verdict to your group, then recheck tomorrow morning before you go.'
  return `<section class="sg-share-today-hub" aria-label="${es ? 'Compartir este veredicto fechado' : 'Share this dated verdict'}">`
    + `<style>.sg-share-today-hub a:focus-visible{outline:3px solid #1b6bff;outline-offset:3px}.sg-share-today-hub a:hover{filter:brightness(1.06)}</style>`
    + `<h2>${es ? 'Comparte el veredicto fechado' : 'Share the dated verdict'}</h2>`
    + `<p>${esc(ritual)}</p>`
    + `<p style="display:flex;flex-wrap:wrap;gap:10px;margin:14px 0">`
    + `<a href="https://wa.me/?text=${enc}" target="_blank" rel="noopener" style="${btn};background:#0b6b3a;color:#ffffff">WhatsApp</a>`
    + `<a href="https://twitter.com/intent/tweet?text=${encText}&amp;url=${encUrl}" target="_blank" rel="noopener" style="${btn};background:#1b2522;color:#ffffff">X</a>`
    + `<a href="mailto:?subject=${encodeURIComponent((es ? 'Sargazo en ' : 'Sargassum in ') + regionName)}&amp;body=${enc}" style="${btn};background:#ffffff;color:#1b2522">${es ? 'Correo' : 'Email'}</a>`
    + `</p></section>`
}

function haversineKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some(v => typeof v !== 'number' || !Number.isFinite(v))) return null
  const R = 6371, p = Math.PI / 180
  const h = Math.sin((lat2 - lat1) * p / 2) ** 2 + Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin((lng2 - lng1) * p / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, h)))
}

function unavailableBeachDecisionLabel(data, lang = 'en', now = Date.now()) {
  const freshness = getSatelliteObservationFreshness(data, now)
  if (freshness.state === 'fresh' || freshness.state === 'dated') {
    return lang === 'es'
      ? 'Estado no disponible — no hay un estado de playa válido para publicar'
      : 'Status unavailable — no valid beach status is available to publish'
  }
  return lang === 'es'
    ? 'No disponible — decisión suspendida hasta que haya una observación satelital reciente'
    : 'Unavailable — decision paused until a fresh satellite observation is available'
}

const T = {
  en: {
    beachesDir: 'beaches', resortsDir: 'resorts',
    updated: d => `Page generated ${d}; satellite observation time may differ.`,
    score: 'Beach Score', forecast7: '7-day forecast', status: 'Published status',
    statusUnavailable: 'Unavailable — decision paused until a fresh satellite observation is available',
    viewMap: 'View the map', allBeaches: 'All beaches', nearby: 'Nearby beaches',
    resortsAt: 'Resorts on this beach', beachOf: r => `The beach at ${r}`,
    network: 'Sargassum network', home: 'Map',
    methodTitle: r => `Our Methodology & Validation Scope — ${r} Sargassum Data`,
    methodH1: 'Methodology & validation scope',
    methodDesc: r => `How the ${r} sargassum map works: AFAI observations distributed through NOAA/AOML ERDDAP, with Copernicus Marine currents and Open-Meteo wind as transport inputs, per-beach sampling, and a 7-day forecast when data are available. Observation time and confidence may vary.`,
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    daysFull: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    // Fallback FAQPage par plage pour les régions sans content.beachFaq —
    // mêmes tokens que le contrat de regions/seo-content/puntacana.json.
    beachFaq: {
      questions: [
        { q: 'Is there sargassum at {beach} today?', a: 'The latest available satellite observation indicates "{status}" at {beach}, with a Beach Score of {score}/100. Satellite observations are intermittent; check the observation timestamp and confidence before deciding.' },
        { q: 'When is the next sargassum arrival expected at {beach}?', a: '{nextArrival} Available forecast for {beach}: {forecastLine}. The number of days shown depends on available forecast data. Check the live map for the latest update and confidence.' },
      ],
      nextArrivalRisk: 'The next landing risk at {beach} is {day} ({date}), based on offshore mats identified in the available observations.',
      nextArrivalNone: 'No significant sargassum arrival is indicated in the available forecast for {beach}. Check the map for the latest published status.',
      nextArrivalUnavailable: 'No forecast data is available for {beach}. Check the map for the latest published status.',
    },
  },
  es: {
    beachesDir: 'playas', resortsDir: 'hoteles',
    updated: d => `Página generada el ${d}; la hora de observación satelital puede ser distinta.`,
    score: 'Beach Score', forecast7: 'Pronóstico de 7 días', status: 'Estado publicado',
    statusUnavailable: 'No disponible — decisión suspendida hasta que haya una observación satelital reciente',
    viewMap: 'Ver el mapa', allBeaches: 'Todas las playas', nearby: 'Playas cercanas',
    resortsAt: 'Hoteles en esta playa', beachOf: r => `La playa de ${r}`,
    network: 'Red sargazo', home: 'Mapa',
    methodTitle: r => `Metodología y alcance de validación — Datos de sargazo ${r}`,
    methodH1: 'Metodología y alcance de validación',
    methodDesc: r => `Cómo funciona el mapa de sargazo de ${r}: observaciones AFAI distribuidas por NOAA/AOML ERDDAP, con corrientes de Copernicus Marine y viento de Open-Meteo como datos de transporte, muestreo por playa y pronóstico de 7 días cuando hay datos. La hora de observación y la confianza pueden variar.`,
    days: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
    daysFull: ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
    beachFaq: {
      questions: [
        { q: '¿Hay sargazo en {beach} hoy?', a: 'La última observación satelital disponible indica "{status}" para {beach}, con un Beach Score de {score}/100. Las observaciones no son continuas; consulta la hora de observación y la confianza antes de decidir.' },
        { q: '¿Cuándo se espera la próxima llegada de sargazo a {beach}?', a: '{nextArrival} Pronóstico disponible para {beach}: {forecastLine}. El número de días mostrados depende de los datos de pronóstico disponibles. Consulta el mapa en vivo para ver la última actualización y la confianza.' },
      ],
      nextArrivalRisk: 'El próximo riesgo de recale en {beach} es el {day} ({date}), según los bancos de sargazo identificados en los datos disponibles.',
      nextArrivalNone: 'No se indica una llegada significativa de sargazo en el pronóstico disponible para {beach}. Consulta el mapa para ver el último estado publicado.',
      nextArrivalUnavailable: 'No hay datos de pronóstico disponibles para {beach}. Consulta el mapa para ver el último estado publicado.',
    },
  },
}

// Noms localisés par langue de site (ES : "Martinica · Guadalupe · … y …").
// Les 6 domaines du réseau : Tulum manquait (mesuré live 2026-12-22, footer
// Punta Cana/Miami/Cancún à 4 liens au lieu de 5) — garde dans
// tests/unit/internal-links-no-orphans.test.cjs.
const NETWORK = [
  { name: { en: 'Martinique', es: 'Martinica' }, url: 'https://sargasses-martinique.com/' },
  { name: { en: 'Guadeloupe', es: 'Guadalupe' }, url: 'https://sargasses-guadeloupe.com/' },
  { name: { en: 'Punta Cana', es: 'Punta Cana' }, url: 'https://sargassumpuntacana.com/' },
  { name: { en: 'Cancún & Riviera Maya', es: 'Cancún y Riviera Maya' }, url: 'https://sargassumcancun.com/' },
  { name: { en: 'Miami & Florida', es: 'Miami y Florida' }, url: 'https://sargassummiami.com/' },
  { name: { en: 'Tulum', es: 'Tulum' }, url: 'https://sargazotulum.com/' },
]

function loadJSON(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf-8')) } catch { return fallback }
}

function networkFooter(region, t, lang) {
  lang = (lang || region.primaryLang) === 'es' ? 'es' : 'en'
  const links = NETWORK.filter(n => !n.url.includes(region.domain))
    .map(n => `<a href="${n.url}" rel="noopener">${esc(n.name[lang] || n.name.en)}</a>`).join(' · ')
  return `<p><strong>${t.network}:</strong> ${links}</p>`
}

/** Page shell : repart de l'index buildé, remplace head + noscript + JSON-LD.
 *  alternates (optionnel) : cluster hreflang complet [{lang,href,xDefault}] pour
 *  les régions bilingues (es↔en). Absent → self + x-default (mono-langue, inchangé). */
function pageShell(tpl, { title, desc, pathname, domain, lang, noscript, jsonLd, alternates, robots, videoMeta }) {
  const canonical = `https://${domain}${pathname}`
  let html = tpl
    // Signal de langue de LA PAGE : tpl porte le lang + og:locale de la langue
    // primaire (vite transformIndexHtml). Sans ce re-pointage, hubs, fiches
    // plages et resorts de la langue secondaire héritaient du lang primaire
    // (mesuré 2026-12-21 : 227 pages / 364 secondaires, hreflang correct mais
    // <html lang> contradictoire). Locale = convention maison (en_US/es_MX).
    .replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
    .replace(/(<meta property="og:locale" content=)"[^"]*"/, `$1"${lang === 'es' ? 'es_MX' : 'en_US'}"`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=)"[^"]*"/, `$1"${esc(desc)}"`)
    .replace(/(<link rel="canonical" href=)"[^"]*"/, `$1"${canonical}"`)
    .replace(/(<meta property="og:title" content=)"[^"]*"/, `$1"${esc(title)}"`)
    .replace(/(<meta property="og:description" content=)"[^"]*"/, `$1"${esc(desc)}"`)
    .replace(/(<meta property="og:url" content=)"[^"]*"/, `$1"${canonical}"`)
    .replace(/(<meta name="twitter:title" content=)"[^"]*"/, `$1"${esc(title)}"`)
    .replace(/(<meta name="twitter:description" content=)"[^"]*"/, `$1"${esc(desc)}"`)
    // hreflang de la home → self-canonical de la sous-page
    .replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*" \/>\s*/g, '')
    // JSON-LD de la home retirés, remplacés par ceux de la page
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
  // noscript racine → noscript de la page
  html = html.replace(/<noscript>\s*<h1>[\s\S]*?<\/noscript>/, '')
  const ld = (jsonLd || []).map(o => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n')
  // Toute sous-page DOIT porter un hreflang (sinon Google n'a aucun signal de
  // langue stable). Régions bilingues : cluster complet es↔en + x-default = la
  // langue primaire (chaque variante pointe vers sa sœur). Mono-langue : self +
  // x-default sur le canonical (= comportement historique FL/PC, octet pour octet).
  let altBlock
  if (Array.isArray(alternates) && alternates.length) {
    const tags = alternates.map(a => `<link rel="alternate" hreflang="${a.lang}" href="${a.href}" />`)
    const xd = (alternates.find(a => a.xDefault) || alternates[0]).href
    altBlock = `${tags.join('\n')}\n<link rel="alternate" hreflang="x-default" href="${xd}" />`
  } else {
    altBlock = `<link rel="alternate" hreflang="${lang}" href="${canonical}" />\n<link rel="alternate" hreflang="x-default" href="${canonical}" />`
  }
  // robots (optionnel) : ex. 'noindex,follow' pour les pages quasi-dupliquées
  // (resorts d'une même plage). On retire d'abord un éventuel robots hérité du
  // template pour ne pas émettre deux balises contradictoires.
  if (robots) html = html.replace(/<meta name="robots"[^>]*>\s*/gi, '')
  html = html.replace('</head>', `${robots ? `<meta name="robots" content="${robots}" />\n` : ''}${altBlock}\n${ld}\n${videoMeta ? videoMeta + '\n' : ''}</head>`)
  html = html.replace('<div id="root">', `<noscript>${noscript}</noscript>\n<div id="root">`)
  return html
}

function writePage(outDir, urlPath, html) {
  html = boundHtmlTitle(html)
  const dir = path.join(outDir, ...urlPath.split('/').filter(Boolean))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf-8')
}

// Le <title> est la seule chaîne que Google tronque à l'affichage : on borne
// TOUTE page écrite par ce générateur (serp-title.cjs, ≤ 62 ch), et on aligne
// og:title / twitter:title sur la même valeur. Idempotent si déjà court.
// Les entités sont décodées AVANT la mesure (Google mesure le texte rendu,
// pas « &amp; » = 5 caractères) puis ré-encodées pour le HTML.
function decodeTitleEntities(s) {
  return String(s ?? '')
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}
function boundHtmlTitle(html) {
  const m = html.match(/<title>([\s\S]*?)<\/title>/)
  if (!m) return html
  const raw = decodeTitleEntities(m[1])
  const bounded = trimAtWord(raw, SERP_TITLE_MAX)
  if (!bounded || bounded === raw) return html
  const enc = esc(bounded)
  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${enc}</title>`)
    .replace(/(<meta property="og:title" content=)"[^"]*"/, `$1"${enc}"`)
    .replace(/(<meta name="twitter:title" content=)"[^"]*"/, `$1"${enc}"`)
}

// Coupe au dernier espace ≤ max — jamais en plein mot ni avec un '&'/tiret
// pendouillant (audit 2026-06-10 : titles resorts coupés "…Live Beach St").
function smartTrim(s, max) {
  if (!s || s.length <= max) return s
  let cut = s.slice(0, max + 1)
  const sp = cut.lastIndexOf(' ')
  cut = sp > max * 0.55 ? cut.slice(0, sp) : cut.slice(0, max)
  // Parenthèse ouvrante orpheline après la coupe ("… (Juanillo") → on retire
  // tout le segment parenthésé incomplet AVANT le strip de ponctuation finale.
  cut = cut.replace(/\s*\([^)]*$/, '')
  return cut.replace(/[\s—–·,;:&-]+$/, '')
}

// Meta description : coupe propre + ellipse si dépassement.
function trimDesc(s, max = 160) {
  if (!s || s.length <= max) return s
  return smartTrim(s, max - 1) + '…'
}

function breadcrumb(domain, items) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: `https://${domain}${it.path}` })),
  }
}

function fmtDate(lang, d = new Date()) {
  return d.toLocaleDateString(lang === 'es' ? 'es-MX' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' })
}

function resolveNextArrival({ noneTemplate, unavailableTemplate, riskTemplate, beachName, hit, hasForecast, lang, daysFull }) {
  const withBeach = value => String(value || '').replace(/\{beach\}/g, beachName)
  if (!hasForecast) {
    const fallback = unavailableTemplate || (lang === 'es'
      ? 'No hay datos de pronóstico disponibles para {beach}. Consulta el mapa para ver el último estado publicado.'
      : 'No forecast data is available for {beach}. Check the map for the latest published status.')
    return withBeach(fallback)
  }
  if (!hit || !hit.date) return withBeach(noneTemplate)
  const d = new Date(hit.date + 'T12:00:00Z')
  if (Number.isNaN(d.getTime())) return withBeach(noneTemplate)
  return withBeach(riskTemplate)
    .replace(/\{day\}/g, daysFull[d.getUTCDay()] || '')
    .replace(/\{date\}/g, fmtDate(lang, d))
}

function forecastLine(weekly, beachId, lang) {
  const fc = weekly?.[beachId]?.forecast
  if (!fc) return ''
  const t = T[lang]
  return fc.slice(0, 7).map(f => {
    const d = new Date(f.date + 'T12:00:00Z')
    const day = t.days[d.getUTCDay()]
    return `${day}: ${(STATUS_WORD[lang][f.status] || f.status)}`
  }).join(' · ')
}

// ── B2B RESORT BRIEF — page HTML STANDALONE (sans React) par hôtel : l'outlook
// 7j de SA plage, propre et ENVOYABLE à un duty manager + capture d'intention
// (mailto). noindex (actif commercial, pas SEO). Le lead-magnet du pilote B2B
// (« briefs gratuits à 5-10 hôtels » → 1 contrat = 20-60× un abo consumer).
const _BRIEF_T = {
  en: { brief: 'Sargassum brief', beachOf: 'Beach', today: 'Latest reading', week: '7-day outlook', clean: 'Clean', moderate: 'Moderate', avoid: 'Avoid',
    cleanDays: n => `${n} clean beach day${n === 1 ? '' : 's'} expected this week.`,
    guestClean: 'Good week for the beach — share it with your guests.',
    guestWatch: 'Mixed week — point guests to the clear days above.',
    guestAvoid: 'Sargassum expected — keep a backup activity ready for affected days.',
    cta: 'Hotel team? Get this brief in your inbox every morning',
    ctaSub: 'Free daily sargassum brief for your beach — activate it yourself in 10 seconds, no call.',
    forecastUnavailable: 'The 7-day outlook is unavailable because no publishable beach decision is available.',
    guestPaused: 'No current beach recommendation is published because a valid beach decision is unavailable.',
    foot: 'Satellite observations are intermittent; check observation time and confidence before advising guests',
    cleaner: n => `↪ Alternative to check: ${n}`, cleanerNote: 'A possible alternative to verify before advising guests.' },
  es: { brief: 'Boletín de sargazo', beachOf: 'Playa', today: 'Última lectura', week: 'Pronóstico 7 días', clean: 'Limpia', moderate: 'Moderada', avoid: 'Evitar',
    cleanDays: n => `${n} día${n === 1 ? '' : 's'} de playa limpia esta semana.`,
    guestClean: 'Buena semana de playa — compártelo con tus huéspedes.',
    guestWatch: 'Semana mixta — orienta a tus huéspedes a los días limpios.',
    guestAvoid: 'Se espera sargazo — ten una actividad alternativa lista.',
    cta: '¿Equipo del hotel? Recibe este boletín cada mañana',
    ctaSub: 'Boletín diario de sargazo gratis para tu playa — actívalo tú mismo en 10 segundos, sin llamada.',
    forecastUnavailable: 'El pronóstico de 7 días no está disponible porque no hay una decisión de playa publicable.',
    guestPaused: 'No se publica una recomendación actual porque no hay una decisión de playa válida.',
    foot: 'Las observaciones satelitales no son continuas; revisa la hora y la confianza antes de orientar a tus huéspedes',
    cleaner: n => `↪ Alternativa para revisar: ${n}`, cleanerNote: 'Una posible alternativa que conviene verificar antes de orientar a los huéspedes.' },
}
function buildResortBrief(region, r, b, data, lang, today, domain, beaches, now = Date.now()) {
  const L = _BRIEF_T[lang] || _BRIEF_T.en
  const C = { clean: '#16A34A', moderate: '#D97706', avoid: '#DC2626' }
  const W = { clean: L.clean, moderate: L.moderate, avoid: L.avoid }
  const decision = getPublishableBeachDecision(data, b.lv, now)
  const days = decision.available ? (((data.weekly || {})[b.id] || {}).forecast || []).slice(0, 7) : []
  const cleanDays = days.filter(d => d.status === 'clean').length
  const todayStatus = decision.available ? decision.status : null
  const guest = !decision.available
    ? L.guestPaused
    : days.length
      ? (todayStatus === 'avoid' ? L.guestAvoid : (cleanDays >= 5 ? L.guestClean : L.guestWatch))
      : L.forecastUnavailable
  // Plage de repli PROPRE la plus proche — la vraie valeur duty-manager : rediriger
  // les clients quand la plage de l'hôtel n'est pas clean aujourd'hui.
  let altHtml = ''
  if (decision.available && todayStatus !== 'clean' && Array.isArray(beaches) && b.lat != null) {
    const km = (la1, lo1, la2, lo2) => { const R = 6371, toR = x => x * Math.PI / 180, dLa = toR(la2 - la1), dLo = toR(lo2 - lo1), a = Math.sin(dLa / 2) ** 2 + Math.cos(toR(la1)) * Math.cos(toR(la2)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(a)) }
    const alt = beaches.filter(x => x.id !== b.id && x.lat != null)
      .map(x => ({ x, decision: getPublishableBeachDecision(data, x.lv, now), d: km(b.lat, b.lng, x.lat, x.lng) }))
      .filter(x => x.decision.available && x.decision.status === 'clean')
      .sort((a, c) => a.d - c.d)[0]
    if (alt) altHtml = `<div class="tip" style="background:#E8F6EC;border-color:#9FD9B0">${L.cleaner(esc(alt.x.name))}${alt.d ? ' · ~' + Math.round(alt.d) + ' km' : ''}<br><span style="color:#3a6b4a">${esc(L.cleanerNote)}</span></div>`
  }
  const cells = days.map(d => {
    const dn = T[lang].days[new Date(d.date + 'T12:00:00Z').getUTCDay()]
    const col = C[d.status] || '#999'
    return `<div style="flex:1;min-width:48px;text-align:center"><div style="font-size:11px;color:#6b6b66;font-weight:600">${dn}</div><div style="width:22px;height:22px;border-radius:50%;background:${col};margin:6px auto 4px"></div><div style="font-size:10px;color:${col};font-weight:700">${W[d.status] || d.status}</div></div>`
  }).join('')
  // Self-serve (pivot « zéro appel ») : la cible active le brief elle-même via ?pro=1.
  const proLink = `https://${domain}/?pro=1`
  const scoreTxt = decision.available && decision.score != null ? ` · ${decision.score}/100` : ''
  const statusLabel = decision.available ? W[todayStatus] : unavailableBeachDecisionLabel(data, lang, now)
  const statusColor = C[todayStatus] || '#777'
  const observationLabel = formatSatelliteObservationLabel(data, lang, now)
  const forecastBlock = days.length
    ? `<h2 style="font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:#6b6b66;margin:18px 0 0;font-weight:700">${L.week}</h2><div class="row">${cells}</div>`
    : `<p class="tip">${L.forecastUnavailable}</p>`
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow">
<title>${esc(r.name)} — ${L.brief}</title>
<meta property="og:title" content="${esc(r.name)} — ${esc(L.brief)}"><meta property="og:description" content="${esc(b.name)} · ${esc(statusLabel)} · ${esc(observationLabel)}"><meta property="og:image" content="https://${domain}/og-image.png"><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image">
<style>*{box-sizing:border-box;margin:0}body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#F7F5EF;color:#15110d;line-height:1.5;padding:16px 0}.wrap{max-width:560px;margin:0 auto;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 8px 40px rgba(0,0,0,.08)}.hd{background:linear-gradient(135deg,#0B2230,#155A5A 45%,#C97E3A 85%,#F2B05E);color:#fff;padding:26px 22px}.hd .k{font-size:11px;letter-spacing:.12em;text-transform:uppercase;opacity:.85}.hd h1{font-size:24px;margin:6px 0 2px;line-height:1.15}.hd .b{font-size:13px;opacity:.92}.bd{padding:22px}.pill{display:inline-block;padding:6px 14px;border-radius:999px;color:#fff;font-weight:700;font-size:14px}.row{display:flex;gap:6px;margin:14px 0}.tip{background:#FAF3E2;border:1px solid #E6D8B0;border-radius:12px;padding:12px 14px;font-size:14px;margin:14px 0}.cta{display:block;background:linear-gradient(135deg,#0F7D72,#1A5852);color:#fff;text-decoration:none;border-radius:14px;padding:16px 18px;margin:18px 0 6px}.cta b{font-size:15px}.cta span{display:block;font-size:12.5px;opacity:.85;margin-top:3px}.ft{font-size:11px;color:#8a857c;padding:14px 22px 20px}</style></head>
<body><div class="wrap">
<div class="hd"><div class="k">${esc(region.name)} · ${L.brief}</div><h1>${esc(r.name)}</h1><div class="b">${L.beachOf}: ${esc(b.name)}${r.area ? ' · ' + esc(r.area) : ''}</div></div>
<div class="bd">
<div><span class="pill" style="background:${statusColor}">${L.today}: ${statusLabel}${scoreTxt}</span></div>
${forecastBlock}
<div class="tip">${days.length ? L.cleanDays(cleanDays) + ' ' + guest : guest}</div>${altHtml}
<a class="cta" href="${proLink}"><b>${L.cta}</b><span>${L.ctaSub}</span></a>
</div>
<div class="ft">${L.foot} · ${esc(observationLabel)} · ${esc(today)} · ${esc(domain)}</div>
</div>

</body></html>`
}

// Annuaire B2B : page /resorts/ listant TOUS les hôtels d'une région + statut de
// leur plage + lien brief. Asset de prospection (« état sargasses de tous les
// hôtels de Bávaro ») ET hub SEO indexable (maille les pages resort).
function buildResortDirectory(region, resorts, beaches, data, lang, t, today, domain, prefix = '', now = Date.now(), alternates = null) {
  const L = _BRIEF_T[lang] || _BRIEF_T.en
  const C = { clean: '#16A34A', moderate: '#D97706', avoid: '#DC2626' }
  const W = { clean: L.clean, moderate: L.moderate, avoid: L.avoid }
  const observationLabel = formatSatelliteObservationLabel(data, lang, now)
  const D = {
    en: { h: 'resorts — sargassum status', sub: n => `A current beach decision is shown only when its satellite observation is within the freshness window; otherwise it is paused. Open a resort brief for details across ${n} resorts.`, brief: 'Daily brief', cta: 'Hotel team? Get the daily brief for your property', proCta: 'Pro for hotel teams — daily brief + staff alerts, $89/mo, 30-day free trial, no card', map: 'Map', title: r => `${r} Resorts — Published Sargassum Status (All Hotels)`, desc: r => `Published sargassum status for resorts in ${r}, beach by beach. Observation times and forecast availability vary.` },
    es: { h: 'hoteles — estado del sargazo', sub: n => `La decisión actual de cada playa solo se muestra cuando la observación satelital está dentro de la ventana de vigencia; de lo contrario queda suspendida. Abre el boletín para ver los detalles de ${n} hoteles.`, brief: 'Boletín diario', cta: '¿Equipo del hotel? Recibe el boletín diario de tu propiedad', proCta: 'Pro para equipos de hotel — boletín diario + alertas, 89 US$/mes, prueba de 30 días sin tarjeta', map: 'Mapa', title: r => `Hoteles de ${r} — Estado publicado del sargazo`, desc: r => `Estado publicado del sargazo para hoteles de ${r}, playa por playa. La hora de observación y la disponibilidad del pronóstico pueden variar.` },
  }[lang] || null
  const T2 = D || { h: 'resorts', sub: () => '', brief: 'brief', cta: '', proCta: '', map: 'map', title: r => r, desc: r => r }
  const byId = {}; for (const x of beaches) byId[x.id] = x
  const groups = {}; for (const r of resorts) { const a = r.area || region.name; (groups[a] = groups[a] || []).push(r) }
  const sections = Object.keys(groups).sort().map(area => {
    const items = groups[area].map(r => {
      const b = byId[r.beachId]; if (!b) return ''
      const decision = getPublishableBeachDecision(data, b.lv, now)
      const st = decision.available ? decision.status : null
      const label = decision.available ? W[st] : unavailableBeachDecisionLabel(data, lang, now)
      return `<li><span class="d" style="background:${C[st] || '#999'}"></span><span class="n"><b>${esc(r.name)}</b><br><small>${esc(b.name)} · ${esc(label)}</small></span><a href="${prefix}/${t.resortsDir}/${r.slug}/brief/">${esc(T2.brief)} →</a></li>`
    }).join('')
    return `<h2>${esc(area)}</h2><ul>${items}</ul>`
  }).join('')
  const mailto = `mailto:${(region.emails && region.emails.support) || 'hotels@' + domain}?subject=${encodeURIComponent('Daily sargassum briefs — ' + region.name)}`
  // Head SEO complet (mesure live 2026-12-21 : hreflang 0, JSON-LD 0, OG 4,
  // twitter = card seule sur les 4 instances /hoteles/). Meme contrat que
  // pageShell : cluster es<->en reciproque, x-default = langue primaire ;
  // sans alternates (mono-langue) : self + x-default. og:image = asset du
  // domaine, 1200x630 verifie sur les 4 domaines. JSON-LD honnete :
  // CollectionPage + ItemList des hotels REELLEMENT listes + BreadcrumbList ;
  // aucun prix/avis/note (la page n'en affiche aucun).
  const title = T2.title(region.name)
  const desc = T2.desc(region.name)
  const canonical = `https://${domain}${prefix}/${t.resortsDir}/`
  const ogImage = `https://${domain}/og-image.png`
  let altBlock
  if (Array.isArray(alternates) && alternates.length) {
    const tags = alternates.map(a => `<link rel="alternate" hreflang="${a.lang}" href="${a.href}" />`)
    const xd = (alternates.find(a => a.xDefault) || alternates[0]).href
    altBlock = `${tags.join('\n')}\n<link rel="alternate" hreflang="x-default" href="${xd}" />`
  } else {
    altBlock = `<link rel="alternate" hreflang="${lang}" href="${canonical}" />\n<link rel="alternate" hreflang="x-default" href="${canonical}" />`
  }
  const ld = [
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: desc, url: canonical, inLanguage: lang,
      isPartOf: { '@type': 'WebSite', url: `https://${domain}${prefix}/` },
      mainEntity: { '@type': 'ItemList', numberOfItems: resorts.length,
        itemListElement: resorts.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r.name, url: `https://${domain}${prefix}/${t.resortsDir}/${r.slug}/brief/` })) } },
    breadcrumb(domain, [{ name: T2.map, path: `${prefix}/` }, { name: title, path: `${prefix}/${t.resortsDir}/` }]),
  ].map(o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n')
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${canonical}">
${altBlock}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canonical}"><meta property="og:locale" content="${lang === 'es' ? 'es_MX' : 'en_US'}"><meta property="og:image" content="${ogImage}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(title)}"><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${ogImage}">
${ld}
<style>*{box-sizing:border-box;margin:0}body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#F7F5EF;color:#15110d;line-height:1.5;padding:16px 0}.wrap{max-width:620px;margin:0 auto;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 8px 40px rgba(0,0,0,.08)}.hd{background:linear-gradient(135deg,#0B2230,#155A5A 45%,#C97E3A 85%,#F2B05E);color:#fff;padding:24px 22px}.hd h1{font-size:22px;line-height:1.2}.hd p{font-size:13px;opacity:.92;margin-top:6px}.bd{padding:14px 22px}h2{font-size:13px;letter-spacing:.03em;text-transform:uppercase;color:#6b6b66;margin:18px 0 4px}ul{list-style:none}li{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #eee}.d{width:14px;height:14px;border-radius:50%;flex:none}.n{flex:1}.n small{font-size:12px;color:#7a756c}li a{font-size:12.5px;color:#0f7d72;font-weight:700;white-space:nowrap;text-decoration:none}.cta{display:block;background:linear-gradient(135deg,#0F7D72,#1A5852);color:#fff;text-decoration:none;border-radius:14px;padding:15px 18px;margin:20px 0 4px;font-weight:700;font-size:14.5px}.cta2{display:block;background:#fff;color:#0f7d72;border:2px solid #0F7D72;text-decoration:none;border-radius:14px;padding:13px 18px;margin:10px 0 4px;font-weight:700;font-size:14px}.ft{font-size:11px;color:#8a857c;padding:8px 22px 20px}.ft a{color:#0f7d72}</style></head>
<body><div class="wrap">
<div class="hd"><h1>${esc(region.name)} ${esc(T2.h)}</h1><p>${esc(T2.sub(resorts.length))} · ${esc(observationLabel)} · ${esc(today)}</p></div>
<div class="bd">${sections}
<a class="cta" href="${mailto}">${esc(T2.cta)} →</a>
<a class="cta2" href="https://${domain}/?pro=1&amp;utm_source=directory&amp;utm_medium=b2b&amp;utm_campaign=b2b_directory_${region.id}">${esc(T2.proCta)} →</a></div>
<div class="ft">${esc(L.foot)} · <a href="https://${domain}${prefix}/">${esc(T2.map)}</a> · ${esc(domain)}</div>
</div></body></html>`
}

// ── B2B HOTEL LANDING — page HTML STANDALONE (sans React) INDEXABLE, la 1re
// surface SEO à INTENTION D'ACHAT PRO (vertical RÉCIF/hôtels, offre LIVE 89 $/mo,
// essai 30 j). Cible « sargassum monitoring/widget/alerts for hotels <region> » :
// requêtes que TOUTES nos ~125 pages/région ignoraient (100 % intention voyageur).
// Contenu anti-thin = tableau de couverture RÉ-LOCALISÉ (vraies plages + hôtels
// qu'on surveille déjà) + périmètre de validation explicite ; aucun taux global
// n'est attribué à une région sans backtest régional publié.
// Lead = usage PRIVÉ (brief + alertes, zéro dev, zéro expo publique) puis badge
// public OPT-IN — l'argent ne touche jamais le verdict (le badge n'affiche que le
// MÊME verdict neutre ; « tu choisis de le montrer, jamais ce qu'il dit »). CTA →
// /?pro=1 avec UTM (utm_campaign=b2b_widget_<id>) pour que sg_b2b_visit attribue.
function buildHotelLanding(region, resorts, beaches, data, lang, today, domain, prefix = '', now = Date.now()) {
  const es = lang === 'es'
  const _ = (en, esT) => (es ? esT : en)
  const C = { clean: '#16A34A', moderate: '#D97706', avoid: '#DC2626' }
  const W = { clean: _('Clean', 'Limpia'), moderate: _('Moderate', 'Moderada'), avoid: _('Avoid', 'Evitar') }
  const observationLabel = formatSatelliteObservationLabel(data, lang, now)
  const unavailable = unavailableBeachDecisionLabel(data, lang, now)
  const rn = esc(region.name)
  const methodHref = `${prefix}/${es ? 'metodologia' : 'methodology'}/`
  const pro = (pos) => `https://${domain}/?pro=1&amp;utm_source=organic&amp;utm_medium=landing&amp;utm_campaign=b2b_widget_${region.id}&amp;utm_content=${pos}`
  // Tableau de couverture : chaque plage qu'on surveille + les VRAIS hôtels dessus
  // (fait public = quelle plage borde l'hôtel ; jamais « nos clients »/endorsement).
  const byBeach = {}
  for (const r of resorts) (byBeach[r.beachId] = byBeach[r.beachId] || []).push(r)
  const covRows = beaches.filter(b => (byBeach[b.id] || []).length).map(b => {
    const decision = getPublishableBeachDecision(data, b.lv, now)
    const st = decision.available ? decision.status : null
    const label = decision.available ? W[st] : unavailable
    const rs = byBeach[b.id]
    const names = rs.slice(0, 3).map(r => esc(r.name)).join(', ')
    const more = rs.length > 3 ? ` +${rs.length - 3}` : ''
    return `<li><span class="d" style="background:${C[st] || '#999'}"></span><span class="n"><b>${esc(b.name)}</b> · ${esc(label)}<br><small>${names}${more}</small></span></li>`
  }).join('')
  const secs = [
    [_('Start private: a morning brief and staff alerts — no widget, no developer',
       'Empieza en privado: boletín matinal y alertas para tu equipo — sin widget, sin programador'),
     _(`Your first day is invisible to guests. When a fresh satellite observation is available, you get your beach's status and 7-day outlook by email, plus an alert when a new valid satellite read changes the decision. If the observation is delayed or cannot be verified, the brief says so and never repeats a stale verdict. No code, no embed, nothing on your public site. Point a family to a clear cove when a current reading supports it, move the beach wedding, brief the team — off a neutral verdict everyone sees. Most properties never need more than this.`,
       `Tu primer día es invisible para los huéspedes. Cuando hay una observación satelital reciente, recibes por email el estado de tu playa y el pronóstico a 7 días, además de una alerta cuando una nueva lectura válida cambia la decisión. Si la observación se retrasa o no puede verificarse, el boletín lo indica y nunca repite un veredicto antiguo. Sin código, sin embed, nada en tu sitio público. Orienta a una familia a una cala limpia cuando una lectura actual lo respalda, mueve la boda en la playa e informa al equipo con un veredicto neutral. La mayoría no necesita nada más.`)],
    [_('When your beach is clean, say so — with a badge you control',
       'Cuando tu playa está limpia, dilo — con una insignia que tú controlas'),
     _(`The conversation about your beach happens on Google and TripAdvisor whether you join it or not. When you're ready, add the latest published beach status to your own booking page — the same honest verdict, under your roof instead of a stranger's photo. It's opt-in: you choose whether to show it, never what it says. On a low-confidence day it reads "uncertain" rather than a promise, so you're never caught claiming clean when the sea says otherwise. Green means green because the satellite says so, not because it sells rooms.`,
       `La conversación sobre tu playa ocurre en Google y TripAdvisor, participes o no. Cuando quieras, añade el último estado publicado de tu playa a tu propia página de reservas — el mismo veredicto honesto, bajo tu techo en lugar de la foto de un desconocido. Es opcional: tú eliges si lo muestras, nunca lo que dice. En un día de baja confianza dice "incierto" en vez de una promesa, así nunca te pillan afirmando "limpia" cuando el mar dice lo contrario. Verde es verde porque lo dice el satélite, no porque venda habitaciones.`)],
    [_('Measured, not guessed — and we publish when we’re wrong',
       'Medido, no adivinado — y publicamos cuándo fallamos'),
     _(`Raw AFAI observations distributed through NOAA/AOML ERDDAP are basin-wide inputs, not a verdict for a specific beach. Copernicus Marine currents and Open-Meteo wind add transport context. We turn the available inputs into a per-beach, 7-day forecast with confidence — and publish the dated validation record with its scope and limitations. The public dated validation record currently covers Martinique and Guadeloupe; it does not establish an accuracy rate for ${region.name}. Check the methodology and each forecast's data age and confidence before acting. We publish hits and misses, not guarantees. He watches the sea, never your guests — and never his own scoreboard.`,
       `Las observaciones AFAI distribuidas por NOAA/AOML ERDDAP son datos de escala oceánica, no un veredicto para una playa concreta. Las corrientes de Copernicus Marine y el viento de Open-Meteo aportan contexto de transporte. Combinamos los datos disponibles en un pronóstico por playa a 7 días con confianza — y publicamos el historial fechado con su alcance y limitaciones. El registro público de validación cubre actualmente Martinica y Guadalupe; no establece una tasa de acierto para ${region.name}. Consulta la metodología y la antigüedad y confianza de cada pronóstico antes de actuar. Publicamos aciertos y fallos, no garantías. Mira el mar, nunca a tus huéspedes — ni su propio marcador.`)],
  ].map(([h, b], i) => `<h2>${esc(h)}</h2><p>${esc(b)}</p>${i === 2 ? `<p><a class="lnk" href="${methodHref}">${_('See our published accuracy record', 'Ver nuestro historial de precisión publicado')} →</a></p>` : ''}`).join('')
  const accuracyFaq = _(
    `We do not yet publish a separately validated accuracy percentage for ${region.name}. The public dated record currently covers Martinique and Guadeloupe, so it should not be read as a measured result for this market. Each forecast shows its data age and confidence; see the methodology for the limits.`,
    `Aún no publicamos un porcentaje de precisión validado por separado para ${region.name}. El historial público fechado cubre actualmente Martinica y Guadalupe, por lo que no debe interpretarse como un resultado medido para este mercado. Cada pronóstico muestra la antigüedad de los datos y su confianza; consulta la metodología para conocer los límites.`
  )
  const faq = [
    [_('How much is it, and is there really no sales call?', '¿Cuánto cuesta y de verdad no hay llamada de ventas?'),
     _('$89/month or $790/year — about two months free on the annual plan. No setup fee, no per-booking cut, no upsell call. You start on a 30-day free trial with no credit card, so you can see it work before you decide.',
       '89 US$/mes o 790 US$/año — unos dos meses gratis en el plan anual. Sin cuota de alta, sin comisión por reserva, sin llamada de venta. Empiezas con una prueba de 30 días sin tarjeta, para verlo funcionar antes de decidir.')],
    [_('Do I have to put "seaweed" on my website?', '¿Tengo que poner "sargazo" en mi web?'),
     _('No. By default nothing is public — you get the morning brief and staff alerts privately. The public clean-beach badge is opt-in and entirely yours to switch on or off. Most properties run it staff-only and only show the badge on good days.',
       'No. Por defecto nada es público — recibes el boletín matinal y las alertas en privado. La insignia pública de playa limpia es opcional y tú la enciendes o apagas. La mayoría lo usa solo para el equipo y muestra la insignia solo en los días buenos.')],
    [_('How is this different from free NOAA data — and what if it’s wrong in front of a guest?', '¿En qué se diferencia de los datos gratis de NOAA — y si falla delante de un huésped?'), accuracyFaq],
  ].map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')
  const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [
    [_('How much is it, and is there really no sales call?', '¿Cuánto cuesta y de verdad no hay llamada de ventas?'), _('$89/month or $790/year, about two months free on the annual plan. No setup fee, no per-booking cut, no upsell call. Start on a 30-day free trial with no credit card.', '89 US$/mes o 790 US$/año, unos dos meses gratis al año. Sin cuota de alta ni comisión por reserva. Prueba de 30 días sin tarjeta.')],
    [_('Do I have to put seaweed on my website?', '¿Tengo que poner sargazo en mi web?'), _('No. By default the morning brief and staff alerts stay private. The public clean-beach badge is opt-in and yours to switch on or off.', 'No. Por defecto el boletín y las alertas son privados. La insignia pública es opcional, tú la enciendes o apagas.')],
    [_('How accurate is it?', '¿Qué precisión tiene?'), accuracyFaq],
  ].map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }
  const slug = es ? 'sargazo-para-hoteles' : 'sargassum-for-hotels'
  const canonical = `https://${domain}${prefix}/${slug}/`
  const title = _(`Sargassum Monitoring for ${region.name} Hotels & Resorts`, `Monitoreo de Sargazo para Hoteles de ${region.name}`)
  const desc = _(`Satellite-measured sargassum briefs + staff alerts for your exact ${region.name} beach. Private by default, public badge optional. $89/mo, 30-day free trial, no card.`,
                 `Boletines de sargazo medidos por satélite + alertas para tu playa de ${region.name}. Privado por defecto, insignia pública opcional. 89 US$/mes, prueba 30 días sin tarjeta.`)
  const h1 = _(`Guests Google your beach’s seaweed before they book. Right now, a stranger’s photo answers for you.`,
               `Tus huéspedes buscan el sargazo de tu playa antes de reservar. Ahora, la foto de un desconocido responde por ti.`)
  const lede = _(`A family booking ${region.name} this weekend is already searching "sargassum" — and the answer they find is a stranger’s worst-day photo of a beach that may not even be yours. You can’t stop guests from checking. You can be the one who actually knows. We use the latest available satellite observation for the beach in front of your property and send a morning brief when data are available — privately, before a guest ever walks down to the water.`,
                 `Una familia que reserva ${region.name} este fin de semana ya está buscando "sargazo" — y lo que encuentra es la foto del peor día de un desconocido, de una playa que quizá ni es la tuya. No puedes impedir que miren. Sí puedes ser quien de verdad sabe. Consultamos la última observación satelital disponible para la playa frente a tu propiedad y enviamos un boletín matinal cuando hay datos — en privado, antes de que un huésped baje al agua.`)
  const covTitle = _(`The ${region.name} beaches we already watch`, `Las playas de ${region.name} que ya vigilamos`)
  const covSub = _(`A current beach decision is shown only when the satellite observation is within the freshness window; otherwise it is paused. Coverage near these properties is listed below.`,
                   `La decisión actual de una playa solo se muestra cuando la observación satelital está dentro de la ventana de vigencia; de lo contrario queda suspendida. La cobertura cercana a estas propiedades se muestra a continuación.`)
  const priceTitle = _('Start free in two minutes — no card, no call', 'Empieza gratis en dos minutos — sin tarjeta, sin llamada')
  const priceBody = _(`Pricing is stated up front: $89/month or $790/year. Start a 30-day free trial — no credit card, no sales call. You set it up yourself, and you decide what stays private and what, if anything, goes public. If it doesn’t earn its place next to your room rates, you walk having spent nothing.`,
                      `El precio va por delante: 89 US$/mes o 790 US$/año. Empieza una prueba de 30 días — sin tarjeta, sin llamada de venta. Lo configuras tú, y decides qué queda privado y qué, si acaso, se hace público. Si no se gana su sitio junto a tus tarifas, te vas sin haber gastado nada.`)
  const ld = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: _('Map', 'Mapa'), item: `https://${domain}${prefix}/` },
      { '@type': 'ListItem', position: 2, name: title, item: canonical } ] },
    faqLd,
  ].map(o => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('')
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${canonical}">
<link rel="alternate" hreflang="${lang}" href="${canonical}" /><link rel="alternate" hreflang="x-default" href="${canonical}" />
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="https://${domain}/og-image.png"><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image">
${ld}
<style>*{box-sizing:border-box;margin:0}body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#F7F5EF;color:#15110d;line-height:1.55;padding:16px 0}.wrap{max-width:680px;margin:0 auto;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 8px 40px rgba(0,0,0,.08)}.hd{background:linear-gradient(135deg,#0B2230,#155A5A 45%,#C97E3A 85%,#F2B05E);color:#fff;padding:30px 24px}.hd .k{font-size:11px;letter-spacing:.12em;text-transform:uppercase;opacity:.85}.hd h1{font-size:26px;margin:8px 0 10px;line-height:1.18}.hd p{font-size:14px;opacity:.94}.bd{padding:22px 24px}.bd h2{font-size:19px;margin:22px 0 6px;line-height:1.25}.bd p{font-size:15px;margin:0 0 8px}.lnk{color:#0f7d72;font-weight:700;text-decoration:none}.cov{background:#FAF8F1;border:1px solid #eadfc6;border-radius:14px;padding:14px 16px;margin:18px 0}.cov h2{margin-top:2px}.cov ul{list-style:none;margin-top:8px}.cov li{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #eee}.cov .d{width:14px;height:14px;border-radius:50%;flex:none}.cov .n{flex:1}.cov .n small{color:#7a756c;font-size:12.5px}.price{background:#F3EEFB;border:1px solid #dfd0f2;border-radius:14px;padding:16px 18px;margin:20px 0}.price b{font-size:19px}.cta{display:block;text-align:center;background:linear-gradient(135deg,#0F7D72,#1A5852);color:#fff;text-decoration:none;border-radius:14px;padding:16px 18px;margin:14px 0;font-weight:700;font-size:15.5px}h3{font-size:15.5px;margin:16px 0 2px}.faq h3{color:#0B2230}.formbox{display:none;background:#FAF8F1;border:1px solid #eadfc6;border-radius:14px;padding:16px 18px;margin:20px 0}.formbox h2{font-size:17px;margin:0 0 8px}.formbox p{font-size:14px;margin:0 0 10px;opacity:.9}.formbox input{width:100%;box-sizing:border-box;padding:10px 12px;margin:0 0 8px;border:1px solid #ddd0b8;border-radius:8px;font-size:14px;background:#fff}.formbox .cta{margin:8px 0 0;width:auto;display:inline-block}.formnote{font-size:11.5px;color:#8a857c;margin:6px 0 0}.ft{font-size:11.5px;color:#8a857c;padding:8px 24px 22px}.ft a{color:#0f7d72}</style></head>
<body><div class="wrap">
<div class="hd"><div class="k">${rn} · ${_('For hotels & resorts', 'Para hoteles')}</div><h1>${esc(h1)}</h1><p>${_('Satellite-measured, not guessed. Private by default.', 'Medido por satélite, no adivinado. Privado por defecto.')}</p></div>
<div class="bd">
<p>${esc(lede)}</p>
<a class="cta" href="${pro('hero')}">${_('Start free — watch your beach', 'Empieza gratis — vigila tu playa')} →</a>
${secs}
<div class="cov"><h2>${esc(covTitle)}</h2><p>${esc(covSub)} · ${esc(observationLabel)}</p><ul>${covRows || `<li><span class="n"><small>${_('Coverage details may vary; check the observation time in the brief.', 'La cobertura puede variar; consulta la hora de observación en el boletín.')}</small></span></li>`}</ul></div>
<a class="cta" href="${pro('coverage')}">${_("Check your beach's latest reading — start free", 'Consulta la última lectura de tu playa — empieza gratis')} →</a>
<div class="price"><h2>${esc(priceTitle)}</h2><p>${esc(priceBody)}</p><p><b>${_('$89/mo · $790/yr', '89 US$/mes · 790 US$/año')}</b> — ${_('30-day free trial, no card, no call.', 'prueba de 30 días, sin tarjeta, sin llamada.')}</p></div>
<a class="cta" href="${pro('pricing')}">${_('Start your 30-day trial', 'Empieza tu prueba de 30 días')} →</a>
${['mq','gp','florida','puntacana','rivieramaya'].includes(region.id) ? `
<div class="formbox" id="sg-b2b-form-wrap">
  <h2>${_('Create my hotel account', 'Crear mi cuenta de hotel')}</h2>
  <p>${_('30-day free trial — no card, no call.', 'Prueba de 30 días gratis — sin tarjeta, sin llamada.')}</p>
  <form id="sg-b2b-form" action="/api/b2b-trial.php" method="POST">
    <input type="hidden" name="island" value="${esc(region.id)}">
    <input type="email" name="email" placeholder="${_('you@email.com', 'tu@email.com')}" required>
    <input type="text" name="name" placeholder="${_('Your hotel name', 'Nombre de tu hotel')}">
    <button type="submit" class="cta">${_('Start 30-day trial', 'Empezar prueba de 30 días')}</button>
  </form>
  <p class="formnote">${_('Your email is used only for your Pro access. No resale.', 'Tu email solo se usa para tu acceso Pro. Sin reventa.')}</p>
  <p class="formnote" id="sg-b2b-form-status" role="status" aria-live="polite"></p>
</div>` : ''}
<div class="faq"><h2>${_('Questions', 'Preguntas')}</h2>${faq}</div>
</div>
<div class="ft">${_('Independent satellite observations · check observation time and confidence', 'Observaciones satelitales independientes · consulta la hora y la confianza')} · <a href="${methodHref}">${_('Validation scope', 'Alcance de validación')}</a> · <a href="${prefix}/">${_('Map', 'Mapa')}</a> · ${esc(domain)}</div>
</div>
<script>(function(){
  try {
    if (/[?&]b2bform=0/.test(location.search)) return;
    var wrap=document.getElementById('sg-b2b-form-wrap');
    var form=document.getElementById('sg-b2b-form');
    if(!wrap || !form) return;
    wrap.style.display='block';
    var button=form.querySelector('button[type="submit"]');
    var status=document.getElementById('sg-b2b-form-status');
    form.addEventListener('submit',function(event){
      event.preventDefault();
      if(!form.reportValidity()) return;
      if(button) button.disabled=true;
      if(status) status.textContent='${_('Activating your trial…', 'Activando tu prueba…')}';
      var fields=new FormData(form);
      var name=String(fields.get('name')||'').trim();
      fetch(form.action,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          email:String(fields.get('email')||'').trim(),
          name:name,
          island:String(fields.get('island')||'').trim(),
          marketingConsent:false,
          consentSource:'hotel_landing'
        })
      }).then(function(response){
        return response.json().catch(function(){return {};}).then(function(data){
          if(!response.ok || data.ok!==true || data.persisted!==true || typeof data.token!=='string' || !data.token) throw new Error('trial_not_confirmed');
          return data;
        });
      }).then(function(data){
        var target=new URL('/',location.origin);
        target.searchParams.set('k',data.token);
        if(name) target.searchParams.set('name',name);
        location.assign(target.toString());
      }).catch(function(){
        if(status) status.textContent='${_('We could not confirm your trial. Please retry in a moment.', 'No pudimos confirmar tu prueba. Inténtalo de nuevo en un momento.')}';
        if(button) button.disabled=false;
      });
    });
  } catch(e) {}
})();</script>
</body></html>`
}


function sanitizeCadenceClaims(value, lang = 'en') {
  if (typeof value === 'string') {
    const replacement = lang === 'es'
      ? 'cuando se publican nuevas observaciones satelitales validadas'
      : 'when new validated satellite observations are published';
    let text = value;
    // Honnêteté datée (2026-12-21) : le satellite n'est jamais « live/en vivo ».
    // Les titres/ancres hérités du contenu SEO sont rendus en verdict daté.
    if (lang === 'es') {
      text = text.replace(/\(Lista en Vivo\)/gi, '(veredicto fechado)');
      text = text.replace(/— Lista en Vivo\b/gi, '— veredicto fechado');
      text = text.replace(/\bMapa( del Sargazo)? en Vivo\b/gi, 'Mapa$1 fechado');
      text = text.replace(/\bEstado en Vivo\b/gi, 'Estado fechado');
      text = text.replace(/\ben vivo\b/gi, 'con veredicto fechado');
    } else {
      text = text.replace(/\(Live List\)/gi, '(dated verdict)');
      text = text.replace(/\bLive (Map|List|Status|Beach)\b/g, 'Dated $1');
      text = text.replace(/\blive map\b/gi, 'dated map');
    }
    if (lang === 'es') {
      text = text.replace(/\b(?:4|cuatro)\s*(?:×|x|veces)\s*(?:al|por|\/)\s*d[ií]a\b/gi, replacement);
      text = text.replace(/\bcada pocas horas\b/gi, replacement);
      text = text.replace(/\b(actualizad[oa]s?|refrescad[oa]s?)\s+(?:hoy|today)\b/gi, '$1 ' + replacement);
    } else {
      text = text.replace(/\b(?:4|four)\s*(?:×|x|times)\s*(?:a\s+day|daily|per\s+day|\/day)\b/gi, replacement);
      text = text.replace(/\b(?:updated|refreshed|recalculated)\s+daily\b/gi, 'updated ' + replacement);
      text = text.replace(/\bupdated today\b/gi, 'updated ' + replacement);
    }
    return text;
  }
  if (Array.isArray(value)) return value.map(item => sanitizeCadenceClaims(item, lang));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitizeCadenceClaims(item, lang)]));
  }
  return value;
}

function generateRegionSeoPages(region, distDir, options = {}) {
  const RL = require('./region-langs.cjs')
  const domain = region.domain
  const primary = RL.normLang(region.primaryLang)
  // Langues émises : primaire (racine) + secondaires AVEC fichier de contenu, sous
  // /<lang>/. FL/PC déclarent secondaryLangs:["es"] sans florida.es.json → restent
  // mono-langue (EN racine), sortie inchangée. Riviera Maya : ES racine + EN /en/.
  const langs = RL.emittedLangs(region)
  const contents = {}
  for (const l of langs) {
    const c = loadJSON(RL.seoContentPath(region.id, l, l === primary), null)
    if (c) contents[l] = sanitizeCadenceClaims(c, l)
  }
  if (!contents[primary]) { console.warn(`   ⚠ seo-pages région: pas de regions/seo-content/${region.id}.json — pages non générées`); return }
  const useLangs = langs.filter(l => contents[l])

  // ── Données partagées (indépendantes de la langue) ──
  const resorts = loadJSON(path.join(ROOT, 'regions', 'resorts', `${region.id}.json`), [])
  const data = options.data || loadJSON(path.join(ROOT, 'public', 'api', 'copernicus', region.id, 'sargassum.json'), { levels: [], weekly: {} })
  const now = Number.isFinite(options.now) ? options.now : Date.now()
  // Public accuracy claims must come from the dated track record, never the raw
  // backtest input (which has no reliable region scope and can be stale).
  const trackRecord = options.trackRecord || loadJSON(path.join(ROOT, 'public', 'api', 'copernicus', 'track-record.json'), null)
  const accuracy = resolvePublicAccuracy(trackRecord, region.id)
  const photos = loadJSON(path.join(ROOT, 'public', 'data', 'beaches-images.json'), {})
  const photoOf = id => (photos[id] && fs.existsSync(path.join(ROOT, 'public', 'beaches', photos[id])) ? photos[id] : null) // jamais d'<img> vers un fichier absent (QA liens 2026-12-21)
  const tpl = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8')
  const isoToday = new Date().toISOString().slice(0, 10)
  const levelsById = Object.fromEntries((data.levels || []).map(l => [l.id, l]))
  // slug + statut live sont indépendants de la langue → calculés une fois.
  const beaches = (region.beaches || []).map(b => ({ ...b, slug: getCanonicalSlug(b), lv: levelsById[b.id] || {} }))
  const byScore = [...beaches].sort((a, b2) => (b2.lv.score || 0) - (a.lv.score || 0))
  const resortsByBeach = {}
  for (const r of resorts) (resortsByBeach[r.beachId] = resortsByBeach[r.beachId] || []).push(r)

  // ── Index des slugs par langue : chaque page connaît l'URL de sa sœur (hreflang) ──
  const slugIndex = {}
  for (const l of useLangs) slugIndex[l] = buildSlugMap(region, l, contents[l], primary)

  // Sitemap commun à toutes les langues (objets {loc, changefreq, priority}).
  const sitemap = []

  for (const lang of useLangs) {
    emitLangPages({
      region, distDir, domain, lang, primary, useLangs, slugIndex, sitemap,
      content: contents[lang], t: T[lang], prefix: slugIndex[lang].prefix,
      routes: { best: slugIndex[lang].best, weekly: slugIndex[lang].weekly },
      tpl, resorts, data, now, accuracy, photos, photoOf, beaches, byScore, resortsByBeach, isoToday,
    })
  }

  // ── Sitemap unique (toutes langues), format historique (les générateurs frères
  //    reliability/month/health append en remplaçant </urlset>). ──
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map(u => `  <url><loc>https://${domain}${u.loc}</loc><lastmod>${isoToday}</lastmod><changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join('\n')}
</urlset>
`
  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf-8')
  console.log(`   → SEO régional ${region.id} (${useLangs.join('+')}) : ${sitemap.length} URLs sitemap · ${beaches.length} plages, ${resorts.length} resorts × ${useLangs.length} langue(s)`)
}

// Slugs d'une langue (clé = type de page). Primaire : routes depuis regions/<id>.json ;
// secondaire : routes depuis le fichier de contenu <id>.<lang>.json (slugs EN propres).
function buildSlugMap(region, lang, content, primary) {
  const isPrimary = lang === primary
  const routes = isPrimary ? (region.routes || {}) : (content.routes || {})
  const p = content.pages || {}
  return {
    prefix: isPrimary ? '' : `/${lang}`,
    beachesDir: T[lang].beachesDir,
    resortsDir: T[lang].resortsDir,
    forecast: p.forecast && p.forecast.slug,
    today: p.today && p.today.slug,
    map: p.map && p.map.slug,
    season: p.season && p.season.slug,
    methodology: lang === 'es' ? 'metodologia' : 'methodology',
    best: routes.best || null,
    weekly: routes.weekly || null,
    press: (content.press && content.press.slug) || null,
    semaforo: primary === 'es' ? 'semaforo-del-sargazo' : null,
  }
}

// Génère le jeu de pages d'UNE langue (préfixe '' = primaire racine, '/en' = secondaire).
// Toute la logique de page (hero SVG, FAQ, JSON-LD, briefs) est identique d'une langue
// à l'autre : seuls le préfixe d'URL, les liens internes et le cluster hreflang changent.
function emitLangPages(ctx) {
  const { region, distDir, domain, lang, primary, useLangs, slugIndex, sitemap,
    content, t, prefix, routes, tpl, resorts, data, now = Date.now(), accuracy, photos, photoOf, beaches, byScore, resortsByBeach, isoToday } = ctx
  const today = fmtDate(lang)
  // Slug de la landing B2B hôtels (intention d'achat pro) — lié + sitemapé.
  const hotelsSlug = lang === 'es' ? 'sargazo-para-hoteles' : 'sargassum-for-hotels'
  // Date courte pour les titles (jamais coupée : on trimme le reste AVANT de l'appender)
  const sw = s => STATUS_WORD[lang][s] || s || '—'
  const pushUrl = (loc, opt = {}) => sitemap.push({ loc, changefreq: opt.daily ? 'daily' : 'weekly', priority: opt.priority || '0.5' })
  const observationFreshness = getSatelliteObservationFreshness(data, now)
  const observationLabel = formatSatelliteObservationLabel(data, lang, now)
  const todayState = buildTodayHubState({ regionName: region.name, beaches: byScore, data, lang, now })
  const publishableRows = todayState.rows
  const hasPublishableRows = publishableRows.length > 0
  const unavailableQualifier = observationFreshness.state === 'delayed'
    ? (lang === 'es' ? 'observación retrasada' : 'observation delayed')
    : observationFreshness.state === 'unknown'
      ? (lang === 'es' ? 'observación no verificable' : 'observation unverified')
      : (lang === 'es' ? 'estado no disponible' : 'status unavailable')
  const freshnessUnavailableHtml = '<p class="sg-status-unavailable">' + esc(todayState.unavailableMessage || (lang === 'es' ? 'No hay datos de playa publicables.' : 'No publishable beach data is available.')) + '</p>'

  // Cluster hreflang : une page connaît ses sœurs dans toutes les langues émises.
  // Pages hub : slug par langue (slugIndex). Plages/resorts : slug identique (dérivé
  // du nom) entre langues, seul le préfixe + le dossier changent. x-default = primaire.
  const altsForKind = kind => useLangs.filter(l => slugIndex[l][kind])
    .map(l => ({ lang: l, href: `https://${domain}${slugIndex[l].prefix}/${slugIndex[l][kind]}/`, xDefault: l === primary }))
  const altsForBeach = b => useLangs.map(l => ({ lang: l, href: `https://${domain}${slugIndex[l].prefix}/${slugIndex[l].beachesDir}/${b.slug}/`, xDefault: l === primary }))
  const altsForResort = r => useLangs.map(l => ({ lang: l, href: `https://${domain}${slugIndex[l].prefix}/${slugIndex[l].resortsDir}/${r.slug}/`, xDefault: l === primary }))

  // Home en tête du sitemap (ordre historique : '/' d'abord).
  pushUrl(`${prefix}/`, { daily: true, priority: prefix === '' ? '1.0' : '0.9' })
  // /offres/ : page commerciale racine, livrée sur CHAQUE région
  // (writeCommercialPages, vite closeBundle, avant ce générateur),
  // auto-canonique et indexable. Absente du sitemap régional, les 4 domaines
  // USD ne l'annonçaient pas à Google alors que MQ/GP la listent
  // (vite.config.js, buildSitemap). Une seule entrée racine : /offres/
  // n'existe pas sous /<lang>/.
  if (prefix === '') pushUrl('/offres/', { priority: '0.8' })
  // /premium/ : même règle (page racine auto-canonique sur chaque région,
  // constat live 2026-12-24 : absente des 6 sitemaps alors que /offres/ y est).
  if (prefix === '') pushUrl('/premium/', { priority: '0.8' })
  // Page comparatif honnête (writeCommercialPages, slug localisé racine) :
  // même règle que /offres/, une seule entrée racine par domaine.
  if (prefix === '') pushUrl('/' + (primary === 'es' ? 'comparativa' : 'comparison') + '/', { priority: '0.7' })

  const beachLink = b => `<a href="${prefix}/${t.beachesDir}/${b.slug}/">${esc(b.name)}</a>`
  const hubLinks = (except) => {
    const p = content.pages
    const items = [
      ['map', `${prefix}/${p.map.slug}/`, p.map.h1], ['forecast', `${prefix}/${p.forecast.slug}/`, p.forecast.h1],
      ['today', `${prefix}/${p.today.slug}/`, lang === 'es' ? `Playas limpias hoy en ${region.name}` : `Clean beaches today in ${region.name}`], ['season', `${prefix}/${p.season.slug}/`, p.season.h1],
    ]
    // Maillage des pages générées HORS seo-content (étaient orphelines = crawl-starved) :
    // best (transactionnel) + weekly (haute-intention) + méthodologie (E-E-A-T).
    if (routes.best) items.push(['best', `${prefix}/${routes.best}/`, lang === 'es' ? 'Mejores playas sin sargazo' : 'Best beaches without sargassum'])
    if (routes.weekly) items.push(['weekly', `${prefix}/${routes.weekly}/`, lang === 'es' ? 'Sargazo esta semana' : 'Sargassum this week'])
    items.push(['method', `${prefix}/${lang === 'es' ? 'metodologia' : 'methodology'}/`, lang === 'es' ? 'Metodología y alcance de validación' : 'Methodology & validation scope'])
    // hotels : landing B2B intention d'achat (RÉCIF/live) — maillée depuis chaque hub.
    // /premium/ (achat des passes) n'existe qu'à la racine et est rédigée dans la
    // langue commerciale de la région : lien depuis les pages de la langue
    // primaire seulement, jamais /<lang>/premium/ (route inexistante = 404).
    if (lang === primary) items.push(['premium', '/premium/', lang === 'es' ? 'Pases y acceso premium' : 'Premium passes & access'])
    // /offres/ : page commerciale racine, listée au sitemap régional (plus bas)
    // mais sans AUCUN lien entrant → orpheline sur toutes les régions générées
    // (mesuré 2026-12-15 : 1 URL sitemap sans inbound par région). Même règle
    // que /premium/ : racine seulement, jamais /<lang>/offres/ (404).
    if (lang === primary) items.push(['offres', '/offres/', lang === 'es' ? 'Ofertas y precios' : 'Offers & pricing'])
    if (lang === primary) items.push(['comparatif', '/' + (lang === 'es' ? 'comparativa' : 'comparison') + '/', lang === 'es' ? 'Comparativa honesta de fuentes de sargazo' : 'Honest sargassum source comparison'])
    if (resorts.length) items.push(['hotels', `${prefix}/${hotelsSlug}/`, lang === 'es' ? 'Para hoteles' : 'For hotels'])
    // press (kit média / E-E-A-T) : sinon orpheline = liée seulement par le sitemap.
    if (content.press && content.press.slug) items.push(['press', `${prefix}/${content.press.slug}/`, lang === 'es' ? 'Prensa y medios' : 'Press & media'])
    // La page santé est générée séparément après ce générateur, en langue
    // PRIMAIRE seulement (health-page.cjs). Sans ce lien, elle n'est découverte
    // que par le sitemap malgré une demande organique réelle.
    if (lang === primary) {
      // Ancre verrouillée par tests/unit/riviera-maya-health-page-internal-link.test.cjs
      // (question honnête, pas de promesse) : ne pas la réécrire sans le test.
      items.push(['health', `/${lang === 'es' ? 'sargazo-salud-riesgos' : 'sargassum-health-risks'}/`, lang === 'es' ? '¿A qué huele el sargazo y es peligroso?' : 'Is sargassum dangerous? Health risks'])
    }
    // Hubs de cluster (annuaire plages, annuaire hôtels, semáforo) : ce sont des
    // pages INDEX du sitemap ; sans lien entrant elles ne sont découvrables que
    // par le sitemap (audit maillage interne 2026-12-14).
    items.push(['beaches', `${prefix}/${t.beachesDir}/`, t.allBeaches])
    if (resorts.length) items.push(['resorts', `${prefix}/${t.resortsDir}/`, lang === 'es' ? 'Todos los hoteles' : 'All resorts'])
    if (slugIndex[lang].semaforo) items.push(['semaforo', `${prefix}/${slugIndex[lang].semaforo}/`, lang === 'es' ? 'Semáforo del sargazo' : 'Sargassum traffic light'])
    // Pages partagées déployées avec la région (about/for-hotels) : liées seulement
    // si réellement présentes dans ce build (aucun 404 inventé).
    if (fs.existsSync(path.join(distDir, 'about', 'index.html'))) items.push(['about', '/about/', lang === 'es' ? 'Acerca de' : 'About'])
    if (fs.existsSync(path.join(distDir, 'for-hotels', 'index.html'))) items.push(['forhotels', '/for-hotels/', lang === 'es' ? 'Para hoteles' : 'For hotels'])
    // Cluster hub↔spoke : les pages éditoriales programmatiques (content.extraPages)
    // sont liées depuis chaque hub ET entre elles → aucune orpheline, autorité
    // concentrée sur le cluster. Filtre par langue (slug propre à la langue).
    for (const e of (content.extraPages || [])) {
      if ((e.lang && e.lang !== lang) || !e.slug || e.inNav === false) continue
      items.push([`extra:${e.slug}`, `${prefix}/${e.slug}/`, e.navLabel || smartTrim(e.h1 || e.title, 48)])
    }
    return `<p>${items.filter(([k]) => k !== except).map(([, href, label]) => `<a href="${href}">${esc(label)}</a>`).join(' · ')} · <a href="${prefix}/">${t.home}</a></p>`
  }

  // Regional beach directory: emit a real parent index at the same localized
  // path as the detail pages, so sitemap-listed beaches have a crawlable hub.
  const beachIndexPath = `${prefix}/${slugIndex[lang].beachesDir}/`
  const beachIndexTitle = smartTrim(lang === 'es'
    ? `${t.allBeaches} de ${region.name} — último estado publicado`
    : `${t.allBeaches} in ${region.name} — latest published sargassum status`, 68)
  const beachIndexDesc = trimDesc(lang === 'es'
    ? `Consulta el estado satelital disponible de las playas de ${region.name} y abre cada ficha para ver sus detalles.`
    : `Browse the available satellite status for beaches in ${region.name} and open each beach page for details.`)
  const beachIndexH1 = lang === 'es' ? `${t.allBeaches} de ${region.name}` : `${t.allBeaches} in ${region.name}`
  const beachIndexIntro = lang === 'es'
    ? 'Consulta el estado disponible por playa y abre su ficha para ver los detalles.'
    : 'Check each beach’s available status and open its page for details.'
  const beachIndexItems = buildBeachIndexItems(beaches, data, {
    lang,
    prefix,
    beachesDir: slugIndex[lang].beachesDir,
    now,
  })
  const beachIndexNoscript = `<article><h1>${esc(beachIndexH1)}</h1><p><em>${esc(t.updated(today))}</em></p><p><em>${esc(formatSatelliteObservationLabel(data, lang, now))}</em></p><p>${esc(beachIndexIntro)}</p><ul>${beachIndexItems}</ul>${hubLinks('beaches')}${networkFooter(region, t, lang)}</article>`
  const beachIndexAlternates = useLangs.map(l => ({
    lang: l,
    href: `https://${domain}${slugIndex[l].prefix}/${slugIndex[l].beachesDir}/`,
    xDefault: l === primary,
  }))
  const beachIndexHtml = pageShell(tpl, {
    title: beachIndexTitle,
    desc: beachIndexDesc,
    pathname: beachIndexPath,
    domain,
    lang,
    noscript: beachIndexNoscript,
    alternates: beachIndexAlternates,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: beachIndexTitle,
        description: beachIndexDesc,
        url: `https://${domain}${beachIndexPath}`,
        isPartOf: { '@type': 'WebApplication', name: region.name, url: `https://${domain}${prefix}/` },
      },
      breadcrumb(domain, [
        { name: t.home, path: `${prefix}/` },
        { name: beachIndexTitle, path: beachIndexPath },
      ]),
    ],
  }).replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
  writePage(distDir, beachIndexPath, beachIndexHtml)
  pushUrl(beachIndexPath, { daily: true, priority: '0.8' })

  // ── 1. Pages hub (forecast, today, map, season) ──
  const hubs = []
  const p = content.pages

  // forecast — aucun statut, score ou pronostic n'est rendu sans décision publiable.
  const forecastRowsHtml = hasPublishableRows
    ? '<ul>' + publishableRows.map(({ beach, decision }) =>
        '<li><strong>' + beachLink(beach) + '</strong> (' + esc(sw(decision.status)) + ', ' + esc(t.score) + ' ' + (decision.score ?? '—') + '/100) — ' + esc(forecastLine(data.weekly, beach.id, lang)) + '</li>'
      ).join('') + '</ul>'
    : freshnessUnavailableHtml
  const forecastTitle = hasPublishableRows ? p.forecast.title : smartTrim(p.forecast.title + ' — ' + unavailableQualifier, 70)
  const forecastDesc = hasPublishableRows ? p.forecast.desc : trimDesc(todayState.desc)
  const forecastH1 = hasPublishableRows ? p.forecast.h1 : smartTrim(p.forecast.h1 + ' — ' + unavailableQualifier, 80)
  const forecastIntro = hasPublishableRows ? p.forecast.intro : todayState.intro
  // CTA Pass prix existants ($8.99/$16.99, catalogue USD — jamais modifiés ici),
  // partagé forecast + today. Revue 2026-12-22 : sur le hub forecast EN/ES le
  // premier lien pass arrivait à 1 186-2 423 px (mobile) ; il passe juste
  // après l'intro datée, avant la liste des plages. UTM par hub pour la
  // lecture KPI J+7 (2026-12-29), aucun prix/checkout touché. Today garde
  // href="/premium/" plain : verrouillé par region-seo-today-intent-en-es.
  const passCtaHtml = source => '<p style="margin:16px 0"><a href="' + (source === 'today_hub' ? '/premium/' : '/premium/?utm_source=' + source + '&utm_medium=pass_cta_early') + '" style="display:inline-block;background:#0b6e63;color:#fff;padding:12px 20px;border-radius:999px;font-weight:700;text-decoration:none">' +
    (lang === 'es' ? 'Pase 7 días $8.99 una vez · 30 días $16.99 →' : '7-day Pass $8.99 once · 30 days $16.99 →') + '</a> ' +
    (lang === 'es'
      ? 'Pronóstico de 7 días por playa y alerta en cuanto llegue una nueva observación. El pase no crea un veredicto actual: cubre los días siguientes.'
      : '7-day forecast per beach and an alert as soon as a new observation lands. A pass does not create a current verdict: it covers the days ahead.') + '</p>'
  hubs.push({
    kind: 'forecast', sm: { daily: true, priority: '0.9' },
    slug: p.forecast.slug, title: forecastTitle, desc: forecastDesc,
    noscript: '<article><h1>' + esc(forecastH1) + '</h1><p class="sg-observation sg-observation--' + observationFreshness.state + '">' + esc(observationLabel) + '</p><p>' + esc(forecastIntro) + '</p>' + passCtaHtml('forecast_hub') +
      '<h2>' + esc(t.forecast7) + ' — ' + esc(region.name) + '</h2>' + forecastRowsHtml +
      '<h2>' + (lang === 'es' ? 'Cómo funciona nuestro pronóstico' : 'How our forecast works') + '</h2><p>' + esc(p.forecast.method) + '</p>' +
      hubLinks('forecast') + networkFooter(region, t, lang) + '</article>',
  })

  // today — même contrat de fraîcheur partagé par les autres hubs.
  // Réponse immédiate (valeur visiteur : plage trouvée/évitée, temps gagné)
  // AVANT le récit : carte-réponse datée, liste propre, classement complet,
  // CTA Pass prix existants ($8.99/$16.99, catalogue USD — jamais modifiés ici).
  const todayTitle = smartTrim(todayState.title, 70)
  const todayAnswerHtml = (() => {
    const card = inner => '<section style="background:linear-gradient(135deg,#07332f,#0b6e63);color:#fff;border-radius:20px;padding:20px 22px;margin:16px 0">' + inner + '</section>'
    if (!hasPublishableRows) {
      return card('<p style="margin:0;font-size:1.15em"><strong>' +
        (lang === 'es' ? 'Veredicto suspendido, no disfrazado.' : 'Verdict suspended, not dressed up.') + '</strong> ' +
        esc(todayState.unavailableMessage || '') + '</p>')
    }
    const best = todayState.best
    const bestForecast = forecastLine(data.weekly, best.beach.id, lang)
    const headline = todayState.cleanCount
      ? (lang === 'es'
        ? `Hoy, empieza por ${best.beach.name}`
        : `Today, start with ${best.beach.name}`)
      : (lang === 'es'
        ? 'Ninguna playa clasificada limpia en esta observación'
        : 'No beach rated clean in this observation')
    const detail = (lang === 'es'
      ? `${todayState.cleanCount} de ${publishableRows.length} playas limpias en la lectura fechada de arriba${todayState.avoidCount ? ` · ${todayState.avoidCount} a evitar en esa misma lectura` : ''}. Mejor opción: `
      : `${todayState.cleanCount} of ${publishableRows.length} beaches clean in the dated reading above${todayState.avoidCount ? ` · ${todayState.avoidCount} to skip in that same reading` : ''}. Best pick: `) +
      '<strong>' + beachLink(best.beach).replace('<a ', '<a style="color:#ffe9a8" ') + '</strong>' +
      (best.beach.commune ? ' · ' + esc(best.beach.commune) : '') +
      ' — ' + esc(sw(best.decision.status)) +
      (best.decision.score != null ? ', ' + esc(t.score) + ' ' + best.decision.score + '/100' : '') +
      (bestForecast ? '<br>' + (lang === 'es' ? 'Pronóstico 7 días: ' : '7-day outlook: ') + esc(bestForecast) : '')
    return card('<p style="margin:0 0 8px;font-size:1.35em;line-height:1.25"><strong>' + esc(headline) + '</strong></p><p style="margin:0">' + detail + '</p>')
  })()
  const todayCleanHtml = hasPublishableRows && todayState.cleanRows.length
    ? '<h2>' + (lang === 'es' ? `Playas limpias en la última observación (${todayState.cleanCount})` : `Clean beaches in the latest observation (${todayState.cleanCount})`) + '</h2><ul>' +
      todayState.cleanRows.map(({ beach, decision }) => '<li><strong>' + beachLink(beach) + '</strong>' + (beach.commune ? ' · ' + esc(beach.commune) : '') + (decision.score != null ? ' — ' + esc(t.score) + ' ' + decision.score + '/100' : '') + '</li>').join('') + '</ul>'
    : ''
  const todayListHtml = hasPublishableRows
    ? '<h2>' + (lang === 'es' ? 'Todas las playas, de la mejor a la peor lectura' : 'Every beach, best to worst reading') + '</h2><ol>' + publishableRows.map(({ beach, decision }) => '<li><strong>' + beachLink(beach) + '</strong> — ' + esc(sw(decision.status)) + (decision.score != null ? ', ' + esc(t.score) + ' ' + decision.score + '/100' : '') + '</li>').join('') + '</ol>'
    : freshnessUnavailableHtml
  hubs.push({
    kind: 'today', sm: { daily: true, priority: '0.9' },
    slug: p.today.slug, title: todayTitle, desc: todayState.desc,
    noscript: '<article><h1>' + esc(todayState.h1) + '</h1><p class="sg-observation sg-observation--' + observationFreshness.state + '">' + esc(observationLabel) + '</p>' +
      todayAnswerHtml + passCtaHtml('today_hub') + '<p>' + esc(todayState.intro) + '</p>' +
      buildTodayShareBlock({ regionName: region.name, bestName: hasPublishableRows ? todayState.best.beach.name : null, bestScore: hasPublishableRows ? todayState.best.decision.score : null, cleanCount: todayState.cleanCount, totalCount: publishableRows.length, available: hasPublishableRows, observationLabel, pageUrl: 'https://' + domain + prefix + '/' + p.today.slug + '/', lang }) +
      todayCleanHtml + todayListHtml + passCtaHtml('today_hub') + hubLinks('today') + networkFooter(region, t, lang) + '</article>',
  })

  // map — les liens de plage restent crawlables, mais les décisions périmées sont masquées.
  const mapTitle = hasPublishableRows ? p.map.title : smartTrim(p.map.title + ' — ' + unavailableQualifier, 70)
  const mapDesc = hasPublishableRows ? p.map.desc : trimDesc(todayState.desc)
  const mapH1 = hasPublishableRows ? p.map.h1 : smartTrim(p.map.h1 + ' — ' + unavailableQualifier, 80)
  const mapIntro = hasPublishableRows ? p.map.intro : todayState.intro
  const mapItems = buildBeachIndexItems(beaches, data, { lang, prefix, beachesDir: t.beachesDir, now })
  hubs.push({
    kind: 'map', sm: { priority: '0.5' },
    slug: p.map.slug, title: mapTitle, desc: mapDesc,
    noscript: '<article><h1>' + esc(mapH1) + '</h1><p class="sg-observation sg-observation--' + observationFreshness.state + '">' + esc(observationLabel) + '</p><p>' + esc(mapIntro) + '</p>' +
      '<h2>' + esc(t.allBeaches) + '</h2><ul>' + mapItems + '</ul>' +
      hubLinks('map') + networkFooter(region, t, lang) + '</article>',
  })

  // season — calendrier mois par mois
  hubs.push({
    kind: 'season', sm: { priority: '0.5' },
    slug: p.season.slug, title: p.season.title, desc: p.season.desc,
    noscript: `<article><h1>${esc(p.season.h1)}</h1><p>${t.updated(today)}</p>
${p.season.intro ? `<p>${esc(p.season.intro)}</p>` : ''}
${(p.season.months || []).map(m => `<h2>${esc(m.period)}</h2><p>${esc(m.text)}</p>`).join('')}
<h2>${lang === 'es' ? 'Consejos para reservar' : 'Booking tips'}</h2><p>${esc(p.season.tips || '')}</p>
${hubLinks('season')}${networkFooter(region, t, lang)}</article>`,
  })

  // methodology — keep the page indexable even when no current regional
  // accuracy percentage is supported by the public, fresh validation record.
  {
    const h1d = accuracy?.available ? accuracy.horizons['J+1'] : null
    const h3d = accuracy?.available ? accuracy.horizons['J+3'] : null
    const methodSlug = lang === 'es' ? 'metodologia' : 'methodology'
    const scopeText = accuracy?.scopeLabel || (accuracy?.scopeRegions?.length ? accuracy.scopeRegions.map(x => String(x).toUpperCase()).join(' + ') : 'MQ + GP')
    const windowText = accuracy?.window?.from && accuracy?.window?.to
      ? ' (' + accuracy.window.from + ' → ' + accuracy.window.to + (accuracy.sampleSize ? ', n=' + accuracy.sampleSize : '') + ')'
      : ''
    const staleText = accuracy?.recordStale
      ? (lang === 'es' ? ' El último registro público está marcado como obsoleto.' : ' The latest public record is marked stale.')
      : ''
    const accLine = accuracy?.available
      ? (lang === 'es'
        ? 'Validación publicada para el alcance ' + scopeText + windowText + ': J+1 ' + h1d.statusMatchPct + '% y J+3 ' + h3d.statusMatchPct + '%. Es una métrica del alcance indicado, no una medición independiente de cada playa.'
        : 'Published validation for the ' + scopeText + ' scope' + windowText + ': J+1 ' + h1d.statusMatchPct + '% and J+3 ' + h3d.statusMatchPct + '%. This is a metric for the stated scope, not an independent measurement for every beach.')
      : (lang === 'es'
        ? 'No publicamos un porcentaje de precisión validado para ' + region.name + '. El registro público disponible cubre únicamente el alcance ' + scopeText + windowText + ' y no constituye un resultado medido para este mercado.' + staleText
        : 'No separately validated accuracy percentage is published for ' + region.name + '. The available public record covers only the ' + scopeText + ' scope' + windowText + ' and is not a measured result for this market.' + staleText)
    const body = lang === 'es'
      ? '<p>Usamos observaciones AFAI (Alternative Floating Algae Index) distribuidas por NOAA/AOML ERDDAP, con datos fuente del Laboratorio de Oceanografía Óptica de la Universidad del Sur de Florida (USF). La fuente es intermitente; cada resultado muestra la hora de la última observación disponible y su confianza. Para las balsas flotantes, el modelo usa una vida media de persistencia de 5 días; el material ya varado utiliza un término de persistencia provisional separado, que no representa un tiempo medido de limpieza. El pronóstico de 7 días combina persistencia, viento y detección de bancos en el mar.</p><p>Fuente AFAI: NOAA/AOML ERDDAP (datos fuente de USF). La hora de observación se muestra; los datos ausentes o antiguos no deben interpretarse como un estado actual.</p>'
      : '<p>We use AFAI (Alternative Floating Algae Index) observations distributed through NOAA/AOML ERDDAP, with source data from the USF Optical Oceanography Laboratory. The source is intermittent; each result shows the latest available observation timestamp and confidence. For floating mats, the model uses a 5-day persistence half-life; material already stranded on a beach uses a separate provisional persistence term, not a measured clearance time. The 7-day forecast combines persistence, wind and offshore sargassum-bank detection.</p><p>AFAI source: NOAA/AOML ERDDAP (source data from USF). Observation time is displayed; missing or old data should not be interpreted as a current beach state.</p>'

    hubs.push({
      kind: 'methodology', sm: { daily: true, priority: '0.5' },
      slug: methodSlug, title: smartTrim(t.methodTitle(region.name), 65), desc: t.methodDesc(region.name),
      noscript: `<article><h1>${t.methodH1}</h1><p><em>${t.updated(today)}</em></p>${body}<p><strong>${accLine}</strong></p>${hubLinks(null)}${networkFooter(region, t, lang)}</article>`,
    })
  }

  // semáforo — émis pour ES (primaire) et ses secondaires (en),
  // jamais pour les régions EN primaires (page intrinsèquement espagnole).
  if (!slugIndex[lang].semaforo) { /* skip: semáforo slug non défini pour cette langue */ }
  else {
    const sem = lang === 'es'
      ? { clean: '🟢 Verde — sin sargazo', moderate: '🟡 Amarillo — recale moderado', avoid: '🔴 Rojo — recale abundante' }
      : { clean: '🟢 Green — no sargassum', moderate: '🟡 Yellow — moderate landing', avoid: '🔴 Red — abundant landing' }
    const semRowsHtml = hasPublishableRows
      ? '<ul>' + publishableRows.map(({ beach, decision }) => '<li>' + (sem[decision.status] || '⚪') + ' — ' + beachLink(beach) + ' (' + (decision.score ?? '—') + '/100)</li>').join('') + '</ul>'
      : freshnessUnavailableHtml
    const semTitle = smartTrim((lang === 'es' ? 'Semáforo del sargazo — ' : 'Sargassum Traffic Light — ') + region.name + ' — ' + (hasPublishableRows ? (lang === 'es' ? 'última observación disponible' : 'latest observation available') : unavailableQualifier), 68)
    const semDesc = hasPublishableRows
      ? (lang === 'es'
          ? 'Semáforo del sargazo por playa en ' + region.name + ', según la última observación satelital disponible; pronóstico de 7 días y alertas cuando hay datos.'
          : 'Sargassum traffic light by beach in ' + region.name + ', based on the latest available satellite observation; 7-day forecast and alerts when data are available.')
      : trimDesc(todayState.desc)
    const semH1 = hasPublishableRows
      ? (lang === 'es' ? 'Semáforo del sargazo — ' : 'Sargassum Traffic Light — ') + region.name
      : (lang === 'es' ? 'Semáforo del sargazo — ' : 'Sargassum Traffic Light — ') + unavailableQualifier
    const semIntro = hasPublishableRows
      ? (lang === 'es'
          ? 'El semáforo independiente del sargazo: estados respaldados por la última observación satelital disponible.'
          : 'The independent sargassum traffic light: states backed by the latest available satellite observation.')
      : todayState.intro
    hubs.push({
      kind: 'semaforo', sm: { daily: true, priority: '0.5' },
      slug: 'semaforo-del-sargazo',
      title: semTitle,
      desc: semDesc,
      noscript: '<article><h1>' + esc(semH1) + '</h1><p class="sg-observation sg-observation--' + observationFreshness.state + '">' + esc(observationLabel) + '</p>' +
        '<p>' + esc(semIntro) + '</p>' + semRowsHtml +
        hubLinks('semaforo') + networkFooter(region, t, lang) + '</article>',
    })
  }

  // press — le compteur de plages propres vient uniquement des décisions publiables.
  if (content.press && content.press.slug) {
    const pr = content.press
    const cleanToday = hasPublishableRows ? publishableRows.filter(row => row.decision.status === 'clean').length : null
    const observationDate = observationFreshness.timestamp
      ? new Date(observationFreshness.timestamp).toISOString().slice(0, 10)
      : null
    const cleanCountClaim = lang === 'es'
      ? /Al \{updatedDate\}, \{cleanToday\} de \{beachCount\} playas monitoreadas están limpias\./gi
      : /As of \{updatedDate\}, \{cleanToday\} of \{beachCount\} tracked beaches read clean\./gi
    const cleanCountSummary = cleanToday === null
      ? (lang === 'es'
          ? 'El recuento actual de playas limpias se suspende porque la observación satelital está retrasada o no se puede verificar.'
          : 'The current clean-beach count is withheld because the satellite observation is delayed or cannot be verified.')
      : (lang === 'es'
          ? 'En la última observación satelital publicada (' + observationDate + '), ' + cleanToday + ' de ' + publishableRows.length + ' playas con estado publicable aparecen limpias.'
          : 'In the latest published satellite observation (' + observationDate + '), ' + cleanToday + ' of ' + publishableRows.length + ' beaches with a publishable status were classified clean.')
    const tok = s => String(s ?? '')
      .replace(cleanCountClaim, cleanCountSummary)
      .replace(/\{beachCount\}/g, beaches.length)
      .replace(/\{cleanToday\}/g, cleanToday === null ? (lang === 'es' ? 'no disponible' : 'unavailable') : cleanToday)
      .replace(/\{updatedDate\}/g, observationDate || (lang === 'es' ? 'fecha no disponible' : 'date unavailable'))
      .replace(/\{contact\}/g, pr.contact || region.emails?.support || '')
      .replace(/\{citation\}/g, pr.citation || '')

    // Source press copy contained network-wide accuracy tokens. Replace every
    // accuracy/backtest section with the same fresh, region-scoped contract.
    const validationSection = accuracy?.available
      ? {
          h2: lang === 'es' ? 'Resultados de validación' : 'Validation results',
          text: lang === 'es'
            ? 'Dentro del alcance declarado ' + accuracy.scopeLabel + ' (' + accuracy.window.from + ' a ' + accuracy.window.to + '), el estado previsto coincidió con el observado en ' + accuracy.horizons['J+1'].statusMatchPct + '% a J+1 (' + accuracy.horizons['J+1'].pairs + ' pares) y ' + accuracy.horizons['J+3'].statusMatchPct + '% a J+3 (' + accuracy.horizons['J+3'].pairs + ' pares). El registro contiene ' + accuracy.sampleSize + ' pares archivados en total. Son métricas agregadas del alcance indicado, no precisión por playa.'
            : 'Within the declared validation scope ' + accuracy.scopeLabel + ' (' + accuracy.window.from + ' to ' + accuracy.window.to + '), the issued beach-status forecast matched the later observed status in ' + accuracy.horizons['J+1'].statusMatchPct + '% at J+1 (' + accuracy.horizons['J+1'].pairs + ' pairs) and ' + accuracy.horizons['J+3'].statusMatchPct + '% at J+3 (' + accuracy.horizons['J+3'].pairs + ' pairs). The record contains ' + accuracy.sampleSize + ' archived pairs overall. These are aggregate scope metrics, not per-beach accuracy.',
        }
      : {
          h2: lang === 'es' ? 'Alcance de validación' : 'Validation scope',
          text: lang === 'es'
            ? (accuracy?.reason === 'region-not-covered'
                ? 'El registro público de validación no cubre esta región; no se publica un porcentaje de precisión regional.'
                : accuracy?.reason === 'stale'
                  ? 'El registro público de validación está obsoleto; no se publica un porcentaje de precisión actual.'
                  : 'El registro público de validación está ausente o incompleto; no se publica un porcentaje de precisión regional.')
            : (accuracy?.reason === 'region-not-covered'
                ? 'The public validation record does not cover this region; no regional accuracy percentage is published.'
                : accuracy?.reason === 'stale'
                  ? 'The public validation record is stale; no current accuracy percentage is published.'
                  : 'The public validation record is missing or incomplete; no regional accuracy percentage is published.'),
        }

    const pressSections = (pr.sections || [])
      .filter(section => {
        const heading = String(section.h2 || '')
        const body = String(section.text || '')
        return !/(?:accuracy|precision|precisión|backtest)/i.test(heading + ' ' + body)
          && !/\{accuracyJ[13]Pct\}/i.test(body)
      })
      .map(section => ({ ...section, text: tok(section.text) }))
    pressSections.push(validationSection)

    const rawDesc = String(pr.desc || '')
    const pressDesc = trimDesc(/(?:accuracy|precision|precisión|backtest|\{accuracyJ)/i.test(rawDesc)
      ? (lang === 'es'
          ? 'Recursos para prensa sobre el sargazo en ' + region.name + ': metodología, fuentes de datos y alcance de validación disponible.'
          : 'Press resources about sargassum in ' + region.name + ': methodology, data sources and the available validation scope.')
      : tok(rawDesc))
    const rawIntro = String(pr.intro || '')
    const pressIntro = /(?:accuracy|precision|precisión|backtest|\{accuracyJ)/i.test(rawIntro)
      ? (lang === 'es'
          ? 'Esta página resume las fuentes de datos, la metodología y el alcance de validación disponible para esta región.'
          : 'This page summarizes the data sources, methodology and available validation scope for this region.')
      : tok(rawIntro)

    hubs.push({
      kind: 'press', sm: { priority: '0.5' },
      slug: pr.slug, title: smartTrim(pr.title, 70), desc: pressDesc,
      noscript: '<article><h1>' + esc(pr.h1) + '</h1><p class="sg-observation sg-observation--' + observationFreshness.state + '">' + esc(observationLabel) + '</p><p>' + esc(pressIntro) + '</p>' +
        pressSections.map(section => '<h2>' + esc(section.h2) + '</h2><p>' + esc(tok(section.text)) + '</p>').join('') +
        hubLinks('press') + networkFooter(region, t, lang) + '</article>',
    })
  }

  // "Best beaches" — classement basé uniquement sur les décisions publiables.
  if (routes.best && beaches.length) {
    const rank = s => s === 'clean' ? 0 : s === 'moderate' ? 1 : 2
    const ranked = [...publishableRows].sort((a, b2) =>
      (rank(a.decision.status) - rank(b2.decision.status)) ||
      ((b2.decision.score || 0) - (a.decision.score || 0)))
    const hasBestRows = ranked.length > 0
    const cleanN = ranked.filter(row => row.decision.status === 'clean').length
    const bestTitle = hasBestRows
      ? smartTrim(lang === 'es'
          ? 'Mejores playas sin sargazo en ' + region.name + ' — última observación'
          : 'Best Beaches Without Sargassum in ' + region.name + ' — Latest Observation', 68)
      : smartTrim((lang === 'es' ? 'Mejores playas sin sargazo en ' : 'Best beaches without sargassum in ') + region.name + ' — ' + unavailableQualifier, 68)
    const bestDesc = hasBestRows
      ? trimDesc(lang === 'es'
          ? 'Las ' + cleanN + ' playas mejor clasificadas de ' + region.name + ' según la última observación satelital disponible. Beach Score y pronóstico por playa cuando hay datos.'
          : 'The ' + cleanN + ' cleanest beaches in ' + region.name + ' by latest published satellite status. Beach Score and forecast where data are available.')
      : trimDesc(todayState.desc)
    const bestH1 = hasBestRows
      ? (lang === 'es' ? 'Mejores playas sin sargazo en ' + region.name + ' — última observación disponible' : 'Best beaches without sargassum in ' + region.name + ' — latest published satellite status')
      : (lang === 'es' ? 'Clasificación actual no disponible en ' + region.name : 'Current beach ranking unavailable in ' + region.name)
    const bestIntro = hasBestRows
      ? (lang === 'es'
          ? 'Estas son las playas mejor clasificadas según el último estado satelital publicado; comprueba la hora y la confianza antes de salir.'
          : 'These are the highest-ranked beaches by latest published satellite status; check observation time and confidence before travelling.')
      : todayState.intro
    const bestRowsHtml = hasBestRows
      ? '<ol>' + ranked.map(({ beach, decision }) =>
          '<li><strong>' + beachLink(beach) + '</strong> — ' + esc(sw(decision.status)) + ', ' + esc(t.score) + ' ' + (decision.score ?? '—') + '/100' + (beach.commune ? ' · ' + esc(beach.commune) : '') + '</li>'
        ).join('') + '</ol>'
      : freshnessUnavailableHtml
    hubs.push({
      kind: 'best', sm: { daily: true, priority: '0.9' },
      slug: routes.best, title: bestTitle, desc: bestDesc,
      noscript: '<article><h1>' + esc(bestH1) + '</h1><p class="sg-observation sg-observation--' + observationFreshness.state + '">' + esc(observationLabel) + '</p><p>' + esc(bestIntro) + '</p>' +
        bestRowsHtml + hubLinks(null) + networkFooter(region, t, lang) + '</article>',
    })
  }

  // "This week" — un pronóstico uniquement si l'observation de base est publiable.
  if (routes.weekly && beaches.length) {
    const wk = data.weekly || {}
    const withClean = publishableRows.map(({ beach, decision }) => {
      const forecast = ((wk[beach.id] || {}).forecast || []).slice(0, 7)
      return { beach, decision, forecast, clean: forecast.filter(f => f.status === 'clean').length }
    }).filter(row => row.forecast.length > 0).sort((a, b2) => b2.clean - a.clean)
    const hasWeeklyForecast = withClean.length > 0
    const noForecastMessage = hasPublishableRows
      ? (lang === 'es'
          ? 'No hay un pronóstico de 7 días publicable para esta región. Comprueba la hora de la última observación.'
          : 'No publishable 7-day forecast is available for this region. Check the latest observation time.')
      : todayState.unavailableMessage
    const wkTitle = hasWeeklyForecast
      ? smartTrim(lang === 'es' ? 'Sargazo en ' + region.name + ' esta semana — pronóstico 7 días' : 'Sargassum in ' + region.name + ' This Week — 7-Day Outlook', 68)
      : smartTrim(region.name + ' — ' + (lang === 'es' ? 'pronóstico semanal no disponible' : 'weekly forecast unavailable'), 68)
    const wkDesc = hasWeeklyForecast
      ? trimDesc(lang === 'es'
          ? 'Pronóstico de sargazo a 7 días por playa para ' + region.name + ', basado en los datos disponibles. La hora de observación y la confianza pueden variar.'
          : '7-day sargassum forecast beach by beach for ' + region.name + ', based on available data. Observation time and confidence may vary.')
      : trimDesc(noForecastMessage)
    const wkH1 = hasWeeklyForecast
      ? (lang === 'es' ? 'Sargazo en ' + region.name + ' esta semana — última observación' : 'Sargassum in ' + region.name + ' this week — latest observation')
      : (lang === 'es' ? 'Pronóstico semanal no disponible en ' + region.name : 'Weekly forecast unavailable in ' + region.name)
    const wkIntro = hasWeeklyForecast
      ? (lang === 'es'
          ? 'El pronóstico de 7 días playa por playa, respaldado por la última observación publicable. Comprueba la hora y la confianza antes de decidir.'
          : 'The 7-day outlook beach by beach, backed by the latest publishable observation. Check observation time and confidence before deciding.')
      : noForecastMessage
    const weeklyRowsHtml = hasWeeklyForecast
      ? '<ul>' + withClean.map(({ beach, clean }) =>
          '<li><strong>' + beachLink(beach) + '</strong> — ' + clean + '/7 ' + (lang === 'es' ? 'días limpios' : 'clean days') + ' · ' + esc(forecastLine(data.weekly, beach.id, lang)) + '</li>'
        ).join('') + '</ul>'
      : '<p class="sg-status-unavailable">' + esc(noForecastMessage) + '</p>'
    hubs.push({
      kind: 'weekly', sm: { daily: true, priority: '0.9' },
      slug: routes.weekly, title: wkTitle, desc: wkDesc,
      noscript: '<article><h1>' + esc(wkH1) + '</h1><p class="sg-observation sg-observation--' + observationFreshness.state + '">' + esc(observationLabel) + '</p><p>' + esc(wkIntro) + '</p>' +
        weeklyRowsHtml + hubLinks('weekly') + networkFooter(region, t, lang) + '</article>',
    })
  }

  // ── Pages éditoriales programmatiques (content.extraPages[]) ──
  // Levier de scale long-traîne EN/ES, grounded sur les vraies requêtes GSC
  // (questions "is there sargassum… / porque hay sargazo", sécurité "es peligroso",
  // "playas sin sargazo", plages/villes spécifiques). Chaque page = noscript SSR
  // pur + FAQPage JSON-LD (featured-snippet / PAA bait) + breadcrumb, maillée vers
  // tous les hubs + le réseau inter-sites (jamais orpheline). Slug propre à la
  // langue → pas d'hreflang (pages spécifiques au marché ; canonical = self).
  // Additif : pas d'extraPages pour la langue ⇒ rendu inchangé.
  for (const e of (content.extraPages || [])) {
    if ((e.lang && e.lang !== lang) || !e.slug || !e.title) continue
    const secHtml = (e.sections || []).map(s => `<h2>${esc(s.h2)}</h2><p>${esc(s.text)}</p>`).join('')
    const faqArr = Array.isArray(e.faq) ? e.faq.filter(f => f && f.q && f.a) : []
    const faqLabel = lang === 'es' ? 'Preguntas frecuentes' : lang === 'fr' ? 'Questions fréquentes' : 'Frequently asked questions'
    const faqHtml = faqArr.length
      ? `<section><h2>${faqLabel}</h2>${faqArr.map(f => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('')}</section>` : ''
    const jsonLd = [breadcrumb(domain, [{ name: t.home, path: `${prefix}/` }, { name: smartTrim(e.title, 60), path: `${prefix}/${e.slug}/` }])]
    if (faqArr.length) jsonLd.push({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqArr.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) })
    hubs.push({
      kind: `extra:${e.slug}`, sm: { daily: !!e.daily, priority: e.priority || '0.6' },
      slug: e.slug, title: smartTrim(e.title, 70), desc: trimDesc(e.desc), jsonLd, alternates: [],
      noscript: '<article><h1>' + esc(e.h1 || e.title) + '</h1><p class="sg-observation sg-observation--' + observationFreshness.state + '">' + esc(observationLabel) + '</p>' + (hasPublishableRows ? '' : freshnessUnavailableHtml) + '<p>' + esc(e.intro || '') + '</p>' +
  secHtml + faqHtml + hubLinks('extra:' + e.slug) + networkFooter(region, t, lang) + '</article>',
    })
  }

  for (const h of hubs) {
    const pathname = `${prefix}/${h.slug}/`
    writePage(distDir, pathname, pageShell(tpl, {
      title: h.title, desc: h.desc, pathname, domain, lang,
      noscript: h.noscript,
      jsonLd: h.jsonLd || [breadcrumb(domain, [{ name: t.home, path: `${prefix}/` }, { name: h.title, path: pathname }])],
      alternates: h.alternates !== undefined ? h.alternates : altsForKind(h.kind),
    }))
    pushUrl(pathname, h.sm)
  }

  // ── 2. Pages plages (resortsByBeach fourni par le contexte partagé) ──
  for (const b of beaches) {
    const pathname = `${prefix}/${t.beachesDir}/${b.slug}/`
    const blurb = (content.beachBlurbs || {})[b.id] || ''
    const nearby = beaches.filter(x => x.id !== b.id)
      .map(x => ({ x, d: (x.lat - b.lat) ** 2 + (x.lng - b.lng) ** 2 }))
      .sort((a, b2) => a.d - b2.d).slice(0, 4).map(({ x }) => x)
    const beachResorts = resortsByBeach[b.id] || []
    const photo = photoOf(b.id) ? `<img src="/beaches/${photoOf(b.id)}" alt="${esc(b.name)}" width="800" height="450" loading="lazy" />` : ''
    // freshTitles (flag region.seo) : title daté statut+date courte, nom trimé
    // AVANT l'append (UNE seule date par page). Fallback : template historique.
    const beachDecision = getPublishableBeachDecision(data, b.lv, now)
    const observationFreshness = beachDecision.freshness
    const observationLabel = formatSatelliteObservationLabel(data, lang, now)
    let title
    if (region.seo && region.seo.freshTitles && beachDecision.available) {
      const suffix = lang === 'es' ? ` Último estado publicado: ${sw(beachDecision.status)}` : ` Latest published status: ${sw(beachDecision.status)}`
      const titlePrefix = lang === 'es' ? 'Sargazo en ' : ''
      title = titlePrefix + smartTrim(b.name, 70 - titlePrefix.length - suffix.length) + suffix
    } else if (!beachDecision.available) {
      const unavailableTitle = (observationFreshness.state === 'fresh' || observationFreshness.state === 'dated')
        ? (lang === 'es' ? 'estado no disponible' : 'status unavailable')
        : (lang === 'es' ? 'observación satelital retrasada' : 'satellite observation delayed')
      title = smartTrim(lang === 'es'
        ? `Sargazo en ${b.name} — ${unavailableTitle}`
        : `${b.name} Sargassum — ${unavailableTitle}`, 68)
    } else {
      title = smartTrim(lang === 'es'
        ? `Sargazo en ${b.name} — última observación satelital y pronóstico de 7 días`
        : `${b.name} Sargassum — Latest Satellite Status & 7-Day Forecast`, 68)
    }
    // Signal géo renforcé : commune, région ET pays (ex. « Miami Beach, Florida,
    // United States ») — meilleur ranking sur les requêtes US/MX/DR géolocalisées.
    const _geo = [b.commune || '', region.name, region.country].filter(Boolean).join(', ')
    const unavailableReason = (observationFreshness.state === 'fresh' || observationFreshness.state === 'dated')
      ? (lang === 'es' ? 'no hay un estado de playa disponible' : 'no beach status is available')
      : (lang === 'es' ? 'la observación satelital está retrasada o no se puede verificar' : 'the satellite observation is delayed or cannot be verified')
    const desc = trimDesc(beachDecision.available
      ? (lang === 'es'
          ? `¿Hay sargazo en ${b.name}? Último estado satelital publicado${beachDecision.score != null ? `, Beach Score ${beachDecision.score}/100` : ''}. Comprueba la hora de observación y la confianza antes de decidir. ${_geo}.`
          : `Sargassum status at ${b.name} from the latest available satellite observation${beachDecision.score != null ? `, Beach Score ${beachDecision.score}/100` : ''}. Check observation time and confidence before deciding. ${_geo}.`)
      : (lang === 'es'
          ? `No se publica una decisión actual para ${b.name}: ${unavailableReason}. Comprueba la hora de observación antes de decidir. ${_geo}.`
          : `No current beach decision is published for ${b.name}: ${unavailableReason}. Check the observation time before deciding. ${_geo}.`))
    // FAQPage par plage — templates de content.beachFaq (contrat tokens dans
    // regions/seo-content/<id>.json), fallback T[lang].beachFaq. Tokens résolus
    // depuis la donnée LIVE uniquement ; pas de FAQPage si donnée absente.
    const bf = content.beachFaq || t.beachFaq
    let beachFaqLd = null
    let beachFaqHtml = ''
    if (bf && Array.isArray(bf.questions) && beachDecision.available && beachDecision.score != null) {
      const fLine = forecastLine(data.weekly, b.id, lang)
      const fc = (data.weekly?.[b.id]?.forecast || []).slice(1, 8)
      const hit = fc.find(f => f.status && f.status !== 'clean')
      const nextArrival = resolveNextArrival({
        noneTemplate: bf.nextArrivalNone,
        unavailableTemplate: bf.nextArrivalUnavailable,
        riskTemplate: bf.nextArrivalRisk,
        beachName: b.name,
        hit,
        hasForecast: fc.length > 0,
        lang,
        daysFull: t.daysFull,
      })
      const tokB = s => String(s ?? '')
        .replace(/\{beach\}/g, b.name).replace(/\{status\}/g, sw(beachDecision.status))
        .replace(/\{score\}/g, beachDecision.score).replace(/\{today\}/g, today)
        .replace(/\{forecastLine\}/g, fLine).replace(/\{nextArrival\}/g, nextArrival)
      const qa = bf.questions.map(q => ({ q: tokB(q.q), a: tokB(q.a) }))
      beachFaqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(x => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) }
      beachFaqHtml = `<section><h2>FAQ</h2>${qa.map(x => `<h3>${esc(x.q)}</h3><p>${esc(x.a)}</p>`).join('')}</section>`
    }
    const statusHtml = beachDecision.available
      ? `<p><strong>${esc(t.status)}: ${esc(sw(beachDecision.status))}</strong>${beachDecision.score != null ? ` · ${esc(t.score)} ${beachDecision.score}/100` : ''}</p>`
      : `<p class="sg-status-unavailable"><strong>${esc(t.status)}: ${esc(t.statusUnavailable)}</strong></p>`
    const observationHtml = `<p class="sg-observation sg-observation--${observationFreshness.state}">${esc(observationLabel)}</p>`
    const forecastHtml = beachDecision.available
      ? `<h2>${esc(t.forecast7)}</h2><p>${esc(forecastLine(data.weekly, b.id, lang))}</p>`
      : ''
    const nearbyHtml = nearby.map(n => {
      const nearbyDecision = getPublishableBeachDecision(data, n.lv, now)
      const km = haversineKm(b.lat, b.lng, n.lat, n.lng)
      const dist = km != null ? ` · ${km < 10 ? km.toFixed(1) : Math.round(km)} km` : ''
      const score = nearbyDecision.available && nearbyDecision.score != null ? ` · ${nearbyDecision.score}/100` : ''
      return `<li>${beachLink(n)}${nearbyDecision.available ? ` — ${esc(sw(nearbyDecision.status))}` : ''}${score}${dist}</li>`
    }).join('')
    const shareBlock = buildBeachShareBlock({
      beachName: b.name,
      statusWord: beachDecision.available ? sw(beachDecision.status) : null,
      score: beachDecision.available ? beachDecision.score : null,
      available: beachDecision.available,
      observationLabel,
      pageUrl: `https://${domain}${pathname}`,
      lang,
    })
    const articleHtml = `<article><h1>${esc(title)}</h1><p><em>${t.updated(today)}</em></p>${photo}
${statusHtml}
${observationHtml}
<p>${esc(blurb)}</p>
${shareBlock}
${forecastHtml}
${beachResorts.length ? `<h2>${t.resortsAt}</h2><ul>${beachResorts.map(r => `<li><a href="${prefix}/${t.resortsDir}/${r.slug}/">${esc(r.name)}</a></li>`).join('')}</ul>` : ''}
<h2>${t.nearby}</h2><ul class="sg-nearby">${nearbyHtml}</ul>
${beachFaqHtml}
${hubLinks(null)}${networkFooter(region, t, lang)}</article>`
    // Video-as-SEO : clip d'ambiance /videos/hero/{id}.mp4 (rail hero-loops déjà sur prod),
    // poster/thumb = photo RÉELLE de la plage (sinon OG région). Balisage VideoObject +
    // og:video + <video> lazy dans le hero noscript, poster-first. HONNÊTE : uploadDate FIGÉ
    // (jamais data.updatedAt = fausse fraîcheur), description « ambiance, pas une mesure ».
    // Le verdict reste 100% ERDDAP, au-dessus, dans le DOM. Skip PROPRE si pas de clip
    // (loi valider-les-hrefs). Rollback build : VITE_NO_SEOVIDEO=1.
    const heroClip = (beachDecision.available && beachDecision.afai != null && process.env.VITE_NO_SEOVIDEO !== '1' && _heroIds.has(b.id))
      ? { mp4: `https://${domain}/videos/hero/${b.id}.mp4`, poster: `https://${domain}${photoOf(b.id) ? `/beaches/${photoOf(b.id)}` : '/og-image.png'}` }
      : null
    const heroClipEl = heroClip ? `<video class="sg-heroclip" preload="none" muted loop playsinline poster="${heroClip.poster}" style="width:100%;display:block"><source src="${heroClip.mp4}" type="video/mp4"></video>` : ''
    const videoMeta = heroClip ? `<meta property="og:video" content="${heroClip.mp4}" />\n<meta property="og:video:secure_url" content="${heroClip.mp4}" />\n<meta property="og:video:type" content="video/mp4" />\n<meta property="og:video:width" content="1080" />\n<meta property="og:video:height" content="1080" />` : ''
    const videoObjectLd = heroClip ? {
      '@context': 'https://schema.org', '@type': 'VideoObject',
      name: lang === 'es' ? `${b.name} — ambiente al atardecer` : `${b.name} — golden-hour ambiance`,
      description: lang === 'es'
        ? 'Una escena de ambiente al atardecer, una ilustración — no es una imagen satelital ni una medición en tiempo real. El estado real, medido por satélite (ERDDAP), se muestra en la página.'
        : 'A golden-hour ambiance scene, an illustration — not a satellite image or a real-time measurement. The real, satellite-measured status (ERDDAP) is shown on the page.',
      thumbnailUrl: heroClip.poster, contentUrl: heroClip.mp4, uploadDate: '2026-07-03', duration: 'PT8S',
    } : null
    // HERO golden-hour (additif) : préfixe l'article par scène SVG inline + bande
    // verdict. b a coords/island/status/afai (REGION.beaches) + b.lv live. Robuste.
    let noscript = articleHtml
    if (_heroLib && beachDecision.available && beachDecision.afai != null) {
      try {
        const lvH = {
          status: beachDecision.status,
          score: beachDecision.score ?? undefined,
          afai: beachDecision.afai,
        }
        const heroBeach = { ...b, status: beachDecision.status, score: beachDecision.score ?? undefined, afai: beachDecision.afai }
        const heroSvg = _heroLib.buildHeroSvg(
          heroBeach,
          lvH,
          { updatedAt: (observationFreshness.state === 'fresh' || observationFreshness.state === 'dated') ? data.erddapTimestamp : null },
          { label: 'OBSERVATION' },
        )
        const fline = forecastLine(data.weekly, b.id, lang)
        const scoreTxt = typeof lvH.score === 'number' ? ` · <span class="sg-stat">${lvH.score}/100</span>` : ''
        // Un SEUL <h1> par page (BUG-2026-021) : le bandeau verdict est une
        // légende visuelle, pas le titre du document → <p>, pas <h1>. L'<h1>
        // sémantique reste celui de l'article (title), aligné sur <title>.
        const verdict = `<div class="sg-verdict"><p class="sg-verdict-name">${esc(b.name)}</p>`
          + `<div class="sg-stat">${esc(t.status)}: ${esc(sw(beachDecision.status))}${scoreTxt}</div>`
          + (fline ? `<p class="sg-line">${esc(t.forecast7)} — ${esc(fline)}</p>` : '')
          + `</div>`
        noscript = `${_heroLib.buildHeroCss()}<div class="sg-page"><div class="sg-hero">${heroSvg}${heroClipEl}${verdict}</div>${articleHtml}</div>`
      } catch (e) { noscript = articleHtml }
    }
    writePage(distDir, pathname, pageShell(tpl, {
      title, desc, pathname, domain, lang, noscript, videoMeta,
      alternates: altsForBeach(b),
      jsonLd: [
        breadcrumb(domain, [{ name: t.home, path: `${prefix}/` }, { name: b.name, path: pathname }]),
        { '@context': 'https://schema.org', '@type': 'Beach', name: b.name, address: { '@type': 'PostalAddress', addressLocality: b.commune || region.name, addressCountry: region.countryCode || '' }, geo: { '@type': 'GeoCoordinates', latitude: b.lat, longitude: b.lng }, url: `https://${domain}${pathname}`, ...(photoOf(b.id) ? { image: `https://${domain}/beaches/${photoOf(b.id)}` } : {}) },
        // dateModified réel du pipeline (flag region.seo) — PAS de datePublished
        // en plus (published+updated ensemble = -22% CTR documenté).
        ...(region.seo && region.seo.dateModifiedFromPipeline && data.updatedAt
          ? [{ '@context': 'https://schema.org', '@type': 'WebPage', url: `https://${domain}${pathname}`, dateModified: data.updatedAt }] : []),
        ...(beachFaqLd ? [beachFaqLd] : []),
        ...(videoObjectLd ? [videoObjectLd] : []),
      ],
    }))
    pushUrl(pathname, { daily: true, priority: '0.7' })
  }

  // ── 3. Pages resorts (long-tail "sargassum at <resort>") ──
  for (const r of resorts) {
    const b = beaches.find(x => x.id === r.beachId)
    if (!b) continue
    const pathname = `${prefix}/${t.resortsDir}/${r.slug}/`
    // Noms d'hôtels longs : templates de repli de plus en plus courts plutôt
    // qu'une coupe en plein mot (SERP "…Live Beach St" sur 35 pages).
    const beachDecision = getPublishableBeachDecision(data, b.lv, now)
    const observationLabel = formatSatelliteObservationLabel(data, lang, now)
    let title
    let intro
    let desc
    if (beachDecision.available) {
      const prefixT = lang === 'es' ? 'Sargazo en ' : 'Sargassum at '
      // Dégradation du suffixe AVANT le nom : le nom de l'hôtel identifie la
      // page, le suffixe (« Today », « Forecast ») est remplaçable. La borne
      // finale (writePage) reste le garde-fou absolu.
      title = firstBounded([
        (content.resortPageTpl?.titlePattern || (lang === 'es' ? 'Sargazo en {resort} — última observación y pronóstico' : 'Sargassum at {resort} — Latest Satellite Status & Forecast')).replace('{resort}', r.name),
        lang === 'es' ? `Sargazo en ${r.name}` : `Sargassum at ${r.name}`,
      ], SERP_TITLE_MAX) || trimAtWord(prefixT + r.name, SERP_TITLE_MAX)
      intro = (content.resortPageTpl?.introPattern || '').replace(/\{resort\}/g, r.name).replace(/\{beach\}/g, b.name)
    } else {
      const delayed = beachDecision.freshness.state === 'delayed'
      const unavailableTitle = lang === 'es'
        ? (delayed ? 'observación satelital retrasada' : 'estado no disponible')
        : (delayed ? 'satellite observation delayed' : 'status unavailable')
      title = firstBounded([
        lang === 'es' ? `Sargazo en ${r.name} — ${unavailableTitle}` : `Sargassum at ${r.name} — ${unavailableTitle}`,
        lang === 'es' ? `Sargazo en ${r.name}` : `Sargassum at ${r.name}`,
      ], SERP_TITLE_MAX)
      intro = (beachDecision.freshness.state === 'fresh' || beachDecision.freshness.state === 'dated')
        ? (lang === 'es'
            ? 'No hay un estado de playa válido disponible para esta propiedad. La ficha permanece suspendida hasta que se pueda publicar una decisión verificable.'
            : 'No valid beach status is available for this property. This page remains paused until a verifiable decision can be published.')
        : (lang === 'es'
            ? 'Esta ficha está suspendida hasta que haya una observación satelital reciente y verificable. La hora de la última observación disponible se muestra a continuación.'
            : 'This resort beach page is paused until a fresh, verifiable satellite observation is available. The last observation time is shown below.')
    }
    // Même garde anti double-parenthésage que le noscript : certains noms de
    // plages contiennent déjà des parenthèses ("Juanillo Beach (Cap Cana)").
    const beachNameDesc = b.name.includes('(') ? `— ${b.name} —` : `(${b.name})`
    const unavailableReason = (beachDecision.freshness.state === 'fresh' || beachDecision.freshness.state === 'dated')
      ? (lang === 'es' ? 'no hay un estado de playa válido disponible' : 'no valid beach status is available')
      : (lang === 'es' ? 'la observación satelital está retrasada o no se puede verificar' : 'the satellite observation is delayed or cannot be verified')
    desc = trimDesc(beachDecision.available
      ? (lang === 'es'
          ? `¿Hay sargazo en ${r.name}? La playa del hotel ${beachNameDesc} figura como "${sw(beachDecision.status)}" según la última observación satelital disponible. Score ${beachDecision.score ?? ''}/100, pronóstico 7 días y alertas cuando hay datos.`
          : `Is there sargassum at ${r.name}? The resort beach ${beachNameDesc} is listed as "${sw(beachDecision.status)}" in the latest available satellite observation. Score ${beachDecision.score ?? ''}/100, 7-day forecast and alerts where data are available.`)
      : (lang === 'es'
          ? `No se publica una decisión actual para la playa de ${r.name}: ${unavailableReason}. ${observationLabel}.`
          : `No current beach decision is published for ${r.name}: ${unavailableReason}. ${observationLabel}.`))
    // Garde anti double-parenthésage : si la zone contient déjà '(', ne pas
    // re-wrapper ("Cap Cana (Juanillo)" → "— Cap Cana (Juanillo)").
    const areaTxt = r.area || b.commune || ''
    const areaHtml = areaTxt ? (areaTxt.includes('(') ? ` — ${esc(areaTxt)}` : ` (${esc(areaTxt)})`) : ''
    const statusHtml = beachDecision.available
      ? `<p><strong>${esc(t.status)}: ${esc(sw(beachDecision.status))}</strong>${beachDecision.score != null ? ` · ${esc(t.score)} ${beachDecision.score}/100` : ''}${areaHtml}</p>`
      : `<p class="sg-status-unavailable"><strong>${esc(t.status)}: ${esc(unavailableBeachDecisionLabel(data, lang, now))}</strong></p><p class="sg-observation">${esc(observationLabel)}</p>`
    const forecastHtml = beachDecision.available
      ? `<h2>${esc(t.forecast7)}</h2><p>${esc(forecastLine(data.weekly, b.id, lang))}</p>`
      : ''
    const shareBlock = buildBeachShareBlock({
      beachName: `${r.name} (${b.name})`,
      statusWord: beachDecision.available ? sw(beachDecision.status) : null,
      score: beachDecision.available ? beachDecision.score : null,
      available: beachDecision.available,
      observationLabel,
      pageUrl: `https://${domain}${pathname}`,
      lang,
    })
    const noscript = '<article><h1>' + esc(title) + '</h1><p class="sg-observation sg-observation--' + beachDecision.freshness.state + '">' + esc(observationLabel) + '</p>' +
      '<p>' + esc(intro) + '</p><p><strong>' + t.beachOf(r.name) + ' — ' + beachLink(b) + '</strong></p>' +
      statusHtml + forecastHtml + shareBlock + hubLinks(null) + networkFooter(region, t, lang) + '</article>'
    // Doorway risk : plusieurs resorts d'une même plage partagent le MÊME pixel
    // satellite → corps quasi byte-identique (nom seul échangé). On passe ces
    // pages en noindex,follow (retire le cluster dupliqué de l'index, garde la
    // page vivante pour le B2B/long-tail + transmet le jus interne à la fiche
    // plage canonique) ET on les sort du sitemap (pas de pushUrl). Le hub
    // /resorts/ (unique) reste indexable + sitemapé plus bas.
    writePage(distDir, pathname, pageShell(tpl, {
      title, desc, pathname, domain, lang, noscript,
      alternates: altsForResort(r),
      robots: 'noindex,follow',
      jsonLd: [breadcrumb(domain, [{ name: t.home, path: `${prefix}/` }, { name: b.name, path: `${prefix}/${t.beachesDir}/${b.slug}/` }, { name: r.name, path: pathname }])],
    }))
    // B2B brief standalone (lead-magnet envoyable, noindex, HORS sitemap)
    try { writePage(distDir, `${pathname}brief/`, buildResortBrief(region, r, b, data, lang, today, domain, beaches, now)) } catch (e) { /* brief best-effort */ }
  }
  // Annuaire B2B + hub SEO : 1 page /resorts/ listant tous les hôtels (statut + brief).
  if (resorts.length) {
    try { writePage(distDir, `${prefix}/${t.resortsDir}/`, buildResortDirectory(region, resorts, beaches, data, lang, t, today, domain, prefix, now, useLangs.map(l => ({ lang: l, href: `https://${domain}${slugIndex[l].prefix}/${slugIndex[l].resortsDir}/`, xDefault: l === primary })))); pushUrl(`${prefix}/${t.resortsDir}/`, { priority: '0.5' }) } catch (e) { /* directory best-effort */ }
    // Landing B2B hôtels (INDEXABLE, intention d'achat pro) : la 1re surface SEO
    // qui vise « sargassum for hotels <region> » → funnel /?pro=1 (sg_b2b_visit).
    try { writePage(distDir, `${prefix}/${hotelsSlug}/`, buildHotelLanding(region, resorts, beaches, data, lang, today, domain, prefix, now)); pushUrl(`${prefix}/${hotelsSlug}/`, { priority: '0.7' }) } catch (e) { /* landing best-effort */ }
  }

  // ── 4. Home : langue PRIMAIRE = patch dist/index.html en place (inchangé) ;
  //    langue SECONDAIRE = dist/<lang>/index.html re-pointé (ex. Riviera Maya /en/). ──
  if (prefix === '') {
    let home = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8')
    const seoHomeTitle = sanitizeCadenceClaims(region.seo && region.seo.homeTitle, lang)
    const seoHomeDesc = sanitizeCadenceClaims(region.seo && region.seo.homeDesc, lang)
    if (seoHomeTitle) {
      home = home
        .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(seoHomeTitle)}</title>`)
        .replace(/(<meta property="og:title" content=)"[^"]*"/, `$1"${esc(seoHomeTitle)}"`)
        .replace(/(<meta name="twitter:title" content=)"[^"]*"/, `$1"${esc(seoHomeTitle)}"`)
      if (seoHomeDesc) home = home
        .replace(/(<meta name="description" content=)"[^"]*"/, `$1"${esc(seoHomeDesc)}"`)
        .replace(/(<meta property="og:description" content=)"[^"]*"/, `$1"${esc(seoHomeDesc)}"`)
    }
    if (Array.isArray(content.faq) && content.faq.length) {
      const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: content.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }
      const faqScript = `<script type="application/ld+json">${JSON.stringify(faqLd)}</script>`
      // Un FAQPage existe déjà dans le head (transformIndexHtml) → on le REMPLACE
      // (2 FAQPage sur une page = schema invalide pour Google).
      const existingFaq = home.match(/<script type="application\/ld\+json">[^<]*"@type":\s*"FAQPage"[\s\S]*?<\/script>/)
      home = existingFaq ? home.replace(existingFaq[0], faqScript) : home.replace('</head>', `${faqScript}\n</head>`)
      // FAQ + liens hubs + réseau dans le noscript racine (avant sa fermeture)
      const faqHtml = `<section><h2>FAQ</h2>${content.faq.map(f => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('')}</section>
<nav>${hubLinks(null)}${networkFooter(region, t, lang)}</nav>`
      home = home.includes('</noscript>') ? home.replace('</noscript>', `${faqHtml}</noscript>`) : home.replace('<div id="root">', `<noscript>${faqHtml}</noscript><div id="root">`)
    }
    fs.writeFileSync(path.join(distDir, 'index.html'), boundHtmlTitle(home), 'utf-8')
  } else {
    // Home secondaire : on repart du shell SPA (tpl, langue primaire) et on le
    // re-pointe langue. L'app honore le path /<lang>/ (getLang) → rendu EN côté JS.
    // hreflang : tpl porte déjà le cluster home es↔en (posé par transformIndexHtml),
    // identique pour / et /en/ → on le garde tel quel, on ne change que canonical/og.
    const canonical = `https://${domain}${prefix}/`
    const hm = content.home || {}
    const homeTitle = hm.title || (lang === 'es'
      ? `Sargazo en ${region.name} — mapa de observaciones satelitales y pronóstico de 7 días 2026`
      : `${region.name} Sargassum — Satellite Observations & 7-Day Forecast 2026`)
    const homeDesc = hm.desc || (lang === 'es'
      ? `¿Qué playas muestran menos sargazo según la última observación disponible en ${region.name}? Estado por playa, Beach Score 0-100 y pronóstico de 7 días cuando hay datos.`
      : `Which ${region.name} beaches show less sargassum in the latest available observation? Per-beach status, Beach Score 0-100 and 7-day forecast when data are available.`)
    let home = tpl
      .replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(homeTitle)}</title>`)
      .replace(/(<meta name="description" content=)"[^"]*"/, `$1"${esc(homeDesc)}"`)
      .replace(/(<meta property="og:title" content=)"[^"]*"/, `$1"${esc(homeTitle)}"`)
      .replace(/(<meta property="og:description" content=)"[^"]*"/, `$1"${esc(homeDesc)}"`)
      .replace(/(<meta property="og:url" content=)"[^"]*"/, `$1"${canonical}"`)
      .replace(/(<meta property="og:locale" content=)"[^"]*"/, `$1"${lang === 'es' ? 'es_MX' : 'en_US'}"`)
      .replace(/(<meta name="twitter:title" content=)"[^"]*"/, `$1"${esc(homeTitle)}"`)
      .replace(/(<meta name="twitter:description" content=)"[^"]*"/, `$1"${esc(homeDesc)}"`)
      .replace(/(<link rel="canonical" href=)"[^"]*"/, `$1"${canonical}"`)
    if (Array.isArray(content.faq) && content.faq.length) {
      const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: content.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }
      const faqScript = `<script type="application/ld+json">${JSON.stringify(faqLd)}</script>`
      const existingFaq = home.match(/<script type="application\/ld\+json">[^<]*"@type":\s*"FAQPage"[\s\S]*?<\/script>/)
      home = existingFaq ? home.replace(existingFaq[0], faqScript) : home.replace('</head>', `${faqScript}\n</head>`)
    }
    // noscript : retire le bloc SEO de la langue primaire et pose le noscript secondaire.
    // SARG-8H-O6 (2026-12-07) : le bloc secondaire n'avait ni <h1> ni liens
    // plages (mesuré RM /en/ : h1=0, FAQ seule) — les crawlers/no-JS ne
    // voyaient aucune entité de page. On préfixe le <h1>/<p> localisés
    // (homeTitle/homeDesc déjà générés ci-dessus, zéro copie inventée) et
    // la liste des plages vers leurs pages DANS CETTE langue (générées
    // par emitLangPages pour les régions émises), comme le noscript racine.
    // NB : les shells MQ/GP /en|es/ ne passent PAS par cette branche
    // (producteur = plugin vite.config, verrouillé #1643) — voir .ai.
    const homeIntro = `<h1>${esc(homeTitle)}</h1><p>${esc(homeDesc)}</p><p><strong>${esc(t.allBeaches)}:</strong> ${beaches.map(b => `<a href="${prefix}/${t.beachesDir}/${b.slug}/">${esc(b.name)}</a>`).join(' · ')}</p>`
    const faqHtml = `<section><h2>FAQ</h2>${(content.faq || []).map(f => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('')}</section>
<nav>${hubLinks(null)}${networkFooter(region, t, lang)}</nav>`
    home = home.replace(/<noscript>\s*<h1>[\s\S]*?<\/noscript>/, '')
    home = home.replace('<div id="root">', `<noscript>${homeIntro}${faqHtml}</noscript>\n<div id="root">`)
    writePage(distDir, `${prefix}/`, home)
  }
}

module.exports = { buildResortDirectory, generateRegionSeoPages, resolveNextArrival, getSatelliteObservationFreshness, getPublishableBeachDecision, getPublishableTodayRows, buildBeachIndexItems, buildTodayHubState, formatSatelliteObservationLabel, buildBeachShareBlock, buildTodayShareBlock, haversineKm }

