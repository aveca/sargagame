#!/usr/bin/env node
// Garde AHA cycle 6 : ancrage €/jour du pass saison (24,99 € / 210 j = 0,12 €/j),
// prix inchangé, présent sur les 2 surfaces upsell saison FR/EN/ES.
const fs = require('fs')
const path = require('path')
const app = [
  fs.readFileSync(path.resolve(__dirname, '..', 'src/ComicPaywall.jsx'), 'utf8'),
  fs.readFileSync(path.resolve(__dirname, '..', 'src/WorldPaywall.jsx'), 'utf8'),
  fs.readFileSync(path.resolve(__dirname, '..', 'src/PassStorefront.jsx'), 'utf8'),
].join('\n')
let failed = 0
const check = (n, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}`); if (!ok) failed++ }
check('ancrage FR 0,12 €/jour x2', (app.match(/soit 0,12 €\/jour/g) || []).length === 2)
check('ancrage EN €0.12/day x2', (app.match(/€0\.12\/day/g) || []).length === 2)
check('ancrage ES 0,12 €/día x2', (app.match(/0,12 €\/día/g) || []).length === 2)
check('prix saison inchangé 24,99 €', app.includes('24,99 € une fois'))
check('pont Pro 79 €/mois présent', app.includes('79 €/mois'))
if (failed) process.exit(1)
console.log('aha-season-anchor: OK')
