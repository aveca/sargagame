// Garde perf — preload du contour île en parallèle du chunk carte.
// Mesuré 2026-12-22 (mobile 390px, CPU×4, réseau 1,6 Mbps, Martinique live) :
// le fetch /data/region-outlines/mq.json ne partait qu'après le montage du
// chunk WorldMapView (start ~3,3 s, ~185 ms en série avant contour/pins).
// Le preload injecté à l'ouverture carte voyage en parallèle du chunk et le
// fetch de WorldMapView réutilise la réponse (1 seule requête, A/B navigateur).
// Ce test verrouille : liste blanche des 6 îles, dédoublonnage, as=fetch +
// crossOrigin (même mode que le fetch consommateur, sinon double requête),
// injection AVANT setShowArchipel(true), chemin identique des deux côtés.
'use strict'
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
let fail = 0
function check(c, l) { if (c) console.log('OK  ' + l); else { console.error('FAIL ' + l); fail++ } }

const prod = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')
const wm = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')

check(prod.includes('["mq","gp","florida","puntacana","rivieramaya","tulum"].includes(island)'),
  'preload contour : île en liste blanche (6 contours livrés)')
check(prod.includes('const href=`/data/region-outlines/${island}.json`'),
  'preload contour : chemin /data/region-outlines/<island>.json')
check(wm.includes('fetch(`/data/region-outlines/${island}.json`'),
  'fetch contour WorldMapView : même chemin (réutilisation preload)')
check(prod.includes('l.rel="preload";l.as="fetch";l.crossOrigin="anonymous";l.href=href'),
  'preload contour : rel=preload as=fetch crossOrigin=anonymous')
check(prod.includes('if(!document.querySelector(`link[rel="preload"][href="${href}"]`))'),
  'preload contour : dédoublonné')
const iPreload = prod.indexOf('/data/region-outlines/${island}.json')
const iOpen = prod.indexOf('setShowArchipel(true)', iPreload)
check(iPreload > 0 && iOpen > iPreload,
  'preload contour : injecté avant setShowArchipel(true) (parallèle au chunk)')
// Chaque île de la liste blanche a bien son contour livré.
for (const id of ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']) {
  check(fs.existsSync(path.join(ROOT, 'public', 'data', 'region-outlines', id + '.json')),
    `contour livré : public/data/region-outlines/${id}.json`)
}

if (fail) { console.error(`${fail} échec(s)`); process.exit(1) }
console.log('map-outline-preload-20261222 : OK')
