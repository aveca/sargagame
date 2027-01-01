#!/usr/bin/env node
'use strict';
/**
 * sg-payments-deploy-isolation.test.cjs — contrat P0 (2026-12-22) : une livraison
 * front ne peut PLUS redéployer implicitement le Worker paiement `sg-payments`.
 *
 * PREUVE DU DÉFAUT (run 51190519906, push front #2090 sur main) :
 *   cloudflare-production.yml executait `deploy-sg-payments`
 *   -> `npx wrangler deploy --keep-vars` sur workers/sg-payments, SANS aucune
 *      detection de changement. Tout merge front redeployait la caisse.
 *
 * ARCHITECTURE VERROUILLEE ICI :
 *   - cloudflare-production.yml ne contient plus AUCUN deploiement sg-payments ;
 *   - .github/workflows/sg-payments.yml isole le Worker :
 *       push / pull_request workers/sg-payments/** -> dry-run seulement (aucun deploiement) ;
 *       deploiement reel -> workflow_dispatch + confirmation explicite.
 *
 * Les 8 scenarios exiges par la mission sont chacun vérifiés ci-dessous.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const WF = path.join(ROOT, '.github', 'workflows');
const read = (f) => fs.readFileSync(path.join(WF, f), 'utf8');

const production = read('cloudflare-production.yml');
const payment = read('sg-payments.yml');
// Le YAML hors commentaires : les commentaires EXPLIQUENT l'isolement (ils
// citent volontairement sg-payments / --keep-vars) et ne doivent pas compter
// comme du comportement.
const stripComments = (s) => s.split(/\r?\n/).map((l) => l.replace(/(^|\s)#.*$/, '')).join('\n');
const productionCode = stripComments(production);

// ── 1-4. CSS / React / documentation / SEO regional ne peuvent pas deployer
// le paiement : cloudflare-production.yml n'a plus AUCUN deploiement caisse,
// quel que soit le chemin. Un push front ne peut donc plus l'atteindre, ni
// directement ni par `needs`. ─────────────────────────────────────────────────
assert.ok(!/^\s*deploy-sg-payments:/m.test(productionCode),
  'cloudflare-production.yml ne doit plus definir le job deploy-sg-payments');
assert.ok(!/--keep-vars/.test(productionCode),
  'cloudflare-production.yml ne doit plus executer de deploiement du Worker paiement (--keep-vars)');
assert.ok(!/working-directory:\s*workers\/sg-payments/.test(productionCode),
  'cloudflare-production.yml ne doit plus operer dans workers/sg-payments');
assert.ok(!/needs:[^\n]*deploy-sg-payments/.test(productionCode),
  'aucun job de production ne doit dependre d un deploiement paiement');

// ── 5. Modification d'un fichier Worker paiement -> workflow paiement ISOLE ──
const paymentTrigger = payment.slice(payment.indexOf('on:'), payment.indexOf('permissions:'));
assert.match(paymentTrigger, /push:[\s\S]*?paths:\s*\n(\s*-\s*'[^']+'\s*\n)+/,
  'sg-payments.yml doit declarer push.paths');
const pushBlock = paymentTrigger.match(/push:[\s\S]*?(?=\n  pull_request:|$)/)?.[0] || '';
const pushPaths = Array.from(pushBlock.matchAll(/^\s*-\s*'([^']+)'\s*$/gm), (m) => m[1]);
assert.deepEqual(pushPaths, ['workers/sg-payments/**'],
  'push.paths doit etre EXACTEMENT workers/sg-payments/** : aucun autre chemin ne doit pouvoir declencher ce workflow');

// Une PR ne lance que le dry-run isole, jamais le job deploiement.
const pullRequestBlock = paymentTrigger.match(/pull_request:[\s\S]*?(?=\n  workflow_dispatch:|$)/)?.[0] || '';
assert.match(pullRequestBlock, /branches:\s*\[main\]/,
  'les PR vers main doivent valider le Worker paiement');
assert.deepEqual(
  Array.from(pullRequestBlock.matchAll(/^\s*-\s*'([^']+)'\s*$/gm), (m) => m[1]),
  ['workers/sg-payments/**'],
  'pull_request.paths doit rester limite au Worker paiement');
assert.doesNotMatch(paymentTrigger, /^\s*(schedule|workflow_run):/m,
  'sg-payments.yml ne doit pas etre declenche par schedule ou workflow_run');

// ── 6. Declenchement manuel front -> aucun deploiement paiement : deja prouve
// ci-dessus (plus de job paiement dans le workflow front, meme dispatche). ───
assert.match(paymentTrigger, /workflow_dispatch:/,
  'sg-payments.yml garde un declenchement manuel explicite');

// ── Le deploiement reel exige une autorisation explicite ────────────────────
const deployJob = payment.slice(payment.indexOf('  deploy:'));
assert.match(deployJob, /if:[^\n]*github\.event_name == 'workflow_dispatch'/,
  'le job deploy ne doit JAMAIS tourner sur un push');
assert.match(deployJob, /github\.event\.inputs\.confirm == 'deploy-sg-payments'/,
  'le job deploy exige la confirmation explicite `deploy-sg-payments`');
assert.match(deployJob, /vars\.CLOUDFLARE_DEPLOY_ENABLED == 'true'/,
  'le job deploy reste conditionne a CLOUDFLARE_DEPLOY_ENABLED');

// ── 8. Absence de token ou de configuration -> fail-closed ──────────────────
const failClosedIdx = deployJob.indexOf('CLOUDFLARE_API_TOKEN manquant');
const realDeployIdx = deployJob.indexOf('wrangler@latest deploy --keep-vars');
assert.ok(failClosedIdx > 0, 'le job deploy doit refuser explicitement un jeton manquant');
assert.ok(realDeployIdx > failClosedIdx,
  'le controle fail-closed du jeton doit preceder le deploiement reel');

// ── Runbook : dry-run AVANT tout deploiement reel, --keep-vars, jamais --route ─
const dryRunIdx = payment.indexOf('--dry-run --keep-vars');
assert.ok(dryRunIdx > 0 && dryRunIdx < payment.indexOf('wrangler@latest deploy --keep-vars'),
  'un dry-run doit exister avant le deploiement reel (contrat .ai/runbooks/sg-payments-deploy.md)');
assert.ok(!/--route/.test(payment), 'jamais --route (runbook)');

// ── 7. Deploiements regionaux preserves : les six regions restent deployees ─
assert.match(production, /region: \[mq, gp, florida, puntacana, rivieramaya, tulum\]/,
  'la matrice regionale des six regions doit rester intacte');
for (const project of ['sargagame', 'sargagame-gp', 'sargagame-florida', 'sargagame-puntacana', 'sargagame-rivieramaya', 'sargagame-tulum']) {
  assert.ok(production.includes(`project: ${project}`), `projet Pages preserve : ${project}`);
}
assert.match(production, /^\s*deploy-pages:/m, 'le job deploy-pages doit rester present');
assert.match(production, /^\s*post-deploy-verify:/m, 'le job post-deploy-verify doit rester present');
assert.match(production, /^\s*verify-fleet:/m, 'le job verify-fleet doit rester present');
assert.match(production, /Deploy Worker$|name: Deploy Worker/m,
  'le deploiement Worker REGIONAL (six domaines) doit rester present');

// ── Aucun autre workflow ne deploie le Worker paiement ──────────────────────
const offenders = [];
for (const f of fs.readdirSync(WF).filter((f) => /\.ya?ml$/.test(f))) {
  if (f === 'sg-payments.yml') continue;
  const src = stripComments(read(f));
  // Un deploiement = wrangler deploy (hors dry-run) depuis workers/sg-payments,
  // ou une reference de travail dans ce dossier.
  if (/working-directory:\s*workers\/sg-payments/.test(src)) offenders.push(f + ' (working-directory)');
  if (/wrangler[^\n]*deploy(?![^\n]*--dry-run)[^\n]*/.test(src) && /workers\/sg-payments/.test(src)) offenders.push(f + ' (wrangler deploy)');
}
assert.deepEqual(offenders, [],
  'seul .github/workflows/sg-payments.yml peut deployer le Worker paiement : ' + offenders.join(', '));

console.log('OK 1-4: CSS/React/docs/SEO -> aucun deploiement paiement (job retire du workflow front)');
console.log('OK 5: changement workers/sg-payments/** -> workflow paiement isole (validation dry-run)');
console.log('OK 6: dispatch manuel front -> aucun deploiement paiement');
console.log('OK 7: six regions toujours deployees (matrice + projets Pages preserves)');
console.log('OK 8: jeton/config absents -> fail-closed avant tout deploiement reel');
console.log('OK: deploiement reel = dispatch confirme uniquement, dry-run avant, --keep-vars, jamais --route');
