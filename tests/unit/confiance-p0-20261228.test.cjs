'use strict'
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const root = path.join(__dirname, '..', '..')
const read = p => fs.readFileSync(path.join(root, p), 'utf8')

// 1. Fiabilite : une seule verite = registre dynamique date + perimetre.
// Aucun taux statique 76-79 affiche (ancien dataset, contredit le registre).
for (const f of fs.readdirSync(path.join(root, 'src')).filter(x => x.endsWith('.jsx'))) {
  const src = read('src/' + f).split('\n').filter(l => !l.trim().startsWith('//')).join('\n')
  assert.ok(!/76\s*(?:-|–|à|% à|% a)\s*79/.test(src), f + ' affiche encore 76-79')
  assert.ok(!src.includes('qui suivent leurs plages'), f + ' preuve sociale fantome')
  assert.ok(!src.includes('people track their beaches'), f + ' ghost social proof')
}
// Source compteur communautaire neutralisee au build.
assert.ok(read('vite.config.js').includes('COMMUNITY = 0'))

// 2. Methode/bulletin : alias 301 des formes 404 mesurees live.
const { buildAliasRedirects, trustAliasEntries } = require(path.join(root, 'scripts/lib/beach-alias-redirects.cjs'))
const mq = buildAliasRedirects(trustAliasEntries('mq', 'fr'))
assert.ok(mq.includes('/methode/ /methode-carte/ 301'))
assert.ok(mq.includes('/bulletin/ /bulletin-sargasses-martinique/ 301'))
assert.ok(mq.includes('/bulletin-sargasses-guadeloupe/ https://sargasses-guadeloupe.com/bulletin-sargasses-guadeloupe/ 301'))
const gp = buildAliasRedirects(trustAliasEntries('gp', 'fr'))
assert.ok(gp.includes('/bulletin/ /bulletin-sargasses-guadeloupe/ 301'))
const es = buildAliasRedirects(trustAliasEntries('tulum', 'es'))
assert.ok(es.includes('/methode-carte/ /metodologia/ 301'))
const en = buildAliasRedirects(trustAliasEntries('florida', 'en'))
assert.ok(en.includes('/methode-carte/ /methodology/ 301'))

// 3. Score/AFAI explique honnetement, AFAI jamais en %.
const prod = read('src/Sargasses_PROD.jsx')
assert.ok(prod.includes('score-afai-explain'))
assert.ok(prod.includes('sargasses 30 + houle 20'))
assert.ok(prod.includes("Ce n'est pas une probabilité"))
assert.ok(prod.includes('indice AFAI'))
assert.ok(!prod.includes('AFAI {pct}%'))
assert.ok(!prod.includes('Math.round((d.afai||0)*100)}%'))
console.log('confiance-p0-20261228 OK')
