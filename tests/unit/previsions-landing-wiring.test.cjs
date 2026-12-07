#!/usr/bin/env node
'use strict';

/**
 * previsions-landing-wiring.test.cjs — CÂBLAGE DE LA LANDING /previsions/.
 *
 * Contrat (mission P0 GROWTH-AUTOMATION-ENGINE-20261207, correctif 2026-12-07) :
 * 1. /previsions/ affiche la landing par défaut (pathname-gated) : l'initialiseur
 *    de prevAZ retombe sur `isPrevisions`, pas sur `false`.
 * 2. L'override ?prev_az=1/0 est conservé (?prev_az=0 = carte brute, sans landing).
 * 3. Si la landing est demandée mais qu'aucune plage modèle n'existe (données
 *    chargées sans weekly utilisable), un repli explicite « à vérifier » s'affiche
 *    au lieu d'une retombée silencieuse sur la carte brute.
 * 4. ForecastLanding n'est jamais rendu avec beach=null : son rendu reste gardé
 *    par prevHeroPick.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8');
const smoke = fs.readFileSync(path.join(ROOT, 'scripts', 'test-previsions-landing.cjs'), 'utf8');

// 1. prevAZ retombe sur isPrevisions (pathname-gated), pas sur false.
const prevAZLine = src.split('\n').find(l => l.includes('const[prevAZ]=useState'));
assert.ok(prevAZLine, 'initialiseur prevAZ introuvable');
assert.ok(/return isPrevisions/.test(prevAZLine),
  'prevAZ doit retomber sur isPrevisions (landing /previsions/ par défaut)');

// 2. Overrides ?prev_az=1/0 conservés, dans cet ordre (1 avant 0).
assert.ok(/prev_az=1/.test(prevAZLine) && /prev_az=0/.test(prevAZLine),
  'overrides ?prev_az=1/0 absents de prevAZ');
assert.ok(prevAZLine.indexOf('prev_az=1') < prevAZLine.indexOf('prev_az=0'),
  '?prev_az=1 doit être évalué avant ?prev_az=0');

// isPrevisions couvre /previsions/ et /_gp/previsions/ (regex échappée dans la source).
const isPrevLine = src.split('\n').find(l => l.includes('const isPrevisions='));
assert.ok(isPrevLine && isPrevLine.includes('previsions')
  && isPrevLine.includes('_gp') && isPrevLine.includes('window.location.pathname'),
  'isPrevisions doit couvrir /previsions/ et /_gp/previsions/');

// 3. Repli « à vérifier » : showPrevLanding && !prevHeroPick && sargData.
assert.ok(/\{showPrevLanding&&!prevHeroPick&&sargData&&\(/.test(src),
  'repli « à vérifier » absent (showPrevLanding && !prevHeroPick && sargData)');
assert.ok(/À vérifier — aucune prévision publiée pour le moment/.test(src),
  'copie du repli « à vérifier » absente');

// 4. ForecastLanding gardé par prevHeroPick (jamais beach=null).
assert.ok(/\{showPrevLanding&&prevHeroPick&&sargData\?\.weekly&&\(/.test(src),
  'le rendu ForecastLanding doit rester gardé par prevHeroPick');

// 5. Le smoke Playwright sonde /previsions/ sans paramètre et exige la landing.
assert.ok(/probe\(base, "default"\)/.test(smoke),
  'le smoke doit sonder /previsions/ sans paramètre (default)');
assert.ok(/!deflt\.hasLanding/.test(smoke),
  'le smoke doit exiger la landing sur /previsions/ par défaut');

console.log('PASS — previsions-landing-wiring: pathname-gated + override + repli à vérifier');
