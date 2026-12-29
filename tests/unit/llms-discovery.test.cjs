'use strict'

// tests/unit/llms-discovery.test.cjs
//
// Découverte IA/SEO : public/llms.txt est le seul fichier servi à la racine
// des 6 domaines régionaux pour les assistants et moteurs qui lisent le
// format llms.txt. Baseline mesurée le 2026-12-22 (sonde HTTP) : /llms.txt
// répondait 404 sur les 6 domaines Sargasses (200 sur bot-wow.com).
// public/ est copié dans dist/ par Vite, puis copyRecursive de
// scripts/prepare-ftp.cjs livre dist/ à chaque région : ce test verrouille
// (1) le contenu honnête du fichier, (2) l'absence d'exclusion qui le
// retirerait d'une région ou des assets Workers.

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const llms = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8')

// Format llms.txt : un H1, puis un résumé en blockquote.
assert.match(llms, /^# .+\n\n> /m, 'llms.txt must start with an H1 followed by a blockquote summary')

// Les 6 domaines régionaux, chacun lié — jamais sargagame.com.
const DOMAINS = [
  'sargasses-martinique.com',
  'sargasses-guadeloupe.com',
  'sargassumpuntacana.com',
  'sargassummiami.com',
  'sargassumcancun.com',
  'sargazotulum.com',
]
for (const domain of DOMAINS) {
  assert.ok(llms.includes(`https://${domain}/`), `llms.txt must link https://${domain}/`)
}
assert.ok(!llms.includes('sargagame.com'), 'llms.txt must never point to sargagame.com')

// Honnêteté datée : verdict daté, âge réel, suspension au-delà de 36 h,
// jamais présenté comme du direct.
assert.match(llms, /36 h/, 'llms.txt must state the 36 h freshness threshold')
assert.match(llms, /jamais présenté comme du direct/, 'llms.txt must say the verdict is never presented as live (FR)')
assert.match(llms, /never presented as live/, 'llms.txt must say the verdict is never presented as live (EN)')
assert.match(llms, /Copernicus/, 'llms.txt must name the Copernicus observation source')

// Aucun prix figé dans ce fichier : le catalogue de chaque site fait foi.
assert.ok(!/\d+[.,]\d{2}\s*(€|\$)/.test(llms), 'llms.txt must not hard-code any price amount')
assert.ok(!/(€|\$)\s*\d/.test(llms), 'llms.txt must not hard-code any price amount')

// Tout en ligne : aucune promesse de rendez-vous ou d'appel.
assert.ok(!/rendez-vous|appelez|call us|book a call/i.test(llms), 'llms.txt must not propose a meeting or a call')

// Le fichier doit réellement partir sur les 6 domaines : ni le skip de
// prepare-ftp.cjs (copie dist/ par région) ni .assetsignore (assets
// Workers) ne doivent l'exclure.
const prepare = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf8')
assert.ok(!prepare.includes("'llms.txt'"), 'prepare-ftp.cjs must not skip llms.txt for any region')
const assetsIgnore = fs.readFileSync(path.join(ROOT, 'public/.assetsignore'), 'utf8')
assert.ok(!/llms/.test(assetsIgnore), '.assetsignore must not exclude llms.txt from Worker assets')


// Pages intent par région (2026-12-23) : chaque domaine expose dans
// llms.txt ses pages « aujourd'hui / sans sargasses / prévisions »,
// exactement les URL de son sitemap live (vérifiées le 2026-12-23).
// Baseline : seules Martinique/Miami/Tulum avaient des pages clés listées,
// aucune page intent pour Guadeloupe, Punta Cana ni Cancún.
const INTENT_PAGES = [
  'https://sargasses-martinique.com/sargasses-aujourdhui/',
  'https://sargasses-martinique.com/plages-sans-sargasses/',
  'https://sargasses-martinique.com/meilleures-plages-martinique-sargasses/',
  'https://sargasses-guadeloupe.com/sargasses-aujourdhui/',
  'https://sargasses-guadeloupe.com/plages-sans-sargasses/',
  'https://sargasses-guadeloupe.com/meilleures-plages-guadeloupe-sargasses/',
  'https://sargassumpuntacana.com/beaches-without-sargassum-today/',
  'https://sargassumpuntacana.com/best-beaches-no-sargassum-punta-cana/',
  'https://sargassumpuntacana.com/sargassum-forecast/',
  'https://sargassummiami.com/beaches-without-sargassum-today/',
  'https://sargassummiami.com/best-beaches-no-sargassum-florida/',
  'https://sargassummiami.com/sargassum-forecast/',
  'https://sargassumcancun.com/playas-sin-sargazo-hoy/',
  'https://sargassumcancun.com/mejores-playas-sin-sargazo-rivieramaya/',
  'https://sargassumcancun.com/pronostico-sargazo/',
  'https://sargazotulum.com/playas-sin-sargazo-hoy-tulum/',
  'https://sargazotulum.com/mejores-playas-sin-sargazo-tulum/',
  'https://sargazotulum.com/pronostico-sargazo-tulum/',
]
for (const url of INTENT_PAGES) {
  assert.ok(llms.includes(`(${url})`), `llms.txt must link intent page ${url}`)
}
// La section intent répète l'honnêteté datée dans les 3 langues.
assert.match(llms, /suspension au-delà de 36 h/, 'intent section must state 36 h suspension (FR)')
assert.match(llms, /suspended beyond 36 h/, 'intent section must state 36 h suspension (EN)')
assert.match(llms, /suspendido pasadas 36 h/, 'intent section must state 36 h suspension (ES)')


// Pages commerciales canoniques par domaine (2026-12-23, lisibilite agents) :
// chaque domaine expose offres/pro/faq dans llms.txt, et les offres pointent
// la page canonique /offres/ (prix + JSON-LD), jamais les stubs d'alias
// /offers/ (Miami, 459 o) ni /ofertas/ (Tulum, 469 o) sans prix ni JSON-LD.
// Baseline live 2026-12-23 : Guadeloupe, Punta Cana et Cancun n'avaient
// aucune page offres/pro/faq listee ; Miami/Tulum pointaient les stubs.
for (const domain of DOMAINS) {
  for (const page of ['offres', 'pro', 'faq']) {
    assert.ok(llms.includes(`(https://${domain}/${page}/)`),
      `llms.txt must link canonical https://${domain}/${page}/`)
  }
}
assert.ok(!llms.includes('sargassummiami.com/offers/'), 'llms.txt must not link the Miami /offers/ stub')
assert.ok(!llms.includes('sargazotulum.com/ofertas/'), 'llms.txt must not link the Tulum /ofertas/ stub')

// Parité de la liste régionale (2026-12-29) : la première section doit
// exposer offres + Pro pour les 6 domaines, dans la langue du domaine.
// Baseline live : Martinique et Tulum n'y avaient que la home, et Cancún
// y était libellé en français — un assistant lisant le haut du fichier
// pouvait conclure à tort qu'il n'y a pas d'offre pass/Pro là-bas.
const regionalSection = llms.split('## Pages clés')[0]
for (const domain of DOMAINS) {
  for (const page of ['offres', 'pro']) {
    assert.ok(regionalSection.includes(`(https://${domain}/${page}/)`),
      `llms.txt regional section must link https://${domain}/${page}/`)
  }
}
assert.ok(!regionalSection.includes('[Offres Cancún]'),
  'llms.txt regional section must label Cancún offers in Spanish')
assert.ok(!llms.includes('[Passes and offers Martinique]'),
  'llms.txt must label Martinique offers in French')

console.log('llms-discovery: OK (6 domaines, 18 pages intent, offres/pro/faq canoniques 6/6, honnêteté 36 h, aucun prix figé, aucune exclusion de copie)')
