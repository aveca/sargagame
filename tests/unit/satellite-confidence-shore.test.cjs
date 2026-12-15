'use strict';

// Régression : satelliteConfidence doit reconnaître les méthodes shore-* (0-10km,
// échouage réel) et les traiter comme du nearby (plus proches = plus fiables).
// Avant la correction, shore-* tombait dans le `else` → base = 8 (→ 5% après
// âge pénalité), sous-cotant drastiquement les 4 nouvelles régions (Miami,
// Punta Cana, Cancún, Tulum).

const assert = require('node:assert/strict');
const { satelliteConfidence } = require('../../scripts/lib/confidence.cjs');

let assertions = 0;
function check(condition, message) {
  assertions++;
  assert.ok(condition, message);
}

// ── 1. shore-* traité comme nearby : seuils identiques ──────────────────────

check(satelliteConfidence('shore-3sh-2near-1off', 12, 1, 1) === 80,
  'shore avec ≥10 pts → base 80 (comme nearby)');
check(satelliteConfidence('shore-7sh-0near-3off', 7, 3, 1) === 72,
  'shore avec 5-9 pts → base 72 (comme nearby)');
check(satelliteConfidence('shore-2sh-1near-4off', 3, 4, 1) === 62,
  'shore avec <5 pts → base 62 (comme nearby)');

// Cohérence : shore-N et nearby-N avec le même nombre de pts donnent le même score.
const shore10 = satelliteConfidence('shore-10sh-0near-0off', 10, 0, 1);
const nearby10 = satelliteConfidence('nearby-10pts', 10, 0, 1);
check(shore10 === nearby10, 'shore-10pts == nearby-10pts (même traitement)');

const shore5 = satelliteConfidence('shore-5sh-0near-0off', 5, 0, 1);
const nearby5 = satelliteConfidence('nearby-5pts', 5, 0, 1);
check(shore5 === nearby5, 'shore-5pts == nearby-5pts (même traitement)');

const shore2 = satelliteConfidence('shore-2sh-0near-0off', 2, 0, 1);
const nearby2 = satelliteConfidence('nearby-2pts', 2, 0, 1);
check(shore2 === nearby2, 'shore-2pts == nearby-2pts (même traitement)');

// ── 2. Âge pénalité s'applique aussi à shore-* ──────────────────────────────

const shoreFresh = satelliteConfidence('shore-10sh-0near-0off', 10, 0, 1);   // 1h < 6h, pas de pénalité
const shoreStale = satelliteConfidence('shore-10sh-0near-0off', 10, 0, 20);  // 20h > 6h, pénalité
check(shoreStale < shoreFresh, 'âge pénalité réduit shore-* (20h > 6h)');
check(shoreStale === Math.max(5, 80 - Math.min(30, Math.round((20 - 6) * 2))),
  'âge pénalité shore-* : -2 par heure au-delà de 6h, cap -30');

// ── 3. Autres méthodes inchangées (pas de régression) ───────────────────────

check(satelliteConfidence('no-data', 0, 0, 1) === 8, 'no-data inchangé (8)');
check(satelliteConfidence('no-grid', 0, 0, 1) === 8, 'no-grid inchangé (8)');
check(satelliteConfidence('offshore-only-12pts', 0, 12, 1) === 55,
  'offshore-only ≥10 → 55 (inchangé)');
check(satelliteConfidence('combined-8near-4off', 8, 4, 1) === 82,
  'combined 5-9 nearby → 82 (inchangé)');

// ── 4. Borne basse 5% respectée (shore avec âge extrême ne descend pas sous 5) ─

const shoreExtreme = satelliteConfidence('shore-0sh-0near-100off', 0, 100, 100);
check(shoreExtreme >= 5, 'shore 0pts + âge 100h → ≥ 5% (plancher respecté, valeur réelle 32)');

console.log(`SATELLITE_CONFIDENCE_SHORE_TESTS PASS (${assertions} assertions)`);
