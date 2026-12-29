'use strict'
/**
 * SEO/FAQ/confiance honnête (2026-12-28) — verrouille la purge :
 *  - /faq/ Guadeloupe a son article + son schéma propres (avant : copie
 *    Martinique Arlet/Dufour/Pelée + lien MQ, article ET JSON-LD) ;
 *  - FAQ FR (MQ et GP) affiche prix + CTA /offres/ (avant : aucun prix) ;
 *  - plus d'allégation « temps réel / toutes les 3 h / Sentinel-MODIS
 *    direct / préavis 24-48 h » dans le bloc SEO FR généré : contrat
 *    daté, cadence quotidienne, suspension ≥ 36 h ;
 *  - plus de fiabilité figée incompatible (76-79 % MQ, 80 % GP, fallback
 *    77/79/76) : seul le registre daté /fiabilite/ publie un taux ;
 *  - seuils AFAI par plage uniques 0,15 / 0,40 (avant : 0,3/0,65 et
 *    brut capteur 0,001/0,003 présentés comme verdict plage).
 */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf-8')
const prepare = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf-8')

// Bloc SEO FR généré : pages + editorialContent + editorialContentGP + faqSchemas
const seoStart = vite.indexOf("const pages = [")
const seoEnd = vite.indexOf('// Per-island slug allowlists')
assert.ok(seoStart > 0 && seoEnd > seoStart, 'bloc SEO FR localisé')
const seo = vite.slice(seoStart, seoEnd)

for (const banned of [/temps réel/i, /toutes les 3 ?h/i, /préavis fiable de 24 à 48/i,
  /Sentinel-3 OLCI, MODIS/i, /76\s?% à 79|76 % et 79/i, /80% à J\+1/i, /55-60%/,
  /plusieurs fois par jour/i, /En dessous de 0,3 la plage/i, /0,001 = ocean propre/i]) {
  assert.doesNotMatch(seo, banned, `allégation purgée du SEO FR : ${banned}`)
}
assert.match(seo, /suspendu au-delà de 36 h/, 'contrat suspension 36 h présent')
assert.match(seo, /NOAA\/AOML ERDDAP/, 'source AFAI réelle nommée')
assert.match(seo, /0,15[^<]{0,40}0,40|0\.15[^<]{0,40}0\.40/, 'seuils AFAI uniques 0,15/0,40')

// FAQ Guadeloupe dédiée : article GP + schéma GP, sans plages MQ
const gpFaq = seo.slice(seo.indexOf("'faq': `<article><h1>FAQ Sargasses Guadeloupe"))
assert.ok(gpFaq.length > 500, 'article FAQ Guadeloupe présent')
const gpArticle = gpFaq.slice(0, gpFaq.indexOf('</article>'))
for (const mq of [/Arlet/, /Anse Dufour/, /Pelée/, /meilleures-plages-martinique/]) {
  assert.doesNotMatch(gpArticle, mq, `FAQ GP sans copie Martinique : ${mq}`)
}
assert.match(gpArticle, /Malendure/, 'FAQ GP cite Basse-Terre')
assert.match(gpArticle, /meilleures-plages-guadeloupe-sargasses/, 'FAQ GP lien GP')
assert.match(vite, /const faqSchemasGP/, 'schéma FAQ GP défini')
assert.match(vite, /faqSchemasGP\[p\]/, 'schéma GP branché dans le miroir GP')

// Prix + CTA dans les deux FAQ FR (prix catalogue inchangés)
for (const utm of ['faq_mq', 'faq_gp']) {
  assert.match(seo, new RegExp(`/offres/\\?utm_source=${utm}`), `CTA offres ${utm}`)
}
assert.ok((seo.match(/7 jours 7,99/g) || []).length >= 2, 'prix 7,99 € dans FAQ MQ et GP')
assert.match(seo, /30 jours 14,99/, 'prix 14,99 € présent')
assert.match(seo, /210 jours 24,99/, 'prix 24,99 € présent')

// Fiabilité : plus de fallback inventé, plus de 80 % prepare-ftp
assert.doesNotMatch(vite, /overall: 77, calm: 79, peak: 76/, 'fallback fiabilité inventé retiré')
assert.match(vite, /overall: null, calm: null, peak: null/, 'fallback fiabilité = null (rien affiché)')
assert.doesNotMatch(prepare, /Fiabilité : 80%/, '80 % GP retiré de prepare-ftp')
assert.doesNotMatch(prepare, /Sentinel-3 OLCI/, 'source Sentinel retirée de prepare-ftp')

// App FR/EN/ES : cadences inventées purgées
for (const f of ['src/Sargasses_PROD.jsx', 'src/StoryScenes.jsx', 'src/PremiumModal.jsx', 'src/SargaChat.jsx', 'src/EngagementOverlays.jsx']) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf-8')
  assert.doesNotMatch(src, /toutes les 3 ?h|every 3 hours|cada 3 horas|4 analyses satellite|4 satellite updates|4 satellite passes|Sentinel\/MODIS|MODIS NASA/i, `${f} sans cadence/source inventée`)
}

console.log('OK — SEO/FAQ/confiance honnête : FAQ GP propre, prix CTA, purge temps réel/3h/Sentinel-MODIS/préavis, fiabilité datée, seuils AFAI uniques')
