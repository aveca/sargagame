'use strict'

/**
 * Alias « prix » localisé de la page d'offres (2026-12-22).
 * Baseline live mesurée ce jour (sonde HTTP) : /offres/ = 200 sur les
 * 6 domaines, mais le slug d'intent d'achat maximal dans chaque langue —
 * /tarifs/ (Martinique, Guadeloupe), /pricing/ (Punta Cana, Miami),
 * /precios/ (Cancún, Tulum) — = 404 sur 6/6. Un visiteur qui tape, partage
 * ou reçoit « pricing » tombait sur la 404 au lieu de la page pass.
 * Même pattern que l'alias /offers/ + /ofertas/ : redirection pure,
 * canonique vers /offres/, aucun contenu dupliqué à indexer, sitemap exclu
 * par prepare-ftp (meta refresh). Le JS préserve query + hash pour ne pas
 * perdre les utm_* d'acquisition ; le meta refresh couvre le sans-JS.
 * Aucun prix figé, aucun checkout : la cible est la page d'offres existante,
 * seule source des montants du catalogue.
 */
const { offerLang } = require('./commercial-catalog.cjs')

const PRICING_ALIAS_SLUG = Object.freeze({ fr: 'tarifs', en: 'pricing', es: 'precios' })

const COPY = {
  fr: { title: 'Tarifs du pass sargasses', link: 'Voir les tarifs du pass sargasses' },
  en: { title: 'Sargassum pass pricing', link: 'See the sargassum pass pricing' },
  es: { title: 'Precios del pase de sargazo', link: 'Ver los precios del pase de sargazo' },
}

/** Slug d'alias prix pour la région (les 3 langues, les 6 domaines). */
function pricingAliasSlug(region) {
  return PRICING_ALIAS_SLUG[offerLang(region)] || null
}

function buildPricingAliasPage(region) {
  const lang = offerLang(region)
  const copy = COPY[lang]
  if (!copy) return null
  const canonical = `https://${region.domain}/offres/`
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${copy.title}</title>
<link rel="canonical" href="${canonical}">
<meta http-equiv="refresh" content="0; url=/offres/">
<script>location.replace('/offres/' + location.search + location.hash)</script>
</head>
<body>
<p><a href="/offres/">${copy.link}</a></p>
</body>
</html>
`
}

module.exports = { PRICING_ALIAS_SLUG, pricingAliasSlug, buildPricingAliasPage }
