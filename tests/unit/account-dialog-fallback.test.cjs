'use strict';
// Verrou de non-régression du dialogue « Mon accès » (PR #1556) :
// fallback VISIBLE et ACCESSIBLE pendant le chargement du chunk lazy,
// texte réel dans le DOM (jamais uniquement en CSS), FR/EN/ES,
// distinction chargement / erreur, et focus rendu au déclencheur.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..', '..');
const app = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'src', 'app-runtime.css'), 'utf8');
const sheet = fs.readFileSync(path.join(ROOT, 'src', 'AccountSheet.jsx'), 'utf8');

// 1) La feuille reste chargée en lazy (pas de régression perf).
assert.ok(/lazyWithRetry\(\(\)=>import\("\.\/AccountSheet"\)\)/.test(app),
  'AccountSheet doit rester un import lazy');

// 2) Le bloc « Mon accès » utilise les deux fallbacks explicites.
const idx = app.indexOf('{showAccount&&');
assert.ok(idx > 0, 'bloc showAccount introuvable');
const block = app.slice(idx, idx + 700);
assert.ok(block.includes('AccountErrorFallback'), 'ErrBound doit rendre le fallback d erreur explicite');
assert.ok(block.includes('AccountLoadingFallback'), 'Suspense doit rendre le fallback de chargement');

// 3) Chargement = status (jamais annoncé comme une erreur), texte dans le DOM.
assert.ok(/function AccountLoadingFallback\(\{lang\}\)\{[\s\S]{0,400}?role="status"/.test(app),
  'le chargement doit être role=status');
assert.ok(!/function AccountLoadingFallback[\s\S]{0,600}?alertdialog/.test(app),
  'le chargement ne doit pas être un alertdialog');

// 4) Erreur = alertdialog nommé + décrit + action de fermeture + Échap + backdrop.
assert.ok(/function AccountErrorFallback\(\{lang,onClose\}\)\{[\s\S]{0,900}?role="alertdialog"/.test(app),
  'l erreur doit être role=alertdialog');
for (const s of ['aria-modal="true"', 'aria-labelledby="sg-al-err-t"', 'aria-describedby="sg-al-err-d"',
  'id="sg-al-err-t"', 'id="sg-al-err-d"', 'type="button"', 'e.key==="Escape"',
  'e.target===e.currentTarget']) {
  assert.ok(app.includes(s), 'manquant dans le fallback: ' + s);
}
assert.ok(/closeRef\.current && closeRef\.current\.focus\(\)/.test(app),
  'le bouton de fermeture doit recevoir le focus');

// 5) i18n réelle FR/EN/ES (texte DOM, pas de pseudo-élément).
for (const s of ['"Mon accès"', '"My access"', '"Mi acceso"',
  '"Chargement…"', '"Loading…"', '"Cargando…"',
  '"Mon accès indisponible"', '"My access unavailable"', '"Mi acceso no disponible"',
  '"Fermer"', '"Close"', '"Cerrar"']) {
  assert.ok(app.includes(s), 'traduction manquante: ' + s);
}

// 6) Aucun texte fonctionnel dans le CSS du fallback.
const alCss = css.slice(css.indexOf('.sg-al'));
assert.ok(alCss.length > 0, 'règles .sg-al absentes');
// frontière de déclaration : ne pas confondre avec justify-content
assert.ok(!/(^|[;{\s])content\s*:/.test(alCss), 'aucun texte fonctionnel ne doit vivre en CSS');
assert.ok(alCss.includes('.sg-al-card') && alCss.includes('.sg-al-btn'),
  'la mise en page du fallback doit être stylée');

// 7) Le focus est rendu au déclencheur (défaut mesuré au cycle 1).
assert.ok(/prevFocus/.test(sheet) && /el\.focus\(\)/.test(sheet),
  'AccountSheet doit rendre le focus au déclencheur');
assert.ok(/aria-label=\{_t\(lang,"Fermer"/.test(sheet),
  'le bouton de fermeture doit rester accessible');

console.log('ACCOUNT_DIALOG_FALLBACK_TESTS PASS');
