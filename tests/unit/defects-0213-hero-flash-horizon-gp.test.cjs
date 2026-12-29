'use strict'
// Défauts navigateur 2026-12-29 02:13 : hero ligne coupée/carte masquée,
// flash fallback 10 plages À VÉRIFIER vs 53/53, horizon 6 vs 7, GP 0/0 + titre ?ile=gp.
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '..', '..')
const hero = fs.readFileSync(path.join(root, 'src/HomeHeroV2.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
// GP 0/0 : jamais de segment direct quand dn=0, toutes locales
assert.strictEqual((hero.match(/estimated > 0 && dn > 0/g) || []).length, 6)
assert.ok(!hero.includes('estimated > 0 ? `${dc}/${dn}'))
// Hero : hint jamais coupé en ellipsis, bandeau borné pour laisser la carte/île visible
assert.match(hero, /\.hh-hint\{[^}]*white-space:normal;overflow-wrap:anywhere/)
assert.match(hero, /\.hh-root\{[^}]*max-height:min\(52svh,520px\)/)
// Flash fallback : hero sans plages tant que dataReady faux
assert.match(prod, /beachCount=\{dataReady\?/)
assert.match(prod, /beaches=\{dataReady\?/)
// Horizon cohérent 7 entrées (aujourd'hui + 6), plus de J+7
assert.match(prod, /d:fc\.slice\(0,7\)\.map/)
assert.ok(!prod.includes('J+2→J+7'))
// Titre ?ile=gp
assert.match(prod, /document\.title="Sargasses Guadeloupe/)
console.log('defects-0213 OK')
