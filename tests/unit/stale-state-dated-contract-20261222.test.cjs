#!/usr/bin/env node
'use strict'
/**
 * Issues E2E-BLOCKING #2033/#2034/#2035 (GP/MQ/Punta Cana, run 2026-12-22
 * 02:50Z) : « explication de suspension absente » en âge ~15 h.
 * Cause racine : le critère d'audit exigeait l'écran de suspension dès 12 h,
 * en contradiction avec le contrat fondateur #2029 (12-36 h = verdict daté
 * affiché avec âge réel, suspension seulement >=36 h).
 * Correctif : audit aligné (freshnessState) + explication datée visible sur
 * la carte après fermeture du hero (wm-dated-notice).
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
const { freshnessState } = require('../../scripts/automation/user-journey-audit.cjs')
const audit = fs.readFileSync(path.join(ROOT, 'scripts/automation/user-journey-audit.cjs'), 'utf8')
const map = fs.readFileSync(path.join(ROOT, 'src/WorldMapView.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }
const obs = (ageMinutes, extra = {}) => ({ ok: true, source: 'erddap-live', stale: false, ageMinutes, ...extra })

t(freshnessState(obs(0)) === 'current', '<12h : courant')
t(freshnessState(obs(719)) === 'current', '11h59 : courant')
t(freshnessState(obs(720)) === 'dated', '12h : daté (pas de suspension)')
t(freshnessState(obs(900)) === 'dated', '15h cadence normale : daté — cas #2033/#2034/#2035')
t(freshnessState(obs(2159)) === 'dated', '35h59 : daté')
t(freshnessState(obs(2160)) === 'suspended', '36h : suspension honnête')
t(freshnessState(obs(3000)) === 'suspended', '>36h : suspension')
t(freshnessState(obs(null)) === 'suspended', 'âge inconnu : fail-closed')
t(freshnessState(obs(-5)) === 'suspended', 'âge futur : fail-closed')
t(freshnessState(obs(60, { stale: true })) === 'suspended', 'stale=true : suspension')
t(freshnessState(obs(60, { source: 'cache' })) === 'suspended', 'source non-live : suspension')
t(freshnessState({ ok: false }) === 'suspended', 'API KO : suspension')
t(freshnessState(null) === 'suspended', 'null : suspension')

t(audit.includes("if (freshState === 'suspended') {"), 'audit : écran suspension exigé seulement en suspension')
t(audit.includes("if (freshState === 'dated') {"), 'audit : état daté vérifié (explication + âge)')
t(!audit.includes('if (!observation.ok || !observation.current) {'), 'audit : ancien critère 12h retiré')
t(map.includes('data-testid="wm-dated-notice"'), 'carte : avis daté visible après fermeture hero')
t(map.includes('Verdict daté, pas en direct') && map.includes('Dated verdict, not live') && map.includes('Veredicto fechado, no en directo'),
  'avis daté FR/EN/ES, jamais présenté en direct')
t(map.includes('{wmDatedActive && ('), 'avis daté uniquement en fenêtre 12-36h')
// Âge réel en heures dans toute la fenêtre datée 12-36 h (#2059/#2063) :
// à 31 h, « il y a 31 h », jamais « il y a 1 j ».
;(async () => {
  const { formatFreshnessAge } = await import('../../src/lib/format-freshness.mjs')
  const now = Date.parse('2026-12-22T19:00:00Z')
  const at = (h) => now - h * 3_600_000
  t(formatFreshnessAge(at(23), 'fr', now) === 'il y a 23 h', 'âge 23h : heures')
  t(formatFreshnessAge(at(24), 'fr', now) === 'il y a 24 h', 'âge 24h : heures, pas 1 j')
  t(formatFreshnessAge(at(31), 'fr', now) === 'il y a 31 h', 'âge 31h FR : il y a 31 h')
  t(formatFreshnessAge(at(31), 'en', now) === '31 hrs ago', 'âge 31h EN : 31 hrs ago')
  t(formatFreshnessAge(at(31), 'es', now) === 'hace 31 h', 'âge 31h ES : hace 31 h')
  t(formatFreshnessAge(at(35), 'fr', now) === 'il y a 35 h', 'âge 35h : heures')
  t(formatFreshnessAge(at(36), 'fr', now) === 'il y a 1 j', 'âge 36h : jours (suspension)')
  console.log(n + ' checks')
})().catch((e) => { console.error(e); process.exit(1) })
