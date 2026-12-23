#!/usr/bin/env node
// /premium/ (page d'achat des passes) n'avait AUCUN lien interne entrant :
// link-graph.json mesurait in=0 sur MQ et GP, et la mesure /premium/
// (sg_pass_offer_view → sg_pass_cta → sg_checkout_started) restait à 0.
// Ce verrou garantit :
//   1. /offres/ → /premium/ sur les 6 régions, ancre localisée FR/EN/ES ;
//   2. /premium/ → /offres/ (retour vers la grille complète, dont Pro) ;
//   3. le lien /premium/ du footer des pages régionales générées, uniquement
//      sur les pages de la langue primaire (la page n'existe qu'à la racine,
//      jamais /en/premium/ ou /es/premium/).
'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')
const { generateRegionSeoPages } = require('../../scripts/lib/region-seo-pages.cjs')
const { offerLang } = require('../../scripts/lib/commercial-catalog.cjs')
const { emittedLangs, normLang, seoContentPath } = require('../../scripts/lib/region-langs.cjs')

const ROOT = path.resolve(__dirname, '../..')
const ISO = '2026-12-10T00:00:00Z'
const readRegion = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', `${id}.json`), 'utf8'))

// 1+2. Pages commerciales : au moins un lien entrant ET un lien retour, localisés.
const PREMIUM_ANCHOR = {
  mq: 'Voir les 3 passes — dès 7,99 € et payer en ligne',
  gp: 'Voir les 3 passes — dès 7,99 € et payer en ligne',
  florida: 'See all 3 passes — from $8.99 and pay online',
  puntacana: 'See all 3 passes — from $8.99 and pay online',
  rivieramaya: 'Ver los 3 pases — desde $8.99 y pagar en línea',
  tulum: 'Ver los 3 pases — desde $8.99 y pagar en línea',
}
const OFFERS_ANCHOR = {
  fr: 'Offres et tarifs',
  en: 'Offers and pricing',
  es: 'Ofertas y precios',
}
for (const [id, anchor] of Object.entries(PREMIUM_ANCHOR)) {
  const region = readRegion(id)
  const lang = offerLang(region)
  const offers = buildOffersPage(region, ISO)
  const premium = buildPage(Object.assign({}, region, { primaryLang: lang }))
  const inbound = (offers.match(/href="\/premium\/"/g) || []).length
  assert.ok(inbound >= 1, `${id} : /offres/ doit lier /premium/ (mesuré : ${inbound})`)
  assert.ok(offers.includes(anchor), `${id} : ancre /premium/ localisée (« ${anchor} »)`)
  assert.match(premium, /href="\/offres\/"/, `${id} : /premium/ doit lier /offres/`)
  assert.ok(premium.includes(OFFERS_ANCHOR[lang]), `${id} : ancre /offres/ localisée (${lang})`)
}

// 3. Footer des pages régionales générées (régions USD) : /premium/ depuis la
// langue primaire seulement, jamais une route /<lang>/premium/ inexistante.
function template(domain, lang) {
  return `<!doctype html><html lang="${lang}"><head>
<title>Template</title>
<meta name="description" content="Template">
<link rel="canonical" href="https://${domain}/">
<meta property="og:title" content="Template">
<meta property="og:description" content="Template">
<meta property="og:url" content="https://${domain}/">
<meta name="twitter:title" content="Template">
<meta name="twitter:description" content="Template">
<link rel="alternate" hreflang="${lang}" href="https://${domain}/" />
<script type="application/ld+json">{}</script>
</head><body><noscript><h1>Template</h1></noscript><div id="root"></div></body></html>`
}

const HUB_ANCHOR = { en: 'Premium passes &amp; access', es: 'Pases y acceso premium' }
const now = Date.parse('2026-12-10T10:00:00Z')
const observationTime = new Date(now - 60 * 60_000).toISOString()
const data = {
  source: 'erddap-live',
  updatedAt: observationTime,
  erddapTimestamp: observationTime,
  dataAgeMinutes: 60,
  stale: false,
  levels: [],
  weekly: {},
}
let regionalChecks = 0
for (const id of ['florida', 'puntacana', 'rivieramaya', 'tulum']) {
  const region = readRegion(id)
  const primary = normLang(region.primaryLang)
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), `sargagame-premium-link-${id}-`))
  try {
    fs.writeFileSync(path.join(outDir, 'index.html'), template(region.domain, primary))
    generateRegionSeoPages(region, outDir, { now, data })
    for (const lang of emittedLangs(region)) {
      const seoFile = seoContentPath(id, lang, lang === primary)
      const seo = JSON.parse(fs.readFileSync(seoFile, 'utf8'))
      const prefix = lang === primary ? '' : lang
      const html = fs.readFileSync(path.join(outDir, prefix, seo.pages.map.slug, 'index.html'), 'utf8')
      if (lang === primary) {
        assert.ok(
          html.includes(`<a href="/premium/">${HUB_ANCHOR[lang]}</a>`),
          `${id}/${lang} : le hub carte doit lier /premium/ (« ${HUB_ANCHOR[lang]} »)`,
        )
      } else {
        assert.ok(!html.includes('href="/premium/"'), `${id}/${lang} : pas de lien /premium/ depuis une langue secondaire`)
      }
      assert.ok(!html.includes(`href="/${lang}/premium/"`), `${id}/${lang} : aucune route /${lang}/premium/ (404)`)
      regionalChecks += 2
    }
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true })
  }
}

console.log(`PREMIUM_ENTRY_LINKS PASS (6 régions commerciales, ${regionalChecks} assertions régionales)`)
