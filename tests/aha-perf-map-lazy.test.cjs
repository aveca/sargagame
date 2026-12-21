#!/usr/bin/env node
// Garde AHA-PERF (2026-12-20) : verdict/CTA d'abord, carte ensuite.
// Baseline Lighthouse mobile MQ Perf 67 / TBT ~4,7 s. Le chunk WorldMapView
// ne doit plus être modulepreloadé au first paint, et l'auto-open de la carte
// doit être différé (idle/interaction, cap) avec rollback ?maplazy=0.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..')
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
const app = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')

let failed = 0
const check = (name, ok) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`)
  if (!ok) failed++
}

check('vite: plus de plugin preload-first-paint-map', !vite.includes("name: 'preload-first-paint-map'"))
check('vite: aucun modulepreload WorldMapView injecté', !vite.includes('rel="modulepreload"'))
check('vite: aucun preload contour côtier injecté', !vite.includes('region-outlines/${rid}.json'))
check('app: rollback ?maplazy=0 présent', app.includes('get("maplazy")!=="0"'))
check('app: auto-open après premier paint (double rAF)', app.includes('raf1=requestAnimationFrame(()=>{raf2=requestAnimationFrame(fire)})'))
check('app: auto-open sur première interaction', app.includes('"pointerdown","keydown","touchstart","wheel"'))
check('app: cap temporel de montage carte', app.includes('setTimeout(fire,1400)'))
check('app: garde anti-double planification', app.includes('archSchedRef'))
check('app: carte toujours montée via LazyWorldMapView', app.includes('<LazyWorldMapView'))

if (failed) { console.error(`${failed} garde(s) AHA-PERF en échec`); process.exit(1) }
console.log('aha-perf-map-lazy: OK')
