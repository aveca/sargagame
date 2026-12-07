#!/usr/bin/env node
'use strict'
// SARG-8H-O3 — Hit-slop WCAG 2.5.8 (plancher AA : 24px) sur les liens de
// NAVIGATION mesurés sous le plancher au navigateur (preview local MQ,
// 2026-12-07, mobile 320/390) :
//   - /fiabilite/ .foot-nav a        : 21px (legal : 20px)
//   - hero .hh-foot a                : 14px
//   - article SSR .sg-sr-art nav a   : 19px (/conditions/, /plages/)
// Technique : padding-block X + margin-block -X ⇒ boîte tappée +2X,
// layout inchangé (vérifié au navigateur : positions Y identiques).
// Exemptions (NE PAS toucher) : liens inline de paragraphes —
// .foot-co a (texte légal) et .sg-sr-art a hors <nav> (exception WCAG 2.5.8
// "inline") : ce verrou échoue si un hit-slop leur est appliqué par erreur.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const reliability = fs.readFileSync(path.join(root, 'scripts/lib/reliability-page.cjs'), 'utf8')
const hero = fs.readFileSync(path.join(root, 'src/HomeHeroV2.jsx'), 'utf8')
const boost = fs.readFileSync(path.join(root, 'src/sg-a11y-boost.css'), 'utf8')

function ruleBlock(css, selectorRe) {
  const m = css.match(selectorRe)
  assert.ok(m, 'règle introuvable : ' + selectorRe)
  return m[0]
}
function padValue(block) {
  const m = block.match(/padding-block:\s*(\d+(?:\.\d+)?)px/)
  assert.ok(m, 'padding-block absent dans : ' + block.slice(0, 120))
  return Number(m[1])
}

// 1) Footer fiabilité : 21px (et legal 20px via la même règle .foot-nav a)
const footBlock = ruleBlock(reliability, /\.foot-nav a\{[^}]*padding-block:2px;margin-block:-2px[^}]*\}/)
assert.equal(padValue(footBlock), 2)
assert.ok(21 + 2 * 2 >= 24, 'foot-nav : 21 + 2*2 = 25 ≥ 24 attendu')
assert.ok(20 + 2 * 2 >= 24, 'foot-nav legal : 20 + 2*2 = 24 ≥ 24 attendu')
assert.ok(!/\.foot-co a\{[^}]*padding-block/.test(reliability),
  '.foot-co a (inline légal) doit rester exempté : aucun padding-block')

// 2) Hero : 14px mesurés → +5px de chaque côté = 24px exactement
const heroBlock = ruleBlock(hero, /\.hh-foot a\{[^}]*padding-block:5px;margin-block:-5px[^}]*\}/)
assert.equal(padValue(heroBlock), 5)
assert.ok(14 + 2 * 5 >= 24, 'hh-foot : 14 + 2*5 = 24 ≥ 24 attendu')

// 3) Nav article SSR : 19px mesurés → +3px = 25px ; paragraphes intacts
const artBlock = ruleBlock(boost, /\.sg-sr-art nav a\s*\{[^}]*padding-block:\s*3px;[^}]*margin-block:\s*-3px[^}]*\}/)
assert.equal(padValue(artBlock), 3)
assert.ok(19 + 2 * 3 >= 24, 'sg-sr-art nav : 19 + 2*3 = 25 ≥ 24 attendu')
assert.ok(!/\.sg-sr-art a\s*\{[^}]*padding-block/.test(boost),
  '.sg-sr-art a (liens de paragraphes) doit rester exempté : aucun padding-block hors nav')

console.log('TOUCH_TARGETS_HIT_SLOP PASS (foot-nav 21→25, legal 20→24, hh-foot 14→24, sr-art nav 19→25 ; exemptions inline intactes)')

// ── 2. Sweep complet (2026-12-07) : boutons autonomes mesurés <44px ──────────
// Consentement cookies : minHeight inline 40 → 44 (les deux boutons).
// Retour paywall (.sg-payplain, mesuré 35px), chip B2B carte (.sg-mapchip,
// mesuré 25-26px), bouton capture fiabilité (.capture-btn, mesuré 39px) :
// min-height 44px en CSS (aucun octet JS eager ajouté — marge budget MQ 5 o).
// Acceptés documentés (non touchés) : mute « son d'échouage » 42px (AA large),
// boutons internes .sg-seg 40px dans conteneur 44px (AA ok), liens inline.
{
  const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
  const themes = fs.readFileSync(path.join(root, 'src/Themes.css'), 'utf8')
  const appRuntime = fs.readFileSync(path.join(root, 'src/app-runtime.css'), 'utf8')
  const rel = fs.readFileSync(path.join(root, 'scripts/lib/reliability-page.cjs'), 'utf8')
  assert.equal((prod.match(/minHeight:44/g) || []).length >= 2, true,
    'les deux boutons de consentement doivent porter minHeight:44')
  assert.ok(!prod.includes('boxShadow:"2px 2px 0 rgba(0,0,0,.35)",minHeight:40'),
    'le bouton Accepter ne doit plus être à minHeight:40')
  assert.match(themes, /html body \.sg-payplain\{[^}]*min-height:44px!important\}/,
    'le retour paywall (.sg-payplain) doit porter min-height:44px forcé (échappatoire thème)')
  assert.match(appRuntime, /\.sg-mapchip\.sg-mapchip\.sg-mapchip\{[^}]*min-height:44px\}/,
    'le chip B2B carte (.sg-mapchip) doit porter min-height:44px')
  assert.match(rel, /\.capture-btn \{[^}]*min-height: 44px;/,
    'le bouton capture fiabilité (.capture-btn) doit porter min-height:44px')
  // Le minHeight inline (44) est ÉCRASÉ par la règle v2 !important : les deux
  // couches doivent porter 44 — mesuré au navigateur : calculé 40px avant ce fix.
  assert.match(appRuntime, /\.sg-v2-cookie-banner button\{\s*min-height:44px !important;/,
    'la règle .sg-v2-cookie-banner button doit porter min-height:44px !important (sinon l inline 44 est écrasé à 40)')
}
console.log('TOUCH_TARGETS_SWEEP PASS (consentement 44, payplain 44, mapchip 44, capture-btn 44)')

// ── 3. Pastille d onboarding carte : position BASSE valide (SARG-8H) ────────
// L inline historique bottom:"max(20px,env(safe-area-inset-bottom,0px)+8px)"
// est une déclaration INVALIDE (arithmétique env()+8px hors calc()) → le
// navigateur retombait en statique EN HAUT, pastille par-dessus la pill de
// fraîcheur et la recherche (mesuré : top=0, z1400). La règle vit en CSS
// (.sg-maptip) avec calc() valide ; le JSX ne porte plus que l animation.
{
  const appRuntime = fs.readFileSync(path.join(root, 'src/app-runtime.css'), 'utf8')
  const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
  assert.match(appRuntime, /\.sg-maptip\{position:absolute;left:50%;transform:translateX\(-50%\);bottom:calc\(20px \+ env\(safe-area-inset-bottom,0px\) \+ 8px\);z-index:1400;pointer-events:none\}/,
    'la règle .sg-maptip doit porter le bottom calc() valide (env arithmétique uniquement dans calc)');
  assert.match(prod, /<div className="sg-maptip" style=\{\{animation:"mapTipFade/,
    'le wrapper pastille doit utiliser la classe sg-maptip (plus de bottom inline invalide)');
  assert.ok(!prod.includes('bottom:"max(20px,env(safe-area-inset-bottom,0px)+8px)"'),
    'le motif invalide bottom max(env()+8px) ne doit pas réapparaître');
}
console.log('MAPTIP_POSITION PASS (pastille ancrée en bas via .sg-maptip calc() valide, plus de recouvrement de la pill fraîcheur)')

// ── 4. Topbar mobile : la pill fraîcheur ne doit plus écraser la recherche ──
// Mesuré navigateur (preview MQ, 2026-12-07) : pill 259px flexShrink:0 ⇒
// input recherche w=0 à 320, 10px à 360, 40px à 390. À ≤430px la pill doit
// pouvoir rétrécir (label ellipsis), jamais l'inverse (recherche écrasée).
{
  const wmv = fs.readFileSync(path.join(root, 'src/WorldMapView.jsx'), 'utf8')
  const appRuntime = fs.readFileSync(path.join(root, 'src/app-runtime.css'), 'utf8')
  assert.match(wmv, /className="sg-freshpill"/, 'la pill fraîcheur doit porter la classe sg-freshpill');
  assert.match(wmv, /<span className="sg-freshlbl"/, 'le label de la pill doit porter la classe sg-freshlbl');
  assert.match(appRuntime, /@media\(max-width:430px\)\{\s*\.sg-freshpill\{flex-shrink:1!important;min-width:0;max-width:170px\}/,
    'à ≤430px la pill doit être plafonnée (170px) et rétrécissable — sans plafond, aucun débordement flex ne la fait céder de la place à la recherche');
  assert.match(appRuntime, /\.sg-freshpill \.sg-freshlbl\{flex-shrink:1;min-width:0;overflow:hidden;text-overflow:ellipsis\}/,
    'le label doit tronquer proprement (ellipsis) plutôt que déborder');
  assert.match(appRuntime, /\.sg-freshpill>\*\{flex-shrink:0\}/,
    'pastille et âge doivent rester fixes pendant que le label rétrécit');
  assert.match(wmv, /<span className="sg-freshage"/,
    'le chip d âge de la pill doit porter la classe sg-freshage');
  assert.match(appRuntime, /@media\(max-width:360px\)\{\.sg-freshage\{display:none\}\}/,
    'à ≤360px le chip d âge est masqué (répété dans la carte jauge) pour garder le label lisible');
}
console.log('TOPBAR_SEARCH PASS (pill rétrécissable ≤430px, recherche restaurée à 320/390)')
