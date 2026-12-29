#!/usr/bin/env node
'use strict'

/**
 * home-hero-v2-identity.test.cjs — verrou identité des six domaines (Agent B,
 * MUSE-SARGAGAME-REPRISE-COHERENCE-UX-20261207, 2026-12-08).
 *
 * Bug constaté en navigateur (audit 2026-12-07 23:51-23:55 UTC, desktop
 * 1920×1000, six domaines) : hero IDENTIQUE partout — « LE VEILLEUR
 * SARGASSES MARTINIQUE », pastille « MARTINIQUE », même sur Miami, Punta
 * Cana, Cancún et Tulum ; rectangle sarcelle vide ; bouton « DÉCOUVRIR
 * PREMIUM » coupé en deux par le bas du hero (mesuré localement : 46/57 px
 * visibles à 1920×1000, six domaines).
 *
 * Cause racine (code) : `src/HomeHeroV2.jsx` n'utilisait que le ternaire
 * `island === "gp" ? "Guadeloupe" : "Martinique"` (tampon, badge, cartes des
 * rails) — toute île ≠ gp retombait sur « Martinique ». Le cadre
 * `.hh-hero-frame` (aspect-ratio 16/9, 320 px desktop) ne contenait rien
 * depuis le retrait des images scene-atlas (#1602) et poussait le CTA sous
 * le pli du bandeau 58svh.
 *
 * Ce que ce test VERROUILLE :
 *   1. REGION_LABELS == regions/*.json (nom + pays) pour les 6 régions en
 *      production — aucune divergence possible entre la config et le hero ;
 *   2. AUCUN ternaire « gp ? Guadeloupe : Martinique » dans le code rendu
 *      (commentaires exclus) — le repli Martinique ne peut pas revenir ;
 *   3. le panneau destination existe : nom + pays + compteur de plages
 *      (données réelles, jamais inventées) ;
 *   4. le cadre vide a disparu : plus de ratio 16/9 ni de hauteur 320 px
 *      sur .hh-hero-frame — le CTA n'est plus poussé sous le pli ;
 *   5. le parent passe beachCount au montage (allBeaches de l'île) ;
 *   6. le Suspense du hero a un squelette papier (premier paint papier,
 *      pas écran noir) au lieu de fallback={null} ;
 *   7. les prix affichés dans le hero sont INCHANGÉS (garde-fou : ce
 *      correctif ne touche ni aux prix, ni aux paiements).
 *
 * Ce test NE verrouille PAS le rendu effectif (pixels) : la preuve terrain
 * est faite par build + captures Playwright desktop 1920×1000 et mobile
 * 390×844 sur les six régions (voir rapport de mission).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const hero = fs.readFileSync(path.join(ROOT, 'src', 'HomeHeroV2.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')

function stripComments(src) {
  let out = '', i = 0
  while (i < src.length) {
    if (src[i] === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++
    } else if (src[i] === '/' && src[i + 1] === '*') {
      i += 2
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++
      i += 2
    } else {
      out += src[i]
      i++
    }
  }
  return out
}

const bare = stripComments(hero)

// ---------------------------------------------------------------------------
// 1. REGION_LABELS == regions/*.json (6 régions en production)
// ---------------------------------------------------------------------------
const EXPECTED = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']
const found = {}
const re = /(\w+):\s*\{\s*name:\s*"([^"]+)",\s*country:\s*"([^"]+)"\s*\}/g
let m
while ((m = re.exec(hero)) !== null) found[m[1]] = { name: m[2], country: m[3] }
assert.deepStrictEqual(
  Object.keys(found).sort(),
  [...EXPECTED].sort(),
  `REGION_LABELS doit couvrir exactement les 6 régions en production (${EXPECTED.join(', ')}) — trouvé : ${Object.keys(found).join(', ')} (Barbados reportée : ne pas l'ajouter sans mise en production)`,
)
for (const id of EXPECTED) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', `${id}.json`), 'utf8'))
  assert.strictEqual(found[id].name, cfg.name, `REGION_LABELS.${id}.name (${found[id].name}) ≠ regions/${id}.json name (${cfg.name})`)
  assert.strictEqual(found[id].country, cfg.country, `REGION_LABELS.${id}.country (${found[id].country}) ≠ regions/${id}.json country (${cfg.country})`)
}

// ---------------------------------------------------------------------------
// 2. Plus aucun repli « Martinique » dans le code rendu
// ---------------------------------------------------------------------------
assert.ok(
  !/island\s*===\s*"gp"\s*\?\s*"Guadeloupe"\s*:\s*"Martinique"/.test(bare),
  'le ternaire `island === "gp" ? "Guadeloupe" : "Martinique"` est toujours dans le code rendu : il affichait MARTINIQUE sur les 4 domaines non FR',
)
assert.ok(
  !/\?\s*"Guadeloupe"\s*:\s*"Martinique"/.test(bare),
  'un ternaire "Guadeloupe" : "Martinique" subsiste dans le code rendu',
)
// Le nom de la destination vient de REGION_LABELS. Front B 2026-12-23 :
// il s'affiche UNE fois dans le hero (panneau destination, sous le
// bénéfice) — avant : tampon + badge + panneau = « MARTINIQUE » 3 fois
// avant le bénéfice. Les cartes des rails le reçoivent en prop (commune).
assert.ok(
  /<div className="hh-dest-name">\{regionName\}<\/div>/.test(bare),
  'le panneau destination (.hh-dest-name) doit afficher {regionName}',
)
assert.ok(!bare.includes('hh-stamp') && !bare.includes('hh-hero-badge'),
  'tampon/badge région supprimés (front B) : le nom ne doit plus être répété avant le bénéfice')
assert.ok(
  (bare.match(/\{regionName\}/g) || []).length >= 3,
  'regionName doit être utilisé au moins 3 fois (panneau, 2 rails) — trouvé : ' + ((bare.match(/\{regionName\}/g) || []).length),
)

// ---------------------------------------------------------------------------
// 3. Panneau destination : nom + pays + compteur (données réelles)
// ---------------------------------------------------------------------------
assert.ok(/\.hh-dest-name\{/.test(hero), 'la classe .hh-dest-name du panneau destination a disparu')
assert.ok(/\.hh-dest-sub\{/.test(hero), 'la classe .hh-dest-sub du panneau destination a disparu')
assert.ok(
  /cleanTotal > 0 \? `\$\{decisionAvailable \? t\.cleanCount\(cleanCount, cleanTotal, directClean, directTotal, estimatedTotal\) : t\.cleanCountDated\(cleanCount, cleanTotal, directClean, directTotal, estimatedTotal\)\}` : nBeaches > 0 \? `\$\{regionCountry\} · \$\{nBeaches\} \$\{t\.followed\}` : regionCountry/.test(bare),
  'le panneau doit afficher lectures directes vs estimées (daté hors fenêtre), repli « pays · N plages suivies », jamais « 0 plages »',
)
for (const [lang, s] of [
  ['fr', 'plages suivies par satellite'],
  ['en', 'beaches monitored by satellite'],
  ['es', 'playas monitoreadas por satélite'],
]) {
  assert.ok(hero.includes(s), `la chaîne « ${s} » (${lang}) manque dans le dictionnaire T`)
}

// ---------------------------------------------------------------------------
// 4. Le cadre vide a disparu (plus de 16/9, plus de 320 px)
// ---------------------------------------------------------------------------
assert.ok(
  !/\.hh-hero-frame\{[^}]*aspect-ratio:\s*16\/9/.test(hero),
  '.hh-hero-frame a toujours un aspect-ratio 16/9 : le rectangle vide reviendrait et pousserait le CTA sous le pli',
)
assert.ok(
  !/\.hh-hero-frame\{[^}]*height:\s*320px/.test(hero),
  '.hh-hero-frame a toujours une hauteur fixe de 320 px (desktop) : le CTA serait de nouveau coupé en deux à 1920×1000',
)
// Les classes verrouillées par le test scene-atlas survivent (cadre + halftone).
for (const cls of ['.hh-hero-frame{', '.hh-hero-halftone{']) {
  assert.ok(hero.includes(cls), `la classe verrouillée ${cls} a disparu (test scene-atlas)`)
}
// Le cadre porte du contenu signifiant : il n'est plus aria-hidden…
assert.ok(
  /<div className="hh-hero-frame hh-in">/.test(bare),
  'le cadre hero doit être <div className="hh-hero-frame hh-in"> SANS aria-hidden (il porte le nom de la destination)',
)
// …et le bénéfice passe AVANT le panneau destination (front B 2026-12-23).
assert.ok(
  bare.indexOf('className="hh-title') < bare.indexOf('className="hh-hero-frame'),
  'le titre bénéfice doit précéder le panneau destination',
)

// ---------------------------------------------------------------------------
// 5. Le parent passe beachCount au montage
// ---------------------------------------------------------------------------
assert.ok(
  /<LazyHomeHeroV2[^>]*beachCount=\{dataReady\?\(allBeaches\|\|\[\]\)\.filter\(b=>IS_NEW_REGION\|\|b\.island===island\)\.length:0\}/s.test(prod),
  'Sargasses_PROD doit passer beachCount={dataReady?(allBeaches||[]).filter(b=>IS_NEW_REGION||b.island===island).length:0} (anti-flash fallback 02:13) à LazyHomeHeroV2',
)

// ---------------------------------------------------------------------------
// 6. Squelette papier pendant le chargement du chunk hero (pas d'écran noir)
// ---------------------------------------------------------------------------
assert.ok(
  !/<Suspense fallback=\{null\}>\s*<LazyHomeHeroV2/.test(prod),
  'le Suspense du hero est revenu à fallback={null} : le premier paint redevient un écran noir le temps du chargement du chunk',
)
assert.ok(
  /<Suspense fallback=\{[\s\S]*?background:"#FDFCF7"[\s\S]*?\}>\s*<LazyHomeHeroV2/.test(prod),
  'le Suspense du hero doit avoir un squelette papier (background #FDFCF7) pendant le chargement du chunk',
)

// ---------------------------------------------------------------------------
// 7. Prix affichés dans le hero INCHANGÉS (garde-fou : pas de touche aux prix)
// ---------------------------------------------------------------------------
assert.ok(hero.includes('7,99 € (7 j) · 14,99 € (30 j) · 24,99 € (saison)'), 'le prix FR du hero a changé — ce correctif ne touche pas aux prix')
assert.ok(hero.includes('$8.99 (7 d) · $16.99 (30 d) · $27.99 (season)'), 'le prix EN du hero a changé — ce correctif ne touche pas aux prix')
assert.ok(hero.includes('$8.99 (7 d) · $16.99 (30 d) · $27.99 (temporada)'), 'le prix ES du hero a changé — ce correctif ne touche pas aux prix')

// ---------------------------------------------------------------------------
// 8. Le hero reste un bandeau (pas d'écran plein)
// ---------------------------------------------------------------------------
assert.ok(!/100svh/.test(hero), '`100svh` est réapparu dans HomeHeroV2 (bandeau 58svh exigé, cf. BUG-2026-021)')

console.log('OK — identité hero six domaines : REGION_LABELS == regions/*.json (6 régions), aucun repli Martinique, panneau destination (nom + pays + compteur réel), cadre vide supprimé, beachCount passé au montage, squelette papier au premier paint, prix inchangés.')
