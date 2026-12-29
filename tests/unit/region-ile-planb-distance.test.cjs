#!/usr/bin/env node
'use strict'
/* Garde 2026-12-29 : ?ile=gp sur domaine Martinique affichait la liste MQ
   dans TrouvePlage (région dérivée du hostname, état île ignoré) ; le rail
   Plan B n'affichait aucune distance sans géoloc (_distBeach calculé mais
   jamais rendu) ; recherche TrouvePlage encre pâle sur surface claire. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const trouve = fs.readFileSync(path.join(root, 'src/TrouvePlage.jsx'), 'utf8')
const planb = fs.readFileSync(path.join(root, 'src/PlanBRail.jsx'), 'utf8')
const css = fs.readFileSync(path.join(root, 'src/TrouvePlage.css'), 'utf8')
assert.ok(trouve.includes("q.get('ile')"), '?ile= lu par TrouvePlage')
assert.ok(trouve.includes('effectiveRegion'), 'région effective MQ/GP')
assert.ok(trouve.includes('matchesRegion(b, regionId)'), 'filtre régional conservé')
assert.ok(planb.includes('b._distBeach!=null'), 'fallback distance _distBeach rendu')
assert.ok(planb.includes('km de ta plage'), 'distance depuis la plage libellée')
assert.ok(planb.includes('b._distBeach<=60'), 'plafond 60 km conservé')
assert.ok(css.includes('.sg-trouve-plage .oi .sg-tp__search-input{color:var(--tp-search-ink)!important}'), 'encre recherche explicite')
assert.ok(css.includes('background:var(--tp-search-result)!important'), 'fond résultats explicite')
console.log('region-ile-planb-distance: OK')
