'use strict'

const fs = require('fs')
const path = require('path')
const { offerLang } = require('./commercial-catalog.cjs')

function localizeProPricing(out, region, root) {
  const lang = offerLang(region)
  if (lang !== 'en' && lang !== 'es') return { copied: false, lang }
  const src = path.join(root, 'public', 'pro', lang, 'pricing', 'index.html')
  const dest = path.join(out, 'pro', 'pricing', 'index.html')
  if (!fs.existsSync(src)) return { copied: false, lang }
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  let html = fs.readFileSync(src, 'utf8')
  const canonical = 'https://' + region.domain + '/pro/pricing/'
  html = html.replace(/(<link rel="canonical" href=")[^"]+(")/, '$1' + canonical + '$2')
  html = html.replace(/(<meta property="og:url" content=")[^"]+(")/, '$1' + canonical + '$2')
  fs.writeFileSync(dest, html)
  return { copied: true, lang }
}

// S6 (2026-12-21) : /pro/ racine était la page FR sans prix sur TOUS les
// domaines (prouvé live : lang="fr" sur Miami/Punta Cana/Cancún/Tulum),
// alors que public/pro/en|es/index.html existent, localisées, avec le bloc
// prix Pro existant ($89/$790) et son CTA vers /pro/<lang>/pricing/.
// Même mécanisme que localizeProPricing : copie au packaging régional,
// canonical/og:url/hreflang réécrits vers le domaine de la région (les
// chemins /pro/, /pro/en/, /pro/es/ sont livrés sur chaque domaine).
// MQ/GP (fr) : aucun changement, la page FR reste servie telle quelle.
function localizeProHome(out, region, root) {
  const lang = offerLang(region)
  if (lang !== 'en' && lang !== 'es') return { copied: false, lang }
  const src = path.join(root, 'public', 'pro', lang, 'index.html')
  const dest = path.join(out, 'pro', 'index.html')
  if (!fs.existsSync(src)) return { copied: false, lang }
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  let html = fs.readFileSync(src, 'utf8')
  const host = 'https://' + region.domain
  html = html.replace(/(<link rel="canonical" href=")[^"]+(")/, '$1' + host + '/pro/' + '$2')
  html = html.replace(/(<meta property="og:url" content=")[^"]+(")/, '$1' + host + '/pro/' + '$2')
  html = html.replace(/(<link rel="alternate" hreflang="[^"]+" href=")https:\/\/sargasses-martinique\.com/g, '$1' + host)
  // QA 2026-12-21 : la page EN/ES demandait le palmarès pour 'mq' en dur →
  // « 100% MQ + GP » affiché sur Miami/Punta Cana/Cancún/Tulum comme une
  // preuve locale. On injecte la vraie région : le palmarès publié ne
  // couvre que MQ/GP, donc l'état honnête « ce marché n'est pas encore
  // couvert » s'affiche, avec le périmètre publié en méta. Aucun taux
  // local n'est inventé. (/pro/en/ servi sur MQ garde 'mq' : correct là.)
  html = html.replace("getTrackRecordState(d,'mq')", "getTrackRecordState(d,'" + region.id + "')")
  fs.writeFileSync(dest, html)
  return { copied: true, lang }
}

module.exports = { localizeProPricing, localizeProHome }
