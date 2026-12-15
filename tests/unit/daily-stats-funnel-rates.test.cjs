#!/usr/bin/env node
'use strict'
// SARG-8H-O9b — Les rates funnel persistés par daily-stats-check doivent être
// RECALCULÉS depuis les comptes : l'endpoint Apps Script sert des
// pourcentages entiers tronqués (modal_to_cta=0 pour 1,13% réel mesuré le
// 2026-12-05 : 22 clics CTA / 1948 ouvertures). ab-eval affichait « 0% ».
// Vérifie : (1) le recalcul existe dans le générateur (source), (2) l'arith-
// métique sur les comptes réels du 05/12 donne les valeurs attendues,
// (3) les clés non dérivables restent passées depuis l'endpoint.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const src = fs.readFileSync(path.join(__dirname, '../../scripts/automation/daily-stats-check.cjs'), 'utf8')

// Le générateur n'exporte rien (main() inconditionnel) : assertions de source
// sur le bloc de recalcul + arithmétique indépendante sur comptes réels.
assert.match(src, /session_to_lock: pct\(funnel\.forecast_lock_click, funnel\.session_start\)/,
  'session_to_lock doit être recalculé depuis les comptes')
assert.match(src, /modal_to_cta: pct\(funnel\.premium_modal_cta, funnel\.premium_modal_open\)/,
  'modal_to_cta doit être recalculé depuis les comptes (pas le passthrough tronqué)')
assert.match(src, /cta_to_redirect: pct\(funnel\.checkout_redirect, funnel\.premium_modal_cta\)/,
  'cta_to_redirect doit être recalculé depuis les comptes')
assert.match(src, /\.\.\.\(funnel\.rates \|\| \{\}\)/,
  'les clés non dérivables doivent rester celles de l endpoint (spread avant les recalculs)')
assert.match(src, /d > 0\) \? Math\.round\(10000 \* n \/ d\) \/ 100 : null/,
  'le helper pct doit garder 2 décimales et null sur dénominateur nul/absent')

// Arithmétique sur les comptes réels du 2026-12-05 (daily-metrics.json) :
// sessions=20537, modalOpens=1948, modalCta=22, checkoutRedirects=22, paymentsReal=0.
const pct = (n, d) => (Number.isFinite(n) && Number.isFinite(d) && d > 0) ? Math.round(10000 * n / d) / 100 : null
assert.equal(pct(22, 1948), 1.13, 'modal_to_cta réel du 05/12 = 1.13% (l endpoint affichait 0)')
assert.equal(pct(22, 22), 100, 'cta_to_redirect = 100%')
assert.equal(pct(0, 22), 0, 'redirect_to_payment = 0 tant que payments_real (menteur connu) est à 0')
assert.equal(pct(5, 0), null, 'dénominateur nul → null, jamais Infinity/NaN persisté')

console.log('DAILY_STATS_FUNNEL_RATES PASS (recalcul depuis les comptes ; modal_to_cta 05/12 = 1.13% au lieu de 0)')
