#!/usr/bin/env node
'use strict'

/**
 * previsions-cta-early-home-share-20261222.test.cjs — front 5 revue interface.
 *
 * Défauts prouvés live 2026-12-22 (navigateur réel, mobile 390 px) :
 * - hub forecast Miami : premier lien pass à 2 423 px ; Tulum 1 186 px ;
 *   articles /previsions/ FR : aucun CTA pass du tout dans l'article.
 * - accueil mobile MQ/Miami/Tulum : aucun bouton partage.
 * Today/hoy EN/ES mesuré à 342 px (mobile Miami) : déjà tôt, verrouillé ici.
 *
 * Verrous : CTA pass durée+prix existants (FR 7,99 € / USD $8.99, jamais
 * modifiés) tôt sur forecast hub + articles prévisions + hero ForecastLanding,
 * UTM par surface (KPI J+7 2026-12-29), partage daté accueil mobile
 * (texte = région + libellé d'observation réel, UTM share, sg_share).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8')

const regionSeo = read('scripts', 'lib', 'region-seo-pages.cjs')
const vite = read('vite.config.js')
const prod = read('src', 'Sargasses_PROD.jsx')
const hero = read('src', 'HomeHeroV2.jsx')

// 1. Hub forecast EN/ES : CTA pass juste après l'intro, avant la liste.
assert.ok(regionSeo.includes("passCtaHtml('forecast_hub')"), 'CTA forecast_hub présent')
assert.ok(
  regionSeo.indexOf("passCtaHtml('forecast_hub')") < regionSeo.indexOf("'<h2>' + esc(t.forecast7)"),
  'CTA forecast avant la liste des plages',
)
assert.ok(regionSeo.includes('7-day Pass $8.99 once · 30 days $16.99'), 'prix USD existants forecast/today')
assert.ok(regionSeo.includes('Pase 7 días $8.99 una vez · 30 días $16.99'), 'prix USD existants ES')
assert.ok(regionSeo.includes("passCtaHtml('today_hub')"), 'CTA today_hub conservé (déjà tôt)')
assert.ok(regionSeo.includes('utm_medium=pass_cta_early'), 'UTM pass_cta_early')
assert.ok(regionSeo.includes("source === 'today_hub' ? '/premium/'"), 'today href plain (garde today-intent)')

// 2. Articles /previsions/ FR (MQ + GP) : CTA après l'intro, prix FR existants.
assert.equal(
  (vite.match(/<a href="\/offres\/" style="display:inline-block;background:#e6f4f1/g) || []).length,
  2,
  'CTA prévisions FR sur MQ et GP',
)
assert.equal(
  (vite.match(/Pass 7 jours 7,99&nbsp;€ une fois · 30 jours 14,99&nbsp;€/g) || []).length,
  2,
  'prix FR existants, inchangés',
)

// 3. Hero ForecastLanding : CTA pass tôt, même sortie onPremium.
assert.ok(prod.includes('onPremium("previsions_hero_pass")'), 'CTA hero prévisions branché onPremium')
assert.ok(prod.includes('Pass 7 jours 7,99 € une fois · 30 jours 14,99 €'), 'prix FR hero prévisions')
assert.ok(prod.includes('7-day Pass $8.99 once · 30 days $16.99'), 'prix USD hero prévisions')
assert.ok(
  prod.indexOf('previsions_hero_pass') < prod.indexOf('Ton meilleur jour cette semaine'),
  'CTA hero avant le chart/meilleur jour',
)

// 4. Partage daté accueil mobile : bouton, texte daté réel, UTM, événement.
assert.ok(hero.includes('className="hh-share"'), 'bouton partage accueil présent')
assert.ok(hero.indexOf('className="hh-share"') < hero.indexOf('className="hh-title'), 'partage en en-tête, visible au premier écran mobile')
assert.ok(!hero.includes('hh-stamp'), 'tampon région supprimé (front B) : place au partage, nom une fois sous le bénéfice')
assert.ok(hero.includes('@media (max-width:640px){.hh-share{display:inline-flex'), 'partage mobile uniquement')
assert.ok(hero.includes('utm_source=share&utm_medium=home_hero&utm_campaign=dated_verdict'), 'UTM share accueil')
assert.ok(hero.includes('const text = `${regionName} — ${freshLabel}`'), 'texte partagé daté réel (freshLabel)')
assert.ok(hero.includes('track("sg_share", { source: "home_hero"'), 'événement sg_share home_hero')
for (const label of ['share: "Partager"', 'share: "Share"', 'share: "Compartir"']) {
  assert.ok(hero.includes(label), `libellé partage ${label}`)
}

console.log('previsions-cta-early-home-share-20261222: OK (CTA tôt forecast/prévisions/today, partage daté mobile)')
