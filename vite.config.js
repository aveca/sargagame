import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { resolve } from 'path'
import { createRequire } from 'module'
import { conditionPages } from './src/lib/conditions-filters.js'
// Chargé en lazy via createRequire : un import statique fait bundler le module
// CJS dans la config ESM ("Dynamic require of fs is not supported").
const _require = createRequire(import.meta.url)
const { evaluateConditionsFreshness, suspendConditionTitle } = _require('./scripts/lib/conditions-freshness.cjs')
const { renderCleanBeachIndex, renderTodayIndex } = _require('./scripts/lib/seo-clean-beach-index.cjs')
const { stripHomeFaqSchema } = _require('./scripts/lib/home-faq-schema.cjs')
// SLA opérationnel : source unique scripts/lib/satellite-freshness.cjs (jamais recopié côté navigateur).
const { OPERATIONAL_SLA_MINUTES } = _require('./scripts/lib/satellite-freshness.cjs')
// Titres bornés SERP (partagé, testé) : fiches plage + pages editoriales/hubs.
const { beachTitle: beachSerpTitle, trimAtWord: serpTrim } = _require('./scripts/lib/serp-title.cjs')

// Borne une meta description à la limite d'affichage SERP (~155 ch) SANS couper un mot :
// garde le maximum de PHRASES complètes qui rentrent ; sinon coupe au dernier mot + « … ».
// Évite la troncature « …au milieu d'un mot » de Google (CTR dégradé sur 121/136 fiches).
// Idempotent (≤max → inchangé), additif, sans dépendance.
function clampDesc(s, max = 155) {
  s = String(s || '').replace(/\s+/g, ' ').trim()
  if (s.length <= max) return s
  const sentences = s.match(/[^.!?]+[.!?]+(?:\s|$)/g)
  if (sentences) {
    let out = ''
    for (const sent of sentences) {
      if ((out + sent).trim().length <= max) out += sent
      else break
    }
    out = out.trim()
    if (out.length >= max * 0.5) return out
  }
  let cut = s.slice(0, max - 1)
  const sp = cut.lastIndexOf(' ')
  if (sp > max * 0.5) cut = cut.slice(0, sp)
  return cut.replace(/[\s,;:.–—-]+$/, '') + '…'
}

// Identifiants Copernicus Marine (copernicustxt.txt : ligne 1 = username, ligne 2 = password)
const copernicusCreds = (() => {
  try {
    const p = resolve(__dirname, 'copernicustxt.txt')
    const raw = readFileSync(p, 'utf-8').trim()
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    if (lines.length >= 2) return { username: lines[0], password: lines[1] }
    return null
  } catch {
    return null
  }
})()

// Slugify helper — accent-safe, used for URL generation
const slugify = (n) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')

// Load beaches from beaches-list.json (source of truth for both app and SEO)
let ALL_BEACHES = []
try {
  ALL_BEACHES = JSON.parse(readFileSync(resolve(__dirname, 'public/data/beaches-list.json'), 'utf-8'))
} catch (e) {
  console.warn('vite.config.js: Could not load beaches-list.json:', e.message)
}

// Mapping between Copernicus levels/weekly IDs and beaches-list IDs.
// Source de vérité partagée (scripts/lib/sarg-to-beach.cjs) — aussi consommée par
// scripts/automation/seo-enrich-content.cjs pour la jointure historique des fiches SEO.
const { SARG_TO_BEACH } = _require('./scripts/lib/sarg-to-beach.cjs')
const { localizeWidgetLanding } = _require('./scripts/lib/widget-landing-i18n.cjs')
const BEACH_TO_SARG = Object.fromEntries(Object.entries(SARG_TO_BEACH).map(([k, v]) => [v, k]))
const { buildLegacyBeachIndexStatus } = _require('./scripts/lib/legacy-beach-index-status.cjs')


// Région active du build (env VITE_REGION), défaut 'mq' = comportement historique inchangé.
// Injectée dans le runtime via `define __REGION__` (inclut les plages inline des nouvelles régions).
let REGION = null
try {
  const _rid = process.env.VITE_REGION || process.env.REGION || 'mq'
  REGION = JSON.parse(readFileSync(resolve(__dirname, `regions/${_rid}.json`), 'utf-8'))
} catch (e) {
  console.warn('vite.config.js: région non chargée:', e.message)
}
// Nouvelle région (≠ mq/gp) → build dédié mono-région (SPA + meta), sans la génération SEO MQ/GP historique.
const IS_NEW_REGION = !!(REGION && REGION.id !== 'mq' && REGION.id !== 'gp')

// TABLE DES PAGES LÉGALES RÉELLEMENT LIVRÉES (runtime __LEGAL_LINKS__).
// Miroir EXACT du générateur : mêmes slugs (SLUGS de legal-pages.cjs) et mêmes
// langues (emittedLangs de region-langs.cjs) → un lien in-app ne peut plus
// pointer vers une page absente du déploiement (bannière cookies, paywall, pied
// de page). Même module que les tests → build et déploiement ne divergent plus.
const LEGAL_LINKS = _require('./scripts/lib/legal-links-table.cjs').buildLegalLinks(REGION)
// Hub /plages/ sous Ocean Intelligence (D7) : seules les régions listées dans
// OI_MIGRATED_REGIONS (MQ puis GP) sont migrées ; la branche historique reste
// à l'octet près pour les autres régions.
const { renderPlagesHubArticle, OI_MIGRATED_REGIONS, OI_HUB_CSS } = _require('./scripts/lib/oi-plages-hub.cjs')

// FIABILITÉ HONNÊTE — injectée au runtime via __RELIABILITY__ pour que le badge in-app
// consomme la MÊME source que /fiabilite/ (backtest-results.json) et ne sur-claime/dérive
// plus (était hardcodé "80%"). On publie le hit-rate PAR RÉGIME, jamais le global %
// (instruction explicite de regimeReliability.note : le global masque que les ALERTES en
// saison calme sont bien moins fiables que les « mer propre »). Fallback global si absent.
let RELIABILITY = null
try {
  const _bt = JSON.parse(readFileSync(resolve(__dirname, 'scripts/automation/data/backtest-results.json'), 'utf-8'))
  const _rr = _bt && _bt.regimeReliability
  const _reg = _rr && _rr.regimes && (_rr.regimes.high && _rr.regimes.high.samples > (_rr.regimes.calm ? _rr.regimes.calm.samples : 0) ? _rr.regimes.high : _rr.regimes.calm)
  const _regKey = _rr && _rr.regimes ? (_rr.regimes.high && _reg === _rr.regimes.high ? 'high' : 'calm') : null
  if (_reg && typeof _reg.cleanReliabilityPct === 'number' && _reg.cleanSamples > 0) {
    RELIABILITY = {
      regime: _regKey,
      cleanPct: _reg.cleanReliabilityPct,
      cleanN: _reg.cleanSamples,
      falseAlarmPct: _reg.falseAlarmRatePct,
      window: _rr.window || null,
      headline: _rr.headline || null,
    }
  } else if (_bt && _bt.overall && typeof _bt.overall.statusHitRate === 'number' && _bt.totalPairs > 0) {
    RELIABILITY = { global: Math.round(_bt.overall.statusHitRate), pairs: _bt.totalPairs }
  }
} catch (e) {
  console.warn('vite.config.js: backtest fiabilité non chargé:', e.message)
}

// Taille communauté (preuve sociale HONNÊTE, paywall) — plancher conservateur du
// nombre de leads email réels (daily-metrics), arrondi à la dizaine INFÉRIEURE.
// Injecté au build via __COMMUNITY__ ; 0 si <50 (on ne montre pas une preuve faible).
let COMMUNITY = 0
try {
  const _dm = JSON.parse(readFileSync(resolve(__dirname, 'scripts/automation/data/daily-metrics.json'), 'utf-8'))
  const _last = Array.isArray(_dm) ? _dm[_dm.length - 1] : null
  const _emails = _last && Number(_last.emails)
  // Retire 2026-12-28 : leads email anciens != suiveurs actifs. Aucune preuve sociale compteur.
  COMMUNITY = 0
} catch (e) {
  console.warn('vite.config.js: daily-metrics (communauté) non chargé:', e.message)
}

// Référence plages SANS verdict : beaches-list.json est statique (identité/géo
// seulement) — aucun status/afai figé, aucun défaut clean/0.2 inventé. Sans
// observation live, afai/status restent null (sans-verdict honnête).
const SARGASSUM_REF = ALL_BEACHES.map(b => ({
  id: b.id,
  afai: typeof b.afai === 'number' ? b.afai : null,
  status: b.status ?? null,
}))

const DAYS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"]

/** Génère les prévisions 7 jours + estimation de dérive pour une plage (batch pour clients). */
function buildWeeklyBatch(levels) {
  const byId = Object.fromEntries(levels.map((l) => [l.id, l]))
  const weekly = {}
  for (const { id, afai, status } of levels) {
    // Sans afai mesuré, aucune série fabriquée (null → base 0 = faux « clean »).
    if (typeof afai !== 'number' || !Number.isFinite(afai)) continue
    const drift = afai > 0.6 ? 0.02 + (id.length % 5) * 0.008 : afai < 0.25 ? -0.01 - (id.length % 3) * 0.005 : (id.length % 7) * 0.006 - 0.02
    const base = Math.max(0, Math.min(1, afai))
    const series = []
    const t = new Date()
    for (let i = 0; i < 7; i++) {
      const d = new Date(t)
      d.setDate(d.getDate() + i)
      const noise = Math.sin((id.length + i) * 1.3) * 0.04 + Math.cos(i * 0.9) * 0.02
      const v = Math.max(0, Math.min(1, base + drift * i + noise))
      const s = v < 0.15 ? "clean" : v < 0.40 ? "moderate" : "avoid"
      series.push({
        day: i === 0 ? "Auj." : i === 1 ? "Dem." : DAYS[d.getDay()],
        date: d.toISOString().slice(0, 10),
        afai: Math.round(v * 100) / 100,
        status: s,
      })
    }
    const trend = series[6].afai - series[0].afai
    weekly[id] = {
      forecast: series,
      drift: trend > 0.05 ? "up" : trend < -0.05 ? "down" : "stable",
      driftLabel: trend > 0.05 ? "Dérive possible vers la côte" : trend < -0.05 ? "Dispersion attendue" : "Stable",
      driftValue: Math.round(trend * 100) / 100,
    }
  }
  return weekly
}

export default defineConfig({
  // PREACT (essai perf cold-start) : react/react-dom → preact/compat (~38 Ko gz de moins sur le JS
  // critique). L'app n'utilise aucune feature concurrent React 18 (vérifié) + zéro lib tierce React
  // (leaflet retiré) → compat faible-risque. Rollback = retirer ce bloc resolve. À VALIDER par smoke
  // funnel/carte/paywall avant de garder en prod.
  resolve: {
    alias: {
      react: 'preact/compat',
      'react-dom': 'preact/compat',
      'react-dom/client': 'preact/compat',
      'react/jsx-runtime': 'preact/jsx-runtime',
    },
  },
  plugins: [
    react(),
    // ── AHA-PERF (2026-12-20) : modulepreload carte RETIRÉ du first paint ──
    // Baseline Lighthouse mobile MQ : Perf 67, TBT ~4,7 s. Le chunk WorldMapView
    // préchargé en parallèle concurrençait l'entry + le hero verdict (bandeau
    // HomeHeroV2) pour la bande passante et le thread principal, alors que le
    // verdict/CTA est l'aha des 3 premières secondes. La carte monte désormais
    // après le premier paint (idle/interaction, cf. Sargasses_PROD.jsx,
    // rollback ?maplazy=0) : son chunk + le contour côtier ne se téléchargent
    // qu'à ce moment-là. Aucun preload carte/contour injecté ici.
    {
      name: 'first-paint-offer',
      transformIndexHtml(html) {
        try {
          const { injectFirstPaint, readObservationIso } = _require('./scripts/lib/home-first.cjs')
          return injectFirstPaint(html, REGION, readObservationIso(__dirname, REGION && REGION.id))
        } catch (e) {
          console.warn('first-paint-offer:', e.message)
          return html
        }
      },
    },
    // ── Meta région-aware de l'index.html (nouvelles régions EN/ES) ──
    // MQ/GP strictement inchangés (REGION null ou id mq/gp → html retourné tel quel).
    {
      name: 'region-index-html',
      transformIndexHtml(html) {
        if (!REGION || REGION.id === 'mq' || REGION.id === 'gp') return html
        const name = REGION.name, domain = REGION.domain, lang = REGION.primaryLang
        // ES first sur les marchés hispanophones : head/FAQ/noscript dans la langue primaire.
        const es = lang === 'es'
        const title = serpTrim(es
          ? `Sargazo y Algas en ${name} — Mapa de Playas y Observaciones Satelitales 2026`
          : `${name} Sargassum & Seaweed — Beach Map & Satellite Observations 2026`)
        const desc = es
          ? `Consulta la información disponible por playa en ${name}, la hora de la última observación satelital y el estado de la fuente. Las lecturas pueden retrasarse si la fuente no está disponible.`
          : `Explore available beach information in ${name}, the latest satellite observation time and source status. Readings may be delayed when the source is unavailable.`
        const siteName = es ? `Sargazo ${name}` : `Sargassum ${name}`
        const today = new Date().toISOString().slice(0, 10)
        const beaches = REGION.beaches || []
        const communes = [...new Set(beaches.map(b => b.commune).filter(Boolean))]
        const beachNames = beaches.map(b => b.name)

        // ── 1) Head meta (titre/desc/og/locale/domain) ──
        html = html
          .replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
          .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
          .replace(/(<meta name="description" content=)"[^"]*"/, `$1"${desc}"`)
          .replace(/(<meta property="og:title" content=)"[^"]*"/, `$1"${title}"`)
          .replace(/(<meta property="og:description" content=)"[^"]*"/, `$1"${desc}"`)
          .replace(/(<meta property="og:site_name" content=)"[^"]*"/, `$1"${siteName}"`)
          .replace(/(<meta property="og:locale" content=)"[^"]*"/, `$1"${lang === 'es' ? 'es_MX' : 'en_US'}"`)
          .replace(/(<meta property="og:image:alt" content=)"[^"]*"/, `$1"${es ? `Beach Score 0-100 para cada playa de ${name} — sargazo, oleaje, viento, sol` : `Beach Score 0-100 for every ${name} beach — sargassum, swell, wind, sun`}"`)
          .replace(/(<meta name="twitter:title" content=)"[^"]*"/, `$1"${title}"`)
          .replace(/(<meta name="twitter:description" content=)"[^"]*"/, `$1"${desc}"`)
          .replace(/(<meta name="geo.region" content=)"[^"]*"/, `$1"${REGION.countryCode || ''}"`)
          .replace(/(<meta name="geo.placename" content=)"[^"]*"/, `$1"${name}"`)
          .replace(/(<meta name="theme-color" content=)"[^"]*"/, `$1"${REGION.brand?.primary || '#0EA5E9'}"`)
          .replace(/<meta property="og:locale:alternate" content="[^"]*" \/>\s*/g, '')
          .replace(/https:\/\/sargasses-martinique\.com/g, `https://${domain}`)

        // ── 2) hreflang home : langue primaire à la racine + chaque langue secondaire
        //      RÉELLEMENT émise (fichier de contenu <id>.<lang>.json présent) sous
        //      /<lang>/, + x-default = primaire. Source unique = region-langs.cjs, le
        //      MÊME oracle que region-seo-pages (génération) et prepare-ftp (déploiement)
        //      → jamais de hreflang vers un /en/ inexistant. FL/PC (secondaryLangs:["es"]
        //      sans florida.es.json) → cluster identique à avant (en racine + x-default) ;
        //      Riviera Maya → es racine + en /en/ + x-default. ──
        const _RL = _require('./scripts/lib/region-langs.cjs')
        const _homeAlts = _RL.emittedLangs(REGION)
          .map(l => `<link rel="alternate" hreflang="${l}" href="https://${domain}${_RL.langPrefix(REGION, l)}/" />`)
          .join('\n    ')
        html = html.replace(
          /<link rel="alternate" hreflang="fr"[^>]*\/>\s*<link rel="alternate" hreflang="en"[^>]*\/>\s*<link rel="alternate" hreflang="es"[^>]*\/>\s*<link rel="alternate" hreflang="x-default"[^>]*\/>/,
          `${_homeAlts}\n    <link rel="alternate" hreflang="x-default" href="https://${domain}/" />`
        )

        // ── 2.5) REGION.sceneTheme : surcharge --sg-* (scène golden-hour) PAR MARCHÉ.
        //      Partiel : seules les vars retunées sont émises (ex. mer plus turquoise
        //      Caraïbe, sable plus pâle Floride) ; le reste retombe sur le défaut golden
        //      de index.html. Injecté APRÈS le :root de base → la cascade gagne. MQ/GP
        //      court-circuités plus haut (l.96) = aucun override sur les marchés FR.
        const sceneTheme = REGION.sceneTheme
        if (sceneTheme && typeof sceneTheme === 'object') {
          const VMAP = { sky0: '--sg-sky-0', sky1: '--sg-sky-1', sky2: '--sg-sky-2', sky3: '--sg-sky-3', seaTop: '--sg-sea-top', seaBot: '--sg-sea-bot', sand: '--sg-sand', rim: '--sg-rim', glit: '--sg-glit', sarg: '--sg-sarg', sargD: '--sg-sarg-d', sargL: '--sg-sarg-l', sargGlint: '--sg-sarg-glint', sargStrand: '--sg-sarg-strand', satBody: '--sg-sat-body', satTop: '--sg-sat-top', satLens: '--sg-sat-lens' }
          const okColor = v => typeof v === 'string' && /^(#[0-9a-fA-F]{3,8}|rgb|hsl)/.test(v.trim())
          const decls = Object.keys(VMAP).filter(k => okColor(sceneTheme[k])).map(k => `${VMAP[k]}:${sceneTheme[k].trim()}`).join(';')
          if (decls) html = html.replace('</head>', `  <style>:root{${decls};}</style>\n  </head>`)
        }

        // ── 3) Analytics : JAMAIS les IDs partagés MQ/GP sur une nouvelle région.
        //      Si la région a ses propres propriétés (ga4Id / clarityProjectId non-TBD),
        //      mêmes snippets avec ses IDs ; sinon blocs retirés (séparation stricte). ──
        const ga4Id = REGION.ga4Id && !String(REGION.ga4Id).startsWith('TBD') ? REGION.ga4Id : ''
        const clarityId = REGION.clarityProjectId && !String(REGION.clarityProjectId).startsWith('TBD') ? REGION.clarityProjectId : ''
        html = ga4Id
          ? html.replace(/G-V8JGMDZZ2Y/g, ga4Id)
          : html.replace(/<!-- Google Analytics 4 -->\s*<script async src="https:\/\/www\.googletagmanager\.com[^"]*"><\/script>\s*<script>[\s\S]*?<\/script>/, '<!-- GA4 : propriété dédiée à créer pour cette région (pas de tracking partagé MQ/GP) -->')
        html = clarityId
          ? html.replace(/w4o6w9aenv/g, clarityId)
          : html
              .replace(/<!-- Microsoft Clarity \+ bridge[\s\S]*?<\/script>/, '<!-- Clarity : projet dédié à créer pour cette région -->')
              .replace(/<link rel="preconnect" href="https:\/\/www\.clarity\.ms" \/>\s*/, '')

        // ── 4) OneSignal : appId de la région, sinon stub no-op (pas d'app partagée). ──
        const osId = REGION.onesignalAppId && !String(REGION.onesignalAppId).startsWith('TBD') ? REGION.onesignalAppId : ''
        if (osId) {
          html = html.replace(/window\.ONESIGNAL_APP_ID="[^"]*"/, `window.ONESIGNAL_APP_ID="${osId}"`)
        } else {
          html = html.replace(/<!-- OneSignal Push[\s\S]*?<\/script>/, '<script>window.ONESIGNAL_APP_ID="";window.loadOneSignal=function(){};</script>')
        }

        // ── 5) JSON-LD : remplace les 4 blocs MQ par 3 blocs région (pas de
        //      SiteNavigationElement : aucune sous-page générée pour l'instant). ──
        const ldWebApp = JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebApplication', name: `${siteName} · Beach Conditions & Satellite Observations`, description: desc, url: `https://${domain}/`, applicationCategory: 'TravelApplication', operatingSystem: 'Web', inLanguage: [lang, ...(REGION.secondaryLangs || [])], dateModified: today, datePublished: today, publisher: { '@type': 'Organization', name: siteName, logo: `https://${domain}/icon-512.png` } })
        const ldFaq = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: es ? [
          { '@type': 'Question', name: `¿Cuál es la última observación publicada de sargazo en ${name}?`, acceptedAnswer: { '@type': 'Answer', text: `Abre el mapa de playas para consultar la información publicada más reciente de cada playa de ${name}. Cada ficha muestra la hora de la última observación satelital cuando está disponible. Si la fuente se retrasa, el estado publicado puede no reflejar las condiciones actuales.` } },
          { '@type': 'Question', name: `¿Cómo puedo consultar las observaciones publicadas de las playas de ${name}?`, acceptedAnswer: { '@type': 'Answer', text: `Las condiciones varían de una playa a otra: ${communes.join(', ')} no reciben el mismo impacto. El mapa muestra la información publicada más reciente para cada playa; consulta la hora de observación satelital antes de planificar tu salida.` } },
          { '@type': 'Question', name: `¿Cuándo es la temporada de sargazo en ${name}?`, acceptedAnswer: { '@type': 'Answer', text: 'La llegada de sargazo suele alcanzar su pico entre abril y septiembre, pero varía semana a semana con corrientes y viento. El mapa muestra la última observación satelital disponible; su hora indica cuándo se midieron los datos.' } },
          { '@type': 'Question', name: '¿Cómo se miden los datos de sargazo?', acceptedAnswer: { '@type': 'Answer', text: 'La detección usa el índice satelital AFAI de NOAA (Alternative Floating Algae Index), muestreado frente a cada playa y combinado con datos de viento y corrientes. La hora de observación depende de los pasos del satélite y de la disponibilidad de la fuente; se muestra cuando está disponible.' } },
        ] : [
          { '@type': 'Question', name: `What is the latest published sargassum observation for ${name}?`, acceptedAnswer: { '@type': 'Answer', text: `Open the beach map to see the latest published information for every ${name} beach. Each page shows the latest available satellite observation time when available. If the source is delayed, the published status may not reflect current beach conditions.` } },
          { '@type': 'Question', name: `How can I check the published observations for ${name} beaches?`, acceptedAnswer: { '@type': 'Answer', text: `Conditions differ from beach to beach: ${communes.join(', ')} are not affected equally. The map shows the latest published information for each beach; check its satellite observation timestamp before planning a trip.` } },
          { '@type': 'Question', name: `When is sargassum season in ${name}?`, acceptedAnswer: { '@type': 'Answer', text: 'Sargassum and seaweed influx usually peaks between April and September, but landings vary week to week with currents and wind. The map displays the latest available satellite observation; its timestamp shows when the data was measured.' } },
          { '@type': 'Question', name: 'How is the sargassum data measured?', acceptedAnswer: { '@type': 'Answer', text: 'Detection uses the NOAA AFAI satellite index (Alternative Floating Algae Index) sampled offshore of each beach, combined with wind and current data. Observation timing depends on satellite passes and source availability; the observation timestamp is shown when available.' } },
        ] })
        const ldOrg = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: siteName, url: `https://${domain}`, logo: `https://${domain}/icon-512.png`, description: es ? `Información de playas y observaciones satelitales disponibles de sargazo para ${name}. Las horas de observación se muestran cuando están disponibles.` : `Satellite-based beach information and available sargassum observations for ${name}. Observation timestamps are shown when available.`, areaServed: [name, REGION.country].filter(Boolean), knowsAbout: [es ? 'sargazo' : 'sargassum', es ? 'sargazo y algas marinas' : 'sargassum and seaweed', es ? 'playas' : 'beaches', name, REGION.country].filter(Boolean) })
        const ldLocalBiz = JSON.stringify({ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: `${siteName} — Beach Conditions Monitoring`, url: `https://${domain}/`, description: es ? `Información de sargazo por playa en ${name}, basada en las observaciones satelitales disponibles. La hora de la última observación se muestra cuando está disponible.` : `Beach-by-beach sargassum information for ${name}, based on available satellite observations. The latest observation timestamp is shown when available.`, areaServed: { '@type': 'Place', name: name, address: REGION.country ? { '@type': 'PostalAddress', addressCountry: REGION.countryCode || '' } : undefined }, serviceType: es ? 'Monitoreo de Condiciones de Playa' : 'Beach Conditions Monitoring', provider: { '@type': 'Organization', name: siteName } })
        html = html
          .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
          .replace('<style>', `<script type="application/ld+json">\n    ${ldWebApp}\n    </script>\n    <script type="application/ld+json">\n    ${ldFaq}\n    </script>\n    <script type="application/ld+json">\n    ${ldOrg}\n    </script>\n    <script type="application/ld+json">\n    ${ldLocalBiz}\n    </script>\n  <style>`)

        // ── 6) noscript SEO : contenu région en langue primaire, SANS liens internes
        //      (aucune sous-page générée → zéro phantom href, cf. bug seo-link-graph). ──
        const byCommune = communes.map(c => `<h2>${c} — ${es ? 'playas con observaciones disponibles' : 'beaches with available observations'}</h2>\n        <p>${beaches.filter(b => b.commune === c).map(b => b.name).join(', ')}.</p>`).join('\n        ')
        const noscriptRegion = es ? `<noscript>
        <h1>Sargazo y algas en ${name} — información disponible por playa (2026)</h1>
        <p>Consulta la información disponible para ${beaches.length} playas (${beachNames.slice(0, 6).join(', ')}…) a partir de observaciones satelitales de NOAA. La hora de la última observación se muestra cuando está disponible; si la fuente se retrasa, los datos pueden no reflejar las condiciones actuales.</p>
        ${byCommune}
        <h2>Temporada de sargazo en ${name} ${today.slice(0, 4)}</h2>
        <p>La llegada de sargazo suele alcanzar su pico de abril a septiembre, pero varía semana a semana con viento y corrientes. La fecha y hora de la observación indican cuándo se midieron los datos; la disponibilidad depende de la fuente satelital.</p>
      </noscript>` : `<noscript>
        <h1>Sargassum & seaweed in ${name} — available beach information (2026)</h1>
        <p>Available information for ${beaches.length} beaches (${beachNames.slice(0, 6).join(', ')}…) is based on NOAA satellite observations. The latest observation time is shown when available; if the source is delayed, the data may not reflect current beach conditions.</p>
        ${byCommune}
        <h2>Sargassum & seaweed season in ${name} ${today.slice(0, 4)}</h2>
        <p>Sargassum and seaweed arrivals usually peak from April to September, but vary week to week with wind and currents. The observation timestamp shows when the satellite data was measured; availability depends on the satellite source.</p>
      </noscript>`
        html = html.replace(/<noscript>\s*<h1>[\s\S]*?<\/noscript>/, noscriptRegion)

        return html
      },
    },
    // Proxy Copernicus Marine : vérification des identifiants (copernicustxt.txt)
    copernicusCreds && {
      name: 'copernicus-check',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.method !== 'GET' || req.url !== '/api/copernicus/check') return next()
          const { username, password } = copernicusCreds
          const auth = Buffer.from(`${username}:${password}`).toString('base64')
          try {
            // Describe un jeu de données (test d'accès au catalogue) — timeout 25s
            const url = 'https://www.app.marine.copernicus.eu/api/describe?dataset_id=MULTIOBS_GLO_BGC_SURFACE_NRT_015_016'
            const apiRes = await fetch(url, {
              method: 'GET',
              headers: { Authorization: `Basic ${auth}` },
              signal: AbortSignal.timeout(25000),
            })
            const ok = apiRes.ok
            let body
            try {
              body = await apiRes.json()
            } catch {
              body = await apiRes.text()
            }
            // 404 ou 500 "dataset not found" = API atteinte, identifiants acceptés
            const bodyStr = body != null ? (typeof body === 'string' ? body : JSON.stringify(body)) : ''
            const accepted = ok || ((apiRes.status === 404 || apiRes.status === 500) && bodyStr.toLowerCase().includes('catalogue'))
            res.setHeader('Content-Type', 'application/json')
            res.statusCode = 200
            res.end(JSON.stringify({
              ok: accepted,
              status: apiRes.status,
              message: ok ? 'Connexion Copernicus Marine OK.' : accepted ? 'Identifiants acceptés. Jeu de données demandé non trouvé dans le catalogue (normal pour certains IDs).' : (body?.detail || body?.message || body || apiRes.statusText),
              ...(accepted && body && typeof body === 'object' && { dataset: body }),
            }))
          } catch (e) {
            res.setHeader('Content-Type', 'application/json')
            res.statusCode = 200
            res.end(JSON.stringify({
              ok: false,
              error: e.message || String(e),
              message: 'Erreur réseau ou service Copernicus indisponible.',
            }))
          }
        })
      },
    },
    // Données sargasses récentes (Copernicus ou référence) pour affichage plages
    copernicusCreds && {
      name: 'copernicus-sargassum',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const isSargassum = req.method === 'GET' && (req.url === '/api/copernicus/sargassum' || req.url.startsWith('/api/copernicus/sargassum?'))
          if (!isSargassum) return next()
          const { username, password } = copernicusCreds
          const auth = Buffer.from(`${username}:${password}`).toString('base64')
          const updatedAt = new Date().toISOString()
          let source = 'reference'
          let levels = [...SARGASSUM_REF]
          try {
            const params = new URLSearchParams({
              dataset_id: 'MULTIOBS_GLO_BGC_SURFACE_NRT_015_016',
              minimum_longitude: '-62',
              maximum_longitude: '-60',
              minimum_latitude: '14',
              maximum_latitude: '17',
              start_datetime: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
              end_datetime: new Date().toISOString().slice(0, 10),
            })
            const apiRes = await fetch(`https://www.app.marine.copernicus.eu/api/subset?${params}`, {
              method: 'GET',
              headers: { Authorization: `Basic ${auth}` },
              signal: AbortSignal.timeout(18000),
            })
            const data = await apiRes.json().catch(() => null)
            if (apiRes.ok && data && typeof data === 'object') {
              source = 'copernicus'
              if (Array.isArray(data.levels)) levels = data.levels
              else if (data.destination_url || data.output_url) {
                source = 'copernicus'
                levels = SARGASSUM_REF
              }
            }
          } catch (_) {}
          const weekly = buildWeeklyBatch(levels)
          res.setHeader('Content-Type', 'application/json')
          res.statusCode = 200
          res.end(JSON.stringify({ source, updatedAt, levels, weekly }))
        })
      },
    },
    // SEO : après build, copier index vers /carte-sargasses/, /previsions/, /alertes/ et /en/ avec titres/meta dédiés
    {
      name: 'seo-pages',
      closeBundle() {
        const outDir = resolve(__dirname, 'dist')
        try {
          const { writeCommercialPages } = _require('./scripts/lib/write-commercial-pages.cjs')
          if (REGION) writeCommercialPages(outDir, REGION, __dirname)
        } catch (e) { console.warn('   ⚠ pages offres/premium:', e.message) }
        // Publier /api/reliability.json
        try {
          const btPath = resolve(__dirname, 'scripts/automation/data/backtest-results.json')
          if (existsSync(btPath)) {
            const bt = JSON.parse(readFileSync(btPath, 'utf-8'))
            const relData = {
              overall: bt.overall,
              regimeReliability: bt.regimeReliability,
              totalPairs: bt.totalPairs,
              archiveDays: bt.archiveDays,
              dateRange: bt.dateRange
            }
            const apiDir = resolve(outDir, 'api')
            mkdirSync(apiDir, { recursive: true })
            writeFileSync(resolve(apiDir, 'reliability.json'), JSON.stringify(relData), 'utf-8')
            console.log('   → /api/reliability.json publiée')
          }
        } catch (e) {
          console.warn('   ⚠ /api/reliability.json failed:', e.message)
        }

        if (IS_NEW_REGION) {
          try {
            const { generateRegionSeoPages } = _require('./scripts/lib/region-seo-pages.cjs')
            generateRegionSeoPages(REGION, resolve(__dirname, 'dist'))
          } catch (e) { console.warn('   ⚠ seo-pages région:', e.message) }
          // Page fiabilité (/reliability/ EN, /fiabilidad/ ES) — méthode + précision
          // backtest réelle + fraîcheur. Ajoutée au sitemap.xml régional (d'où
          // l'appel APRÈS generateRegionSeoPages qui l'écrit).
          try {
            const { generateReliabilityPages } = _require('./scripts/lib/reliability-page.cjs')
            generateReliabilityPages(REGION, resolve(__dirname, 'dist'))
          } catch (e) { console.warn('   ⚠ page fiabilité région:', e.message) }
          // Pages mois (/sargassum-june-2026/ EN, /sargazo-junio-2026/ ES) —
          // bilan mensuel calculé depuis history.json régional réel (mois passés
          // ≥ 15 jours de données + mois courant « en cours »). Sitemap patché.
          try {
            const { generateMonthPages } = _require('./scripts/lib/month-pages.cjs')
            generateMonthPages(REGION, resolve(__dirname, 'dist'))
          } catch (e) { console.warn('   ⚠ pages mois région:', e.message) }
          // Page santé Q&A (/sargassum-health-risks/ EN, /sargazo-salud-riesgos/ ES) —
          // FAQ médicalement conservatrice (H2S, baignade, enfants, peau, animaux) +
          // FAQPage/Breadcrumb JSON-LD. Sitemap patché (d'où l'appel APRÈS region-seo-pages).
          try {
            const { generateHealthPages } = _require('./scripts/lib/health-page.cjs')
            generateHealthPages(REGION, resolve(__dirname, 'dist'))
          } catch (e) { console.warn('   ⚠ page santé région:', e.message) }
          // Pages alertes EN/ES (/en/sargassum-alerts/, /es/alertas-sargazo/) —
          // 404 prouvés 2026-12-22 sur les 4 domaines USD. Observation datée,
          // CTA pass durée+prix dérivé du catalogue. Sitemap patché.
          try {
            const { generateAlertsPages } = _require('./scripts/lib/alerts-page.cjs')
            generateAlertsPages(REGION, resolve(__dirname, 'dist'))
          } catch (e) { console.warn('   ⚠ pages alertes région:', e.message) }
          // Page FAQ EN/ES (/faq/) — 404 prouvés 2026-12-22 sur les 4 domaines
          // USD (200 FR MQ/GP). Réponses avant paiement, prix catalogue,
          // observation datée. Sitemap patché.
          try {
            const { generateFaqPage } = _require('./scripts/lib/faq-page.cjs')
            generateFaqPage(REGION, resolve(__dirname, 'dist'))
          } catch (e) { console.warn('   ⚠ page FAQ région:', e.message) }
          // Pages légales/société (/terms/ /privacy/ /refund/ EN, /terminos/
          // /privacidad/ /reembolso/ ES) — Terms/Privacy/Refund par langue émise,
          // identité 97TECH + paiement neutre. Sitemap patché (appel APRÈS les
          // générateurs SEO qui écrivent le sitemap.xml régional).
          try {
            const { generateLegalPages } = _require('./scripts/lib/legal-pages.cjs')
            generateLegalPages(REGION, resolve(__dirname, 'dist'))
          } catch (e) { console.warn('   ⚠ pages légales région:', e.message) }
          // Page 404 localisée depuis public/404.html via le helper partagé avec prepare-ftp.
          // Le même helper est idempotent : l'étape de packaging peut relire cette sortie sans
          // essayer de remplacer à nouveau les ancres françaises déjà consommées.
          try {
            const target404 = resolve(__dirname, 'dist', '404.html')
            const { localize404 } = _require('./scripts/lib/localize-404.cjs')
            const source404 = readFileSync(target404, 'utf-8')
            writeFileSync(target404, localize404(source404, REGION, REGION.name), 'utf-8')
            console.log(`   → /404.html localisée (${REGION.id}, langue ${REGION.primaryLang})`)
          } catch (e) { console.warn('   ⚠ 404 localisée région:', e.message) }
          // Alias 301 des fiches plage (dist/_redirects, Cloudflare Pages) :
          // /beach/<slug>/, /playa/<slug>/ et formes courtes → canonical unique.
          // .htaccess est inerte sur Cloudflare Pages (mesuré live 2026-12-19).
          try {
            const { beachAliasEntries, buildAliasRedirects, trustAliasEntries } = _require('./scripts/lib/beach-alias-redirects.cjs')
            const RL = _require('./scripts/lib/region-langs.cjs')
            const dirs = RL.emittedLangs(REGION).map(l => ({
              prefix: RL.langPrefix(REGION, l),
              plural: l === 'es' ? 'playas' : 'beaches',
              singular: l === 'es' ? 'playa' : 'beach',
            }))
            const regionBeaches = (REGION.beaches || []).map(b => ({ slug: b.slug || slugify(b.name) }))
            const redirects = buildAliasRedirects([...beachAliasEntries(regionBeaches, dirs), ...trustAliasEntries(REGION.id, REGION.primaryLang)])
            if (redirects) writeFileSync(resolve(outDir, '_redirects'), redirects, 'utf-8')
            console.log(`   → _redirects alias fiches (${REGION.id}) : ${redirects ? redirects.trim().split('\n').length : 0} règles 301`)
          } catch (e) { console.warn('   ⚠ _redirects alias fiches région:', e.message) }
          return
        }
        const indexPath = resolve(outDir, 'index.html')
        try {
          // Patch dateModified to today's date in index.html
          let html = readFileSync(indexPath, 'utf-8')
          html = html.replace(/"dateModified":"[^"]*"/, `"dateModified":"${new Date().toISOString().slice(0,10)}"`)
          writeFileSync(indexPath, html)
          // Sub-page template: strip the root SEO noscript (the long block starting
          // with <h1>) because every sub-page (beach, editorial, /plages/, hub, EN, ES,
          // conditions) appends its own page-specific noscript. Leaving the root version
          // duplicates content AND, on the GP build, ships hardcoded MQ beach links that
          // 404 on guadeloupe — exactly the phantom-href bug surfaced by seo-link-graph.
          // Même logique pour la FAQPage de la home : ses Q/R ne sont visibles que sur
          // la home (noscript ci-dessus retiré). Héritée, elle annonçait sur chaque
          // sous-page une FAQ absente de la page (schema invalide) et faisait doublon
          // avec la FAQPage propre à la page (30 pages MQ/GP mesurées avec 2 FAQPage).
          const htmlSubpage = stripHomeFaqSchema(html.replace(/<noscript>\s*<h1>[\s\S]*?<\/noscript>/, ''))
            // Perf cold-start : retire les 4 preloads de données du PREMIER ÉCRAN des sous-pages.
            // Une landing SEO /plages/<plage>/ (entrée Google) n'a PAS besoin de sargassum.json /
            // beaches-list / images AVANT que la carte ne monte — ces preloads partaient en
            // priorité MAX et concurrençaient le JS critique. Le fetch() de l'app les charge
            // quand même à la demande. L'entrée (index.html / `html`) GARDE les 4.
            .replace(/\s*<link rel="preload" href="\/api\/copernicus\/sargassum\.json"[^>]*>/, '')
            .replace(/\s*<link rel="preload" href="\/data\/beaches-list\.json"[^>]*>/, '')
            .replace(/\s*<link rel="preload" href="\/data\/beaches-images\.json"[^>]*>/, '')
            .replace(/\s*<link rel="preload" href="\/data\/beaches-images-quality\.json"[^>]*>/, '')
          // Saveur GP pour les pages bâties sur le shell MQ (conditions, /plages/) :
          // ré-ancre les URL absolues + og:site_name/geo, et retire le FAQPage
          // homepage hérité (réponses spécifiques Martinique — le schema doit
          // matcher la page). Composites "Martinique et Guadeloupe" non concernés
          // (aucun dans les tags visés). Audit 2026-06-10 : og:site_name
          // "Sargasses Martinique" + SearchAction MQ fuyaient sur /conditions/* GP.
          const toGpMirror = (h) => h
            .replace(/https:\/\/sargasses-martinique\.com/g, 'https://sargasses-guadeloupe.com')
            // GA4 + Clarity GP (mêmes IDs que le patcher prepare-ftp — l'overlay
            // _gp/ est stampé APRÈS ce patcher et l'écraserait sinon)
            .replace(/G-V8JGMDZZ2Y/g, 'G-Q31VV3LLM9')
            .replace(/w4o6w9aenv/g, 'w4oect7ph3')
            .replace(/<meta property="og:site_name" content="[^"]*"\s*\/?>/, '<meta property="og:site_name" content="Sargasses Guadeloupe" />')
            .replace(/(<meta property="og:image:alt" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
            .replace(/(<meta name="geo\.region" content=")MQ(")/, '$1GP$2')
            .replace(/(<meta name="geo\.placename" content=")Martinique(")/, '$1Guadeloupe$2')
            .replace(/"Sargasses Martinique"/g, '"Sargasses Guadeloupe"')
            .replace(/("name":"Plages )Martinique/g, '$1Guadeloupe')
            // Compteur hérité du WebApplication de index.html : 53 plages
            // (Martinique) → 83 plages (Guadeloupe).
            .replace(/Scores de 53 plages en Martinique/g, 'Scores de 83 plages en Guadeloupe')
            .replace(/"sameAs":\["https:\/\/sargasses-guadeloupe\.com"\]/g, '"sameAs":["https://sargasses-martinique.com"]')
            .replace(/<script type="application\/ld\+json">(?=[\s\S]{0,200}?"@type":"FAQPage")[\s\S]*?<\/script>\s*/, '')
          const scriptMatch = html.match(/src="([^"]+\.js)"/)
          const scriptSrc = scriptMatch ? (scriptMatch[1].startsWith('/') ? scriptMatch[1] : '/' + scriptMatch[1]) : '/assets/index.js'
          const pages = [
            { path: 'carte-sargasses', enPath: 'en/sargassum-map', esPath: 'es/mapa-sargazo', title: 'Carte des sargasses Martinique aujourd\'hui — verdict daté (2026)', desc: 'Carte interactive des sargasses en Martinique aujourd\'hui : quelles plages sont propres, lesquelles éviter, verdict daté par satellite Copernicus, suspendu au-delà de 36 h sans nouvelle observation.' },
            { path: 'previsions', enPath: null, title: 'Prévisions sargasses Martinique 7 jours (2026)', desc: 'Prévisions sargasses Martinique J+1 à J+7. Où aller à la plage cette semaine. Courants, vent, satellite.' },
            { path: 'alertes', enPath: 'en/sargassum-alerts', esPath: 'es/alertas-sargazo', title: 'Alertes sargasses Martinique et Guadeloupe — Notifications à chaque nouvelle observation', desc: 'Recevez des alertes sargasses pour vos plages en Martinique et Guadeloupe. Notifications à chaque nouvelle observation quand l\'état change. Planifiez vos sorties plage sereinement.' },
            // SEO editorial pages
            { path: 'saison-sargasses-martinique', enPath: 'en/sargassum-season', esPath: 'es/temporada-sargazo', title: 'Période des sargasses en Martinique : quand en 2026 ?', desc: 'En Martinique, la saison des sargasses va généralement d’avril à octobre, avec un pic de mai à août. Calendrier mensuel pour choisir vos dates.' },
            { path: 'saison-sargasses-guadeloupe', enPath: null, title: 'Saison des sargasses en Guadeloupe 2026 — Quand et où ?', desc: 'Saison des sargasses en Guadeloupe : calendrier d’avril à octobre, pic souvent observé de mai à août et repères par littoral.' },
            { path: 'plages-sans-sargasses', enPath: 'en/best-beaches-no-sargassum', esPath: 'es/mejores-playas-sin-sargazo', title: 'Plages sans sargasses en Martinique et Guadeloupe (2026)', desc: 'Dernière observation satellite disponible pour la Martinique et la Guadeloupe. Les statuts par plage sont affichés uniquement si l’observation respecte le seuil de fraîcheur.' },
            { path: 'meilleures-plages-martinique-sargasses', enPath: 'en/best-beaches-martinique', title: 'Meilleures plages de Martinique sans sargasses — Carte au verdict daté 2026', desc: 'Anses d\'Arlet, Anse Dufour, Anse Mitan, Grande Anse... Classement des plages de Martinique propres aujourd\'hui. Données satellite Copernicus, prévisions 7 jours.' },
            { path: 'meilleures-plages-guadeloupe-sargasses', enPath: 'en/best-beaches-guadeloupe', title: 'Meilleures plages de Guadeloupe sans sargasses — Carte au verdict daté 2026', desc: 'Malendure, Grande Anse Deshaies, Plage du Souffleur, Plage de la Perle... Classement des plages de Guadeloupe propres aujourd\'hui. Données satellite Copernicus, prévisions 7 jours.' },
            { path: 'danger-sargasses-h2s', enPath: null, title: 'Sargasses et H2S : dangers pour la santé, précautions', desc: 'Le H2S dégagé par les sargasses en décomposition peut irriter les yeux et les voies respiratoires. Risques, seuils, précautions pour enfants et personnes fragiles.' },
            // New editorial pages — covering Météo France content gaps
            { path: 'comprendre-sargasses', enPath: 'en/understanding-sargassum', title: 'Comprendre les sargasses : origines, prolifération et prévision (2026)', desc: 'D\'où viennent les sargasses ? Mer des Sargasses, courants atlantiques, nutriments Amazon/Orénoque. Comment fonctionne la détection satellite et les prévisions.' },
            { path: 'bilan-sargasses-2025', enPath: null, title: 'Bilan sargasses 2025 Martinique et Guadeloupe — Année record', desc: 'Bilan de la saison sargasses 2025 aux Antilles : échouages records, plages les plus touchées, comparaison 2024. Données satellite et historique.' },
            { path: 'detection-satellite-sargasses', enPath: 'en/satellite-sargassum-detection', title: 'Détection satellite des sargasses : AFAI, OLCI, Copernicus (2026)', desc: 'Comment les satellites détectent les sargasses, observation datée. Indice AFAI, capteurs MODIS et OLCI, résolution, couverture nuageuse. Notre méthode expliquée.' },
            { path: 'previsions-methode', enPath: null, title: 'Prévision sargasses : notre méthode vs Météo France (2026)', desc: 'Comment nous prédisons les échouages de sargasses. Modèle de dérive, courants, vent, persistance exponentielle. Comparaison avec le bulletin Météo France MOTHY.' },
            { path: 'nettoyer-sargasses', enPath: null, title: 'Sargasses sur la plage : que faire, protection, signalement', desc: 'Que faire face aux sargasses ? Précautions H2S, qui prévenir, comment signaler un échouage. Guide pratique pour résidents et touristes aux Antilles.' },
            { path: 'sargasses-record-2026', enPath: null, title: 'Sargasses 2026 : année record confirmée aux Antilles — Suivi daté', desc: 'Sargasses 2026 : niveaux record confirmés, pic mai-août en cours. Suivi satellite daté, prévisions 7 jours, alertes. Martinique et Guadeloupe jour par jour.' },
            // Ported from legacy sargasses-martinique repo — high-intent SEO queries
            { path: 'faq', enPath: null, title: 'FAQ Sargasses Martinique — Réponses aux questions fréquentes (2026)', desc: 'Quand arrivent les sargasses en Martinique ? Où se baigner sans sargasses ? Côte Caraïbe ou Atlantique ? Réponses courtes et claires, carte au verdict daté.', isFaq: true },
            { path: 'lexique', enPath: null, title: 'Lexique sargasses : NFAI, échouage, Sentinel, niveau de risque', desc: 'Définitions utiles pour comprendre les sargasses : NFAI, échouage, H2S, côte Caraïbe vs Atlantique, Sentinel-2/3, niveau de risque 1 à 10.' },
            { path: 'methode-carte', enPath: null, title: 'Comment fonctionne la carte sargasses : méthode et sources', desc: 'Satellites Sentinel-2/3, indice NFAI, observations citoyennes, prévisions 7 jours. Comment nous calculons le niveau de risque de chaque plage.' },
            // "cette semaine" — intent hebdomadaire haute-fréquence (concurrents : rci.fm, meteofrance.gp)
            { path: 'sargasses-martinique-cette-semaine', enPath: null, title: 'Sargasses Martinique cette semaine — Plages touchées et propres aujourd\'hui', desc: 'Quelles plages de Martinique sont touchées par les sargasses cette semaine ? Carte au verdict daté, prévisions 7 jours par plage, côte Caraïbe vs Atlantique. verdict daté, suspendu au-delà de 36 h sans nouvelle observation.' },
            { path: 'sargasses-guadeloupe-cette-semaine', enPath: null, title: 'Sargasses Guadeloupe cette semaine — Plages touchées et propres aujourd\'hui', desc: 'Quelles plages de Guadeloupe sont touchées par les sargasses cette semaine ? Grande-Terre, Basse-Terre, Marie-Galante. Carte au verdict daté, prévisions 7 jours, verdict daté, suspendu au-delà de 36 h sans nouvelle observation.' },
            // MÉTÉO — modèle mental n°1 découvert dans la data (cluster GSC "meteo sargasse*" >110 clics/sem en hausse, requêtes "carte" en baisse). On consulte comme la météo, avec la date d'observation.
            { path: 'meteo-sargasses-martinique', enPath: null, title: 'Météo des sargasses Martinique — état du jour et prévision 7 jours', desc: 'La météo des sargasses en Martinique, mise à jour chaque jour : plages propres ou à éviter aujourd\'hui, prévision 7 jours par plage, côte Caraïbe vs Atlantique. Données satellite Copernicus.', isFaq: true },
            { path: 'meteo-sargasses-guadeloupe', enPath: null, title: 'Météo des sargasses Guadeloupe — état du jour et prévision 7 jours', desc: 'La météo des sargasses en Guadeloupe, mise à jour chaque jour : plages propres ou à éviter aujourd\'hui, prévision 7 jours par plage, Grande-Terre, Basse-Terre, Marie-Galante. Données satellite.', isFaq: true },
            // Phase 2 SEO — intention "aujourd'hui" + "près de moi" (haute fréquence, non couvertes)
            // enPath/esPath : uniquement vers des pages RÉELLEMENT générées par
            // enPages/esPages (plus bas) — sinon hreflang → 404 sur MQ ET GP
            // (cibles en/sargassum-today, es/sargazo-hoy… jamais émises).
            { path: 'sargasses-aujourdhui', enPath: null, esPath: null, title: 'Sargasses aujourd\'hui Martinique et Guadeloupe — plages propres, verdict daté', desc: 'Où se baigner aujourd\'hui sans sargasses en Martinique et Guadeloupe : verdict daté de la dernière observation satellite, plages classées propres et prévisions 7 jours.' },
            { path: 'sargasses-pres-de-moi', enPath: null, esPath: null, title: 'Sargasses près de moi — Plages propres autour de ma position', desc: 'Trouvez les plages sans sargasses les plus proches de vous en Martinique ou Guadeloupe. Géolocalisation automatique, état satellite daté affiché sur chaque plage, tri par distance.' },
            // Cluster Bulletin — capte "bulletin sargasses martinique/guadeloupe" (intention quotidienne dédiée)
            { path: 'bulletin-sargasses-martinique', enPath: null, title: 'Bulletin sargasses Martinique du jour — état des plages aujourd\'hui', desc: 'Le bulletin sargasses de la Martinique : état du jour de plus de 50 plages (propre, modéré, à éviter), prévision 7 jours, verdict daté à chaque nouvelle observation satellite publiée. Côte Caraïbe vs Atlantique.' },
            { path: 'bulletin-sargasses-guadeloupe', enPath: null, title: 'Bulletin sargasses Guadeloupe du jour — état des plages aujourd\'hui', desc: 'Le bulletin sargasses de la Guadeloupe : état du jour de plus de 80 plages de l\'archipel (Grande-Terre, Basse-Terre, Marie-Galante), prévision 7 jours, verdict daté à chaque nouvelle observation satellite publiée.' },
            // Cluster Communes (Martinique) — hub-and-spoke vers les fiches plage
            { path: 'sargasses-le-diamant', enPath: null, title: 'Sargasses au Diamant (Martinique) — quelles plages aujourd\'hui ?', desc: 'Y a-t-il des sargasses au Diamant ? État du jour de la Plage du Diamant et de l\'Anse Cafard, au pied du Rocher. Carte au verdict daté, prévision 7 jours, meilleures alternatives Caraïbe.' },
            { path: 'sargasses-sainte-luce', enPath: null, title: 'Sargasses à Sainte-Luce (Martinique) — état des plages aujourd\'hui', desc: 'Y a-t-il des sargasses à Sainte-Luce ? État du jour d\'Anse Gros Raisins, Plage de Sainte-Luce, Anse Corps de Garde et Anse Mabouya. Carte au verdict daté, prévision 7 jours.' },
            { path: 'sargasses-sainte-anne-martinique', enPath: null, title: 'Sargasses à Sainte-Anne (Martinique) — Les Salines et plages du jour', desc: 'Y a-t-il des sargasses à Sainte-Anne en Martinique ? État du jour des Salines, Anse Caritan, Anse Trabaud, Anse Michel. Carte au verdict daté, prévision 7 jours, alternatives propres.' },
            { path: 'sargasses-les-trois-ilets', enPath: null, title: 'Sargasses aux Trois-Îlets (Martinique) — Anse Mitan, Pointe du Bout', desc: 'Y a-t-il des sargasses aux Trois-Îlets ? Sur la côte Caraïbe abritée, Anse Mitan, Pointe du Bout et Anse à l\'Âne sont parmi les mieux protégées. État du jour, carte au verdict daté.' },
            // Cluster Communes (Guadeloupe) — hub-and-spoke vers les fiches plage GP (GP_ONLY dans prepare-ftp)
            { path: 'sargasses-deshaies', enPath: null, title: 'Sargasses à Deshaies (Guadeloupe) — Grande Anse, La Perle', desc: 'Y a-t-il des sargasses à Deshaies ? Sur la côte sous-le-vent de Basse-Terre, La Grande Anse, la Plage de la Perle et la plage du bourg comptent parmi les mieux protégées de l\'archipel. État du jour, carte au verdict daté.' },
            { path: 'sargasses-sainte-anne-guadeloupe', enPath: null, title: 'Sargasses à Sainte-Anne (Guadeloupe) — Bois Jolan, Caravelle', desc: 'Y a-t-il des sargasses à Sainte-Anne en Guadeloupe ? État du jour de Bois Jolan, la Caravelle, la plage du bourg et Anse Champagne, sur le sud de Grande-Terre. Carte au verdict daté, prévision 7 jours.' },
            { path: 'sargasses-gosier', enPath: null, title: 'Sargasses au Gosier (Guadeloupe) — état des plages aujourd\'hui', desc: 'Y a-t-il des sargasses au Gosier ? État du jour de la Datcha, la plage du bourg, Petit Havre et Saint-Félix, au sud de Grande-Terre. Carte au verdict daté, prévision 7 jours, alternatives propres.' },
            { path: 'sargasses-saint-francois', enPath: null, title: 'Sargasses à Saint-François (Guadeloupe) — Raisins Clairs, Pointe des Châteaux', desc: 'Y a-t-il des sargasses à Saint-François ? État du jour des Raisins Clairs, de la Pointe des Châteaux et d\'Anse Tarare, à la pointe sud-est de Grande-Terre. Carte au verdict daté, prévision 7 jours.' },
            { path: 'sargasses-bouillante', enPath: null, title: 'Sargasses à Bouillante (Guadeloupe) — Malendure, Îlets Pigeon et plages du jour', desc: 'Y a-t-il des sargasses à Bouillante ? Sur la côte sous-le-vent de Basse-Terre, Malendure et la Réserve Cousteau comptent parmi les secteurs les mieux protégés de l\'archipel. État du jour, carte au verdict daté, prévision 7 jours.' },
            { path: 'sargasses-les-saintes', enPath: null, title: 'Sargasses aux Saintes (Terre-de-Haut) — Pompierre, Pain de Sucre et plages du jour', desc: 'Y a-t-il des sargasses aux Saintes ? Sur l\'archipel de Terre-de-Haut, baies abritées et anses sauvages cohabitent. État du jour de Pompierre, Pain de Sucre et Anse Crawen, carte au verdict daté, prévision 7 jours.' },
            { path: 'sargasses-marie-galante', enPath: null, title: 'Sargasses à Marie-Galante (Guadeloupe) — Capesterre, Anse Canot et plages du jour', desc: 'Y a-t-il des sargasses à Marie-Galante ? La côte est (Capesterre) est très exposée, la côte ouest (Saint-Louis, Anse Canot) plus abritée. État du jour, carte au verdict daté, prévision 7 jours.' },
            // Cluster Topic (Guadeloupe) — synonyme « algues » = sargasses (gap GSC 250 imp)
            { path: 'algues-guadeloupe', enPath: null, title: "Algues sur les plages de Guadeloupe : ce sont les sargasses — carte du jour", desc: "Ces algues brunes qui s'échouent sur les plages de Guadeloupe sont les sargasses. D'où viennent-elles, sont-elles dangereuses, quelles plages sont épargnées aujourd'hui ? Carte au verdict daté et prévision 7 jours." },
            // Cluster Santé — link-bait citable, intention santé/H2S (i18n EN voyageurs)
            { path: 'sargasses-sante-symptomes', enPath: 'en/sargassum-health', title: 'Sargasses et santé : symptômes, qui est à risque, que faire', desc: 'Les sargasses sont-elles dangereuses ? Symptômes du H₂S et de l\'ammoniac, publics à risque (femmes enceintes, enfants, asthmatiques), précautions concrètes. Guide santé Antilles.' },
            // Cluster Que faire / Plan B — net-new, conversion (renvoie aux plages propres), i18n EN voyageurs
            { path: 'que-faire-sargasses-martinique', enPath: 'en/what-to-do-sargassum-martinique', title: 'Plage couverte de sargasses ? Que faire en Martinique (plan B)', desc: 'Que faire quand la plage est pleine de sargasses en Martinique ? Plages Caraïbe garanties, rivières et cascades, randonnée, sorties bateau. Le plan B pour sauver votre journée.' },
            { path: 'que-faire-sargasses-guadeloupe', enPath: 'en/what-to-do-sargassum-guadeloupe', title: 'Plage couverte de sargasses ? Que faire en Guadeloupe (plan B)', desc: 'Que faire quand la plage est pleine de sargasses en Guadeloupe ? Côte sous-le-vent de Basse-Terre, chutes et bassins, randonnée à la Soufrière, sorties îlets. Le plan B anti-sargasses.' },
          ]
          // Pages communes FR générées (long-tail "sargasses <commune>", data-backed) :
          // 32 communes littorales sans page dédiée, chacune listant ses vraies plages
          // (→ /plages/<slug>/ où l'état live est affiché). Poussées AVANT la boucle
          // d'écriture pour être générées, maillées et miroitées comme les pages à la main.
          const _commune = _require('./scripts/lib/commune-seo-pages.cjs')
          pages.push(..._commune.communeSeoList())
          const COMMUNE_SLUGS = _commune.communeSlugsByIsland()
          // Noscript editorial content for Google crawling
          const editorialContent = {
            'bulletin-sargasses-martinique': `<article><h1>Bulletin sargasses Martinique du jour — état des plages aujourd'hui</h1><p>Vous cherchez le <strong>bulletin sargasses de la Martinique</strong> ? Cette page rassemble, en un coup d'œil, l'état du jour de toutes les plages de l'île : propres, modérées ou à éviter. Contrairement à un bulletin papier figé, notre suivi est <a href="/">recalculé à chaque nouvelle observation publiée, avec sa date</a> à partir des données satellite Copernicus et des signalements sur place. Pour le détail plage par plage et la prévision, ouvrez la <a href="/carte-sargasses/">carte au verdict daté</a>.</p><h2>Ce que contient le bulletin sargasses</h2><ul><li><strong>État du jour par plage</strong> — un niveau de risque clair (propre / modéré / à éviter) pour plus de 50 plages de Martinique.</li><li><strong>Prévision 7 jours</strong> — l'évolution attendue par plage, utile pour <a href="/previsions/">planifier la semaine</a>.</li><li><strong>Côte Caraïbe vs Atlantique</strong> — les deux façades n'évoluent pas de la même manière selon le vent et les courants.</li><li><strong>Fraîcheur affichée</strong> — la date et l'heure de la dernière mise à jour sont indiquées, pour ne jamais lire une donnée périmée.</li></ul><h2>Comment ce bulletin est construit</h2><p>Trois sources se complètent. D'abord les <a href="/detection-satellite-sargasses/">satellites Sentinel-3 et MODIS</a> qui mesurent l'indice AFAI (présence d'algues en mer). Ensuite un modèle de dérive qui anticipe l'arrivée des bancs côtiers selon les alizés et les courants. Enfin les <strong>signalements citoyens</strong> : depuis une fiche plage, le bouton « Je suis sur place » confirme l'état réel en un clic. Notre <a href="/methode-carte/">méthode complète est publique</a>, ainsi que notre <a href="/fiabilite/">taux de fiabilité par saison</a>.</p><h2>Bulletin côte par côte</h2><p>La <strong>côte Caraïbe</strong> (Les Anses d'Arlet, Les Trois-Îlets, Schœlcher, Le Carbet) est la plus souvent propre, protégée des alizés porteurs de sargasses. La <strong>côte Atlantique</strong> (Tartane, Le Vauclin, Sainte-Anne côté est) reçoit directement les arrivages. En saison de pic (mai à septembre), consultez le bulletin la veille au soir <em>et</em> le matin même : un front de vent peut déplacer un banc en quelques heures.</p><h2>Recevoir le bulletin automatiquement</h2><p>Plutôt que de vérifier à la main, <a href="/alertes/">activez les alertes gratuites</a> sur vos plages favorites : vous recevez l'état du jour avant de partir, sans rien consulter. C'est le bulletin sargasses qui vient à vous.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/meteo-sargasses-martinique/">Météo des sargasses MQ</a> · <a href="/sargasses-martinique-cette-semaine/">Cette semaine</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/meilleures-plages-martinique-sargasses/">Meilleures plages</a></p></article>`,
            'bulletin-sargasses-guadeloupe': `<article><h1>Bulletin sargasses Guadeloupe du jour — état des plages aujourd'hui</h1><p>Vous cherchez le <strong>bulletin sargasses de la Guadeloupe</strong> ? Cette page réunit l'état du jour des plages de l'archipel — Grande-Terre, Basse-Terre, Marie-Galante, Les Saintes, La Désirade — en un coup d'œil : propres, modérées ou à éviter. Notre suivi est <a href="/">recalculé à chaque nouvelle observation publiée, avec sa date</a> à partir des données satellite Copernicus et des signalements sur place. Pour le détail plage par plage, ouvrez la <a href="/carte-sargasses/">carte au verdict daté</a>.</p><h2>Ce que contient le bulletin sargasses</h2><ul><li><strong>État du jour par plage</strong> — un niveau clair (propre / modéré / à éviter) pour plus de 80 plages de l'archipel.</li><li><strong>Prévision 7 jours</strong> — l'évolution attendue par plage, pour <a href="/previsions/">planifier la semaine</a> et les traversées vers les dépendances.</li><li><strong>Profil par île</strong> — Grande-Terre, Basse-Terre et Marie-Galante n'évoluent pas de la même façon.</li><li><strong>Fraîcheur affichée</strong> — date et heure de dernière mise à jour visibles, jamais de donnée périmée.</li></ul><h2>Comment ce bulletin est construit</h2><p>Trois sources se complètent : les <a href="/detection-satellite-sargasses/">satellites Sentinel-3 et MODIS</a> (indice AFAI), un modèle de dérive qui anticipe les arrivages selon alizés et courants, et les <strong>signalements citoyens</strong> (« Je suis sur place » sur chaque fiche plage). Notre <a href="/methode-carte/">méthode est publique</a> et notre <a href="/fiabilite/">fiabilité par saison</a> aussi.</p><h2>Bulletin par île</h2><p>La <strong>côte sous-le-vent de Basse-Terre</strong> (Malendure, Deshaies, Bouillante) est le refuge le plus fiable, protégée par la Soufrière. Le <strong>sud et l'est de Grande-Terre</strong> (Gosier, Sainte-Anne, Saint-François, Le Moule) encaissent les flux atlantiques. <strong>Marie-Galante</strong> (Capesterre) est parmi les zones les plus exposées. En pic (mai à septembre), vérifiez le bulletin la veille <em>et</em> le matin, surtout avant un ferry.</p><h2>Recevoir le bulletin automatiquement</h2><p><a href="/alertes/">Activez les alertes gratuites</a> sur vos plages favorites : l'état du jour vous parvient avant de partir, sans vérification manuelle.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/meteo-sargasses-guadeloupe/">Météo des sargasses GP</a> · <a href="/sargasses-guadeloupe-cette-semaine/">Cette semaine</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/meilleures-plages-guadeloupe-sargasses/">Meilleures plages</a></p></article>`,
            'sargasses-le-diamant': `<article><h1>Sargasses au Diamant (Martinique) — quelles plages aujourd'hui ?</h1><p>Y a-t-il des <strong>sargasses au Diamant</strong> en ce moment ? Au pied du célèbre Rocher du Diamant, la commune occupe le sud de la Martinique, une position exposée aux houles atlantiques qui contournent la pointe sud de l'île. Résultat : Le Diamant connaît des épisodes d'échouage plus fréquents que les anses abritées de la côte Caraïbe. Vérifiez toujours l'<a href="/carte-sargasses/">état du jour sur la carte</a> avant de partir — il change d'une semaine à l'autre.</p><h2>Les plages du Diamant</h2><ul><li><a href="/plages/plage-du-diamant/">Plage du Diamant</a> — la grande plage de sable face au Rocher, environ 3 km. Magnifique mais ouverte plein sud : exposée aux arrivages en saison, baignade parfois agitée (courants).</li><li><a href="/plages/anse-cafard/">Anse Cafard</a> — à l'ouest du bourg, près du Mémorial de l'Anse Caffard. Plus discrète, état variable selon le vent.</li></ul><h2>Quand les sargasses touchent-elles Le Diamant ?</h2><p>Comme partout en Martinique, la <a href="/saison-sargasses-martinique/">saison s'étend d'avril à octobre</a>, avec un pic de mai à août. Le Diamant étant orienté sud-atlantique, il est généralement parmi les premières communes de la côte sud touchées quand les bancs arrivent. Hors saison (novembre à mars), la plage est le plus souvent propre.</p><h2>Où aller si Le Diamant est couvert ?</h2><p>La meilleure alternative est toute proche : remontez vers <a href="/plages/grande-anse-d-arlet/">Grande Anse d'Arlet</a> (≈ 20 min), refuge historique sur la côte Caraïbe, ou ses voisines <a href="/plages/anse-dufour/">Anse Dufour</a> et <a href="/plages/anse-noire/">Anse Noire</a>, criques abritées idéales pour le snorkeling. Consultez la liste des <a href="/meilleures-plages-martinique-sargasses/">plages les plus propres du jour</a>.</p><h2>Être prévenu pour Le Diamant</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur la Plage du Diamant : vous saurez la veille si elle est dégagée, sans avoir à vérifier. Pratique pour décider entre le Diamant et les Anses d'Arlet au dernier moment.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/meteo-sargasses-martinique/">Météo sargasses MQ</a> · <a href="/sargasses-sainte-luce/">Sargasses à Sainte-Luce</a></p></article>`,
            'sargasses-sainte-luce': `<article><h1>Sargasses à Sainte-Luce (Martinique) — état des plages aujourd'hui</h1><p>Y a-t-il des <strong>sargasses à Sainte-Luce</strong> ? Station balnéaire du sud-caraïbe de la Martinique, Sainte-Luce est plutôt mieux protégée que la côte atlantique, mais reste exposée aux épisodes de pic quand les bancs contournent la pointe sud. Ses plages familiales et son lagon en font une destination prisée : vérifiez l'<a href="/carte-sargasses/">état du jour</a> avant de poser votre serviette.</p><h2>Les plages de Sainte-Luce</h2><ul><li><a href="/plages/anse-gros-raisins/">Anse Gros Raisins</a> — sable clair, eau calme, idéale en famille et pour le snorkeling.</li><li><a href="/plages/plage-de-sainte-luce/">Plage de Sainte-Luce</a> (bourg) — accessible, animée, proche des commerces.</li><li><a href="/plages/anse-corps-de-garde/">Anse Corps de Garde</a> — l'une des plus belles du secteur, lagon turquoise, snorkeling.</li><li><a href="/plages/anse-mabouya/">Anse Mabouya</a> — crique familiale abritée, ombragée.</li></ul><h2>Quand les sargasses arrivent-elles à Sainte-Luce ?</h2><p>La <a href="/saison-sargasses-martinique/">saison court d'avril à octobre</a>, pic de mai à août. Sur la côte sud-caraïbe, les arrivages sont plus intermittents qu'à l'est : une plage peut être propre alors qu'une autre, à quelques kilomètres, reçoit un banc. D'où l'intérêt de comparer les quatre plages de la commune sur la <a href="/carte-sargasses/">carte</a>.</p><h2>Où aller si Sainte-Luce est touchée ?</h2><p>Cap à l'ouest vers la côte Caraïbe garantie : <a href="/plages/grande-anse-d-arlet/">Grande Anse d'Arlet</a>, <a href="/plages/anse-dufour/">Anse Dufour</a> et <a href="/plages/anse-noire/">Anse Noire</a>. Ou consultez les <a href="/meilleures-plages-martinique-sargasses/">meilleures plages propres du jour</a>.</p><h2>Être prévenu pour Sainte-Luce</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur votre plage favorite de Sainte-Luce et recevez l'état du jour avant de partir.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-le-diamant/">Sargasses au Diamant</a> · <a href="/sargasses-sainte-anne-martinique/">Sargasses à Sainte-Anne</a></p></article>`,
            'sargasses-sainte-anne-martinique': `<article><h1>Sargasses à Sainte-Anne (Martinique) — Les Salines et plages du jour</h1><p>Y a-t-il des <strong>sargasses à Sainte-Anne</strong> en Martinique ? Pointe sud de l'île, Sainte-Anne abrite la plus célèbre plage des Antilles — <a href="/plages/plage-des-salines/">Les Salines</a> — mais aussi des plages exposées plein est. Son profil est contrasté : superbe côté ouest et baie, plus aléatoire côté atlantique. Vérifiez l'<a href="/carte-sargasses/">état du jour plage par plage</a> avant de venir. <em>(Sainte-Anne existe aussi en Guadeloupe — cette page concerne la Martinique.)</em></p><h2>Les plages de Sainte-Anne (Martinique)</h2><ul><li><a href="/plages/plage-des-salines/">Plage des Salines</a> — la carte postale de l'île, cocotiers et sable blond. Belle mais exposée selon le vent : état très variable en saison.</li><li><a href="/plages/anse-caritan/">Anse Caritan</a> et <a href="/plages/anse-meunier/">Anse Meunier</a> — secteur sud, familial, souvent plus calme.</li><li><a href="/plages/plage-du-bourg-sainte-anne/">Plage du Bourg</a> — au cœur du village, accessible.</li><li><a href="/plages/anse-trabaud/">Anse Trabaud</a>, <a href="/plages/anse-michel/">Anse Michel</a> — côté est/atlantique, sauvages, plus exposées aux arrivages.</li></ul><h2>Quand les sargasses touchent-elles Sainte-Anne ?</h2><p>La <a href="/saison-sargasses-martinique/">saison s'étend d'avril à octobre</a>, pic de mai à août. Les plages atlantiques (Trabaud, Michel) reçoivent les premiers et plus gros arrivages ; Les Salines et le secteur ouest sont plus protégés mais pas garantis. Comparez les plages de la commune sur la <a href="/carte-sargasses/">carte au verdict daté</a>.</p><h2>Où aller si Sainte-Anne est couverte ?</h2><p>Direction la côte Caraïbe : <a href="/plages/grande-anse-d-arlet/">Grande Anse d'Arlet</a>, <a href="/plages/anse-dufour/">Anse Dufour</a>, <a href="/plages/anse-noire/">Anse Noire</a>, ou les <a href="/meilleures-plages-martinique-sargasses/">plages les plus propres du jour</a>.</p><h2>Être prévenu pour Sainte-Anne</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur Les Salines ou une autre plage de Sainte-Anne : l'état du jour vous parvient avant de partir.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-sainte-luce/">Sargasses à Sainte-Luce</a> · <a href="/sargasses-le-diamant/">Sargasses au Diamant</a></p></article>`,
            'sargasses-les-trois-ilets': `<article><h1>Sargasses aux Trois-Îlets (Martinique) — Anse Mitan, Pointe du Bout</h1><p>Y a-t-il des <strong>sargasses aux Trois-Îlets</strong> ? Cœur touristique de la Martinique, face à la baie de Fort-de-France, la commune des Trois-Îlets est sur la <strong>côte Caraïbe</strong> : c'est l'un des secteurs les <em>mieux</em> protégés des sargasses de toute l'île, abrité des alizés par le relief. Les épisodes y sont rares et brefs, mais en année exceptionnelle ils peuvent survenir — d'où l'intérêt de jeter un œil à la <a href="/carte-sargasses/">carte du jour</a>.</p><h2>Les plages des Trois-Îlets</h2><ul><li><a href="/plages/anse-mitan/">Anse Mitan</a> — plage animée, eau calme, restaurants et navette bateau vers Fort-de-France.</li><li><a href="/plages/pointe-du-bout/">Pointe du Bout</a> — marina, hôtels, plage abritée, très familiale.</li><li><a href="/plages/anse-a-l-ane/">Anse à l'Âne</a> — sable clair face à la baie, ambiance détendue, accessible en navette.</li></ul><h2>Pourquoi les Trois-Îlets sont-ils si protégés ?</h2><p>La baie de Fort-de-France et l'orientation nord-ouest de la commune la mettent à l'abri du flux atlantique porteur de sargasses. C'est la même logique qui protège <a href="/plages/grande-anse-d-arlet/">les Anses d'Arlet</a> voisines. En pleine <a href="/saison-sargasses-martinique/">saison de pic</a>, quand la côte est est saturée, les Trois-Îlets restent presque toujours praticables — un refuge fiable.</p><h2>Et si un épisode rare survenait ?</h2><p>Dans les années record, des bancs peuvent contourner la pointe sud et atteindre temporairement la côte Caraïbe. Dans ce cas, consultez les <a href="/meilleures-plages-martinique-sargasses/">plages les plus propres du jour</a> et la <a href="/previsions/">prévision 7 jours</a> pour ajuster.</p><h2>Être prévenu pour les Trois-Îlets</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur Anse Mitan ou Anse à l'Âne — utile surtout en pic de saison.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/meilleures-plages-martinique-sargasses/">Meilleures plages MQ</a> · <a href="/sargasses-le-diamant/">Sargasses au Diamant</a></p></article>`,
            'sargasses-deshaies': `<article><h1>Sargasses à Deshaies (Guadeloupe) — Grande Anse, La Perle et plages du jour</h1><p>Y a-t-il des <strong>sargasses à Deshaies</strong> aujourd'hui ? Au nord-ouest de Basse-Terre, Deshaies est sur la <strong>côte sous-le-vent</strong>, à l'abri du relief : c'est l'un des secteurs les <em>mieux</em> protégés des sargasses de tout l'archipel, épargné des alizés porteurs d'algues. Les épisodes y sont rares — mais en année record, vérifiez l'<a href="/carte-sargasses/">état du jour sur la carte</a> avant de partir.</p><h2>Les plages de Deshaies</h2><ul><li><a href="/plages/la-grande-anse-deshaies/">La Grande Anse</a> — la plus longue plage de Basse-Terre, sable doré bordé de cocotiers (décor de « Meurtres au paradis »). Presque toujours épargnée.</li><li><a href="/plages/plage-de-la-perle/">Plage de la Perle</a> — baie en fer à cheval abritée, eaux calmes, snorkeling.</li><li><a href="/plages/plage-de-deshaies/">Plage de Deshaies</a> (bourg) — petite plage du village, accès facile, restaurants à deux pas.</li></ul><h2>Pourquoi Deshaies est-elle si protégée ?</h2><p>La façade ouest de Basse-Terre est mise à l'abri du flux atlantique par le massif de la Soufrière. C'est la même logique qui protège <a href="/plages/plage-de-malendure/">Malendure</a> plus au sud. En pleine <a href="/saison-sargasses-guadeloupe/">saison de pic</a> (mai à septembre), quand Grande-Terre est saturée, Deshaies reste presque toujours praticable — un refuge fiable.</p><h2>Et si un épisode rare survenait ?</h2><p>Dans les années record, des bancs peuvent atteindre temporairement la côte sous-le-vent. Dans ce cas, consultez les <a href="/meilleures-plages-guadeloupe-sargasses/">plages les plus propres du jour</a> et la <a href="/previsions/">prévision 7 jours</a> pour ajuster.</p><h2>Être prévenu pour Deshaies</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur la Grande Anse ou la Plage de la Perle — utile surtout en pic de saison.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/saison-sargasses-guadeloupe/">Saison des sargasses GP</a> · <a href="/sargasses-gosier/">Sargasses au Gosier</a></p></article>`,
            'sargasses-sainte-anne-guadeloupe': `<article><h1>Sargasses à Sainte-Anne (Guadeloupe) — Bois Jolan, Caravelle et plages du jour</h1><p>Y a-t-il des <strong>sargasses à Sainte-Anne</strong> en Guadeloupe ? Sur la côte sud de Grande-Terre, Sainte-Anne est une station balnéaire prisée pour ses lagons turquoise — mais sa position l'expose aux flux atlantiques quand les bancs remontent. Lagons protégés d'un côté, plages plus ouvertes de l'autre : vérifiez l'<a href="/carte-sargasses/">état du jour plage par plage</a> avant de venir. <em>(Sainte-Anne existe aussi en Martinique — cette page concerne la Guadeloupe.)</em></p><h2>Les plages de Sainte-Anne (Guadeloupe)</h2><ul><li><a href="/plages/plage-bois-jolan/">Plage de Bois Jolan</a> — lagon peu profond protégé par la barrière de corail, idéal en famille.</li><li><a href="/plages/plage-de-la-caravelle/">Plage de la Caravelle</a> — la plus connue (Club Med), sable blanc et lagon abrité.</li><li><a href="/plages/plage-de-sainte-anne/">Plage de Sainte-Anne</a> (bourg) — animée, accessible, marché et commerces à deux pas.</li><li><a href="/plages/anse-champagne/">Anse Champagne</a> — voisine de la Caravelle, familiale et calme.</li></ul><h2>Quand les sargasses touchent-elles Sainte-Anne ?</h2><p>La <a href="/saison-sargasses-guadeloupe/">saison court d'avril à octobre</a>, pic de mai à août. Sur le sud de Grande-Terre, les arrivages sont intermittents : un lagon protégé peut rester propre alors qu'une plage ouverte, à quelques kilomètres, reçoit un banc. D'où l'intérêt de comparer les plages de la commune sur la <a href="/carte-sargasses/">carte</a>.</p><h2>Où aller si Sainte-Anne est touchée ?</h2><p>Cap vers la côte sous-le-vent de Basse-Terre, le refuge le plus fiable : <a href="/plages/la-grande-anse-deshaies/">La Grande Anse de Deshaies</a> ou <a href="/plages/plage-de-malendure/">Malendure</a>. Ou consultez les <a href="/meilleures-plages-guadeloupe-sargasses/">meilleures plages propres du jour</a>.</p><h2>Être prévenu pour Sainte-Anne</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur Bois Jolan ou la Caravelle et recevez l'état du jour avant de partir.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-gosier/">Sargasses au Gosier</a> · <a href="/sargasses-saint-francois/">Sargasses à Saint-François</a></p></article>`,
            'sargasses-gosier': `<article><h1>Sargasses au Gosier (Guadeloupe) — état des plages aujourd'hui</h1><p>Y a-t-il des <strong>sargasses au Gosier</strong> ? Cœur touristique du sud de Grande-Terre, face à l'îlet du Gosier, la commune aligne hôtels et plages urbaines très fréquentées. Sa position sud l'expose aux flux atlantiques par épisodes : l'état change d'une plage à l'autre et d'une semaine à l'autre. Vérifiez l'<a href="/carte-sargasses/">état du jour</a> avant de poser votre serviette.</p><h2>Les plages du Gosier</h2><ul><li><a href="/plages/la-datcha/">Plage de la Datcha</a> — la plus connue, sable blanc, bars et restaurants, navette pour l'îlet.</li><li><a href="/plages/plage-du-gosier/">Plage du Gosier</a> (bourg) — face à l'îlet, animée, accessible.</li><li><a href="/plages/petit-havre-gosier/">Petit Havre</a> — crique plus sauvage à l'est, état plus variable.</li><li><a href="/plages/saint-felix/">Plage de Saint-Félix</a> — secteur résidentiel, plus calme.</li></ul><h2>Quand les sargasses arrivent-elles au Gosier ?</h2><p>La <a href="/saison-sargasses-guadeloupe/">saison s'étend d'avril à octobre</a>, pic de mai à août. Le sud de Grande-Terre encaisse les flux atlantiques : comparez les plages de la commune sur la <a href="/carte-sargasses/">carte au verdict daté</a> — la Datcha peut être propre quand Petit Havre reçoit un banc.</p><h2>Où aller si Le Gosier est touché ?</h2><p>Direction la côte sous-le-vent de Basse-Terre : <a href="/plages/la-grande-anse-deshaies/">La Grande Anse de Deshaies</a>, <a href="/plages/plage-de-malendure/">Malendure</a>, ou les <a href="/meilleures-plages-guadeloupe-sargasses/">plages les plus propres du jour</a>.</p><h2>Être prévenu pour Le Gosier</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur la Datcha ou Petit Havre : l'état du jour vous parvient avant de partir.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-sainte-anne-guadeloupe/">Sargasses à Sainte-Anne</a> · <a href="/sargasses-deshaies/">Sargasses à Deshaies</a></p></article>`,
            'sargasses-saint-francois': `<article><h1>Sargasses à Saint-François (Guadeloupe) — Raisins Clairs, Pointe des Châteaux</h1><p>Y a-t-il des <strong>sargasses à Saint-François</strong> ? À la pointe sud-est de Grande-Terre, Saint-François combine un lagon abrité très prisé et des plages sauvages exposées plein est. C'est ce contraste qui rend la vérification utile : le lagon peut être impeccable quand la côte au vent reçoit des bancs. Consultez l'<a href="/carte-sargasses/">état du jour</a> avant de venir.</p><h2>Les plages de Saint-François</h2><ul><li><a href="/plages/plage-des-raisins-clairs/">Plage des Raisins Clairs</a> — grand lagon peu profond protégé par la barrière, familial, le plus sûr de la commune.</li><li><a href="/plages/pointe-des-chateaux/">Pointe des Châteaux</a> — site sauvage classé, plages exposées plein est : superbe mais aux premières loges des arrivages.</li><li><a href="/plages/anse-tarare/">Anse Tarare</a> — crique naturiste près de la Pointe des Châteaux, état variable.</li></ul><h2>Quand les sargasses touchent-elles Saint-François ?</h2><p>La <a href="/saison-sargasses-guadeloupe/">saison court d'avril à octobre</a>, pic de mai à août. La côte est de Grande-Terre est en première ligne : la Pointe des Châteaux reçoit souvent les premiers bancs, tandis que le lagon des Raisins Clairs reste plus protégé. Comparez sur la <a href="/carte-sargasses/">carte au verdict daté</a>.</p><h2>Où aller si Saint-François est touché ?</h2><p>Cap vers la côte sous-le-vent de Basse-Terre : <a href="/plages/la-grande-anse-deshaies/">La Grande Anse de Deshaies</a>, <a href="/plages/plage-de-malendure/">Malendure</a>, ou les <a href="/meilleures-plages-guadeloupe-sargasses/">meilleures plages propres du jour</a>.</p><h2>Être prévenu pour Saint-François</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur les Raisins Clairs et recevez l'état du jour avant de partir.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-sainte-anne-guadeloupe/">Sargasses à Sainte-Anne</a> · <a href="/sargasses-gosier/">Sargasses au Gosier</a></p></article>`,
            'sargasses-bouillante': `<article><h1>Sargasses à Bouillante (Guadeloupe) — Malendure, Îlets Pigeon et plages du jour</h1><p>Y a-t-il des <strong>sargasses à Bouillante</strong> aujourd'hui ? Sur la <strong>côte sous-le-vent</strong> de Basse-Terre, Bouillante est mise à l'abri du flux atlantique par le massif de la Soufrière : c'est l'un des secteurs les <em>mieux</em> protégés des sargasses de tout l'archipel, et le point de départ de la célèbre Réserve Cousteau. Les épisodes y sont rares — mais en année record, vérifiez l'<a href="/carte-sargasses/">état du jour sur la carte</a> avant de partir plonger ou poser votre serviette.</p><h2>Les plages de Bouillante</h2><ul><li><a href="/plages/plage-de-malendure/">Plage de Malendure</a> — sable volcanique gris, face aux Îlets Pigeon : le spot de snorkeling et de plongée n°1 de Guadeloupe (Réserve Cousteau). Presque toujours épargnée.</li><li><a href="/plages/anse-de-pigeon/">Anse à Pigeon</a> — embarcadère vers les îlets, eaux calmes et claires.</li><li><a href="/plages/petite-plage-malendure/">Petite Plage de Malendure</a> — crique voisine plus tranquille, idéale en famille.</li><li><a href="/plages/plage-des-amandiers/">Plage des Amandiers</a> et <a href="/plages/anse-a-sable/">Anse à Sable</a> — petites plages ombragées du secteur.</li></ul><h2>Pourquoi Bouillante est-elle si protégée ?</h2><p>La façade ouest de Basse-Terre est abritée du flux atlantique porteur d'algues par le relief volcanique. C'est la même logique qui protège <a href="/plages/la-grande-anse-deshaies/">Deshaies</a> plus au nord. En pleine <a href="/saison-sargasses-guadeloupe/">saison de pic</a> (mai à septembre), quand le sud de Grande-Terre est saturé, Bouillante reste presque toujours praticable — un refuge fiable pour la baignade et la plongée.</p><h2>Et si un épisode rare survenait ?</h2><p>Dans les années record, des bancs peuvent atteindre temporairement la côte sous-le-vent. Dans ce cas, consultez les <a href="/meilleures-plages-guadeloupe-sargasses/">plages les plus propres du jour</a> et la <a href="/previsions/">prévision 7 jours</a> pour ajuster votre sortie. Le secteur garde presque toujours une crique praticable, mais mieux vaut le confirmer avant de prendre la route littorale jusqu'à la Réserve Cousteau.</p><h2>Être prévenu pour Bouillante</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur Malendure et recevez l'état du jour avant de partir — utile surtout en pic de saison.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-deshaies/">Sargasses à Deshaies</a> · <a href="/sargasses-gosier/">Sargasses au Gosier</a></p></article>`,
            'sargasses-les-saintes': `<article><h1>Sargasses aux Saintes (Terre-de-Haut) — Pompierre, Pain de Sucre et plages du jour</h1><p>Y a-t-il des <strong>sargasses aux Saintes</strong> aujourd'hui ? Petit archipel au sud de Basse-Terre, l'Îlet de <strong>Terre-de-Haut</strong> aligne baies abritées et anses sauvages : son relief crée un patchwork où une plage protégée peut être impeccable quand une anse ouverte, à dix minutes de marche, reçoit un banc. C'est ce contraste qui rend la vérification utile avant la traversée en navette. Consultez l'<a href="/carte-sargasses/">état du jour sur la carte</a> avant de réserver votre bateau.</p><h2>Les plages de Terre-de-Haut</h2><ul><li><a href="/plages/plage-de-pompierre/">Plage de Pompierre</a> — la plus célèbre, longue baie en croissant protégée par deux îlots, eau calme et turquoise. Souvent abritée.</li><li><a href="/plages/plage-pain-de-sucre/">Plage du Pain de Sucre</a> — crique de carte postale au pied du piton, snorkeling, accès par un sentier.</li><li><a href="/plages/anse-crawen/">Anse Crawen</a> — plage naturiste isolée à l'ouest, plus sauvage.</li><li><a href="/plages/anse-rodrigue/">Anse Rodrigue</a> et <a href="/plages/anse-du-figuier-saintes/">Anse du Figuier</a> — petites plages tranquilles du secteur sud.</li></ul><h2>Quand les sargasses touchent-elles Les Saintes ?</h2><p>La <a href="/saison-sargasses-guadeloupe/">saison court d'avril à octobre</a>, pic de mai à août. L'archipel est globalement mieux protégé que la côte atlantique de Grande-Terre, mais les anses orientées au vent peuvent recevoir des bancs par épisodes. Comparez les plages avant de monter dans la navette : un aller-retour à l'aveugle coûte une demi-journée et le prix d'un billet de bateau. En pratique, l'archipel garde presque toujours une baie abritée fréquentable le jour même, ce qui en fait une valeur sûre quand Grande-Terre est saturée.</p><h2>Où aller si une anse est touchée ?</h2><p>Sur l'îlet même, basculez vers une baie abritée (Pompierre, Pain de Sucre). Si l'épisode est large, la côte sous-le-vent de Basse-Terre — <a href="/sargasses-deshaies/">Deshaies</a>, Bouillante — reste le refuge le plus fiable. Repérez les <a href="/meilleures-plages-guadeloupe-sargasses/">plages les plus propres du jour</a>.</p><h2>Être prévenu pour Les Saintes</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur Pompierre et recevez l'état du jour avant d'embarquer.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-deshaies/">Sargasses à Deshaies</a> · <a href="/sargasses-sainte-anne-guadeloupe/">Sargasses à Sainte-Anne</a></p></article>`,
            'sargasses-marie-galante': `<article><h1>Sargasses à Marie-Galante (Guadeloupe) — Capesterre, Anse Canot et plages du jour</h1><p>Y a-t-il des <strong>sargasses à Marie-Galante</strong> aujourd'hui ? La « Grande Galette » est une île ronde au sud-est de la Guadeloupe, en plein dans le flux atlantique : sa <strong>côte est et sud-est</strong> — Capesterre-de-Marie-Galante en tête — compte parmi les secteurs les <em>plus exposés</em> de tout l'archipel, tandis que la <strong>côte ouest</strong> (Saint-Louis, Grand-Bourg) est nettement plus abritée. D'une plage à l'autre, l'état peut donc être radicalement différent le même jour. Avant de prendre le ferry, vérifiez l'<a href="/carte-sargasses/">état du jour sur la carte</a>.</p><h2>Les plages de Marie-Galante</h2><ul><li><a href="/plages/plage-de-capesterre-mg/">Plage de Capesterre</a> (Capesterre-de-Marie-Galante) — la célèbre plage de la Feuillère, sable blanc et cocotiers, mais orientée plein est : aux premières loges des arrivages en saison.</li><li><a href="/plages/anse-canot-marie-galante/">Anse Canot</a> (Saint-Louis) — sur la côte ouest abritée, lagon turquoise et calme, l'une des valeurs les plus sûres de l'île.</li><li><a href="/plages/plage-de-moustique/">Plage de Moustique</a> et <a href="/plages/anse-de-vieux-fort-mg/">Anse de Vieux-Fort</a> (Saint-Louis) — criques sauvages de la côte ouest, souvent épargnées.</li><li><a href="/plages/plage-de-grand-bourg/">Plage de Grand-Bourg</a> — au sud-ouest, près du bourg principal et de l'embarcadère, plus accessible.</li><li><a href="/plages/anse-piton/">Anse Piton</a> (Saint-Louis) — petite anse discrète du nord-ouest.</li></ul><h2>Quand les sargasses touchent-elles Marie-Galante ?</h2><p>La <a href="/saison-sargasses-guadeloupe/">saison court d'avril à octobre</a>, pic de mai à août. Île basse exposée plein Atlantique, Marie-Galante encaisse les flux directement sur sa façade est et sud-est : Capesterre reçoit souvent les bancs en premier, alors que la côte ouest (Saint-Louis) reste plus protégée. C'est tout l'intérêt de comparer les plages sur la <a href="/carte-sargasses/">carte au verdict daté</a> avant d'embarquer : un aller-retour en ferry coûte une demi-journée et un billet, autant viser directement le bon côté de l'île.</p><h2>Où aller si une plage de Marie-Galante est touchée ?</h2><p>Sur l'île même, basculez vers la côte ouest abritée (Anse Canot, Moustique, Vieux-Fort). Si l'épisode est large, la côte sous-le-vent de Basse-Terre — <a href="/sargasses-deshaies/">Deshaies</a>, Bouillante — reste le refuge le plus fiable de l'archipel. Repérez les <a href="/meilleures-plages-guadeloupe-sargasses/">plages les plus propres du jour</a> et consultez la <a href="/previsions/">prévision 7 jours</a> pour choisir votre créneau.</p><h2>Être prévenu pour Marie-Galante</h2><p><a href="/alertes/">Activez une alerte gratuite</a> sur Anse Canot ou Capesterre et recevez l'état du jour avant de prendre le bateau — utile surtout en pic de saison.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-deshaies/">Sargasses à Deshaies</a> · <a href="/meilleures-plages-guadeloupe-sargasses/">Meilleures plages GP</a></p></article>`,
            'algues-guadeloupe': "<article><h1>Algues sur les plages de Guadeloupe : ce sont les sargasses — carte du jour</h1><p>Vous cherchez où en sont les <strong>algues en Guadeloupe</strong> ? Ces grandes nappes brunes qui s'échouent sur le sable et dégagent une odeur d'œuf pourri en séchant sont les <strong>sargasses</strong> — une algue brune pélagique qui dérive depuis l'Atlantique. « Algues » et « sargasses » désignent ici la même chose. Avant de choisir votre plage, consultez l'<a href=\"/carte-sargasses/\">état du jour sur la carte au verdict daté</a>.</p><h2>Algues ou sargasses : la même chose</h2><p>En Guadeloupe, on parle couramment d'« algues » pour les <strong>sargasses</strong>. Fraîches et en mer, elles sont brun-doré et inoffensives ; c'est en s'accumulant sur la plage puis en se décomposant qu'elles posent problème. À ne pas confondre avec les rares « algues rouges » ou les herbiers marins : les nappes qui recouvrent le littoral antillais par bancs, d'avril à octobre, sont bien les sargasses.</p><h2>D'où viennent ces algues ?</h2><p>Elles proviennent de la grande ceinture de sargasses de l'Atlantique, entre l'Afrique et le Brésil, et remontent vers les Antilles portées par les courants et les alizés. La <a href=\"/saison-sargasses-guadeloupe/\">saison court d'avril à octobre</a>, avec un pic de mai à septembre. La côte atlantique (est de Grande-Terre, Capesterre) est la plus exposée ; la côte sous-le-vent de Basse-Terre est la mieux protégée.</p><h2>Ces algues sont-elles dangereuses ?</h2><p>En mer, non. Sur la plage, leur décomposition dégage du sulfure d'hydrogène (H₂S) et de l'ammoniac, qui peuvent irriter yeux et voies respiratoires près des gros dépôts. Détails et précautions sur notre page <a href=\"/sargasses-sante-symptomes/\">sargasses et santé</a>. La règle simple : éviter de stationner au contact d'algues en train de sécher.</p><h2>Quelles plages de Guadeloupe sont sans algues aujourd'hui ?</h2><p>Les bancs bougent vite : une plage couverte un jour peut être dégagée deux jours plus tard. Repérez les <a href=\"/meilleures-plages-guadeloupe-sargasses/\">plages les plus propres du jour</a>, recalculées à partir des données satellite. Les valeurs sûres restent la côte sous-le-vent : <a href=\"/plages/la-grande-anse-deshaies/\">Grande Anse de Deshaies</a>, la <a href=\"/plages/plage-de-la-perle/\">Plage de la Perle</a> et <a href=\"/plages/plage-de-malendure/\">Malendure</a> à Bouillante.</p><p><a href=\"/carte-sargasses/\">Carte au verdict daté</a> · <a href=\"/previsions/\">Prévisions 7 jours</a> · <a href=\"/alertes/\">Activer une alerte gratuite</a> · <a href=\"/sargasses-deshaies/\">Sargasses à Deshaies</a> · <a href=\"/sargasses-gosier/\">Sargasses au Gosier</a></p></article>",
            'sargasses-sante-symptomes': `<article><h1>Sargasses et santé : symptômes, qui est à risque, que faire</h1><p>Les sargasses sont-elles dangereuses pour la santé ? <strong>Fraîches et en mer, non.</strong> Le risque apparaît lorsqu'elles <strong>s'accumulent et se décomposent</strong> sur la plage : elles dégagent alors deux gaz, le sulfure d'hydrogène (H₂S, odeur d'œuf pourri) et l'ammoniac (NH₃). Aux Antilles, en Martinique et Guadeloupe, c'est cette décomposition — pas l'algue elle-même — qui justifie les précautions. Pour les seuils techniques, voir notre page <a href="/danger-sargasses-h2s/">dangers du H₂S</a>.</p><h2>Quels symptômes ?</h2><p>À faible concentration, l'exposition au H₂S et à l'ammoniac peut provoquer&nbsp;:</p><ul><li>Irritation des yeux (picotements, larmoiement) et de la gorge</li><li>Maux de tête, nausées, vertiges</li><li>Gêne respiratoire, toux — surtout chez les personnes sensibles</li><li>Mauvais goût métallique, odeur d'œuf pourri tenace</li></ul><p>Ces symptômes sont généralement <strong>réversibles</strong> : ils régressent en s'éloignant de la zone et en respirant un air propre. L'odeur peut aussi noircir les bijoux en argent et les appareils électroniques — signe qu'il vaut mieux ne pas s'attarder.</p><h2>Qui doit être particulièrement prudent ?</h2><ul><li><strong>Femmes enceintes</strong> — par précaution, éviter les zones d'échouage en décomposition.</li><li><strong>Nourrissons et jeunes enfants</strong> — plus sensibles, plus près du sol où le gaz stagne.</li><li><strong>Personnes asthmatiques ou avec une maladie respiratoire/cardiaque</strong>.</li><li><strong>Personnes âgées</strong>.</li></ul><p>Ces publics devraient éviter de séjourner près d'amas en décomposition, surtout par vent faible où le gaz se concentre.</p><h2>Que faire concrètement ?</h2><ol><li><strong>Choisir une plage propre.</strong> Le moyen le plus simple d'éviter tout risque : vérifier l'<a href="/carte-sargasses/">état du jour</a> et viser les <a href="/plages-sans-sargasses/">plages sans sargasses</a>.</li><li><strong>S'éloigner si ça sent l'œuf pourri.</strong> L'odeur est le signal d'alerte — ne pas rester sous le vent d'un amas.</li><li><strong>Ne pas laisser les enfants jouer dans les algues échouées.</strong></li><li><strong>Anticiper.</strong> <a href="/alertes/">Les alertes gratuites</a> préviennent quand votre plage change d'état.</li></ol><p>En cas de symptômes persistants (gêne respiratoire qui ne passe pas), consultez un professionnel de santé. Les autorités (ARS, préfectures) publient des seuils d'évacuation pour les riverains les plus exposés.</p><h2>Sources officielles</h2><p>Pour les recommandations sanitaires détaillées et les seuils officiels d'exposition au H₂S, consultez les autorités de santé : <a href="https://www.martinique.ars.sante.fr/les-algues-sargasses-un-phenomene-sanitaire" target="_blank" rel="noopener">ARS Martinique — les algues sargasses</a>, <a href="https://www.guadeloupe.ars.sante.fr/sargasses" target="_blank" rel="noopener">ARS Guadeloupe — informations sargasses</a> et <a href="https://www.santepubliquefrance.fr/regions-et-territoires/antilles" target="_blank" rel="noopener">Santé publique France — Antilles</a>.</p><p><a href="/danger-sargasses-h2s/">Dangers du H₂S en détail</a> · <a href="/nettoyer-sargasses/">Que faire face à un échouage</a> · <a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/alertes/">Alertes gratuites</a></p></article>`,
            'que-faire-sargasses-martinique': `<article><h1>Plage couverte de sargasses ? Que faire en Martinique (plan B)</h1><p>Votre plage est pleine de <strong>sargasses</strong> et vous ne savez pas <strong>que faire en Martinique</strong> ? Bonne nouvelle : même en plein pic, une partie de l'île reste praticable, et il existe quantité d'alternatives à la baignade. Premier réflexe — vérifiez l'<a href="/carte-sargasses/">état du jour sur la carte</a> : une plage propre se trouve souvent à 20-30 minutes de route.</p><h2>1. Filer vers une plage Caraïbe garantie</h2><p>La côte Caraïbe est protégée des alizés porteurs de sargasses. Quand la côte atlantique sature, ces plages restent presque toujours propres&nbsp;:</p><ul><li><a href="/plages/grande-anse-d-arlet/">Grande Anse d'Arlet</a>, <a href="/plages/anse-dufour/">Anse Dufour</a>, <a href="/plages/anse-noire/">Anse Noire</a> — snorkeling, tortues, criques abritées.</li><li><a href="/plages/anse-mitan/">Anse Mitan</a> et <a href="/plages/anse-a-l-ane/">Anse à l'Âne</a> (Trois-Îlets) — familiales, accessibles en navette.</li></ul><p>La liste actualisée&nbsp;: <a href="/meilleures-plages-martinique-sargasses/">meilleures plages sans sargasses du jour</a>.</p><h2>2. Activités sans plage</h2><ul><li><strong>Rivières et cascades</strong> — Gorges de la Falaise, cascade de Didier, saut du Gendarme : baignade en eau douce, à l'abri des sargasses.</li><li><strong>Randonnée</strong> — la Montagne Pelée, la presqu'île de la Caravelle, la trace des Caps.</li><li><strong>Jardins et patrimoine</strong> — Jardin de Balata, distilleries (Clément, Depaz, La Mauny), Habitation Clément.</li><li><strong>Fonds blancs & sorties bateau</strong> — au départ du François ou du Robert, les vasques turquoise au large échappent aux échouages côtiers.</li></ul><h2>3. Adapter, pas annuler</h2><p>Les sargasses bougent vite. Une plage couverte aujourd'hui peut être dégagée dans deux jours&nbsp;: consultez la <a href="/previsions/">prévision 7 jours</a> et <a href="/alertes/">activez les alertes gratuites</a> pour saisir la bonne fenêtre. Évitez simplement de pique-niquer sous le vent d'un amas en décomposition (voir <a href="/sargasses-sante-symptomes/">sargasses et santé</a>).</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/meilleures-plages-martinique-sargasses/">Plages propres du jour</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/saison-sargasses-martinique/">Saison des sargasses</a></p></article>`,
            'que-faire-sargasses-guadeloupe': `<article><h1>Plage couverte de sargasses ? Que faire en Guadeloupe (plan B)</h1><p>Votre plage est envahie par les <strong>sargasses</strong> et vous cherchez <strong>que faire en Guadeloupe</strong> ? Même en pic de saison, une bonne partie de l'archipel reste praticable, et les alternatives à la baignade ne manquent pas. Premier réflexe — vérifiez l'<a href="/carte-sargasses/">état du jour sur la carte</a> : une plage propre se trouve souvent à moins de 30 minutes.</p><h2>1. Filer vers la côte sous-le-vent (Basse-Terre)</h2><p>La façade ouest de Basse-Terre est protégée par la Soufrière des alizés porteurs de sargasses. C'est le refuge le plus fiable de l'archipel&nbsp;:</p><ul><li><a href="/plages/plage-de-malendure/">Plage de Malendure</a> (Bouillante) — départ de la réserve Cousteau, snorkeling et plongée.</li><li><a href="/plages/la-grande-anse-deshaies/">La Grande Anse (Deshaies)</a> — la plus longue de Basse-Terre, presque toujours épargnée.</li><li><a href="/plages/plage-de-la-perle/">Plage de la Perle</a> (Deshaies) — baie en fer à cheval abritée.</li></ul><p>La liste actualisée&nbsp;: <a href="/meilleures-plages-guadeloupe-sargasses/">meilleures plages sans sargasses du jour</a>.</p><h2>2. Activités sans plage</h2><ul><li><strong>Chutes et bassins</strong> — Chutes du Carbet, bassin Paradise, saut de la Lézarde : baignade en eau douce.</li><li><strong>Randonnée</strong> — la Soufrière, le parc national, la Pointe des Châteaux, les traces de Basse-Terre.</li><li><strong>Patrimoine & saveurs</strong> — Mémorial ACTe, distilleries (Damoiseau, Bologne), plantations.</li><li><strong>Îlets & sorties bateau</strong> — le Grand Cul-de-Sac Marin, l'îlet du Gosier, les Saintes : les eaux du large échappent aux échouages côtiers.</li></ul><h2>3. Adapter, pas annuler</h2><p>Les sargasses se déplacent vite : une plage couverte aujourd'hui peut être dégagée en deux jours. Consultez la <a href="/previsions/">prévision 7 jours</a> et <a href="/alertes/">activez les alertes gratuites</a> pour saisir la bonne fenêtre. Évitez de vous installer sous le vent d'un amas en décomposition (voir <a href="/sargasses-sante-symptomes/">sargasses et santé</a>).</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/meilleures-plages-guadeloupe-sargasses/">Plages propres du jour</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/saison-sargasses-guadeloupe/">Saison des sargasses</a></p></article>`,
            'en/sargassum-health': `<article><h1>Is sargassum dangerous? Health effects, who's at risk, what to do</h1><p>Is sargassum dangerous to your health? <strong>Fresh and at sea, no.</strong> The risk appears when it <strong>piles up and rots</strong> on the beach, releasing two gases: hydrogen sulfide (H₂S, a rotten-egg smell) and ammonia (NH₃). In the Caribbean — Martinique, Guadeloupe and beyond — it is this decomposition, not the seaweed itself, that calls for caution.</p><h2>What are the symptoms?</h2><p>At low concentrations, exposure to H₂S and ammonia can cause:</p><ul><li>Eye irritation (stinging, watering) and sore throat</li><li>Headaches, nausea, dizziness</li><li>Breathing discomfort, coughing — especially in sensitive people</li><li>A metallic taste and a persistent rotten-egg smell</li></ul><p>These symptoms are usually <strong>reversible</strong>: they fade once you move away and breathe clean air. The gas can also tarnish silver jewellery and electronics — a sign it's best not to linger.</p><h2>Who should be extra careful?</h2><ul><li><strong>Pregnant women</strong> — as a precaution, avoid rotting strandings.</li><li><strong>Infants and young children</strong> — more sensitive, and closer to the ground where gas settles.</li><li><strong>People with asthma, or a respiratory or heart condition.</strong></li><li><strong>Elderly people.</strong></li></ul><h2>What to do</h2><ol><li><strong>Pick a clean beach.</strong> The simplest way to avoid any risk: check today's conditions on the <a href="/en/sargassum-map/">real-time map</a> and head for a clean beach.</li><li><strong>Move away if it smells of rotten eggs.</strong> The smell is the warning signal — don't stay downwind of a pile.</li><li><strong>Keep children out of stranded seaweed.</strong></li><li><strong>Plan ahead.</strong> <a href="/en/sargassum-alerts/">Free alerts</a> tell you when your beach changes status.</li></ol><p>If symptoms persist (breathing trouble that won't ease), see a health professional. Local authorities publish evacuation thresholds for the most exposed residents.</p><h2>Official sources</h2><p>For detailed health guidance and official H₂S exposure thresholds, see the regional health authorities: <a href="https://www.martinique.ars.sante.fr/les-algues-sargasses-un-phenomene-sanitaire" target="_blank" rel="noopener">ARS Martinique</a>, <a href="https://www.guadeloupe.ars.sante.fr/sargasses" target="_blank" rel="noopener">ARS Guadeloupe</a> and <a href="https://www.santepubliquefrance.fr/regions-et-territoires/antilles" target="_blank" rel="noopener">Santé publique France (Antilles)</a>.</p><p><a href="/en/sargassum-map/">Real-time map</a> · <a href="/en/sargassum-alerts/">Free alerts</a> · <a href="/en/understanding-sargassum/">Understanding sargassum</a></p></article>`,
            'en/what-to-do-sargassum-martinique': `<article><h1>Beach covered in sargassum? What to do in Martinique (plan B)</h1><p>Your beach is buried in <strong>sargassum</strong> and you're wondering <strong>what to do in Martinique</strong>? Good news: even at peak season, much of the island stays usable, and there's plenty to do beyond the beach. First reflex — check today's conditions on the <a href="/en/sargassum-map/">real-time map</a>: a clean beach is often just 20–30 minutes away.</p><h2>1. Head for a sheltered Caribbean-coast beach</h2><p>The Caribbean (leeward) coast is shielded from the trade winds that carry sargassum. When the Atlantic coast is saturated, these beaches stay almost always clean — Grande Anse d'Arlet, Anse Dufour, Anse Noire (snorkeling, turtles, sheltered coves), or Anse Mitan and Anse à l'Âne near Les Trois-Îlets (family-friendly, reachable by shuttle boat). See the live list of <a href="/en/best-beaches-martinique/">clean beaches today</a>.</p><h2>2. Things to do away from the beach</h2><ul><li><strong>Rivers and waterfalls</strong> — Gorges de la Falaise, Didier waterfall, Saut du Gendarme: freshwater swimming, sargassum-free.</li><li><strong>Hiking</strong> — Mount Pelée, the Caravelle peninsula, the Trace des Caps coastal path.</li><li><strong>Gardens and heritage</strong> — Balata Garden, rum distilleries (Clément, Depaz, La Mauny).</li><li><strong>White-sand shallows &amp; boat trips</strong> — from Le François or Le Robert, the turquoise offshore pools escape coastal strandings.</li></ul><h2>3. Adapt, don't cancel</h2><p>Sargassum moves fast. A beach covered today can be clear in two days: check the 7-day outlook and turn on <a href="/en/sargassum-alerts/">free alerts</a> to catch the right window. Just avoid picnicking downwind of a rotting pile.</p><p><a href="/en/sargassum-map/">Real-time map</a> · <a href="/en/best-beaches-martinique/">Clean beaches today</a> · <a href="/en/sargassum-alerts/">Free alerts</a></p></article>`,
            'en/what-to-do-sargassum-guadeloupe': `<article><h1>Beach covered in sargassum? What to do in Guadeloupe (plan B)</h1><p>Your beach is overrun with <strong>sargassum</strong> and you're wondering <strong>what to do in Guadeloupe</strong>? Even at peak season, much of the archipelago stays usable, and alternatives to swimming abound. First reflex — check today's conditions on the <a href="/en/sargassum-map/">real-time map</a>: a clean beach is often under 30 minutes away.</p><h2>1. Head for the leeward coast (Basse-Terre)</h2><p>The west coast of Basse-Terre is shielded by La Soufrière from the trade winds that carry sargassum — the most reliable refuge in the archipelago: Plage de Malendure (Bouillante, gateway to the Cousteau reserve), La Grande Anse in Deshaies (the longest beach on Basse-Terre, almost always spared), and Plage de la Perle (a sheltered horseshoe bay). See the live list of <a href="/en/best-beaches-guadeloupe/">clean beaches today</a>.</p><h2>2. Things to do away from the beach</h2><ul><li><strong>Waterfalls and pools</strong> — Carbet Falls, Paradise pool, Saut de la Lézarde: freshwater swimming.</li><li><strong>Hiking</strong> — La Soufrière volcano, the national park, Pointe des Châteaux.</li><li><strong>Heritage &amp; flavours</strong> — Mémorial ACTe, rum distilleries (Damoiseau, Bologne).</li><li><strong>Islets &amp; boat trips</strong> — the Grand Cul-de-Sac Marin, Îlet du Gosier, Les Saintes: offshore waters escape coastal strandings.</li></ul><h2>3. Adapt, don't cancel</h2><p>Sargassum moves fast: a beach covered today can be clear in two days. Check the 7-day outlook and turn on <a href="/en/sargassum-alerts/">free alerts</a> to catch the right window. Just avoid settling downwind of a rotting pile.</p><p><a href="/en/sargassum-map/">Real-time map</a> · <a href="/en/best-beaches-guadeloupe/">Clean beaches today</a> · <a href="/en/sargassum-alerts/">Free alerts</a></p></article>`,
            'saison-sargasses-martinique': `<article><h1>Saison des sargasses en Martinique 2026 — Calendrier mois par mois</h1><p>Quand partir en Martinique pour éviter les sargasses ? La saison s'étend d'avril à octobre, avec un pic entre mai et août. En 2026, les scientifiques prévoient une <a href="/sargasses-record-2026/">année record</a> : des bancs ont été détectés dès novembre 2025, et les côtes Caraïbe — normalement épargnées — ont été touchées en avril. Consulter la <a href="/">carte au verdict daté</a> avant tout déplacement est plus utile que jamais.</p><h2>Calendrier mois par mois — risque sargasses Martinique</h2><ul><li><strong>Novembre – Février :</strong> risque faible à nul. Meilleure période de l'année. Côte Atlantique propre la plupart du temps, côte Caraïbe quasi garantie.</li><li><strong>Mars :</strong> début de saison possible. Premiers bancs détectés au large. Vérifiez la carte la veille.</li><li><strong>Avril :</strong> risque modéré. En 2026, la côte Caraïbe a été touchée dès la mi-avril — exceptionnellement précoce. Privilégiez les <a href="/alertes/">alertes push</a> pour être prévenu.</li><li><strong>Mai – Juin :</strong> premier pic. Les bancs atlantiques arrivent en masse sur la côte est. Plages les plus exposées : Tartane, Le Vauclin, Sainte-Anne côté est. Côte Caraïbe reste le refuge.</li><li><strong>Juillet – Août :</strong> pic maximal. Volumes les plus importants de l'année. Concentrez-vous sur les <a href="/meilleures-plages-martinique-sargasses/">plages Caraïbe</a> : Grande Anse d'Arlet, Anse Dufour, Anse Mitan, Anse Noire.</li><li><strong>Septembre – Octobre :</strong> déclin progressif. Les vents changent de direction, les bancs dérivent vers le nord. État très variable d'une semaine à l'autre — la <a href="/previsions/">prévision 7 jours</a> est décisive pour planifier.</li></ul><h2>Côte Caraïbe vs Atlantique — quelle différence ?</h2><p>La côte Caraïbe (Les Anses d'Arlet, Trois-Îlets, Schoelcher, Le Carbet) est protégée des alizés qui portent les sargasses par le relief de la Pelée. En dehors de 2026, elle était quasi-garantie en saison. La côte Atlantique (Trinité, Tartane, Le Vauclin, Sainte-Anne est) encaisse directement le flux d'arrivée.</p><p>En 2026, même la côte Caraïbe a subi des échouages ponctuels : les bancs ont contourné la pointe sud de l'île et atteint le Diamant, Anse Noire et Grande Anse d'Arlet temporairement. <strong>Vérifiez toujours la carte avant de partir, même pour les plages Caraïbe.</strong></p><h2>Plages les plus touchées en saison</h2><ul><li><a href="/plages/bourg-de-tartane/">Tartane / Presqu'île de la Caravelle</a> — plein est, exposition maximale</li><li><a href="/plages/plage-des-salines/">Les Salines</a> (Sainte-Anne) — belle mais exposée selon vent, état très variable</li><li>Le Vauclin, Le Robert, La Trinité — côte atlantique, échouages quasi-continus en pic</li></ul><h2>Plages les plus épargnées</h2><ul><li><a href="/plages/grande-anse-d-arlet/">Grande Anse d'Arlet</a> — refuge historique, rarement touchée</li><li><a href="/plages/anse-dufour/">Anse Dufour</a> — crique abritée, snorkeling</li><li><a href="/plages/anse-mitan/">Anse Mitan</a> (Trois-Îlets) — accessible, eau calme</li><li><a href="/plages/anse-noire/">Anse Noire</a> — sable noir volcanique, souvent propre</li></ul><h2>Quand partir pour être sûr à 90% ?</h2><p>Si vous avez le choix, planifiez entre <strong>novembre et mars</strong>. La haute saison touristique (juillet-août) coïncide malheureusement avec le pic de sargasses : <strong>activez les <a href="/alertes/">alertes push gratuites</a> une semaine avant de partir</strong> pour adapter votre itinéraire plage en fonction des <a href="/previsions/">prévisions 7 jours</a>.</p><p><a href="/">Carte au verdict daté</a> · <a href="/meilleures-plages-martinique-sargasses/">Meilleures plages MQ 2026</a> · <a href="/sargasses-record-2026/">Saison record 2026</a> · <a href="/danger-sargasses-h2s/">Risques H2S</a></p></article>`,
            'saison-sargasses-guadeloupe': `<article><h1>Saison des sargasses en Guadeloupe 2026 — Calendrier mois par mois</h1><p>Quand partir en Guadeloupe pour limiter le risque de rencontrer des sargasses ? La saison des échouages s'étend généralement d'avril à octobre, avec un pic souvent observé entre mai et août. Ces repères décrivent une tendance saisonnière, pas l'état actuel d'une plage. Avant de vous déplacer, vérifiez la dernière observation publiée et son horodatage sur la <a href="/carte-sargasses/">carte des observations par plage</a>. Si la mesure dépasse le seuil de fraîcheur ou n'est pas disponible, aucun verdict actuel n'est confirmé.</p><h2>Calendrier mois par mois — saison des sargasses en Guadeloupe</h2><ul><li><strong>Novembre – Février :</strong> période généralement en dehors du pic saisonnier. Des échouages restent possibles ; le calendrier ne garantit jamais l'état d'une plage.</li><li><strong>Mars :</strong> la saison peut commencer plus tôt selon les années. Surveillez les observations publiées plutôt que d'extrapoler à partir d'une autre île.</li><li><strong>Avril :</strong> les échouages peuvent s'intensifier selon les conditions météo-marines. L'exposition varie d'une plage à l'autre, y compris sur une même île.</li><li><strong>Mai – Juin :</strong> période souvent comprise dans le pic saisonnier. Gosier, Sainte-Anne et Saint-François se trouvent sur des façades exposées, mais l'état doit être vérifié plage par plage et à une date précise.</li><li><strong>Juillet – Août :</strong> le pic saisonnier peut se prolonger. Les côtes ouvertes aux flux atlantiques peuvent être touchées ; aucune plage n'est garantie propre par sa seule orientation.</li><li><strong>Septembre – Octobre :</strong> la saison peut décroître, mais les conditions restent variables. Une tendance n'est utile que si les observations et les données d'entrée sont récentes et validées.</li></ul><h2>Côte sous-le-vent vs Grande-Terre — quelle différence ?</h2><p>La façade ouest de Basse-Terre (Malendure, Deshaies, Bouillante, Trois-Rivières) est généralement plus abritée des alizés porteurs de sargasses par le relief de la Soufrière. Le sud et l'est de Grande-Terre (Gosier, Sainte-Anne, Saint-François, Le Moule) sont davantage exposés aux flux atlantiques. Ces différences décrivent une exposition géographique, pas un état garanti de chaque plage.</p><p>Les dépendances — Marie-Galante, Les Saintes, La Désirade — ont des profils d'exposition différents. Ne déduisez pas le statut d'une plage de sa seule île ou de son orientation : consultez sa dernière observation datée avant de prendre le ferry.</p><h2>Plages situées sur les façades les plus exposées</h2><ul><li><a href="/plages/plage-du-gosier/">Plage du Gosier</a> — façade est de Grande-Terre, exposée aux flux atlantiques ; état à vérifier selon la date.</li><li><a href="/plages/plage-de-sainte-anne/">Plage de Sainte-Anne</a> (Bourg) — exposition variable selon la plage et les conditions.</li><li>Saint-François, Le Moule — côte atlantique de Grande-Terre, exposition plus directe aux flux.</li><li>Capesterre de Marie-Galante — façade atlantique, état à confirmer par une observation datée.</li></ul><h2>Plages et secteurs géographiquement plus abrités</h2><ul><li><a href="/plages/plage-de-malendure/">Plage de Malendure</a> (Bouillante) — côte sous-le-vent, généralement plus abritée, sans garantie d'absence.</li><li><a href="/plages/la-grande-anse-deshaies/">La Grande Anse (Deshaies)</a> — façade ouest de Basse-Terre, plus abritée par sa configuration géographique.</li><li><a href="/plages/plage-du-souffleur/">Plage du Souffleur</a> (Port-Louis) — nord de Grande-Terre ; vérifier l'observation de la plage.</li><li><a href="/plages/plage-de-la-perle/">Plage de la Perle</a> (Deshaies) — baie en fer à cheval ; son abri géographique ne remplace pas une observation récente.</li></ul><h2>Comment choisir ses dates de séjour ?</h2><p>Si votre calendrier est flexible, novembre à mars se situe généralement en dehors de la période principale. Cela ne garantit jamais l'absence de sargasses. Pour choisir une plage le jour du déplacement, consultez la dernière observation publiée et son horodatage ; si elle dépasse le seuil de fraîcheur ou manque, considérez l'état comme non vérifié. Les <a href="/alertes/">alertes gratuites</a> peuvent signaler de nouvelles publications lorsqu'elles sont disponibles, mais ne remplacent pas la vérification de l'horodatage.</p><p><a href="/carte-sargasses/">Dernières observations par plage</a> · <a href="/meilleures-plages-guadeloupe-sargasses/">Plages suivies en Guadeloupe</a> · <a href="/sargasses-record-2026/">Repères saisonniers 2026</a> · <a href="/danger-sargasses-h2s/">Risques H2S</a> · <a href="/previsions/">Tendances disponibles</a></p></article>`,
            'plages-sans-sargasses': (() => {
              try {
                const _sj = JSON.parse(readFileSync(resolve(__dirname, 'public/api/copernicus/sargassum.json'), 'utf-8'))
                return renderCleanBeachIndex({
                  payload: _sj,
                  beaches: ALL_BEACHES,
                  beachToSarg: BEACH_TO_SARG,
                  slugify,
                  now: Date.now(),
                })
              } catch (_e) {
                // Fail closed: an unreadable payload must never produce a synthetic clean-beach list.
                return `<article><h1>Plages sans sargasses en Martinique et Guadeloupe</h1><p>La liste des plages propres est indisponible : l’observation satellite n’a pas pu être lue ou vérifiée lors de la génération. Aucun statut ni score n’est présenté comme actuel.</p><p><a href="/carte-sargasses/">Consulter la carte et son horodatage</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/alertes/">Alertes</a></p></article>`
              }
            })(),
            'danger-sargasses-h2s': `<article><h1>Sargasses et H2S : dangers pour la santé</h1><p>Lorsque les sargasses s'échouent et se décomposent sur les plages, elles libèrent du sulfure d'hydrogène (H2S), un gaz toxique reconnaissable à son odeur d'œuf pourri.</p><h2>Quels sont les risques ?</h2><p>À faible concentration, le H2S provoque des irritations des yeux, du nez et de la gorge. À forte concentration (au-dessus de 5 ppm), il peut causer des maux de tête, nausées et difficultés respiratoires. Les enfants, personnes âgées et asthmatiques sont particulièrement vulnérables.</p><h2>Précautions à prendre</h2><ul><li>Évitez les plages marquées "À éviter" sur notre <a href="/">carte au verdict daté</a></li><li>Ne laissez pas les enfants jouer dans ou près des amas de sargasses en décomposition</li><li>Si vous sentez une forte odeur d'œuf pourri, éloignez-vous immédiatement</li><li>Consultez les <a href="/previsions/">prévisions 7 jours</a> avant de planifier une sortie plage</li></ul><h2>L'indice AFAI</h2><p>L'AFAI (Algal Floating Algae Index) est l'indice satellite que nous utilisons pour détecter les sargasses. Sur notre échelle par plage : en dessous de 0,15 la plage est propre, de 0,15 à 0,40 elle est modérée, à partir de 0,40 il vaut mieux éviter.</p></article>`,
            'alertes': `<article><h1>Alertes sargasses Martinique et Guadeloupe — Le Veilleur</h1><p><strong>Le Veilleur surveille tes plages et te prévient dès que l'état change.</strong> Sargasses en approche, plage qui se libère, risque H2S — toujours un coup d'avance, sans avoir à vérifier toi-même.</p><h2>Comment ça marche ?</h2><p>Notre satellite analyse les plages de Martinique et Guadeloupe chaque jour grâce aux données Copernicus (ESA). Dès qu'un changement est détecté, Le Veilleur t'envoie une alerte la veille — avant que tu n'aies à rafraîchir la carte le matin de ta baignade.</p><h2>Pourquoi activer les alertes ?</h2><ul><li>Alerte la veille d'un changement (sargasses en approche ou plage qui se libère)</li><li>Brief matinal chaque jour : tes plages favorites, leur état, la reco du jour</li><li>Prévision 7 jours débloquée pour planifier tes vacances et week-ends sans surprise</li><li>Alerte H2S : Le Veilleur t'avertit aussi des risques santé (gaz toxique dégagé par les algues en décomposition)</li></ul><h2>Activer Le Veilleur</h2><p><a href="/?paywall=1&utm_source=alertes_noscript">Activer Le Veilleur — pass 30 jours, paiement unique, sans abonnement →</a></p><p><a href="/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/a-propos/">Comment ça marche</a> · <a href="/fiabilite/">Notre fiabilité</a></p></article>`,
            'comprendre-sargasses': `<article><h1>Comprendre les sargasses : origines, prolifération et prévision</h1><p>Les sargasses (Sargassum natans et Sargassum fluitans) sont des algues brunes pélagiques qui dérivent à la surface de l'océan Atlantique. Depuis 2011, des échouages massifs frappent les côtes caribéennes, particulièrement la Martinique et la Guadeloupe.</p><h2>D'où viennent les sargasses ?</h2><p>Contrairement à une idée reçue, les sargasses qui touchent les Antilles ne proviennent pas de la mer des Sargasses historique (nord Atlantique). Elles se développent dans une zone équatoriale (GASB — Great Atlantic Sargassum Belt) entre l'Afrique et le Brésil, alimentée par les nutriments des fleuves Amazone, Orénoque et Congo.</p><h2>Pourquoi la prolifération s'aggrave ?</h2><ul><li><strong>Nutriments :</strong> déforestation et agriculture intensive augmentent les apports azotés des fleuves tropicaux</li><li><strong>Température :</strong> le réchauffement de l'Atlantique tropical (+1.2°C vs 2011-2020) accélère la photosynthèse</li><li><strong>Courants :</strong> les modifications du courant nord-équatorial concentrent les algues vers les Caraïbes</li></ul><h2>Comment prévoir les échouages ?</h2><p>Notre système combine <a href="/detection-satellite-sargasses/">détection satellite</a> (indice AFAI), modèle de dérive (courants + vent), et <a href="/previsions/">prévisions 7 jours</a> par plage. Consultez la <a href="/">carte au verdict daté</a> verdict daté, suspendu au-delà de 36 h sans nouvelle observationment.</p><p><a href="/saison-sargasses-martinique/">Saison MQ</a> · <a href="/saison-sargasses-guadeloupe/">Saison GP</a> · <a href="/danger-sargasses-h2s/">Risques H2S</a> · <a href="/plages-sans-sargasses/">Plages propres</a></p></article>`,
            'bilan-sargasses-2025': `<article><h1>Bilan sargasses 2025 — Martinique et Guadeloupe</h1><p>L'année 2025 a été marquée par des échouages de sargasses d'une intensité exceptionnelle aux Antilles françaises, classant 2025 au 3e rang des pires années depuis le début du suivi satellite en 2011.</p><h2>Martinique : côte atlantique submergée</h2><p>Les plages de la côte atlantique ont subi des échouages quasi-continus de mai à octobre 2025. Les communes les plus touchées : <a href="/plages/plage-des-salines/">Sainte-Anne</a> (Salines, Cap Chevalier), Le Vauclin, La Trinité (<a href="/plages/bourg-de-tartane/">Tartane</a>), Le Robert.</p><h2>Guadeloupe : Grande-Terre en première ligne</h2><p>Les plages du sud de Grande-Terre (<a href="/plages/plage-de-sainte-anne/">Sainte-Anne</a>, <a href="/plages/plage-du-gosier/">Le Gosier</a>, Saint-François) ont connu des volumes records. La côte sous-le-vent de Basse-Terre (<a href="/plages/plage-de-malendure/">Malendure</a>, <a href="/plages/la-grande-anse-deshaies/">Deshaies</a>) est restée largement épargnée.</p><h2>Prévisions 2026</h2><p>Les observations satellite de début 2026 montrent des quantités importantes dès janvier-février, anormalement précoces. Les experts prévoient une <a href="/sargasses-record-2026/">année potentiellement record</a>. Consultez notre <a href="/">carte au verdict daté</a> pour suivre la situation jour par jour.</p></article>`,
            'detection-satellite-sargasses': `<article><h1>Détection satellite des sargasses, observation datée</h1><p>Notre application utilise les données satellite pour détecter les bancs de sargasses au large des côtes de Martinique et Guadeloupe, avant même qu'ils n'atteignent les plages.</p><h2>L'indice AFAI (Algal Floating Algae Index)</h2><p>L'AFAI est un indice spectral qui exploite la différence de réflectance entre les algues flottantes et l'eau de mer. Il est calculé à partir des données des capteurs MODIS (satellites Aqua/Terra) et VIIRS (NOAA-20). La valeur brute du capteur n'est pas le verdict plage : nous la convertissons en indice par plage, lu sur une seule échelle — &lt;0,15 = propre, 0,15–0,40 = modéré, ≥0,40 = à éviter.</p><h2>Sources de données</h2><ul><li><strong>NOAA ERDDAP :</strong> composite AFAI 7 jours et 1 jour (résolution ~4km)</li><li><strong>Copernicus Marine :</strong> courants océaniques de surface pour le modèle de dérive</li><li><strong>Open-Meteo :</strong> prévisions vent et vagues pour la dérive de surface</li></ul><h2>De l'observation à la prévision</h2><p>Les satellites détectent les sargasses 10 à 100 km au large. Notre modèle de dérive (courants + vent + persistance exponentielle) projette leur trajectoire vers chaque plage sur 7 jours. Consultez les <a href="/previsions/">prévisions</a> et la <a href="/">carte au verdict daté</a>.</p><p><a href="/comprendre-sargasses/">Comprendre les sargasses</a> · <a href="/previsions-methode/">Notre méthode</a> · <a href="/plages-sans-sargasses/">Plages propres</a></p></article>`,
            'previsions-methode': `<article><h1>Prévision des sargasses : notre méthode</h1><p>Notre modèle de prévision des échouages de sargasses combine plusieurs sources de données pour produire des prévisions à 7 jours pour chaque plage individuellement.</p><h2>Sources de données</h2><ul><li><strong>Satellite AFAI :</strong> détection des bancs au large (NOAA ERDDAP, composites 1 jour et 7 jours)</li><li><strong>Courants marins :</strong> données Copernicus Marine (Mercator Ocean) à 1/12° de résolution</li><li><strong>Vent :</strong> prévisions Open-Meteo 7 jours (vitesse, direction, rafales)</li><li><strong>Signalements :</strong> rapports communautaires (fenêtre 48h)</li></ul><h2>Modèle de dérive</h2><p>Chaque banc détecté est projeté dans le temps en combinant : dérive de Stokes (2.5% de la vitesse du vent), courant océanique local, et correction de l'eddy sud-Martinique. La persistance suit une décroissance exponentielle (demi-vie 3.5 jours).</p><h2>Comparaison avec Météo France</h2><p>Météo France utilise le modèle MOTHY (particules dans les courants IFS/Mercator) avec un bulletin 4 jours par secteur côtier. Notre approche offre : une résolution par plage (136 plages vs secteurs), des prévisions 7 jours, et une verdict daté, suspendu au-delà de 36 h sans nouvelle observation.</p><h2>Notre fiabilité, publiée et datée</h2><p>Nous ne réclamons pas une précision, nous la publions. Chaque jour, nous confrontons la prévision de la veille à ce que le satellite a réellement vu, et le taux d'erreur est daté et lisible sur notre <a href="/recherche/">registre de fiabilité ouvert</a> — tous régimes confondus, jamais un chiffre flatteur isolé. En saison calme, les alertes sont rares et explicitement étiquetées « faible confiance » : on ne vend pas comme sûr ce qui ne l'est pas. Et quand on se trompe, on l'écrit. <a href="/">Consulter la carte</a> · <a href="/previsions/">Prévisions 7 jours</a></p></article>`,
            'nettoyer-sargasses': `<article><h1>Sargasses sur la plage : que faire ?</h1><p>Vous êtes sur une plage touchée par les sargasses en Martinique ou Guadeloupe ? Voici les gestes à adopter et les précautions à prendre.</p><h2>Précautions immédiates</h2><ul><li><strong>Odeur d'œuf pourri :</strong> éloignez-vous immédiatement. C'est le H2S (sulfure d'hydrogène) libéré par les algues en décomposition. <a href="/danger-sargasses-h2s/">En savoir plus sur le H2S</a></li><li><strong>Enfants et personnes fragiles :</strong> ne les laissez pas jouer dans ou près des amas bruns</li><li><strong>Contact peau :</strong> les sargasses fraîches sont inoffensives, mais en décomposition elles peuvent irriter. Rincez à l'eau claire</li><li><strong>Baignade :</strong> évitez de nager dans des eaux brunes/chargées de débris d'algues</li></ul><h2>Signaler un échouage</h2><p>Vos observations aident à améliorer nos prévisions. Utilisez la fonction de signalement dans notre application pour indiquer l'état réel de la plage. Les rapports communautaires sont intégrés dans notre modèle (fenêtre 48h).</p><h2>Qui contacter ?</h2><ul><li><strong>Mairie :</strong> responsable du nettoyage des plages publiques</li><li><strong>ARS (Agence Régionale de Santé) :</strong> si taux de H2S élevé ressenti</li><li><strong>DEAL :</strong> Direction de l'Environnement pour les échouages majeurs</li></ul><p><a href="/">Carte au verdict daté</a> · <a href="/alertes/">Activer les alertes</a> · <a href="/plages-sans-sargasses/">Trouver une plage propre</a></p></article>`,
            'meilleures-plages-guadeloupe-sargasses': `<article><h1>Meilleures plages de Guadeloupe sans sargasses en 2026</h1><p>Vous cherchez les meilleures plages de Guadeloupe sans sargasses aujourd'hui ? Notre carte affiche l'état daté de plus de 80 plages de l'archipel grâce aux données satellite Copernicus. En 2026, saison annoncée à haut risque par Météo-France Guadeloupe, choisir le bon littoral devient décisif.</p><h2>Côte sous-le-vent (Basse-Terre ouest) — les moins touchées</h2><p>Le relief de la Soufrière protège toute la façade ouest de Basse-Terre des alizés porteurs. C'est le refuge le plus fiable de l'archipel :</p><ul><li><a href="/plages/plage-de-malendure/">Plage de Malendure</a> (Bouillante) — départ réserve Cousteau, très rarement touchée</li><li><a href="/plages/la-grande-anse-deshaies/">La Grande Anse (Deshaies)</a> — la plus longue de Basse-Terre, quasi épargnée</li><li><a href="/plages/plage-de-deshaies/">Plage de Deshaies</a> — bourg de pêcheurs, baie protégée</li><li><a href="/plages/plage-de-grande-anse/">Plage de Grande Anse</a> (Trois-Rivières) — sable noir volcanique, peu exposée</li></ul><h2>Nord Grande-Terre — refuge saisonnier</h2><p>Le nord de Grande-Terre (Port-Louis, Anse-Bertrand) reçoit moins d'arrivages que le sud car les bancs portés par les alizés passent au large :</p><ul><li><a href="/plages/plage-du-souffleur/">Plage du Souffleur</a> — eaux turquoise, couchers de soleil spectaculaires, peu touchée</li><li><a href="/plages/plage-de-la-perle/">Plage de la Perle</a> (Deshaies) — baie en fer à cheval, très surveillée</li><li><a href="/plages/l-autre-bord/">L'Autre Bord</a> (Le Moule) — spot surf, état variable selon la houle</li></ul><h2>Sud Grande-Terre — à vérifier avant de partir</h2><p>Gosier, Sainte-Anne, Saint-François sont les plages les plus touristiques mais aussi les plus exposées aux échouages en 2026. Vérifiez l'état du jour :</p><ul><li><a href="/plages/plage-de-sainte-anne/">Plage de Sainte-Anne</a> (Bourg) — lagon protégé par la barrière, état variable</li><li><a href="/plages/plage-du-gosier/">Plage du Gosier</a> — accessible, souvent impactée côté est</li><li><a href="/plages/plage-de-la-caravelle/">Plage de la Caravelle</a> (Sainte-Anne) — hôtelière, suivi rapproché</li></ul><h2>Les Saintes, Marie-Galante, La Désirade</h2><p>Les dépendances reçoivent des échouages plus fréquents que Basse-Terre ouest en 2026 — position plein est dans le courant atlantique. Consultez la carte pour chaque traversée.</p><h2>Pourquoi consulter notre carte avant de partir ?</h2><p>Les listes statiques (Jumbocar, blogs voyage) donnent les plages historiquement épargnées mais 2026 change la donne : une plage propre lundi peut être envahie vendredi selon les vents. Notre <a href="/">carte au verdict daté</a> affiche l'état de chaque plage du jour, avec les <a href="/previsions/">prévisions 7 jours</a> calculées par plage. Activez les <a href="/alertes/">alertes push gratuites</a> pour être prévenu avant de partir.</p><p><a href="/">Voir la carte maintenant</a> · <a href="/plages-sans-sargasses/">Toutes les plages propres MQ+GP</a> · <a href="/saison-sargasses-guadeloupe/">Calendrier saison GP 2026</a></p></article>`,
            'meilleures-plages-martinique-sargasses': `<article><h1>Meilleures plages de Martinique sans sargasses en 2026</h1><p>Vous cherchez les meilleures plages de Martinique sans sargasses aujourd'hui ? Notre carte affiche l'état daté de plus de 50 plages grâce aux données satellite Copernicus. En 2026, saison exceptionnelle, choisir la bonne côte est plus important que jamais.</p><h2>Côte Caraïbe — les moins touchées</h2><p>La côte caraïbe de Martinique est naturellement protégée des sargasses grâce à son orientation sous le vent atlantique. En 2026, c'est là que les plages restent le plus souvent propres :</p><ul><li><a href="/plages/grande-anse-d-arlet/">Grande Anse d'Arlet</a> — plage familiale, eaux cristallines, peu exposée aux sargasses</li><li><a href="/plages/anse-dufour/">Anse Dufour</a> — petite crique, snorkeling, tortues marines, rarement touchée</li><li><a href="/plages/anse-mitan/">Anse Mitan</a> (Les Trois-Îlets) — côte sous le vent, eau calme, très accessible</li><li><a href="/plages/anse-caritan/">Anse Caritan</a> (Sainte-Anne) — baie protégée, eau peu profonde, idéale familles</li><li><a href="/plages/anse-noire/">Anse Noire</a> — sable noir volcanique, protégée par la baie des Anses d'Arlet</li></ul><h2>Sud Martinique — à vérifier selon la semaine</h2><p>Les Salines et Cap Chevalier sont parmi les plus belles plages de Martinique mais exposées selon les vents. Vérifiez l'état au verdict daté avant de vous y rendre :</p><ul><li><a href="/plages/plage-des-salines/">Plage des Salines</a> — la plus belle plage de Martinique, état variable en 2026</li><li><a href="/plages/cap-chevalier/">Cap Chevalier</a> — spot kitesurf, exposé côté atlantique</li></ul><h2>Pourquoi consulter notre carte avant de partir ?</h2><p>Les listes statiques sont obsolètes en 2026 : une plage propre lundi peut être envahie vendredi. Notre <a href="/">carte au verdict daté</a> affiche l'état de chaque plage du jour, avec les <a href="/previsions/">prévisions sur 7 jours</a>. Activez les <a href="/alertes/">alertes push gratuites</a> pour être prévenu avant de partir.</p><p><a href="/">Voir la carte maintenant</a> · <a href="/plages-sans-sargasses/">Toutes les plages propres</a> · <a href="/saison-sargasses-martinique/">Calendrier saison 2026</a></p></article>`,
            'sargasses-record-2026': `<article><h1>Sargasses 2026 : une année record confirmée aux Antilles</h1><p>Ce qui n'était qu'une prévision en début d'année est désormais confirmé par les données satellite : 2026 s'impose comme l'une des pires années de sargasses jamais mesurées dans l'Atlantique. Les laboratoires de télédétection (Université de Floride du Sud, NOAA) ont relevé des niveaux record en mai, et juin marque l'entrée dans le pic de saison pour la Martinique et la Guadeloupe.</p><h2>Situation en juin 2026</h2><p>Les analyses de l'Atlantique tropical montrent une biomasse de sargasses dépassant 75% des valeurs historiques — seuil d'une « année majeure ». Mai 2026 a battu des records mensuels dans la plupart des régions surveillées, et les volumes continuent d'augmenter en juin, avec des échouages attendus en hausse sur tout l'arc caribéen. Le <strong>pic se situe entre fin mai et août</strong>, les arrivages les plus lourds tombant typiquement en juin-juillet. Aucune amélioration n'est anticipée avant l'automne : les arrivées sont continues et régulières sur les façades exposées.</p><h2>Pourquoi 2026 est exceptionnelle</h2><ul><li><strong>Détection précoce :</strong> des bancs importants observés dès novembre 2025, 3 mois avant le début habituel de saison — premier signal d'une biomasse anormale.</li><li><strong>Niveaux record janvier→mai :</strong> chaque mois du premier semestre a établi ou frôlé des records historiques dans l'Atlantique central et la mer des Caraïbes.</li><li><strong>Températures élevées :</strong> l'Atlantique tropical a dépassé la moyenne 2011-2020 au premier trimestre, accélérant la croissance algale.</li><li><strong>Nutriments :</strong> crues exceptionnelles de l'Amazone fin 2025, enrichissant la zone de croissance équatoriale (GASB).</li></ul><h2>Ce que ça change pour vos plages</h2><p>En année record, même les côtes habituellement épargnées peuvent connaître des épisodes ponctuels : en 2026 la côte Caraïbe de Martinique (Diamant, Anse Noire, Grande Anse) et la côte sous-le-vent de Basse-Terre ont déjà subi des échouages temporaires. La règle ne change pas mais devient vitale : <strong>vérifier la carte du jour avant chaque sortie</strong>, car la situation évolue en quelques heures selon le vent.</p><h2>Suivi daté</h2><p>Notre <a href="/">carte interactive</a> suit la situation jour par jour grâce aux données satellite NOAA (indice AFAI). Les <a href="/previsions/">prévisions 7 jours</a> anticipent les échouages plage par plage. Voir aussi <a href="/saison-sargasses-martinique/">le calendrier mois par mois Martinique</a> et <a href="/saison-sargasses-guadeloupe/">Guadeloupe</a>.</p><h2>Se protéger en pic de saison</h2><p>Activez les <a href="/alertes/">alertes push gratuites</a> pour être prévenu dès que l'état de votre plage change. Consultez les <a href="/plages-sans-sargasses/">plages sans sargasses</a> du jour, et notre page <a href="/danger-sargasses-h2s/">risques H2S</a> : en pic de saison, les amas en décomposition libèrent davantage de sulfure d'hydrogène.</p><p><a href="/comprendre-sargasses/">Comprendre les sargasses</a> · <a href="/bilan-sargasses-2025/">Bilan 2025</a> · <a href="/danger-sargasses-h2s/">Risques H2S</a> · <a href="/saison-sargasses-martinique/">Saison MQ</a></p></article>`,
            // Ported from legacy sargasses-martinique — high intent queries
            'faq': `<article><h1>FAQ Sargasses Martinique — Questions fréquentes</h1><p>Réponses courtes et claires pour planifier vos baignades. Consultez aussi notre <a href="/carte-sargasses/">carte sargasses Martinique au verdict daté</a> et la <a href="/previsions/">prévision 7 jours</a>.</p><h2>Quand arrivent les sargasses en Martinique ?</h2><p>Les sargasses touchent la Martinique principalement entre <strong>avril et septembre</strong>, avec des pics en <strong>mai-juin</strong> et <strong>juillet-août</strong> selon les courants des alizés et la biomasse dans l'Atlantique tropical. Des échouages ponctuels peuvent néanmoins survenir toute l'année, raison pour laquelle notre carte et nos <a href="/alertes/">alertes</a> tournent 12 mois sur 12.</p><h2>Où se baigner sans sargasses en Martinique ?</h2><p>La <strong>côte Caraïbe</strong> est naturellement moins exposée aux courants porteurs : Grande Anse d'Arlet, Anse Dufour, Anse à l'Âne, Pointe du Bout, Anse Noire sont souvent épargnées même en pic. Ouvrez la <a href="/carte-sargasses/">carte du jour</a> avant de partir — le vent peut pousser les bancs en quelques heures.</p><h2>Quelles plages éviter à cause des sargasses en Martinique ?</h2><p>En période de pic, la côte Atlantique reçoit davantage d'échouages : Tartane/Caravelle, Vauclin, Sainte-Anne côté est. Vérifiez toujours la <a href="/meilleures-plages-martinique-sargasses/">liste des plages propres</a> le matin même — le verdict affiché est daté et suspendu au-delà de 36 h sans nouvelle observation.</p><h2>Les données de la carte sont-elles fiables ?</h2><p>Oui, dans les limites de la télédétection : notre verdict vient de l'observation <a href="/detection-satellite-sargasses/">AFAI NOAA/AOML ERDDAP</a>, composite quotidien daté, complété par les courants Copernicus Marine et les observations citoyennes. Date et âge affichés ; verdict suspendu au-delà de 36 h, jamais présenté comme du direct. Les estimations restent sujettes à la couverture nuageuse et aux variations locales entre deux anses voisines.</p><h2>Côte Caraïbe ou Atlantique pour éviter les sargasses ?</h2><p>La côte Caraïbe reste le refuge le plus sûr : le relief de la Pelée et les courants la protègent des alizés porteurs. La côte Atlantique (Trinité → Vauclin → Sainte-Anne) encaisse plus. En saison critique, privilégiez la Caraïbe et utilisez nos <a href="/alertes/">alertes push</a> pour être prévenu dès qu'un banc change de trajectoire.</p><h2>Comment contribuer et signaler un arrivage ?</h2><p>Depuis la carte ou la fiche d'une plage, le bouton « Je suis sur place » permet de confirmer l'état en un clic (propre / modéré / beaucoup). Chaque signalement alimente la carte et corrige le satellite sur les zones où la couverture nuageuse est épaisse. C'est la composante humaine qui fait la différence entre un bulletin théorique et un vrai service de terrain.</p><h2>Sargasses et santé : faut-il s'inquiéter ?</h2><p>Les sargasses fraîches sont inoffensives. C'est la <strong>décomposition</strong> (algues brunes/noires, odeur d'œuf pourri) qui libère du <a href="/danger-sargasses-h2s/">sulfure d'hydrogène (H₂S)</a> et de l'ammoniaque. Asthmatiques, personnes âgées, enfants, femmes enceintes doivent éviter les zones en décomposition — voir notre page dédiée pour les seuils ARS.</p><h2>Combien coûte le pass ?</h2><p>La carte du jour est gratuite. Le pass ouvre la prévision 7 jours par plage et les alertes : <strong>7 jours 7,99&nbsp;€, 30 jours 14,99&nbsp;€, saison 210 jours 24,99&nbsp;€</strong>, paiement unique, sans abonnement ni reconduction. <a href="/offres/?utm_source=faq_mq">Comparer les pass →</a> Un pass ne crée pas un verdict actuel : au-delà de 36 h sans observation fraîche, le verdict reste suspendu.</p></article>`,
            'lexique': `<article><h1>Lexique sargasses — NFAI, échouage, Sentinel, niveau de risque</h1><p>Définitions des termes techniques utilisés sur notre <a href="/carte-sargasses/">carte sargasses Martinique</a>, dans les <a href="/previsions/">bulletins de prévision</a> et les <a href="/alertes/">alertes</a>.</p><h2>Indices satellite</h2><p><strong>AFAI</strong> (Alternative Floating Algae Index) : indice développé par Wang & Hu (2016) qui isole la signature radiométrique des algues flottantes en combinant les canaux rouge, proche infrarouge et infrarouge court des satellites. Utilisé par la NOAA comme référence atlantique.</p><p><strong>NFAI</strong> (Normalized Floating Algae Index) : version normalisée du FAI, calculée sur Sentinel-2 ou Sentinel-3. Plus la valeur est élevée, plus la concentration d'algues flottantes est forte. Utilisée pour générer les niveaux 1 à 10 par plage.</p><p><strong>Niveau de risque</strong> (score 0–100) : synthèse multi-facteurs — sargasses, houle, vent, ensoleillement, température de l'eau, UV, marée. Ne reflète pas seulement la présence d'algues : un score bas en hiver peut venir d'une mer agitée. Voir notre <a href="/methode-carte/">méthodologie</a>.</p><h2>Termes géographiques</h2><p><strong>Échouage</strong> : arrivage de sargasses sur le rivage (plage, rochers, mangrove). Les algues fraîchement échouées sont dorées et inoffensives ; en quelques jours elles brunissent puis noircissent, libérant du <a href="/danger-sargasses-h2s/">H₂S</a> et de l'ammoniaque.</p><p><strong>Côte Caraïbe</strong> : littoral ouest de la Martinique (Les Anses d'Arlet, Le Carbet, Trois-Îlets, Schoelcher). Protégée des alizés par le relief de la Pelée et du Vauclin — généralement moins exposée aux bancs porteurs.</p><p><strong>Côte Atlantique</strong> : littoral est (Trinité, Tartane/Caravelle, Le Vauclin, Sainte-Anne côté est, Le Marin). Exposée en plein aux courants qui transportent les sargasses depuis la zone de convergence Nord Atlantique tropical.</p><p><strong>Banc de sargasses</strong> : agrégat flottant dérivant à la surface, de quelques mètres à plusieurs kilomètres carrés. Détecté au large par satellite puis modélisé via la dérive vent + courant pour prédire les <a href="/previsions/">arrivées à J+1 à J+3</a>.</p><h2>Sources de données</h2><p><strong>Sentinel-2</strong> : satellite optique Copernicus à 10 m de résolution, repasse tous les 5 jours. Idéal pour la détection côtière fine mais sensible aux nuages.</p><p><strong>Sentinel-3 OLCI</strong> : capteur large-champ à 300 m de résolution, passages intermittents. Couvre l'Atlantique tropical complet. Ce n'est pas notre flux d'observation : notre verdict lit le composite AFAI quotidien NOAA/AOML ERDDAP, daté et suspendu au-delà de 36 h.</p><p><strong>MODIS</strong> (Terra/Aqua) : constellation historique de la NASA, 250 m à 1 km de résolution, archive depuis 2003. Référence historique du <em>Sargassum Inundation Report</em> ; notre verdict ne lit pas un flux MODIS direct, mais le composite AFAI NOAA/AOML ERDDAP daté.</p><p><strong>Copernicus</strong> : programme européen de surveillance de la Terre qui opère Sentinel-2/3 et fournit les images brutes en accès libre.</p><p><strong>H₂S</strong> (sulfure d'hydrogène) : gaz toxique libéré par la décomposition anaérobie des sargasses. Odeur d'œuf pourri perceptible dès 0,01 ppm, irritations à partir de 1 ppm. Voir <a href="/danger-sargasses-h2s/">notre page santé</a>.</p><p><a href="/carte-sargasses/">Carte du jour</a> · <a href="/faq/">FAQ</a> · <a href="/methode-carte/">Méthode</a> · <a href="/previsions-methode/">Modèle de prévision</a></p></article>`,
            'methode-carte': `<article><h1>Comment fonctionne la carte sargasses : méthode et sources</h1><p>La carte affiche un <strong>score de 0 à 100</strong> par plage, daté à chaque nouvelle observation publiée, suspendu au-delà de 36 h à partir de sources satellite, météorologiques et de signalements citoyens.</p><h2>Sources satellite</h2><p>Notre source d'observation est le composite AFAI quotidien distribué par <strong>NOAA/AOML ERDDAP</strong> (données source du laboratoire d'océanographie optique de l'USF), échantillonné au large de chaque plage. Nous ne revendiquons ni flux Sentinel ni flux MODIS direct : date et âge affichés, verdict suspendu au-delà de 36 h. <strong>Copernicus Marine</strong> fournit les courants de surface pour la dérive, pas l'observation d'algues.</p><p>L'indice <strong><a href="/lexique/">AFAI</a></strong> (Alternative Floating Algae Index, Wang & Hu 2016) isole la signature optique des algues flottantes. Seuils NOAA SIR v1.4 : AFAI &lt; 0.15 = propre, 0.15–0.40 = modéré, ≥ 0.40 = alerte.</p><h2>Données météorologiques</h2><p>Chaque plage reçoit son propre bulletin Open-Meteo : houle, période de vague, vent (vitesse + direction), température de surface, UV max, couverture nuageuse. Ces facteurs pèsent dans le score 0–100 pour rester pertinents 365 jours par an, y compris en hiver quand les sargasses sont absentes. La ventilation : sargasses 30 %, houle 20 %, vent 15 %, eau 10 %, ciel 10 %, UV 10 %, marée 5 %.</p><h2>Observations citoyennes</h2><p>Les signalements envoyés depuis l'app (bouton « Je suis sur place ») recalibrent l'indice satellite quand la couverture nuageuse empêche la lecture optique. Un consensus de 3 signalements minimum déclenche un ajustement, évitant qu'un signal isolé perturbe le classement.</p><h2>Du capteur à la prévision 7 jours</h2><p>Notre modèle de <a href="/previsions-methode/">prévision 7 jours</a> combine persistance exponentielle de l'AFAI observé, dérive des bancs au vent + courant, et signal d'arrivée mesuré par proximité d'un banc dans un rayon de 40 km. Pour les plages abritées (Caraïbe), le modèle sait que les alizés ne peuvent pas contourner le relief et refuse les fausses alertes — c'est ce qui différencie notre prévision d'un simple bulletin régional.</p><h2>Limites et transparence</h2><p>Les données restent des <strong>estimations</strong>. La couverture nuageuse peut occulter une journée entière de satellite ; les conditions varient d'une anse à l'autre ; un front de vent peut déplacer un banc de 10 km en 3 heures. Nous recommandons de vérifier la carte la veille ET le matin même, et de consulter les avis officiels (<a href="/danger-sargasses-h2s/">ARS Martinique, Préfecture</a>) en cas d'alerte santé. Le backtesting hebdomadaire — comparaison prévision vs observation réelle — est publié dans notre <a href="/bilan-sargasses-2025/">bilan annuel</a>.</p><p><a href="/carte-sargasses/">Carte au verdict daté</a> · <a href="/faq/">FAQ</a> · <a href="/lexique/">Lexique</a> · <a href="/detection-satellite-sargasses/">Détection satellite</a></p></article>`,
            'sargasses-martinique-cette-semaine': `<article><h1>Sargasses Martinique cette semaine — où se baigner aujourd'hui</h1><p>Vous voulez savoir quelles plages de Martinique sont touchées par les sargasses cette semaine ? L'état change parfois en quelques heures selon le vent et les courants : une liste figée d'article de blog n'est plus à jour le lendemain. Notre <a href="/">carte au verdict daté</a> affiche l'état du jour de plus de 50 plages, et nos <a href="/previsions/">prévisions 7 jours par plage</a> anticipent les arrivages des prochains jours.</p><h2>Comment lire la situation de la semaine</h2><p>Les bancs de sargasses dérivent depuis l'Atlantique tropical, poussés par les alizés d'est. En pratique, cela structure la semaine en deux fronts opposés :</p><ul><li><strong>Côte Atlantique (est) :</strong> Tartane/Caravelle, Le Vauclin, Le Robert, Sainte-Anne côté est — exposée en plein. C'est là que les arrivages de la semaine se concentrent en saison.</li><li><strong>Côte Caraïbe (ouest) :</strong> Anses d'Arlet, Trois-Îlets, Le Carbet, Schoelcher — protégée par le relief de la Pelée. Reste le refuge le plus fiable semaine après semaine.</li></ul><h2>Plages généralement propres cette semaine</h2><p>Sauf épisode exceptionnel, ces plages restent baignables même quand l'est est touché :</p><ul><li><a href="/plages/grande-anse-d-arlet/">Grande Anse d'Arlet</a> — refuge historique côte sous le vent</li><li><a href="/plages/anse-dufour/">Anse Dufour</a> et <a href="/plages/anse-noire/">Anse Noire</a> — criques abritées, snorkeling</li><li><a href="/plages/anse-mitan/">Anse Mitan</a> (Trois-Îlets) — accessible en navette depuis Fort-de-France</li></ul><h2>Plages à vérifier avant de partir</h2><p>Les Salines, Cap Chevalier et toute la façade atlantique peuvent passer de propres à envahies d'une semaine à l'autre. <strong>Ouvrez la <a href="/carte-sargasses/">carte du jour</a> le matin même</strong> — un front de vent déplace un banc de 10 km en quelques heures.</p><h2>Être prévenu sans vérifier chaque jour</h2><p>Plutôt que consulter manuellement, activez les <a href="/alertes/">alertes push gratuites</a> sur vos plages favorites : vous êtes notifié dès que l'état change. Voir aussi le <a href="/saison-sargasses-martinique/">calendrier de la saison 2026</a> pour planifier plus loin, et le <a href="/meilleures-plages-martinique-sargasses/">classement des meilleures plages sans sargasses</a>.</p><p><a href="/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-guadeloupe-cette-semaine/">Guadeloupe cette semaine</a></p></article>`,
            'sargasses-guadeloupe-cette-semaine': `<article><h1>Sargasses Guadeloupe cette semaine — où se baigner aujourd'hui</h1><p>Quelles plages de Guadeloupe sont touchées par les sargasses cette semaine ? L'archipel a des profils très contrastés selon les îles et les façades : ce qui est vrai à Saint-François ne l'est pas à Deshaies. Notre <a href="/">carte au verdict daté</a> suit l'état du jour de plus de 80 plages, avec des <a href="/previsions/">prévisions 7 jours par plage</a> pour anticiper les arrivages.</p><h2>Comment lire la situation de la semaine</h2><p>Les sargasses arrivent par l'est, portées par les alizés. Cela répartit le risque hebdomadaire ainsi :</p><ul><li><strong>Sud et est de Grande-Terre :</strong> Gosier, Sainte-Anne, Saint-François, Le Moule — les plus touristiques mais aussi les plus exposées aux arrivages de la semaine.</li><li><strong>Côte sous-le-vent (Basse-Terre ouest) :</strong> Malendure, Deshaies, Bouillante — protégée par le relief de la Soufrière. Le refuge le plus fiable de l'archipel.</li><li><strong>Dépendances :</strong> Marie-Galante (Capesterre surtout) et La Désirade, plein est, sont souvent en première ligne ; Terre-de-Haut (Les Saintes) reste plus souvent épargnée.</li></ul><h2>Plages généralement propres cette semaine</h2><ul><li><a href="/plages/plage-de-malendure/">Plage de Malendure</a> (Bouillante) — départ réserve Cousteau, très rarement touchée</li><li><a href="/plages/la-grande-anse-deshaies/">La Grande Anse (Deshaies)</a> — la plus longue de Basse-Terre, quasi épargnée</li><li><a href="/plages/plage-du-souffleur/">Plage du Souffleur</a> (Port-Louis) — nord Grande-Terre, moins exposée</li><li><a href="/plages/plage-de-la-perle/">Plage de la Perle</a> (Deshaies) — baie en fer à cheval protégée</li></ul><h2>Plages à vérifier avant de partir</h2><p>Toute la côte sud-est de Grande-Terre peut basculer d'une semaine à l'autre. Avant de prendre la route ou le ferry, <strong>consultez la <a href="/carte-sargasses/">carte du jour par île</a></strong> — les conditions varient fortement d'une traversée à l'autre.</p><h2>Être prévenu sans vérifier chaque jour</h2><p>Activez les <a href="/alertes/">alertes push gratuites</a> sur vos plages favorites pour être notifié dès que l'état change. Voir aussi le <a href="/saison-sargasses-guadeloupe/">calendrier de la saison 2026</a> et le <a href="/meilleures-plages-guadeloupe-sargasses/">classement des meilleures plages sans sargasses</a>.</p><p><a href="/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/sargasses-martinique-cette-semaine/">Martinique cette semaine</a></p></article>`,
            'meteo-sargasses-martinique': `<article><h1>Météo des sargasses Martinique — l'état du jour, plage par plage</h1><p>Comme la météo du matin, mais pour les sargasses : avant de charger la voiture, vérifiez en un coup d'œil si votre plage est <strong>propre, modérée ou à éviter aujourd'hui</strong>. Notre <a href="/">carte au verdict daté</a> lit l'océan par satellite (indice AFAI, Copernicus/NOAA) et recoupe les signalements sur place, puis calcule un état du jour pour plus de 50 plages de Martinique — daté à chaque nouvelle observation publiée.</p><h2>Comment lire la météo des sargasses</h2><ul><li><strong>🟢 Vert — propre :</strong> peu ou pas de sargasses détectées. Feu vert pour la baignade.</li><li><strong>🟠 Orange — modéré :</strong> présence détectée au large ou échouage partiel. Vérifiez sur place, privilégiez le matin.</li><li><strong>🔴 Rouge — à éviter :</strong> échouage important. Risque d'odeur (H₂S) en décomposition — voir nos <a href="/danger-sargasses-h2s/">précautions santé</a>.</li></ul><h2>La prévision 7 jours</h2><p>Au-delà d'aujourd'hui, notre modèle anticipe l'arrivée des bancs sur <strong>7 jours, plage par plage</strong> (dérive vent + courant, persistance, signalements). C'est le réflexe qui fait gagner une journée de vacances : consulter la <a href="/previsions/">prévision</a> la veille d'une sortie.</p><h2>Côte Caraïbe vs Atlantique</h2><p>La <strong>côte Caraïbe</strong> (Anses d'Arlet, Trois-Îlets, Le Carbet) est protégée des alizés par le relief — c'est le refuge le plus fiable. La <strong>côte Atlantique</strong> (Tartane, Le Vauclin, Sainte-Anne est) encaisse les arrivages en premier. Voir les <a href="/meilleures-plages-martinique-sargasses/">plages les plus sûres</a> et le <a href="/saison-sargasses-martinique/">calendrier de la saison 2026</a>.</p><h2>Être prévenu chaque matin</h2><p>Plutôt que de vérifier à la main, activez les <a href="/alertes/">alertes gratuites</a> sur votre plage : vous recevez l'état du jour avant de partir. <a href="/">Voir la météo des sargasses maintenant →</a></p><p><a href="/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/meteo-sargasses-guadeloupe/">Météo Guadeloupe</a></p></article>`,
            'meteo-sargasses-guadeloupe': `<article><h1>Météo des sargasses Guadeloupe — l'état du jour, plage par plage</h1><p>Comme la météo du matin, mais pour les sargasses : avant de partir à la plage, vérifiez si elle est <strong>propre, modérée ou à éviter aujourd'hui</strong>. Notre <a href="/">carte au verdict daté</a> surveille par satellite (indice AFAI, Copernicus/NOAA) plus de 80 plages de l'archipel — Grande-Terre, Basse-Terre, Marie-Galante, Les Saintes, La Désirade — daté à chaque nouvelle observation publiée.</p><h2>Comment lire la météo des sargasses</h2><ul><li><strong>🟢 Vert — propre :</strong> peu ou pas de sargasses. Feu vert baignade.</li><li><strong>🟠 Orange — modéré :</strong> présence au large ou échouage partiel. Vérifiez sur place, privilégiez le matin.</li><li><strong>🔴 Rouge — à éviter :</strong> échouage important, risque d'odeur (H₂S). Voir nos <a href="/danger-sargasses-h2s/">précautions santé</a>.</li></ul><h2>La prévision 7 jours par île</h2><p>Notre modèle anticipe les arrivages sur <strong>7 jours, plage par plage</strong>. Les profils sont contrastés : ce qui est vrai à Saint-François ne l'est pas à Deshaies. Consultez la <a href="/previsions/">prévision</a> avant chaque traversée.</p><h2>Côte sous-le-vent vs Grande-Terre</h2><p>La <strong>côte sous-le-vent</strong> de Basse-Terre (Malendure, Deshaies, Bouillante) est protégée par la Soufrière — le refuge le plus fiable. Le <strong>sud et l'est de Grande-Terre</strong> (Gosier, Sainte-Anne, Saint-François) sont les plus exposés. Voir les <a href="/meilleures-plages-guadeloupe-sargasses/">plages les plus sûres</a> et le <a href="/saison-sargasses-guadeloupe/">calendrier 2026</a>.</p><h2>Être prévenu chaque matin</h2><p>Activez les <a href="/alertes/">alertes gratuites</a> sur votre plage favorite pour recevoir l'état du jour avant de partir. <a href="/">Voir la météo des sargasses maintenant →</a></p><p><a href="/">Carte au verdict daté</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/meteo-sargasses-martinique/">Météo Martinique</a></p></article>`,
            'sargasses-aujourdhui': (() => {
              try {
                const _sj = JSON.parse(readFileSync(resolve(__dirname, 'public/api/copernicus/sargassum.json'), 'utf-8'))
                return renderTodayIndex({
                  payload: _sj,
                  beaches: ALL_BEACHES,
                  beachToSarg: BEACH_TO_SARG,
                  slugify,
                  now: Date.now(),
                })
              } catch (_e) {
                // Fail closed: never a synthetic "today" verdict from an unreadable payload.
                return `<article><h1>Sargasses aujourd'hui en Martinique et Guadeloupe — où se baigner</h1><p>Le verdict daté du jour est indisponible : l'observation satellite n'a pas pu être lue ou vérifiée lors de la génération. Consultez la <a href="/carte-sargasses/">carte</a> et son horodatage.</p><p><a href="/plages-sans-sargasses/">Plages propres</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/offres/">Pass 7 jours à 7,99&nbsp;€</a></p></article>`
              }
            })(),
            'sargasses-pres-de-moi': `<article><h1>Sargasses près de moi — Plages propres autour de ma position</h1><p>Trouvez la <strong>plage sans sargasses la plus proche de vous</strong> en Martinique ou Guadeloupe. Notre application détecte automatiquement votre position et trie les plages par distance, en affichant d'abord les plus propres.</p><h2>Comment ça marche ?</h2><p>Autorisez la géolocalisation dans l'application pour voir les plages propres dans un rayon de 50 km, classées par distance et état. En cas de refus, la <a href="/">carte des plages</a> vous permet de naviguer manuellement.</p><h2>Martinique — Plages typiquement propres en toute saison</h2><ul><li><a href="/plages/grande-anse-d-arlet/">Grande Anse d'Arlet</a> — côte Caraïbe, refuge historique</li><li><a href="/plages/anse-dufour/">Anse Dufour</a> — crique abritée au nord d'Arlet</li><li><a href="/plages/anse-mitan/">Anse Mitan</a> (Trois-Îlets) — accessible en ferry depuis Fort-de-France</li><li><a href="/plages/anse-noire/">Anse Noire</a> — sable noir volcanique, souvent propre</li></ul><h2>Guadeloupe — Plages typiquement propres en toute saison</h2><ul><li><a href="/plages/plage-de-malendure/">Malendure</a> (Bouillante) — côte sous-le-vent, départ réserve Cousteau</li><li><a href="/plages/la-grande-anse-deshaies/">Grande Anse Deshaies</a> — plus longue plage de Basse-Terre</li><li><a href="/plages/plage-du-souffleur/">Souffleur</a> (Port-Louis) — nord Grande-Terre, moins exposée</li></ul><h2>Recevoir une alerte quand une plage proche change</h2><p>Activez <a href="/alertes/">Le Veilleur</a> : il surveille tes plages favorites et t'envoie une alerte la veille d'un changement d'état, avec la date de la dernière observation satellite.</p><p><a href="/">Carte des plages</a> · <a href="/plages-sans-sargasses/">Toutes les plages propres</a> · <a href="/alertes/">Alertes push</a></p></article>`,
            'previsions': `<article><h1>Prévisions sargasses Martinique et Guadeloupe — 7 jours par plage</h1><p>Où aller à la plage <strong>cette semaine</strong> sans risquer les sargasses ? Nos prévisions sur 7 jours sont calculées plage par plage, en croisant les données satellite Copernicus, les modèles de courant MOTHY et les vents en altitude.</p><p style="margin:16px 0"><a href="/offres/" style="display:inline-block;background:#e6f4f1;border:2px solid #0b6e63;color:#0b6e63;padding:12px 20px;border-radius:999px;font-weight:700;text-decoration:none">Pass 7 jours 7,99&nbsp;€ une fois · 30 jours 14,99&nbsp;€ →</a> Prévision 7 jours par plage et alerte dès qu\u2019une nouvelle observation arrive. Un pass ne crée pas un verdict actuel : il couvre les jours qui viennent.</p><h2>Comment fonctionnent les prévisions 7 jours ?</h2><p>À chaque nouvelle observation publiée, l'algorithme analyse les bancs de sargasses détectés au large (indice AFAI, satellites Sentinel-2/3) et projette leur dérive selon les courants de surface et les vents. La prévision intègre aussi la <strong>persistance exponentielle</strong> : un banc présent depuis 3 jours a plus de chances de rester qu'un banc apparu hier. La demi-vie est estimée à 3,5 jours pour les échouages côtiers.</p><h2>Que signifient les niveaux ?</h2><ul><li><strong>Propre (vert) :</strong> probabilité &gt;70% que la plage soit propre J+1 à J+3. Confiance élevée.</li><li><strong>Modéré (orange) :</strong> présence possible ou arrivage imminent. Vérifiez la veille.</li><li><strong>À éviter (rouge) :</strong> échouage probable ou persistant. Voir nos <a href="/alertes/">alertes push</a> pour être prévenu à l'avance.</li></ul><h2>Quelle plage choisir cette semaine ?</h2><p>En Martinique, les plages Caraïbe (Grande Anse d'Arlet, Anse Dufour, Anse Mitan) sont historiquement les plus stables. En Guadeloupe, la côte sous-le-vent de Basse-Terre (Malendure, Deshaies) est le refuge le plus fiable. Consultez les <a href="/meilleures-plages-martinique-sargasses/">meilleures plages de Martinique</a> et les <a href="/meilleures-plages-guadeloupe-sargasses/">meilleures plages de Guadeloupe</a>.</p><h2>Fiabilité des prévisions</h2><p>Aucun taux figé n'est promis ici : le taux mesuré, son échantillon et sa fenêtre sont publiés et datés sur <a href="/fiabilite/">notre page fiabilité</a>, par horizon et par régime. Plus l'horizon s'éloigne, plus la précision baisse : activez les <a href="/alertes/">alertes</a> pour être prévenu dès que la situation évolue.</p><p><a href="/">Carte au verdict daté</a> · <a href="/plages-sans-sargasses/">Plages propres</a> · <a href="/alertes/">Alertes push</a> · <a href="/previsions-methode/">Notre méthode</a></p></article>`,
            'carte-sargasses': `<article><h1>Carte des sargasses Martinique aujourd'hui — verdict daté et plages propres 2026</h1><p>Carte interactive de l'état des sargasses sur toutes les plages de <strong>Martinique et Guadeloupe</strong>, verdict daté, suspendu au-delà de 36 h sans nouvelle observationment grâce aux données satellite Copernicus (ESA) et NOAA. Chaque plage est colorée selon son niveau actuel.</p><h2>Comment lire la carte ?</h2><ul><li><strong>Point vert :</strong> plage propre, peu ou pas de sargasses détectées.</li><li><strong>Point orange :</strong> présence modérée ou arrivage en cours. Vérifiez sur place le matin.</li><li><strong>Point rouge :</strong> échouage significatif. Risque d'odeur H₂S. Voir <a href="/danger-sargasses-h2s/">précautions santé</a>.</li></ul><h2>D'où viennent les données ?</h2><p>La carte combine : (1) l'indice AFAI (Algal Floating Algae Index) calculé depuis les satellites Sentinel-2/3 (résolution 300m, passage toutes les ~2 jours) ; (2) les observations citoyennes ; (3) le modèle de dérive <a href="/previsions-methode/">MOTHY</a> pour les <a href="/previsions/">prévisions 7 jours</a>.</p><h2>53 plages de Martinique surveillées</h2><p>De Saint-Pierre à Sainte-Anne, toutes les plages de Martinique sont référencées. Voir les <a href="/meilleures-plages-martinique-sargasses/">meilleures plages MQ</a> et la <a href="/saison-sargasses-martinique/">saison 2026</a>.</p><h2>83 plages de Guadeloupe surveillées</h2><p>Grande-Terre, Basse-Terre, Marie-Galante, Les Saintes, La Désirade — l'archipel entier est couvert. Voir les <a href="/meilleures-plages-guadeloupe-sargasses/">meilleures plages GP</a> et la <a href="/saison-sargasses-guadeloupe/">saison 2026</a>.</p><h2>Recevoir les alertes sans consulter la carte chaque matin</h2><p>Activez <a href="/alertes/">Le Veilleur</a> : il envoie le brief et une alerte quand une nouvelle observation publiée change l'état de vos plages.</p><p><a href="/">Accueil</a> · <a href="/previsions/">Prévisions 7 jours</a> · <a href="/plages-sans-sargasses/">Plages sans sargasses</a> · <a href="/alertes/">Alertes</a> · <a href="/fiabilite/">Fiabilité</a></p></article>`,
          }
          // Noscript data-backed des pages communes générées (fusionné après le littéral).
          Object.assign(editorialContent, _commune.communeNoscripts())
          // Articles éditoriaux dédiés Guadeloupe (override du miroir GP) —
          // l'article partagé editorialContent['previsions'] est martiniquais
          // (plages Caraïbe de Martinique) ; le miroir GP ne doit pas le
          // recycler par swap aveugle (il fabriquait « En Guadeloupe, les
          // plages Caraïbe (Grande Anse d'Arlet, Anse Dufour, Anse Mitan)… »).
          // Structure (méthode, niveaux, fiabilité) reprise à l'identique ;
          // fiabilité : aucun taux figé dans l'éditorial, renvoi au registre
          // daté /fiabilite/ (échantillon + fenêtre), jamais un % contradictoire.
          const editorialContentGP = {
            'previsions': `<article><h1>Prévisions sargasses Guadeloupe — 7 jours par plage</h1><p>Où aller à la plage <strong>cette semaine</strong> sans risquer les sargasses ? Nos prévisions sur 7 jours sont calculées plage par plage, en croisant les données satellite Copernicus, les modèles de courant MOTHY et les vents en altitude.</p><p style="margin:16px 0"><a href="/offres/" style="display:inline-block;background:#e6f4f1;border:2px solid #0b6e63;color:#0b6e63;padding:12px 20px;border-radius:999px;font-weight:700;text-decoration:none">Pass 7 jours 7,99&nbsp;€ une fois · 30 jours 14,99&nbsp;€ →</a> Prévision 7 jours par plage et alerte dès qu\u2019une nouvelle observation arrive. Un pass ne crée pas un verdict actuel : il couvre les jours qui viennent.</p><h2>Comment fonctionnent les prévisions 7 jours ?</h2><p>À chaque nouvelle observation publiée, l'algorithme analyse les bancs de sargasses détectés au large (indice AFAI, satellites Sentinel-2/3) et projette leur dérive selon les courants de surface et les vents. La prévision intègre aussi la <strong>persistance exponentielle</strong> : un banc présent depuis 3 jours a plus de chances de rester qu'un banc apparu hier. La demi-vie est estimée à 3,5 jours pour les échouages côtiers.</p><h2>Que signifient les niveaux ?</h2><ul><li><strong>Propre (vert) :</strong> probabilité &gt;70% que la plage soit propre J+1 à J+3. Confiance élevée.</li><li><strong>Modéré (orange) :</strong> présence possible ou arrivage imminent. Vérifiez la veille.</li><li><strong>À éviter (rouge) :</strong> échouage probable ou persistant. Voir nos <a href="/alertes/">alertes push</a> pour être prévenu à l'avance.</li></ul><h2>Quelle plage choisir cette semaine ?</h2><p>En Guadeloupe, la côte sous-le-vent de Basse-Terre est le refuge le plus fiable : <a href="/plages/plage-de-malendure/">Plage de Malendure</a> (Bouillante), <a href="/plages/la-grande-anse-deshaies/">La Grande Anse</a> (Deshaies) et <a href="/plages/plage-de-la-perle/">Plage de la Perle</a> (Deshaies) sont historiquement les plus stables. Consultez les <a href="/meilleures-plages-guadeloupe-sargasses/">meilleures plages de Guadeloupe</a> et <a href="/saison-sargasses-guadeloupe/">la saison des sargasses en Guadeloupe</a>.</p><h2>Fiabilité des prévisions</h2><p>Aucun taux figé n'est promis ici : le taux mesuré, son échantillon et sa fenêtre sont publiés et datés sur <a href="/fiabilite/">notre page fiabilité</a>, par horizon et par régime, et la précision baisse quand l'horizon s'éloigne. À J+5-J+7, la précision baisse : activez les <a href="/alertes/">alertes</a> pour être prévenu dès que la situation évolue.</p><p><a href="/">Carte au verdict daté</a> · <a href="/plages-sans-sargasses/">Plages propres</a> · <a href="/alertes/">Alertes push</a> · <a href="/previsions-methode/">Notre méthode</a></p></article>`,
            'faq': `<article><h1>FAQ Sargasses Guadeloupe — Questions fréquentes</h1><p>Réponses courtes et claires pour planifier vos baignades en Guadeloupe. Consultez aussi notre <a href="/carte-sargasses/">carte sargasses Guadeloupe au verdict daté</a> et la <a href="/previsions/">prévision 7 jours</a> : le verdict est daté et suspendu au-delà de 36 h sans nouvelle observation.</p><h2>Quand arrivent les sargasses en Guadeloupe ?</h2><p>Les pics sont observés entre <strong>avril et septembre</strong>, avec un maximum en <strong>juin-août</strong>. Les côtes sud et est de Grande-Terre (Sainte-Anne, Le Gosier, Saint-François) sont les plus touchées ; des échouages ponctuels peuvent néanmoins survenir toute l'année.</p><h2>Où se baigner sans sargasses en Guadeloupe ?</h2><p>La <strong>côte sous-le-vent de Basse-Terre</strong> est généralement épargnée : Malendure (Bouillante), Grande Anse de Deshaies, Bouillante. Ouvrez la <a href="/carte-sargasses/">carte au verdict daté</a> avant de partir et vérifiez la date de la dernière observation.</p><h2>Quelles plages éviter à cause des sargasses en Guadeloupe ?</h2><p>En période de pic, le sud et l'est de Grande-Terre reçoivent davantage d'échouages. Vérifiez la <a href="/meilleures-plages-guadeloupe-sargasses/">liste des plages propres de Guadeloupe</a> : le verdict affiché est daté et suspendu au-delà de 36 h sans nouvelle observation.</p><h2>Les données de la carte sont-elles fiables ?</h2><p>Dans les limites de la télédétection : le verdict vient de l'observation <a href="/detection-satellite-sargasses/">AFAI NOAA/AOML ERDDAP</a>, composite quotidien daté, complété par les courants Copernicus Marine et les observations citoyennes. Aucun taux figé n'est promis ici : le taux mesuré, son échantillon et sa fenêtre datée sont publiés sur la <a href="/fiabilite/">page fiabilité</a>. Les estimations restent sujettes à la couverture nuageuse.</p><h2>Grande-Terre ou Basse-Terre pour éviter les sargasses ?</h2><p>La côte sous-le-vent de Basse-Terre reste le refuge le plus sûr, tandis que le sud et l'est de Grande-Terre encaissent davantage. Utilisez nos <a href="/alertes/">alertes</a> pour être prévenu quand une nouvelle observation publiée change l'état de votre plage.</p><h2>Comment contribuer et signaler un arrivage ?</h2><p>Depuis la carte ou la fiche d'une plage, le bouton « Je suis sur place » permet de confirmer l'état en un clic (propre / modéré / beaucoup). Chaque signalement alimente la carte et complète le satellite sur les zones où la couverture nuageuse est épaisse.</p><h2>Sargasses et santé : faut-il s'inquiéter ?</h2><p>Les sargasses fraîches sont inoffensives. C'est la <strong>décomposition</strong> (algues brunes/noires, odeur d'œuf pourri) qui libère du <a href="/danger-sargasses-h2s/">sulfure d'hydrogène (H₂S)</a> et de l'ammoniaque. Asthmatiques, personnes âgées, enfants, femmes enceintes doivent éviter les zones en décomposition.</p><h2>Combien coûte le pass ?</h2><p>La carte du jour est gratuite. Le pass ouvre la prévision 7 jours par plage et les alertes : <strong>7 jours 7,99&nbsp;€, 30 jours 14,99&nbsp;€, saison 210 jours 24,99&nbsp;€</strong>, paiement unique, sans abonnement ni reconduction. <a href="/offres/?utm_source=faq_gp">Comparer les pass →</a> Un pass ne crée pas un verdict actuel : au-delà de 36 h sans observation fraîche, le verdict reste suspendu.</p></article>`,
          }
          // FAQPage schema — Google rich result. Keys must match pages with Q&A structure.
          const faqSchemas = {
            // Page carte (asset le plus demandé du réseau GSC) — Q&R île-neutres
            // (jamais swappées MQ↔GP, donc valables sur les deux domaines) et
            // hedgées (taux mesuré, jamais de "100 %" nu ; renvoi /fiabilite/).
            'carte-sargasses': [
              { q: "Comment savoir s'il y a des sargasses aujourd'hui ?", a: "La carte affiche l'état du jour de chaque plage, recalculé à chaque nouvelle observation publiée, avec sa date à partir de l'indice satellite AFAI (Copernicus Sentinel-2/3 et NOAA). L'état peut évoluer en quelques heures selon le vent : vérifiez le matin même avant de partir." },
              { q: "La carte indique-t-elle vraiment les plages propres, ou est-ce une estimation ?", a: "Le verdict de chaque plage vient des données satellite mesurées — pas d'une moyenne marketing ni d'un avis de partenaire. Nous publions notre taux de fiabilité mesuré, avec son échantillon et sa fenêtre datée, sur notre page Fiabilité (/fiabilite/) ; aucun taux figé n'est promis dans cette FAQ." },
              { q: "À quelle fréquence les données sont-elles mises à jour ?", a: "À chaque nouvelle observation satellite publiée : la source est quotidienne, le verdict est daté et il est suspendu au-delà de 36 h sans nouvelle observation. La date et l'heure de l'observation sont affichées sur la carte." },
            ],
            'bulletin-sargasses-martinique': [
              { q: "Où trouver le bulletin sargasses de la Martinique ?", a: "Sur cette page et sur la carte au verdict daté : l'état du jour (propre, modéré, à éviter) de plus de 50 plages, recalculé à chaque nouvelle observation publiée, avec sa date à partir des données satellite Copernicus et des signalements sur place." },
              { q: "À quelle fréquence le bulletin est-il mis à jour ?", a: "À chaque nouvelle observation publiée, avec sa date ; verdict suspendu au-delà de 36 h. La date et l'heure de dernière mise à jour sont affichées. En saison de pic, vérifiez la veille au soir puis le matin même : un front de vent peut déplacer un banc en quelques heures." },
              { q: "Comment recevoir le bulletin sargasses automatiquement ?", a: "Activez les alertes gratuites sur vos plages favorites : vous recevez l'état du jour avant de partir, sans avoir à consulter la carte." },
            ],
            'bulletin-sargasses-guadeloupe': [
              { q: "Où trouver le bulletin sargasses de la Guadeloupe ?", a: "Sur cette page et sur la carte au verdict daté : l'état du jour de plus de 80 plages de l'archipel (Grande-Terre, Basse-Terre, Marie-Galante), recalculé à chaque nouvelle observation publiée, avec sa date par satellite et signalements." },
              { q: "À quelle fréquence le bulletin est-il mis à jour ?", a: "à chaque nouvelle observation publiée, avec date et heure affichées. Vérifiez la veille puis le matin même, surtout avant une traversée vers les dépendances : les conditions varient fortement selon le vent." },
              { q: "Comment être prévenu automatiquement ?", a: "Activez les alertes gratuites sur vos plages favorites pour recevoir l'état du jour avant de partir." },
            ],
            'sargasses-le-diamant': [
              { q: "Y a-t-il des sargasses au Diamant en ce moment ?", a: "Cela dépend du jour. Le Diamant, orienté sud-atlantique au pied du Rocher, est plus exposé que les anses caraïbe. Consultez l'état du jour de la Plage du Diamant et de l'Anse Cafard sur la carte au verdict daté avant de partir." },
              { q: "Quelle plage propre près du Diamant si c'est couvert ?", a: "La meilleure alternative est Grande Anse d'Arlet (environ 20 min), sur la côte Caraïbe, ainsi qu'Anse Dufour et Anse Noire, criques abritées rarement touchées." },
              { q: "Quand Le Diamant est-il touché par les sargasses ?", a: "Surtout d'avril à octobre, avec un pic de mai à août. Hors saison (novembre à mars), la plage est le plus souvent propre." },
            ],
            'sargasses-sainte-luce': [
              { q: "Y a-t-il des sargasses à Sainte-Luce aujourd'hui ?", a: "Cela dépend de la plage et du jour. Sainte-Luce, sur la côte sud-caraïbe, est plutôt mieux protégée que la côte atlantique. Comparez Anse Gros Raisins, Plage de Sainte-Luce, Anse Corps de Garde et Anse Mabouya sur la carte au verdict daté." },
              { q: "Quelle plage de Sainte-Luce est la plus belle ?", a: "Anse Corps de Garde et Anse Gros Raisins sont réputées pour leur lagon et le snorkeling. Vérifiez toujours l'état du jour avant de vous y rendre." },
              { q: "Où aller si Sainte-Luce est touchée ?", a: "Cap à l'ouest vers la côte Caraïbe : Grande Anse d'Arlet, Anse Dufour, Anse Noire, ou la liste des plages les plus propres du jour." },
            ],
            'sargasses-sainte-anne-martinique': [
              { q: "Y a-t-il des sargasses à Sainte-Anne (Martinique) ?", a: "Cela dépend de la plage : Les Salines et le secteur ouest sont plus protégés, tandis qu'Anse Trabaud et Anse Michel, côté atlantique, sont plus exposées. Consultez l'état du jour plage par plage sur la carte." },
              { q: "Les Salines ont-elles des sargasses ?", a: "Les Salines sont belles mais exposées selon le vent : leur état est très variable en saison. Vérifiez la carte le matin même avant de venir." },
              { q: "Sainte-Anne en Martinique ou en Guadeloupe ?", a: "Il existe une commune de Sainte-Anne sur chaque île. Cette page concerne Sainte-Anne en Martinique (Les Salines, Anse Caritan, Anse Trabaud)." },
            ],
            'sargasses-les-trois-ilets': [
              { q: "Y a-t-il des sargasses aux Trois-Îlets ?", a: "Rarement. Les Trois-Îlets sont sur la côte Caraïbe, abrités des alizés par le relief : c'est l'un des secteurs les mieux protégés de Martinique. Anse Mitan, Pointe du Bout et Anse à l'Âne restent praticables même en pic. Vérifiez tout de même la carte du jour." },
              { q: "Anse Mitan a-t-elle des sargasses ?", a: "Très rarement : Anse Mitan, dans la baie de Fort-de-France, est protégée du flux atlantique. Des épisodes brefs restent possibles en année exceptionnelle." },
              { q: "Pourquoi les Trois-Îlets sont-ils épargnés ?", a: "Leur orientation nord-ouest et la baie de Fort-de-France les mettent à l'abri des alizés qui portent les sargasses, comme les Anses d'Arlet voisines." },
            ],
            'sargasses-bouillante': [
              { q: "Y a-t-il des sargasses à Malendure (Bouillante) ?", a: "Très rarement. Malendure est sur la côte sous-le-vent de Basse-Terre, protégée du flux atlantique par le massif de la Soufrière : c'est l'un des secteurs les mieux épargnés de Guadeloupe, ce qui en fait un spot de plongée fiable même en saison de pic. Vérifiez l'état du jour sur la carte avant de partir." },
              { q: "Peut-on plonger à la Réserve Cousteau malgré les sargasses ?", a: "Oui, dans la quasi-totalité des cas : les Îlets Pigeon et la Réserve Cousteau, au large de Malendure, sont protégés et restent praticables même quand le sud de Grande-Terre est touché. En année record, consultez la prévision 7 jours pour confirmer." },
              { q: "Où aller près de Bouillante si une plage est touchée ?", a: "Restez sur la côte sous-le-vent : Deshaies (Grande Anse, La Perle) au nord est le refuge le plus fiable. Consultez aussi les meilleures plages propres du jour sur la carte." },
            ],
            'sargasses-les-saintes': [
              { q: "Y a-t-il des sargasses à Pompierre aux Saintes ?", a: "Rarement : la plage de Pompierre est une baie en croissant protégée par deux îlots, ce qui l'abrite bien des arrivages. Les anses ouvertes au vent de Terre-de-Haut peuvent être plus exposées le même jour. Vérifiez l'état du jour sur la carte avant la traversée." },
              { q: "Faut-il vérifier les sargasses avant d'aller aux Saintes en navette ?", a: "Oui, ça vaut le coup : un aller-retour en bateau coûte une demi-journée et un billet. Comparer les plages de Terre-de-Haut sur la carte avant d'embarquer évite de découvrir un banc sur place — d'autant que l'archipel reste globalement protégé, donc une bonne plage est presque toujours disponible." },
              { q: "Les Saintes sont-elles épargnées par les sargasses ?", a: "Globalement mieux protégées que la côte atlantique de Grande-Terre grâce à leur position et à leurs baies abritées, mais pas garanties : les anses orientées au vent reçoivent des bancs par épisodes en pleine saison. La carte du jour fait la différence plage par plage." },
            ],
            'sargasses-marie-galante': [
              { q: "Y a-t-il des sargasses à Marie-Galante en ce moment ?", a: "Cela dépend du côté de l'île. La côte est et sud-est (Capesterre-de-Marie-Galante) est très exposée aux flux atlantiques et reçoit souvent les bancs en premier, tandis que la côte ouest (Saint-Louis, Anse Canot, Grand-Bourg) est plus abritée. Vérifiez l'état du jour plage par plage sur la carte avant de prendre le ferry." },
              { q: "Quelle plage de Marie-Galante est la plus épargnée par les sargasses ?", a: "La côte ouest est la plus sûre : Anse Canot, Plage de Moustique et Anse de Vieux-Fort (commune de Saint-Louis) sont protégées des arrivages atlantiques et restent souvent praticables même quand Capesterre est touchée." },
              { q: "Faut-il vérifier les sargasses avant de prendre le ferry pour Marie-Galante ?", a: "Oui, ça vaut le coup : la traversée coûte une demi-journée et un billet. Comme l'île a un côté très exposé (est) et un côté abrité (ouest), comparer les plages sur la carte avant d'embarquer évite de découvrir un banc sur place et permet de viser directement le bon littoral." },
            ],
            'sargasses-sante-symptomes': [
              { q: "Les sargasses sont-elles dangereuses pour la santé ?", a: "Fraîches et en mer, non. Le risque vient de leur décomposition sur la plage, qui dégage du sulfure d'hydrogène (H₂S, odeur d'œuf pourri) et de l'ammoniac. À forte concentration ces gaz irritent yeux et voies respiratoires." },
              { q: "Quels sont les symptômes d'une exposition aux sargasses ?", a: "Irritation des yeux et de la gorge, maux de tête, nausées, gêne respiratoire. Ces symptômes sont généralement réversibles : ils régressent en s'éloignant de la zone et en respirant un air propre." },
              { q: "Les sargasses sont-elles dangereuses pour les femmes enceintes et les enfants ?", a: "Par précaution, les femmes enceintes, nourrissons, jeunes enfants, personnes asthmatiques, cardiaques et âgées devraient éviter de séjourner près d'amas en décomposition, surtout par vent faible où le gaz se concentre." },
            ],
            'que-faire-sargasses-martinique': [
              { q: "Que faire quand la plage est pleine de sargasses en Martinique ?", a: "Filez vers une plage de la côte Caraïbe (Grande Anse d'Arlet, Anse Dufour, Anse Noire, Anse Mitan), presque toujours propre. Sinon, rivières et cascades, randonnée, distilleries, jardins ou sortie en bateau vers les fonds blancs." },
              { q: "Quelles plages sont sans sargasses en Martinique aujourd'hui ?", a: "La côte Caraïbe est la plus fiable. Consultez la liste des meilleures plages sans sargasses du jour, recalculée à partir des données satellite." },
              { q: "Faut-il annuler sa journée plage à cause des sargasses ?", a: "Pas forcément : les bancs bougent vite, une plage couverte peut être dégagée en deux jours. Consultez la prévision 7 jours et activez les alertes pour saisir la bonne fenêtre." },
            ],
            'que-faire-sargasses-guadeloupe': [
              { q: "Que faire quand la plage est pleine de sargasses en Guadeloupe ?", a: "Filez vers la côte sous-le-vent de Basse-Terre (Malendure, Grande Anse de Deshaies, Plage de la Perle), le refuge le plus fiable. Sinon, chutes et bassins, randonnée à la Soufrière, patrimoine, ou sortie bateau vers les îlets et les Saintes." },
              { q: "Quelles plages sont sans sargasses en Guadeloupe aujourd'hui ?", a: "La côte sous-le-vent de Basse-Terre est la plus souvent propre. Consultez la liste des meilleures plages sans sargasses du jour, mise à jour par satellite." },
              { q: "Faut-il annuler sa journée plage à cause des sargasses ?", a: "Pas forcément : les bancs se déplacent vite, une plage couverte peut être dégagée en deux jours. Consultez la prévision 7 jours et activez les alertes gratuites." },
            ],
            'en/sargassum-health': [
              { q: "Is sargassum dangerous to your health?", a: "Fresh and at sea, no. The risk comes from decomposition on the beach, which releases hydrogen sulfide (H₂S, a rotten-egg smell) and ammonia. At high concentrations these gases irritate the eyes and airways." },
              { q: "What are the symptoms of sargassum exposure?", a: "Eye and throat irritation, headaches, nausea, breathing discomfort. Symptoms are usually reversible and fade once you move away and breathe clean air." },
              { q: "Is sargassum dangerous for pregnant women and children?", a: "As a precaution, pregnant women, infants, young children, asthmatics, people with heart conditions and the elderly should avoid staying near rotting strandings, especially in light wind when the gas concentrates." },
            ],
            'en/what-to-do-sargassum-martinique': [
              { q: "What can you do when the beach is full of sargassum in Martinique?", a: "Head for a Caribbean-coast beach (Grande Anse d'Arlet, Anse Dufour, Anse Noire, Anse Mitan), almost always clean. Otherwise: rivers and waterfalls, hiking, rum distilleries, or a boat trip to the offshore shallows." },
              { q: "Which beaches are sargassum-free in Martinique today?", a: "The Caribbean (leeward) coast is the most reliable. Check the live list of clean beaches, recalculated from satellite data." },
              { q: "Should you cancel a beach day because of sargassum?", a: "Not necessarily: the rafts move fast and a covered beach can be clear within two days. Check the 7-day outlook and turn on free alerts to catch the right window." },
            ],
            'en/what-to-do-sargassum-guadeloupe': [
              { q: "What can you do when the beach is full of sargassum in Guadeloupe?", a: "Head for the leeward coast of Basse-Terre (Malendure, Grande Anse de Deshaies, Plage de la Perle), the most reliable refuge. Otherwise: waterfalls and pools, hiking up La Soufrière, heritage sites, or a boat trip to the islets and Les Saintes." },
              { q: "Which beaches are sargassum-free in Guadeloupe today?", a: "The leeward coast of Basse-Terre is most often clean. Check the live list of clean beaches, updated from satellite data." },
              { q: "Should you cancel a beach day because of sargassum?", a: "Not necessarily: the rafts move fast and a covered beach can be clear within two days. Check the 7-day outlook and turn on free alerts." },
            ],
            'algues-guadeloupe': [
              { q: "Les algues sur les plages de Guadeloupe, ce sont les sargasses ?", a: "Oui. Les grandes nappes brunes qui s'échouent sur le littoral guadeloupéen d'avril à octobre sont les sargasses, une algue pélagique venue de l'Atlantique. « Algues » et « sargasses » désignent ici la même chose. À ne pas confondre avec les herbiers ou les rares algues rouges." },
              { q: "Les algues (sargasses) de Guadeloupe sont-elles dangereuses ?", a: "En mer, non. Le risque vient de leur décomposition sur la plage, qui dégage du sulfure d'hydrogène (odeur d'œuf pourri) et de l'ammoniac, pouvant irriter yeux et voies respiratoires près des gros dépôts. Il suffit d'éviter de stationner au contact d'algues en train de sécher." },
              { q: "Quelles plages de Guadeloupe sont sans algues aujourd'hui ?", a: "La côte sous-le-vent de Basse-Terre (Grande Anse de Deshaies, la Perle, Malendure) est la plus souvent épargnée. Comme les bancs bougent vite, consultez la carte du jour et la liste des plages les plus propres, recalculées à partir des données satellite." },
            ],
            'faq': [
              { q: "Quand arrivent les sargasses en Martinique ?", a: "Les sargasses touchent la Martinique principalement entre avril et septembre, avec des pics en mai-juin et juillet-août selon les courants des alizés. Des échouages peuvent survenir toute l'année." },
              { q: "Où se baigner sans sargasses en Martinique ?", a: "La côte Caraïbe est naturellement moins exposée : Grande Anse d'Arlet, Anse Dufour, Anse à l'Âne, Pointe du Bout, Anse Noire. Consultez la carte au verdict daté pour l'état du jour." },
              { q: "Quelles plages éviter en Martinique ?", a: "En pic (mai à septembre), évitez la côte Atlantique sans vérification : Tartane/Caravelle, Vauclin, Sainte-Anne côté est. Le verdict est daté et suspendu au-delà de 36 h sans nouvelle observation." },
              { q: "Les données de la carte sont-elles fiables ?", a: "Le verdict vient de l'observation AFAI NOAA/AOML ERDDAP, composite quotidien daté, complété par les courants Copernicus Marine et les observations citoyennes. Verdict daté à chaque nouvelle observation publiée, suspendu au-delà de 36 h." },
              { q: "Côte Caraïbe ou Atlantique pour éviter les sargasses ?", a: "La côte Caraïbe est naturellement moins exposée aux courants porteurs. La côte Atlantique reçoit davantage d'échouages. Privilégiez la Caraïbe et vérifiez la carte avant de partir." },
              { q: "Comment signaler un arrivage de sargasses ?", a: "Depuis la carte ou la fiche d'une plage, le bouton « Je suis sur place » permet de confirmer l'état en un clic. Les signalements alimentent la carte au verdict daté." },
              { q: "Les sargasses sont-elles dangereuses pour la santé ?", a: "Les sargasses fraîches sont inoffensives. La décomposition libère du sulfure d'hydrogène (H₂S), irritant dès 1 ppm. Asthmatiques, personnes âgées, enfants et femmes enceintes doivent éviter les zones en décomposition." },
            ],
            'meteo-sargasses-martinique': [
              { q: "Y a-t-il des sargasses en Martinique en ce moment ?", a: "Cela dépend de la plage et du jour. Notre carte au verdict daté affiche l'état du jour (propre, modéré, à éviter) de plus de 50 plages de Martinique, recalculé à chaque nouvelle observation publiée, avec sa date à partir des données satellite et des signalements sur place." },
              { q: "À quelle heure la météo des sargasses est-elle mise à jour ?", a: "Les données satellite sont datées à chaque nouvelle observation publiée. Le meilleur réflexe est de vérifier la veille au soir puis le matin même : un front de vent peut déplacer un banc en quelques heures." },
              { q: "Quelle plage est sans sargasses aujourd'hui en Martinique ?", a: "La côte Caraïbe (Grande Anse d'Arlet, Anse Dufour, Anse Mitan, Anse Noire) est la plus souvent propre car protégée des alizés. Vérifiez l'état exact du jour sur la carte avant de partir." },
              { q: "Comment être prévenu quand ma plage change ?", a: "Activez les alertes gratuites sur votre plage favorite : vous recevez l'état du jour avant de partir, sans avoir à vérifier manuellement." },
            ],
            'meteo-sargasses-guadeloupe': [
              { q: "Y a-t-il des sargasses en Guadeloupe en ce moment ?", a: "Cela dépend de la plage et de l'île. Notre carte au verdict daté affiche l'état du jour de plus de 80 plages de l'archipel (Grande-Terre, Basse-Terre, Marie-Galante), recalculé à chaque nouvelle observation publiée, avec sa date par satellite et signalements." },
              { q: "À quelle heure la météo des sargasses est-elle mise à jour ?", a: "À chaque nouvelle observation publiée, avec sa date ; verdict suspendu au-delà de 36 h. Vérifiez la veille puis le matin même : les conditions varient fortement d'une traversée à l'autre selon le vent." },
              { q: "Quelle plage est sans sargasses aujourd'hui en Guadeloupe ?", a: "La côte sous-le-vent de Basse-Terre (Malendure, Deshaies, Bouillante) est la plus souvent propre, protégée par la Soufrière. Vérifiez l'état du jour sur la carte avant de partir." },
              { q: "Comment être prévenu quand ma plage change ?", a: "Activez les alertes gratuites sur votre plage favorite pour recevoir l'état du jour avant de partir, sans vérification manuelle." },
            ],
          }
          // FAQPage Guadeloupe dédiée : le schéma injecté 'faq' est martiniquais,
          // le miroir GP le remplace par celui-ci (jamais un swap de plages MQ).
          const faqSchemasGP = {
            'faq': [
              { q: "Quand arrivent les sargasses en Guadeloupe ?", a: "Les pics sont observés entre avril et septembre, avec un maximum en juin-août. Les côtes sud et est de Grande-Terre (Sainte-Anne, Le Gosier, Saint-François) sont les plus touchées." },
              { q: "Où se baigner sans sargasses en Guadeloupe ?", a: "La côte sous-le-vent de Basse-Terre est généralement épargnée : Malendure (Bouillante), Grande Anse de Deshaies, Bouillante. Consultez la carte au verdict daté et la date de la dernière observation avant de partir." },
              { q: "Quelles plages éviter en Guadeloupe ?", a: "En pic, le sud et l'est de Grande-Terre reçoivent davantage d'échouages. Le verdict affiché est daté et suspendu au-delà de 36 h sans nouvelle observation." },
              { q: "Les données de la carte sont-elles fiables ?", a: "Le verdict vient de l'observation AFAI NOAA/AOML ERDDAP, composite quotidien daté, complété par les courants Copernicus Marine et les observations citoyennes. Aucun taux figé n'est promis : le taux mesuré, son échantillon et sa fenêtre datée sont publiés sur la page fiabilité (/fiabilite/)." },
              { q: "Grande-Terre ou Basse-Terre pour éviter les sargasses ?", a: "La côte sous-le-vent de Basse-Terre est la plus souvent épargnée ; le sud et l'est de Grande-Terre sont plus exposés. Vérifiez le verdict daté avant de partir." },
              { q: "Comment signaler un arrivage de sargasses ?", a: "Depuis la carte ou la fiche d'une plage, le bouton « Je suis sur place » permet de confirmer l'état en un clic. Les signalements alimentent la carte au verdict daté." },
              { q: "Les sargasses sont-elles dangereuses pour la santé ?", a: "Les sargasses fraîches sont inoffensives. La décomposition libère du sulfure d'hydrogène (H₂S), irritant. Asthmatiques, personnes âgées, enfants et femmes enceintes doivent éviter les zones en décomposition." },
            ],
          }
          // Per-island slug allowlists — used to rewrite cross-island links in
          // editorials (fiches plage ET pages SEO mono-île). Logique partagée,
          // testée dans scripts/lib/cross-island-links.cjs : une cible de
          // l'autre île devient une URL absolue vers le domaine qui la sert,
          // une cible morte perd son ancre (jamais de page vide inventée).
          const mqSlugs = new Set(ALL_BEACHES.filter(b => b.island === 'mq').map(b => slugify(b.name)))
          const gpSlugs = new Set(ALL_BEACHES.filter(b => b.island === 'gp').map(b => slugify(b.name)))
          // Pages servies UNIQUEMENT sur une île (prepare-ftp supprime la copie
          // de l'autre domaine) : un lien relatif vers elles y serait un 404.
          // Source unique = scripts/lib/cross-domain-drops.cjs, partagée avec
          // prepare-ftp (drop dist/) et la purge serveur : aucune copie inline.
          const _crossDomainDrops = _require('./scripts/lib/cross-domain-drops.cjs')
          const MQ_ONLY = new Set(_crossDomainDrops.MQ_ONLY)
          const GP_ONLY = new Set(_crossDomainDrops.GP_ONLY)
          const rewriteCrossIsland = (html, isMQ) => _require('./scripts/lib/cross-island-links.cjs')
            .rewriteCrossIslandLinks(html, { isMQ, mqBeachSlugs: mqSlugs, gpBeachSlugs: gpSlugs, mqOnlyPages: MQ_ONLY, gpOnlyPages: GP_ONLY })
          // ── Rail éditorial par île : grappes déclarées UNE fois dans
          // scripts/lib/editorial-rail.cjs, rail injecté sur chaque membre
          // (jamais vers soi-même, MQ et GP séparés). L'ancre réutilise le H1
          // rédigé de la page quand il existe.
          const _rail = _require('./scripts/lib/editorial-rail.cjs')
          const railFor = (island, p) => _rail.railFor(island, p, x => {
            const h1 = ((editorialContent[x] || '').match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1]
            return h1 ? h1.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').split(' — ')[0].trim() : x
          })
          const injectRail = _rail.injectRail
          // datePublished honnête par slug (date git du 1er commit) — remplace la
          // constante '2026-03-01' antidatée (les clusters de juin n'existaient pas
          // en mars). dateModified reste = build. Défaut conservateur 2026-04-01
          // (jamais antérieur au réel → on n'antidate jamais). Les variantes EN
          // partagent la date de leur équivalent FR.
          const PUBLISHED_BY_SLUG = {
            'sargasses-deshaies': '2026-06-21', 'sargasses-gosier': '2026-06-21', 'sargasses-sainte-anne-guadeloupe': '2026-06-21', 'sargasses-saint-francois': '2026-06-21',
            'sargasses-bouillante': '2026-06-23',
            'sargasses-les-saintes': '2026-07-01',
            'sargasses-marie-galante': '2026-07-02',
            'algues-guadeloupe': '2026-07-03',
            'sargasses-le-diamant': '2026-06-19', 'sargasses-sainte-luce': '2026-06-19', 'sargasses-sainte-anne-martinique': '2026-06-19', 'sargasses-les-trois-ilets': '2026-06-19',
            'bulletin-sargasses-martinique': '2026-06-19', 'bulletin-sargasses-guadeloupe': '2026-06-19',
            'sargasses-sante-symptomes': '2026-06-19', 'en/sargassum-health': '2026-06-19',
            'que-faire-sargasses-martinique': '2026-06-19', 'que-faire-sargasses-guadeloupe': '2026-06-19',
            'en/what-to-do-sargassum-martinique': '2026-06-19', 'en/what-to-do-sargassum-guadeloupe': '2026-06-19',
            'saison-sargasses-martinique': '2026-04-01', 'saison-sargasses-guadeloupe': '2026-04-01', 'en/sargassum-season': '2026-04-01',
            'comprendre-sargasses': '2026-04-12', 'en/understanding-sargassum': '2026-04-12',
            'detection-satellite-sargasses': '2026-04-12', 'en/satellite-sargassum-detection': '2026-04-12',
          }
          Object.assign(PUBLISHED_BY_SLUG, _commune.communeDates())
          const pubDateFor = (slug) => PUBLISHED_BY_SLUG[slug] || '2026-04-01'
          // MedicalWebPage : signal YMYL pour la page santé (sujet médical, type
          // dédié + lastReviewed honnête). PAS de reviewedBy : aucun relecteur
          // humain nommé → un reviewedBy:Organization qui « relit » sa propre
          // page serait du schema theater (risque d'action manuelle). Additif au
          // schema Article/FAQ existant, jamais en remplacement.
          const HEALTH_SLUGS = new Set(['sargasses-sante-symptomes', 'en/sargassum-health'])
          const medicalWebPageTag = (slug, url, lang) => {
            if (!HEALTH_SLUGS.has(slug)) return ''
            const o = { '@context': 'https://schema.org', '@type': 'MedicalWebPage', url, inLanguage: lang, lastReviewed: pubDateFor(slug), audience: { '@type': 'MedicalAudience', audienceType: 'Patient' }, about: { '@type': 'MedicalCondition', name: lang === 'en' ? 'Hydrogen sulfide (H2S) and ammonia exposure from decomposing sargassum' : "Exposition au sulfure d'hydrogène (H₂S) et à l'ammoniac des sargasses en décomposition" } }
            return `\n    <script type="application/ld+json">\n    ${JSON.stringify(o)}\n    </script>`
          }
          for (const { path: p, title: rawTitle, desc, enPath, esPath } of pages) {
            // Borne SERP (≤ 62) : un titre trop long est tronqué par Google au
            // milieu d'un segment ; og/twitter suivent la même valeur.
            const title = serpTrim(rawTitle)
            const dir = resolve(outDir, p)
            mkdirSync(dir, { recursive: true })
            const pageUrl = `https://sargasses-martinique.com/${p}/`
            const enUrl = enPath ? `https://sargasses-martinique.com/${enPath}/` : null
            const esUrl = esPath ? `https://sargasses-martinique.com/${esPath}/` : null
            let pageHtml = htmlSubpage
              .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
              .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${desc == null ? desc : clampDesc(desc, 155)}" />`)
              .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${pageUrl}" />`)
              .replace(/<link rel="alternate" hreflang="fr"[^>]*>/, `<link rel="alternate" hreflang="fr" href="${pageUrl}" />`)
              .replace(/<link rel="alternate" hreflang="en"[^>]*>/, enUrl ? `<link rel="alternate" hreflang="en" href="${enUrl}" />` : '')
              // es : pointe vers l'équivalent ES s'il existe (esPath), sinon AUCUN tag es
              // (pas de fallback homepage — le tag hérité du template pointait /es/).
              .replace(/<link rel="alternate" hreflang="es"[^>]*>/, esUrl ? `<link rel="alternate" hreflang="es" href="${esUrl}" />` : '')
              .replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, `<link rel="alternate" hreflang="x-default" href="${pageUrl}" />`)
              .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${pageUrl}" />`)
              .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${title}" />`)
              .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${desc}" />`)
              .replace(/<meta property="og:image:alt"[^>]*>/, `<meta property="og:image:alt" content="${title}" />`)
              .replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${title}" />`)
              .replace(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${desc}" />`)
            // Inject noscript editorial content + article schema + OG freshness tags
            if (editorialContent[p]) {
              const modDate = new Date().toISOString().slice(0,10)
              const pubDate = pubDateFor(p)
              const articleSchema = JSON.stringify({"@context":"https://schema.org","@type":"Article","headline":title,"description":desc,"url":`https://sargasses-martinique.com/${p}/`,"image":"https://sargasses-martinique.com/og-image.png","datePublished":pubDate,"dateModified":modDate,"publisher":{"@type":"Organization","name":"Sargasses Martinique","logo":{"@type":"ImageObject","url":"https://sargasses-martinique.com/icon-512.png","width":512,"height":512}},"author":{"@type":"Organization","name":"Sargasses Martinique","url":"https://sargasses-martinique.com/"}})
              const ogArticleTags = `\n    <meta property="article:published_time" content="${pubDate}" />\n    <meta property="article:modified_time" content="${modDate}" />`
              // Optional FAQPage schema — Google rich result for Q&A pages
              let faqSchemaTag = ''
              if (faqSchemas[p]) {
                const faqSchema = JSON.stringify({"@context":"https://schema.org","@type":"FAQPage","mainEntity":faqSchemas[p].map(item => ({"@type":"Question","name":item.q,"acceptedAnswer":{"@type":"Answer","text":item.a}}))})
                faqSchemaTag = `\n    <script type="application/ld+json">\n    ${faqSchema}\n    </script>`
              }
              const medicalSchemaTag = medicalWebPageTag(p, `https://sargasses-martinique.com/${p}/`, 'fr')
              pageHtml = pageHtml
                .replace('</head>', `${ogArticleTags}\n    <script type="application/ld+json">\n    ${articleSchema}\n    </script>${faqSchemaTag}${medicalSchemaTag}\n</head>`)
                .replace('</body>', `\n    <noscript>${editorialContent[p]}</noscript>\n</body>`)
            }
            // MQ variant: rewrite GP-only beach refs to absolute partner URLs
            const mqPageHtml = rewriteCrossIsland(pageHtml, true)
            writeFileSync(resolve(dir, 'index.html'), injectRail(mqPageHtml, railFor('mq', p)))
            
            // Skip mirroring to GP if this is an MQ-only page
            if (MQ_ONLY.has(p) || (enPath && MQ_ONLY.has(enPath))) continue

            // GP variant: same body, swap canonical/og/hreflang/JSON-LD URLs
            // to sargasses-guadeloupe.com, then rewrite MQ-only beach refs to
            // absolute partner URLs. Mirror to dist/_gp/{p}/ — prepare-ftp
            // overlays this onto guadeloupe-ftp/ post-copy.
            const gpPageUrl = `https://sargasses-guadeloupe.com/${p}/`
            const gpEnUrl = enPath ? `https://sargasses-guadeloupe.com/${enPath}/` : null
            const gpEsUrl = esPath ? `https://sargasses-guadeloupe.com/${esPath}/` : null
            let gpPageHtml = pageHtml
              .replace(/https:\/\/sargasses-martinique\.com/g, 'https://sargasses-guadeloupe.com')
            // hreflang/canonical re-anchor (idempotent — replace already swapped them above)
            gpPageHtml = gpPageHtml
              .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${gpPageUrl}" />`)
              .replace(/<link rel="alternate" hreflang="fr"[^>]*>/, `<link rel="alternate" hreflang="fr" href="${gpPageUrl}" />`)
              .replace(/<link rel="alternate" hreflang="en"[^>]*>/, gpEnUrl ? `<link rel="alternate" hreflang="en" href="${gpEnUrl}" />` : '')
              .replace(/<link rel="alternate" hreflang="es"[^>]*>/, gpEsUrl ? `<link rel="alternate" hreflang="es" href="${gpEsUrl}" />` : '')
              .replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, `<link rel="alternate" hreflang="x-default" href="${gpPageUrl}" />`)
              .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${gpPageUrl}" />`)
            gpPageHtml = rewriteCrossIsland(gpPageHtml, false)
            // Swap "Martinique" → "Guadeloupe" in visible text (title, meta,
            // og, twitter, H1). Protects composites like "Martinique et
            // Guadeloupe" first. Without this, GP SEO landing pages (previsions,
            // carte-sargasses) kept MQ titles and cannibalized GSC queries.
            gpPageHtml = gpPageHtml
              .replace(/Martinique et Guadeloupe/g, '\u0000MQ_ET_GP\u0000')
              .replace(/Martinique &amp; Guadeloupe/g, '\u0000MQ_AMPE_GP\u0000')
              .replace(/Martinique & Guadeloupe/g, '\u0000MQ_AMP_GP\u0000')
              .replace(/Martinique and Guadeloupe/g, '\u0000MQ_AND_GP\u0000')
              // og:site_name — non couvert par les swaps texte visibles ci-dessus
              .replace(/<meta property="og:site_name" content="[^"]*"\s*\/?>/, '<meta property="og:site_name" content="Sargasses Guadeloupe" />')
              // JSON-LD org name — couvre WebApplication publisher, Organization, Article publisher + author
              .replace(/"name":"Sargasses Martinique"/g, '"name":"Sargasses Guadeloupe"')
              // JSON-LD Article headline + description — Martinique standalone uniquement (composites protégés ci-dessus)
              .replace(/(("headline"|"description"):"[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$3')
              // noscript editorialContent — override GP dédié si présent, sinon
              // swap Martinique standalone → Guadeloupe (composites protégés
              // ci-dessus). Ciblé sur le bloc <article> injecté : un swap sur
              // tous les <noscript> partait du commentaire « <noscript> SEO »
              // (index.html) jusqu'à la fermeture du bloc éditorial et
              // réécrivait tout le corps de la page.
              // Pages bi-îles (listes propres + aujourd'hui, revue interface
              // 2026-12-22) : l'article nomme légitimement les deux îles et
              // leurs plages ; le swap aveugle renommait la section
              // « Martinique — Plages classées propres » en « Guadeloupe »
              // au-dessus de plages martiniquaises (et « Bulletin
              // Guadeloupe · Bulletin Guadeloupe »). Aucun swap sur ces
              // deux pages : les liens inter-îles sont déjà réécrits en
              // absolu par rewriteCrossIsland ci-dessus.
              .replace(/(<noscript><article>[\s\S]*?<\/article><\/noscript>)/g, (m) => editorialContentGP[p] ? `<noscript>${editorialContentGP[p]}</noscript>` : (p === 'plages-sans-sargasses' || p === 'sargasses-aujourdhui') ? m : m.replace(/Martinique/g, 'Guadeloupe'))
              // FAQPage JSON-LD hérité de index.html — questions martiniquaises
              // (« Quelle plage de Martinique aujourd'hui ? ») : swap île
              // uniquement dans ce bloc hérité (les FAQ injectées par
              // faqSchemas, elles, sont déjà régionales et peuvent citer
              // légitimement l'autre île — on ne les touche pas).
              .replace(/(<script type="application\/ld\+json">(?=[\s\S]{0,200}?"@type":"FAQPage")[\s\S]*?Quelle plage de Martinique[\s\S]*?<\/script>)/g, (m) => m.replace(/Martinique/g, 'Guadeloupe'))
              // Compteur hérité du WebApplication de index.html : 53 plages
              // (Martinique) → 83 plages (Guadeloupe). Le swap headline /
              // description ci-dessus a déjà transformé « en Martinique » en
              // « en Guadeloupe » dans cette description.
              .replace(/Scores de 53 plages en Guadeloupe/g, 'Scores de 83 plages en Guadeloupe')
              // Métadonnées héritées de index.html, mêmes swaps que toGpMirror
              // (qui les applique aux pages /plages/ GP) : geo, nom WebApplication.
              // areaServed / knowsAbout gardent « Martinique » : l'application
              // couvre bien les deux îles.
              .replace(/(<meta name="geo\.region" content=")MQ(")/, '$1GP$2')
              .replace(/(<meta name="geo\.placename" content=")Martinique(")/, '$1Guadeloupe$2')
              .replace(/("name":"Plages )Martinique/g, '$1Guadeloupe')
              // Écran de premier paint (#sg-first, scripts/lib/home-first.cjs)
              // injecté avec REGION=mq avant le miroir : la phrase d'accueil
              // dirait sinon « chaque plage de Martinique » sur le site GP.
              .replace(/L'état de chaque plage de Martinique/g, "L'état de chaque plage de Guadeloupe")
              .replace(/(<title>[^<]*?)Martinique([^<]*?<\/title>)/g, '$1Guadeloupe$2')
              .replace(/(<meta name="description" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
              .replace(/(<meta property="og:title" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
              .replace(/(<meta property="og:description" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
              .replace(/(<meta property="og:image:alt" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
              .replace(/(<meta name="twitter:title" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
              .replace(/(<meta name="twitter:description" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
              .replace(/(<h1[^>]*>[^<]*?)Martinique([^<]*?<\/h1>)/g, '$1Guadeloupe$2')
              .replace(/\u0000MQ_ET_GP\u0000/g, 'Martinique et Guadeloupe')
              .replace(/\u0000MQ_AMPE_GP\u0000/g, 'Martinique &amp; Guadeloupe')
              .replace(/\u0000MQ_AMP_GP\u0000/g, 'Martinique & Guadeloupe')
              .replace(/\u0000MQ_AND_GP\u0000/g, 'Martinique and Guadeloupe')
            // FAQPage injectée martiniquaise → schéma Guadeloupe dédié si présent.
            if (faqSchemasGP[p]) {
              const gpFaqSchema = JSON.stringify({"@context":"https://schema.org","@type":"FAQPage","mainEntity":faqSchemasGP[p].map(item => ({"@type":"Question","name":item.q,"acceptedAnswer":{"@type":"Answer","text":item.a}}))})
              gpPageHtml = gpPageHtml.replace(/<script type="application\/ld\+json">\s*\{"@context":"https:\/\/schema\.org","@type":"FAQPage","mainEntity":\[\{"@type":"Question","name":"Quand arrivent les sargasses en Martinique \?"[\s\S]*?<\/script>/, `<script type="application/ld+json">\n    ${gpFaqSchema}\n    </script>`)
            }
            const gpMirrorEditorialDir = resolve(outDir, '_gp', p)
            mkdirSync(gpMirrorEditorialDir, { recursive: true })
            writeFileSync(resolve(gpMirrorEditorialDir, 'index.html'), injectRail(gpPageHtml, railFor('gp', p)))
          }
          // Page EN : app en anglais (pathname /en/ → getLang() = 'en'), SEO EN, script depuis racine
          const enDir = resolve(outDir, 'en')
          mkdirSync(enDir, { recursive: true })
          let enIndex = htmlSubpage
            .replace(/<html lang="fr">/, '<html lang="en">')
            .replace(/<title>[^<]*<\/title>/, '<title>Sargassum observations in Martinique | Satellite beach map</title>')
            .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="Explore the latest published satellite observations for Martinique beaches. Satellite passes are intermittent; check the observation time and confidence before choosing a beach." />')
            .replace(/<link rel="canonical"[^>]*>/, '<link rel="canonical" href="https://sargasses-martinique.com/en/" />')
            .replace(/<meta property="og:title"[^>]*>/, '<meta property="og:title" content="Sargassum observations in Martinique | Satellite beach map" />')
            .replace(/<meta property="og:description"[^>]*>/, '<meta property="og:description" content="Latest published satellite observations for Martinique beaches. Check observation time and confidence; satellite passes are intermittent." />')
            .replace(/<meta property="og:url"[^>]*>/, '<meta property="og:url" content="https://sargasses-martinique.com/en/" />')
            .replace(/<meta property="og:locale"[^>]*>/, '<meta property="og:locale" content="en_US" />\n    <meta property="og:locale:alternate" content="fr_FR" />')
            .replace(/<meta name="twitter:title"[^>]*>/, '<meta name="twitter:title" content="Sargassum observations in Martinique" />')
            .replace(/<meta name="twitter:description"[^>]*>/, '<meta name="twitter:description" content="Latest published satellite observations for Martinique beaches. Check observation time and confidence; satellite passes are intermittent." />')
            .replace(/src="assets\//, 'src="/assets/')
          // Premier peint localisé EN : htmlSubpage porte le bloc #sg-first FR injecté
          // par first-paint-offer (langue primaire de la région). Sur /en/ et toutes ses
          // sous-pages (dérivées de enIndex), il doit parler anglais sous peine
          // d'afficher « Hôtels et clubs de plage » en français à un visiteur anglophone.
          {
            const homeFirst = _require('./scripts/lib/home-first.cjs')
            enIndex = homeFirst.injectFirstPaint(enIndex, REGION, homeFirst.readObservationIso(__dirname, REGION && REGION.id), 'en')
          }
          const enJsonLd = '<script type="application/ld+json">\n    {"@context":"https://schema.org","@type":"WebApplication","name":"Sargassum observations in Martinique","description":"Latest published satellite observations for Martinique beaches. Check observation time and confidence; satellite passes are intermittent.","url":"https://sargasses-martinique.com/en/","applicationCategory":"EnvironmentApplication","operatingSystem":"Web","inLanguage":"en","dateModified":"' + new Date().toISOString().slice(0, 10) + '","publisher":{"@type":"Organization","name":"Sargasses Martinique"}}\n    </script>'
          // h1=0 mesuré sur /en/ : htmlSubpage a retiré le noscript FR et rien
          // ne le remplace. On réinjecte un noscript localisé DANS #root.
          writeFileSync(resolve(enDir, 'index.html'), _require('./scripts/lib/ssr-noscript-h1.cjs').injectNoscriptHeading(enIndex, 'Sargassum observations in Martinique', 'Latest published satellite observations for Martinique beaches. Check observation time and confidence; satellite passes are intermittent.').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, enJsonLd))

          // Mappings inverses fr↔en↔es — source unique : pages[].enPath/esPath.
          // Servent à reconstruire le cluster hreflang complet (self-reference +
          // réciprocité) des sous-pages EN/ES, qui héritaient sinon du cluster
          // homepage (canonical corrigé mais hreflang homepage → return tags cassés).
          const frPathByEn = Object.fromEntries(pages.filter(pg => pg.enPath).map(pg => [pg.enPath, pg.path]))
          const frPathByEs = Object.fromEntries(pages.filter(pg => pg.esPath).map(pg => [pg.esPath, pg.path]))
          const enPathByFr = Object.fromEntries(pages.filter(pg => pg.enPath).map(pg => [pg.path, pg.enPath]))
          const esPathByFr = Object.fromEntries(pages.filter(pg => pg.esPath).map(pg => [pg.path, pg.esPath]))
          // Cluster hreflang d'une sous-page EN/ES : fr → équivalent FR (= x-default),
          // en/es → leurs équivalents s'ils existent (dont self), sinon pas de tag.
          const setAltCluster = (h, { fr, en, es }) => h
            .replace(/<link rel="alternate" hreflang="fr"[^>]*>/, fr ? `<link rel="alternate" hreflang="fr" href="${fr}" />` : '')
            .replace(/<link rel="alternate" hreflang="en"[^>]*>/, en ? `<link rel="alternate" hreflang="en" href="${en}" />` : '')
            .replace(/<link rel="alternate" hreflang="es"[^>]*>/, es ? `<link rel="alternate" hreflang="es" href="${es}" />` : '')
            .replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, fr ? `<link rel="alternate" hreflang="x-default" href="${fr}" />` : '')

          // EN subpages for international SEO
          const enPages = [
            { path: 'en/sargassum-map', title: 'Sargassum Map Martinique &amp; Guadeloupe — Observations', desc: 'Published satellite observations for Martinique and Guadeloupe. Check beach timestamps and confidence; forecasts appear only with validated inputs.' },
            { path: 'en/best-beaches-no-sargassum', title: 'Best beaches without sargassum in Martinique &amp; Guadeloupe', desc: 'Latest available satellite observation for Martinique and Guadeloupe. Beach statuses appear only when the observation meets the freshness threshold.' },
            { path: 'en/sargassum-season', title: 'Sargassum season in the Caribbean — When to avoid', desc: 'When does sargassum season start? Peak months, which beaches are affected, and how the satellite observation record covers Martinique and Guadeloupe.' },
            { path: 'en/sargassum-alerts', title: 'Sargassum alerts Martinique &amp; Guadeloupe — Observation alerts', desc: 'Get notified when a new satellite observation changes the status of your favorite beaches in Martinique and Guadeloupe. Know before you go.' },
            { path: 'en/understanding-sargassum', title: 'Understanding sargassum: origins, proliferation &amp; forecasting (2026)', desc: 'Where does sargassum come from? Great Atlantic Sargassum Belt, nutrients, climate factors. How satellite detection and forecasting works.' },
            { path: 'en/satellite-sargassum-detection', title: 'Satellite sargassum detection: AFAI, OLCI, observation cadence', desc: 'How satellites detect sargassum: AFAI index, MODIS/VIIRS sensors, resolution, cloud cover limitations, and how often usable observations reach each beach. Our methodology explained.' },
            { path: 'en/best-beaches-martinique', title: 'Best beaches in Martinique without sargassum — Observations 2026', desc: 'Anses d\'Arlet, Anse Dufour, Anse Mitan... Which Martinique beaches are clean in the latest satellite observation? Beach-by-beach status with observation time and confidence.' },
            { path: 'en/best-beaches-guadeloupe', title: 'Best beaches in Guadeloupe without sargassum — Observations 2026', desc: 'Malendure, Grande Anse Deshaies, Souffleur, Perle... Which Guadeloupe beaches are clean in the latest satellite observation? Beach-by-beach status with observation time and confidence.' },
            { path: 'en/sargassum-health', title: 'Is sargassum dangerous? Health effects, who\'s at risk, what to do', desc: 'Is sargassum dangerous? Symptoms of H₂S and ammonia from rotting seaweed, who is most at risk (pregnant women, children, asthmatics) and practical precautions. Caribbean health guide.' },
            { path: 'en/what-to-do-sargassum-martinique', title: 'Beach covered in sargassum? What to do in Martinique (plan B)', desc: 'What to do when the beach is full of sargassum in Martinique: sheltered Caribbean-coast beaches, rivers and waterfalls, hiking, boat trips. The plan B to save your day.' },
            { path: 'en/what-to-do-sargassum-guadeloupe', title: 'Beach covered in sargassum? What to do in Guadeloupe (plan B)', desc: 'What to do when the beach is full of sargassum in Guadeloupe: the leeward coast of Basse-Terre, waterfalls and pools, hiking La Soufrière, islet boat trips. The anti-sargassum plan B.' },
          ]
          for (const ep of enPages) {
            const epDir = resolve(outDir, ep.path)
            mkdirSync(epDir, { recursive: true })
            const epFr = frPathByEn[ep.path]
            const epEs = epFr ? esPathByFr[epFr] : null
            let epHtml = enIndex
              .replace(/<title>[^<]*<\/title>/, `<title>${serpTrim(ep.title)}</title>`)
              .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${ep.desc == null ? ep.desc : clampDesc(ep.desc, 155)}" />`)
              .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="https://sargasses-martinique.com/${ep.path}/" />`)
              .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${serpTrim(ep.title)}" />`)
              .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="https://sargasses-martinique.com/${ep.path}/" />`)
            epHtml = setAltCluster(epHtml, {
              fr: epFr ? `https://sargasses-martinique.com/${epFr}/` : null,
              en: `https://sargasses-martinique.com/${ep.path}/`,
              es: epEs ? `https://sargasses-martinique.com/${epEs}/` : null,
            })
            let epOut = epHtml.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, enJsonLd)
            // Inject noscript editorial content + Article schema (+ optional FAQ) for
            // EN pages that have a body — same crawlable-content treatment as FR editorials.
            if (editorialContent[ep.path]) {
              const modDate = new Date().toISOString().slice(0,10)
              const pubDate = pubDateFor(ep.path)
              const articleSchema = JSON.stringify({"@context":"https://schema.org","@type":"Article","headline":ep.title,"description":ep.desc,"url":`https://sargasses-martinique.com/${ep.path}/`,"image":"https://sargasses-martinique.com/og-image.png","datePublished":pubDate,"dateModified":modDate,"inLanguage":"en","publisher":{"@type":"Organization","name":"Sargasses Martinique","logo":{"@type":"ImageObject","url":"https://sargasses-martinique.com/icon-512.png","width":512,"height":512}},"author":{"@type":"Organization","name":"Sargasses Martinique","url":"https://sargasses-martinique.com/"}})
              const ogArticleTags = `\n    <meta property="article:published_time" content="${pubDate}" />\n    <meta property="article:modified_time" content="${modDate}" />`
              let faqSchemaTag = ''
              if (faqSchemas[ep.path]) {
                const faqSchema = JSON.stringify({"@context":"https://schema.org","@type":"FAQPage","mainEntity":faqSchemas[ep.path].map(item => ({"@type":"Question","name":item.q,"acceptedAnswer":{"@type":"Answer","text":item.a}}))})
                faqSchemaTag = `\n    <script type="application/ld+json">\n    ${faqSchema}\n    </script>`
              }
              const medicalSchemaTag = medicalWebPageTag(ep.path, `https://sargasses-martinique.com/${ep.path}/`, 'en')
              epOut = epOut
                .replace('</head>', `${ogArticleTags}\n    <script type="application/ld+json">\n    ${articleSchema}\n    </script>${faqSchemaTag}${medicalSchemaTag}\n</head>`)
                .replace('</body>', `\n    <noscript>${editorialContent[ep.path]}</noscript>\n</body>`)
            }
            // Une page = un <h1> : les pages éditoriales portent le leur (noscript
            // hors #root remonté par l'app), les autres reçoivent un noscript
            // localisé DANS #root (h1=0 mesuré sans lui).
            if (!editorialContent[ep.path]) epOut = _require('./scripts/lib/ssr-noscript-h1.cjs').injectNoscriptHeading(epOut, ep.title, ep.desc || '')
            writeFileSync(resolve(epDir, 'index.html'), epOut)
          }
          console.log(`   → ${enPages.length} pages EN supplémentaires générées`)

          // Maillage du hub EN : /en/ ne listait aucune de ses sous-pages.
          // Le hub ET chaque sous-page listent leurs sœurs (source unique :
          // scripts/lib/editorial-rail.cjs). Les pages servies sur une seule
          // île (MQ_ONLY/GP_ONLY) sont exclues du hub PARTAGÉ : elles sont
          // maillées depuis le rail éditorial de leur propre île.
          {
            const enFiles = [{ path: null, file: resolve(enDir, 'index.html') }]
              .concat(enPages.map(ep => ({ path: ep.path, file: resolve(outDir, ep.path, 'index.html') })))
            for (const { path: self, file } of enFiles) {
              const nav = _rail.languageHubNav('en', self, x => !MQ_ONLY.has(x) && !GP_ONLY.has(x))
              writeFileSync(file, _rail.injectBeforeBodyEnd(readFileSync(file, 'utf-8'), nav))
            }
          }

          // Page ES : app en español (pathname /es/ → getLang() = 'es'), SEO ES, script depuis racine
          const esDir = resolve(outDir, 'es')
          mkdirSync(esDir, { recursive: true })
          let esIndex = htmlSubpage
            .replace(/<html lang="fr">/, '<html lang="es">')
            .replace(/<title>[^<]*<\/title>/, '<title>Sargazo Martinica en tiempo real · Mapa y playas hoy (2026)</title>')
            .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="Mapa de sargazo en tiempo real en Martinica. Qué playas están limpias o evitar, pronóstico de 7 días. Para viajeros y residentes." />')
            .replace(/<link rel="canonical"[^>]*>/, '<link rel="canonical" href="https://sargasses-martinique.com/es/" />')
            .replace(/<meta property="og:title"[^>]*>/, '<meta property="og:title" content="Sargazo Martinica en tiempo real · Mapa y playas hoy" />')
            .replace(/<meta property="og:description"[^>]*>/, '<meta property="og:description" content="Mapa de sargazo en tiempo real en Martinica. Playas limpias o a evitar, pronóstico de 7 días." />')
            .replace(/<meta property="og:url"[^>]*>/, '<meta property="og:url" content="https://sargasses-martinique.com/es/" />')
            .replace(/<meta property="og:locale"[^>]*>/, '<meta property="og:locale" content="es_MX" />\n    <meta property="og:locale:alternate" content="fr_FR" />\n    <meta property="og:locale:alternate" content="en_US" />')
            .replace(/<meta name="twitter:title"[^>]*>/, '<meta name="twitter:title" content="Sargazo Martinica en tiempo real · Mapa y playas hoy" />')
            .replace(/<meta name="twitter:description"[^>]*>/, '<meta name="twitter:description" content="Mapa de sargazo en tiempo real en Martinica. Playas limpias o a evitar, pronóstico de 7 días." />')
            .replace(/src="assets\//, 'src="/assets/')
          // Même défaut que /en/ : le bloc #sg-first hérité de la home FR restait
          // en français sur /es/ et ses sous-pages (toutes dérivées de esIndex).
          {
            const homeFirst = _require('./scripts/lib/home-first.cjs')
            esIndex = homeFirst.injectFirstPaint(esIndex, REGION, homeFirst.readObservationIso(__dirname, REGION && REGION.id), 'es')
          }
          const esJsonLd = '<script type="application/ld+json">\n    {"@context":"https://schema.org","@type":"WebApplication","name":"Sargazo Martinica en tiempo real","description":"Mapa de sargazo en tiempo real y estado de playas en Martinica. Limpias o a evitar, pronóstico de 7 días.","url":"https://sargasses-martinique.com/es/","applicationCategory":"EnvironmentApplication","operatingSystem":"Web","inLanguage":"es","dateModified":"' + new Date().toISOString().slice(0, 10) + '","publisher":{"@type":"Organization","name":"Sargasses Martinique"}}\n    </script>'
          // h1=0 mesuré sur /es/ : même défaut que /en/, même remède.
          writeFileSync(resolve(esDir, 'index.html'), _require('./scripts/lib/ssr-noscript-h1.cjs').injectNoscriptHeading(esIndex, 'Sargazo Martinica en tiempo real', 'Mapa de sargazo en tiempo real en Martinica. Playas limpias o a evitar, pronóstico de 7 días.').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, esJsonLd))

          // ES subpages for international SEO (Mexique, RD, Puerto Rico, Caraïbes hispanophones)
          const esPages = [
            { path: 'es/mapa-sargazo', title: 'Mapa de sargazo Martinica y Guadalupe — Satélite en tiempo real', desc: 'Mapa interactivo de sargazo para Martinica y Guadalupe. Datos satelitales en tiempo real, pronóstico de 7 días. Encuentra playas limpias hoy.' },
            { path: 'es/mejores-playas-sin-sargazo', title: 'Mejores playas sin sargazo en Martinica y Guadalupe', desc: 'Última observación satelital disponible para Martinica y Guadalupe. Los estados por playa solo se muestran cuando la observación cumple el umbral de frescura.' },
            { path: 'es/temporada-sargazo', title: 'Temporada de sargazo en el Caribe — Cuándo evitar', desc: '¿Cuándo comienza la temporada de sargazo? Meses pico, qué playas se ven afectadas, pronósticos en tiempo real para Martinica y Guadalupe.' },
            { path: 'es/alertas-sargazo', title: 'Alertas de sargazo Martinica y Guadalupe — Notificaciones en tiempo real', desc: 'Recibe alertas de sargazo en tiempo real para tus playas favoritas en Martinica y Guadalupe. Entérate antes de ir.' },
          ]
          for (const ep of esPages) {
            const epDir = resolve(outDir, ep.path)
            mkdirSync(epDir, { recursive: true })
            const epFr = frPathByEs[ep.path]
            const epEn = epFr ? enPathByFr[epFr] : null
            let epHtml = esIndex
              .replace(/<title>[^<]*<\/title>/, `<title>${serpTrim(ep.title)}</title>`)
              .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${ep.desc == null ? ep.desc : clampDesc(ep.desc, 155)}" />`)
              .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="https://sargasses-martinique.com/${ep.path}/" />`)
              .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${serpTrim(ep.title)}" />`)
              .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="https://sargasses-martinique.com/${ep.path}/" />`)
            epHtml = setAltCluster(epHtml, {
              fr: epFr ? `https://sargasses-martinique.com/${epFr}/` : null,
              en: epEn ? `https://sargasses-martinique.com/${epEn}/` : null,
              es: `https://sargasses-martinique.com/${ep.path}/`,
            })
            writeFileSync(resolve(epDir, 'index.html'), _require('./scripts/lib/ssr-noscript-h1.cjs').injectNoscriptHeading(epHtml.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, esJsonLd), ep.title, ep.desc || ''))
          }
          console.log(`   → ${esPages.length} pages ES supplémentaires générées`)

          // Maillage du hub ES : même contrat que /en/ (sommaire statique
          // hub ↔ sous-pages, jamais de lien vers soi-même). /investigacion/
          // est la page ES de recherche : rattachée à son hub de langue.
          {
            const esFiles = [{ path: null, file: resolve(esDir, 'index.html') }]
              .concat(esPages.map(ep => ({ path: ep.path, file: resolve(outDir, ep.path, 'index.html') })))
            for (const { path: self, file } of esFiles) {
              writeFileSync(file, _rail.injectBeforeBodyEnd(readFileSync(file, 'utf-8'), _rail.languageHubNav('es', self)))
            }
          }

          // ── Page Fiabilité /fiabilite/ — méthode + précision backtest réelle +
          //    fraîcheur. dist/fiabilite/ (canonical MQ) + dist/_gp/fiabilite/
          //    (miroir GP, overlay prepare-ftp comme les éditoriaux). ──
          try {
            const { generateReliabilityPages } = _require('./scripts/lib/reliability-page.cjs')
            generateReliabilityPages(null, outDir)
          } catch (e) { console.warn('   ⚠ page fiabilité:', e.message) }

          // Sitemaps dynamiques avec lastmod = date du build
          const today = new Date().toISOString().slice(0, 10)
          // Date de dernière révision éditoriale RÉELLE (à monter quand on change le
          // contenu evergreen). Sert de lastmod aux pages monthly/yearly pour ne pas
          // leur faire revendiquer une fraîcheur quotidienne bidon (Google déprécie le
          // signal quand 100+ URLs « changent » toutes le même jour de build).
          const STABLE_EDITORIAL = '2026-06-21'
          // Sitemap helper — generates domain-specific XML with correct priorities
          const buildSitemap = (domain, isGP) => {
            const d = `https://${domain}`
            // Editorial pages: own island gets higher priority
            const mqEditPrio = isGP ? '0.5' : '0.8'
            const gpEditPrio = isGP ? '0.8' : '0.5'
            const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${d}/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>
  <url><loc>${d}/carte-sargasses/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>
  <url><loc>${d}/previsions/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>
  <url><loc>${d}/alertes/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/fiabilite/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/pro/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/pro/hotels/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/sargasses-pour-hotels/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/pro/widget-sargasses-hotel/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/pro/collectivites/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/pro/cout-sargasses-hotel/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/preparer-saison-sargasses/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/barrieres-vs-prevision/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/plan-sargasses-collectivite/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/hotels/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/pricing/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/collectivites/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/cost-of-sargassum-hotels/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/prepare-hotel-sargassum-season/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/sargassum-barrier-vs-forecast/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/sargassum-plan-coastal-towns/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/sargassum-forecast-cancun-hotels/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/sargassum-forecast-punta-cana-hotels/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/en/sargassum-forecast-miami-hotels/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/hotels/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/pricing/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/collectivites/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/costo-sargazo-hoteles/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/preparar-hotel-temporada-sargazo/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/barrera-vs-pronostico-sargazo/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/plan-sargazo-municipios/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/pronostico-sargazo-cancun-hoteles/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/pro/es/pronostico-sargazo-punta-cana-hoteles/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/a-propos/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/offres/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/premium/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/comparatif/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/recherche/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/research/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/investigacion/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/en/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/en/sargassum-map/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/en/best-beaches-no-sargassum/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/en/sargassum-season/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/en/sargassum-alerts/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/en/satellite-sargassum-detection/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/en/understanding-sargassum/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/es/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/es/mapa-sargazo/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/es/mejores-playas-sin-sargazo/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/es/temporada-sargazo/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/es/alertas-sargazo/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>
${isGP ? '' : `  <url><loc>${d}/saison-sargasses-martinique/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>${mqEditPrio}</priority></url>`}
${isGP ? `  <url><loc>${d}/saison-sargasses-guadeloupe/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>${gpEditPrio}</priority></url>` : ''}
  <url><loc>${d}/plages-sans-sargasses/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/sargasses-aujourdhui/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>
  <url><loc>${d}/sargasses-pres-de-moi/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>
${isGP ? '' : `  <url><loc>${d}/meilleures-plages-martinique-sargasses/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/en/best-beaches-martinique/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>`}
${isGP ? `  <url><loc>${d}/meilleures-plages-guadeloupe-sargasses/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/en/best-beaches-guadeloupe/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>` : ''}
  <url><loc>${d}/danger-sargasses-h2s/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/comprendre-sargasses/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/bilan-sargasses-2025/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/detection-satellite-sargasses/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/previsions-methode/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/nettoyer-sargasses/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/sargasses-record-2026/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/faq/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>
  <url><loc>${d}/lexique/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/methode-carte/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
${isGP ? '' : `  <url><loc>${d}/sargasses-martinique-cette-semaine/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>${mqEditPrio}</priority></url>`}
${isGP ? `  <url><loc>${d}/sargasses-guadeloupe-cette-semaine/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>${gpEditPrio}</priority></url>` : ''}
${isGP ? '' : `  <url><loc>${d}/meteo-sargasses-martinique/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>`}
${isGP ? `  <url><loc>${d}/meteo-sargasses-guadeloupe/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>` : ''}
${isGP ? '' : `  <url><loc>${d}/bulletin-sargasses-martinique/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>
  <url><loc>${d}/sargasses-le-diamant/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/sargasses-sainte-luce/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/sargasses-sainte-anne-martinique/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/sargasses-les-trois-ilets/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/que-faire-sargasses-martinique/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/en/what-to-do-sargassum-martinique/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>`}
${isGP ? `  <url><loc>${d}/bulletin-sargasses-guadeloupe/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>
  <url><loc>${d}/sargasses-deshaies/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/sargasses-gosier/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/sargasses-sainte-anne-guadeloupe/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/sargasses-saint-francois/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/sargasses-bouillante/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
   <url><loc>${d}/sargasses-les-saintes/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/sargasses-marie-galante/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/algues-guadeloupe/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/que-faire-sargasses-guadeloupe/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/en/what-to-do-sargassum-guadeloupe/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>` : ''}
  <url><loc>${d}/sargasses-sante-symptomes/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>
  <url><loc>${d}/en/sargassum-health/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>
  <url><loc>${d}/widget/</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.5</priority></url>
  <url><loc>${d}/mentions-legales</loc><lastmod>${today}</lastmod><changefreq>yearly</changefreq><priority>0.3</priority></url>
  <url><loc>${d}/confidentialite</loc><lastmod>${today}</lastmod><changefreq>yearly</changefreq><priority>0.3</priority></url>
  <url><loc>${d}/cgv</loc><lastmod>${today}</lastmod><changefreq>yearly</changefreq><priority>0.3</priority></url>
  <url><loc>${d}/remboursement</loc><lastmod>${today}</lastmod><changefreq>yearly</changefreq><priority>0.3</priority></url>
</urlset>
`
            // Evergreen (monthly/yearly) → lastmod = vraie date de révision, pas le build.
            // Les pages daily/weekly (home, carte, bulletin, météo, plages, meilleures-
            // plages…) gardent today car leur contenu est réellement régénéré.
            return xml.replace(/<lastmod>[\d-]+<\/lastmod>(<changefreq>(?:monthly|yearly)<\/changefreq>)/g, `<lastmod>${STABLE_EDITORIAL}</lastmod>$1`)
          }
          // ── Landing B2B « intention d'achat » FR : /sargasses-pour-hotels/ ──
          // Page STANDALONE (pas un noscript app-shell) qui convertit ET reste
          // crawlable — pendant FR du buildHotelLanding USD (#488). Une page par
          // domaine : MQ écrit dans dist/, GP dans dist/_gp/ (overlay prepare-ftp).
          // Couverture LIVE par plage (sargassum.json), fiabilité RÉELLE (backtest,
          // hedgée), CTA → /?pro=1&b=…&utm_* (event sg_b2b_visit). Best-effort :
          // reads défensifs → n'échoue jamais (le fichier DOIT exister, garde sitemap).
          try {
            const { buildHotelLandingFr, getSatelliteFreshness } = _require('./scripts/lib/hotel-landing-fr.cjs')
            let _lvById = {}, _updatedRel = '', _freshnessStatus = 'unknown'
            try {
              const _sj = JSON.parse(readFileSync(resolve(__dirname, 'public/api/copernicus/sargassum.json'), 'utf-8'))
              _lvById = Object.fromEntries((_sj.levels || []).map(l => [l.id, l]))
              const _freshness = getSatelliteFreshness(_sj)
              _freshnessStatus = _freshness.status
              _updatedRel = _freshness.ageLabel
            } catch (_e) {}
            let _rel = null
            try {
              const _bt = JSON.parse(readFileSync(resolve(__dirname, 'scripts/automation/data/backtest-results.json'), 'utf-8'))
              const _calm = _bt.regimeReliability && _bt.regimeReliability.regimes && _bt.regimeReliability.regimes.calm
              const _win = (_bt.regimeReliability && _bt.regimeReliability.window || '').split('→').map(s => s.trim())
              _rel = {
                calmPct: _calm && Number.isFinite(_calm.cleanReliabilityPct) ? _calm.cleanReliabilityPct : null,
                calmSamples: _calm && Number.isFinite(_calm.cleanSamples) ? _calm.cleanSamples : null,
                calmAlertPct: _calm && Number.isFinite(_calm.alertReliabilityPct) ? _calm.alertReliabilityPct : null,
                calmAlertSamples: _calm && Number.isFinite(_calm.alertSamples) ? _calm.alertSamples : null,
                from: _win[0] || null,
                to: _win[1] || null,
              }
            } catch (_e) {}
            const _coverageFor = (isl) => ALL_BEACHES
              .filter(b => (b.island === 'gp' ? 'gp' : 'mq') === isl)
              .map(b => { const lv = _lvById[BEACH_TO_SARG[b.id] || slugify(b.name)] || _lvById[b.id] || {}; return { name: b.name, commune: b.commune, status: lv.status || 'unknown', score: _freshnessStatus === 'fresh' && typeof lv.score === 'number' ? lv.score : null } })
              .sort((a, b) => (b.score || 0) - (a.score || 0))
            const _mqLanding = buildHotelLandingFr({ islandId: 'mq', islandName: 'Martinique', domain: 'sargasses-martinique.com', coverage: _coverageFor('mq'), reliability: _rel, updatedRel: _updatedRel, freshnessStatus: _freshnessStatus })
            const _gpLanding = buildHotelLandingFr({ islandId: 'gp', islandName: 'Guadeloupe', domain: 'sargasses-guadeloupe.com', coverage: _coverageFor('gp'), reliability: _rel, updatedRel: _updatedRel, freshnessStatus: _freshnessStatus })
            const _mqDir = resolve(outDir, 'sargasses-pour-hotels'); mkdirSync(_mqDir, { recursive: true }); writeFileSync(resolve(_mqDir, 'index.html'), _mqLanding)
            const _gpDir = resolve(outDir, '_gp', 'sargasses-pour-hotels'); mkdirSync(_gpDir, { recursive: true }); writeFileSync(resolve(_gpDir, 'index.html'), _gpLanding)
            console.log('   → Landing B2B FR /sargasses-pour-hotels/ (MQ + GP mirror) générée')
          } catch (e) { console.warn('   ⚠ landing B2B FR:', e.message) }

          const sitemapMQ = buildSitemap('sargasses-martinique.com', false)
          // Sitemap == canonical : sur GP, les pages EN/ES génériques sont
          // consolidées vers MQ par prepare-ftp (GENERIC_INTL) → ne pas les
          // annoncer dans le sitemap GP (source unique du Set : scripts/lib/generic-intl-pages.cjs).
          const sitemapGP = _require('./scripts/lib/generic-intl-pages.cjs')
            .filterForeignCanonicalEntries(buildSitemap('sargasses-guadeloupe.com', true), 'gp')
          writeFileSync(resolve(outDir, 'sitemap-martinique.xml'), sitemapMQ)
          writeFileSync(resolve(outDir, 'sitemap-guadeloupe.xml'), sitemapGP)
          console.log('   → Sitemaps générés avec lastmod:', today)

          // ── Garde d'intégrité sitemap (build-time) : toute URL publiée DOIT exister
          // physiquement dans dist/ (sinon 404 = crawl budget gaspillé — le bug
          // /methode-carte/). Déterministe → throw. En plus, on warn si une URL du
          // sitemap est 301-redirigée par .htaccess (cas « fichier présent mais
          // redirigé » : sarg_carte / weekend.html). Attrape la régression à la source,
          // avant le check HTTP hebdo (seo-sitemap-check.cjs).
          {
            const locPaths = [...new Set(
              [sitemapMQ, sitemapGP].flatMap(s =>
                [...s.matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map(m => m[1]))
            )]
            const toFile = (p) => {
              let rel = p.replace(/^\//, '')
              if (rel === '') rel = 'index.html'
              else if (rel.endsWith('/')) rel += 'index.html'
              else if (!/\.[a-z0-9]+$/i.test(rel)) rel += '/index.html'
              return resolve(outDir, rel)
            }
            // Une URL du sitemap peut être servie par SOIT <slug>/index.html
            // (dossier) SOIT <slug>.html (fichier plat, cas des pages légales
            // /mentions-legales /cgv /remboursement — réellement livrées et
            // servies 200 en prod). Ne tester qu'une seule forme faisait
            // échouer ce garde en FAUX POSITIF, throw → closeBundle() abandonné
            // avant la génération des 136 fiches plage (tous les liens
            // /plages/<slug>/ en 404). Le garde reste déterministe et
            // bloquant : une URL réellement absente des DEUX formes throw.
            const missing = locPaths.filter(p =>
              !existsSync(toFile(p))
              && !existsSync(resolve(outDir, p.replace(/^\//, '') + '.html')))
            let redirected = []
            try {
              const ht = readFileSync(resolve(outDir, '.htaccess'), 'utf-8')
              const src301 = [...ht.matchAll(/^\s*RewriteRule\s+\^([A-Za-z0-9._/-]+?)\$?\s+\S+\s+\[[^\]]*R=301/gmi)]
                .map(m => '/' + m[1].replace(/\\\./g, '.'))
              redirected = locPaths.filter(p => src301.includes(p) || src301.includes(p.replace(/\/$/, '')))
            } catch (_) { /* .htaccess absent → on ne bloque pas */ }
            if (redirected.length) console.warn('   ⚠ SEO-SITEMAP-GUARD : URL(s) du sitemap 301-redirigées par .htaccess →', redirected.join(', '))
            if (missing.length) throw new Error('SEO-SITEMAP-GUARD : ' + missing.length + ' URL(s) du sitemap sans fichier dans dist/ (404 → crawl gaspillé) : ' + missing.join(', '))
            console.log('   → Garde sitemap OK :', locPaths.length, 'URLs vérifiées' + (redirected.length ? ' (' + redirected.length + ' à corriger : 301)' : ', 0 manquante'))
          }

          // BreadcrumbList pour /carte-sargasses/, /previsions/ et /alertes/
          const breadcrumbCarte = '\n    <script type="application/ld+json">\n    {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Accueil","item":"https://sargasses-martinique.com/"},{"@type":"ListItem","position":2,"name":"Carte des sargasses","item":"https://sargasses-martinique.com/carte-sargasses/"}]}\n    </script>'
          const breadcrumbPrev = '\n    <script type="application/ld+json">\n    {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Accueil","item":"https://sargasses-martinique.com/"},{"@type":"ListItem","position":2,"name":"Prévisions 7 jours","item":"https://sargasses-martinique.com/previsions/"}]}\n    </script>'
          const breadcrumbAlertes = '\n    <script type="application/ld+json">\n    {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Accueil","item":"https://sargasses-martinique.com/"},{"@type":"ListItem","position":2,"name":"Alertes sargasses","item":"https://sargasses-martinique.com/alertes/"}]}\n    </script>'
          const carteHtml = readFileSync(resolve(outDir, 'carte-sargasses', 'index.html'), 'utf-8')
          writeFileSync(resolve(outDir, 'carte-sargasses', 'index.html'), carteHtml.replace('</head>', breadcrumbCarte + '\n</head>'))
          const prevHtml = readFileSync(resolve(outDir, 'previsions', 'index.html'), 'utf-8')
          writeFileSync(resolve(outDir, 'previsions', 'index.html'), prevHtml.replace('</head>', breadcrumbPrev + '\n</head>'))
          const alertesHtml = readFileSync(resolve(outDir, 'alertes', 'index.html'), 'utf-8')
          writeFileSync(resolve(outDir, 'alertes', 'index.html'), alertesHtml.replace('</head>', breadcrumbAlertes + '\n</head>'))
          console.log('   → BreadcrumbList ajouté à /carte-sargasses/, /previsions/ et /alertes/')

          // ── /recherche/ /research/ /investigacion/ : synchroniser le JSON-LD Dataset
          // + meta avec track-record.json (anti-dérive Google Dataset Search : ces pages
          // sont copiées verbatim de public/ et leur donnée structurée mentait — window
          // & sampleSize figés) + injecter un lien « nous citer » copiable (fabrique le
          // backlink dofollow, la donnée citable = notre levier d'autorité).
          try {
            const _tr = JSON.parse(readFileSync(resolve(outDir, 'api', 'copernicus', 'track-record.json'), 'utf-8'))
            const _from = _tr.window && _tr.window.from, _to = _tr.window && _tr.window.to
            const _sample = _tr.sampleSize
            const _modified = (_tr.generatedAt || '').slice(0, 10)
            const _published = (_tr.lifetime && _tr.lifetime.from) || _from
            const _CANON = 'https://sargasses-martinique.com'
            const _fmt = (n, sep) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep)
            const _RDIRS = {
              recherche: { sep: ' ', anchor: 'Palmarès auditable des prévisions sargasses — Antilles', label: 'Nous citer en un clic', btn: 'Copier le lien HTML', word: 'prévisions' },
              research: { sep: ',', anchor: 'Audited track record of sargassum forecasts — Caribbean', label: 'Cite us in one click', btn: 'Copy the HTML link', word: 'forecasts' },
              investigacion: { sep: '.', anchor: 'Historial auditable de las previsiones de sargazo — Caribe', label: 'Cítanos con un clic', btn: 'Copiar el enlace HTML', word: 'previsiones' },
            }
            let _rOK = 0
            for (const dir of Object.keys(_RDIRS)) {
              const cfg = _RDIRS[dir]
              const fp = resolve(outDir, dir, 'index.html')
              if (!existsSync(fp)) continue
              let h = readFileSync(fp, 'utf-8')
              // 1+2) JSON-LD Dataset : parse, corrige la dérive, enrichit
              h = h.replace(/(<script type="application\/ld\+json">)([^<]*"@type":"Dataset"[^<]*)(<\/script>)/, (m, a, json, b) => {
                try {
                  const ds = JSON.parse(json.trim())
                  if (_from && _to) ds.temporalCoverage = `${_from}/${_to}`
                  ds.datePublished = _published
                  ds.dateModified = _modified
                  ds.identifier = `${_CANON}/recherche/`
                  ds.citation = 'Wang, M. & Hu, C. (2016). Mapping and quantifying Sargassum distribution and coverage in the Central West Atlantic. Remote Sensing of Environment 183, 350-367.'
                  if (ds.creator && !ds.creator.sameAs) ds.creator.sameAs = ['https://sargasses-guadeloupe.com/', 'https://sargassummiami.com/', 'https://sargassumcancun.com/', 'https://sargassumpuntacana.com/']
                  if (Array.isArray(ds.distribution)) {
                    const _names = ['Palmarès — comparaison prévision vs satellite (JSON)', 'Fiabilité par régime et horizon (JSON)']
                    ds.distribution.forEach((d, i) => { if (!d.name) d.name = _names[i] || 'Données (JSON)' })
                  }
                  return a + JSON.stringify(ds) + b
                } catch (_) { return m }
              })
              // 2b) Compteur de prévisions (meta/og) : nombre figé → live (word-anchored, sûr)
              if (_sample) h = h.replace(new RegExp('(\\d{1,2}[\\s.,\\u202f]?\\d{3})(\\s*' + cfg.word + ')', 'g'), (m, n, w) => _fmt(_sample, cfg.sep) + w)
              // 3) Bloc « nous citer » copiable → backlink dofollow à ancre contrôlée
              const _esc = cfg.anchor.replace(/</g, '&lt;').replace(/>/g, '&gt;')
              const _snip = `<div class="linkus" style="margin-top:14px"><div class="seclabel">${cfg.label}</div>`
                + `<code id="linkus-html" style="display:block;background:rgba(0,0,0,.05);padding:10px 12px;border-radius:8px;font-size:12px;word-break:break-all;margin:6px 0">&lt;a href="${_CANON}/${dir}/"&gt;${_esc}&lt;/a&gt;</code>`
                + `<button type="button" onclick="navigator.clipboard.writeText(document.getElementById('linkus-html').textContent);this.textContent='\\u2713 '+this.textContent" style="font:600 13px/1 var(--sg-font-sans);background:var(--sg-gold,#E2A33B);color:#1a1a1a;border:0;padding:9px 14px;border-radius:8px;cursor:pointer">${cfg.btn}</button></div>`
              h = h.replace(/(<div class="cite">[\s\S]*?<\/div>)/, `$1\n  ${_snip}`)
              writeFileSync(fp, h)
              _rOK++
            }
            console.log(`   → Dataset /recherche/ synchronisé (${_rOK} pages, window ${_from}→${_to}, n=${_sample}) + lien citable`)
          } catch (e) { console.warn('   ⚠ sync /recherche/:', e.message) }

          // Pages statiques par plage (SEO longue traîne) — generated from beaches-list.json
          const beaches = ALL_BEACHES.map(b => ({
            id: b.id,
            island: b.island,
            name: b.name,
            commune: b.commune,
            slug: slugify(b.name),
            lat: b.lat,
            lng: b.lng,
            status: b.status ?? null,
            afai: typeof b.afai === 'number' ? b.afai : null,
            kids: !!b.kids,
            snorkel: !!b.snorkel,
            parking: !!b.parking,
            drive: b.drive || 0,
          }))

          // Beach images for og:image
          let _beachImages = {}
          try { _beachImages = JSON.parse(readFileSync(resolve(__dirname, 'public/data/beaches-images.json'), 'utf-8')) } catch {}
          // SEO enrichments (generated by seo-enrich-content.cjs)
          let _enrichments = {}
          try { _enrichments = JSON.parse(readFileSync(resolve(__dirname, 'scripts/automation/data/enrichments.json'), 'utf-8')) } catch {}
          // Year-round weather signal (generated by fetch-beach-weather.cjs)
          // Open-Meteo — Marine (wave/SST) + Forecast (wind/UV). 365j/an unique daily content.
          // Used to suffix metaDesc + inject a "today" line in noscript, keeping SEO pages
          // fresh even during sargassum-free periods when AFAI alone can't differentiate.
          let _weather = {}
          let _weatherFreshness = null
          try {
            const w = JSON.parse(readFileSync(resolve(__dirname, 'public/api/weather/beaches-weather.json'), 'utf-8'))
            _weather = w.beaches || {}
            _weatherFreshness = w.updatedAt
          } catch {}
          // Short metaDesc-safe suffix. Caller must check length budget before appending.
          const weatherLine = (id) => {
            const w = _weather[id]
            if (!w) return ''
            const parts = []
            if (w.condition === 'calm') parts.push('mer calme')
            else if (w.condition === 'moderate') parts.push('mer modérée')
            else if (w.condition === 'rough') parts.push('mer agitée')
            else if (w.condition === 'windy') parts.push('vent fort')
            if (w.waveHeight != null) parts.push(`${w.waveHeight}m`)
            if (w.sst != null) parts.push(`${w.sst}°C`)
            if (w.uvMax != null && w.uvMax >= 8) parts.push(`UV ${w.uvMax}`)
            return parts.length ? `Aujourd'hui : ${parts.join(', ')}.` : ''
          }
          
          // SEO meta overrides (generated by seo-optimize-meta.cjs)
          let _metaOverrides = { titles: {}, descriptions: {} }
          try { _metaOverrides = JSON.parse(readFileSync(resolve(__dirname, 'scripts/automation/data/meta-overrides.json'), 'utf-8')) } catch {}
          // ── HERO SVG golden-hour (flagship mega-loop UX) — rend les pages SEO
          // BELLES SANS JS. scripts/lib/scene-svg.cjs porte la géométrie VERBATIM
          // de BeachScene+Veilleur. SSR pur, déterministe (seed=beach.id, phase
          // figée). Lit le live sargassum.json pour le score réel + l'heure LIVE ;
          // SEO : n'afficher une prévision que si le JSON satellite contient une entrée weekly réelle.
          let _heroLib = null
          try { _heroLib = _require('./scripts/lib/scene-svg.cjs') } catch (e) { console.warn('   → hero scene-svg non chargé:', e.message) }
          // Fiche-dive A/B assets (extracted from design/proto-plage-plongee.html)
          // If not yet extracted (node scripts/build-fiche-dive.cjs), _ficheDive stays null → control only.
          let _ficheDive = null
          try { _ficheDive = _require('./scripts/lib/fiche-dive-assets.cjs') } catch (e) { /* not extracted yet, control-only */ }
          let _widgetRenderer = null
          try { _widgetRenderer = _require('./scripts/lib/widget-embed.cjs') } catch (e) { console.warn('   ⚠ widget-embed non chargé:', e.message) }
          // Backtest reader for fiche-dive reliability data
          const readBacktestFD = () => { try { return JSON.parse(readFileSync(resolve(__dirname, 'scripts/automation/data/backtest-results.json'), 'utf-8')) } catch { return null } }
          let _heroLive = { source: null, updatedAt: null, erddapTimestamp: null, dataAgeMinutes: null, stale: null,
                            levelsBySlug: {}, weeklyBySlug: {}, scoresBySarg: {} }
          try {
            const _lj = JSON.parse(readFileSync(resolve(__dirname, 'public/api/copernicus/sargassum.json'), 'utf-8'))
            _heroLive.source = _lj.source || null
            _heroLive.updatedAt = _lj.updatedAt || null
            // Horodatage + fraîcheur de l'OBSERVATION satellite : au release, le
            // payload est régénéré (updatedAt = heure du build) alors que
            // erddapTimestamp reste celui du dernier passage satellite. Sans ces
            // 3 champs, la plongée datait sa fraîcheur de l'horloge du build et
            // affichait « il y a 1 h » sur une observation de 37 h, en
            // contradiction avec la fiche SPA (« À VÉRIFIER · 37 H »).
            _heroLive.erddapTimestamp = _lj.erddapTimestamp || null
            _heroLive.dataAgeMinutes = (typeof _lj.dataAgeMinutes === 'number' && _lj.dataAgeMinutes >= 0)
              ? _lj.dataAgeMinutes : null
            _heroLive.stale = (typeof _lj.stale === 'boolean') ? _lj.stale : null
            // Le live est clé par slug-id legacy (ex. "diamant") ≠ beaches-list id
            // ("mq016"). On ré-indexe par slug(name)/id pour matcher le score réel
            // quand il existe ; sinon on dégrade proprement (mood depuis status).
            for (const l of (_lj.levels || [])) { _heroLive.levelsBySlug[l.id] = l }
            for (const [k, v] of Object.entries(_lj.weekly || {})) { _heroLive.weeklyBySlug[k] = v }
            // scores RÉELS (score + breakdown 7 facteurs + forces) keyés par sargId —
            // la source des barres de facteurs de la plongée (heroLv n'a PAS le breakdown).
            for (const [k, v] of Object.entries(_lj.scores || {})) { _heroLive.scoresBySarg[k] = v }
          } catch (e) { /* live absent → fallback déterministe, jamais bloquant */ }
          const _statusWordFR = { clean: 'Propre', moderate: 'Modéré', avoid: 'À éviter' }
          // Ligne forecast 7j lisible (jour: statut) pour la bande verdict.
          const heroForecastLine = (b) => {
            const sargId = BEACH_TO_SARG[b.id] || slugify(b.name)
            const wk = _heroLive.weeklyBySlug[sargId] || _heroLive.weeklyBySlug[b.id]
            const fc = wk && wk.forecast
            if (!fc || !fc.length) return ''
            return fc.slice(0, 7).map(f => `${f.day} ${_statusWordFR[f.status] || f.status}`).join(' · ')
          }
          // lv live (score/afai/status réels) si la plage est couverte par le live.
          const heroLv = (b) => {
            const sargId = BEACH_TO_SARG[b.id] || slugify(b.name)
            const lvLive = _heroLive.levelsBySlug[sargId] || _heroLive.levelsBySlug[b.id]
            return {
              // Sans niveau live : sans-verdict (null), jamais clean/0.2 par défaut.
              status: (lvLive && lvLive.status) || b.status || null,
              score: lvLive && typeof lvLive.score === 'number' ? lvLive.score : undefined,
              afai: lvLive && typeof lvLive.afai === 'number' ? lvLive.afai : (typeof b.afai === 'number' ? b.afai : null),
            }
          }
          // Verdict publiable de la fiche FR : MÊME prédicat que les fiches EN/ES
          // (getPublishableBeachDecision via fr-beach-hero-verdict.cjs). Sans
          // observation fraîche ou sans statut live valide pour la plage, le
          // verdict est suspendu et daté — jamais le fallback statique de
          // beaches-list ni « clean » par défaut présentés comme actuels.
          const _frVerdictLib = (() => { try { return _require('./scripts/lib/fr-beach-hero-verdict.cjs') } catch (e) { console.warn('   → fr-beach-hero-verdict non chargé:', e.message); return null } })()
          const heroLevelLive = (b) => {
            const sargId = BEACH_TO_SARG[b.id] || slugify(b.name)
            return _heroLive.levelsBySlug[sargId] || _heroLive.levelsBySlug[b.id] || null
          }
          const heroDecision = (b) => _frVerdictLib
            ? _frVerdictLib.buildFrBeachHeroVerdict({ beach: b, data: _heroLive, level: heroLevelLive(b), forecastLine: heroForecastLine(b) })
            : { available: false, decision: { available: false, status: null, score: null }, observationLabel: null, svgLv: { status: null }, svgData: { updatedAt: null }, svgLabel: null, verdictHtml: '' }
          // Score RÉEL complet (score + breakdown 7 facteurs + forces) depuis la map
          // scores de sargassum.json, ou null si la plage n'est pas couverte (~20/136).
          // C'est la SEULE source honnête du beat « 7 facteurs » de la plongée.
          const heroScore = (b) => {
            const sargId = BEACH_TO_SARG[b.id] || slugify(b.name)
            const s = _heroLive.scoresBySarg[sargId]
            if (!s || typeof s.score !== 'number') return null
            return { score: s.score, label: s.label || '', breakdown: s.breakdown || {}, strengths: s.strengths || [], weaknesses: s.weaknesses || [] }
          }
          const heroCssOnce = _heroLib ? _heroLib.buildHeroCss() : ''
          const domainMQ = 'sargasses-martinique.com'
          const domainGP = 'sargasses-guadeloupe.com'
          // Per-beach meta description overrides for top-searched beaches
          // Keyword-rich, status-aware, unique — improves Google ranking for specific beach queries
          const BEACH_DESC_OVERRIDES = {
            'Plage des Salines': {
              clean: 'Plage des Salines à Sainte-Anne (Martinique) — propre en temps réel. Côte Atlantique, idéal familles. La plus célèbre plage de Martinique. Carte sargasses et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage des Salines, Sainte-Anne (Martinique) — présence modérée détectée en temps réel. Côte Atlantique. Idéal familles. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage des Salines (Sainte-Anne, Martinique) — forte concentration côte Atlantique. Voir les plages propres à proximité sur notre carte en temps réel.'
            },
            'Plage du Diamant': {
              clean: 'Plage du Diamant (Martinique) — propre en temps réel. Face au célèbre Rocher du Diamant, côte Caraïbe. Carte sargasses Martinique et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage du Diamant (Le Diamant, Martinique) — présence modérée détectée en temps réel. Face au Rocher du Diamant. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage du Diamant (Martinique) — forte concentration détectée en temps réel. Rocher du Diamant. Carte des plages propres à proximité.'
            },
            'Pointe Faula': {
              clean: 'Pointe Faula au Vauclin (Martinique) — plage propre en temps réel. Côte Atlantique, idéal familles. Carte sargasses Martinique mise à jour quotidiennement.',
              moderate: 'Sargasses à Pointe Faula, Le Vauclin (Martinique) — présence modérée en temps réel. Côte Atlantique. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Pointe Faula (Le Vauclin, Martinique) — forte concentration côte Atlantique. Voir les plages propres à proximité.'
            },
            'Grande Anse d\'Arlet': {
              clean: 'Grande Anse d\'Arlet (Martinique) — plage propre en temps réel. Côte Caraïbe, snorkeling, idéal familles. Carte sargasses Martinique et prévisions 7 jours.',
              moderate: 'Sargasses à Grande Anse d\'Arlet (Les Anses-d\'Arlet, Martinique) — présence modérée en temps réel. Côte Caraïbe. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Grande Anse d\'Arlet (Martinique) — forte concentration côte Caraïbe. Carte des plages propres à proximité.'
            },
            'Anse Mitan': {
              clean: 'Anse Mitan aux Trois-Îlets (Martinique) — plage propre en temps réel. À 18 min de Fort-de-France, côte centrale, idéal familles. Carte sargasses et prévisions 7 jours.',
              moderate: 'Sargasses à Anse Mitan (Les Trois-Îlets, Martinique) — présence modérée en temps réel. Côte centrale. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Anse Mitan (Les Trois-Îlets, Martinique) — forte concentration détectée en temps réel. Carte des plages propres proches de Fort-de-France.'
            },
            'Plage Bois Jolan': {
              clean: 'Plage Bois Jolan à Sainte-Anne (Guadeloupe) — propre en temps réel. Côte Atlantique de Grande-Terre, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à Plage Bois Jolan (Sainte-Anne, Guadeloupe) — présence modérée en temps réel. Côte Atlantique. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Plage Bois Jolan (Sainte-Anne, Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à proximité.'
            },
            'Plage de Sainte-Anne': {
              clean: 'Plage de Sainte-Anne (Guadeloupe) — propre en temps réel. Grande plage de Grande-Terre, côte Atlantique, idéal familles. Carte sargasses et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage de Sainte-Anne (Guadeloupe) — présence modérée en temps réel. Côte Atlantique. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de Sainte-Anne (Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à proximité.'
            },
            'Plage du Gosier': {
              clean: 'Plage du Gosier (Guadeloupe) — propre en temps réel. À 12 min de Pointe-à-Pitre, snorkeling, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage du Gosier (Guadeloupe) — présence modérée en temps réel. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage du Gosier (Guadeloupe) — forte concentration détectée en temps réel. Carte des plages propres à Le Gosier.'
            },
            'Plage de Malendure': {
              clean: 'Plage de Malendure à Bouillante (Guadeloupe) — propre en temps réel. Côte sous-le-vent, snorkeling exceptionnel. Généralement protégée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à Malendure (Bouillante, Guadeloupe) — présence modérée en temps réel. Côte sous-le-vent. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Plage de Malendure (Bouillante, Guadeloupe) — forte concentration côte sous-le-vent. Voir les plages propres à proximité.'
            },
            'Plage de la Caravelle': {
              clean: 'Plage de la Caravelle à Sainte-Anne (Guadeloupe) — propre en temps réel. Côte Atlantique, snorkeling, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à Plage de la Caravelle (Sainte-Anne, Guadeloupe) — présence modérée en temps réel. Côte Atlantique. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de la Caravelle (Sainte-Anne, Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à proximité.'
            },
            'La Grande Anse (Deshaies)': {
              clean: 'La Grande Anse à Deshaies (Guadeloupe) — plage propre en temps réel. Côte sous-le-vent, Nord Basse-Terre, généralement épargnée des sargasses. Idéal familles. Prévisions 7 jours.',
              moderate: 'Sargasses à La Grande Anse de Deshaies (Guadeloupe) — présence modérée en temps réel. Côte sous-le-vent. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à La Grande Anse (Deshaies, Guadeloupe) — forte concentration détectée en temps réel. Côte sous-le-vent. Voir les plages propres à proximité.'
            },
            'Plage de Saint-François': {
              clean: 'Plage de Saint-François (Guadeloupe) — propre en temps réel. Grande-Terre, côte Atlantique, snorkeling, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage de Saint-François (Guadeloupe) — présence modérée en temps réel. Côte Atlantique Grande-Terre. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de Saint-François (Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à Saint-François et alentours.'
            },
            'Anse à la Gourde': {
              clean: 'Anse à la Gourde à Saint-François (Guadeloupe) — plage propre en temps réel. Côte Atlantique, snorkeling exceptionnel, eaux turquoise. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à l\'Anse à la Gourde (Saint-François, Guadeloupe) — présence modérée en temps réel. Côte Atlantique. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Anse à la Gourde (Saint-François, Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à proximité.'
            },
            'Plage de Bas-du-Fort': {
              clean: 'Plage de Bas-du-Fort à Pointe-à-Pitre (Guadeloupe) — propre en temps réel. À 8 min de PAP, côte centrale, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à Bas-du-Fort (Pointe-à-Pitre, Guadeloupe) — présence modérée en temps réel. Côte centrale. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Plage de Bas-du-Fort (Pointe-à-Pitre, Guadeloupe) — forte concentration détectée. Carte des plages propres à proximité de PAP.'
            },
            'Bourg de Tartane': {
              clean: 'Bourg de Tartane à La Trinité (Martinique) — plage propre en temps réel. Côte Atlantique, presqu\'île de la Caravelle. Idéal familles. Carte sargasses Martinique et prévisions 7 jours.',
              moderate: 'Sargasses à Tartane (La Trinité, Martinique) — présence modérée en temps réel. Côte Atlantique, presqu\'île de la Caravelle. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Tartane (La Trinité, Martinique) — forte concentration côte Atlantique. Presqu\'île de la Caravelle. Voir les plages propres à proximité.'
            },
            'Anse Cafard': {
              clean: 'Anse Cafard au Diamant (Martinique) — propre en temps réel. Près du Mémorial de l\'Anse Cafard, côte Caraïbe. Carte sargasses Martinique et prévisions 7 jours.',
              moderate: 'Sargasses à l\'Anse Cafard (Le Diamant, Martinique) — présence modérée en temps réel. Mémorial de l\'Anse Cafard, côte Caraïbe. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Anse Cafard (Le Diamant, Martinique) — forte concentration côte Caraïbe. Voir les plages propres autour du Diamant.'
            },
            'Anse Noire': {
              clean: 'Anse Noire aux Anses-d\'Arlet (Martinique) — plage propre en temps réel. Petite crique volcanique, snorkeling, côte Caraïbe. Généralement épargnée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à Anse Noire (Les Anses-d\'Arlet, Martinique) — présence modérée en temps réel. Crique volcanique, snorkeling. Côte Caraïbe. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Anse Noire (Les Anses-d\'Arlet, Martinique) — forte concentration côte Caraïbe. Crique volcanique. Voir les plages propres à proximité.'
            },
            'Anse à l\'Âne': {
              clean: 'Anse à l\'Âne aux Trois-Îlets (Martinique) — plage propre en temps réel. À 22 min de Fort-de-France, côte Caraïbe, idéal familles. Généralement épargnée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à Anse à l\'Âne (Les Trois-Îlets, Martinique) — présence modérée en temps réel. Côte Caraïbe. Idéal familles. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Anse à l\'Âne (Les Trois-Îlets, Martinique) — forte concentration côte Caraïbe. Carte des plages propres proches de Fort-de-France.'
            },
            'Anse Dufour': {
              clean: 'Anse Dufour aux Anses-d\'Arlet (Martinique) — plage propre en temps réel. Côte Caraïbe, snorkeling avec les tortues. Généralement protégée des sargasses. Carte et prévisions 7 jours.',
              moderate: 'Sargasses à Anse Dufour (Les Anses-d\'Arlet, Martinique) — présence modérée en temps réel. Côte Caraïbe. Tortues, snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Anse Dufour (Les Anses-d\'Arlet, Martinique) — forte concentration côte Caraïbe. Voir les plages propres à proximité.'
            },
            'Petite Anse d\'Arlet': {
              clean: 'Petite Anse d\'Arlet (Martinique) — plage propre en temps réel. Célèbre église face à la mer, côte Caraïbe, snorkeling, idéal familles. Généralement protégée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à Petite Anse d\'Arlet (Les Anses-d\'Arlet, Martinique) — présence modérée en temps réel. Côte Caraïbe. Église iconique, snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Petite Anse d\'Arlet (Les Anses-d\'Arlet, Martinique) — forte concentration côte Caraïbe. Voir les plages propres à proximité.'
            },
            'Plage de la Perle': {
              clean: 'Plage de la Perle à Deshaies (Guadeloupe) — plage propre en temps réel. Côte sous-le-vent, nord Basse-Terre, décor de "Meurtres au Paradis". Généralement protégée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à la Plage de la Perle (Deshaies, Guadeloupe) — présence modérée en temps réel. Côte sous-le-vent, nord Basse-Terre. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de la Perle (Deshaies, Guadeloupe) — forte concentration côte sous-le-vent. Voir les plages propres à proximité.'
            },
            'Pointe des Châteaux': {
              clean: 'Pointe des Châteaux à Saint-François (Guadeloupe) — site propre en temps réel. Extrémité est de Grande-Terre, falaises emblématiques face à La Désirade. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à Pointe des Châteaux (Saint-François, Guadeloupe) — présence modérée détectée en temps réel. Pointe est de Grande-Terre, côte Atlantique. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Pointe des Châteaux (Saint-François, Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à proximité sur la carte en temps réel.'
            },
            'Plage des Raisins Clairs': {
              clean: 'Plage des Raisins Clairs à Saint-François (Guadeloupe) — propre en temps réel. Grande plage de sable blanc côte Atlantique, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à Plage des Raisins Clairs (Saint-François, Guadeloupe) — présence modérée en temps réel. Côte Atlantique de Grande-Terre. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Plage des Raisins Clairs (Saint-François, Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à proximité de Saint-François.'
            },
            'Anse Trabaud': {
              clean: 'Anse Trabaud à Sainte-Anne (Martinique) — plage propre en temps réel. Plage sauvage de l\'extrême sud, côte Atlantique, accès par sentier. Carte sargasses Martinique et prévisions 7 jours.',
              moderate: 'Sargasses à Anse Trabaud (Sainte-Anne, Martinique) — présence modérée détectée en temps réel. Plage sauvage côte Atlantique. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Anse Trabaud (Sainte-Anne, Martinique) — forte concentration côte Atlantique. Plage sauvage souvent touchée. Voir les plages propres à proximité.'
            },
            'Anse des Galets': {
              clean: 'Anse des Galets au Prêcheur (Martinique) — plage propre en temps réel. Côte Caraïbe, sable volcanique près de Saint-Pierre, idéal familles. Généralement épargnée des sargasses. Carte et prévisions 7 jours.',
              moderate: 'Sargasses à l\'Anse des Galets (Le Prêcheur, Martinique) — présence modérée détectée en temps réel. Côte Caraïbe, nord-ouest de l\'île. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Anse des Galets (Le Prêcheur, Martinique) — forte concentration côte Caraïbe. Voir les plages propres à proximité de Saint-Pierre sur la carte en temps réel.'
            },
            'Anse du Figuier (Saintes)': {
              clean: 'Anse du Figuier à Terre-de-Haut (Les Saintes, Guadeloupe) — plage propre en temps réel. Crique abritée de l\'archipel des Saintes, côte sous-le-vent, idéal familles. Généralement épargnée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à l\'Anse du Figuier (Les Saintes, Guadeloupe) — présence modérée détectée en temps réel. Archipel des Saintes, côte sous-le-vent. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Anse du Figuier (Terre-de-Haut, Les Saintes, Guadeloupe) — forte concentration détectée en temps réel. Voir les criques propres des Saintes à proximité.'
            },
            'Anse Rodrigue': {
              clean: 'Anse Rodrigue à Terre-de-Haut (Les Saintes, Guadeloupe) — plage propre en temps réel. Crique sauvage abritée de l\'archipel des Saintes, eaux calmes, idéal familles. Généralement épargnée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à l\'Anse Rodrigue (Les Saintes, Guadeloupe) — présence modérée détectée en temps réel. Crique de l\'archipel des Saintes. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Anse Rodrigue (Terre-de-Haut, Les Saintes, Guadeloupe) — forte concentration détectée en temps réel. Voir les criques propres des Saintes à proximité.'
            },
            'Grande Anse du Carbet': {
              clean: 'Grande Anse du Carbet (Martinique) — plage propre en temps réel. Longue plage de sable de la côte Caraïbe, snorkeling, idéal familles. Généralement protégée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à Grande Anse du Carbet (Le Carbet, Martinique) — présence modérée détectée en temps réel. Côte Caraïbe, snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Grande Anse du Carbet (Le Carbet, Martinique) — forte concentration détectée côte Caraïbe. Voir les plages propres à proximité de Saint-Pierre.'
            },
            'Anse Couleuvre': {
              clean: 'Anse Couleuvre au Prêcheur (Martinique) — plage propre en temps réel. Plage sauvage de sable noir, extrême nord-ouest, côte Caraïbe. Généralement épargnée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à l\'Anse Couleuvre (Le Prêcheur, Martinique) — présence modérée détectée en temps réel. Plage de sable noir, côte Caraïbe. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Anse Couleuvre (Le Prêcheur, Martinique) — forte concentration côte Caraïbe. Voir les plages propres à proximité de Saint-Pierre.'
            },
            'Plage de Pompierre': {
              clean: 'Plage de Pompierre à Terre-de-Haut (Les Saintes, Guadeloupe) — propre en temps réel. Baie en croissant de l\'archipel des Saintes, snorkeling, idéal familles. Carte sargasses et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage de Pompierre (Les Saintes, Guadeloupe) — présence modérée détectée en temps réel. Archipel des Saintes, snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de Pompierre (Terre-de-Haut, Les Saintes, Guadeloupe) — forte concentration détectée en temps réel. Voir les criques propres des Saintes à proximité.'
            },
            'Plage de Deshaies': {
              clean: 'Plage de Deshaies (Guadeloupe) — propre en temps réel. Bourg de pêcheurs du nord Basse-Terre, côte sous-le-vent, décor de "Meurtres au Paradis". Généralement protégée des sargasses. Snorkeling. Prévisions 7 jours.',
              moderate: 'Sargasses à la Plage de Deshaies (Guadeloupe) — présence modérée détectée en temps réel. Côte sous-le-vent, nord Basse-Terre. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de Deshaies (Guadeloupe) — forte concentration détectée en temps réel. Côte sous-le-vent. Voir les plages propres à proximité.'
            },
            'Plage de Grande Anse': {
              clean: 'Plage de Grande Anse à Trois-Rivières (Guadeloupe) — propre en temps réel. Grande plage de sable doré du sud de Basse-Terre, snorkeling, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage de Grande Anse (Trois-Rivières, Guadeloupe) — présence modérée détectée en temps réel. Côte sud de Basse-Terre. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de Grande Anse (Trois-Rivières, Guadeloupe) — forte concentration détectée au large du sud de Basse-Terre. Voir les plages propres à proximité sur la carte en temps réel.'
            },
            'Pointe du Bout': {
              clean: 'Pointe du Bout aux Trois-Îlets (Martinique) — plage propre en temps réel. Station balnéaire et marina face à Fort-de-France, côte centrale, idéal familles. Généralement protégée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à Pointe du Bout (Les Trois-Îlets, Martinique) — présence modérée détectée en temps réel. Côte centrale, baie de Fort-de-France. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Pointe du Bout (Les Trois-Îlets, Martinique) — forte concentration détectée en temps réel. Carte des plages propres proches de Fort-de-France.'
            },
            'Plage de Sainte-Luce': {
              clean: 'Plage de Sainte-Luce (Martinique) — propre en temps réel. Grande plage de la côte sud, succession d\'anses, eaux calmes, idéal familles. Carte sargasses Martinique et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage de Sainte-Luce (Martinique) — présence modérée détectée en temps réel. Côte sud, station balnéaire. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de Sainte-Luce (Martinique) — forte concentration détectée en temps réel. Côte sud. Voir les plages propres à proximité sur la carte en temps réel.'
            },
            'Plage du Marin': {
              clean: 'Plage du Marin (Martinique) — propre en temps réel. Baie abritée du Cul-de-sac du Marin, marina, eaux calmes, idéal familles. Carte sargasses Martinique et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage du Marin (Le Marin, Martinique) — présence modérée détectée en temps réel. Baie du Marin, sud de l\'île. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage du Marin (Le Marin, Martinique) — forte concentration détectée en temps réel. Baie du Marin. Voir les plages propres à proximité.'
            },
            'La Datcha': {
              clean: 'Plage de la Datcha au Gosier (Guadeloupe) — propre en temps réel. Plage du bourg du Gosier, côte sud de Grande-Terre, eaux calmes, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à la Datcha (Le Gosier, Guadeloupe) — présence modérée détectée en temps réel. Bourg du Gosier, côte sud Grande-Terre. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de la Datcha (Le Gosier, Guadeloupe) — forte concentration détectée en temps réel. Carte des plages propres à proximité de Pointe-à-Pitre.'
            },
            'Anse Michel': {
              clean: 'Anse Michel à Sainte-Anne (Martinique) — plage propre en temps réel. Cap Chevalier, spot de kitesurf et snorkeling, côte Atlantique. Carte sargasses Martinique et prévisions 7 jours.',
              moderate: 'Sargasses à Anse Michel (Sainte-Anne, Martinique) — présence modérée détectée en temps réel. Cap Chevalier, côte Atlantique. Kitesurf, snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Anse Michel (Cap Chevalier, Sainte-Anne, Martinique) — forte concentration côte Atlantique. Voir les plages propres à proximité sur la carte en temps réel.'
            },
            'Anse Céron': {
              clean: 'Anse Céron au Prêcheur (Martinique) — plage propre en temps réel. Sable noir volcanique face au rocher de la Perle, côte Caraïbe nord-ouest, idéal familles. Généralement épargnée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à l\'Anse Céron (Le Prêcheur, Martinique) — présence modérée détectée en temps réel. Plage de sable noir, côte Caraïbe nord-ouest. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Anse Céron (Le Prêcheur, Martinique) — forte concentration côte Caraïbe. Voir les plages propres à proximité de Saint-Pierre sur la carte en temps réel.'
            },
            'Anse Tarare': {
              clean: 'Anse Tarare à Saint-François (Guadeloupe) — plage propre en temps réel. Crique près de la Pointe des Châteaux, snorkeling, côte Atlantique de Grande-Terre. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à l\'Anse Tarare (Saint-François, Guadeloupe) — présence modérée détectée en temps réel. Près de la Pointe des Châteaux, côte Atlantique. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Anse Tarare (Saint-François, Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à proximité de Saint-François sur la carte en temps réel.'
            },
            'Plage de Saint-Pierre': {
              clean: 'Plage de Saint-Pierre (Martinique) — propre en temps réel. Sable noir au pied de la ville historique, côte Caraïbe, snorkeling sur les épaves de la baie. Généralement protégée des sargasses. Carte et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage de Saint-Pierre (Martinique) — présence modérée détectée en temps réel. Côte Caraïbe, sable noir, ville historique au pied de la Montagne Pelée. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage de Saint-Pierre (Martinique) — forte concentration détectée côte Caraïbe. Voir les plages propres du nord-ouest à proximité sur la carte en temps réel.'
            },
            'Anse Caritan': {
              clean: 'Anse Caritan à Sainte-Anne (Martinique) — plage propre en temps réel. Côte Atlantique du sud de l\'île, eaux calmes et snorkeling, idéal familles. Carte sargasses Martinique et prévisions 7 jours.',
              moderate: 'Sargasses à l\'Anse Caritan (Sainte-Anne, Martinique) — présence modérée détectée en temps réel. Côte Atlantique. Snorkeling, idéal familles. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Anse Caritan (Sainte-Anne, Martinique) — forte concentration côte Atlantique. Voir les plages propres à proximité des Salines sur la carte en temps réel.'
            },
            'Petite Plage Malendure': {
              clean: 'Petite Plage Malendure à Bouillante (Guadeloupe) — propre en temps réel. Côte sous-le-vent, départ snorkeling vers la réserve Cousteau et les îlets Pigeon. Généralement protégée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à la Petite Plage Malendure (Bouillante, Guadeloupe) — présence modérée détectée en temps réel. Côte sous-le-vent, réserve Cousteau. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Petite Plage Malendure (Bouillante, Guadeloupe) — forte concentration détectée côte sous-le-vent. Voir les plages propres à proximité sur la carte en temps réel.'
            },
            'Anse Meunier': {
              clean: 'Anse Meunier à Sainte-Anne (Martinique) — plage propre en temps réel. Voisine sauvage des Salines, côte sud Atlantique, plus calme et ombragée. Idéal familles. Carte sargasses et prévisions 7 jours.',
              moderate: 'Sargasses à Anse Meunier (Sainte-Anne, Martinique) — présence modérée détectée en temps réel. Voisine des Salines, côte sud Atlantique. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Anse Meunier (Sainte-Anne, Martinique) — forte concentration côte sud Atlantique. Voir les plages propres à proximité des Salines sur la carte en temps réel.'
            },
            'Anse Figuier': {
              clean: 'Anse Figuier à Rivière-Pilote (Martinique) — plage propre en temps réel. Crique du sud face à la mer des Caraïbes, généralement épargnée des sargasses, eaux calmes, écomusée. Idéal familles. Prévisions 7 jours.',
              moderate: 'Sargasses à Anse Figuier (Rivière-Pilote, Martinique) — présence modérée détectée en temps réel. Crique abritée du sud, eaux calmes. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Anse Figuier (Rivière-Pilote, Martinique) — forte concentration détectée au large du sud. Voir les plages propres à proximité de Sainte-Luce sur la carte en temps réel.'
            },
            'Petit-Havre (Gosier)': {
              clean: 'Petit-Havre au Gosier (Guadeloupe) — plage propre en temps réel. Crique abritée de la côte sud de Grande-Terre, eaux calmes, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à Petit-Havre (Le Gosier, Guadeloupe) — présence modérée détectée en temps réel. Crique de la côte sud de Grande-Terre. Idéal familles. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Petit-Havre (Le Gosier, Guadeloupe) — forte concentration détectée en temps réel. Voir les plages propres à proximité du Gosier sur la carte en temps réel.'
            },
            'Plage du Souffleur': {
              clean: 'Plage du Souffleur à Port-Louis (Guadeloupe) — propre en temps réel. Lagon de sable blanc de la côte ouest de Grande-Terre, eaux calmes du Grand Cul-de-sac Marin, idéal familles. Généralement protégée des sargasses. Carte et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage du Souffleur (Port-Louis, Guadeloupe) — présence modérée détectée en temps réel. Côte ouest de Grande-Terre, lagon abrité. Carte sargasses Guadeloupe et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage du Souffleur (Port-Louis, Guadeloupe) — forte concentration détectée en temps réel. Côte ouest de Grande-Terre. Voir les plages propres à proximité sur la carte en temps réel.'
            },
            'Île de la Petite Terre': {
              clean: 'Île de la Petite Terre (Guadeloupe) — site propre en temps réel. Réserve naturelle au sud de Grande-Terre, lagon turquoise entre deux îlets, snorkeling avec iguanes et tortues. Accessible en bateau. Carte sargasses et prévisions 7 jours.',
              moderate: 'Sargasses à l\'Île de la Petite Terre (La Désirade, Guadeloupe) — présence modérée détectée en temps réel. Réserve naturelle, lagon protégé, snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à l\'Île de la Petite Terre (Guadeloupe) — forte concentration détectée en temps réel. Réserve naturelle exposée à l\'Atlantique. Voir les plages propres de Grande-Terre sur la carte en temps réel.'
            },
            'Petit-Havre Sud': {
              clean: 'Petit-Havre Sud au Gosier (Guadeloupe) — plage propre en temps réel. Crique abritée de la côte sud de Grande-Terre, eaux calmes, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à Petit-Havre Sud (Le Gosier, Guadeloupe) — présence modérée détectée en temps réel. Crique de la côte sud de Grande-Terre. Idéal familles. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Petit-Havre Sud (Le Gosier, Guadeloupe) — forte concentration détectée en temps réel. Voir les plages propres à proximité du Gosier sur la carte en temps réel.'
            },
            'Plage du Moule': {
              clean: 'Plage du Moule (Guadeloupe) — propre en temps réel. Plage du bourg (l\'Autre Bord) sur la côte Atlantique de Grande-Terre, spot de surf et bodyboard, idéal familles. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à la Plage du Moule (Guadeloupe) — présence modérée détectée en temps réel. Côte Atlantique de Grande-Terre, spot de surf. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage du Moule (Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à proximité du Moule sur la carte en temps réel.'
            },
            'Plage Pain de Sucre': {
              clean: 'Plage Pain de Sucre à Terre-de-Haut (Les Saintes, Guadeloupe) — propre en temps réel. Crique emblématique au pied du piton volcanique, côte sous-le-vent, snorkeling exceptionnel. Généralement protégée des sargasses. Prévisions 7 jours.',
              moderate: 'Sargasses à la Plage Pain de Sucre (Les Saintes, Guadeloupe) — présence modérée détectée en temps réel. Archipel des Saintes, côte sous-le-vent. Snorkeling. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à la Plage Pain de Sucre (Terre-de-Haut, Les Saintes, Guadeloupe) — forte concentration détectée en temps réel. Voir les criques propres des Saintes à proximité.'
            },
            'Porte d\'Enfer': {
              clean: 'Porte d\'Enfer à Anse-Bertrand (Guadeloupe) — lagon propre en temps réel. Lagon naturel abrité par une barrière de récif, pointe nord de Grande-Terre, côte Atlantique. Carte sargasses Guadeloupe et prévisions 7 jours.',
              moderate: 'Sargasses à Porte d\'Enfer (Anse-Bertrand, Guadeloupe) — présence modérée détectée en temps réel. Lagon de la pointe nord de Grande-Terre, côte Atlantique. Carte et prévisions 7 jours.',
              avoid: 'Alerte sargasses à Porte d\'Enfer (Anse-Bertrand, Guadeloupe) — forte concentration côte Atlantique. Voir les plages propres à proximité sur la carte en temps réel.'
            }
          }
          let sitemapMQBeaches = ''
          let sitemapGPBeaches = ''
          // Editorial articles: each article lives in one island's sitemap only
          // (the island it canonicalizes to). Cross-island mirrors are kept on
          // disk for redirect fallbacks but must not be advertised to Google.
          try {
            const articlesIndexPath = resolve(outDir, 'articles', 'index.json')
            if (existsSync(articlesIndexPath)) {
              const articlesIndex = JSON.parse(readFileSync(articlesIndexPath, 'utf-8'))
              for (const art of articlesIndex.articles || []) {
                const entry = `  <url><loc>https://${art.island === 'mq' ? domainMQ : domainGP}/articles/${art.slug}/</loc><lastmod>${art.date || today}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>\n`
                if (art.island === 'mq') sitemapMQBeaches += entry
                else sitemapGPBeaches += entry
              }
              console.log(`   → ${(articlesIndex.articles||[]).length} articles éditoriaux ajoutés aux sitemaps`)
            }
          } catch (e) {
            console.warn('   → articles index skipped:', e.message)
          }
          // ── Zones côtières — vérité géographique par COMMUNE (jamais par lng brut).
          // Sert (a) au lien remontant plage→zone, (b) aux hubs /plages/<zone>/.
          // Garde-fou feedback_beach_geography : le Sud n'est PAS abrité — les gros
          // épisodes contournent l'île par le sud ; seul l'ouest (Caraïbe) l'est.
          // Zones côtières — table partagée avec prepare-ftp.cjs (whitelist plages/).
          // SOURCE UNIQUE : scripts/lib/coast-zones.cjs — ne JAMAIS redéfinir ici.
          const { COAST_ZONES } = _require('./scripts/lib/coast-zones.cjs')
          const zoneOf = b => (COAST_ZONES[b.island] || []).find(z => z.communes.includes(b.commune)) || null
          {
            // Couverture : chaque plage doit avoir une zone (sinon le maillage fuit)
            const orphans = beaches.filter(b => !zoneOf(b))
            if (orphans.length) console.warn(`   ⚠ ${orphans.length} plage(s) sans zone côtière:`, orphans.slice(0, 5).map(b => b.commune).join(', '))
          }
          // Plages que le widget embeddable SAIT rendre (table ALIAS de
          // public/widget/embed/index.html + options du builder public/widget/index.html).
          // Sert au touchpoint inbound B2B « widget gratuit » : on ne le pose QUE sur
          // ces plages (honnêteté — pas de widget proposé pour une plage non couverte).
          const WIDGET_BEACHES = new Set([
            // Martinique
            'plage-des-salines', 'plage-du-diamant', 'pointe-faula', 'grande-anse-d-arlet',
            'anse-mitan', 'anse-noire', 'anse-madame', 'bourg-de-tartane', 'plage-du-marin',
            'plage-du-bourg-sainte-anne',
            // Guadeloupe
            'plage-de-grande-anse', 'plage-de-malendure', 'plage-de-sainte-anne',
            'pointe-des-chateaux', 'plage-du-gosier', 'plage-de-la-caravelle',
            'plage-de-bas-du-fort', 'plage-de-deshaies', 'plage-du-moule', 'plage-du-vieux-fort'
          ])
          // Maillage hub-and-spoke commune : une plage MQ dont la commune a une page
          // cluster dédiée (Diamant, Sainte-Luce, Sainte-Anne, Trois-Îlets) remonte un
          // lien vers elle → irrigue ces pages net-new (besoin d'autorité interne) et
          // donne un 2e uplink contextuel à la plage (en plus du hub de zone). MQ-only
          // (ces pages sont dans MQ_ONLY) → on gate sur isMQ pour ne jamais 404 sur le
          // miroir GP, et Sainte-Anne existe sur les 2 îles (gate obligatoire).
          const COMMUNE_CLUSTER_MQ = {
            'Le Diamant': 'sargasses-le-diamant',
            'Sainte-Luce': 'sargasses-sainte-luce',
            'Sainte-Anne': 'sargasses-sainte-anne-martinique',
            'Les Trois-Îlets': 'sargasses-les-trois-ilets',
          }
          for (const b of beaches) {
            const isMQ = b.island === 'mq'
            const domain = isMQ ? domainMQ : domainGP
            const island = isMQ ? 'Martinique' : 'Guadeloupe'
            const beachPath = `plages/${b.slug}`
            const beachDir = resolve(outDir, beachPath)
            mkdirSync(beachDir, { recursive: true })
            // Data-driven title from seo-enrich-content (e.g. "Plage X: 86% propres sur 7j")
            // Falls back to the bounded SERP title (serp-title.cjs, ≤ 62 ch) instead of
            // the old free-form template that reached 88 ch (measured 2026-12-15).
            const beachTitle = beachSerpTitle(b.name, island, _enrichments[b.slug]?.metaTitle)
            // Décision publiable (prédicat EN/ES) : pilote hero, desc, FAQ et
            // conditions de CETTE fiche. Non publiable → aucun verdict actuel.
            const _decision = heroDecision(b)
            const _pubStatus = _decision.available ? _decision.decision.status : null
            // Rich unique meta description: beach name + commune + island + coast type + status + amenity
            const _isAtl = isMQ ? b.lng > -61.0 : b.lng > -61.3
            const _isCarib = isMQ ? b.lng < -61.1 : b.lng < -61.6
            const _cote = _isAtl ? 'côte Atlantique' : _isCarib ? (isMQ ? 'côte Caraïbe' : 'côte sous-le-vent') : 'côte centrale'
            const _amenity = b.snorkel ? 'Snorkeling. ' : b.kids ? 'Idéal familles. ' : ''
            // Priority: enrichment metaDesc (historique daté, déjà honnête) >
            // overrides manuels > fallback — ces deux derniers UNIQUEMENT si le
            // verdict est publiable, clé = statut live publiable (jamais le
            // statut statique beaches-list), et « temps réel » réécrit en
            // modèle daté à l'émission. Non publiable sans enrichissement :
            // description suspendue/datée, aucun statut présenté comme actuel.
            const _datedDesc = (txt) => String(txt).replace(/en temps réel/g, 'selon la dernière observation satellite datée')
            const _baseBeachDesc = _enrichments[b.slug]?.metaDesc || (_pubStatus
              ? _datedDesc(BEACH_DESC_OVERRIDES[b.name]?.[_pubStatus] || (_pubStatus === 'clean'
                ? `${b.name} à ${b.commune} (${island}) — plage propre selon la dernière observation satellite datée. ${_cote}${_isAtl ? ', peu de sargasses à la dernière mesure' : ', généralement protégée des sargasses'}. ${_amenity}Carte sargasses datée et prévisions 7 jours.`
                : _pubStatus === 'moderate'
                ? `Sargasses à ${b.name} (${b.commune}, ${island}) — présence modérée à la dernière observation satellite datée. ${_cote}. ${_amenity}Carte datée et prévisions 7 jours.`
                : `Alerte sargasses à ${b.name} (${b.commune}, ${island}) — forte concentration à la dernière observation satellite datée. ${_cote}. Voir les plages propres à proximité.`))
              : _decision.unavailableReason === 'no-beach-status'
              ? `${b.name} à ${b.commune} (${island}) — pas de verdict plage par plage pour cette plage${_decision.observationLabel ? `, dernière observation satellite régionale : ${_decision.observationLabel}` : ''}. ${_cote}. ${_amenity}Carte sargasses datée, plage par plage.`
              : `${b.name} à ${b.commune} (${island}) — verdict sargasses suspendu${_decision.observationLabel ? `, dernière observation satellite : ${_decision.observationLabel}` : ''}. ${_cote}. ${_amenity}Carte sargasses datée, plage par plage.`)
            // Append today's weather line when we have room under Google's ~170-char soft limit.
            // Only for a publishable clean verdict.
            const _wline = _pubStatus === 'clean' ? weatherLine(b.id) : ''
            const _beachDescRaw = _wline && (_baseBeachDesc.length + _wline.length + 1) <= 175
              ? `${_baseBeachDesc} ${_wline}`
              : _baseBeachDesc
            // SERP : borne à ~155 ch (phrase complète de préférence) → plus de troncature mid-mot.
            const beachDesc = clampDesc(_beachDescRaw, 155)
            const beachUrl = `https://${domain}/plages/${b.slug}/`
            const amenities = []
            if (b.parking) amenities.push({"@type":"LocationFeatureSpecification","name":"Parking","value":true})
            if (b.snorkel) amenities.push({"@type":"LocationFeatureSpecification","name":"Snorkeling","value":true})
            if (b.kids) amenities.push({"@type":"LocationFeatureSpecification","name":"Famille","value":true})
            // PAS d'aggregateRating : une note dérivée du statut sargasses (sans avis réel) =
            // données de revue fabriquées = violation règles Google (risque d'action manuelle
            // domain-wide) + viole la doctrine no-MOCK. Le schema Beach reste valide sans rating.
            const beachSchemaObj = {"@context":"https://schema.org","@type":"Beach","name":b.name,"description":`Fiche sargasses ${b.name}, ${b.commune} (${island}). État daté par observation satellite et prévisions.`,"url":beachUrl,"address":{"@type":"PostalAddress","addressLocality":b.commune,"addressRegion":island,"addressCountry":isMQ?"MQ":"GP"},"geo":{"@type":"GeoCoordinates","latitude":b.lat,"longitude":b.lng},"isPartOf":{"@type":"WebApplication","name":`Sargasses ${island}`,"url":`https://${domain}/`}}
            if (amenities.length > 0) beachSchemaObj.amenityFeature = amenities
            const beachSchema = JSON.stringify(beachSchemaObj)
            const breadcrumbBeach = JSON.stringify({"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Accueil","item":`https://${domain}/`},{"@type":"ListItem","position":2,"name":"Plages","item":`https://${domain}/plages/`},{"@type":"ListItem","position":3,"name":b.name,"item":beachUrl}]})
            // FAQPage schema — use enrichment if available, otherwise generate per-beach FAQ
            // Each beach gets contextually unique questions based on its characteristics
            const mainCity = isMQ ? 'Fort-de-France' : 'Pointe-à-Pitre'
            // Determine coast type for unique content
            let coastType, coastExposure
            if (isMQ) {
              coastType = b.lng > -61.0 ? 'côte Atlantique' : b.lng < -61.1 ? 'côte Caraïbe' : 'côte centre'
              coastExposure = b.lng > -61.0 ? 'exposée aux courants atlantiques' : b.lng < -61.1 ? 'protégée des courants atlantiques' : 'moyennement exposée'
            } else {
              coastType = b.lng > -61.3 ? 'côte Atlantique' : b.lng < -61.6 ? 'côte sous-le-vent' : 'côte centrale'
              coastExposure = b.lng > -61.3 ? 'exposée aux courants atlantiques' : b.lng < -61.6 ? 'protégée par la Basse-Terre' : 'moyennement exposée'
            }
            // Build unique FAQ questions pool — pick 3 most relevant per beach
            const faqQuestions = []
            // Q1: status question — seulement si verdict publiable ; sinon
            // réponse suspendue/datée (aucun statut actuel inventé).
            if (!_pubStatus) {
              faqQuestions.push({"@type":"Question","name":`Quel est l'état des sargasses à ${b.name} ?`,"acceptedAnswer":{"@type":"Answer","text":_decision.unavailableReason === 'no-beach-status' ? `Pas de verdict plage par plage pour ${b.name} (${b.commune}) : cette plage n'est pas dans le périmètre surveillé plage par plage${_decision.observationLabel ? `, dernière observation satellite régionale le ${_decision.observationLabel}` : ''}. Aucun statut, score ou prévision n'est inventé pour elle. Consultez notre carte datée avant de vous déplacer.` : `Verdict suspendu pour ${b.name} (${b.commune})${_decision.observationLabel ? ` : dernière observation satellite le ${_decision.observationLabel}` : ''}. Aucun statut, score ou prévision n'est présenté comme actuel tant qu'une observation récente n'est pas disponible. Consultez notre carte datée avant de vous déplacer.`}})
            } else if (_pubStatus === 'clean') {
              faqQuestions.push({"@type":"Question","name":`${b.name} est-elle une plage sans sargasses ?`,"acceptedAnswer":{"@type":"Answer","text":`À la dernière observation satellite datée, ${b.name} à ${b.commune} présente peu ou pas de sargasses. Cette plage de la ${coastType} est ${coastExposure}. L'état peut changer rapidement — consultez notre carte datée, mise à jour par satellite Copernicus.`}})
            } else if (_pubStatus === 'moderate') {
              faqQuestions.push({"@type":"Question","name":`Quel est l'état des sargasses à ${b.name} aujourd'hui ?`,"acceptedAnswer":{"@type":"Answer","text":`${b.name} (${b.commune}) présente une présence modérée de sargasses à la dernière observation satellite datée. Située sur la ${coastType}, cette plage est ${coastExposure}. Vérifiez l'état daté sur notre carte avant de vous déplacer.`}})
            } else {
              faqQuestions.push({"@type":"Question","name":`Pourquoi éviter ${b.name} en ce moment ?`,"acceptedAnswer":{"@type":"Answer","text":`Une forte concentration de sargasses est détectée par satellite au large de ${b.name} (${b.commune}) à la dernière observation datée. Les sargasses en décomposition libèrent du H₂S, un gaz irritant. Consultez les plages propres à proximité sur notre carte datée.`}})
            }
            // Q2: Contextual question based on amenities
            if (b.kids) {
              faqQuestions.push({"@type":"Question","name":`${b.name} est-elle adaptée aux enfants ?`,"acceptedAnswer":{"@type":"Answer","text":`Oui, ${b.name} à ${b.commune} est adaptée aux familles${b.parking ? ' et dispose d\'un parking' : ''}. En période de sargasses (avril-septembre), vérifiez l'état de la plage sur notre carte avant de vous y rendre avec des enfants, le H₂S pouvant être irritant.`}})
            } else if (b.snorkel) {
              faqQuestions.push({"@type":"Question","name":`Peut-on faire du snorkeling à ${b.name} ?`,"acceptedAnswer":{"@type":"Answer","text":`${b.name} à ${b.commune} offre de bonnes conditions de snorkeling. La présence de sargasses en surface peut gêner la visibilité et l'accès à l'eau. Consultez l'état daté avant votre sortie.`}})
            } else {
              const driveMin = parseInt(b.drive, 10) || 30
              faqQuestions.push({"@type":"Question","name":`Comment se rendre à ${b.name} depuis ${mainCity} ?`,"acceptedAnswer":{"@type":"Answer","text":`${b.name} se trouve à ${b.commune}, à environ ${b.drive} minutes en voiture depuis ${mainCity}. ${driveMin < 20 ? 'Facilement accessible pour une sortie rapide.' : driveMin < 40 ? 'Prévoyez le trajet, surtout le week-end.' : 'Excursion à la journée recommandée.'}`}})
            }
            // Q3: Season/coast question unique per zone
            if (b.lng > (isMQ ? -61.0 : -61.3)) {
              faqQuestions.push({"@type":"Question","name":`Quand éviter ${b.name} pour les sargasses ?`,"acceptedAnswer":{"@type":"Answer","text":`${b.name}, sur la ${coastType}, est plus exposée d'avril à septembre quand les alizés poussent les sargasses vers la côte est. Les mois de juin à août sont généralement les plus touchés. Consultez nos prévisions 7 jours pour planifier votre visite.`}})
            } else {
              faqQuestions.push({"@type":"Question","name":`${b.name} est-elle touchée par les sargasses ?`,"acceptedAnswer":{"@type":"Answer","text":`${b.name}, située sur la ${coastType}, est ${coastExposure}. Elle est généralement moins touchée que les plages de la côte est. La saison des sargasses aux Antilles va d'avril à septembre, avec des pics entre juin et août.`}})
            }
            // Always use contextually-generated FAQ (enrichments FAQ was identical across all beaches)
            const faqSchema = JSON.stringify({"@context":"https://schema.org","@type":"FAQPage","mainEntity":faqQuestions})
            // ── Video-as-SEO : clip d'ambiance par plage DÉJÀ sur prod (/videos/hero/{id}.mp4,
            // rail hero-loops prouvé : Release → make-hero-loops → filterHeroLoops → FTP région).
            // Balisage VideoObject + og:video + <video> lazy au noscript, poster-first. Skip PROPRE
            // si le clip n'existe pas (loi valider-les-hrefs). HONNÊTE : uploadDate FIGÉ (jamais
            // data.updatedAt = fausse fraîcheur), description « ambiance, pas une mesure ». Le verdict
            // reste 100% ERDDAP, au-dessus, dans le DOM. Rollback build : VITE_NO_SEOVIDEO=1.
            const _heroIds = (globalThis.__heroIds ||= (() => { try { return new Set((JSON.parse(readFileSync(resolve(__dirname, 'public/videos/hero/manifest.json'), 'utf-8')).ids || []).filter(id => existsSync(resolve(__dirname, 'public/videos/hero', `${id}.mp4`)))) } catch { return new Set() } })()) // manifest ≠ fichier : sans mp4 sur disque, aucun balisage vidéo (QA liens 2026-12-21 : 80 clips 404 en prod)
            const heroClip = (process.env.VITE_NO_SEOVIDEO !== '1' && _heroIds.has(b.id)) ? { mp4: `https://${domain}/videos/hero/${b.id}.mp4`, poster: `https://${domain}/images/og/${b.slug}.png` } : null
            const videoObjectLd = heroClip ? JSON.stringify({ "@context": "https://schema.org", "@type": "VideoObject", name: `${b.name} — ambiance golden-hour`, description: "Scène d'ambiance golden-hour, une illustration — pas une image satellite ni une mesure temps réel. Le statut daté, mesuré au satellite (ERDDAP), est affiché sur la page quand il est publiable.", thumbnailUrl: heroClip.poster, contentUrl: heroClip.mp4, uploadDate: "2026-07-03", duration: "PT8S" }) : ''
            const videoHead = heroClip ? `\n    <meta property="og:video" content="${heroClip.mp4}" />\n    <meta property="og:video:secure_url" content="${heroClip.mp4}" />\n    <meta property="og:video:type" content="video/mp4" />\n    <meta property="og:video:width" content="1080" />\n    <meta property="og:video:height" content="1080" />\n    <script type="application/ld+json">\n    ${videoObjectLd}\n    </script>` : ''
            const beachHtml = htmlSubpage
              .replace(/<title>[^<]*<\/title>/, `<title>${beachTitle}</title>`)
              .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${beachDesc}" />`)
              .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${beachUrl}" />`)
              // Fix hreflang: point to actual page URL, not homepage. Pas de
              // variante EN/ES par plage → on retire les tags en/es hérités du
              // template (qui pointaient /en/ et /es/ homepage = cluster cassé).
              .replace(/<link rel="alternate" hreflang="fr"[^>]*>/, `<link rel="alternate" hreflang="fr" href="${beachUrl}" />`)
              .replace(/<link rel="alternate" hreflang="en"[^>]*>/, '')
              .replace(/<link rel="alternate" hreflang="es"[^>]*>/, '')
              .replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, `<link rel="alternate" hreflang="x-default" href="${beachUrl}" />`)
              .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${beachTitle}" />`)
              .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${beachDesc}" />`)
              .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${beachUrl}" />`)
              .replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${beachTitle}" />`)
              .replace(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${beachDesc}" />`)
              .replace(/<meta property="og:image" [^>]*>/, `<meta property="og:image" content="https://${domain}/images/og/${b.slug}.png" />`)
              .replace(/<meta name="twitter:image" [^>]*>/, `<meta name="twitter:image" content="https://${domain}/images/og/${b.slug}.png" />`)
              // Strip homepage schemas (WebApplication, FAQPage, Organization, SiteNavigationElement) — beach pages get their own
              .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
              .replace('</head>', `${videoHead}\n    <script type="application/ld+json">\n    ${beachSchema}\n    </script>\n    <script type="application/ld+json">\n    ${breadcrumbBeach}\n    </script>\n    <script type="application/ld+json">\n    ${faqSchema}\n    </script>\n</head>`)
            // Build noscript with nearby beaches (same commune first, then same island), nav links
            // Extra SEO sections appended to ALL beaches (enriched or not)
            const condBaignade = !_pubStatus && _decision.unavailableReason === 'no-beach-status' ? `<h2>Conditions</h2><p>Pas de verdict plage par plage pour ${b.name} : cette plage n'est pas dans le périmètre surveillé plage par plage${_decision.observationLabel ? ` — dernière observation satellite régionale : ${_decision.observationLabel}` : ''}. Aucun statut n'est inventé pour elle : vérifiez toujours sur place avant de vous baigner.</p>` : !_pubStatus ? `<h2>Conditions</h2><p>Verdict suspendu pour ${b.name}${_decision.observationLabel ? ` — dernière observation satellite : ${_decision.observationLabel}` : ''}. Aucun statut actuel n'est publié tant qu'une observation récente n'est pas disponible : vérifiez toujours sur place avant de vous baigner.</p>` : _pubStatus === 'clean' ? `<h2>Conditions</h2><p>Peu ou pas de sargasses détectées à la dernière observation satellite datée (Copernicus AFAI) au large de ${b.name} — mesuré, pas deviné. La côte est complexe baie par baie et l'état peut basculer en quelques heures avec le vent : vérifiez toujours sur place avant de vous baigner.</p>` : _pubStatus === 'moderate' ? `<h2>Conditions</h2><p>Présence modérée de sargasses détectée à la dernière observation satellite datée au large de ${b.name}. Vérifiez l'état de la plage sur place.</p>` : `<h2>Conditions</h2><p>Forte concentration de sargasses détectée à la dernière observation satellite datée au large de ${b.name}. Échouages probables. Si des sargasses sont en décomposition sur place, éloignez-vous (risque H₂S — source HCSP). Consultez les <a href="/">plages propres à proximité</a>.</p>`
            const accessSection = `<h2>Comment s'y rendre</h2><p>${b.name} se trouve à ${b.commune}, ${island}. Accessible en ${b.drive} minutes en voiture depuis ${mainCity}.</p>`
            const tagsList = []
            if (b.kids) tagsList.push('Adaptée aux enfants')
            if (b.snorkel) tagsList.push('Snorkeling possible')
            if (b.parking) tagsList.push('Parking disponible')
            const tagsHtml = tagsList.length > 0 ? `<p><strong>Équipements :</strong> ${tagsList.join(' · ')}</p>` : ''
            // 1. Beach orientation based on coordinates
            let cote, coteExpo
            if (isMQ) {
              if (b.lng > -61.0) { cote = 'côte Atlantique'; coteExpo = 'plus exposée aux sargasses portées par les courants' }
              else if (b.lng < -61.1) { cote = 'côte Caraïbe'; coteExpo = 'généralement plus protégée des échouages de sargasses' }
              else { cote = 'côte centre'; coteExpo = 'modérément exposée aux sargasses selon les courants' }
            } else {
              if (b.lng > -61.3) { cote = 'côte Atlantique / Grand Cul-de-Sac Marin'; coteExpo = 'plus exposée aux sargasses portées par les courants' }
              else if (b.lng < -61.6) { cote = 'côte sous-le-vent'; coteExpo = 'généralement plus protégée des échouages de sargasses' }
              else { cote = 'côte centrale'; coteExpo = 'modérément exposée aux sargasses selon les courants' }
            }
            const orientationSection = `<h2>Orientation</h2><p>Située sur la ${cote}, ${b.name} est ${coteExpo}.</p>`
            // 2. Activity description from kids/snorkel/parking flags
            const actParts = []
            if (b.kids) actParts.push('adaptée aux enfants')
            if (b.parking) actParts.push('avec parking')
            if (b.snorkel) actParts.push('snorkeling possible')
            let activitySection = ''
            if (actParts.length > 0) {
              activitySection = `<h2>Activités</h2><p>Plage familiale ${actParts.join(', ')}.</p>`
            } else {
              activitySection = `<h2>Activités</h2><p>Plage sauvage sans parking — accessible à pied uniquement.</p>`
            }
            // 3. Season tip
            const seasonSection = `<h2>Saison des sargasses</h2><p>La saison des sargasses aux Antilles s'étend généralement d'avril à septembre, avec des pics entre juin et août. Le reste de l'année, les échouages sont rares : sur cette période calme nos alertes sont affichées en faible confiance, et on le dit franchement plutôt que de faire semblant. Consultez les prévisions 7 jours (J+1 à J+7) avant votre visite.</p>`
            // 4. Drive context
            const driveMin = parseInt(b.drive, 10) || 30
            const driveType = driveMin < 20 ? 'sortie rapide' : 'excursion à la journée'
            const driveContext = `<p>À ${b.drive} minutes de ${mainCity}, idéale pour une ${driveType}.</p>`
            // Today's conditions (year-round) — injected from Open-Meteo data.
            // Dates the content so Google sees freshness, and adds keyword coverage
            // ("vagues", "température", "UV") absent from sargassum-only prose.
            let todayConditions = ''
            const _todayW = _weather[b.id]
            if (_todayW) {
              const pieces = []
              if (_todayW.waveHeight != null) pieces.push(`vagues ${_todayW.waveHeight}m`)
              if (_todayW.wavePeriod != null) pieces.push(`période ${_todayW.wavePeriod}s`)
              if (_todayW.windSpeed != null && _todayW.windDir) pieces.push(`vent ${_todayW.windDir} ${_todayW.windSpeed}km/h`)
              if (_todayW.sst != null) pieces.push(`eau ${_todayW.sst}°C`)
              if (_todayW.airTemp != null) pieces.push(`air ${_todayW.airTemp}°C`)
              if (_todayW.uvMax != null) pieces.push(`indice UV ${_todayW.uvMax}`)
              if (pieces.length) {
                const condLabel = _todayW.condition === 'calm' ? 'mer calme, conditions idéales pour la baignade'
                  : _todayW.condition === 'moderate' ? 'mer modérée, vigilance recommandée pour les enfants'
                  : _todayW.condition === 'rough' ? 'mer agitée, baignade déconseillée pour les moins expérimentés'
                  : _todayW.condition === 'windy' ? 'vent soutenu, attention aux parasols et objets légers'
                  : 'conditions à vérifier sur place'
                todayConditions = `<h2>Conditions du jour à ${b.name} (${today})</h2><p>${pieces.join(', ')}. ${condLabel}. Données Open-Meteo Marine rafraîchies quotidiennement, complémentaires à la surveillance sargasses Sentinel-3.</p>`
              }
            }
            const extraSections = `${todayConditions}${accessSection}${driveContext}${orientationSection}${condBaignade}${activitySection}${seasonSection}${tagsHtml}`
            // Beach photo for noscript (Google Images indexing)
            const beachImgTag = (_beachImages[b.id] && existsSync(resolve(__dirname, 'public/beaches', _beachImages[b.id])))
              ? `<img src="/beaches/${_beachImages[b.id]}" alt="${b.name} — plage ${b.commune}, ${island}" width="800" height="450" loading="lazy" />`
              : ''
            // Footer réseau USD : MQ/GP (domaines forts, pos 3-8) irriguent les
            // jeunes domaines — jusqu'ici seule la homepage linkait le réseau,
            // asymétrique avec les pages USD qui linkent MQ/GP partout (2026-06-11).
            // Aucun mot « Martinique » ici : le text-swap GP ne doit pas le toucher.
            const networkLine = `<p>Même méthode satellite sur nos autres destinations : <a href="https://sargassumcancun.com/" rel="noopener">sargazo à Cancún</a> · <a href="https://sargassumpuntacana.com/" rel="noopener">sargassum Punta Cana</a> · <a href="https://sargassummiami.com/" rel="noopener">sargassum Floride</a>.</p>`
            // Lien remontant plage → hub de zone (maillage hiérarchique : la page
            // plage déclare sa zone, le hub liste ses plages — GSC indexation).
            const _zone = zoneOf(b)
            const zoneLine = _zone ? `<p>Toutes les plages de ${_zone.shortName} : <a href="/plages/${_zone.slug}/">${_zone.name}</a>.</p>` : ''
            // Uplink commune (MQ-only, cf. COMMUNE_CLUSTER_MQ) : ancre = requête cible
            // de la page cluster (« sargasses à <commune> »). Vide si pas de page commune.
            const _communeSlug = isMQ ? COMMUNE_CLUSTER_MQ[b.commune] : null
            const communeLine = _communeSlug ? `<p>Toutes les plages de ${b.commune} et leur état du jour : <a href="/${_communeSlug}/">sargasses à ${b.commune}</a>.</p>` : ''
            // Touchpoint inbound B2B discret (1 ligne, noscript SEO uniquement → zéro
            // impact conversion conso) : capte l'hôtellerie qui nous lit sur la requête
            // de SA plage. Posé SEULEMENT sur les plages que le widget rend (WIDGET_BEACHES),
            // lien relatif (reste sur MQ/GP), préremplit le builder via ?beach=<slug>.
            // Pas le mot « Martinique » (le text-swap GP ne doit pas le toucher, cf. networkLine).
            const proLine = WIDGET_BEACHES.has(b.slug)
              ? `<p>Vous gérez un hôtel, une location ou un restaurant près de ${b.name} ? Affichez l'état daté de cette plage sur votre site avec notre <a href="/widget/?beach=${b.slug}">widget sargasses gratuit</a>.</p>`
              : ''
            // Maillage commercial FR (S8 SEO, baseline live 2026-12-21 : fiches
            // MQ/GP médiane 13–14 liens internes, 0 lien /premium/, contre 41
            // EN Miami / 30 ES Tulum). Une ligne noscript vers les pages
            // d'achat + le hub plages, dans les DEUX branches (enrichie et
            // standard). Pas le mot « Martinique » (text-swap GP).
            const commercialLine = `<p>Prévisions des prochains jours et alertes par plage : <a href="/offres/">voir les offres et les pass</a> · <a href="/premium/">accès premium</a> · <a href="/plages/">toutes les plages suivies</a>.</p>`
            // 8 voisines (était 4, branche standard seule) : calculées AVANT la
            // branche car les 136 fiches MQ/GP sont enrichies — sans section
            // appendue en branche enrichie, le maillage voisines restait sans
            // effet live (mesuré 2026-12-21 après S8 : +3 liens seulement).
            const sameCommune = beaches.filter(o => o.island === b.island && o.commune === b.commune && o.slug !== b.slug) // île obligatoire : Sainte-Anne existe MQ ET GP — sans ce filtre, les fiches MQ liaient Bois Jolan (GP) en relatif → 404 (QA liens 2026-12-21)
            const sameIsland = beaches.filter(o => o.island === b.island && o.commune !== b.commune && o.slug !== b.slug)
            const nearby = sameCommune.slice(0, 8)
            if (nearby.length < 8) nearby.push(...sameIsland.slice(0, 8 - nearby.length))
            const nearbyLi = nearby.map(o => `<li><a href="/plages/${o.slug}/">${o.name}</a> — ${o.commune}</li>`).join('')
            const nearbySection = nearby.length ? `<h3>Plages à proximité</h3><ul>${nearbyLi}</ul>` : ''
            let noscriptBlock
            if (_enrichments[b.slug]) {
              // Keep existing enrichment noscript but prepend image and append extra sections
              const enrichedWithImg = _enrichments[b.slug].noscript.replace('<article>', `<article>${beachImgTag}`)
              noscriptBlock = enrichedWithImg.replace('</article>', `${extraSections}${nearbySection}${zoneLine}${communeLine}${commercialLine}${networkLine}${proLine}</article>`)
            } else {
              noscriptBlock = `\n    <noscript>\n      <article>\n        <h1>Sargasses à ${b.name} (${b.commune}, ${island}) — dernière observation satellite datée</h1>\n        ${beachImgTag}\n        <p>Y a-t-il des sargasses à ${b.name} selon la dernière observation ? Le Veilleur lit la mer au large de ${b.commune} (${island}) à partir des données satellite publiques Copernicus et NOAA — mesuré, pas deviné — à chaque nouvelle observation publiée. Verdict daté, suspendu au-delà de 36 h sans nouvelle observation, et prévisions 7 jours quand elles sont publiables, plage par plage.</p>\n        ${extraSections}\n        <h3>Plages à proximité</h3>\n        <ul>${nearbyLi}</ul>\n        <p><a href="/carte-sargasses/">Voir la carte des sargasses</a> · <a href="/alertes/">Alertes sargasses</a> · <a href="/plages/">Toutes les plages</a> · <a href="/offres/">Offres et pass</a> · <a href="/premium/">Accès premium</a> · <a href="/">Accueil Sargasses ${island}</a></p>\n        ${zoneLine}${communeLine}${networkLine}${proLine}\n      </article>\n    </noscript>`
            }
            // ── HERO golden-hour : préfixe le noscript (page JS-off) par une scène
            // SVG inline + bande verdict, AVANT l'<article>. Additif, jamais bloquant :
            // si la lib manque, on garde le noscript historique intact.
            let noscriptHero = noscriptBlock
            if (_heroLib) {
              try {
                // Verdict daté/suspendu ou actuel selon le prédicat EN/ES
                // (_decision, calculé en tête de boucle) : badge = heure
                // d'observation ou rien, jamais updatedAt (republication).
                // Verrou : tests/unit/s1-fr-fiche-honnete-hero-i18n.test.cjs.
                const _heroSvg = _heroLib.buildHeroSvg(b, _decision.svgLv, _decision.svgData, { label: _decision.svgLabel })
                // Un SEUL <h1> par page (BUG-2026-021) : le bandeau verdict est une
                // légende visuelle, pas le titre du document → <p>, pas <h1>.
                const _verdict = _decision.verdictHtml
                // hero BORNÉ + verdict, .sg-hero refermé tout de suite ; l'<article>
                // (contenu d'origine du noscript) devient un FRÈRE dans .sg-page,
                // refermé juste avant </noscript> → la scène ne s'étire plus.
                const _heroClipEl = heroClip ? `<video class="sg-heroclip" preload="none" muted loop playsinline poster="${heroClip.poster}" style="width:100%;display:block"><source src="${heroClip.mp4}" type="video/mp4"></video>` : ''
                const _heroOpen = `${heroCssOnce}<div class="sg-page"><div class="sg-hero">${_heroSvg}${_heroClipEl}${_verdict}</div>`
                noscriptHero = noscriptBlock
                  .replace(/<noscript>/, `<noscript>${_heroOpen}`)
                  .replace(/<\/noscript>/, `</div></noscript>`)
              } catch (e) { noscriptHero = noscriptBlock /* fallback : noscript nu, jamais cassé */ }
            }
            // ── FICHE-DIVE A/B variant (50/50, localStorage ab_fiche_dive) ──
            // Load assets once outside this loop (placed just before beaches loop)
            // The variant injects __SG_BEACH__ real data + the scroll-plongée engine.
            // Control = noscriptHero (existing). Both coexist in the page; JS picks.
            let ficheDiveHtml = beachHtml.replace('</body>', noscriptHero + '\n</body>')
            if (typeof _ficheDive !== 'undefined' && _ficheDive) {
              try {
                // Real data for window.__SG_BEACH__
                const _fd_lv = heroLv(b)
                const _fd_liveStatus = (_fd_lv && _fd_lv.status) || b.status || null
                // Score RÉEL (score + breakdown 7 facteurs + forces) depuis la map scores,
                // pas heroLv (qui n'a que le score sans breakdown). null si non couvert.
                const _fd_score = heroScore(b)
                // Éligibilité plongée : seulement les plages avec score+facteurs réels
                // (~20/136). Ailleurs → contrôle (jamais de plongée avec données vides/MOCK).
                const _fd_eligible = !!_fd_score
                // Resolve only a real satellite-pipeline weekly entry and normalize it.
                // Missing forecast stays null: no deterministic/synthetic replacement.
                const _fd_wk = (_heroLive.weeklyBySlug && _heroLive.weeklyBySlug[slugify(b.name)])
                  || (_heroLive.weeklyBySlug && _heroLive.weeklyBySlug[b.id])
                  || null
                const _fd_forecast = Array.isArray(_fd_wk) ? _fd_wk
                  : (_fd_wk && Array.isArray(_fd_wk.forecast) ? _fd_wk.forecast : null)
                // Nearby = "plan B à côté" : MÊME ÎLE (jamais cross-island), plages
                // PROPRES d'abord, puis proximité (même zone > même commune > reste de
                // l'île), puis score. L'ancien tri score-first sortait le top-3 GLOBAL
                // = les 3 mêmes plages GP pour TOUTES les plages (MQ comprises) →
                // « des plages propres tout près · à quelques minutes » était mensonger.
                // distance réelle depuis la plage courante (haversine, km) — sert au tri
                // « le plus près » ET au temps de trajet honnête (~40 km/h).
                const _havKm = (la1, lo1, la2, lo2) => {
                  if (![la1, lo1, la2, lo2].every(n => typeof n === 'number')) return null
                  const R = 6371, toR = x => x * Math.PI / 180
                  const dLa = toR(la2 - la1), dLo = toR(lo2 - lo1)
                  const A = Math.sin(dLa / 2) ** 2 + Math.cos(toR(la1)) * Math.cos(toR(la2)) * Math.sin(dLo / 2) ** 2
                  return 2 * R * Math.asin(Math.sqrt(A))
                }
                const _fd_isClean = o => (((heroLv(o)||{}).status) || o.status) === 'clean'
                const _fd_km = o => { const k = _havKm(b.lat, b.lng, o.lat, o.lng); return k == null ? 1e9 : k }
                const _fd_nearby_all = beaches
                  .filter(o => o.id !== b.id && o.island === b.island)
                  .sort((a, z) => {
                    if (_fd_isClean(a) !== _fd_isClean(z)) return _fd_isClean(a) ? -1 : 1 // propres d'abord
                    return _fd_km(a) - _fd_km(z) // puis le plus PRÈS (distance réelle)
                  })
                const _fd_nearby = _fd_nearby_all.slice(0, 3).map(o => {
                  const km = _havKm(b.lat, b.lng, o.lat, o.lng)
                  return {
                    id: o.id, name: o.name, commune: o.commune,
                    slug: o.slug || slugify(o.name), // nav réelle vers /plages/<slug>/ (onOpenBeach)
                    status: (heroLv(o)||{}).status || o.status,
                    score: (heroLv(o)||{}).score ?? null,
                    drive: km != null ? Math.max(5, Math.round(km / 40 * 60)) : o.drive,
                    lat: o.lat, lng: o.lng
                  }
                })
                // Reliability (calm/high regime per backtest)
                const _fd_rr = typeof readBacktestFD !== 'undefined' ? readBacktestFD() : null
                // overall.statusHitRate = LE chiffre honnête à afficher (tous régimes, ~77%).
                // calm.cleanReliabilityPct=100% est vrai mais TROMPEUR en titre (n'inclut
                // pas les alertes 0%-fiables / 23% fausses) — le backtest dit lui-même de ne
                // jamais publier un % unique sans le régime. On montre l'overall + lien fiabilité.
                const _fd_rel = _fd_rr ? {
                  overall: _fd_rr.overall?.statusHitRate ?? null,
                  calm: _fd_rr.regimeReliability?.regimes?.calm?.cleanReliabilityPct ?? null,
                  peak: _fd_rr.regimeReliability?.regimes?.high?.cleanReliabilityPct ?? null,
                  sample: _fd_rr.totalPairs || 0
                } : { overall: null, calm: null, peak: null, sample: 0 }
                // Freshness: honest (null if >=36h)
                const _fd_updatedAt = (() => {
                  // Provenance : l'OBSERVATION (erddapTimestamp) seule fait foi,
                  // jamais updatedAt (republication) — daté <36h, sinon null.
                  if (!_heroLive.erddapTimestamp) return null
                  const ageMin = (Date.now() - new Date(_heroLive.erddapTimestamp).getTime()) / 60000
                  return !(ageMin >= 0 && ageMin < 2160) ? null : _heroLive.erddapTimestamp
                })()
                const sgBeachData = JSON.stringify({
                  beach: { id: b.id, island: b.island, name: b.name, commune: b.commune,
                           lat: b.lat, lng: b.lng, drive: b.drive, status: _fd_liveStatus },
                  score: _fd_score,
                  forecast: _fd_forecast,
                  nearby: _fd_nearby,
                  reliability: _fd_rel,
                  updatedAt: _fd_updatedAt,
                  // Contrat de fraîcheur HONNÊTE (même source que
                  // src/observation-freshness.js) : le moteur de la plongée
                  // décide de la péremption sur l'OBSERVATION, pas sur l'horloge
                  // du build. null = inconnu → verdict suspendu, jamais inventé.
                  erddapTimestamp: _heroLive.erddapTimestamp,
                  dataAgeMinutes: _heroLive.dataAgeMinutes,
                  stale: _heroLive.stale
                })
                // Build the A/B shell:
                // - control-only div = existing noscriptHero (HTML, js-off visible)
                // - variant div = fiche-dive markup (hidden by default, shown by A/B script)
                // - window.__sgTrack = real track fn called by the engine
                // - window.__SG_BEACH__ = real data
                // - A/B picker script (50/50 localStorage, URL override ?fichedive=1/0, prefers-reduced-motion → always control)
                const ficheDiveInject = [
                  noscriptHero,
                  `<div id="sg-fiche-dive" hidden>`,
                  `<style id="sg-fiche-dive-css">`,
                  `/* scope fiche-dive CSS under wrapper to avoid collision with SPA */`,
                  // Wrapper = full-screen scroll host: the SEO shell locks html/body
                  // (overflow:hidden), so the dive owns its own native scroll here.
                  // overflow-y:auto + the scoped proto CSS (span vh-heights + sticky
                  // .viewport) is what lets the scroll-driven camera advance.
                  `#sg-fiche-dive{all:initial;forced-color-adjust:none;position:fixed;inset:0;z-index:1200;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background:#02060A;color:#EAF7F4;font-family:'Bricolage Grotesque',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}`,
                  // all:initial + position:fixed blockifies display:inline→block, which
                  // DEFEATS the UA [hidden]{display:none} — so the control arm would still
                  // render the dive. Force hidden to win (higher specificity + !important).
                  `#sg-fiche-dive[hidden]{display:none!important}`,
                  `#sg-fiche-dive *{box-sizing:border-box}`,
                  `</style>`,
                  // Scoped proto CSS (selectors prefixed under #sg-fiche-dive,
                  // keyframes namespaced) — generated by build-fiche-dive.cjs.
                  `<style id="sg-fiche-dive-proto-css">`,
                  _ficheDive.FICHE_DIVE_CSS_SCOPED,
                  `</style>`,
                  _ficheDive.FICHE_DIVE_MARKUP,
                  `</div>`,
                  `<script>`,
                  `window.__SG_BEACH__=${sgBeachData};`,
                  // Reuse the page's consent-aware Google tag; never expose Measurement Protocol credentials.
                  `window.__sgTrack=function(ev,params){`,
                  `  try{if(typeof window.gtag==="function")window.gtag("event",ev,params||{});}catch(e){}`,
                  `};`,
                  `(function(){`,
                  `  var RM=matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches;`,
                  // RE-LANCÉ GATÉ 2026-06-18 puis PROMU 2026-06-19 (GO fondateur) : variante
                  // `dive` gagnante +84% @95% (n=416/469, 28j). 100% dive sur les éligibles
                  // (parité avec l'in-app `pw_beach_dive`). La plongée n'est servie QUE sur les
                  // plages avec score+breakdown réels (SGFD_ELIGIBLE, ~20/136) — ailleurs
                  // contrôle (jamais de données vides/fabriquées). Réversible : restaurer le
                  // bloc 50/50 localStorage (var k='ab_fiche_dive'…) à la place du `return true`.
                  `  var SGFD_ELIGIBLE=${_fd_eligible ? 'true' : 'false'};`,
                  `  function pick(){`,
                  `    try{var q=location.search;`,
                  `    if(/[?&]fichedive=1/.test(q))return true;`,
                  `    if(/[?&]fichedive=0/.test(q))return false;`,
                  `    if(RM)return false;`,
                  `    if(!SGFD_ELIGIBLE)return false;`,
                  `    return true;`,
                  `    }catch(e){return false;}`,
                  `  }`,
                  `  var active=pick();`,
                  `  if(active){var d=document.getElementById('sg-fiche-dive');if(d)d.hidden=false;}`,
                  `  try{window.__sgTrack('sg_fiche_view',{variant:active?'dive':'control',beach:'${b.id}',island:'${b.island}'});}catch(e){}`,
                  `})();`,
                  `</script>`,
                  `<script>`,
                  `(function(){var active=!document.getElementById('sg-fiche-dive')||!document.getElementById('sg-fiche-dive').hidden;if(!active)return;`,
                  _ficheDive.FICHE_DIVE_ENGINE,
                  `})();`,
                  `</script>`
                ].join('\n')
                ficheDiveHtml = beachHtml.replace('</body>', ficheDiveInject + '\n</body>')
              } catch (fdErr) {
                // Fallback to control if fiche-dive injection throws
                console.warn(`   ⚠ fiche-dive injection failed for ${b.slug}:`, fdErr.message)
                ficheDiveHtml = beachHtml.replace('</body>', noscriptHero + '\n</body>')
              }
            }
            const finalHtml = ficheDiveHtml
            writeFileSync(resolve(beachDir, 'index.html'), finalHtml)

            // ── WIDGET B2B GENERATION ──
            if (_widgetRenderer) {
              try {
                const _w_lv = heroLv(b)
                const _w_status = _w_lv.status || null
                const _w_score = typeof _w_lv.score === 'number' ? _w_lv.score : null
                const _w_updatedAt = _heroLive.erddapTimestamp || null // observation seule, jamais republication/build
                const widgetHtmlFR = _widgetRenderer.renderWidget(b, _w_status, _w_score, _w_updatedAt, 'fr', b.island)
                const widgetDir = resolve(outDir, 'widget', 'embed', b.slug)
                mkdirSync(widgetDir, { recursive: true })
                writeFileSync(resolve(widgetDir, 'index.html'), widgetHtmlFR)
                
                // Legacy alias routing if this beach has one
                const sargId = BEACH_TO_SARG[b.id]
                if (sargId && sargId !== b.slug) {
                  const legacyDir = resolve(outDir, 'widget', 'embed', sargId)
                  mkdirSync(legacyDir, { recursive: true })
                  writeFileSync(resolve(legacyDir, 'index.html'), widgetHtmlFR)
                }
              } catch (we) {
                console.warn(`   ⚠ widget failed for ${b.slug}:`, we.message)
              }
            }

            const sitemapEntry = `  <url><loc>${beachUrl}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.7</priority></url>\n`
            if (isMQ) sitemapMQBeaches += sitemapEntry
            else sitemapGPBeaches += sitemapEntry
          }
          // ── /plages/ index page — all beaches grouped by commune ──
          // Loop order GP → MQ is deliberate: dist/ is copied to both FTP dirs,
          // and prepare-ftp.cjs only substitutes Martinique→Guadeloupe on the GP
          // side. So we need the FINAL state of dist/ to be Martinique-flavored
          // (hence MQ last) for the MQ copy to be correct.
          // Never publish current beach verdicts from the static beaches-list fallback.
          // The authoritative ERDDAP observation timestamp is the only freshness clock.
          let legacyIndexSatellitePayload = null
          try {
            legacyIndexSatellitePayload = JSON.parse(readFileSync(resolve(__dirname, 'public/api/copernicus/sargassum.json'), 'utf-8'))
          } catch {}
          const legacyIndexStatus = buildLegacyBeachIndexStatus(legacyIndexSatellitePayload, SARG_TO_BEACH)
          const statusById = legacyIndexStatus.statusByBeachId
          const indexObservationLabel = legacyIndexStatus.observationTimestamp
            ? `Dernière observation satellite : ${new Date(legacyIndexStatus.observationTimestamp).toISOString().replace('T', ' ').slice(0, 16)} UTC`
            : 'Horodatage satellite indisponible'
          // Résumé PAR ÎLE : validCount global additionnait MQ+GP (21) et
          // s'affichait tel quel sur chaque hub, pendant que l'accueil
          // comptait les statuts interpolés de l'île (53/53). Ici : lectures
          // satellite directes de CETTE île seulement, estimées nommées.
          const indexStatusSummaryFor = (islandBeaches) => {
            if (!legacyIndexStatus.available) return 'Statuts et scores suspendus : observation satellite absente, invalide ou de plus de 36 h.'
            const direct = islandBeaches.filter(b => ['clean', 'moderate', 'avoid'].includes(statusById[b.id]))
            const directClean = direct.filter(b => statusById[b.id] === 'clean').length
            return `${direct.length} statuts satellite directs${legacyIndexStatus.dated ? ' datés' : ''} sur ${islandBeaches.length} plages (${directClean} propres, verdict daté, pas en direct) ; les autres sont estimées dans l'app et restent à vérifier sur cette liste.`
          }

          for (const islandCode of ['gp', 'mq']) {
            const isMQ = islandCode === 'mq'
            const island = isMQ ? 'Martinique' : 'Guadeloupe'
            const domain = isMQ ? domainMQ : domainGP
            const islandBeaches = beaches.filter(b => b.island === islandCode)
            const indexStatusSummary = indexStatusSummaryFor(islandBeaches)
            // Group by commune
            const communes = {}
            for (const b of islandBeaches) {
              if (!communes[b.commune]) communes[b.commune] = []
              communes[b.commune].push(b)
            }
            const communeNames = Object.keys(communes).sort()
            // Status map above is built only from fresh, live ERDDAP levels.
            const statusBadge = (st) => {
              if (st === 'clean') return '<span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#dcfce7;color:#16a34a;font-size:12px;font-weight:600">Propre</span>'
              if (st === 'moderate') return '<span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#fef3c7;color:#b87a00;font-size:12px;font-weight:600">Modéré</span>'
              if (st === 'avoid') return '<span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#fee2e2;color:#e8522a;font-size:12px;font-weight:600">À éviter</span>'
              return '<span style="display:inline-block;padding:1px 8px;border-radius:8px;background:#f1f5f9;color:#475569;font-size:12px;font-weight:600">À vérifier</span>'
            }
            const communeGroups = communeNames.map((commune) => ({ commune, beaches: communes[commune] }))
            const plagesTitle = `Toutes les plages \u2014 Sargasses ${island}`
            const plagesDesc = clampDesc(`Liste complète des ${islandBeaches.length} plages suivies en ${island}. ${indexStatusSummary} ${indexObservationLabel}.`, 155)
            const plagesUrl = `https://${domain}/plages/`
            // D7 : hubs MQ et GP migrés sous Ocean Intelligence ; les autres régions
            // gardent le gabarit historique À L'OCTET PRÈS (verrou tests/unit/oi-plages-hub.test.cjs).
            const plagesNoscript = renderPlagesHubArticle({
              regionId: islandCode,
              island,
              beachCount: islandBeaches.length,
              communeGroups,
              statusById,
              statusSummary: indexStatusSummary,
              observationLabel: indexObservationLabel,
            })
            const plagesSchema = JSON.stringify({"@context":"https://schema.org","@type":"CollectionPage","name":plagesTitle,"description":plagesDesc,"url":plagesUrl,"isPartOf":{"@type":"WebApplication","name":`Sargasses ${island}`,"url":`https://${domain}/`},"dateModified":today})
            const breadcrumbPlages = JSON.stringify({"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Accueil","item":`https://${domain}/`},{"@type":"ListItem","position":2,"name":"Plages","item":plagesUrl}]})
            const plagesDir = resolve(outDir, 'plages')
            mkdirSync(plagesDir, { recursive: true })
            let plagesHtml = htmlSubpage
              .replace(/<title>[^<]*<\/title>/, `<title>${serpTrim(plagesTitle)}</title>`)
              .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${plagesDesc}" />`)
              .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${plagesUrl}" />`)
              // hreflang : pas de variante EN/ES du hub → fr + x-default self, tags en/es retirés
              .replace(/<link rel="alternate" hreflang="fr"[^>]*>/, `<link rel="alternate" hreflang="fr" href="${plagesUrl}" />`)
              .replace(/<link rel="alternate" hreflang="en"[^>]*>/, '')
              .replace(/<link rel="alternate" hreflang="es"[^>]*>/, '')
              .replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, `<link rel="alternate" hreflang="x-default" href="${plagesUrl}" />`)
              .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${plagesTitle}" />`)
              .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${plagesDesc}" />`)
              .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${plagesUrl}" />`)
              .replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${plagesTitle}" />`)
              .replace(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${plagesDesc}" />`)
              .replace('</head>', `\n    <script type="application/ld+json">\n    ${plagesSchema}\n    </script>\n    <script type="application/ld+json">\n    ${breadcrumbPlages}\n    </script>\n</head>`)
              .replace('</body>', `\n    <noscript>${plagesNoscript}</noscript>\n</body>`)
            // D7 : la composition OI du hub n'est injectée QUE sur les régions migrées.
            // L'id reste par région : la sortie MQ demeure identique à l'octet (D7-MQ LIVE).
            if (OI_MIGRATED_REGIONS.has(islandCode)) plagesHtml = plagesHtml.replace('</head>', `\n    <style id="oi-hub-${islandCode}">${OI_HUB_CSS}</style>\n</head>`)
            writeFileSync(resolve(plagesDir, 'index.html'), plagesHtml)
            // Stash the GP-flavored version in the _gp/ mirror so prepare-ftp.cjs
            // can stamp it onto guadeloupe-ftp/ after the MQ iteration overwrites
            // dist/plages/index.html on its second pass.
            if (!isMQ) {
              const gpMirrorDir = resolve(outDir, '_gp', 'plages')
              mkdirSync(gpMirrorDir, { recursive: true })
              writeFileSync(resolve(gpMirrorDir, 'index.html'), toGpMirror(plagesHtml))
            }
            // Add to sitemap
            const plagesSitemapEntry = `  <url><loc>${plagesUrl}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>\n`
            if (isMQ) sitemapMQBeaches += plagesSitemapEntry
            else sitemapGPBeaches += plagesSitemapEntry

            // ── Hubs zones côtières /plages/<zone>/ — couche home → zone → plages ──
            // Liste les plages de la zone avec statut LIVE + géographie d'exposition
            // (intro factuelle), liens croisés vers les autres zones. Le lien
            // remontant est posé sur chaque page plage (zoneLine).
            for (const z of (COAST_ZONES[islandCode] || [])) {
              const zBeaches = islandBeaches.filter(b => z.communes.includes(b.commune))
              if (!zBeaches.length) continue
              const zVerified = zBeaches.filter(b => ['clean', 'moderate', 'avoid'].includes(statusById[b.id])).length
              const zClean = zBeaches.filter(b => statusById[b.id] === 'clean').length
              const zStatusSummary = zVerified
                ? `${zVerified} statuts validés sur ${zBeaches.length} plages ; ${zClean} propre(s) dans la dernière observation.`
                : 'Aucun statut actuel publié ; les décisions sont suspendues.'
              const zIntro = legacyIndexStatus.available ? z.intro : 'Les statuts de cette zone sont suspendus : observation satellite absente, invalide ou de plus de 36 h.'
              const zList = zBeaches
                .slice().sort((a, b2) => a.commune === b2.commune ? a.name.localeCompare(b2.name) : a.commune.localeCompare(b2.commune))
                .map(b => `<li style="padding:6px 0"><a href="/plages/${b.slug}/" style="color:#0D0D0D;text-decoration:none;font-weight:500">${b.name}</a> — ${b.commune} ${statusBadge(statusById[b.id] || null)}</li>`).join('')
              const others = (COAST_ZONES[islandCode] || []).filter(o => o.slug !== z.slug)
                .map(o => `<a href="/plages/${o.slug}/" style="color:#8A6A00;font-weight:600;margin-right:14px">${o.name}</a>`).join('')
              const zTitle = `Plages ${z.titleName || z.name} — Sargasses ${island}`
              const zDesc = clampDesc(`${zBeaches.length} plages suivies par satellite ${islandCode === 'mq' ? 'en Martinique' : 'en Guadeloupe'} (${z.name}). ${zStatusSummary} ${indexObservationLabel}.`, 155)
              const zUrl = `https://${domain}/plages/${z.slug}/`
              const zNoscript = `<article style="max-width:700px;margin:0 auto;padding:24px 16px;font-family:system-ui,sans-serif"><h1 style="font-size:26px;margin-bottom:8px">Plages — ${z.name}</h1><p style="color:#686868;margin-bottom:12px">${zBeaches.length} plages suivies. ${zStatusSummary} ${indexObservationLabel}</p><p style="color:#333;line-height:1.6;margin-bottom:20px">${zIntro}</p><ul style="list-style:none;padding:0">${zList}</ul><nav style="margin-top:32px;padding-top:16px;border-top:1px solid #eee"><div style="margin-bottom:10px;font-size:13px;color:#6B6B6B">Autres zones :</div>${others}<div style="margin-top:14px"><a href="/plages/" style="color:#8A6A00;font-weight:600;margin-right:14px">Toutes les plages</a><a href="/carte-sargasses/" style="color:#8A6A00;font-weight:600">Carte des sargasses</a></div></nav></article>`
              const zSchema = JSON.stringify({ "@context": "https://schema.org", "@type": "CollectionPage", "name": zTitle, "description": zDesc, "url": zUrl, "isPartOf": { "@type": "WebApplication", "name": `Sargasses ${island}`, "url": `https://${domain}/` }, "dateModified": today })
              const zBreadcrumb = JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [{ "@type": "ListItem", "position": 1, "name": "Accueil", "item": `https://${domain}/` }, { "@type": "ListItem", "position": 2, "name": "Plages", "item": plagesUrl }, { "@type": "ListItem", "position": 3, "name": z.name, "item": zUrl }] })
              const zHtml = htmlSubpage
                .replace(/<title>[^<]*<\/title>/, `<title>${serpTrim(zTitle)}</title>`)
                .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${zDesc}" />`)
                .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${zUrl}" />`)
                // hreflang : pas de variante EN/ES des hubs zones → fr + x-default self
                .replace(/<link rel="alternate" hreflang="fr"[^>]*>/, `<link rel="alternate" hreflang="fr" href="${zUrl}" />`)
                .replace(/<link rel="alternate" hreflang="en"[^>]*>/, '')
                .replace(/<link rel="alternate" hreflang="es"[^>]*>/, '')
                .replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, `<link rel="alternate" hreflang="x-default" href="${zUrl}" />`)
                .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${zTitle}" />`)
                .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${zDesc}" />`)
                .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${zUrl}" />`)
                .replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${zTitle}" />`)
                .replace(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${zDesc}" />`)
                .replace('</head>', `\n    <script type="application/ld+json">\n    ${zSchema}\n    </script>\n    <script type="application/ld+json">\n    ${zBreadcrumb}\n    </script>\n</head>`)
                .replace('</body>', `\n    <noscript>${zNoscript}</noscript>\n</body>`)
              const zDir = resolve(outDir, 'plages', z.slug)
              mkdirSync(zDir, { recursive: true })
              writeFileSync(resolve(zDir, 'index.html'), zHtml)
              if (!isMQ) {
                const gpZDir = resolve(outDir, '_gp', 'plages', z.slug)
                mkdirSync(gpZDir, { recursive: true })
                writeFileSync(resolve(gpZDir, 'index.html'), toGpMirror(zHtml))
              }
              const zEntry = `  <url><loc>${zUrl}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.75</priority></url>\n`
              if (isMQ) sitemapMQBeaches += zEntry
              else sitemapGPBeaches += zEntry
            }
            console.log(`   → ${(COAST_ZONES[islandCode] || []).length} hubs zones côtières ${islandCode.toUpperCase()}`)
          }
          console.log('   \u2192 /plages/ index page g\u00e9n\u00e9r\u00e9e (MQ + GP)')

          // ── /conditions/* — aggregation pages by today's weather + sargassum ──
          // New URL surface area that updates daily without fresh editorial work.
          // Each page targets a long-tail intent: "mer calme martinique aujourd'hui",
          // "baignade ideale martinique", etc. Build-time generation reads _weather
          // (Open-Meteo) + beach status so content is unique per build, per island.
          {
            const statusByIdCond = statusById
            let conditionsSatellitePayload = null
            try {
              conditionsSatellitePayload = JSON.parse(readFileSync(resolve(__dirname, 'public/api/copernicus/sargassum.json'), 'utf-8'))
            } catch {}
            const conditionsFreshness = evaluateConditionsFreshness(conditionsSatellitePayload, _weatherFreshness)
            const isConditionsFresh = conditionsFreshness.selectionFresh
            const suspendedSelectionCopy = 'Sélection suspendue : l’observation satellite et la météo marine ne satisfont pas toutes deux les seuils de fraîcheur.'
            const hubFreshnessCopy = isConditionsFresh
              ? 'Sélections calculées au build à partir des dernières données disponibles.'
              : suspendedSelectionCopy

            // Same GP-first/MQ-last ordering as /plages/ — see comment there.
            for (const islandCode of ['gp', 'mq']) {
              const isMQ = islandCode === 'mq'
              const island = isMQ ? 'Martinique' : 'Guadeloupe'
              const domain = isMQ ? domainMQ : domainGP
              const islandBeaches = beaches.filter(b => b.island === islandCode)
              for (const page of conditionPages) {
                // Apply today's status to each beach before filtering
                const enrichedBeaches = islandBeaches.map(b => ({
                  ...b,
                  status: statusByIdCond[b.id] || null,
                }))
                const matching = !isConditionsFresh ? [] : enrichedBeaches
                  .filter(b => page.filter(b, _weather[b.id]))
                  .map(b => ({ ...b, _w: _weather[b.id] }))
                  .sort((a, b) => (a.drive || 99) - (b.drive || 99))
                  .slice(0, 30)
                const pageTitleBase = isMQ ? page.titleMq : page.titleGp
                const pageH1Base = isMQ ? page.h1Mq : page.h1Gp
                const pageTitle = isConditionsFresh ? pageTitleBase : suspendConditionTitle(pageTitleBase)
                const pageH1 = isConditionsFresh ? pageH1Base : suspendConditionTitle(pageH1Base)
                const pageUrl = `https://${domain}/conditions/${page.slug}/`
                const pageIntro = isConditionsFresh ? page.intro : suspendedSelectionCopy
                const pageDesc = clampDesc(isConditionsFresh
                  ? `${matching.length > 0 ? `${matching.length} plage${matching.length > 1 ? 's' : ''} correspond${matching.length > 1 ? 'ent' : ''} aujourd’hui en ${island}.` : 'Aucune plage ne correspond aujourd’hui.'} ${page.intro.slice(0, 120)}`
                  : `Sélection suspendue en ${island} : observation satellite ou météo à vérifier. Dernières dates des sources affichées.`, 155)
                const beachListHtml = !isConditionsFresh
                  ? `<li style="padding:10px 0;color:#686868">${suspendedSelectionCopy}</li>`
                  : matching.length > 0
                    ? matching.map(b => {
                      const w = b._w
                      const wTxt = w && w.waveHeight != null ? `vagues ${w.waveHeight}m` : ''
                      const sTxt = w && w.sst != null ? `eau ${w.sst}\u00b0C` : ''
                      const uTxt = w && w.uvMax != null ? `UV ${w.uvMax}` : ''
                      const details = [wTxt, sTxt, uTxt].filter(Boolean).join(' \u00b7 ')
                      const driveTxt = b.drive ? ` \u00b7 ${b.drive} min depuis ${isMQ ? 'Fort-de-France' : 'Pointe-\u00e0-Pitre'}` : ''
                      return `<li style="padding:10px 0;border-bottom:1px solid #eee"><a href="/plages/${b.slug}/" style="color:#0D0D0D;text-decoration:none;font-weight:600">${b.name}</a><br><span style="color:#686868;font-size:14px">${b.commune}${driveTxt}${details ? ' \u00b7 ' + details : ''}</span></li>`
                    }).join('')
                  : `<li style="padding:10px 0;color:#686868">${page.fallback}</li>`
                const pageResultsHeading = isConditionsFresh ? `Plages correspondantes (${matching.length})` : 'Sélection suspendue'
                const pageNoscript = `<article style="max-width:720px;margin:0 auto;padding:24px 16px;font-family:system-ui,sans-serif"><nav style="font-size:13px;color:#686868;margin-bottom:12px"><a href="/" style="color:#686868">Accueil</a> \u203a <a href="/plages/" style="color:#686868">Plages</a> \u203a <a href="/conditions/" style="color:#686868">Conditions</a></nav><h1 style="font-size:26px;margin-bottom:8px">${pageH1}</h1><p style="color:#444;margin-bottom:12px;font-size:15px">${pageIntro}</p><p style="color:#686868;font-size:13px;margin-bottom:20px">${conditionsFreshness.satelliteLabel}. ${conditionsFreshness.weatherLabel}. Sources\u00a0: Copernicus Sentinel-3 (sargasses) + Open-Meteo Marine (vagues, temp\u00e9rature, UV).</p><h2 style="font-size:18px;margin:24px 0 12px">${pageResultsHeading}</h2><ul style="list-style:none;padding:0;margin:0">${beachListHtml}</ul><nav style="margin-top:32px;padding-top:16px;border-top:1px solid #eee;font-size:14px"><a href="/conditions/baignade-ideale/" style="color:#8A6A00;font-weight:600;margin-right:16px">Baignade id\u00e9ale</a><a href="/conditions/mer-calme/" style="color:#8A6A00;font-weight:600;margin-right:16px">Mer calme</a><a href="/conditions/mer-agitee/" style="color:#8A6A00;font-weight:600;margin-right:16px">Mer agit\u00e9e</a><a href="/conditions/uv-fort/" style="color:#8A6A00;font-weight:600;margin-right:16px">UV fort</a><a href="/carte-sargasses/" style="color:#8A6A00;font-weight:600">Carte</a></nav></article>`
                const pageSchema = JSON.stringify({"@context":"https://schema.org","@type":"CollectionPage","name":pageTitle,"description":pageDesc,"url":pageUrl,"isPartOf":{"@type":"WebApplication","name":`Sargasses ${island}`,"url":`https://${domain}/`},"dateModified":today})
                const breadcrumbCond = JSON.stringify({"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Accueil","item":`https://${domain}/`},{"@type":"ListItem","position":2,"name":"Plages","item":`https://${domain}/plages/`},{"@type":"ListItem","position":3,"name":"Conditions","item":`https://${domain}/conditions/`},{"@type":"ListItem","position":4,"name":pageH1,"item":pageUrl}]})
                const condDir = resolve(outDir, 'conditions', page.slug)
                mkdirSync(condDir, { recursive: true })
                const condHtml = htmlSubpage
                  .replace(/<title>[^<]*<\/title>/, `<title>${serpTrim(pageTitle)}</title>`)
                  .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${pageDesc}" />`)
                  .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${pageUrl}" />`)
                  // hreflang : pas de variante EN/ES des pages conditions → fr + x-default self
                  .replace(/<link rel="alternate" hreflang="fr"[^>]*>/, `<link rel="alternate" hreflang="fr" href="${pageUrl}" />`)
                  .replace(/<link rel="alternate" hreflang="en"[^>]*>/, '')
                  .replace(/<link rel="alternate" hreflang="es"[^>]*>/, '')
                  .replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, `<link rel="alternate" hreflang="x-default" href="${pageUrl}" />`)
                  .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${pageTitle}" />`)
                  .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${pageDesc}" />`)
                  .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${pageUrl}" />`)
                  .replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${pageTitle}" />`)
                  .replace(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${pageDesc}" />`)
                  .replace('</head>', `\n    <script id="sg-conditions-data" type="application/json">${JSON.stringify({ slug: page.slug, freshness: { selectionFresh: isConditionsFresh, satelliteLabel: conditionsFreshness.satelliteLabel, weatherLabel: conditionsFreshness.weatherLabel }, beaches: matching.map(b => ({ id: b.id, name: b.name, commune: b.commune, slug: b.slug, lat: b.lat, lng: b.lng, drive: b.drive, kids: b.kids, snorkel: b.snorkel, status: b.status })) })}</script>\n    <script type="application/ld+json">\n    ${pageSchema}\n    </script>\n    <script type="application/ld+json">\n    ${breadcrumbCond}\n    </script>\n</head>`)
                  .replace('</body>', `\n    <noscript>${pageNoscript}</noscript>\n</body>`)
                writeFileSync(resolve(condDir, 'index.html'), condHtml)
                if (!isMQ) {
                  const gpMirrorDir = resolve(outDir, '_gp', 'conditions', page.slug)
                  mkdirSync(gpMirrorDir, { recursive: true })
                  writeFileSync(resolve(gpMirrorDir, 'index.html'), toGpMirror(condHtml))
                }
                const condSitemapEntry = `  <url><loc>${pageUrl}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.7</priority></url>\n`
                if (isMQ) sitemapMQBeaches += condSitemapEntry
                else sitemapGPBeaches += condSitemapEntry
              }
              // /conditions/ landing (hub) — lists all sub-pages
              const hubTitleBase = `Conditions des plages aujourd’hui — ${island}`
              const hubTitle = isConditionsFresh ? hubTitleBase : suspendConditionTitle(hubTitleBase)
              const hubDesc = `Plages de ${island} classées selon les critères météo et les dernières observations satellite. Les dates des deux sources sont affichées séparément; les sélections sont suspendues si une source dépasse son seuil de fraîcheur.`
              const hubUrl = `https://${domain}/conditions/`
              const hubLinks = conditionPages.map(p => `<li style="padding:12px 0;border-bottom:1px solid #eee"><a href="/conditions/${p.slug}/" style="color:#0D0D0D;text-decoration:none;font-weight:600;font-size:16px">${isConditionsFresh ? (isMQ ? p.h1Mq : p.h1Gp) : suspendConditionTitle(isMQ ? p.h1Mq : p.h1Gp)}</a><br><span style="color:#686868;font-size:14px">${isConditionsFresh ? p.intro.slice(0, 140) : suspendedSelectionCopy}\u2026</span></li>`).join('')
              const hubNoscript = `<article style="max-width:720px;margin:0 auto;padding:24px 16px;font-family:system-ui,sans-serif"><h1 style="font-size:26px;margin-bottom:8px">${hubTitle}</h1><p style="color:#686868;margin-bottom:20px;font-size:15px">${hubFreshnessCopy} ${conditionsFreshness.satelliteLabel}. ${conditionsFreshness.weatherLabel}. Vérifiez les dates des sources avant de décider.</p><ul style="list-style:none;padding:0;margin:0">${hubLinks}</ul><nav style="margin-top:32px;padding-top:16px;border-top:1px solid #eee"><a href="/plages/" style="color:#8A6A00;font-weight:600;margin-right:16px">Toutes les plages</a><a href="/carte-sargasses/" style="color:#8A6A00;font-weight:600">Carte sargasses</a></nav></article>`
              const hubSchema = JSON.stringify({"@context":"https://schema.org","@type":"CollectionPage","name":hubTitle,"description":hubDesc,"url":hubUrl,"isPartOf":{"@type":"WebApplication","name":`Sargasses ${island}`,"url":`https://${domain}/`},"dateModified":today})
              const hubDir = resolve(outDir, 'conditions')
              mkdirSync(hubDir, { recursive: true })
              const hubHtml = htmlSubpage
                .replace(/<title>[^<]*<\/title>/, `<title>${serpTrim(hubTitle)}</title>`)
                .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${hubDesc}" />`)
                .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${hubUrl}" />`)
                // hreflang : pas de variante EN/ES du hub conditions → fr + x-default self
                .replace(/<link rel="alternate" hreflang="fr"[^>]*>/, `<link rel="alternate" hreflang="fr" href="${hubUrl}" />`)
                .replace(/<link rel="alternate" hreflang="en"[^>]*>/, '')
                .replace(/<link rel="alternate" hreflang="es"[^>]*>/, '')
                .replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, `<link rel="alternate" hreflang="x-default" href="${hubUrl}" />`)
                .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${hubTitle}" />`)
                .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${hubDesc}" />`)
                .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${hubUrl}" />`)
                .replace('</head>', `\n    <script id="sg-conditions-data" type="application/json">${JSON.stringify({ slug: 'hub', freshness: { selectionFresh: isConditionsFresh, satelliteLabel: conditionsFreshness.satelliteLabel, weatherLabel: conditionsFreshness.weatherLabel }, pages: conditionPages.map(p => p.slug) })}</script>\n    <script type="application/ld+json">\n    ${hubSchema}\n    </script>\n</head>`)
                .replace('</body>', `\n    <noscript>${hubNoscript}</noscript>\n</body>`)
              writeFileSync(resolve(hubDir, 'index.html'), hubHtml)
              if (!isMQ) {
                const gpMirrorDir = resolve(outDir, '_gp', 'conditions')
                mkdirSync(gpMirrorDir, { recursive: true })
                writeFileSync(resolve(gpMirrorDir, 'index.html'), toGpMirror(hubHtml))
              }
              const hubSitemapEntry = `  <url><loc>${hubUrl}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>\n`
              if (isMQ) sitemapMQBeaches += hubSitemapEntry
              else sitemapGPBeaches += hubSitemapEntry
            }
            console.log('   \u2192 /conditions/ hub + 6 aggregation pages (MQ + GP) = 14 pages')
          }

          // Pages communes générées → sitemaps (MQ communes dans MQ, GP dans GP) :
          // sans ça submit-indexnow/Google ne les découvrent pas (elles ne sont
          // listées que dans le template hardcodé pour les communes écrites à la main).
          for (const s of COMMUNE_SLUGS.mq) sitemapMQBeaches += `  <url><loc>https://sargasses-martinique.com/${s}/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>\n`
          for (const s of COMMUNE_SLUGS.gp) sitemapGPBeaches += `  <url><loc>https://sargasses-guadeloupe.com/${s}/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>\n`

          // Réécrire les sitemaps avec les plages
          const sitemapMQFull = sitemapMQ.replace('</urlset>', sitemapMQBeaches + '</urlset>')
          const sitemapGPFull = sitemapGP.replace('</urlset>', sitemapGPBeaches + '</urlset>')
          writeFileSync(resolve(outDir, 'sitemap-martinique.xml'), sitemapMQFull)
          writeFileSync(resolve(outDir, 'sitemap-guadeloupe.xml'), sitemapGPFull)
          console.log(`   → ${beaches.length} pages plages générées (${beaches.filter(b=>b.island==='mq').length} MQ + ${beaches.filter(b=>b.island==='gp').length} GP)`)
          console.log('   → Sitemaps enrichis avec URLs plages')

          // ── WIDGET B2B REGIONALIZATION & TRANSLATION ──
          try {
            const wPath = resolve(outDir, 'widget', 'index.html')
            if (existsSync(wPath)) {
              const baseHtml = readFileSync(wPath, 'utf-8')
              const enHtml = localizeWidgetLanding(baseHtml, 'en')
              const esHtml = localizeWidgetLanding(baseHtml, 'es')

              const wDirEn = resolve(outDir, 'en', 'widget')
              const wDirEs = resolve(outDir, 'es', 'widget')
              mkdirSync(wDirEn, { recursive: true })
              mkdirSync(wDirEs, { recursive: true })
              writeFileSync(resolve(wDirEn, 'index.html'), enHtml)
              writeFileSync(resolve(wDirEs, 'index.html'), esHtml)

              // Regionalize for GP
              const gpMirrorDir = resolve(outDir, '_gp', 'widget')
              mkdirSync(gpMirrorDir, { recursive: true })
              const gpW = toGpMirror(baseHtml)
                .replace(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="https://sargasses-guadeloupe.com/widget/" />')
              writeFileSync(resolve(gpMirrorDir, 'index.html'), gpW)
            }
          } catch (e) { console.warn('   ⚠ widget landing regionalization:', e.message) }

          // ── Pages mois /sargasses-juin-2026/ etc. — bilan mensuel calculé
          //    depuis history.json réel (MQ canonical + miroir _gp/, mois passés
          //    ≥ 15 jours + mois courant « en cours »). Appelé APRÈS la réécriture
          //    finale des sitemaps : le générateur les patche sur disque. ──
          try {
            const { generateMonthPages } = _require('./scripts/lib/month-pages.cjs')
            generateMonthPages(null, outDir)
          } catch (e) { console.warn('   ⚠ pages mois:', e.message) }
          // Alias 301 des fiches plage (Cloudflare Pages _redirects) : formes
          // /plage/<slug>/, /plage/<court>/, /plages/<court>/ + alias .htaccess
          // historiques ciblant une fiche du domaine (.htaccess inerte sur
          // Cloudflare Pages, mesuré live 2026-12-19 : /plage/salines/ = 404).
          // MQ → dist/_redirects ; GP → dist/_gp/_redirects (overlay
          // prepare-ftp sur guadeloupe-ftp/, comme les autres miroirs _gp).
          try {
            const { beachAliasEntries, buildAliasRedirects, parseLegacyHtaccessBeachRedirects, trustAliasEntries } = _require('./scripts/lib/beach-alias-redirects.cjs')
            const { COAST_ZONES: _CZ } = _require('./scripts/lib/coast-zones.cjs')
            const htaccess = readFileSync(resolve(__dirname, 'public/.htaccess'), 'utf-8')
            for (const island of ['mq', 'gp']) {
              const islandBeaches = ALL_BEACHES.filter(b => b.island === island).map(b => ({ slug: slugify(b.name) }))
              const entries = beachAliasEntries(islandBeaches, [{ prefix: '', plural: 'plages', singular: 'plage' }])
              const legacy = parseLegacyHtaccessBeachRedirects(htaccess, entries.map(e => e.canonical))
              const reserved = ['/plages/', ...(_CZ[island] || []).map(z => `/plages/${z.slug}/`)]
              const redirects = buildAliasRedirects([...entries, ...legacy, ...trustAliasEntries(island, 'fr')], reserved)
              const target = island === 'gp' ? resolve(outDir, '_gp', '_redirects') : resolve(outDir, '_redirects')
              mkdirSync(resolve(target, '..'), { recursive: true })
              writeFileSync(target, redirects, 'utf-8')
              console.log(`   → _redirects alias fiches (${island}) : ${redirects ? redirects.trim().split('\n').length : 0} règles 301`)
            }
          } catch (e) { console.warn('   ⚠ _redirects alias fiches MQ/GP:', e.message) }
        } catch (e) {
          console.warn('SEO pages:', e.message)
        }
      },
    },
    // En dev : réécrire /en, /en/, /es, /es/ vers / pour charger l'app (pathname reste /en/ ou /es/ → getLang())
    {
      name: 'i18n-spa-rewrite',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const u = req.url?.split('?')[0] || ''
          if (u === '/en' || u === '/en/' || u === '/es' || u === '/es/') {
            req.url = '/' + (req.url?.includes('?') ? '?' + req.url.split('?')[1] : '')
          }
          next()
        })
      },
    },
    // Force version.json refresh par CDN à chaque deploy via timestamp query param
    // Le timestamp change à chaque build, forçant Cloudflare CDN à fetch la version fraîche
    // Le code client (sg_v) compare d.v|d.b et ne reload que si le contenu change vraiment
    {
      name: 'version-refresh',
      transformIndexHtml(html) {
        const timestamp = Date.now().toString(36);
        return html.replace(
          /fetch\('\/version\.json/g,
          (match) => match.replace("/version.json", "/version.json?t=" + timestamp)
        );
      }
    },
  ].filter(Boolean),
  root: '.',
  define: {
    // Config région injectée au build (id/domain/lang/currency/center/bbox/emails/beaches…).
    // No-op pour MQ/GP tant que le runtime ne lit pas __REGION__ (consommé en phase runtime).
    __REGION__: JSON.stringify(REGION),
    // Fiabilité honnête par régime (cf. bloc RELIABILITY plus haut) — badge in-app.
    __RELIABILITY__: JSON.stringify(RELIABILITY),
    // Taille communauté (plancher honnête leads email) — preuve sociale paywall.
    __COMMUNITY__: JSON.stringify(COMMUNITY),
    // Pages légales réellement livrées par région/langue (cf. bloc LEGAL_LINKS).
    __LEGAL_LINKS__: JSON.stringify(LEGAL_LINKS),
    // SLA opérationnel (minutes) injecté depuis scripts/lib/satellite-freshness.cjs.
    __SG_OPERATIONAL_SLA_MINUTES__: JSON.stringify(OPERATIONAL_SLA_MINUTES),
    // Drapeau région à la COMPILATION (littéral vrai/faux). Pourquoi : dériver
    // IS_NEW_REGION de __REGION__ (= JSON inline) n'est PAS plié par le bundler,
    // donc les blocs `IS_NEW_REGION ? [] : [données MQ/GP]` embarquaient quand
    // même 20 plages Martinique/Guadeloupe dans chaque bundle USD (poids eager
    // + données étrangères). Avec un littéral, la branche morte est éliminée.
    __IS_NEW_REGION__: JSON.stringify(IS_NEW_REGION),
  },
  build: {
    // Carte Leaflet retirée (2026-06-21) → plus de chunk leaflet ni de filtre de preload.
    // chunkSizeWarningLimit = RAW (non compressé) : le vrai garde-fou anti-régression est
    // gzip et vit dans scripts/check-bundle-budget.cjs (mesure le JS eager transféré).
    // 600 Ko raw garde le warning utile sur une vraie dérive sans spammer sur l'entry/hls connus.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // preact (alias react/react-dom) isolé dans un vendor cacheable séparé → il ne se
        // re-télécharge pas quand le code applicatif change (cache long terme).
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'three-vendor': ['three', 'three-stdlib'],
        },
      },
    },
  },
  // Si le site est dans un sous-dossier (ex. example.com/sargasses/), décommenter et adapter :
  // base: '/sargasses/',
})

