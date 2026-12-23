'use strict'
/* P0 vérité scientifique (2026-12-18) : hors fenêtre décision (<12 h,
   worldMapFreshness), classement et scores du hero sont datés, jamais
   présentés comme « aujourd'hui » ; aucune promesse temps réel/ce matin
   sur /sargasses-pres-de-moi/ ; pas de « vient de mesurer » sans fraîcheur. */
const fs = require('node:fs'); const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const hero = fs.readFileSync(path.join(root, 'src/HomeHeroV2.jsx'), 'utf8')
const pres = fs.readFileSync(path.join(root, 'public/sargasses-pres-de-moi/index.html'), 'utf8')
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
let fail = 0; const ok = (c, m) => { console.log((c ? 'OK ' : 'FAIL ') + m); if (!c) fail++ }
ok(hero.includes('decisionAvailable\n                ?') || hero.includes('decisionAvailable ?'), 'titre classement conditionné par decisionAvailable')
ok(hero.includes('Les plus propres à la dernière mesure'), 'classement daté hors fenêtre')
ok(hero.includes('À éviter à la dernière mesure'), 'éviter daté hors fenêtre')
ok((hero.match(/dated=\{!decisionAvailable\}/g) || []).length === 2, '2 rangées datées hors fenêtre (rail dupliqué supprimé front B)')
ok(hero.includes('score daté'), 'score qualifié daté')
ok(hero.includes('.hh-rail-card .chip.aged'), 'puce datée neutre (pas le vert actuel)')
ok(!pres.includes('temps réel') && !pres.includes('ce matin'), 'pres-de-moi sans promesse temps réel/ce matin')
ok(!prod.includes('vient de mesurer') && !prod.includes("Aujourd'hui la plus propre"), 'PROD sans mesure instantanée inventée')
if (fail) process.exit(1)
console.log('STALE_SCORES_DATED_DISPLAY PASS')
