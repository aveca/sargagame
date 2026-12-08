'use strict';
// Verrou de non-régression du dialogue « Mon accès » (PR #1556) :
// fallback VISIBLE et accessible pendant le chargement du chunk lazy,
// locales FR/EN/ES, et focus rendu au déclencheur à la fermeture.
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

// 2) Le bloc « Mon accès » porte un fallback visible et accessible.
const idx = app.indexOf('{showAccount&&');
assert.ok(idx > 0, 'bloc showAccount introuvable');
const block = app.slice(idx, idx + 500);
assert.ok(/showAccount&&<ErrBound fallback=\{<div className="sg-al"\/>\}>/.test(block),
  'ErrBound doit rendre un scrim visible .sg-al (jamais null)');
assert.ok(/<Suspense fallback=\{<div className="sg-al" role="dialog" data-l=\{lang\}\/>\}>/.test(block),
  'Suspense doit rendre un fallback role=dialog localisé');

// 3) Les textes du fallback sont localisés en CSS (zéro poids JS).
for (const sel of ['.sg-al{', '.sg-al[data-l]::before', '.sg-al[data-l]::after',
  '.sg-al[data-l="en"]::before', '.sg-al[data-l="en"]::after',
  '.sg-al[data-l="es"]::before', '.sg-al[data-l="es"]::after']) {
  assert.ok(css.includes(sel), 'CSS manquant: ' + sel);
}

// 4) Le focus est rendu au déclencheur (défaut mesuré : retombait sur body).
assert.ok(/prevFocus/.test(sheet) && /el\.focus\(\)/.test(sheet),
  'AccountSheet doit rendre le focus au déclencheur');
assert.ok(/aria-label=\{_t\(lang,"Fermer"/.test(sheet),
  'le bouton de fermeture doit rester accessible');

console.log('ACCOUNT_DIALOG_FALLBACK_TESTS PASS');
