'use strict';

// Régression (SARG-SCIENTIFIC-EXCELLENCE-20261215-01) : une prévision ne peut
// pas afficher une confiance SUPÉRIEURE à celle de l'observation J+0 dont elle
// dérive. Avant la correction, forecastConfidence recevait baseConf mais ne
// l'utilisait QUE pour le jour 0 : une lecture sans donnée (satelliteConfidence
// 'no-data' = 8) produisait un J+1 à 38 % (4,75× l'observation). Le plancher
// calme+propre et l'exception mémoire respectaient déjà la borne ; la courbe
// d'horizon brute l'ignorait. Ce test échoue sur l'ancien code (mutation).

const assert = require('node:assert/strict');
const {
  satelliteConfidence,
  forecastConfidence,
  regimeAdjustedConfidence,
} = require('../../scripts/lib/confidence.cjs');
const { buildHonestForecast } = require('../../scripts/lib/forecast.cjs');

let assertions = 0;
function check(condition, message) {
  assertions++;
  assert.ok(condition, message);
}

// ── 1. Invariant : confiance prévue ≤ confiance de l'observation J+0 ─────────
// Toutes les combinaisons de bonus (vent / signal d'arrivée) et d'horizons.
for (const base of [5, 8, 20, 32, 38, 40, 60, 85, 95]) {
  for (let day = 1; day <= 6; day++) {
    for (const wind of [false, true]) {
      for (const arrival of [false, true]) {
        const { confidence } = forecastConfidence(day, base, wind, arrival);
        check(confidence <= base,
          `J+${day} conf ${confidence} > observation ${base} (vent=${wind}, arrivée=${arrival})`);
      }
    }
  }
}

// ── 2. Pas de sur-plafonnage : au-dessus de la courbe, la courbe est intacte ─
// (base 60 et base 95 donnent la même valeur J+1 => le plafond ne mord pas)
check(forecastConfidence(1, 60, false, false).confidence === forecastConfidence(1, 95, false, false).confidence,
  'base ≥ courbe : le plafond ne change pas la valeur J+1');
check(forecastConfidence(1, 95, true, true).confidence === forecastConfidence(1, 60, true, true).confidence,
  'base ≥ courbe : le plafond ne change pas la valeur J+1 avec bonus');

// ── 3. Chaîne réelle no-data : satelliteConfidence → forecast ───────────────
const noDataConf = satelliteConfidence('no-data', 0, 0, 1);
check(noDataConf === 8, 'lecture sans donnée = confiance 8 (plancher honnête)');

const beach = { id: 't', lat: 16.0, lng: -61.4, island: 'gp', coast: 'atlantic', coastNormal: 170 };
const calmHist = [];
for (let k = 0; k < 7; k++) {
  calmHist.push({ date: `2026-06-0${k + 1}`, levels: [{ id: 't', afai: 0.07, status: 'clean' }] });
}
const noDataWeek = buildHonestForecast(
  [{ id: 't', afai: 0.05, status: 'clean', confidence: noDataConf }],
  null, calmHist, [beach], null, null, null,
).t;
check(noDataWeek.forecast[0].confidence === noDataConf, 'J+0 = confiance de l’observation (8)');
for (const d of noDataWeek.forecast.slice(1)) {
  check(d.confidence <= noDataConf, `${d.day} conf ${d.confidence} > observation ${noDataConf}`);
}

// ── 4. Une observation saine garde sa courbe calibrée (pas de régression) ──
const healthyWeek = buildHonestForecast(
  [{ id: 't', afai: 0.08, status: 'clean', confidence: 85 }],
  null, calmHist, [beach], null, null, null,
).t;
check(healthyWeek.forecast[4].confidence >= 45,
  'calme+propre J+4 : plancher horizon conservé (≥45)');

// ── 5. Le plancher par régime ne dépasse jamais l'observation ───────────────
const floored = regimeAdjustedConfidence(10, 'calm', 'clean', 2, { allowFloor: true, baseConf: 20 });
check(floored <= 20, `plancher borné par l’observation (${floored} ≤ 20)`);

// ── 6. Mémoire de plage : jamais plus confiant que l'observation mémoire ────
const memoryWeek = buildHonestForecast(
  [{ id: 't', afai: 0.05, status: 'clean', confidence: 12, beachMemory: true, source: 'memory' }],
  null, calmHist, [beach], null, null, null,
).t;
for (const d of memoryWeek.forecast.slice(1)) {
  check(d.confidence <= 12, `mémoire ${d.day} conf ${d.confidence} > observation 12`);
}

console.log(`FORECAST_CONFIDENCE_CAP_TESTS PASS (${assertions} assertions)`);
