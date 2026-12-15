// widget-landing-i18n.cjs — localisation de la landing /widget/ pour /en/widget/
// et /es/widget/ (générées depuis public/widget/index.html par vite.config).
//
// Défaut mesuré 2026-12-16 : /en/widget/ gardait le <h1> français
// « Le widget d’observation des plages pour votre site » alors que la page se
// déclare lang="en" et porte un canonical anglais. Même défaut sur /es/.
// Le module rend le remplacement testable (unitaire) au lieu d'une chaîne de
// .replace() inline dans le build.
//
// Les autres remplacements existants sont conservés à l'identique (aucun
// changement de comportement au-delà du h1 et des libellés déjà prévus).

const H1_FR = '<h1>Le widget d’observation des plages pour votre site</h1>'

const EN = [
  [/<html lang="fr">/, '<html lang="en">'],
  [new RegExp(H1_FR), '<h1>Beach observation widget for your website</h1>'],
  [/Widget Sargasses B2B \u2014 Martinique et Guadeloupe/, 'B2B Sargassum Widget \u2014 Martinique & Guadeloupe'],
  [/Intégrez gratuitement la météo des sargasses sur le site de votre hôtel ou base nautique/, 'Embed the sargassum weather map on your hotel or watersports website for free'],
  [/Obtenir le code/, 'Get the code'],
  [/Copiez-collez ce code/, 'Copy and paste this code'],
  [/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="https://sargasses-martinique.com/en/widget/" />'],
]

const ES = [
  [/<html lang="fr">/, '<html lang="es">'],
  [new RegExp(H1_FR), '<h1>El widget de observación de playas para tu sitio web</h1>'],
  [/Widget Sargasses B2B \u2014 Martinique et Guadeloupe/, 'Widget Sargazo B2B \u2014 Martinica y Guadalupe'],
  [/Intégrez gratuitement la météo des sargasses sur le site de votre hôtel ou base nautique/, 'Integra gratis el mapa de sargazo en el sitio web de tu hotel o centro náutico'],
  [/Obtenir le code/, 'Obtener el código'],
  [/Copiez-collez ce code/, 'Copia y pega este código'],
  [/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="https://sargasses-martinique.com/es/widget/" />'],
]

const TABLE = { en: EN, es: ES }

/**
 * @param {string} baseHtml  contenu de public/widget/index.html
 * @param {'en'|'es'} lang
 * @returns {string} HTML localisé (inchangé pour toute autre langue)
 */
function localizeWidgetLanding(baseHtml, lang) {
  const pairs = TABLE[lang]
  if (!pairs) return baseHtml
  return pairs.reduce((html, [from, to]) => html.replace(from, to), baseHtml)
}

module.exports = { localizeWidgetLanding, H1_FR }
