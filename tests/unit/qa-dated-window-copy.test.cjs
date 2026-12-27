// QA fondateur 2026-12-21 : observation 21 déc. 12:00 UTC (12-13 h, cadence
// quotidienne normale) affichait « Observation en retard / verdicts suspendus /
// trop ancienne » sur home, carte, modale et fiche des 6 domaines.
// Contrat fraîcheur (src/lib/format-freshness.mjs) : 12-36 h = fenêtre DATÉE
// neutre ; « en retard » seulement >=36 h ou âge inconnu. Cette garde verrouille
// la cohérence des libellés sur les 4 surfaces, sans toucher aux seuils.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('HomeHeroV2 : titre daté neutre en 12-36 h, retard seulement hors fenêtre', () => {
  const s = read('src/HomeHeroV2.jsx');
  assert.match(s, /datedWindow = satAgeH != null && satAgeH >= 12 && satAgeH < 36/);
  assert.match(s, /datedWindow \? t\.datedTitle\(bestAge\) : t\.staleTitle/);
  assert.match(s, /verdict daté, pas en retard/);
  assert.match(s, /dated verdict, not delayed/);
  assert.match(s, /veredicto fechado, sin retraso/);
});

test('WorldMapView : message daté en 12-36 h', () => {
  const s = read('src/WorldMapView.jsx');
  assert.match(s, /_dated = _ageH != null && _ageH >= 12 && _ageH < 36/);
  assert.match(s, /Dernière mesure satellite datée/);
  // le libellé retard reste pour >=36 h / inconnu
  assert.match(s, /Observation satellite en retard ou en cours de vérification/);
});

test('PremiumModal : réponse datée en 12-36 h', () => {
  const s = read('src/PassStorefront.jsx');
  assert.match(s, /satAge\s*>=\s*12\s*&&\s*satAge\s*<\s*36/);
  assert.match(s, /verdict daté, pas en direct/);
});

test('Fiche plage : « Prévision datée » en 12-36 h, suspendue seulement au-delà', () => {
  const s = read('src/Sargasses_PROD.jsx');
  assert.match(s, /satAge>=12&&satAge<36\)\?_t\(lang,"Prévision datée"/);
  assert.match(s, /verdict daté ci-dessus, prévision réactualisée à la prochaine mesure/);
});
