#!/usr/bin/env node
'use strict'

/**
 * bug-2026-021-hero-promo.test.cjs — verrou BUG-2026-021 (2026-12-02).
 *
 * « HomeHeroV2 est ÉTEINT en production » : l'entrée manquait dans
 * AB_FREEZE_MAP depuis la naissance de la feature → `abVariant` hors map
 * renvoyait `variants[0]` = "control" → 0 % de rollout, malgré des poids
 * `[0,1]` et un commentaire qui annonçaient 100 % puis 10 % (trois vérités
 * contradictoires : commentaire 10 % / poids 100 % / mécanisme 0 %).
 *
 * Arbitrage fondateur reçu le 2026-12-02 : VOIE 1 — promotion à 100 %
 * (entrée `"home_hero_v2": "hero"`), ce qui exécute l'intention `[0,1]`.
 * Puis arbitrage COMPLÉMENTAIRE (même jour) : « VOIE 2 » — activer, MAIS le
 * hero ne doit plus être un écran plein qui enterrit la carte (mesuré :
 * 0 pin monté au premier paint, carte jamais montée tant que le hero est
 * affiché). Le hero devient un BANDEAU en haut de l'écran, la carte s'ouvre
 * DERRIÈRE et reste visible/tappable.
 *
 * Ce que ce test VERROUILLE (contre-régression) :
 *   1. AB_FREEZE_MAP contient `"home_hero_v2": "hero"` — et surtout PAS
 *      `null` (`null` = « test ACTIF » : le tirage 50/50 théorique
 *      reprendrait ; ici les poids sont [0,1] donc le résultat serait
 *      identique, mais la sémantique de la décision fondateur est une
 *      PROMOTION figée, pas un test) ;
 *   2. les rollback URL survivent : `?homeherov2=0` (retour au control) et
 *      `?homeherov2=1` (force le variant en QA) — doctrine AGENTS.md
 *      « rollback documenté pour tout ajout conversion/UI » ;
 *   3. le tirage `abVariant("home_hero_v2",["control","hero"],[0,1])` reste
 *      en place (inchangé) : c'est l'entrée freeze qui gouverne, pas les
 *      poids ;
 *   4. le commentaire mensonger « 10% des visiteurs » a disparu du code —
 *      un commentaire qui contredit le mécanisme est une fausse promesse
 *      pour le prochain agent ;
 *   5. INVARIANTS « VOIE 2 » (bandeau non bloquant) :
 *      - aucune garde `homeHeroV2==="hero" && !heroDismissed` ne bloque
 *        l'auto-open Archipel (sinon la carte n'est JAMAIS montée) ;
 *      - le prédicat de rendu du hero N'EXCLUT PAS `showArchipel` (sinon le
 *        bandeau saute dès que la carte s'ouvre) ;
 *      - le cache premap n'a plus d'exception hero ;
 *      - le titre du hero est un `<h2>` (UN SEUL `<h1>` par page — le
 *        sr-only SEO de Sargasses_PROD ; mesuré 2 h1 avant correctif) ;
 *      - `.hh-root` est un bandeau (`position:absolute;top:0`,
 *        `max-height:min(58svh,560px)`) et NON un écran plein 100svh.
 *
 * Ce test NE verrouille PAS (volontairement, documenté) : le rendu effectif
 * du hero V2 en production (les 6 domaines) — la preuve terrain est faite par
 * build + smoke + vérif post-déploiement, pas par ce test.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const prod = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')
const hero = fs.readFileSync(path.join(ROOT, 'src', 'HomeHeroV2.jsx'), 'utf8')

function stripComments(src) {
  // Même approche que ab-purge-tirages-morts.test.cjs : ne tester que le code NU.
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

const bare = stripComments(prod)

// 1. Promotion figée dans AB_FREEZE_MAP (code nu, espaces tolérés).
assert.ok(
  /"home_hero_v2"\s*:\s*"hero"/.test(bare),
  'AB_FREEZE_MAP doit contenir "home_hero_v2": "hero" (promotion 100 %, arbitrage fondateur voie 1)'
)
assert.ok(
  !/"home_hero_v2"\s*:\s*null/.test(bare),
  'AB_FREEZE_MAP ne doit PAS contenir "home_hero_v2": null (null = test ACTIF, la décision est une promotion figée)'
)

// 2. Rollback URL toujours câblés.
assert.ok(
  /homeherov2=0/.test(prod),
  'rollback ?homeherov2=0 disparu (retour au control) — doctrine rollback documenté'
)
assert.ok(
  /homeherov2=1/.test(prod),
  'override QA ?homeherov2=1 disparu (force le variant)'
)

// 3. Le tirage lui-même reste inchangé (l'entrée freeze gouverne).
assert.ok(
  /abVariant\("home_hero_v2",\s*\["control","hero"\],\s*\[0,1\]\)/.test(bare),
  'le tirage abVariant("home_hero_v2",...) a été modifié — seules l\'entrée freeze et les commentaires devaient changer'
)

// 4. Le commentaire mensonger « 10 % » est parti.
assert.ok(
  !/10%\s*des visiteurs/.test(prod),
  'le commentaire « 10% des visiteurs » est toujours là : il contredit le mécanisme (0 % réel avant ce correctif)'
)

// ---------------------------------------------------------------------------
// 5. INVARIANTS « VOIE 2 » — le hero est un BANDEAU, la carte reste le 1er écran
// ---------------------------------------------------------------------------

// 5a. AUCUNE garde hero dans l'auto-open Archipel. Régression historique
//     BUG-2026-021 : `if(homeHeroV2==="hero"&&!heroDismissed)return` empêchait
//     setShowArchipel(true) → carte jamais montée → 0 pin au premier paint
//     (mesuré : 53 pins seulement APRÈS dismiss du hero).
assert.ok(
  !/if\(homeHeroV2\s*===\s*"hero"\s*&&\s*!heroDismissed\)return/.test(bare),
  'une garde `if(homeHeroV2==="hero"&&!heroDismissed)return` est réapparue : elle bloque l\'auto-open Archipel et enterrit la carte (BUG-2026-021)'
)

// 5b. Le prédicat de rendu du hero n'exclut PAS showArchipel : le bandeau doit
//     SURVIVRE à l'ouverture de la carte (sinon il saute au premier paint).
// Depuis SARG-HOME-FIRSTSCREEN-OVERHAUL-20261216-01, la condition de base vit
// dans la politique de surface unique (prédicat _heroCandidate, entrée hero
// de _homeMsgInputs) et le montage passe par `_homeMsgs.hero` : même invariant.
const policyAt = bare.indexOf('const _heroCandidate =')
assert.ok(policyAt > 0, 'prédicat _heroCandidate introuvable')
const policyCall = policyAt > 0 ? bare.slice(policyAt, policyAt + 900) : ''
const renderPredicate = /homeHeroV2\s*===\s*"hero"\s*&&\s*view\s*===\s*"map"[\s\S]{0,400}?heroDismissed/.exec(policyCall)
assert.ok(
  renderPredicate !== null,
  'la condition de base du hero dans _heroCandidate est introuvable'
)
if (renderPredicate) {
  assert.ok(
    !/showArchipel/.test(renderPredicate[0]),
    'le prédicat du hero exclut `showArchipel` : le bandeau serait démonté dès que la carte s\'ouvre (premier paint) — BUG-2026-021 « voie 2 » exige qu\'il cohabite'
  )
}
assert.ok(/\{_homeMsgs\.hero&&\(/.test(bare), 'le hero doit être monté via `_homeMsgs.hero`')

// 5c. Le cache premap n'a plus d'exception hero (elle ramenait le flash
//     « bande orange dorée » que le cache existe pour masquer).
assert.ok(
  !/&&!\(homeHeroV2\s*===\s*"hero"\s*&&\s*!heroDismissed\)/.test(bare),
  'le cache premap contient de nouveau une exception hero — elle réintroduit le flash « bande orange dorée » au premier paint'
)

// 5d. UN SEUL <h1> : le titre du hero est un <h2>, le h1 sr-only SEO reste
//     l'unique h1 de la page (mesuré : 2 <h1> avec le hero monté).
assert.ok(
  /<h2 className="hh-title/.test(hero),
  'le titre du hero doit être un <h2 className="hh-title"> (BUG-2026-021 : un seul <h1> par page)'
)
assert.ok(
  !/<h1 className="hh-title/.test(hero),
  'le titre du hero est revenu en <h1> : la page rendait alors 2 <h1> (mesuré) — retour interdit'
)

// 5e. `.hh-root` = bandeau haut, pas écran plein.
assert.ok(
  /\.hh-root\{[^}]*position:absolute[^}]*top:0/.test(hero),
  '`.hh-root` doit être `position:absolute;top:0` (bandeau HAUT ancré au-dessus de la carte)'
)
assert.ok(
  /\.hh-root\{[^}]*max-height:min\(58svh,560px\)/.test(hero),
  '`.hh-root` doit borner sa hauteur (`max-height:min(58svh,560px)`) : un hero plein écran enterrit la carte'
)
assert.ok(
  !/100svh/.test(hero),
  '`100svh` est réapparu dans HomeHeroV2 : le hero redeviendrait un écran plein (BUG-2026-021 « voie 2 »)'
)

// 5f. L'effet a11y est GÉOMÉTRIQUE (rect) et non plus « tout ce qui est sous
//     le hero » au z-index : la carte montée autour du bandeau doit rester
//     utilisable au clavier (WCAG 2.4.7 — pas de focus obscurci).
assert.ok(
  /const band = me\.getBoundingClientRect\(\)/.test(hero),
  'l\'effet a11y doit mesurer le rect du bandeau (règle géométrique « entièrement couvert »)'
)
assert.ok(
  !/parseInt\(getComputedStyle\(child\)\.zIndex/.test(hero),
  'l\'effet a11y neutralise de nouveau par z-index : il rendrait inutilisables au clavier des zones VISIBLES hors du bandeau (WCAG 2.4.7)'
)

console.log('OK — BUG-2026-021 verrouillé : hero V2 promu 100 % ("home_hero_v2":"hero"), bandeau non bloquant (carte auto-ouverte derrière, prédicat sans !showArchipel, premap sans exception), h1 unique, .hh-root borné 58svh, a11y géométrique, rollbacks intacts.')