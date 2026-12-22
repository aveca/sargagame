#!/usr/bin/env node
'use strict'

/**
 * premium-page-cta-visible-compare-faq.test.cjs
 *
 * DÉFAUTS MESURÉS LIVE 2026-12-22 (getComputedStyle, /premium/ Martinique) :
 *   1. les 2 boutons pass non présélectionnés avaient un fond TRANSPARENT
 *      (rgba(0,0,0,0)) : le reset `.oi button:not(.oi-btn)` du design system
 *      (spécificité 0,2,1) écrasait `button.buy` (0,1,1) — ils ne
 *      ressemblaient pas à des boutons ;
 *   2. aucun prix dans le premier écran mobile 390 px (premier prix y=891
 *      pour un viewport de 844, sticky email+Payer par-dessus la preuve) ;
 *   3. le lien « page fiabilité » mesurait 39 px de haut (< 44 px) ;
 *   4. aucun comparatif gratuit/pass/Pro ni réponse aux objections
 *      (abonnement ? accès quand ?) sur la page d'achat.
 *
 * CONTRAT VERROUILLÉ ICI (présentation seulement, aucun prix/caisse touché) :
 *   - `.oi button.buy` porte fond + bordure explicites, hover et focus-visible ;
 *   - CTA hero ancré #offers avec prix d'entrée, avant le bloc inclus ;
 *   - comparatif gratuit/pass/Pro et FAQ objections après la caisse,
 *     lignes auditées TASK-P1-014, dans la langue servie ;
 *   - catalogue EUR/USD et payload create_payment inchangés.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage, OFFERS, USD_OFFERS } = require('../../scripts/lib/premium-page.cjs')
const { offerLang } = require('../../scripts/lib/commercial-catalog.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const loadRegion = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))

const EXPECT = {
  fr: { hero: 'Voir les passes — dès', cmp: 'Gratuit, pass ou Pro ?', faq: 'Questions avant de payer', sub: "C'est un abonnement ?" },
  en: { hero: 'See the passes — from', cmp: 'Free, pass or Pro?', faq: 'Questions before you pay', sub: 'Is this a subscription?' },
  es: { hero: 'Ver los pases — desde', cmp: '¿Gratis, pase o Pro?', faq: 'Preguntas antes de pagar', sub: '¿Es una suscripción?' },
}

for (const id of ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']) {
  const region = loadRegion(id)
  const lang = offerLang(region)
  const html = buildPage(Object.assign({}, region, { primaryLang: lang }), { trackRecord: null })
  const exp = EXPECT[lang]
  assert.ok(exp, id + ' : langue servie connue (' + lang + ')')

  // 1. Boutons pass visibles comme des boutons (spécificité qui gagne).
  assert.match(html, /\.oi button\.buy\{[^}]*background:var\(--oi-surface\)/, id + ' : fond explicite des boutons pass')
  assert.match(html, /\.oi button\.buy\{[^}]*border:2px solid var\(--oi-action\)/, id + ' : bordure explicite des boutons pass')
  assert.match(html, /\.oi button\.buy:hover\{/, id + ' : hover des boutons pass')
  assert.match(html, /\.oi button\.buy:focus-visible\{[^}]*outline:3px/, id + ' : focus visible des boutons pass')

  // 2. Offre évidente dès le premier écran : CTA hero prix d'entrée -> #offers,
  //    avant le bloc inclus et avant la grille.
  assert.ok(html.includes('class="hero-cta" href="#offers"'), id + ' : CTA hero ancré sur les offres')
  assert.ok(html.includes(exp.hero), id + ' : prix d’entrée dans le CTA hero [' + lang + ']')
  assert.ok(html.indexOf('class="hero-cta"') < html.indexOf('<section class="incl"'), id + ' : CTA hero avant le bloc inclus')

  // 3. Comparatif + objections après la caisse, avant le pont Pro.
  assert.ok(html.includes(exp.cmp), id + ' : comparatif gratuit/pass/Pro [' + lang + ']')
  assert.ok(html.includes(exp.faq), id + ' : FAQ objections [' + lang + ']')
  assert.ok(html.includes(exp.sub), id + ' : objection abonnement levée [' + lang + ']')
  assert.ok(html.indexOf('id="payForm"') < html.indexOf('class="cmp"'), id + ' : comparatif après la caisse')
  assert.ok(html.indexOf('class="faq"') < html.indexOf('id="proBridge"'), id + ' : FAQ avant le pont Pro')
  assert.equal((html.match(/<details class="faq-item">/g) || []).length, 4, id + ' : 4 objections')
  assert.match(html, /\.faq-item summary\{[^}]*min-height:48px/, id + ' : cibles FAQ >= 44 px')
  assert.match(html, /\.proof a\{[^}]*min-height:44px/, id + ' : lien fiabilité >= 44 px')

  // 4. Aucun prix ni caisse touché.
  assert.ok(html.includes("fetch('/api/mollie.php'"), id + ' : la caisse reste /api/mollie.php')
  assert.ok(html.includes("action: 'create_payment'"), id + ' : action create_payment inchangée')
}
assert.deepEqual(OFFERS.map((o) => [o.pass, o.cents]), [['trip7', 799], ['p30', 1499], ['season', 2499]])
assert.deepEqual(USD_OFFERS.map((o) => [o.pass, o.cents]), [['trip7', 899], ['p30', 1699], ['season', 2799]])
console.log('OK : CTA pass visibles, hero prix d’entrée, comparatif + FAQ sur les 6 régions')
