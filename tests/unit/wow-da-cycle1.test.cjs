#!/usr/bin/env node
// WOW-DA cycle 1 (2026-12-20) — garde-fous audit avant/après :
//  - Clarity (replay) uniquement après consentement accepté (index + template GP)
//  - GA boot 1re interaction / timer 6 s (hors TBT du 1er écran ; rIC interdit :
//    il part dès le premier idle ~0,6-2 s, son timeout n'est pas un délai)
//  - anti-doublon offre périmée : hero ouvert => carte map supprimée
//  - nom de plage hero jamais tronqué à 390 px (wrap mobile)
'use strict'
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8')
let fail = 0
const check = (c, l) => { if (c) console.log(`OK  ${l}`); else { console.error(`FAIL ${l}`); fail++ } }

for (const f of ['index.html', 'scripts/prepare-ftp.cjs']) {
  const s = read(f)
  check(s.includes('window.__sgBootClarity=function()'), `${f}: boot Clarity exposé`)
  check(s.includes("localStorage.getItem('sg_cookie_consent')==='accepted'"), `${f}: Clarity gaté au consentement`)
  check(!/requestIdleCallback\((boot|_bootOnce)/.test(s), `${f}: pas de boot analytics en requestIdleCallback (premier idle != délai)`)
  check(s.includes('setTimeout(_bootOnce,6000)'), `${f}: GA timer 6 s`)
  check(s.includes("['pointerdown','keydown','touchstart']"), `${f}: GA 1re interaction inchangée`)
}
const prod = read('src/Sargasses_PROD.jsx')
check(prod.includes('staleOfferSuppressed={_homeMsgs.hero||showHero||'), 'anti-doublon stale hero/map')
check(prod.includes('window.__sgBootClarity)window.__sgBootClarity()'), 'accept cookies démarre Clarity')
const hero = read('src/HomeHeroV2.jsx')
check(hero.includes('.hh-now-name{flex:1 1 100%;order:-1}'), 'nom de plage pleine ligne mobile')
const wmv = read('src/WorldMapView.jsx')
check(wmv.includes('if(tms-lastPaint<50) return'), 'dérive carte throttlée 20 fps')
process.exit(fail ? 1 : 0)
