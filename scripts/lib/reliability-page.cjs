/**
 * reliability-page.cjs — Page « Fiabilité » auto-générée au build (5 domaines).
 * Appelée par le plugin seo-pages de vite.config.js (closeBundle) :
 *   - MQ/GP  : dist/fiabilite/ (canonical MQ) + dist/_gp/fiabilite/ (overlay GP,
 *              même mécanique que les éditoriaux — prepare-ftp stampe _gp/ en dernier).
 *   - Régions: dist/reliability/ (EN) ou dist/fiabilidad/ (ES) + ajout au
 *              sitemap.xml régional écrit par region-seo-pages.cjs.
 *
 * RÈGLE D'OR : aucun chiffre inventé. Les métriques viennent uniquement du
 * registre public daté public/api/copernicus/track-record.json, après contrôle
 * de fraîcheur et de périmètre régional. Les observations restent horodatées
 * par erddapTimestamp. Donnée absente ou périmètre inadéquat → aucun chiffre.
 *
 * Design « Le Veilleur » : papier crème #FDFCF7, or signal #FFC72C, polices Anton
 * (titres) + Bricolage Grotesque (corps), panneaux golden-hour sombres (#10231E /
 * #0D1E1C) là où l'or doit ressortir (stats, hero, capture). Aligné sur
 * a-propos/colors_and_type.css (charte unifiée des pages info/légales 2026-06-30).
 */
const fs = require('fs')
const { icon: brandIcon } = require('./brand-icons.cjs')
const { publishedMonthPages } = require('./month-pages.cjs')
const { resolvePublicAccuracy } = require('./regional-track-record.cjs')
const { HALF_LIFE_DAYS } = require('./confidence.cjs') // demi-vie des bancs flottants (5,0 j), pas des échouages
const { trimAtWord: serpTrim } = require('./serp-title.cjs')
const { B2C, currencyOf } = require('./commercial-catalog.cjs') // prix pass dérivés, jamais codés en dur ici
const path = require('path')
const HL_FR = String(HALF_LIFE_DAYS).replace('.', ',') // 5,0 → "5"
const HL_NUM = String(HALF_LIFE_DAYS)

const ROOT = path.resolve(__dirname, '..', '..')

const loadJSON = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, 'utf-8')) } catch { return fb } }
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Noms lisibles des points de mesure du pipeline (ids du backtest = ids pipeline,
// pas les ids beaches-list). Source : scrape-copernicus.cjs / fetch-sargassum-live.cjs.
const PIPELINE_BEACHES = {
  'grande-anse': { name: "Grande Anse d'Arlet", island: 'mq' },
  'anse-mitan': { name: 'Anse Mitan', island: 'mq' },
  'anse-noire': { name: 'Anse Noire', island: 'mq' },
  'tartane': { name: 'Tartane', island: 'mq' },
  'anse-madame': { name: 'Anse Madame', island: 'mq' },
  'diamant': { name: 'Le Diamant', island: 'mq' },
  'pt-marin': { name: 'Pointe du Marin', island: 'mq' },
  'sainte-anne': { name: 'Sainte-Anne', island: 'mq' },
  'les-salines': { name: 'Les Salines', island: 'mq' },
  'vauclin': { name: 'Le Vauclin', island: 'mq' },
  'gp-grande-anse': { name: 'Grande Anse', island: 'gp' },
  'gp-malendure': { name: 'Malendure', island: 'gp' },
  'gp-sainte-anne': { name: 'Sainte-Anne', island: 'gp' },
  'gp-pt-chateaux': { name: 'Pointe des Châteaux', island: 'gp' },
  'gp-gosier': { name: 'Le Gosier', island: 'gp' },
  'gp-caravelle': { name: 'La Caravelle', island: 'gp' },
  'gp-bas-du-fort': { name: 'Bas du Fort', island: 'gp' },
  'gp-deshaies': { name: 'Deshaies', island: 'gp' },
  'gp-moule': { name: 'Le Moule', island: 'gp' },
  'gp-vieux-fort': { name: 'Vieux-Fort', island: 'gp' },
}

const LOCALES = { fr: 'fr-FR', en: 'en-US', es: 'es-MX' }
const ISLAND_LABEL = {
  fr: { mq: 'Martinique', gp: 'Guadeloupe' },
  en: { mq: 'Martinique', gp: 'Guadeloupe' },
  es: { mq: 'Martinica', gp: 'Guadalupe' },
}

const fmtInt = (lang, n) => Number(n).toLocaleString(LOCALES[lang])
const fmtNum = (lang, n) => Number(n).toLocaleString(LOCALES[lang], { maximumFractionDigits: 3 })
// FR : espace fine insécable avant % ; EN/ES : collé (usage app existant)
const fmtPct = (lang, n) => lang === 'fr' ? `${n} %` : `${n}%`
const fmtDay = (lang, iso, withYear) => {
  const d = new Date(iso + (iso.length === 10 ? 'T12:00:00Z' : ''))
  if (isNaN(d)) return iso
  return d.toLocaleDateString(LOCALES[lang], { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' })
}
const fmtDateTimeUTC = (lang, iso) => {
  const d = new Date(iso)
  if (isNaN(d)) return iso
  return d.toLocaleString(LOCALES[lang], { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC'
}

const I18N = {
  fr: {
    back: 'Retour à la carte',
    sig: 'On regarde la mer pour vous.',
    faNote: 'En saison calme, presque aucun échouage réel à confirmer : ce taux compte des pixels propres faussement signalés, ce n’est pas une fiabilité d’alerte de 76 %.',
    capConsent: '1 email/jour max · désinscription en 1 clic · voir Confidentialité',
    h1a: 'Nos prévisions,', h1b: 'vérifiées',
    lead: "Aucune promesse, des mesures : les prévisions archivées sont comparées aux observations satellite disponibles. Voici la méthode — et les chiffres, y compris ceux qu'on rate.",
    l1: 'La méthode', h2m: 'Comment naît une prévision',
    m1t: 'Observations AFAI NOAA/AOML ERDDAP',
    m1s: "L'indice AFAI (algues flottantes) est échantillonné au large de chaque plage, pixel par pixel — jamais une moyenne régionale.",
    m2t: 'Un modèle de dérive, pas une boule de cristal',
    m2s: `Les bancs flottants utilisent une demi-vie de persistance de ${HL_FR} jours ; la persistance des algues déjà échouées reste une hypothèse provisoire, non calibrée sur des observations de terrain en saison active.`,
    m3t: 'Un backtest automatique',
    m3s: "Les prévisions archivées sont confrontées aux observations satellite disponibles. Le calcul est automatique — personne ne retouche les chiffres.",
    m4t: "Quand la donnée manque, on n'affiche rien",
    m4s: "Pas de chiffre inventé : si une mesure n'existe pas, la section disparaît plutôt que de deviner.",
    l2: 'La précision, mesurée', h2p: 'Ce que valent nos prévisions',
    pIntro: (from, to, pairs, beaches) => `Du ${from} au ${to}, ${pairs} prévisions ont été confrontées à l'observation satellite sur ${beaches} plages.`,
    statJ1: 'statut correct à J+1', statJ3: 'statut correct à J+3', statAll: 'toutes échéances confondues',
    hitDef: mae => `Une prévision est « réussie » quand le statut annoncé (propre, modéré, à éviter) correspond au statut observé par satellite le jour venu. Erreur moyenne sur l'indice AFAI : ${mae}.`,
    thH: 'Échéance', thHit: 'Réussite', thN: 'Comparaisons', thConf: 'Confiance affichée',
    horizon: i => `J+${i}`,
    confNote: 'Le modèle publie aussi sa propre confiance : élevée à J+1, faible à J+6. Quand elle est basse, lisez la prévision comme une tendance, pas une certitude.',
    beachedNote: "Quand une plage est déjà chargée, nous la gardons « rouge » tant qu'aucune donnée (satellite en nette baisse ou signalement terrain) ne confirme qu'elle s'est vidée : les sargasses échouées ne partent pas sans ramassage. C'est un choix conservateur — il peut nous faire sur-alerter sur une plage nettoyée entre-temps.",
    missT: "Ce qu'on rate",
    missIntro: (good, total) => `${good} plages sur ${total} dépassent 90 % de réussite. Les plus difficiles à prévoir — publiées quand même :`,
    missWhy: "Les plages exposées dont l'état oscille autour d'un seuil (propre / modéré) restent les plus dures à prévoir.",
    l3: 'Fraîcheur', h2f: 'La donnée que vous regardez',
    l4: 'Archives', h2a: 'Bilans mensuels mesurés',
    aIntro: 'Chaque mois publié est un bilan calculé depuis les observations satellite du mois — jamais une estimation.',
    monthCur: 'en cours',
    fUpd: 'Dernière mesure satellite',
    agoLt1: "il y a moins d'1 h", agoTpl: 'il y a {h} h',
    fPoints: n => `${n} points de mesure suivis · horodatage de l'observation satellite affiché ci-dessus.`,
    cta: 'Voir la carte des plages →',
    passLbl: 'Le pass',
    passTitle: 'La carte du jour est gratuite. Pour demain et les jours suivants, le pass ouvre les prévisions par plage et les alertes.',
    passCta: (price, days) => `Pass ${days} jours — ${price} une fois →`,
    passNote: 'Paiement unique, sans abonnement ni reconduction automatique. Verdict daté, pas en direct : suspendu si l’observation a 36 h ou plus — un pass ne crée pas un verdict actuel.',
    fdata: 'Données : Copernicus Marine & NOAA ERDDAP · backtest recalculé automatiquement',
    scopeNote: scope => `Périmètre de validation publié : ${scope}. Résultats agrégés dans ce périmètre, pas une garantie plage par plage.`,
    rgClean: 'Prévisions « Propre »',
    rgFalse: 'Taux Fausses Alertes',
    capTitle: 'Recevez le verdict du matin',
    capDesc: 'La même mesure satellite, chaque jour dans votre boîte email. Gratuit.',
    capPlaceholder: 'Votre adresse email...',
    capBtn: 'Recevoir',
    capSuccess: "C'est fait ! Premier email dans 3 jours.",
  },
  en: {
    back: 'Back to the map',
    sig: 'We watch the sea for you.',
    faNote: 'In calm season there is almost no real beaching to confirm: this rate counts clean pixels wrongly flagged, not a 76% alert reliability.',
    capConsent: '1 email/day max · 1-click unsubscribe · see Privacy',
    h1a: 'Our forecasts,', h1b: 'verified',
    lead: 'No promises — measurements. Archived forecasts are compared with the satellite observations available. Here is the method, and the numbers — including the ones we miss.',
    l1: 'The method', h2m: 'How a forecast is made',
    m1t: 'NOAA/AOML ERDDAP AFAI observations',
    m1s: 'The AFAI floating-algae index is sampled offshore of every beach, pixel by pixel — never a regional average.',
    m2t: 'A drift model, not a crystal ball',
    m2s: `Floating mats use a ${HL_NUM}-day persistence half-life; persistence of material already beached remains a provisional prior, not calibrated against active-season ground truth.`,
    m3t: 'An automatic backtest',
    m3s: 'Archived forecasts are checked against the available satellite observations. The process is automatic — nobody edits the numbers.',
    m4t: 'When data is missing, we show nothing',
    m4s: 'No invented figures: if a measurement does not exist, the section disappears rather than guessing.',
    l2: 'Accuracy, measured', h2p: 'How good are our forecasts',
    pIntro: (from, to, pairs, beaches) => `From ${from} to ${to}, ${pairs} forecasts were checked against satellite observations across ${beaches} beaches.`,
    statJ1: 'correct status 1 day ahead', statJ3: 'correct status 3 days ahead', statAll: 'across all horizons',
    hitDef: mae => `A forecast counts as a “hit” when the predicted status (clean, moderate, avoid) matches the status the satellite observed on the target day. Mean absolute error on the AFAI index: ${mae}.`,
    thH: 'Horizon', thHit: 'Hit rate', thN: 'Checks', thConf: 'Displayed confidence',
    horizon: i => `Day +${i}`,
    confNote: 'The model also publishes its own confidence: high at day +1, low at day +6. When it is low, read the forecast as a trend, not a certainty.',
    beachedNote: "When a beach is already loaded, we keep it 'red' until data (a clear satellite drop or a ground report) confirms it cleared: beached sargassum doesn't leave without collection. A conservative choice — it can make us over-alert on a beach that was cleaned in the meantime.",
    missT: 'What we miss',
    missIntro: (good, total) => `${good} of ${total} beaches score above 90%. The hardest ones to predict — published anyway:`,
    missWhy: 'Exposed beaches whose state hovers around a threshold (clean / moderate) remain the hardest to predict.',
    l3: 'Freshness', h2f: 'The data you are looking at',
    l4: 'Archive', h2a: 'Measured monthly reviews',
    aIntro: 'Every published month is a review computed from that month’s satellite observations — never an estimate.',
    monthCur: 'in progress',
    fUpd: 'Latest satellite measurement',
    agoLt1: 'less than 1 h ago', agoTpl: '{h} h ago',
    fPoints: n => `${n} monitored sampling points · the satellite observation timestamp is shown above.`,
    cta: 'See the beach map →',
    passLbl: 'The pass',
    passTitle: "Today's map is free. For tomorrow and the days after, the pass opens beach-by-beach forecasts and alerts.",
    passCta: (price, days) => `${days}-day Pass — ${price} once →`,
    passNote: 'One-time payment, no subscription or auto-renewal. Dated verdict, not live: suspended when the observation is 36 h old or more — a pass does not create a current verdict.',
    fdata: 'Data: Copernicus Marine & NOAA ERDDAP · backtest recomputed automatically',
    scopeNote: scope => `Published validation scope: ${scope}. Results are aggregated for that scope, not a per-beach guarantee.`,
    rgClean: '"Clean" Forecasts',
    rgFalse: 'False Alarm Rate',
    capTitle: 'Get the morning verdict',
    capDesc: 'The same satellite measurement, daily in your inbox. Free.',
    capPlaceholder: 'Your email address...',
    capBtn: 'Subscribe',
    capSuccess: "You're in! First email in 3 days.",
  },
  es: {
    back: 'Volver al mapa',
    sig: 'Miramos el mar por ti.',
    faNote: 'En temporada tranquila casi no hay recales reales que confirmar: esta tasa cuenta píxeles limpios mal señalados, no es una fiabilidad de alerta del 76%.',
    capConsent: '1 email/día máx · baja en 1 clic · ver Privacidad',
    h1a: 'Nuestros pronósticos,', h1b: 'verificados',
    lead: 'Sin promesas — mediciones. Los pronósticos archivados se comparan con las observaciones satelitales disponibles. Este es el método, y las cifras — incluidas las que fallamos.',
    l1: 'El método', h2m: 'Cómo se hace un pronóstico',
    m1t: 'Observaciones AFAI de NOAA/AOML ERDDAP',
    m1s: 'El índice AFAI (algas flotantes) se muestrea frente a cada playa, píxel por píxel — nunca un promedio regional.',
    m2t: 'Un modelo de deriva, no una bola de cristal',
    m2s: `Los bancos flotantes usan una semivida de persistencia de ${HL_FR} días; la persistencia del material ya varado sigue siendo una hipótesis provisional, sin calibrar con observaciones de terreno durante la temporada activa.`,
    m3t: 'Un backtest automático',
    m3s: 'Los pronósticos archivados se comparan con las observaciones satelitales disponibles. El proceso es automático — nadie retoca las cifras.',
    m4t: 'Cuando falta el dato, no mostramos nada',
    m4s: 'Ninguna cifra inventada: si una medición no existe, la sección desaparece antes que adivinar.',
    l2: 'La precisión, medida', h2p: 'Cuánto valen nuestros pronósticos',
    pIntro: (from, to, pairs, beaches) => `Del ${from} al ${to}, ${pairs} pronósticos se compararon con la observación satelital en ${beaches} playas.`,
    statJ1: 'estado correcto a 1 día', statJ3: 'estado correcto a 3 días', statAll: 'todos los horizontes',
    hitDef: mae => `Un pronóstico es un «acierto» cuando el estado anunciado (limpia, moderada, evitar) coincide con el estado observado por el satélite el día previsto. Error medio en el índice AFAI: ${mae}.`,
    thH: 'Horizonte', thHit: 'Acierto', thN: 'Comparaciones', thConf: 'Confianza mostrada',
    horizon: i => `Día +${i}`,
    confNote: 'El modelo también publica su propia confianza: alta a 1 día, baja a 6 días. Cuando es baja, lee el pronóstico como una tendencia, no una certeza.',
    beachedNote: 'Cuando una playa ya está cargada, la mantenemos «roja» hasta que un dato (una caída neta del satélite o un reporte en el terreno) confirme que se limpió: el sargazo varado no se va sin recogida. Una elección conservadora — puede hacernos sobrealertar en una playa limpiada mientras tanto.',
    missT: 'Lo que fallamos',
    missIntro: (good, total) => `${good} de ${total} playas superan el 90% de acierto. Las más difíciles de predecir — publicadas igualmente:`,
    missWhy: 'Las playas expuestas cuyo estado oscila alrededor de un umbral (limpia / moderada) siguen siendo las más difíciles de predecir.',
    l3: 'Frescura', h2f: 'El dato que estás viendo',
    l4: 'Archivo', h2a: 'Resúmenes mensuales medidos',
    aIntro: 'Cada mes publicado es un resumen calculado desde las observaciones satelitales de ese mes — nunca una estimación.',
    monthCur: 'en curso',
    fUpd: 'Última medición satelital',
    agoLt1: 'hace menos de 1 h', agoTpl: 'hace {h} h',
    fPoints: n => `${n} puntos de medición monitoreados · la hora de la observación satelital se muestra arriba.`,
    cta: 'Ver el mapa de playas →',
    passLbl: 'El pase',
    passTitle: 'El mapa de hoy es gratis. Para mañana y los días siguientes, el pase abre los pronósticos por playa y las alertas.',
    passCta: (price, days) => `Pase ${days} días — ${price} una vez →`,
    passNote: 'Pago único, sin suscripción ni renovación automática. Veredicto fechado, no en directo: suspendido si la observación tiene 36 h o más — un pase no crea un veredicto actual.',
    fdata: 'Datos: Copernicus Marine & NOAA ERDDAP · backtest recalculado automáticamente',
    scopeNote: scope => `Alcance de validación publicado: ${scope}. Los resultados son agregados para ese alcance, no una garantía por playa.`,
    rgClean: 'Pronósticos «Limpia»',
    rgFalse: 'Tasa Falsas Alertas',
    capTitle: 'Recibe el veredicto de la mañana',
    capDesc: 'La misma medición satelital, diario en tu correo. Gratis.',
    capPlaceholder: 'Tu correo electrónico...',
    capBtn: 'Suscribirse',
    capSuccess: '¡Listo! Primer email en 3 días.',
  },
}

/**
 * Lit uniquement un registre public frais et strictement régional.
 * Un backtest global interne ne constitue jamais une preuve pour une région.
 */
function readBacktest(regionId, root = ROOT) {
  const record = loadJSON(path.join(root, 'public', 'api', 'copernicus', 'track-record.json'), null)
  const accuracy = resolvePublicAccuracy(record, regionId)
  const normalizedRegion = String(regionId ?? '').trim().toLowerCase()
  if (!accuracy.available || accuracy.scopeRegions.length !== 1 || accuracy.scopeRegions[0] !== normalizedRegion) return null

  const overallRate = Number(record.overall?.statusHitRatePct)
  if (!Number.isFinite(overallRate) || overallRate < 0 || overallRate > 100) return null

  const byHorizon = {}
  for (const item of Array.isArray(record.byHorizon) ? record.byHorizon : []) {
    const day = Number(item?.day)
    const rate = Number(item?.hitRatePct)
    const pairs = Number(item?.pairs)
    if (!Number.isInteger(day) || day < 1 || day > 7 ||
        !Number.isFinite(rate) || rate < 0 || rate > 100 ||
        !Number.isFinite(pairs) || pairs <= 0) continue
    const confidence = Number(item?.avgConfidence)
    byHorizon[`day${day}`] = {
      pairs,
      statusHitRate: rate,
      avgConfidence: Number.isFinite(confidence) && confidence >= 0 && confidence <= 100 ? confidence : null,
    }
  }
  if (!byHorizon.day1 || !byHorizon.day3) return null

  const byBeach = {}
  for (const beach of Array.isArray(record.byBeach) ? record.byBeach : []) {
    const id = String(beach?.id ?? '').trim()
    const rate = Number(beach?.hitRatePct)
    const pairs = Number(beach?.samples)
    if (!id || !Number.isFinite(rate) || rate < 0 || rate > 100 ||
        !Number.isFinite(pairs) || pairs <= 0) continue
    byBeach[id] = { statusHitRate: rate, pairs }
  }

  const archiveDays = Number(record.window?.days)
  return {
    overall: { statusHitRate: overallRate, afaiMAE: accuracy.horizons['J+1'].meanAbsErr },
    byHorizon,
    totalPairs: accuracy.sampleSize,
    dateRange: { archiveFrom: accuracy.window.from, archiveTo: accuracy.window.to },
    archiveDays: Number.isFinite(archiveDays) && archiveDays > 0 ? archiveDays : null,
    byBeach,
    regimeReliability: record.byRegime && record.headline ? { regimes: record.byRegime, headline: record.headline } : null,
    scopeLabel: accuracy.scopeLabel,
  }
}

function beachLabel(lang, id) {
  const b = PIPELINE_BEACHES[id]
  if (!b) return id
  return `${b.name} (${ISLAND_LABEL[lang][b.island] || b.island})`
}

/** Section précision — uniquement depuis un registre public frais et mono-région. */
function precisionSection(lang, bt, regionName) {
  if (!bt) return ''
  const t = I18N[lang]
  const j1 = bt.byHorizon.day1 && bt.byHorizon.day1.pairs > 0 ? bt.byHorizon.day1 : null
  const j3 = bt.byHorizon.day3 && bt.byHorizon.day3.pairs > 0 ? bt.byHorizon.day3 : null

  // Intro : période couverte + volume (gardé : dateRange peut manquer)
  let intro = ''
  if (bt.dateRange && bt.dateRange.archiveFrom && bt.dateRange.archiveTo) {
    const beachCount = Object.keys(bt.byBeach || {}).length
    if (beachCount > 0) {
      intro = `<p>${esc(t.pIntro(fmtDay(lang, bt.dateRange.archiveFrom), fmtDay(lang, bt.dateRange.archiveTo, true), fmtInt(lang, bt.totalPairs), beachCount))}</p>`
    }
  }

  // Le périmètre est explicite : aucun résultat agrégé n'est attribué à une autre région.
  const scopeNote = bt.scopeLabel && t.scopeNote
    ? `<p class="note">${esc(t.scopeNote(bt.scopeLabel))}</p>`
    : ''

  // Stats clés J+1 / J+3 / global
  const stats = []
  if (j1) stats.push(`<div class="stat"><div class="n">${fmtPct(lang, j1.statusHitRate)}</div><div class="l">${esc(t.statJ1)}</div></div>`)
  if (j3) stats.push(`<div class="stat"><div class="n">${fmtPct(lang, j3.statusHitRate)}</div><div class="l">${esc(t.statJ3)}</div></div>`)
  stats.push(`<div class="stat"><div class="n">${fmtPct(lang, bt.overall.statusHitRate)}</div><div class="l">${esc(t.statAll)}</div></div>`)

  // Définition du hit + MAE (gardé)
  const hitDef = typeof bt.overall.afaiMAE === 'number'
    ? `<p class="note">${esc(t.hitDef(fmtNum(lang, bt.overall.afaiMAE)))}</p>` : ''

  // Tableau par échéance (day1..dayN présents et non vides)
  const rows = []
  for (let i = 1; i <= 7; i++) {
    const h = bt.byHorizon[`day${i}`]
    if (!h || !(h.pairs > 0) || typeof h.statusHitRate !== 'number') continue
    const conf = typeof h.avgConfidence === 'number' ? fmtPct(lang, h.avgConfidence) : '—'
    rows.push(`<tr><td>${esc(t.horizon(i))}</td><td><strong>${fmtPct(lang, h.statusHitRate)}</strong></td><td class="mut">${fmtInt(lang, h.pairs)}</td><td class="mut">${conf}</td></tr>`)
  }
  const table = rows.length ? `<div class="tablecard"><table>
<thead><tr><th>${esc(t.thH)}</th><th>${esc(t.thHit)}</th><th>${esc(t.thN)}</th><th>${esc(t.thConf)}</th></tr></thead>
<tbody>${rows.join('')}</tbody></table></div>
<p class="note">${esc(t.confNote)}</p>${t.beachedNote ? `\n<p class="note">${esc(t.beachedNote)}</p>` : ''}` : ''

  // « Ce qu'on rate » — pires plages réelles, publiées telles quelles
  let miss = ''
  const perBeach = Object.entries(bt.byBeach || {}).filter(([, v]) => typeof v.statusHitRate === 'number' && v.pairs > 0)
  if (perBeach.length >= 3) {
    const sorted = [...perBeach].sort((a, b) => a[1].statusHitRate - b[1].statusHitRate)
    const worst = sorted.slice(0, 3)
    const good = perBeach.filter(([, v]) => v.statusHitRate >= 90).length
    miss = `<div class="miss"><b>${esc(t.missT)}</b>
<p class="note" style="margin-top:0">${esc(t.missIntro(good, perBeach.length))}</p>
<ul>${worst.map(([id, v]) => `<li><strong>${esc(beachLabel(lang, id))}</strong> — ${fmtPct(lang, v.statusHitRate)}</li>`).join('')}</ul>
<p class="note">${esc(t.missWhy)}</p></div>`
  }

  // Lead HONNÊTE par régime (regimeReliability.note : « publier ÇA, jamais le global % seul,
  // qui masque que les alertes en saison calme sont bien moins fiables que les mer-propre »).
  // Le même chiffre alimente le badge in-app (vite __RELIABILITY__) → fil de preuve cohérent.
  // Lead HONNÊTE par régime (regimeReliability.note : « publier ÇA, jamais le global % seul,
  // qui masque que les alertes en saison calme sont bien moins fiables que les mer-propre »).
  // Le même chiffre alimente le badge in-app (vite __RELIABILITY__) → fil de preuve cohérent.
  const rr = bt.regimeReliability
  const regimeLead = rr && rr.headline && rr.headline[lang]
    ? `<div class="control-only"><p style="background:var(--card);border:1px solid var(--line);border-left:3px solid var(--gold-d);border-radius:14px;padding:14px 16px;color:var(--ink);font-size:15px;font-weight:600;line-height:1.5;margin-bottom:6px;box-shadow:0 1px 3px rgba(0,0,0,.04)">${esc(rr.headline[lang])}</p></div>`
    : ''

  return `<section class="precision-section">
    <div class="lbl">${esc(t.l2)}</div>
    <h2>${esc(t.h2p)}</h2>
    ${regimeLead}
    ${intro}${scopeNote}
    <div class="stats">${stats.join('')}</div>
    ${hitDef}
    ${table}
    ${miss}
  </section>`
}

/** Section fraîcheur — vraie observation satellite (erddapTimestamp), rafraîchie depuis /api/copernicus/sargassum.json. */
function freshnessSection(lang, data, slug) {
  const satelliteISO = data && typeof data.erddapTimestamp === 'string' ? data.erddapTimestamp : ''
  if (!satelliteISO || !Number.isFinite(Date.parse(satelliteISO))) return ''
  const t = I18N[lang]
  const points = Array.isArray(data.levels) && data.levels.length ? `<span>${esc(t.fPoints(data.levels.length))}</span>` : ''
  return `<section>
    <div class="lbl">${esc(t.l3)}</div>
    <h2>${esc(t.h2f)}</h2>
    <div class="fresh"><span class="dot"></span><div>
      <b>${esc(t.fUpd)}</b>
      <span><span id="f-ts" data-iso="${esc(satelliteISO)}">${esc(fmtDateTimeUTC(lang, satelliteISO))}</span> · <span id="f-rel"></span></span><br/>
      ${points}
    </div></div>
    <a class="cta" href="/?utm_source=${esc(slug)}">${esc(t.cta)}</a>
  </section>`
}

/** Section pass — la page de confiance ne proposait que la carte gratuite
 * (mesuré live 2026-12-22 : 6/6 domaines, 1 seul CTA, aucun prix). Prix et
 * durée dérivés de commercial-catalog (trip7), devise de la région ; aucun
 * montant codé en dur ici, aucune promesse de verdict actuel. */
function passSection(lang, slug, currency) {
  const t = I18N[lang]
  const cur = currency === 'usd' ? 'usd' : 'eur'
  const trip7 = (B2C[cur] || []).find(o => o.pass === 'trip7')
  if (!trip7) return ''
  return `<section>
    <div class="lbl">${esc(t.passLbl)}</div>
    <p>${esc(t.passTitle)}</p>
    <a class="cta" href="/offres/?utm_source=${esc(slug)}-pass">${esc(t.passCta(trip7.price, trip7.days))}</a>
    <p class="note">${esc(t.passNote)}</p>
  </section>`
}

/**
 * Section « Archives mensuelles » — liste des pages mois RÉELLEMENT publiées
 * (publishedMonthPages lit history.json, aucune page inventée). C'est le lien
 * entrant qui rend toute page mois non orpheline : les pages mois se maillent
 * entre elles, or le mois précédent peut ne pas être éligible (< 15 jours réels
 * dans la fenêtre glissante de history.json), ce qui laissait le mois courant
 * annoncé au sitemap sans aucun lien entrant.
 */
function monthlyArchiveSection(lang, months) {
  if (!Array.isArray(months) || !months.length) return ''
  const t = I18N[lang]
  const links = months
    .map(m => `<a href="/${esc(m.slug)}/">${esc(m.label)}${m.current ? ` <span class="arch-cur">(${esc(t.monthCur)})</span>` : ''}</a>`)
    .join(' · ')
  return `<section>
    <div class="lbl">${esc(t.l4)}</div>
    <h2>${esc(t.h2a)}</h2>
    <p>${esc(t.aIntro)}</p>
    <div class="arch">${links}</div>
  </section>`
}

function renderPage({ lang, domain, siteName, slug, title, desc, data, bt, regionName, alternates, islandCode, months, currency }) {
  const t = I18N[lang]
  const canonical = `https://${domain}/${slug}/`
  // hreflang : régions bilingues — chaque variante de langue (/reliability/ EN,
  // /fiabilidad/ ES) déclare ses sœurs + x-default = la langue primaire. MQ/GP :
  // alternates absent → '' (page FR /fiabilite/ inchangée).
  const altTags = Array.isArray(alternates) && alternates.length
    ? '\n' + alternates.map(a => `<link rel="alternate" hreflang="${a.lang}" href="${a.href}"/>`).join('\n') +
        `\n<link rel="alternate" hreflang="x-default" href="${(alternates.find(a => a.xDefault) || alternates[0]).href}"/>`
    // MQ/GP : pas de sœur de langue (régions distinctes) — hreflang auto-référent
    // + x-default, même contrat que les pages régionales EN/ES (S8, 2026-12-21 :
    // 0 hreflang mesuré en live sur /fiabilite/ MQ+GP, 3 sur EN/ES).
    : `\n<link rel="alternate" hreflang="${lang}" href="${canonical}"/>` +
        `\n<link rel="alternate" hreflang="x-default" href="${canonical}"/>`
  const ogLocale = (LOCALES[lang] || 'fr-FR').replace('-', '_')
  const ogImage = `https://${domain}/og-image.png`
  const updatedISO = data && data.updatedAt ? data.updatedAt : new Date().toISOString()
  const ldPage = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'WebPage', name: title, description: desc,
    url: canonical, inLanguage: lang, dateModified: updatedISO,
    isPartOf: { '@type': 'WebSite', name: siteName, url: `https://${domain}/` },
  })
  const ldCrumb = JSON.stringify({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: siteName, item: `https://${domain}/` },
      { '@type': 'ListItem', position: 2, name: title, item: canonical },
    ],
  })

  // Régime dominant pour variant v2
  const rr = bt && bt.regimeReliability
  let dominantRegime = 'calm'
  if (rr && rr.regimes) {
    const calmSamples = rr.regimes.calm ? rr.regimes.calm.samples : 0
    const highSamples = rr.regimes.high ? rr.regimes.high.samples : 0
    dominantRegime = highSamples > calmSamples ? 'high' : 'calm'
  }

  let gaugeMarkup = ''
  if (bt) {
    let pct = bt.overall.statusHitRate
    let txt = ''
    if (rr && rr.regimes && rr.regimes[dominantRegime]) {
      const rd = rr.regimes[dominantRegime]
      pct = rd.cleanReliabilityPct
      const regimeLabelText = dominantRegime === 'calm' 
        ? (lang === 'es' ? 'temporada tranquila' : lang === 'en' ? 'calm season' : 'saison calme') 
        : (lang === 'es' ? 'temporada alta' : lang === 'en' ? 'high season' : 'saison haute')
      txt = lang === 'es' 
        ? `<b>${pct}%</b> de pronósticos «agua limpia» correctos · ${fmtInt(lang, rd.cleanSamples)} pruebas · ${regimeLabelText} · ${bt.overall.statusHitRate}% en todos los regímenes · alertas raras señaladas con baja confianza`
        : lang === 'en'
        ? `<b>${pct}%</b> correct \"clean water\" forecasts · ${fmtInt(lang, rd.cleanSamples)} checks · ${regimeLabelText} · ${bt.overall.statusHitRate}% across all regimes · rare alerts flagged low-confidence`
        : `<b>${pct} %</b> des prévisions « mer propre » vérifiées · ${fmtInt(lang, rd.cleanSamples)} comparaisons · ${regimeLabelText} · ${bt.overall.statusHitRate} % toutes saisons confondues · alertes rares signalées à faible confiance`
    } else {
      txt = lang === 'es'
        ? `<b>${pct}%</b> de acierto global · ${fmtInt(lang, bt.totalPairs)} comparaciones`
        : lang === 'en'
        ? `<b>${pct}%</b> overall accuracy · ${fmtInt(lang, bt.totalPairs)} checks`
        : `<b>${pct} %</b> justes · ${fmtInt(lang, bt.totalPairs)} comparaisons`
    }
    gaugeMarkup = `
    <div class="gauge">
      <span class="bar"><i style="width: ${pct}%"></i></span>
      <span class="txt">${txt}</span>
    </div>`
  }

  let regimeHeroSection = ''
  if (rr && rr.regimes && rr.regimes[dominantRegime]) {
    const rd = rr.regimes[dominantRegime]
    const titleClean = t.rgClean
    const descClean = lang === 'es' ? `Correctos a ${rd.cleanReliabilityPct}% (${fmtInt(lang, rd.cleanSamples)} muestras) · ${bt.overall.statusHitRate}% todas las temporadas` : lang === 'en' ? `Correct at ${rd.cleanReliabilityPct}% (${fmtInt(lang, rd.cleanSamples)} samples) · ${bt.overall.statusHitRate}% all-season` : `Vérifiées à ${rd.cleanReliabilityPct} % (${fmtInt(lang, rd.cleanSamples)} échantillons) · ${bt.overall.statusHitRate} % toutes saisons`

    let alertCard = ''
    if (rd.alertSamples > 0 && typeof rd.falseAlarmRatePct === 'number') {
      const titleAlert = t.rgFalse
      const regimeLabelText = dominantRegime === 'calm' 
        ? (lang === 'es' ? 'en temporada tranquila' : lang === 'en' ? 'in calm season' : 'en saison calme') 
        : (lang === 'es' ? 'en temporada alta' : lang === 'en' ? 'in high season' : 'en saison haute')
      const descAlert = lang === 'es' ? `${rd.falseAlarmRatePct}% en ${regimeLabelText}` : lang === 'en' ? `${rd.falseAlarmRatePct}% ${regimeLabelText}` : `${rd.falseAlarmRatePct} % ${regimeLabelText}`
      alertCard = `
      <div class="stat alert-card">
        <div class="n" style="color: #FFC72C">${fmtPct(lang, rd.falseAlarmRatePct)}</div>
        <div class="l"><strong>${esc(titleAlert)}</strong><br>${esc(descAlert)}</div>
      </div>`
    }

    const headline = rr.headline && rr.headline[lang] ? `<p class="regime-headline">${esc(rr.headline[lang])}</p>` : ''
    const windowText = rr.window ? `<p class="note">${lang === 'es' ? 'Período:' : lang === 'en' ? 'Period:' : 'Période :'} ${esc(rr.window)}</p>` : ''

    regimeHeroSection = `
    <div class="v2 regime-hero" style="margin-top: 30px;">
      ${headline}
      <div class="stats" style="margin-top: 10px;">
        <div class="stat clean-card">
          <div class="n" style="color: #22C55E">${fmtPct(lang, rd.cleanReliabilityPct)}</div>
          <div class="l"><strong>${esc(titleClean)}</strong><br>${esc(descClean)}</div>
        </div>
        ${alertCard}
      </div>
      ${windowText}
      ${alertCard ? `<p class="note">${esc(t.faNote)}</p>` : ''}
    </div>`
  }

  // Refresh client : re-rend l'horodatage local + relatif, puis re-fetch la donnée live.
  const js = `(function(){
var ts=document.getElementById('f-ts'),rel=document.getElementById('f-rel');
if(ts){
  var L=${JSON.stringify(LOCALES[lang])},LT1=${JSON.stringify(t.agoLt1)},TPL=${JSON.stringify(t.agoTpl)};
  function show(iso){var d=new Date(iso);if(isNaN(d))return;
  ts.textContent=d.toLocaleString(L,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
  var h=Math.floor((Date.now()-d.getTime())/36e5);
  rel.textContent=h<1?LT1:TPL.replace('{h}',h)}
  show(ts.getAttribute('data-iso'));
  fetch('/api/copernicus/sargassum.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null}).then(function(d){if(d&&d.erddapTimestamp&&Number.isFinite(Date.parse(d.erddapTimestamp))){ts.setAttribute('data-iso',d.erddapTimestamp);show(d.erddapTimestamp)}}).catch(function(){})
}

var VARIANT = document.documentElement.className.indexOf("rel-v2") !== -1 ? "v2" : "control";
var ISLAND_CODE = ${JSON.stringify(islandCode)};
var APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec";

function track(event, params) {
  var p = params || {};
  try {
    var ab = JSON.parse(localStorage.getItem("sg_ab") || "{}");
    for (var k in ab) { p["ab_" + k] = ab[k]; }
  } catch(e){}
  p["ab_rel_v2"] = VARIANT === "v2" ? 1 : 0;
  
  if (event === "sg_email_submit" || event === "sg_rel_view") {
    try {
      var entry = { e: event, p: p, t: Date.now(), island: ISLAND_CODE };
      if (navigator.sendBeacon) {
        navigator.sendBeacon(APPS_SCRIPT_URL, JSON.stringify({ type: "analytics_event", ...entry }));
      }
    } catch(e){}
  }
}

track("sg_rel_view", { variant: VARIANT });

var capForm = document.getElementById("cap-form");
if (capForm) {
  capForm.addEventListener("submit", function(e) {
    e.preventDefault();
    var emailInput = document.getElementById("cap-email");
    if (!emailInput) return;
    var email = emailInput.value.trim();
    if (!email || email.indexOf("@") === -1) return;
    
    try {
      localStorage.setItem("sg_email", email);
      localStorage.setItem("sg_email_prompt", "true");
    } catch(err){}
    
    track("sg_email_submit", { source: "fiabilite_capture", variant: VARIANT });
    
    try {
      fetch(APPS_SCRIPT_URL, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ email: email, island: ISLAND_CODE, source: "fiabilite", date: new Date().toISOString() })
      }).catch(function(){});
    } catch(err){}
    
    document.getElementById("cap-inputs").style.display = "none";
    document.getElementById("cap-success").style.display = "block";
  });
}
})();`

  return `<!doctype html>
<html lang="${lang}">
<head>
<script>
(function(){
  var q = window.location.search;
  var variant = "";
  if (/[?&]rel_v2=1/.test(q)) {
    variant = "v2";
  } else if (/[?&]rel_v2=0/.test(q)) {
    variant = "control";
  } else {
    try {
      var ab = JSON.parse(localStorage.getItem("sg_ab") || "{}");
      if (ab.rel_v2 != null) {
        variant = (ab.rel_v2 === 1 || ab.rel_v2 === "v2") ? "v2" : "control";
      } else {
        var isV2 = Math.random() < 0.7;
        variant = isV2 ? "v2" : "control";
        ab.rel_v2 = isV2 ? 1 : 0;
        localStorage.setItem("sg_ab", JSON.stringify(ab));
      }
    } catch(e) {
      variant = "v2";
    }
  }
  document.documentElement.className = "rel-" + variant;
})();
</script>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}"/>
<link rel="canonical" href="${canonical}"/>${altTags}
<link rel="icon" type="image/svg+xml" href="/favicon.svg"/>
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png"/>
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png"/>
<link rel="icon" href="/favicon.ico" sizes="any"/>
<link rel="apple-touch-icon" href="/apple-touch-icon.png"/>
<meta property="og:title" content="${esc(title)}"/>
<meta property="og:description" content="${esc(desc)}"/>
<meta property="og:url" content="${canonical}"/>
<meta property="og:type" content="article"/>
<meta property="article:published_time" content="2026-03-01"/>
<meta property="article:modified_time" content="${updatedISO}"/>
<meta property="og:site_name" content="${esc(siteName)}"/>
<meta property="og:locale" content="${ogLocale}"/>
<meta property="og:image" content="${ogImage}"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta property="og:image:alt" content="${esc(title)}"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="${esc(title)}"/>
<meta name="twitter:description" content="${esc(desc)}"/>
<meta name="twitter:image" content="${ogImage}"/>
<script type="application/ld+json">${ldPage}</script>
<script type="application/ld+json">${ldCrumb}</script>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Anton&family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,700;12..96,800&display=swap');
  :root{--bg:#FDFCF7;--ink:#0D0D0D;--card:#FFFFFF;--night:#10231E;--night-2:#0D1E1C;--gold:#FFC72C;--gold-d:#E8A800;--teal:#009E8E;--green:#22C55E;--mut:#5E5E5E;--line:rgba(0,0,0,.08);--font-display:'Anton','Bricolage Grotesque',system-ui,sans-serif;--font-body:'Bricolage Grotesque',system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
  *{margin:0;padding:0;box-sizing:border-box}
  body{background:var(--bg);color:var(--ink);font-family:var(--font-body);line-height:1.65}
  .page{max-width:560px;margin:0 auto;padding:0 22px calc(40px + env(safe-area-inset-bottom))}
  .tb{display:flex;align-items:center;justify-content:space-between;padding:calc(14px + env(safe-area-inset-top)) 0 14px}
  .tb a{color:var(--ink);text-decoration:none;font-size:13px;font-weight:700;opacity:.85}
  .wordmark{font-weight:800;font-size:11px;letter-spacing:.16em;color:var(--mut)}
  /* Titre partagé : le variant ACTIF reste un <h1>, le fallback A/B porte la même classe.
     Deux <h1> dans le HTML = anti-pattern SEO + a11y (le variant inactif est masqué au CSS,
     mais reste dans le DOM et donc dans l index). */
  .r-h1{font-family:var(--font-display);font-size:clamp(32px,7.5vw,46px);line-height:.98;text-transform:uppercase;letter-spacing:-.005em;margin:34px 0 14px;font-weight:400;color:var(--ink)}
  .r-h1 em{font-style:normal;color:var(--gold-d)}
  .lead{color:var(--mut);font-size:15.5px;line-height:1.55;max-width:460px}
  section{margin-top:42px;padding-top:32px;border-top:1px solid var(--line)}
  .lbl{font-size:10.5px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#00786C;margin-bottom:10px}
  h2{font-family:var(--font-display);font-size:27px;text-transform:uppercase;letter-spacing:-.005em;margin-bottom:8px;font-weight:400;color:var(--ink)}
  p{color:var(--mut);font-size:14.5px;margin-bottom:10px}
  .rows{display:flex;flex-direction:column;gap:12px;margin-top:16px}
  .row{display:flex;gap:12px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;box-shadow:0 1px 3px rgba(0,0,0,.04)}
  .row b{color:var(--ink);font-size:14.5px;display:block;margin-bottom:2px}
  .row span{color:var(--mut);font-size:13.5px}
  .row .ic{font-size:19px;line-height:1.3}
  .stats{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:16px}
  .stat{background:linear-gradient(158deg,var(--night) 0%,var(--night-2) 100%);border:1px solid rgba(255,255,255,.08);border-radius:16px;padding:16px 10px;text-align:center}
  .stat .n{font-family:var(--font-display);font-size:clamp(26px,6.5vw,34px);font-weight:400;color:var(--gold);line-height:1.05;white-space:nowrap}
  .stat .l{font-size:11px;color:rgba(255,255,255,.75);margin-top:5px;line-height:1.35}
  .stat .l strong{color:#fff;font-weight:700}
  .tablecard{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:4px 8px;margin-top:16px;overflow-x:auto;box-shadow:0 1px 3px rgba(0,0,0,.04)}
  table{width:100%;border-collapse:collapse;font-size:13.5px}
  th{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:var(--mut);font-weight:800;text-align:left;padding:9px 8px;border-bottom:1px solid var(--line)}
  td{padding:9px 8px;border-bottom:1px solid var(--line);color:var(--ink)}
  td.mut{color:var(--mut)}
  tr:last-child td{border-bottom:none}
  .note{font-size:13px;color:var(--mut);margin-top:12px;line-height:1.55}
  .miss{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--gold-d);border-radius:16px;padding:14px 16px;margin-top:16px;box-shadow:0 1px 3px rgba(0,0,0,.04)}
  .miss b{display:block;font-size:13.5px;color:var(--ink);margin-bottom:6px}
  .miss ul{list-style:none;display:flex;flex-direction:column;gap:5px;margin:8px 0}
  .miss li{font-size:13.5px;color:var(--mut)}
  .miss li strong{color:var(--ink);font-weight:700}
  /* Archives mensuelles : liens vers les bilans mois réellement publiés. */
  .arch{display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:16px;font-size:14px}
  .arch a{color:var(--ink);font-weight:600;text-decoration:none;border-bottom:1.5px solid var(--gold-d);padding-bottom:1px}
  .arch a:hover{color:var(--gold-d)}
  .arch-cur{font-size:11px;font-weight:700;color:var(--mut);letter-spacing:.04em;text-transform:uppercase}
  .fresh{display:flex;gap:12px;align-items:flex-start;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;margin-top:16px;box-shadow:0 1px 3px rgba(0,0,0,.04)}
  .fresh b{color:var(--ink);font-size:14.5px;display:block;margin-bottom:2px}
  .fresh span{color:var(--mut);font-size:13.5px}
  .dot{width:9px;height:9px;border-radius:50%;background:#22C55E;margin-top:7px;flex:none;box-shadow:0 0 0 4px rgba(34,197,94,.15)}
  .foot{margin-top:54px;margin-left:-22px;margin-right:-22px;padding:30px 22px calc(34px + env(safe-area-inset-bottom));background:radial-gradient(120% 160% at 12% -30%,rgba(255,199,44,.12),transparent 58%),linear-gradient(158deg,var(--night) 0%,var(--night-2) 100%);text-align:center;font-size:11.5px;color:rgba(255,255,255,.5)}
  .foot-nav{display:flex;flex-wrap:wrap;justify-content:center;gap:7px 14px;margin-top:14px;font-size:12.5px}
  /* SARG-8H-O3 hit-slop WCAG 2.5.8 : liens de nav mesurés 21px (legal 20px)
     < plancher AA 24px → +2px haut/bas compensés (zéro déplacement). Les
     liens .foot-co restent exemptés (inline dans le texte légal). */
  .foot-nav a{color:rgba(255,255,255,.78);text-decoration:none;font-weight:600;padding-block:2px;margin-block:-2px}
  .foot-nav a:hover{color:var(--gold)}
  .foot-nav.legal a{color:rgba(255,255,255,.52);font-weight:500;font-size:12px}
  .foot-co{margin-top:12px;font-size:11px;color:rgba(255,255,255,.45);line-height:1.7}
  .foot-co a{color:rgba(255,255,255,.6);text-decoration:none}
  .foot-sig{font-style:italic;color:var(--gold);font-size:13px;margin-bottom:12px;letter-spacing:.01em}
  .capture-consent{margin-top:10px;font-size:11px;color:rgba(255,255,255,.6);line-height:1.4;position:relative;z-index:1}
  .cta{display:inline-block;margin-top:18px;background:linear-gradient(180deg,var(--gold),var(--gold-d));color:#0D1E1C;font-weight:800;font-size:14.5px;padding:14px 24px;border-radius:14px;text-decoration:none;box-shadow:0 8px 22px rgba(232,168,0,.3)}

  /* A/B Test classes */
  .rel-control .v2 { display: none !important; }
  .rel-v2 .control-only { display: none !important; }

  /* V2 styles */
  .hero{position:relative;margin:0 -22px 20px;padding:calc(20px + env(safe-area-inset-top)) 22px 26px;overflow:hidden;
    background:radial-gradient(130% 70% at 76% 4%,rgba(255,224,160,.16),transparent 48%),
               linear-gradient(158deg,#1f6157 0%,#114440 44%,#072019 100%)}
  .hero .sun{position:absolute;top:-30%;right:-12%;width:80%;height:80%;pointer-events:none;
    background:radial-gradient(closest-side,rgba(255,243,214,.42),rgba(255,216,132,.18) 46%,transparent 72%);
    animation:sunBreath 11s ease-in-out infinite}
  @keyframes sunBreath{0%,100%{opacity:.9;transform:scale(1)}50%{opacity:1;transform:scale(1.05)}}
  @media (prefers-reduced-motion:reduce){.hero .sun{animation:none}}
  
  .hero-header { position: relative; z-index: 2; padding-right: 70px; }
  .hero h1{color:#fff;margin-top:0}
  .hero h1 em{color:var(--gold)}
  .hero .lead{color:rgba(255,255,255,.82)}
  .veil-satellite { position: absolute; top: -10px; right: 0; width: 80px; height: 80px; z-index: 2; }
  .veilleur-svg { width: 100%; height: 100%; }

  .gauge{margin-top:16px;display:inline-flex;align-items:center;gap:9px;
    background:rgba(8,18,16,.42);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
    border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:8px 13px;position:relative;z-index:2;width:100%;}
  .gauge .bar{width:80px;height:7px;border-radius:4px;background:rgba(255,255,255,.14);overflow:hidden;flex-shrink:0;}
  .gauge .bar i{display:block;height:100%;background:linear-gradient(90deg,var(--teal),var(--gold));border-radius:4px}
  .gauge .txt{font-size:12.5px;color:#fff;line-height:1.2;}
  .gauge .txt b{color:var(--gold)}

  .regime-headline{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--gold-d);border-radius:14px;padding:14px 16px;color:var(--ink);font-size:15px;font-weight:600;line-height:1.5;margin-bottom:12px;box-shadow:0 1px 3px rgba(0,0,0,.04)}

  .capture-card {
    background: radial-gradient(120% 160% at 88% -30%, rgba(255,199,44,.14), transparent 58%),
                linear-gradient(158deg, var(--night) 0%, var(--night-2) 100%);
    border: 1px solid rgba(255,255,255,.08);
    border-radius: 16px;
    padding: 18px 20px;
    margin-top: 30px;
    position: relative;
    overflow: hidden;
  }
  .capture-card::before {
    content: '';
    position: absolute;
    top: -50%;
    left: -20%;
    width: 60%;
    height: 200%;
    background: radial-gradient(ellipse, rgba(34,197,94,.07) 0%, transparent 70%);
    pointer-events: none;
  }
  .capture-title {
    font-size: 15px;
    font-weight: 700;
    color: #fff;
    margin-bottom: 4px;
    position: relative;
    z-index: 1;
  }
  .capture-desc {
    font-size: 13px;
    color: rgba(255,255,255,.75);
    margin-bottom: 12px;
    position: relative;
    z-index: 1;
    line-height: 1.4;
  }
  .capture-form {
    display: flex;
    gap: 8px;
    position: relative;
    z-index: 1;
  }
  .capture-input {
    flex: 1;
    background: rgba(0,0,0,.3);
    border: 1px solid rgba(255,255,255,.12);
    border-radius: 10px;
    padding: 10px 14px;
    color: #fff;
    font-size: 14px;
    font-family: inherit;
    outline: none;
  }
  .capture-input:focus {
    border-color: var(--teal);
  }
  .capture-btn {
    background: var(--gold);
    color: var(--ink);
    border: 0;
    border-radius: 10px;
    padding: 0 18px;
    min-height: 44px;
    font-size: 14px;
    font-weight: 800;
    cursor: pointer;
    transition: opacity .15s ease;
  }
  .capture-btn:hover {
    opacity: 0.9;
  }
  .capture-success {
    display: none;
    text-align: center;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--green);
    position: relative;
    z-index: 1;
    padding: 10px 0;
  }
</style>
</head>
<body>
<div class="page">
  <div class="tb"><a href="/">←&nbsp;${esc(t.back)}</a><span class="wordmark">${esc(siteName.toUpperCase())}</span></div>

  <div class="control-only">
    <p class="r-h1">${esc(t.h1a)} <em>${esc(t.h1b)}</em></p>
    <p class="lead">${esc(t.lead)}</p>
  </div>

  <div class="v2">
    <div class="hero">
      <div class="sun"></div>
      <div class="hero-header">
        <div class="veil-satellite">
          <svg viewBox="0 0 120 120" class="veilleur-svg">
            <g id="veilleur" transform="translate(60 60) scale(1.1)" opacity=".96" aria-hidden="true">
              <circle cx="0" cy="0" r="42" fill="url(#phalo)"/>
              <rect x="-58" y="-6" width="34" height="20" rx="3" fill="#163a4f" transform="rotate(-8 -41 4)"/>
              <rect x="24" y="-6" width="34" height="20" rx="3" fill="#163a4f" transform="rotate(8 41 4)"/>
              <path d="M0 -22 C14 -22 22 -14 22 2 C22 18 14 30 0 30 C-14 30 -22 18 -22 2 C-22 -14 -14 -22 0 -22 Z" fill="#102622" stroke="#FFD884" stroke-width="1.1" stroke-opacity=".5"/>
              <circle cx="0" cy="4" r="15" fill="#0d3a39"/>
              <circle cx="0" cy="4" r="15" fill="none" stroke="#E8A800" stroke-width="2.4"/>
              <ellipse cx="0" cy="9" rx="15" ry="9" fill="#102622"/>
              <circle cx="2" cy="3" r="5.4" fill="#0a3a39"/><circle cx="0.5" cy="1.2" r="2" fill="#cff4ff"/>
              <line x1="0" y1="-22" x2="0" y2="-34" stroke="#0e2622" stroke-width="2.4"/><circle cx="0" cy="-36" r="3.4" fill="#22C55E"/>
            </g>
          </svg>
        </div>
        <h1 class="r-h1">${esc(t.h1a)} <em>${esc(t.h1b)}</em></h1>
        <p class="lead">${esc(t.lead)}</p>
      </div>
      ${gaugeMarkup}
    </div>
  </div>

  <section>
    <div class="lbl">${esc(t.l1)}</div>
    <h2>${esc(t.h2m)}</h2>
    <div class="rows">
      <div class="row"><span class="ic">${brandIcon('satellite',22,'#0D1E1C')}</span><div><b>${esc(t.m1t)}</b><span>${esc(t.m1s)}</span></div></div>
      <div class="row"><span class="ic">${brandIcon('wave',22,'#0D1E1C')}</span><div><b>${esc(t.m2t)}</b><span>${esc(t.m2s)}</span></div></div>
      <div class="row"><span class="ic">${brandIcon('ruler',22,'#0D1E1C')}</span><div><b>${esc(t.m3t)}</b><span>${esc(t.m3s)}</span></div></div>
      <div class="row"><span class="ic">∅</span><div><b>${esc(t.m4t)}</b><span>${esc(t.m4s)}</span></div></div>
    </div>
  </section>

  ${regimeHeroSection}

  ${precisionSection(lang, bt, regionName)}

  ${freshnessSection(lang, data, slug)}

  ${passSection(lang, slug, currency || (lang === 'fr' ? 'eur' : 'usd'))}

  ${monthlyArchiveSection(lang, months)}

  <div class="v2 capture-card">
    <div class="capture-title">${esc(t.capTitle)}</div>
    <div class="capture-desc">${esc(t.capDesc)}</div>
    <div id="cap-success" class="capture-success">
      <span>✅</span> ${esc(t.capSuccess)}
    </div>
    <form id="cap-form" class="capture-form">
      <div id="cap-inputs" style="display: flex; width: 100%; gap: 8px;">
        <input type="email" id="cap-email" class="capture-input" placeholder="${esc(t.capPlaceholder)}" required />
        <button type="submit" class="capture-btn">${esc(t.capBtn)}</button>
      </div>
    </form>
    <div class="capture-consent">${esc(t.capConsent)}</div>
  </div>

  <div class="foot"><div class="foot-sig">${esc(t.sig)}</div>${esc(siteName.toUpperCase())} · ${esc(t.fdata)}${lang === 'fr' ? `
    <nav class="foot-nav"><a href="/">Carte des plages</a><a href="/previsions/">Prévisions 7 jours</a><a href="/offres/">Offres</a><a href="/a-propos/">À propos</a></nav>
    <nav class="foot-nav legal"><a href="/cgv.html">CGV</a><a href="/remboursement.html">Remboursement</a><a href="/confidentialite.html">Confidentialité</a><a href="/mentions-legales.html">Mentions légales</a></nav>
    <div class="foot-co">97TECH — SAS au capital de 1 € · RCS Paris 882&nbsp;370&nbsp;703 · SIRET 882&nbsp;370&nbsp;703&nbsp;00010 · <a href="mailto:alerte@sargasses-martinique.com">alerte@sargasses-martinique.com</a> · © 2026 97TECH</div>` : ''}</div>
</div>
<script>${js}</script>
</body>
</html>
`
}

function writePage(distDir, slug, html) {
  const dir = path.join(distDir, slug)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf-8')
}

/** Ajoute la page au sitemap.xml régional (écrit avant par region-seo-pages.cjs). */
function appendToRegionSitemap(distDir, domain, slug) {
  const p = path.join(distDir, 'sitemap.xml')
  let xml
  try { xml = fs.readFileSync(p, 'utf-8') } catch { return false }
  const loc = `https://${domain}/${slug}/`
  if (xml.includes(loc)) return true
  const today = new Date().toISOString().slice(0, 10)
  xml = xml.replace('</urlset>', `  <url><loc>${loc}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq></url>\n</urlset>`)
  fs.writeFileSync(p, xml, 'utf-8')
  return true
}

/** Title + meta description par domaine (chiffres réels dans la desc si backtest dispo). */
function buildMeta(lang, bt, regionLabel) {
  const j1 = bt && bt.byHorizon.day1 && bt.byHorizon.day1.pairs > 0 ? bt.byHorizon.day1.statusHitRate : null
  const all = bt ? bt.overall.statusHitRate : null
  const pairs = bt ? fmtInt(lang, bt.totalPairs) : null
  const days = bt && bt.archiveDays ? bt.archiveDays : null
  if (lang === 'fr') {
    return {
      title: all != null ? `${all} % de prévisions sargasses justes, vérifié — ${regionLabel}` : `Fiabilité des prévisions sargasses — précision mesurée | ${regionLabel}`,
      desc: j1 != null && all != null && pairs && days
        ? `Prévision vs observation satellite : ${j1} % de réussite à J+1, ${all} % global sur ${pairs} comparaisons (${days} jours). Méthode et chiffres réels, jamais retouchés.`
        : 'Comment nos prévisions sargasses sont calculées et vérifiées : observations AFAI NOAA/AOML ERDDAP, modèle de dérive et backtest automatique.',
    }
  }
  if (lang === 'es') {
    return {
      title: all != null ? `${all}% de pronósticos de sargazo acertados, verificado — ${regionLabel}` : `Precisión del pronóstico de sargazo, verificada — ${regionLabel}`,
      desc: j1 != null && all != null && pairs && days
        ? `Pronóstico vs observación satelital: ${j1}% de acierto a 1 día, ${all}% global en ${pairs} comparaciones (${days} días). Método y cifras reales, nunca retocadas.`
        : 'Cómo se calculan y verifican nuestros pronósticos de sargazo: observaciones AFAI de NOAA/AOML ERDDAP, modelo de deriva y backtest automático.',
    }
  }
  return {
    title: all != null ? `${all}% Accurate Sargassum Forecasts, Verified — ${regionLabel}` : `Sargassum Forecast Accuracy, Verified — ${regionLabel}`,
    desc: j1 != null && all != null && pairs && days
      ? `Forecast vs satellite observation: ${j1}% next-day hit rate, ${all}% overall across ${pairs} checks (${days} days). Full method, real numbers, never edited.`
      : 'How our sargassum forecasts are computed and verified: NOAA/AOML ERDDAP AFAI observations, drift model and automatic backtest.',
  }
}

/**
 * Entrée unique. region = null (ou mq/gp) → chemin MQ/GP historique ;
 * sinon build mono-région (florida / puntacana / rivieramaya).
 */
function generateReliabilityPages(region, distDir) {
  const isNewRegion = !!(region && region.id !== 'mq' && region.id !== 'gp')

  if (!isNewRegion) {
    const data = loadJSON(path.join(ROOT, 'public', 'api', 'copernicus', 'sargassum.json'), null)
    // Pages mois réellement publiées (source de vérité partagée avec month-pages.cjs) :
    // leur lien entrant, indispensable dès que le mois précédent n'est plus éligible.
    const months = publishedMonthPages(null)
    // MQ — canonical Martinique : métrique uniquement si le registre couvre MQ seul.
    const mqBt = readBacktest('mq')
    const mqMeta = buildMeta('fr', mqBt, 'Martinique')
    writePage(distDir, 'fiabilite', renderPage({
      lang: 'fr', domain: 'sargasses-martinique.com', siteName: 'Sargasses Martinique',
      slug: 'fiabilite', title: serpTrim(mqMeta.title), desc: mqMeta.desc, data, bt: mqBt, islandCode: 'MQ', months, currency: 'eur'
    }))
    // GP — miroir dist/_gp/ : métrique uniquement si le registre couvre GP seul.
    const gpBt = readBacktest('gp')
    const gpMeta = buildMeta('fr', gpBt, 'Guadeloupe')
    writePage(path.join(distDir, '_gp'), 'fiabilite', renderPage({
      lang: 'fr', domain: 'sargasses-guadeloupe.com', siteName: 'Sargasses Guadeloupe',
      slug: 'fiabilite', title: serpTrim(gpMeta.title), desc: gpMeta.desc, data, bt: gpBt, islandCode: 'GP', months, currency: 'eur'
    }))
    console.log(`   → /fiabilite/ générée (MQ + miroir GP) · ${months.length} bilan(s) mensuel(s) listé(s) · précision régionale ${mqBt || gpBt ? 'disponible selon le registre' : 'masquée (registre absent, périmé ou multi-régions)'}`)
    return
  }

  // Régions bilingues : la page est générée dans CHAQUE langue déclarée (primaire
  // + secondaires), chacune à son slug (reliability=EN, fiabilidad=ES), les
  // variantes cross-liées par hreflang. Avant : seule la langue primaire était
  // émise — une région en-primary (puntacana) n'avait donc JAMAIS sa page ES
  // /fiabilidad/, et le SPA catch-all servait l'app shell à la place (constaté en
  // prod 2026-06-16 sur sargassumpuntacana.com/fiabilidad/ → HTTP 200 + id="root").
  const SLUG = { en: 'reliability', es: 'fiabilidad' }
  const norm = l => (l === 'es' ? 'es' : 'en')
  const primary = norm(region.primaryLang)
  const langs = [region.primaryLang, ...(region.secondaryLangs || [])]
    .map(norm).filter((l, i, a) => a.indexOf(l) === i) // dédupe, primaire d'abord
  const data = loadJSON(path.join(ROOT, 'public', 'api', 'copernicus', region.id, 'sargassum.json'), null)
  const bt = readBacktest(region.id)
  const alternates = langs.map(l => ({ lang: l, href: `https://${region.domain}/${SLUG[l]}/`, xDefault: l === primary }))
  // Pages mois réellement publiées (source de vérité partagée avec month-pages.cjs) :
  // leur lien entrant, indispensable dès que le mois précédent n'est plus éligible.
  // Les slugs sont ceux de la langue primaire — les seules pages mois écrites.
  const months = publishedMonthPages(region)
  const done = []
  for (const l of langs) {
    const slug = SLUG[l]
    const siteName = l === 'es' ? `Sargazo ${region.name}` : `Sargassum ${region.name}`
    const meta = buildMeta(l, bt, region.name)
    const title = serpTrim(meta.title)
    writePage(distDir, slug, renderPage({
      lang: l, domain: region.domain, siteName, slug, title, desc: meta.desc,
      data, bt, regionName: region.name, alternates, islandCode: region.id.toUpperCase(), months, currency: currencyOf(region)
    }))
    const inSitemap = appendToRegionSitemap(distDir, region.domain, slug)
    done.push(`/${slug}/${inSitemap ? '' : ' (sitemap absent)'}`)
  }

  // Redirection legacy /fiabilite/ : ce slug n'existe que sur les builds MQ/GP.
  // Sur les domaines régionaux, un visiteur utilisant l'URL FR (anciens liens,
  // mémoire musculaire) tombait sur le 404 « Le Veilleur a perdu celle-ci »
  // (audit live 2026-10-11 : HTTP 404 sur sargassummiami.com, sargassumpuntacana.com,
  // sargassumcancun.com). On émet une redirection permanente statique vers la page
  // de confiance de la langue primaire. Pas d'entrée sitemap : le canonical reste
  // /reliability/ ou /fiabilidad/.
  const legacyTarget = `/${SLUG[primary]}/`
  const legacyHtml = `<!doctype html>
<html lang="${primary}"><head><meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=${legacyTarget}">
<link rel="canonical" href="https://${region.domain}${legacyTarget}">
<title>Redirecting…</title></head><body>
<script>location.replace(${JSON.stringify(legacyTarget)})</script>
<p>Redirecting to <a href="${legacyTarget}">${legacyTarget}</a></p>
</body></html>
`
  writePage(distDir, 'fiabilite', legacyHtml)
  done.push(`/fiabilite/ (redirect → ${legacyTarget})`)
  console.log(`   → ${done.join(' + ')} générée(s) (${region.id}) · ${months.length} bilan(s) mensuel(s) listé(s) · précision régionale ${bt ? 'disponible selon le registre' : 'masquée (registre absent, périmètre invalide ou périmé)'}`)
}

module.exports = { generateReliabilityPages, readBacktest }
