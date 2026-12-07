'use strict'
// BUG-2026-014 (suite hero) — AroundMe inopérant derrière le bandeau hero.
// Mesuré en production (2026-12-07, Playwright mobile) : avec
// ?world_around_me=1, le panneau AroundMe (z 1021) est monté mais son bouton
// « Me localiser » est intercepté par le CTA du hero (z 1425) tant que le
// hero n'est pas fermé. Le flag explicite AroundMe doit primer sur le hero :
// la dérivation homeHeroV2 rend "control" AVANT le forçage homeherov2=1.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const app = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
const ctrl = fs.readFileSync(path.join(ROOT, 'src/world/AroundMeController.jsx'), 'utf8')

const aroundIdx = app.indexOf('world_around_me=1(?:&|$)')
assert.ok(aroundIdx > 0, 'precedence garde world_around_me absente de la dérivation homeHeroV2')
const heroForceIdx = app.indexOf('homeherov2=1/.test(q))return"hero"')
assert.ok(heroForceIdx > aroundIdx, 'world_around_me doit être testé AVANT homeherov2=1 (AroundMe prime sur le hero forcé)')

const derive = app.slice(aroundIdx, aroundIdx + 260)
assert.ok(derive.includes('return"control"'), 'world_around_me=1 doit rendre le variant "control" (hero supprimé)')

// Le hero reste le défaut hors flag : le tirage gelé et le rollback sont intacts.
assert.ok(app.includes('abVariant("home_hero_v2",["control","hero"],[0,1])'), 'tirage home_hero_v2 par défaut modifié')
assert.ok(app.includes('homeherov2=0/.test(q))return"control"'), 'rollback ?homeherov2=0 supprimé')
assert.ok(app.includes('homeHeroV2==="hero"&&view==="map"'), 'garde de montage du hero modifiée')

// Le panneau reste au-dessus de la carte (z 1020) : le correctif ne change pas la couche.
assert.ok(ctrl.includes('zIndex: 1021'), 'zIndex du panneau AroundMe modifié (attendu 1021, au-dessus de la carte)')

console.log('AROUND_ME_HERO_PRECEDENCE PASS (6 assertions)')
