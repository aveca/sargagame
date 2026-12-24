#!/usr/bin/env node
'use strict'
/** Garde CTA desktop court (2026-12-23 19:28 -04, navigateur reel 1365x647) :
 * les deux boutons du hero etaient coupes par le bord du bandeau 58svh.
 * Le bloc desktop court doit compacter comme le mobile, limite inchangee. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const hero = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src/HomeHeroV2.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }
const bloc = hero.match(/@media \(min-width:641px\) and \(max-height:760px\)\{[\s\S]*?\n\}/)
t(!!bloc, 'bloc desktop court present')
t(bloc && bloc[0].includes('.hh-vivant-on .hh-sub{display:none}'),
  'desktop court : recit remplace le sous-titre (comme mobile)')
t(bloc && bloc[0].includes('.hh-root .hh-vivant{padding:4px 12px 6px;margin-bottom:6px}'),
  'desktop court : recit compacte')
t(/\.hh-root\{[^}]*max-height:min\(58svh,560px\)/.test(hero), 'bandeau toujours borne 58svh')
console.log(`\nhero CTA desktop court : ${n} assertions PASS`)
