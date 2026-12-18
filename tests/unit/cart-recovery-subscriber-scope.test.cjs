#!/usr/bin/env node
'use strict';

/**
 * cart-recovery-subscriber-scope.test.cjs
 *
 * Verrou de PORTÉE sur la relance email-only (phase « Confiance + relance »).
 *
 * DÉFAUT RÉEL, REPRODUIT le 2026-12-17 avant correction :
 *   dans scripts/automation/recover-abandoned-cart.cjs, `paidH` (le jeu de
 *   hachages des emails AYANT PAYÉ — « jamais relancer un acheteur ») était
 *   déclaré `const paidH = new Set(...)` DANS le `try` du bloc Mollie, puis lu
 *   dans le bloc SUBSCRIBERS (`paidH?.has(h)`). `paidH?.` NE protège PAS d'une
 *   variable hors portée : c'est un ReferenceError. Dès que l'appel Mollie
 *   échouait (fail-open documenté) ou que MOLLIE_KEY était absent, la relance
 *   email-only entièrement perdue :
 *     ⚠️ Subscribers recovery skip (fail-open): paidH is not defined
 *     Leads à relancer : 0 {}
 *   …pour 11 captures onsite_checkout + 9 pay_intent sur 21 jours (Supabase
 *   analytics_events). Reproduction : faux data/subscribers.json + aucune clé.
 *
 * SECOND DÉFAUT VERROUILLÉ ICI : le workflow vivant
 * (.github/workflows/sales-lifecycle-emails.yml) ne remplissait JAMAIS
 * data/subscribers.json avant la relance (gitignoré, donc absent du checkout
 * CI) → aucune des 3 sources de relance n'avait de destinataire. Le log CI du
 *   2026-12-17 le prouve : « Mollie paniers abandonnés : 0 / Leads à relancer :
 *   0 / Done. 0 relance(s) envoyée(s). » alors que le même job tourne en SEND.
 *
 * Mutation-testé : remettre `const paidH` dans le try fait échouer A1+A2+A3 ;
 * supprimer le step fetch-subscribers ou le déplacer après la relance fait
 * échouer A4/A5.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let assertions = 0;
function check(cond, msg) {
  assertions++;
  assert.ok(cond, msg);
}

const SCRIPT = 'scripts/automation/recover-abandoned-cart.cjs';
const WORKFLOW = '.github/workflows/sales-lifecycle-emails.yml';
const GITIGNORE = '.gitignore';

const src = read(SCRIPT);
const wf = read(WORKFLOW);
const gi = read(GITIGNORE);

// ── A. Portée : `paidH` déclaré AU-DESSUS des deux blocs qui le lisent ────────
const declAt = src.indexOf('let paidH = null');
check(declAt !== -1, 'A1 — paidH est déclaré (`let paidH = null`) hors du try Mollie');

const mollieBlockAt = src.indexOf('if (MOLLIE_KEY)');
const subscribersBlockAt = src.indexOf('// ── SUBSCRIBERS');
check(declAt !== -1 && mollieBlockAt !== -1 && declAt < mollieBlockAt,
  'A2 — la déclaration précède le bloc Mollie (donc visible du bloc Subscribers)');
check(subscribersBlockAt !== -1 && declAt < subscribersBlockAt,
  'A2b — la déclaration précède aussi le bloc Subscribers qui la lit');

check(!/const\s+paidH\s*=/.test(src),
  'A3 — aucun `const paidH` résiduel : la portée de bloc ne peut plus revenir');

check(/paidH\?\.has\(h\)/.test(src),
  'A4 — le bloc Subscribers lit toujours paidH via l\'optionnel (fail-open intact)');

// Le commentaire de cause doit rester dans le fichier : un correctif sans
// explication se reperdre à la prochaine réorganisation.
check(/ReferenceError/.test(src) && /paidH is not defined/.test(src),
  'A5 — la cause exacte (ReferenceError: paidH is not defined) est documentée en lieu et place');

// ── B. Workflow : la liste des destinataires EST remplie avant la relance ────
check(wf.includes('node scripts/automation/fetch-subscribers.cjs'),
  'B1 — le step fetch-subscribers existe dans sales-lifecycle-emails.yml');

const fetchAt = wf.indexOf('node scripts/automation/fetch-subscribers.cjs');
const recoverAt = wf.indexOf('node scripts/automation/recover-abandoned-cart.cjs');
check(fetchAt !== -1 && recoverAt !== -1 && fetchAt < recoverAt,
  'B2 — fetch-subscribers s\'exécute AVANT recover-abandoned-cart (sinon 0 destinataire)');

// Le step fetch doit porter la clé du service account (secret GH existant) et
// rester non bloquant : une Sheet injoignable ne doit pas tuer la relance
// Mollie/Stripe, qui, elle, n'a pas besoin de Google.
const fetchStep = wf.slice(0, fetchAt).split('- name:').pop();
check(/GOOGLE_SERVICE_ACCOUNT_JSON/.test(wf.slice(0, recoverAt)),
  'B3 — GOOGLE_SERVICE_ACCOUNT_JSON est passé à l\'étape fetch (secret GH déjà présent)');
check(/continue-on-error:\s*true/.test(fetchStep) || /continue-on-error: true/.test(wf.slice(fetchAt, recoverAt)),
  'B4 — l\'étape fetch reste non bloquante (fail-open, comme les autres étapes email)');

// ── C. RGPD : la liste brute ne doit JAMAIS entrer dans Git ──────────────────
check(/^scripts\/automation\/data\/subscribers\.json$/m.test(gi),
  'C1 — data/subscribers.json reste gitignoré (PII en clair, jamais committé)');

const COMMIT_STEP = /Commit email state markers[\s\S]*$/m.exec(wf);
check(COMMIT_STEP && !/subscribers\.json/.test(COMMIT_STEP[0]),
  'C2 — l\'étape de commit CI n\'ajoute pas subscribers.json aux marqueurs poussés');

console.log(`cart-recovery-subscriber-scope: ${assertions} assertions OK`);