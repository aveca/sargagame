#!/usr/bin/env node
'use strict'
// Revue interface 2026-12-22 (front /pro/ + /veille/ + partage daté).
// Défauts prouvés live (Playwright desktop + mobile 390, 6 domaines) :
// - /veille/ : aucun og:/twitter: (aperçu de partage nu), aucun partage,
//   rituel contradictoire (promesse « chaque matin » vs succès
//   « Dans 3 jours » puis « Chaque semaine »), lien carte 16 px.
// - /pro/ FR/EN/ES : widget « conditions en direct / live-conditions /
//   en directo » alors que l'observation est datée (12-36 h), emoji 🦨
//   sur la carte hôtels EN/ES, liens palmarès/guides/footer 14-19 px.
// Verrous : partage toujours daté, honnêteté datée, cibles >= 44 px.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { renderVeillePage } = require('../../scripts/lib/veille-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
let n = 0
function t(cond, label) { n++; assert.ok(cond, label); console.log('OK  ' + label) }

const veille = read('public/veille/index.html')
t(veille.includes('property="og:title"') && veille.includes('property="og:image"')
  && veille.includes('name="twitter:card"'), '/veille/ : aperçu de partage og/twitter présent')
t(veille.includes('id="share"') && veille.includes('sg_veille_share')
  && veille.includes('Partagé le ') && veille.includes('utm_source=veille_share'),
  '/veille/ : partage daté du jour (texte + utm)')
t(!veille.includes('Dans 3 jours') && !veille.includes('>Chaque semaine</div>')
  && veille.includes('À la prochaine mesure') && veille.includes('Quand ça bascule'),
  '/veille/ : rituel prochaine mesure cohérent avec la promesse')
t(veille.includes('.alt a{') && veille.includes('min-height:44px'),
  '/veille/ : cible lien carte >= 44 px')

for (const [lang, region, share] of [['en', 'florida', 'Share the watch'], ['es', 'tulum', 'Compartir la vigilancia']]) {
  const html = renderVeillePage(veille, lang, region)
  t(html.includes(share) && html.includes('property="og:title"')
    && !html.includes('Partager la veille') && !html.includes('À la prochaine mesure'),
    '/veille/ ' + lang + ' : partage + og localisés, aucun libellé FR')
}

const proFr = read('public/pro/index.html')
const proEn = read('public/pro/en/index.html')
const proEs = read('public/pro/es/index.html')
t(!proFr.includes('conditions en direct') && proFr.includes('conditions datées'),
  '/pro/ FR : widget conditions datées, jamais « en direct »')
t(!proEn.includes('live-conditions') && proEn.includes('dated-conditions'),
  '/pro/ EN : dated-conditions badge, jamais live')
t(!proEs.includes('condiciones en directo') && proEs.includes('condiciones fechadas'),
  '/pro/ ES : condiciones fechadas, nunca en directo')
t(!proEn.includes('🦨') && !proEs.includes('🦨') && proEn.includes('🏨') && proEs.includes('🏨'),
  '/pro/ EN/ES : carte hôtels 🏨 (pas 🦨)')
for (const [name, html] of [['FR', proFr], ['EN', proEn], ['ES', proEs]]) {
  t(html.includes('.proofline a{') && html.includes('section ul a{display:inline-flex;align-items:center;min-height:44px}')
    && html.includes('footer a{') && (html.match(/min-height:44px/g) || []).length >= 4,
    '/pro/ ' + name + ' : cibles palmarès/guides/footer >= 44 px')
}
console.log(n + ' assertions OK')
