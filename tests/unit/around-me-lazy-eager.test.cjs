'use strict'
// SARG-PERF-EAGER-20261216-01 — AroundMe ne doit plus être dans le bundle EAGER.
// Le panneau n'est monté qu'avec ?world_around_me=1 (off par défaut, cf.
// useAroundMe.js) : son code (AroundMeController + useAroundMe + SortPanel,
// ~6 Ko gzip) n'a aucune raison d'être téléchargé au first paint. Verrou :
//  - aucun import STATIQUE de ./world/AroundMeController (sinon retour eager) ;
//  - import lazy via lazyWithRetry ;
//  - montage gardé par le flag, avec un Suspense LOCAL (fallback null) pour ne
//    jamais suspendre la carte du first paint ;
//  - même sémantique de flag que useAroundMe (URLSearchParams.get === "1").
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const app = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
const hook = fs.readFileSync(path.join(ROOT, 'src/world/useAroundMe.js'), 'utf8')

assert.ok(
  !/import\s*\{\s*AroundMeController\s*\}\s*from\s*["']\.\/world\/AroundMeController["']/.test(app),
  'AroundMeController ré-importé statiquement : retour dans le bundle eager'
)

const lazyDecl = app.match(/const LazyAroundMeController=lazyWithRetry\(\(\)=>import\("\.\/world\/AroundMeController"\)/)
assert.ok(lazyDecl, 'AroundMeController doit être chargé en lazy via lazyWithRetry')

const gateIdx = app.indexOf('const AROUND_ME_ON=')
assert.ok(gateIdx > 0, 'gate AROUND_ME_ON absent')
const gate = app.slice(gateIdx, gateIdx + 200)
assert.ok(
  gate.includes('new URLSearchParams(window.location.search).get("world_around_me")==="1"'),
  'le gate doit lire world_around_me comme useAroundMe (get === "1")'
)
assert.ok(
  hook.includes('params.get(WORLD_FLAG)') && hook.includes('flag === "1"'),
  'useAroundMe ne lit plus le flag world_around_me de la même façon que le gate'
)

const renderIdx = app.indexOf('{AROUND_ME_ON&&<Suspense fallback={null}>')
assert.ok(renderIdx > 0, 'montage AroundMe non gardé par AROUND_ME_ON + Suspense local')
const render = app.slice(renderIdx, renderIdx + 1200)
assert.ok(render.includes('<LazyAroundMeController'), 'LazyAroundMeController non monté sous le gate')
assert.ok(
  render.includes('locked={!isPremium}') && render.includes('openPremium={openPremium}'),
  'props du panneau AroundMe modifiées (funnel around_me)'
)

console.log('AROUND_ME_LAZY_EAGER PASS (7 assertions)')
