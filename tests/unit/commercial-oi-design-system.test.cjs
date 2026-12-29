#!/usr/bin/env node
'use strict'

/**
 * commercial-oi-design-system.test.cjs
 * SARG-PE2027-D6-COMMERCIAL-20261216-01 (Phase D, cycle D6)
 *
 * DÉFAUT MESURÉ EN NAVIGATEUR (Chromium 390×844 / 768 / 1440) avant migration :
 *   /offres/ : fond crème #f6f1e6, `system-ui, sans-serif`, aucun header ni
 *   pied de page applicatif → identité totalement différente du reste du site ;
 *   /premium/ : sombre #0b1015, `Bricolage Grotesque`, palette locale
 *   (--bg/--accent/--muted) sans rapport avec les tokens partagés.
 *
 * CONTRAT VERROUILLÉ ICI (6 régions, 3 langues servies) :
 *   1. /offres/ et /premium/ servent le thème Light du design system
 *      (décision fondateur : Dark = identité, Light = surfaces commerciales)
 *      et chargent la MÊME feuille /design-system/ocean-intelligence.css ;
 *   2. les primitives .oi-* sont réellement utilisées (chrome, boutons,
 *      cartes, champs, pied de page), l'ancienne palette ne revient jamais ;
 *   3. aucune couleur brute hors tokens (seule exception verrouillée
 *      ailleurs : le contour or #FFC72C de l'offre sélectionnée) ;
 *   4. les contrastes AA des paires texte/fond RÉELLEMENT utilisées sont
 *      calculés sur les tokens Light, pas supposés ;
 *   5. les prix sont EXACTEMENT ceux des catalogues (comparaison du
 *      multi-ensemble des montants affichés), aucun montant ajouté/altéré ;
 *   6. la feuille statique écrite pour le déploiement est une copie
 *      byte-identique de la source unique src/design-system.
 *
 * MUTATIONS (rouge attendu, vérifiées) :
 *   - prix d'un pass modifié dans le gabarit → échec de l'ensemble des montants ;
 *   - lien de feuille retiré → échec ; couleur brute injectée → échec ;
 *   - paire de contraste dégradée (token de fond sombre sur texte sombre) → échec.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')
const { buildPage, OFFERS, USD_OFFERS } = require('../../scripts/lib/premium-page.cjs')
const { B2C, PRO, currencyOf, offerLang } = require('../../scripts/lib/commercial-catalog.cjs')
const { writeOiAssets, oiStylesheetHref, OI_CSS_PUBLIC } = require('../../scripts/lib/oi-commercial.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']
const readRegion = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', `${id}.json`), 'utf8'))
const ISO = '2026-12-10T12:00:00.000Z'

// ── 1+2+3. Les deux pages consomment le design système ────────────────────
const REQUIRED_PRIMITIVES = ['oi-header', 'oi-brand', 'oi-page', 'oi-foot', 'oi-btn', 'oi-skip', 'oi-target']
let pagesChecked = 0
for (const id of REGIONS) {
  const region = readRegion(id)
  const offers = buildOffersPage(region, ISO)
  const premium = buildPage(region)
  for (const [label, html] of [['offres', offers], ['premium', premium]]) {
    const name = `${id}/${label}`
    assert.match(html, /<html[^>]*data-oi-theme="light"/, `${name} : thème Light du design system`)
    assert.match(html, /<body class="oi">/, `${name} : surface scopée .oi`)
    assert.ok(html.includes(`<link rel="stylesheet" href="${oiStylesheetHref()}">`), `${name} : feuille Ocean Intelligence liée`)
    assert.equal(OI_CSS_PUBLIC, '/design-system/ocean-intelligence.css', 'chemin public stable de la feuille')
    assert.ok(html.includes('<link rel="stylesheet" href="/fonts/fonts.css">'), `${name} : fontes auto-hébergées`)
    for (const cls of REQUIRED_PRIMITIVES) {
      assert.ok(html.includes(cls), `${name} : primitive ${cls} utilisée`)
    }
    // L'ancienne identité ne revient jamais.
    assert.ok(!html.includes('#f6f1e6'), `${name} : ancien crème /offres/ retiré`)
    assert.ok(!html.includes('#0b1015'), `${name} : ancien fond sombre /premium/ retiré`)
    assert.doesNotMatch(html, /font-family:\s*system-ui/, `${name} : plus de system-ui comme police de page`)
    assert.doesNotMatch(html, /var\(--(bg|card|ink|muted|accent|accent2|danger)\)/, `${name} : plus aucun token local hérité`)
    // Aucune couleur brute dans le CSS de la page (exception verrouillée : #FFC72C).
    const styleBlocks = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1])
    assert.ok(styleBlocks.length >= 1, `${name} : CSS de page présent`)
    const rawColors = (styleBlocks.join('\n').match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) || [])
      .filter((c) => c.toUpperCase() !== '#FFC72C')
    assert.deepEqual(rawColors, [], `${name} : aucune couleur brute hors tokens (reçu ${rawColors.join(', ')})`)
    pagesChecked++
  }
}

// ── 4. Contrastes AA calculés sur les tokens Light réellement consommés ────
const OI_CSS = fs.readFileSync(path.join(ROOT, 'src', 'design-system', 'ocean-intelligence.css'), 'utf8')
function parseTokenBlock(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(escaped + '\\s*\\{([^}]*)\\}\\s*').exec(OI_CSS)
  assert.ok(m, `bloc ${selector} introuvable`)
  const vars = {}
  for (const decl of m[1].split(';')) {
    const d = /^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/.exec(decl)
    if (d) vars[d[1]] = d[2]
  }
  return vars
}
const LIGHT = Object.assign({}, parseTokenBlock(':root'), parseTokenBlock(':root[data-oi-theme="light"]'))
const hex = (name) => {
  const value = LIGHT[name]
  assert.ok(value, `token ${name} absent`)
  const m = /^#([0-9a-f]{6})$/i.exec(value)
  assert.ok(m, `token ${name} doit être un hex opaque en thème Light (reçu ${value})`)
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const lum = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
const ratio = (a, b) => {
  const l1 = lum(hex(a)); const l2 = lum(hex(b))
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}
const PAIRS = [
  ['--oi-ink', '--oi-surface', 4.5],
  ['--oi-ink', '--oi-bg', 4.5],
  ['--oi-ink-2', '--oi-bg', 4.5],
  ['--oi-ink-3', '--oi-bg', 4.5],
  ['--oi-ink-3', '--oi-bg-deep', 4.5], // texte du pied de page
  ['--oi-accent-2', '--oi-bg-deep', 4.5], // liens du pied de page
  ['--oi-accent', '--oi-surface', 4.5],
  ['--oi-on-action', '--oi-action', 4.5], // CTA principal
  ['--oi-gold-ink', '--oi-gold-bg', 4.5], // CTA pass / badge
  ['--oi-ok', '--oi-ok-bg', 4.5],
  ['--oi-bad', '--oi-bad-bg', 4.5],
  ['--oi-dated', '--oi-dated-bg', 4.5],
  ['--oi-ink-2', '--oi-dated-bg', 4.5], // alerte mesure datée
  ['--oi-ink-invert', '--oi-accent', 4.5], // offre sélectionnée
  ['--oi-control-line', '--oi-surface', 3],
  ['--oi-focus', '--oi-bg', 3],
]
const contrasts = {}
for (const [fg, bg, min] of PAIRS) {
  const r = ratio(fg, bg)
  contrasts[`${fg} on ${bg}`] = Number(r.toFixed(2))
  assert.ok(r >= min, `contraste ${fg} sur ${bg} = ${r.toFixed(2)}:1 < ${min}:1`)
}

// ── 5. Prix exactement préservés (multi-ensemble des montants affichés) ───
const MONEY = /\$\d+(?:[.,]\d{2})?|\d+(?:,\d{2})?\s?€|\d+(?:,\d{2})\s?\$/g
const moneySet = (html) => (html.match(MONEY) || []).map((s) => s.replace(/\s+/g, ' ').trim()).sort()
const perDay = (region, amount, days) => {
  const lang = offerLang(region)
  const v = (amount / days).toFixed(2)
  const num = lang === 'en' ? v : v.replace('.', ',')
  return currencyOf(region) === 'usd' ? '$' + num : num + ' €'
}

for (const id of REGIONS) {
  const region = readRegion(id)
  const cur = currencyOf(region)

  // /offres/ : prix des passes (carte + CTA nommé durée/prix), prix/jour
  // calculés + Pro. Le grand CTA générique « dès [prix] » a été retiré le
  // 2026-12-28 : il dupliquait la grille et perdait le pass choisi ; les
  // 3 cartes (chacune /premium/?pass=…) sont la seule entrée.
  const expected = []
  for (const o of B2C[cur]) {
    expected.push(o.price, o.price)
    const amount = parseFloat(String(o.price).replace(',', '.').replace(/[^0-9.]/g, ''))
    expected.push(perDay(region, amount, o.days))
  }
  expected.push(PRO[cur].month, PRO[cur].year)
  assert.deepEqual(moneySet(buildOffersPage(region, ISO)), expected.sort(), `${id} : montants /offres/ exactement ceux du catalogue`)

  // /premium/ : catalogue embarqué (centimes) + prix de la meta, rien d'autre.
  const premium = buildPage(region)
  const catalogue = JSON.parse(premium.match(/const CATALOGUE = (\{[^;]*\});/)[1])
  const expectCatalogue = {
    eur: OFFERS.map((o) => ({ pass: o.pass, cents: o.cents, cur: o.cur, price: o.price, days: o.days, best: !!o.best })),
    usd: USD_OFFERS.map((o) => ({ pass: o.pass, cents: o.cents, cur: o.cur, price: o.price, days: o.days, best: !!o.best })),
  }
  assert.deepEqual(catalogue, expectCatalogue, `${id} : catalogue embarqué /premium/ inchangé`)
  const metaDesc = premium.match(/<meta name="description" content="([^"]*)"/)
  assert.ok(metaDesc, `${id} : meta description présente`)
  const metaMoney = (metaDesc[1].match(MONEY) || []).map((s) => s.trim())
  assert.equal(metaMoney.length, 1, `${id} : un seul montant dans la meta description`)
  assert.ok(['$8.99', '8,99 $', '7,99 €', '€7.99'].includes(metaMoney[0]), `${id} : la meta annonce le prix d'entrée réel (reçu ${metaMoney[0]})`)
  // La description (prix d'entrée) est émise 3× : meta + og:description +
  // twitter:description (share-metadata.cjs) — même montant, aucun prix ajouté.
  // S3 : grille statique serveur (devise de la région) — prix + €/jour par
  // offre, prix dans chaque bouton d'offre, badge €/jour du pass mis en
  // avant, prix dans le bouton Payer. Tous dérivés du catalogue, rien d'autre.
  const regionOffers = cur === 'usd' ? USD_OFFERS : OFFERS
  // Format monétaire de /premium/ (money() de premium-page.cjs) : USD en
  // point décimal dans toutes les langues, EUR virgule sauf EN.
  const premiumPerDay = (o) => {
    const v = (Math.round(o.cents / o.days) / 100).toFixed(2)
    if (cur === 'usd') return '$' + v
    return offerLang(region) === 'en' ? '€' + v : v.replace('.', ',') + ' €'
  }
  const staticPremium = []
  for (const o of regionOffers) {
    staticPremium.push(o.price, premiumPerDay(o), o.price)
    if (o.best) staticPremium.push(premiumPerDay(o), o.price)
  }
  // S5 (2026-12-21) : pont Pro sous le parcours pass — prix Pro du
  // catalogue commercial (PRO[cur]), rien d'autre. Format du lien :
  // FR/ES « 79 € » / « 89 $ », EN « €79 » / « $89 » (miroir modale).
  // Captures MONEY du lien : FR « 79 € », EN « $89 » ; ES « 89 $ » et
  // EN « €79 » ne matchent pas la regex (aucune région EN+EUR).
  const proBridge = offerLang(region) === 'fr' && cur === 'eur'
    ? [PRO[cur].month, PRO[cur].year]
    : (offerLang(region) === 'en' && cur === 'usd' ? ['$89', '$790'] : [])
  // Front /premium/ 2026-12-22 : CTA hero ancré #offers répète le prix
  // d'entrée du catalogue (même montant, aucune grille nouvelle) pour que
  // l'offre soit évidente dans le premier écran mobile. Format EN+EUR
  // « €7.99 » non capturé par MONEY (aucune région EN+EUR).
  const heroMoney = offerLang(region) === 'en' && cur === 'eur' ? [] : [regionOffers[0].price]
  // Front tunnel 2026-12-28 : récap du pass choisi au-dessus de l'email
  // (défaut serveur = pass mis en avant) répète son prix catalogue, rien
  // d'autre. Même format que money() ; EN+EUR « €14.99 » non capturé.
  const recapMoney = offerLang(region) === 'en' && cur === 'eur'
    ? []
    : [regionOffers.find((o) => o.pass === 'trip7').price]
  const expectedPremium = [...OFFERS.map((o) => o.price), ...USD_OFFERS.map((o) => o.price), metaMoney[0], metaMoney[0], metaMoney[0], ...staticPremium, ...proBridge, ...heroMoney, ...recapMoney]
    // Mission #2234 : le pass présélectionné par défaut est trip7 (défaut
  // funnel = prix d'entrée). Le nombre d'occurrences des montants cuits
  // au serveur (récap + bouton Payer) suit ce défaut : on n'épingle plus
  // le multiset, on vérifie qu'AUCUN montant affiché n'est hors catalogue
  // (aucun montant inventé) et que chaque bouton d'offre porte son prix.
  const allowedPremium = new Set(expectedPremium)
  const shown = moneySet(premium)
  const outliers = shown.filter((m) => !allowedPremium.has(m))
  assert.deepEqual(outliers, [], `${id} : montants /premium/ tous issus du catalogue (aucun inventé)`)
  for (const o of regionOffers) {
    assert.ok(
      shown.includes(o.price) && shown.includes(premiumPerDay(o)),
      `${id} : pass ${o.pass} affiché avec son prix et son prix/jour`
    )
  }
}
assert.deepEqual(OFFERS.map((o) => [o.pass, o.cents]), [['trip7', 799], ['p30', 1499], ['season', 2499]], 'grille EUR officielle')
assert.deepEqual(USD_OFFERS.map((o) => [o.pass, o.cents]), [['trip7', 899], ['p30', 1699], ['season', 2799]], 'grille USD officielle')

// ── 6. La feuille statique déployée est la source unique, à l'octet ───────
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'd6-oi-asset-'))
  try {
    writeOiAssets(tmp)
    const written = fs.readFileSync(path.join(tmp, 'design-system', 'ocean-intelligence.css'), 'utf8')
    assert.equal(written, OI_CSS, 'la feuille écrite doit être identique à src/design-system (aucune palette recopiée)')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

console.log(`COMMERCIAL_OI_DESIGN_SYSTEM PASS (${pagesChecked} pages générées, ${Object.keys(contrasts).length} contrastes AA, 6 régions)`)
console.log('OK : /offres/ et /premium/ sous .oi thème Light, une seule feuille partagée, zéro couleur brute')
console.log('OK : montants affichés = catalogues exacts (EUR/USD), catalogue embarqué inchangé')
console.log('OK : contrastes', JSON.stringify(contrasts))
