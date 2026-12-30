#!/usr/bin/env node
'use strict'

/**
 * is-new-region.test.cjs — Verrouille la dérivation du gate IS_NEW_REGION.
 *
 * Règle (vite.config.js:79) :
 *   IS_NEW_REGION = !!(REGION && REGION.id !== 'mq' && REGION.id !== 'gp')
 *
 * Conséquences :
 *   • mq / gp → faux (chemin historique préservé, byte-identique)
 *   • toute autre région (florida, puntacana, rivieramaya…) → vrai
 *   • REGION absent / null → faux (build par défaut mq)
 *
 * Ce gate pilote l'injection __IS_NEW_REGION__ dans le build Vite et le runtime
 * (Sargasses_PROD.jsx lit `IS_NEW_REGION` via __IS_NEW_REGION__). Une dérivation
 * fausse = données étrangères embarquées dans les bundles MQ/GP (régression
 * bundle budget) ou SEO pages non générées pour les nouvelles régions.
 */

const assert = require('node:assert/strict')

// Reproduction exacte de la logique vite.config.js:79
function isNewRegion(region) {
  return !!(region && region.id !== 'mq' && region.id !== 'gp')
}

let n = 0
function test(name, fn) {
  n++
  try { fn(); console.log(`  ✓ ${name}`) } catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1 }
}

// ── 1. Régions cœur : IS_NEW_REGION doit être faux (pas de build dédié) ──
test('mq → IS_NEW_REGION = false (chemin historique préservé)', () => {
  assert.strictEqual(isNewRegion({ id: 'mq', name: 'Martinique' }), false)
})
test('gp → IS_NEW_REGION = false (chemin historique préservé)', () => {
  assert.strictEqual(isNewRegion({ id: 'gp', name: 'Guadeloupe' }), false)
})

// ── 2. Nouvelles régions : IS_NEW_REGION doit être vrai ──
test('florida → IS_NEW_REGION = true (build dédié mono-région)', () => {
  assert.strictEqual(isNewRegion({ id: 'florida', name: 'Florida' }), true)
})
test('puntacana → IS_NEW_REGION = true', () => {
  assert.strictEqual(isNewRegion({ id: 'puntacana', name: 'Punta Cana' }), true)
})
test('rivieramaya → IS_NEW_REGION = true', () => {
  assert.strictEqual(isNewRegion({ id: 'rivieramaya', name: 'Riviera Maya' }), true)
})
test('tulum → IS_NEW_REGION = true', () => {
  assert.strictEqual(isNewRegion({ id: 'tulum', name: 'Tulum' }), true)
})
test('bahamas → IS_NEW_REGION = true', () => {
  assert.strictEqual(isNewRegion({ id: 'bahamas', name: 'Bahamas' }), true)
})

// ── 3. Cas limites ──
test('REGION = null → IS_NEW_REGION = false (défaut build mq)', () => {
  assert.strictEqual(isNewRegion(null), false)
})
test('REGION = undefined → IS_NEW_REGION = false', () => {
  assert.strictEqual(isNewRegion(undefined), false)
})
test('REGION sans champ id -> IS_NEW_REGION = true (id indefini nest ni mq ni gp)', () => {
  assert.strictEqual(isNewRegion({ name: 'Inconnu' }), true)
})

console.log(`\nis-new-region.test.cjs : ${n} test(s)`)
