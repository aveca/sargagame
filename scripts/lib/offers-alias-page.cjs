'use strict'

/**
 * Alias localisé de la page d'offres (2026-12-22).
 * Baseline live mesurée ce jour : /offres/ = 200 sur les 6 domaines (contenu
 * localisé FR/EN/ES), mais le slug naturel /offers/ (Punta Cana, Miami) et
 * /ofertas/ (Cancún, Tulum) = 404. Un visiteur EN/ES qui tape, partage ou
 * reçoit le slug dans sa langue tombait sur la 404 au lieu de la page pass.
 * Redirection pure (même pattern que l'alias legacy de reliability-page) :
 * canonique vers /offres/, aucun contenu dupliqué à indexer, sitemap exclu
 * par prepare-ftp (meta refresh). Le JS préserve query + hash pour ne pas
 * perdre les utm_* d'acquisition ; le meta refresh couvre le sans-JS.
 * Aucun prix, aucun checkout : la cible est la page d'offres existante.
 */
const { offerLang } = require('./commercial-catalog.cjs')

const OFFERS_ALIAS_SLUG = Object.freeze({ en: 'offers', es: 'ofertas' })

const COPY = {
  en: { title: 'Sargassum pass offers', link: 'See the sargassum pass offers' },
  es: { title: 'Ofertas del pase de sargazo', link: 'Ver las ofertas del pase de sargazo' },
}

/** Slug d'alias pour la région, ou null si /offres/ est déjà le slug natif (FR). */
function offersAliasSlug(region) {
  return OFFERS_ALIAS_SLUG[offerLang(region)] || null
}

function buildOffersAliasPage(region) {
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

module.exports = { OFFERS_ALIAS_SLUG, offersAliasSlug, buildOffersAliasPage }
