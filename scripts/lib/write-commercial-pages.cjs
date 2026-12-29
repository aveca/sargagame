'use strict'

const fs = require('fs')
const path = require('path')
const { buildPage } = require('./premium-page.cjs')
const { buildOffersPage } = require('./offers-page.cjs')
const { buildComparatifPage, COMPARATIF_SLUG } = require('./comparatif-page.cjs')
const { readObservationIso } = require('./home-first.cjs')
const { offerLang } = require('./commercial-catalog.cjs')
const { writeOiAssets } = require('./oi-commercial.cjs')
const { offersAliasSlug, buildOffersAliasPage } = require('./offers-alias-page.cjs')
const { pricingAliasSlug, buildPricingAliasPage } = require('./pricing-alias-page.cjs')

function writeCommercialPages(outDir, region, root) {
  const iso = readObservationIso(root || path.resolve(__dirname, '../..'), region && region.id)
  const premiumRegion = Object.assign({}, region, { primaryLang: offerLang(region) })
  fs.mkdirSync(path.join(outDir, 'premium'), { recursive: true })
  fs.mkdirSync(path.join(outDir, 'offres'), { recursive: true })
  // Feuille Ocean Intelligence une fois par sortie (source unique src/design-system).
  writeOiAssets(outDir)
  fs.writeFileSync(path.join(outDir, 'premium', 'index.html'), buildPage(premiumRegion, { iso }), 'utf8')
  fs.writeFileSync(path.join(outDir, 'offres', 'index.html'), buildOffersPage(region, iso), 'utf8')
  // Comparatif honnête à intent d'achat (slug localisé racine, 6 domaines).
  const cmpSlug = COMPARATIF_SLUG[offerLang(region)]
  fs.mkdirSync(path.join(outDir, cmpSlug), { recursive: true })
  fs.writeFileSync(path.join(outDir, cmpSlug, 'index.html'), buildComparatifPage(region, iso), 'utf8')
  // Alias slug naturel EN/ES (/offers/, /ofertas/) : redirection vers /offres/,
  // canonique unique, utm préservés. FR : /offres/ est déjà le slug natif.
  const aliasSlug = offersAliasSlug(region)
  if (aliasSlug) {
    fs.mkdirSync(path.join(outDir, aliasSlug), { recursive: true })
    fs.writeFileSync(path.join(outDir, aliasSlug, 'index.html'), buildOffersAliasPage(region), 'utf8')
  }
  // Alias slug « prix » localisé (/tarifs/, /pricing/, /precios/) : même
  // redirection vers /offres/, canonique unique, utm préservés, 6 domaines.
  const pricingSlug = pricingAliasSlug(region)
  if (pricingSlug) {
    fs.mkdirSync(path.join(outDir, pricingSlug), { recursive: true })
    fs.writeFileSync(path.join(outDir, pricingSlug, 'index.html'), buildPricingAliasPage(region), 'utf8')
  }
}

module.exports = { writeCommercialPages }
