#!/usr/bin/env node
// Verrouille les consommateurs de beaches-weather.json (exigence I de la mission
// SARG-WEATHER-QUALITY-20261205-OPENMETEO429) : un champ météo indisponible
// (`null`) ne doit JAMAIS fabriquer de verdict de baignade ni de valeur
// affichée. Ces garde-fous existent déjà ; ce test les protège d'une régression.
'use strict'
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
let fail = 0
function check(cond, label) {
  if (cond) console.log(`OK  ${label}`)
  else { console.error(`FAIL ${label}`); fail++ }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf-8') }

// 1. SPA — score engine (src/Sargasses_PROD.jsx l.13215-13232) : repli
//    snapshot insulaire via `??`, et SAUT de plage si aucune entrée.
const spa = read('src/Sargasses_PROD.jsx')
check(/wind_speed:\s*bw\?\.windSpeed\?\?islandW\.wind_speed/.test(spa), 'SPA : vent par plage avec repli ilien (??), jamais de valeur inventée')
check(/uv_index:\s*bw\?\.uvMax\?\?islandW\.uv_index/.test(spa), 'SPA : UV par plage avec repli ilien (??)')
check(/wave_height:\s*bw\?\.waveHeight\?\?islandW\.wave_height/.test(spa), 'SPA : vagues par plage avec repli ilien (??)')
check((spa.match(/if\(snap\.wave_height==null&&snap\.wind_speed==null\)continue/g) || []).length >= 2,
  'SPA : aucune plage sans entrée météo ne reçoit de score (garde-fou anti-verdict fabriqué, 2 occurrences)')

// 2. SEO build-time (vite.config.js l.1398-1410) : chaque champ testé avant affichage.
const vite = read('vite.config.js')
check(/if \(w\.waveHeight != null\) parts\.push/.test(vite), 'SEO : vague affichée uniquement si non nulle')
check(/if \(w\.sst != null\) parts\.push/.test(vite), 'SEO : SST affichée uniquement si non nulle')
check(/if \(w\.uvMax != null && w\.uvMax >= 8\) parts\.push/.test(vite), 'SEO : UV affichée uniquement si non nulle')
check(/if \(!w\) return ''/.test(vite), 'SEO : plage absente du fichier météo → ligne vide, pas de donnée inventée')

// 3. Page conditions (src/Conditions.jsx) : chip UV conditionné.
const cond = read('src/Conditions.jsx')
check(/if \(w\.uvMax != null\) wParts\.push/.test(cond), 'Conditions : chip UV uniquement si uvMax non nul')
check(/uvMax != null && w\.uvMax >= 9/.test(read('src/lib/conditions-filters.js')), 'Conditions : filtre UV strict (null exclu, jamais traité comme 0)')

// 4. Pipeline scientifique (scripts/fetch-sargassum-live.cjs) : H2S et score.
const live = read('scripts/fetch-sargassum-live.cjs')
check(/windSpeed: \(typeof w\.windSpeed === 'number'\) \? w\.windSpeed : null/.test(live), 'H2S : vent nul → null explicite (pas de 0)')
check(/wind_speed: bw\?\.windSpeed \?\? isl\.wind_speed/.test(live), 'Score satellite : vent par plage avec replu ilien (??)')
check(/uv_index: bw\?\.uvMax \?\? isl\.uv_index/.test(live), 'Score satellite : UV par plage avec repli ilien (??)')

// 5. Contrat de charge utile : les champs historiques restent lisibles par les
//    consommateurs ci-dessus (aucun renommé), seuls des champs s'ajoutent.
const payloadKeys = ['waveHeight', 'wavePeriod', 'sst', 'airTemp', 'windSpeed', 'windDir', 'uvMax', 'precip', 'condition']
const collectors = read('scripts/fetch-beach-weather.cjs')
for (const k of payloadKeys) check(new RegExp(`${k}\\s*:`).test(collectors) || new RegExp(`out\\.${k}\\s*=`).test(collectors) || new RegExp(`${k}\\s*,`).test(collectors), `Contrat : champ historique '${k}' toujours produit`)

if (fail) { console.error(`\n${fail} vérification(s) en échec`); process.exit(1) }
console.log('\nTous les consommateurs traitent un champ météo absent comme une indisponibilité honnête.')