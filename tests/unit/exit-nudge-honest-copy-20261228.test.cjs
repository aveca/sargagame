// Défaut vu live 2026-12-28 (fiche Grande Anse du Carbet, desktop) : après
// fermeture du paywall sans payer, le toast de rattrapage affichait un texte
// fixe « Pic sargasses en cours — un jour sans prévision peut gâcher ta
// plage. » alors que la même page affichait « 53 propres, 0 à éviter » et un
// verdict « Propre / BAIGNADE OK ». Contradiction au point exact de
// conversion fiche → modale (baseline 7 j : 5 916 fiches → 1 032 modales →
// 21 CTA pass). Le message doit citer les compteurs réels de la dernière
// mesure (filterCounts, déjà calculés pour l'île), jamais un pic saisonnier
// fixe. Aucun prix/checkout touché ; rollback ?exitnudge=0 et 1×/session
// conservés.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('exit-nudge : plus de « Pic sargasses en cours » fixe dans le toast', () => {
  const s = read('src/Sargasses_PROD.jsx');
  assert.doesNotMatch(s, /Pic sargasses en cours — un jour sans prévision/);
  assert.doesNotMatch(s, /Sargassum peak is here — one day without forecast/);
  assert.doesNotMatch(s, /Pico de sargazo en curso — un día sin pronóstico/);
});

test('exit-nudge : message conditionné aux compteurs réels filterCounts', () => {
  const s = read('src/Sargasses_PROD.jsx');
  assert.match(s, /const\[,cleanCount,,avoidCount\]=filterCounts/);
  assert.match(s, /avoidCount>0\?_t\(lang,`\$\{avoidCount\} plage/);
  assert.match(s, /à éviter à la dernière mesure — la prévision 7 jours/);
  assert.match(s, /to avoid at the last reading — the 7-day forecast/);
  assert.match(s, /a evitar en la última medición — el pronóstico de 7 días/);
  assert.match(s, /cleanCount>0\?_t\(lang,`\$\{cleanCount\} plages propres à la dernière mesure/);
  assert.match(s, /clean beaches at the last reading — get warned the day before it turns/);
  assert.match(s, /playas limpias en la última medición — recibe el aviso la víspera/);
});

test('exit-nudge : garde-fous inchangés (1×/session, rollback, jamais premium)', () => {
  const s = read('src/Sargasses_PROD.jsx');
  assert.match(s, /exitnudge=0/);
  assert.match(s, /sg_exitnudge_shown/);
  assert.match(s, /sg_premium_pass_end/);
  assert.match(s, /sg_exit_nudge_view/);
  assert.match(s, /sg_exit_nudge_click/);
});
