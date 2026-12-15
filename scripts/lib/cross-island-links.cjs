'use strict'
/**
 * Liens INTER-ÎLES MQ ↔ GP dans le HTML généré.
 *
 * Les deux domaines partagent la même source HTML mais chaque domaine ne sert
 * qu'UNE partie des pages : prepare-ftp supprime les pages de l'autre île
 * (scripts/lib/cross-domain-drops.cjs). Un lien relatif vers une page ou une
 * fiche plage de l'autre île devient donc un 404 interne sur ce domaine.
 *
 * Règle : si la cible existe SUR L'AUTRE ÎLE, on garde le lien mais on le rend
 * ABSOLU vers le domaine qui la sert réellement (bon pour le SEO, pas de
 * phantom). Si la cible n'existe nulle part, on retire l'ancre et on garde le
 * texte. Jamais de page vide créée pour satisfaire un lien.
 *
 * Utilisé par :
 *   - vite.config.js (pages SEO MQ + miroirs GP) : rewriteCrossIslandLinks
 *   - scripts/prepare-ftp.cjs (HTML public après swap de domaine GP) : repointBeachLinksToOwner
 */

const MQ_DOMAIN = 'sargasses-martinique.com'
const GP_DOMAIN = 'sargasses-guadeloupe.com'

const BEACH_LINK_RE = /<a([^>]*)href="\/plages\/([a-z0-9-]+)\/?"([^>]*)>([^<]*)<\/a>/gi
const PAGE_LINK_RE = /<a([^>]*)href="\/([^"?#]+?)\/?"([^>]*)>([^<]*)<\/a>/gi

/**
 * Réécrit les liens relatifs inter-îles d'une page MQ ou GP.
 *
 * @param {string} html
 * @param {object} ctx
 * @param {boolean} ctx.isMQ                 page en cours = domaine Martinique
 * @param {Set<string>} ctx.mqBeachSlugs     slugs des fiches plage MQ
 * @param {Set<string>} ctx.gpBeachSlugs     slugs des fiches plage GP
 * @param {Set<string>} ctx.mqOnlyPages      pages servies UNIQUEMENT sur MQ
 * @param {Set<string>} ctx.gpOnlyPages      pages servies UNIQUEMENT sur GP
 * @returns {string}
 */
function rewriteCrossIslandLinks(html, { isMQ, mqBeachSlugs, gpBeachSlugs, mqOnlyPages, gpOnlyPages }) {
  const ownBeachSlugs = isMQ ? mqBeachSlugs : gpBeachSlugs
  const otherBeachSlugs = isMQ ? gpBeachSlugs : mqBeachSlugs
  const ownPages = isMQ ? mqOnlyPages : gpOnlyPages
  const otherPages = isMQ ? gpOnlyPages : mqOnlyPages
  const otherDomain = isMQ ? GP_DOMAIN : MQ_DOMAIN

  // 1. Fiches plage (comportement historique conservé tel quel).
  let out = String(html).replace(BEACH_LINK_RE, (m, pre, slug, post, text) => {
    if (ownBeachSlugs.has(slug)) return m
    if (otherBeachSlugs.has(slug)) {
      return `<a${pre}href="https://${otherDomain}/plages/${slug}/"${post}>${text}</a>`
    }
    return text
  })

  // 2. Pages SEO mono-île (saison, météo, cette semaine, meilleures plages…).
  //    Elles sont absentes de ce domaine par construction : lien absolu vers
  //    celui qui les sert, sinon on laisse tel quel (page partagée/statique).
  out = out.replace(PAGE_LINK_RE, (m, pre, p, post, text) => {
    if (ownPages.has(p)) return m
    if (otherPages.has(p)) return `<a${pre}href="https://${otherDomain}/${p}/"${post}>${text}</a>`
    return m
  })

  return out
}

/**
 * Après un swap de domaine (MQ → GP), un lien absolu vers /plages/<slug>/
 * peut pointer le mauvais domaine : la fiche plage n'existe que sur l'île à
 * laquelle elle appartient. On le repointe vers son domaine propriétaire.
 *
 * @param {string} html
 * @param {string} domain  domaine actuellement écrit dans les href
 * @param {Map<string,string>} ownerBySlug  slug plage → domaine propriétaire
 * @returns {string}
 */
function repointBeachLinksToOwner(html, domain, ownerBySlug) {
  const re = new RegExp(`https:\\/\\/${domain.replace(/\./g, '\\.')}\\/plages\\/([a-z0-9-]+)\\/`, 'g')
  return String(html).replace(re, (m, slug) => {
    const owner = ownerBySlug.get(slug)
    return owner && owner !== domain ? `https://${owner}/plages/${slug}/` : m
  })
}

module.exports = { rewriteCrossIslandLinks, repointBeachLinksToOwner, MQ_DOMAIN, GP_DOMAIN }
