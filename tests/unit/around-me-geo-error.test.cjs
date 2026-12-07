'use strict'
// AroundMe — les erreurs de géolocalisation sont localisées par raison dans
// l'app (jamais le err.message brut du navigateur) et le refus ne fabrique
// aucune position de repli. Verrou source + harnais e2e réparé.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const hook = fs.readFileSync(path.join(ROOT, 'src/world/useAroundMe.js'), 'utf8')
const spec = fs.readFileSync(path.join(ROOT, 'tests/e2e/around-me.spec.ts'), 'utf8')

assert.ok(hook.includes('function geoErrorLabel(reason, lang)'), 'helper de libellés localisés absent')
assert.ok(hook.includes('Localisation refusée'), 'libellé FR refus absent')
assert.ok(hook.includes('Position indisponible'), 'libellé FR indisponible absent')
assert.ok(hook.includes('Localisation trop lente'), 'libellé FR timeout absent')
assert.ok(!hook.includes('setGeoError(err.message)'), 'le message navigateur brut ne doit plus être affiché')
assert.ok(hook.includes('geoErrorLabel(reason, lang)'), 'le callback d\'erreur doit passer par le helper localisé')

assert.ok(spec.includes('__geoReq'), 'compteur géoloc côté page absent du harnais')
assert.ok(!spec.includes('let geolocationRequested'), 'ancien compteur Node côté page encore présent (harnais cassé)')
assert.ok(spec.includes('Localisation refusée'), 'le spec doit attendre le message localisé sur refus')
assert.ok(spec.includes('homeherov2=0'), 'le hero doit être désactivé par URL dans le harnais (pas de chasse DOM)')

console.log('AROUND_ME_GEO_ERROR PASS (10 assertions)')
