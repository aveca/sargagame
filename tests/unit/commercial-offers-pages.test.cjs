'use strict'

const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')
const { injectFirstPaint } = require('../../scripts/lib/home-first.cjs')

const root = path.resolve(__dirname, '../..')
const regions = {
  gp: JSON.parse(fs.readFileSync(path.join(root, 'regions/gp.json'), 'utf8')),
  florida: JSON.parse(fs.readFileSync(path.join(root, 'regions/florida.json'), 'utf8')),
  rivieramaya: JSON.parse(fs.readFileSync(path.join(root, 'regions/rivieramaya.json'), 'utf8')),
  puntacana: JSON.parse(fs.readFileSync(path.join(root, 'regions/puntacana.json'), 'utf8')),
  tulum: JSON.parse(fs.readFileSync(path.join(root, 'regions/tulum.json'), 'utf8')),
}
const iso = '2026-11-09T12:00:00.000Z'

const gpPremium = buildPage(Object.assign({}, regions.gp, { primaryLang: 'fr' }))
assert.match(gpPremium, /plage de Guadeloupe/)
assert.doesNotMatch(gpPremium, /plage de Martinique/)
assert.match(gpPremium, /<title>[^<]*Guadeloupe/)
// ── PARCOURS RACCOURCI : l'email déjà capturé est relu, jamais redemandé ────
// La page /premium/ pré-remplit son champ email depuis `sg_email` (même clé
// que src/Sargasses_PROD.jsx submitLead et PremiumModal defaultValue) puis
// réécrit la clé après validation → une ressaisie de moins avant le paiement.
// Aucune nouvelle collecte, aucun appel réseau ajouté.
assert.match(gpPremium, /localStorage\.getItem\('sg_email'\)/, 'premium page must prefill the known email')
assert.match(gpPremium, /localStorage\.setItem\('sg_email'/, 'premium page must remember the validated email')
// Régression : la page ne doit JAMAIS contenir un email en dur ni l'injecter
// dans le checkout autrement que via le champ visiteur.
assert.doesNotMatch(gpPremium, /example\.com|@sargasses[a-z.-]*\.com/)

for (const id of ['florida', 'rivieramaya', 'puntacana', 'tulum']) {
  const lang = id === 'florida' ? 'en' : 'es'
  const html = buildPage(Object.assign({}, regions[id], { primaryLang: lang }))
  assert.doesNotMatch(html, /Prévisions sargasses Martinique/, id + ' premium title')
  assert.match(html, new RegExp(regions[id].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), id + ' premium names the region')
}

const miami = buildOffersPage(regions.florida, iso)
assert.match(miami, /lang="en"/)
assert.match(miami, /\$8\.99/)
assert.match(miami, /\$16\.99/)
assert.match(miami, /\$27\.99/)
assert.match(miami, /\$89\/month/)
assert.match(miami, /\$790/)
assert.match(miami, /data-sg-lead/)
assert.match(miami, /2026/)
assert.doesNotMatch(miami, /219/)
assert.doesNotMatch(miami, /Martinique/)

for (const id of ['rivieramaya', 'tulum']) {
  const html = buildOffersPage(regions[id], iso)
  assert.match(html, /lang="es"/, id)
  assert.match(html, /\$8\.99/, id)
  assert.match(html, /data-sg-lead/, id)
  assert.doesNotMatch(html, /Prévisions sargasses Martinique/, id)
  assert.doesNotMatch(html, /219/, id)
}

// Punta Cana : le site est en anglais, sa page /offres/ aussi (Agent D,
// 2026-12-07 — correction de la consigne propriétaire qui la mettait en
// espagnol ; voir offerLang dans scripts/lib/commercial-catalog.cjs).
{
  const html = buildOffersPage(regions.puntacana, iso)
  assert.match(html, /lang="en"/, 'puntacana')
  assert.match(html, /Offers for Punta Cana/, 'puntacana')
  assert.doesNotMatch(html, /Ofertas para Punta Cana|Elegir este pase/, 'puntacana')
  assert.match(html, /\$8\.99/, 'puntacana')
  assert.match(html, /data-sg-lead/, 'puntacana')
  assert.doesNotMatch(html, /Prévisions sargasses Martinique/, 'puntacana')
  assert.doesNotMatch(html, /219/, 'puntacana')
}

const home = injectFirstPaint('<div id="root"><div id="sg-boot"></div><noscript><h1>old</h1></noscript></div>', regions.florida, iso)
assert.match(home, /id="sg-first"/)
assert.match(home, /Latest satellite observation/)
assert.match(home, /href="\/offres\/#pro"/)
assert.match(home, /pass=p30/)
assert.match(home, /<h1>old<\/h1>/)

// Caisse Mollie : aucune page /offres/ générée n'expose un Payment Link Stripe
// (CTA B2C comme Pro) ; chaque CTA porte le plan et la devise, le prix restant
// résolu côté serveur par PASS_PRICES / B2B_PLANS.
// ⚠️ 2026-12-23 (decision fondateur « unifie ») : les CTA B2C ne vont PLUS
// directement a la caisse (/api/mollie-pay?plan=...) : parcours unique
// /premium/ (recap + email + Mollie). Test de NON-DECLENCHEMENT : aucun lien
// paiement direct pour les passes B2C. Les CTA Pro (B2B) restent inchanges.
for (const id of ['gp', 'florida', 'rivieramaya', 'tulum', 'puntacana']) {
  const html = buildOffersPage(regions[id], iso)
  const cur = regions[id].currency === 'USD' ? 'usd' : 'eur'
  assert.doesNotMatch(html, /buy\.stripe\.com/, id + ' offres : aucun Payment Link Stripe')
  for (const pass of ['trip7', 'p30', 'season']) {
    assert.ok(!html.includes(`/api/mollie-pay?plan=${pass}`),
      id + ' offres : le CTA ' + pass + ' ne doit PAS ouvrir la caisse directement (parcours unique /premium/)')
  }
  assert.match(html, /href="\/premium\/"/, id + ' offres : le parcours unique /premium/ est present')
  assert.ok(html.includes(`/api/mollie-pay?plan=pro_monthly${cur === 'usd' ? '_usd' : ''}`), id + ' offres : CTA Pro mensuel via Mollie')
  assert.ok(html.includes(`/api/mollie-pay?plan=pro_annual${cur === 'usd' ? '_usd' : ''}`), id + ' offres : CTA Pro annuel via Mollie')
}

const off = buildOffersPage(regions.florida, iso)
assert.doesNotMatch(off, /rel="sponsored"/)

const pricing = ['public/pro/pricing/index.html', 'public/pro/en/pricing/index.html', 'public/pro/es/pricing/index.html']
for (const rel of pricing) {
  const html = fs.readFileSync(path.join(root, rel), 'utf8')
  assert.doesNotMatch(html, /buy\.stripe\.com/, rel + ' : aucun Payment Link Stripe')
  assert.match(html, /\/api\/mollie-pay\?plan=pro_monthly(_usd)?/, rel + ' : CTA Pro mensuel via Mollie')
  assert.match(html, /\/api\/mollie-pay\?plan=pro_annual(_usd)?/, rel + ' : CTA Pro annuel via Mollie')
  assert.doesNotMatch(html, /219/, rel)
  assert.doesNotMatch(html, /2 mois offerts|two months free|dos meses gratis/i, rel)
}

console.log('PASS commercial offers pages')
