'use strict'
// Pages EN/ES « génériques » (Martinique & Guadeloupe) : publiées à l'identique
// sur les DEUX domaines MQ/GP, mais CONSOLIDÉES vers MQ côté SEO. prepare-ftp
// repeint leur canonical/hreflang/og:url vers sargasses-martinique.com sur le
// domaine GP (dédup cross-domain, GA4 GP intact) : une URL qui déclare un
// canonical étranger n'a rien à faire dans le sitemap du domaine qui la sert.
// Source UNIQUE : prepare-ftp (réécriture canonical) et la génération des
// sitemaps (vite.config.js) lisent ce même Set.
// Exclut les EN/ES île-spécifiques (best-beaches-*, what-to-do-*) routées par
// scripts/lib/cross-domain-drops.cjs (MQ_ONLY/GP_ONLY).
// Clés = chemins sans slash ni /index.html.
const GENERIC_INTL_PATHS = new Set([
  'en/best-beaches-no-sargassum', 'en/sargassum-season', 'en/sargassum-alerts', 'en/understanding-sargassum', 'en/satellite-sargassum-detection', 'en/sargassum-health',
  'es/mapa-sargazo', 'es/mejores-playas-sin-sargazo', 'es/temporada-sargazo', 'es/alertas-sargazo',
])
// P0.7 (2026-10-22) : 'en/sargassum-map' ne fait PAS partie de ce Set → self-
// canonical GP. Preuve GSC (28j vs 28j précédents) : la consolidation MQ faisait
// perdre -21 clics (-67,7 %) sur la page GP, exclue de l'index GP. Réversible :
// ré-ajouter la clé ici suffit (prepare-ftp ET sitemap suivent).

function normalizePageKey(page) {
  return String(page || '')
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/[?#].*$/, '')
    .replace(/^\/+|\/+$/g, '')
}

function isGenericIntlPage(page) {
  return GENERIC_INTL_PATHS.has(normalizePageKey(page))
}

/**
 * Retire d'un sitemap régional les <url> dont le canonical livré pointe vers un
 * autre domaine, pour que sitemap == canonical. Seul GP est concerné : ses
 * pages GENERIC_INTL sont consolidées vers MQ. MQ est renvoyé tel quel (leur
 * canonical EST MQ). Toute autre région est renvoyée telle quelle.
 * @param {string} xml sitemap XML
 * @param {string} regionId 'mq' | 'gp' | autre
 * @returns {string}
 */
function filterForeignCanonicalEntries(xml, regionId) {
  if (regionId !== 'gp') return String(xml)
  return String(xml).replace(
    /[ \t]*<url><loc>([^<]+)<\/loc>[\s\S]*?<\/url>\r?\n?/g,
    (entry, loc) => (isGenericIntlPage(loc) ? '' : entry),
  )
}

module.exports = { GENERIC_INTL_PATHS, normalizePageKey, isGenericIntlPage, filterForeignCanonicalEntries }
