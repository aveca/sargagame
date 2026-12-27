#!/usr/bin/env node
'use strict';

/**
 * pass-legacy-cta.test.cjs — la page /pass/ (ancienne landing, mode test,
 * paywall_enabled=false) ne doit plus etre un cul-de-sac « Offre en
 * preparation » : elle route vers le paywall vivant /?paywall=1 et reste
 * hors index (noindex) tant que son comparatif statique porte d'anciens prix.
 *
 * Verrouille aussi la mesure : sg_pay_onsite_open (allowliste Supabase) est
 * reellement emis par PremiumModal, et les echecs Mollie portent un
 * diagnostic structure non-PII (http_status + reason courts).
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(REPO, 'public', 'pass', 'index.html'), 'utf8');
const modal = fs.readFileSync(path.join(REPO, 'src', 'PremiumModalBody.jsx'), 'utf8');

assert.match(html, /<meta name="robots" content="noindex, follow">/,
  'la landing /pass/ legacy doit porter noindex');
assert.match(html, /href="\/\?paywall=1&amp;utm_source=pass_legacy"/,
  'le bloc paywall-off doit proposer le paywall vivant (?paywall=1), pas un cul-de-sac');
assert.ok(!/Offre en préparation/.test(html),
  'ne plus afficher « Offre en préparation » alors que le paywall vivant vend les passes');
assert.match(html, /<section id="offers" class="offers" hidden>/,
  'les offres de la landing legacy restent masquees par defaut (fail-closed)');

assert.match(modal, /track\("sg_pay_onsite_open",\{plan:/,
  'sg_pay_onsite_open doit etre emis a l ouverture de l ecran de paiement');
assert.match(modal, /track\("sg_pay_onsite_error",\{plan,provider:"mollie",message:msg\.slice\(0,90\),http_status:_diagHttp,reason:_reason\}\)/,
  'sg_pay_onsite_error (Mollie) doit porter http_status + reason structures');
assert.match(modal, /_diagReason="create_payment:http_"\+r\.status/,
  'le reason de create_payment doit contenir le statut HTTP, jamais de PII');

console.log('OK : /pass/ route vers le paywall vivant (noindex) + mesure sg_pay_onsite_open et diagnostics structures');
