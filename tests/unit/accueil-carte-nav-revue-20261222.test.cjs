// Revue interface 2026-12-22 (front accueil + carte + navigation) :
// 1) rail FAB droit : solutions/archipel/verticales etaient en zIndex 960,
//    SOUS la couche carte (elementFromPoint = svg, boutons invisibles et
//    incliquables, prouve desktop + mobile 390), et sans --sg-consent-h
//    le bouton "Comprendre" (220+consent) chevauchait "Solutions" (328)
//    banniere cookies affichee. Les 5 FAB doivent partager zIndex 1030
//    et le decalage consentement.
// 2) Trouve ta plage : le skin .theme-comic force un fond blanc sur les
//    boutons resultat alors que --oi-ink sombre est quasi blanc -> noms
//    de plages invisibles. La regle triple-classe doit battre le skin.
// 3) Pastilles jours de la carte : cible tactile 25 px -> padding 12 px
//    vertical (hauteur ~40 px).
// 4) Badge echouage "AUJ"/"J+N" en dur en francais sur les sites EN/ES
//    (Miami affichait "AUJ") -> localise via lang.
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '..', '..')
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
const map = fs.readFileSync(path.join(root, 'src/WorldMapView.jsx'), 'utf8')
const tp = fs.readFileSync(path.join(root, 'src/TrouvePlage.css'), 'utf8')
let fail = 0
const check = (name, ok) => { console.log((ok ? 'OK  ' : 'FAIL') + ' ' + name); if (!ok) fail++ }

// 1) aucun FAB en zIndex 960 ; les 3 corriges en 1030 + consent
check('aucun FAB zIndex 960', !/className="sg-fab"[\s\S]{0,200}zIndex:960/.test(prod))
for (const px of [328, 382, 436]) {
  check(`FAB bottom ${px} consent+z1030`,
    prod.includes(`bottom:"calc(${px}px + var(--sg-consent-h,0px) + env(safe-area-inset-bottom))",zIndex:1030`))
}
// 2) contraste resultats Trouve ta plage
check('resultat recherche fond oi-surface !important',
  /\.sg-trouve-plage \.oi \.sg-tp__search-result\.sg-tp__search-result\{[^}]*background:var\(--oi-surface\)!important/.test(tp))
check('resultat recherche encre oi-ink !important',
  /\.sg-trouve-plage \.oi \.sg-tp__search-result\.sg-tp__search-result\{[^}]*color:var\(--oi-ink\)!important/.test(tp))
// 3) pastilles jours
check('pastille jour padding 12px vertical', map.includes('padding:"12px 10px",borderRadius:999'))
check('pastille jour ancienne cible 25px absente', !map.includes('padding:"7px 10px",borderRadius:999'))
// 4) badge localise
check('badge AUJ localise', map.includes('_t(lang,"AUJ","TODAY","HOY")'))
check('badge J+ localise', map.includes('lang==="fr"?"J+"+eta:"+"+eta+"d"'))
check('spawnBeaching recoit lang', map.includes('eta,lang)') && map.includes('seed, eta, lang)'))

if (fail) { console.error(fail + ' echec(s)'); process.exit(1) }
console.log('accueil-carte-nav-revue-20261222: tout passe')
