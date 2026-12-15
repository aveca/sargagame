/**
 * home-faq-schema.cjs — La FAQPage de la home n'appartient qu'à la home.
 *
 * Mesuré le 2026-12-14 (build MQ) : le template des sous-pages héritait de
 * index.html la FAQPage de la home (6 Q/R Martinique/Guadeloupe). Résultat :
 * 106 des 557 pages livrées portaient une FAQPage dont les réponses
 * n'apparaissent PAS sur la page (contenu invisible = schema invalide pour
 * Google) et 30 pages en avaient DEUX (celle de la home + la leur) — Google
 * n'en exploite qu'une, la richesse potentielle est perdue.
 *
 * stripHomeFaqSchema(html) retire les blocs JSON-LD `@type: FAQPage` d'un HTML
 * de sous-page. Les autres schémas (WebApplication, Organization,
 * BreadcrumbList, Article, Beach…) sont conservés octet pour octet.
 */
'use strict'

function stripHomeFaqSchema(html) {
  return String(html ?? '').replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (block, body) => {
    try {
      if (JSON.parse(body)['@type'] === 'FAQPage') return ''
    } catch (_) { /* JSON-LD non parsable : on ne touche pas */ }
    return block
  })
}

module.exports = { stripHomeFaqSchema }
