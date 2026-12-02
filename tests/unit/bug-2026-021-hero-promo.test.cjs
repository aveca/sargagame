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
 *      poids — retoucher les poids n'aurait AUCUN effet tant que l'entrée
 *      vaut "hero" (frozen) ;
 *   4. le commentaire mensonger « 10% des visiteurs » a disparu du code —
 *      un commentaire qui contredit le mécanisme est une fausse promesse
 *      pour le prochain agent.
 *
 * Ce test NE verrouille PAS (volontairement, documenté) : le rendu effectif
 * du hero V2 en production (les 6 domaines) — la preuve terrain ci-dessous
 * est faite par build + smoke + vérif post-déploiement, pas par ce test.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const prod = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')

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

console.log('OK — BUG-2026-021 verrouillé : hero V2 promu 100 % ("home_hero_v2":"hero"), rollbacks ?homeherov2=0/1 intacts, tirage inchangé, commentaire corrigé.')