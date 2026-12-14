/**
 * editorial-rail.cjs — Données de maillage interne statique MQ/GP.
 *
 * 1. EDITORIAL_RAIL : grappes éditoriales par île. Chaque membre reçoit un
 *    <nav> de liens vers les AUTRES membres de ses grappes (jamais lui-même) :
 *    une déclaration → toutes les pages maillées, zéro copie manuelle.
 *    Les pages servies sur UNE seule île (MQ_ONLY/GP_ONLY, cf.
 *    scripts/lib/cross-domain-drops.cjs) ne figurent que dans leur grappe.
 * 2. LANGUAGE_HUB_NAV : sommaire des hubs de langue /en/ et /es/. Le hub et
 *    chaque sous-page listent leurs sœurs ; `isServed` filtre les pages qui
 *    n'existent pas sur le domaine (le hub EN est partagé MQ/GP).
 *
 * Consommé par vite.config.js, verrouillé par
 * tests/unit/internal-links-no-orphans.test.cjs. Aucune dépendance.
 */
'use strict'

const EDITORIAL_RAIL = {
  mq: [
    ['Quotidien', ['bulletin-sargasses-martinique', 'meteo-sargasses-martinique', 'sargasses-martinique-cette-semaine', 'conditions']],
    ['Comprendre', ['comprendre-sargasses', 'detection-satellite-sargasses', 'previsions-methode', 'methode-carte', 'sargasses-sante-symptomes', 'danger-sargasses-h2s', 'nettoyer-sargasses']],
    ['Organiser sa journée', ['que-faire-sargasses-martinique', 'en/what-to-do-sargassum-martinique', 'plages-sans-sargasses', 'sargasses-pour-hotels', 'investigacion']],
    ['Communes', ['sargasses-le-diamant', 'sargasses-sainte-luce', 'sargasses-sainte-anne-martinique', 'sargasses-les-trois-ilets']],
  ],
  gp: [
    ['Quotidien', ['bulletin-sargasses-guadeloupe', 'meteo-sargasses-guadeloupe', 'sargasses-guadeloupe-cette-semaine', 'conditions']],
    ['Comprendre', ['comprendre-sargasses', 'detection-satellite-sargasses', 'previsions-methode', 'methode-carte', 'sargasses-sante-symptomes', 'danger-sargasses-h2s', 'nettoyer-sargasses']],
    ['Organiser sa journée', ['que-faire-sargasses-guadeloupe', 'en/what-to-do-sargassum-guadeloupe', 'algues-guadeloupe', 'plages-sans-sargasses', 'sargasses-pour-hotels', 'investigacion']],
    ['Communes', ['sargasses-deshaies', 'sargasses-sainte-anne-guadeloupe', 'sargasses-gosier', 'sargasses-saint-francois', 'sargasses-bouillante', 'sargasses-les-saintes', 'sargasses-marie-galante']],
  ],
}

// Ancre explicite pour les pages générées hors editorialContent (pas de H1
// rédigé à réutiliser). Les autres ancres = H1 rédigé de la page (fourni par
// l'appelant via labelOf), jamais un libellé inventé.
const RAIL_LABELS = {
  conditions: 'Conditions de mer du jour',
  'sargasses-pour-hotels': 'Sargasses pour les hôtels',
  investigacion: 'Investigación (ES)',
  'en/what-to-do-sargassum-martinique': 'What to do in Martinique (EN)',
  'en/what-to-do-sargassum-guadeloupe': 'What to do in Guadeloupe (EN)',
}

const LANGUAGE_HUB_NAV = {
  en: {
    heading: 'English pages',
    items: [
      { path: 'en/sargassum-map', label: 'Sargassum map' },
      { path: 'en/best-beaches-no-sargassum', label: 'Best beaches without sargassum' },
      { path: 'en/sargassum-season', label: 'Sargassum season' },
      { path: 'en/sargassum-alerts', label: 'Sargassum alerts' },
      { path: 'en/understanding-sargassum', label: 'Understanding sargassum' },
      { path: 'en/satellite-sargassum-detection', label: 'Satellite detection' },
      { path: 'en/sargassum-health', label: 'Sargassum health' },
      { path: 'en/best-beaches-martinique', label: 'Best beaches in Martinique' },
      { path: 'en/best-beaches-guadeloupe', label: 'Best beaches in Guadeloupe' },
      { path: 'en/what-to-do-sargassum-martinique', label: 'What to do in Martinique' },
      { path: 'en/what-to-do-sargassum-guadeloupe', label: 'What to do in Guadeloupe' },
      { path: 'research', label: 'Research' },
    ],
  },
  es: {
    heading: 'Páginas en español',
    items: [
      { path: 'es/mapa-sargazo', label: 'Mapa de sargazo' },
      { path: 'es/mejores-playas-sin-sargazo', label: 'Mejores playas sin sargazo' },
      { path: 'es/temporada-sargazo', label: 'Temporada de sargazo' },
      { path: 'es/alertas-sargazo', label: 'Alertas de sargazo' },
      { path: 'investigacion', label: 'Investigación: datos y fuentes' },
    ],
  },
}

function railLabel(p, labelOf) {
  if (RAIL_LABELS[p]) return RAIL_LABELS[p]
  return labelOf ? labelOf(p) : p
}

/**
 * Rail d'une page : uniquement les grappes AUXQUELLES elle appartient
 * (liens contextuels, pas de nav site-wide artificielle).
 * @returns {string} HTML du <nav>, ou '' si la page n'est membre d'aucune grappe.
 */
function railFor(island, p, labelOf) {
  const groups = (EDITORIAL_RAIL[island] || [])
    .filter(([, paths]) => paths.includes(p))
    .map(([heading, paths]) => {
      const links = paths.filter(x => x !== p).map(x => `<a href="/${x}/">${railLabel(x, labelOf)}</a>`).join(' · ')
      return links ? `<li><strong>${heading} :</strong> ${links}</li>` : ''
    }).filter(Boolean)
  return groups.length ? `<nav aria-label="Pages liées"><h2>Pages liées</h2><ul>${groups.join('')}</ul></nav>` : ''
}

/**
 * Sommaire d'un hub de langue : <a> statique vers chaque page sœur servie sur
 * ce domaine, jamais vers soi-même.
 * @param {string} hubKey 'en' | 'es'
 * @param {string|null} selfPath chemin de la page courante (null = le hub)
 * @param {(p:string)=>boolean} [isServed] filtre de disponibilité sur le domaine
 */
function languageHubNav(hubKey, selfPath, isServed) {
  const hub = LANGUAGE_HUB_NAV[hubKey]
  if (!hub) return ''
  const served = isServed || (() => true)
  const items = hub.items.filter(it => it.path !== selfPath && served(it.path))
  if (!items.length) return ''
  return `<nav aria-label="${hub.heading}" style="max-width:680px;margin:24px auto;padding:0 16px;font-family:system-ui,sans-serif;font-size:14px;line-height:1.7"><h2 style="font-size:15px;margin:0 0 4px">${hub.heading}</h2><ul style="margin:0;padding-left:18px">${items.map(it => `<li><a href="/${it.path}/">${it.label}</a></li>`).join('')}</ul></nav>`
}

/** Insère un bloc HTML juste avant </body> (no-op si bloc vide). */
function injectBeforeBodyEnd(html, block) {
  return block ? String(html).replace('</body>', `${block}\n</body>`) : html
}

/** Injecte le rail en noscript (crawlers le lisent, users du SPA non). */
function injectRail(html, rail) {
  return injectBeforeBodyEnd(html, rail ? `<noscript>${rail}</noscript>` : '')
}

module.exports = { EDITORIAL_RAIL, RAIL_LABELS, LANGUAGE_HUB_NAV, railLabel, railFor, languageHubNav, injectBeforeBodyEnd, injectRail }
