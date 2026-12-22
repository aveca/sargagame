'use strict'

/**
 * /veille/ localisée (QA fondateur 2026-12-21) : la landing de capture
 * n'existait qu'en FR (public/veille/index.html) et prepare-ftp la purgeait
 * des domaines USD → 404 prouvé sur Punta Cana, Miami, Cancún, Tulum.
 * On génère la même page (même structure/CSS/formulaire, source unique =
 * le fichier FR) traduite EN/ES au packaging régional, avec l'island code
 * de la région (même convention que EngagementOverlays : REGION.id en
 * majuscules) et le prix Pass 7 j USD déjà catalogué ($8.99, miroir
 * commercial-catalog — aucun prix inventé ni modifié).
 * MQ/GP : aucun changement, la page FR reste servie telle quelle.
 */

const fs = require('fs')
const path = require('path')
const { offerLang } = require('./commercial-catalog.cjs')

const EN = [
  ['<html lang="fr">', '<html lang="en">'],
  ['Le Veilleur veille ta plage chaque matin — gratuit · Sargasses',
   'The Watcher watches your beach every morning — free · Sargassum'],
  ["Laisse ton email : un satellite veille l'Atlantique pendant que tu dors et te dit chaque matin où l'eau est propre. Mesuré au satellite (Copernicus), pas deviné. Gratuit, sans spam.",
   'Leave your email: a satellite watches the Atlantic while you sleep and tells you every morning where the water is clean. Measured by satellite (Copernicus), not guessed. Free, no spam.'],
  ['Le Veilleur · gratuit, sans spam', 'The Watcher · free, no spam'],
  ['Fais veiller<br/><em>ta plage</em>', 'Put a watch<br/><em>on your beach</em>'],
  ["Laisse ton email. Chaque matin, Le Veilleur regarde la mer pour toi et te dit où l'eau est propre — mesuré au satellite, pas deviné. Et quand on se trompe, on l'écrit.",
   "Leave your email. Every morning, The Watcher looks at the sea for you and tells you where the water is clean — measured by satellite, not guessed. And when we're wrong, we say so."],
  ["📨 Le verdict du matin : où l'eau est propre", '📨 The morning verdict: where the water is clean'],
  ['🔔 Le matin où ça bascule, tu le sais avant', '🔔 The morning it flips, you know first'],
  ['🛰️ Copernicus & NOAA — donnée publique, auditable', '🛰️ Copernicus & NOAA — public, auditable data'],
  ['placeholder="ton@email.com"', 'placeholder="you@email.com"'],
  ['aria-label="Ton email"', 'aria-label="Your email"'],
  ['>Commencer →</button>', '>Start →</button>'],
  ['Entre un email valide (ex. prenom@exemple.com) pour recevoir le verdict du matin.',
   'Enter a valid email (e.g. name@example.com) to get the morning verdict.'],
  ['Pas de carte bancaire, juste ton email · Désabonnement en 1 clic · On ne revend jamais ton email.',
   'No credit card, just your email · Unsubscribe in 1 click · We never sell your email.'],
  ['La veille est lancée.', 'The watch is on.'],
  ['>Maintenant</div>', '>Now</div>'],
  ['Le Veilleur commence à veiller ta plage. Garde un œil sur ta boîte pour la confirmation.',
   'The Watcher starts watching your beach. Keep an eye on your inbox for the confirmation.'],
  ['>À la prochaine mesure</div>', '>At the next measurement</div>'],
  ["Dès la prochaine observation satellite publiée, ton verdict daté arrive — avec l'âge réel de l'observation, jamais présenté comme du direct.",
   'As soon as the next satellite observation is published, your dated verdict arrives — with the real age of the observation, never presented as live.'],
  ['>Quand ça bascule</div>', '>When it flips</div>'],
  ["L'alerte le matin du changement + ton récap. En saison calme, peu d'alertes — et on te le dit franchement.",
   'The alert the morning it changes + your recap. In calm season, few alerts — and we tell you straight.'],
  ['Partager la veille — datée du jour', 'Share the watch — dated today'],
  ['content="fr_FR"', 'content="en_US"'],
  ['Le Veilleur, satellite qui veille la mer et les plages de sargasses', 'The Watcher, the satellite that watches the sea and sargassum beaches'],
  ['Partagé le ', 'Shared on '],
  [' — Le Veilleur veille ta plage chaque matin : verdict sargasses daté, mesuré au satellite, jamais présenté comme du direct.',
   ' — The Watcher watches your beach every morning: a dated sargassum verdict, measured by satellite, never presented as live.'],
  ['Lien daté copié — colle-le où tu veux.', 'Dated link copied — paste it anywhere.'],
  ['Voir le verdict de ma plage →', 'See my beach verdict →'],
  ['Tu pars bientôt&nbsp;? La veille gratuite te prévient le matin même. Le <strong>Pass 7 jours</strong> ajoute les prévisions jour par jour pour choisir ta plage à l\'avance.',
   'Leaving soon? The free watch warns you the same morning. The <strong>7-day Pass</strong> adds day-by-day forecasts to pick your beach ahead of time.'],
  ['Voir le Pass 7 jours — 7,99&nbsp;€ une fois →', 'See the 7-day Pass — $8.99 once →'],
  ['Ou regarde la carte tout de suite — baie par baie →', 'Or look at the map right now — bay by bay →'],
]

const ES = [
  ['<html lang="fr">', '<html lang="es">'],
  ['Le Veilleur veille ta plage chaque matin — gratuit · Sargasses',
   'El Vigía vigila tu playa cada mañana — gratis · Sargazo'],
  ["Laisse ton email : un satellite veille l'Atlantique pendant que tu dors et te dit chaque matin où l'eau est propre. Mesuré au satellite (Copernicus), pas deviné. Gratuit, sans spam.",
   'Deja tu correo: un satélite vigila el Atlántico mientras duermes y te dice cada mañana dónde el agua está limpia. Medido por satélite (Copernicus), no adivinado. Gratis, sin spam.'],
  ['Le Veilleur · gratuit, sans spam', 'El Vigía · gratis, sin spam'],
  ['Fais veiller<br/><em>ta plage</em>', 'Pon un vigía<br/><em>en tu playa</em>'],
  ["Laisse ton email. Chaque matin, Le Veilleur regarde la mer pour toi et te dit où l'eau est propre — mesuré au satellite, pas deviné. Et quand on se trompe, on l'écrit.",
   'Deja tu correo. Cada mañana, El Vigía mira el mar por ti y te dice dónde el agua está limpia — medido por satélite, no adivinado. Y cuando nos equivocamos, lo decimos.'],
  ["📨 Le verdict du matin : où l'eau est propre", '📨 El veredicto de la mañana: dónde el agua está limpia'],
  ['🔔 Le matin où ça bascule, tu le sais avant', '🔔 La mañana en que cambia, lo sabes antes'],
  ['🛰️ Copernicus & NOAA — donnée publique, auditable', '🛰️ Copernicus & NOAA — datos públicos, auditables'],
  ['placeholder="ton@email.com"', 'placeholder="tu@correo.com"'],
  ['aria-label="Ton email"', 'aria-label="Tu correo"'],
  ['>Commencer →</button>', '>Empezar →</button>'],
  ['Entre un email valide (ex. prenom@exemple.com) pour recevoir le verdict du matin.',
   'Ingresa un correo válido (ej. nombre@ejemplo.com) para recibir el veredicto de la mañana.'],
  ['Pas de carte bancaire, juste ton email · Désabonnement en 1 clic · On ne revend jamais ton email.',
   'Sin tarjeta, solo tu correo · Baja en 1 clic · Nunca vendemos tu correo.'],
  ['La veille est lancée.', 'La vigilancia está activa.'],
  ['>Maintenant</div>', '>Ahora</div>'],
  ['Le Veilleur commence à veiller ta plage. Garde un œil sur ta boîte pour la confirmation.',
   'El Vigía empieza a vigilar tu playa. Estate atento a tu bandeja para la confirmación.'],
  ['>À la prochaine mesure</div>', '>En la próxima medición</div>'],
  ["Dès la prochaine observation satellite publiée, ton verdict daté arrive — avec l'âge réel de l'observation, jamais présenté comme du direct.",
   'En cuanto se publique la próxima observación satelital, llega tu veredicto fechado — con la antigüedad real de la observación, nunca presentado como directo.'],
  ['>Quand ça bascule</div>', '>Cuando cambia</div>'],
  ["L'alerte le matin du changement + ton récap. En saison calme, peu d'alertes — et on te le dit franchement.",
   'La alerta la mañana del cambio + tu resumen. En temporada tranquila, pocas alertas — y te lo decimos claro.'],
  ['Partager la veille — datée du jour', 'Compartir la vigilancia — fechada hoy'],
  ['content="fr_FR"', 'content="es_ES"'],
  ['Le Veilleur, satellite qui veille la mer et les plages de sargasses', 'El Vigía, el satélite que vigila el mar y las playas de sargazo'],
  ['Partagé le ', 'Compartido el '],
  [' — Le Veilleur veille ta plage chaque matin : verdict sargasses daté, mesuré au satellite, jamais présenté comme du direct.',
   ' — El Vigía vigila tu playa cada mañana: veredicto de sargazo fechado, medido por satélite, nunca presentado como directo.'],
  ['Lien daté copié — colle-le où tu veux.', 'Enlace fechado copiado — pégalo donde quieras.'],
  ['Voir le verdict de ma plage →', 'Ver el veredicto de mi playa →'],
  ['Tu pars bientôt&nbsp;? La veille gratuite te prévient le matin même. Le <strong>Pass 7 jours</strong> ajoute les prévisions jour par jour pour choisir ta plage à l\'avance.',
   '¿Viajas pronto? La vigilancia gratuita te avisa la misma mañana. El <strong>Pase 7 días</strong> añade el pronóstico día por día para elegir tu playa con antelación.'],
  ['Voir le Pass 7 jours — 7,99&nbsp;€ une fois →', 'Ver el Pase 7 días — $8.99 una vez →'],
  ['Ou regarde la carte tout de suite — baie par baie →', 'O mira el mapa ahora mismo — bahía por bahía →'],
]

const TABLES = { en: EN, es: ES }

/** Traduit la page FR source. Lève si un libellé source a disparu : mieux
 *  vaut un packaging qui échoue bruyamment qu'une page FR servie en douce
 *  sur un domaine EN/ES (le bug d'origine, en 200 au lieu de 404). */
function renderVeillePage(frHtml, lang, regionId) {
  const table = TABLES[lang]
  if (!table) throw new Error(`veille-page: langue non supportée ${lang}`)
  let html = frHtml
  for (const [from, to] of table) {
    if (!html.includes(from)) throw new Error(`veille-page: libellé source introuvable (${lang}): ${from.slice(0, 60)}`)
    html = html.split(from).join(to)
  }
  const island = String(regionId || '').toUpperCase()
  const islandLine = 'var island="MQ"; try{ if(location.hostname.indexOf("guadeloupe")>=0) island="GP"; }catch(e){}'
  if (!html.includes(islandLine)) throw new Error('veille-page: ligne island source introuvable')
  html = html.replace(islandLine, `var island="${island}";`)
  return html
}

function writeVeillePage(out, region, root) {
  const lang = offerLang(region)
  if (lang !== 'en' && lang !== 'es') return { written: false, lang }
  const src = path.join(root, 'public', 'veille', 'index.html')
  if (!fs.existsSync(src)) return { written: false, lang }
  const html = renderVeillePage(fs.readFileSync(src, 'utf8'), lang, region.id)
  const dest = path.join(out, 'veille', 'index.html')
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, html)
  return { written: true, lang }
}

module.exports = { renderVeillePage, writeVeillePage }
