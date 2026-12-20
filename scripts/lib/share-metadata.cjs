'use strict'

/**
 * share-metadata.cjs — métadonnées de partage des pages GÉNÉRÉES au build.
 *
 * Contexte (2026-12-19) : le correctif share metadata (#1955) a patché les
 * HTML statiques de public/ (dont public/offres/index.html), mais /offres/
 * et /premium/ sont régénérées à chaque build par write-commercial-pages
 * (vite.config.js closeBundle + prepare-ftp) depuis offers-page.cjs /
 * premium-page.cjs, qui n'émettaient AUCUNE balise og:/twitter: — la page
 * live perdait donc twitter:card/og:image:alt/og:locale malgré la source
 * mergée. Ce helper est la source unique du bloc émis par les générateurs,
 * aligné sur les pages statiques mergées : og:title/description/url/type/
 * image/image:alt/locale + twitter:card/title/description/image, image
 * /social-share.png du domaine de la région, og:image:alt = titre.
 */

// Locales OG par langue de page, cohérentes avec le reste du générateur :
// fr_FR / en_US (index.html, pages statiques), es_MX pour les régions ES
// (Cancún/Tulum, cf. vite.config.js page /es/).
const OG_LOCALE = Object.freeze({ fr: 'fr_FR', en: 'en_US', es: 'es_MX' })

function escapeAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * Bloc <meta> de partage pour une page générée.
 * title/description : ceux de la page (jamais inventés ici) ;
 * url : URL canonique absolue ; domain : domaine de la région (image) ;
 * lang : 'fr' | 'en' | 'es' (repli fr_FR).
 */
function shareMetaTags({ title, description, url, domain, lang }) {
  const image = `https://${domain}/social-share.png`
  const locale = OG_LOCALE[lang] || OG_LOCALE.fr
  return [
    `<meta property="og:title" content="${escapeAttr(title)}">`,
    `<meta property="og:description" content="${escapeAttr(description)}">`,
    `<meta property="og:url" content="${escapeAttr(url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:image" content="${escapeAttr(image)}">`,
    `<meta property="og:image:alt" content="${escapeAttr(title)}">`,
    `<meta property="og:locale" content="${locale}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeAttr(title)}">`,
    `<meta name="twitter:description" content="${escapeAttr(description)}">`,
    `<meta name="twitter:image" content="${escapeAttr(image)}">`,
  ].join('\n')
}

module.exports = { shareMetaTags, OG_LOCALE }
