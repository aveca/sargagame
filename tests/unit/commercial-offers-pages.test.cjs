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
// Perimetre honnete 2026-12-28 : la seule mention Martinique permise sur
// Miami est le perimetre valide du recap Pro, jamais une copie MQ.
assert.match(miami, /Reliability validated in Martinique/)
assert.doesNotMatch(miami, /Prévisions sargasses Martinique|Martinique beaches/)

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
  // Pro honnete 2026-12-28 : /offres/ ne mene plus directement a la caisse
  // (double Mollie sans recap) ; recap + perimetre, puis /pro/pricing/.
  assert.ok(!html.includes('/api/mollie-pay?plan=pro_'), id + ' offres : aucun lien Mollie Pro direct sans recap')
  assert.match(html, /\/pro\/(en\/|es\/)?pricing\/#plan-pro/, id + ' offres : CTA Pro unique vers le recap pricing')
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


// JSON-LD /offres/ machine-readable (2026-12-23, lisibilite agents) :
// passes = paiement unique avec duree d acces eligibleDuration, aucun
// billingDuration ; Pro = abonnement mensuel ET annuel avec
// billingDuration P1M/P1Y. Baseline live : Pro n'emettait que le mensuel
// sans periode (lu comme prix unique par un agent), annuel absent.
// Montants = catalogue commercial, inchanges (EUR 7.99/14.99/24.99,
// Pro 79/690 ; USD 8.99/16.99/27.99, Pro 89/790).
{
  const { B2C, PRO } = require('../../scripts/lib/commercial-catalog.cjs')
  const cases = [
    { region: regions.gp, cur: 'eur', currency: 'EUR' },
    { region: regions.florida, cur: 'usd', currency: 'USD' },
  ]
  for (const { region, cur, currency } of cases) {
    const html = buildOffersPage(region, iso)
    const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
    assert.ok(m, region.id + ' offres : JSON-LD present')
    const ld = JSON.parse(m[1])
    assert.equal(ld['@type'], 'ItemList', region.id)
    const items = ld.itemListElement.map((e) => e.item)
    assert.equal(items.length, 4, region.id + ' : 3 passes + Pro')
    B2C[cur].forEach((pass, i) => {
      const offer = items[i].offers
      assert.equal(offer.priceCurrency, currency, region.id + ' ' + pass.pass)
      assert.equal(offer.price, pass.price.replace(/[^\d.,]/g, '').replace(',', '.'), region.id + ' ' + pass.pass)
      assert.equal(offer.eligibleDuration.value, pass.days, region.id + ' ' + pass.pass + ' duree')
      assert.equal(offer.eligibleDuration.unitCode, 'DAY')
      assert.ok(!offer.priceSpecification, region.id + ' ' + pass.pass + ' : paiement unique, pas de billingDuration')
    })
    const proOffers = items[3].offers
    assert.ok(Array.isArray(proOffers) && proOffers.length === 2, region.id + ' Pro : mensuel + annuel')
    assert.equal(proOffers[0].price, String(PRO[cur].monthAmount), region.id + ' Pro mensuel')
    assert.equal(proOffers[0].priceSpecification.billingDuration, 'P1M', region.id + ' Pro mensuel periode')
    assert.equal(proOffers[1].price, String(PRO[cur].yearAmount), region.id + ' Pro annuel')
    assert.equal(proOffers[1].priceSpecification.billingDuration, 'P1Y', region.id + ' Pro annuel periode')
    for (const o of proOffers) assert.equal(o.priceCurrency, currency, region.id + ' Pro devise')
  }
}

console.log('PASS commercial offers pages')
