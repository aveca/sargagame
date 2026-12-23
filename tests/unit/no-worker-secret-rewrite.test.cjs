#!/usr/bin/env node
'use strict';
/**
 * no-worker-secret-rewrite.test.cjs — contrat P0 (2026-12-23, decision fondateur) :
 * « les secrets paiement vivent au dashboard, plus aucune reecriture a chaque
 * livraison front ».
 *
 * AVANT : le job regional `deploy` de cloudflare-production.yml executait
 *   `wrangler secret put MOLLIE_API_KEY / SUPABASE_SERVICE_KEY / MOLLIE_WEBHOOK_SECRET`
 * apres chaque deploiement front -> 3 secrets paiement reecrits sur les 6 Workers
 * regionaux a CHAQUE livraison, et les valeurs transitaient par l'environnement
 * du job front.
 *
 * APRES : ce workflow ne contient plus aucun `wrangler secret put`, et les
 * secrets paiement ne sont plus passes a l'environnement du job de deploiement
 * regional. MOLLIE_WEBHOOK_SECRET reste requis par scripts/write-mollie-config.cjs
 * (configuration PHP, pas un secret Worker) - verifie ci-dessous.
 *
 * Aucune valeur de secret n'est lue, affichee ni copiee par ce test : il ne
 * verifie que la FORME des workflows.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const WF = path.join(ROOT, '.github', 'workflows');
const read = (f) => fs.readFileSync(path.join(WF, f), 'utf8');
const stripComments = (s) => s.split(/\r?\n/).map((l) => l.replace(/(^|\s)#.*$/, '')).join('\n');

const production = read('cloudflare-production.yml');
const productionCode = stripComments(production);

// ── 1. Plus aucune ecriture de secret Worker dans le workflow front ────────
assert.ok(!/wrangler[^\n]*secret put/.test(productionCode),
  'cloudflare-production.yml ne doit plus executer `wrangler secret put` : les ' +
  'secrets paiement vivent au dashboard (decision fondateur 2026-12-23).');
assert.ok(!/Configure Worker secrets/.test(productionCode),
  'l etape « Configure Worker secrets » doit avoir disparu du workflow front.');

// ── 2. Les secrets paiement ne transitent plus par le job de deploiement ───
const deployStart = productionCode.indexOf('  deploy:');
const deployPagesStart = productionCode.indexOf('  deploy-pages:');
assert.ok(deployStart > 0 && deployPagesStart > deployStart, 'jobs deploy / deploy-pages introuvables');
const deployJob = productionCode.slice(deployStart, deployPagesStart);
assert.ok(!/MOLLIE_API_KEY:/.test(deployJob),
  'MOLLIE_API_KEY ne doit plus etre passe a l environnement du job deploy.');
assert.ok(!/SUPABASE_SERVICE_KEY:/.test(deployJob),
  'SUPABASE_SERVICE_KEY ne doit plus etre passe a l environnement du job deploy.');
// Seule exception documentee : la config PHP generee par write-mollie-config.cjs.
assert.ok(/MOLLIE_WEBHOOK_SECRET:/.test(deployJob),
  'MOLLIE_WEBHOOK_SECRET reste requis par scripts/write-mollie-config.cjs (config PHP)');
assert.ok(/write-mollie-config\.cjs/.test(deployJob),
  'la config PHP Mollie reste generee (seul usage legitime du webhook secret ici)');

// ── 3. Aucun secret affiche (jamais echo/printf d une valeur de secret) ────
assert.ok(!/printf[^\n]*\$(MOLLIE|SUPABASE)/.test(productionCode),
  'aucune valeur de secret ne doit etre imprimee (printf $MOLLIE_ / $SUPABASE_)');
assert.ok(!/echo[^\n]*\$(MOLLIE|SUPABASE)/.test(productionCode),
  'aucune valeur de secret ne doit etre affichee (echo $MOLLIE_ / $SUPABASE_)');

// ── 4. Non-declenchement : le workflow isole du paiement ne reecrit rien et ─
// n exige aucun secret en clair (fail-closed par configuration du dashboard).
const payment = stripComments(read('sg-payments.yml'));
assert.ok(!/secret put/.test(payment),
  'sg-payments.yml ne doit jamais reecrire de secret (--keep-vars seulement).');
assert.ok(/--keep-vars/.test(payment),
  'sg-payments.yml doit conserver --keep-vars (les secrets du dashboard sont preserves).');

// ── 5. Aucun autre workflow front ne reecrit les secrets du Worker paiement ─
const offenders = [];
for (const f of fs.readdirSync(WF).filter((x) => /\.ya?ml$/.test(x))) {
  if (f === 'cloudflare-production.yml') continue;
  const src = stripComments(read(f));
  if (/secret put[^\n]*(MOLLIE_API_KEY|SUPABASE_SERVICE_KEY)/.test(src)) offenders.push(f);
}
assert.deepEqual(offenders, [],
  'aucun autre workflow ne doit reecrire les secrets paiement du Worker : ' + offenders.join(', '));

console.log('OK: plus aucune reecriture de secret paiement sur livraison front (dashboard = source unique)');
console.log('OK: MOLLIE_API_KEY / SUPABASE_SERVICE_KEY hors environnement du job deploy');
console.log('OK: MOLLIE_WEBHOOK_SECRET conserve uniquement pour la config PHP');
console.log('OK: aucune valeur de secret affichee ; sg-payments.yml reste en --keep-vars');
