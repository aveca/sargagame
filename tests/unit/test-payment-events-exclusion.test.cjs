#!/usr/bin/env node
'use strict';

/**
 * test-payment-events-exclusion.test.cjs — garde-fou MÉTRIQUE : les paiements de
 * test (e2e) ne doivent JAMAIS compter comme conversions réelles.
 *
 * Défaut mesuré : les specs e2e créent des paymentId `test-mollie-*`
 * (tests/e2e/paywall-bypass-regression.spec.ts). Lancées contre un environnement
 * qui émet réellement vers Supabase/GA4, elles injectaient des `sg_conversion`
 * factices dans les métriques du funnel (daily-metrics.json, funnel-snapshot).
 *
 * Correctif : `track()` (src/Sargasses_PROD.jsx) sort immédiatement si
 * `params.session_id` commence par `test-mollie-`. Les vrais IDs Mollie
 * commencent par `tr_` : aucune conversion réelle ne peut matcher ce préfixe.
 *
 * ⚠️ Le premier jet filtrait sur le NOM de l'événement (`event.startsWith(...)`).
 * C'est un faux correctif : les événements s'appellent `sg_conversion`, le
 * paymentId n'est que dans `params.session_id`. Ce contrat verrouille les deux
 * pièges : mauvais champ, et garde placée après une émission.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const app = fs.readFileSync(path.join(root, 'src', 'Sargasses_PROD.jsx'), 'utf8');

// Tête de track() : du nom de la fonction à la première ligne d'émission.
const fnStart = app.indexOf('export function track');
assert.ok(fnStart > 0, 'track() introuvable dans Sargasses_PROD.jsx');
const head = app.slice(fnStart, app.indexOf('const ab=g(', fnStart));
assert.ok(head.length > 0, 'tête de track() introuvable (const ab=g absent ?)');

// ── 1. La garde existe et porte sur params.session_id ────────────────────────
const guardMatch = head.match(/if\((typeof params\.session_id===?"string"&&params\.session_id\.startsWith\("test-mollie-"\))\)return/);
assert.ok(guardMatch,
  'track() doit sortir sur `typeof params.session_id==="string" && ' +
  'params.session_id.startsWith("test-mollie-")` : sans cette garde, les ' +
  'paiements e2e contaminent sg_conversion et les métriques du funnel.');

// ── 2. Piège n°1 : ne JAMAIS filtrer sur le nom d'événement ─────────────────
assert.ok(!/event\.startsWith\("test-mollie-"\)/.test(head),
  'la garde ne doit pas porter sur le NOM de l événement : les events ' +
  's appellent sg_conversion, le paymentId est dans params.session_id. ' +
  'Un filtre sur event.startsWith("test-mollie-") ne matche jamais rien.');

// ── 3. Piège n°2 : la garde doit précéder TOUTE émission ────────────────────
const guardIdx = head.indexOf('test-mollie-');
for (const sink of ['window.gtag', 'logAnalyticsEvent', 'sendBeacon']) {
  const sinkFull = app.indexOf(sink, fnStart);
  assert.ok(sinkFull > 0, `${sink} introuvable dans track() ?`);
  assert.ok(fnStart + guardIdx < sinkFull,
    `la garde test-mollie doit être placée AVANT ${sink} : sinon l événement ' +
    'de test est émis quand même (demi-correctif).`);
}

// ── 4. Comportement : exécuter la condition réelle extraite du source ───────
const excluded = new Function('params', `return (${guardMatch[1]});`);
const cases = [
  [{ session_id: 'test-mollie-abc123' }, true, 'paymentId e2e exclu'],
  [{ session_id: 'test-mollie-' }, true, 'préfixe nu exclu'],
  [{ session_id: 'tr_8Kx2realMollie' }, false, 'vrai ID Mollie conservé'],
  [{ session_id: 'test-mollie' }, false, 'sans tiret : pas le préfixe, conservé'],
  [{ session_id: 123 }, false, 'session_id non-string conservé'],
  [{ session_id: undefined }, false, 'session_id absent conservé'],
  [{}, false, 'params vide conservé'],
];
for (const [params, want, why] of cases) {
  assert.equal(excluded(params), want, `garde test-mollie : ${why}`);
}

// ── 5. La convention e2e qui donne son sens à la garde reste vivante ────────
const spec = fs.readFileSync(
  path.join(root, 'tests', 'e2e', 'paywall-bypass-regression.spec.ts'), 'utf8');
assert.ok(/["']test-mollie-/.test(spec),
  'la spec e2e doit continuer à créer des paymentId `test-mollie-*` : c est ' +
  'la convention que la garde reconnaît. Si elle change, la garde devient muette.');

console.log('OK test-mollie-* : garde sur params.session_id, avant toute émission, vrai ID Mollie conservé');
