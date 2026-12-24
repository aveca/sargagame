#!/usr/bin/env node
'use strict'
/**
 * Fiche → paywall : le cadenas des jours suivants doit être visible et
 * ouvrir l'offre existante sur intention chaude (forecast_lock).
 * Pas d'auto-open, pas de nouveau prix, pas d'événement inventé.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('path')
const prod = fs.readFileSync(path.resolve(__dirname, '../../src/Sargasses_PROD.jsx'), 'utf8')
const iComic = prod.indexOf('function BeachSheetComic(')
const iFallback = prod.indexOf('function BeachSheet(', iComic)
assert.ok(iComic > 0 && iFallback > iComic, 'BeachSheetComic localisée')
const comic = prod.slice(iComic, iFallback)

assert.match(comic, /data-testid="fiche-forecast-lock"/, 'cadenas visible sur les jours verrouillés')
assert.match(comic, /onClick=\{onForecastLock\}/, 'le cadenas n’utilise plus le CTA alerte')
assert.match(comic, /onPremiumClick\("forecast_lock"\)/, 'source forecast_lock (intention chaude déjà connue)')
assert.match(comic, /sg_forecast_lock_click/, 'événement funnel existant, pas un nom nouveau')
assert.match(comic, /onPremiumClick\("beach_sheet"\)/, 'CTA or collant inchangé (alerte)')
assert.match(comic, /background:"transparent"/, 'overlay toujours transparent (pas de rectangle blanc)')
assert.match(comic, /data-testid="fiche-paused-alert"/, 'mesure trop ancienne : porte alerte, sans inventer de barres')
assert.match(comic, /Être prévenu à la prochaine mesure/, 'copie honnête quand la prévision est masquée')
assert.doesNotMatch(comic.slice(comic.indexOf('fiche-forecast-lock'), comic.indexOf('fiche-forecast-lock') + 900), /COMIC\.gold/, 'le cadenas n’est pas un second CTA or')

const codeOnly = prod.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
assert.match(codeOnly, /return \/\/ eslint-disable-line -- intentional early return: wall disabled until warm intent/, 'auto-open 50 s toujours coupé')

console.log('fiche-forecast-lock-gate: OK')
