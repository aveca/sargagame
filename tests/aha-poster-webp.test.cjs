#!/usr/bin/env node
// Garde AHA-PERF cycle 2 : poster hero WebP servi, JPG en repli, poids borné.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..')
const app = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
let failed = 0
const check = (n, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}`); if (!ok) failed++ }
check('poster WebP paysage référencé', app.includes('/videos/veilleur-map-poster.webp'))
check('poster WebP portrait référencé', app.includes('/videos/veilleur-map-poster-v.webp'))
check('picture/source webp + img jpg repli', app.includes('<source srcSet={posterWebp} type="image/webp"/>') && app.includes('<img src={poster}'))
check('script gen-poster-webp présent', fs.existsSync(path.join(ROOT, 'scripts/gen-poster-webp.cjs')))
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
check('build génère les posters WebP avant vite', pkg.scripts.build.includes('gen-poster-webp.cjs && vite build'))
check('posters WebP gitignorés (artefacts build)', fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').includes('veilleur-map-poster*.webp'))
if (failed) process.exit(1)
console.log('aha-poster-webp: OK')
