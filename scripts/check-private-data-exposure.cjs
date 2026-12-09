#!/usr/bin/env node
'use strict';

// ── check-private-data-exposure.cjs — garde CI (SG-SECURITY-001) ─────────────
//
// Contexte : le dépôt aveca/sargagame est PUBLIC. Toute donnée premium
// (prévision J+2→J+7, `_private/forecast-full.json`) présente dans l'ARBRE Git
// est lisible en clair par n'importe qui via raw.githubusercontent.com, même
// quand le serveur la protège (.htaccess Deny côté FTP, Worker + .assetsignore
// côté Cloudflare). Le serveur ne peut pas protéger ce que git publie.
//
// Cette garde échoue (exit 1) si :
//   1. un `_private/**/*.json` est suivi par git (index/HEAD) ;
//   2. un workflow Git stage explicitement ces fichiers (`git add ... _private`);
//   3. un build local (`dist/`) contient un `_private/**/*.json` (fuite d'assets) ;
//   4. `.gitignore` n'ignore plus les payloads privés (réintroduction silencieuse).
//
// Le `.htaccess` (règle Deny) reste légitime et suivi : il n'est jamais bloqué.
//
// Lecture seule : aucun fichier, index ou remote n'est modifié.
//
// Usage : node scripts/check-private-data-exposure.cjs

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

// Un payload privé = un .json sous un répertoire `_private/`.
const PRIVATE_PAYLOAD_RE = /(?:^|\/)_private\/.*\.json$/i;
// Un stage interdit dans un workflow : `git add` ciblant un _private.
const WORKFLOW_STAGE_RE = /git\s+add[^\n#]*_private/i;
// Sentinelle utilisée pour vérifier que .gitignore protège bien le chemin.
const IGNORE_PROBE = 'public/api/copernicus/mq/_private/forecast-full.json';

function isForbiddenPrivatePayload(relativePath) {
  const value = String(relativePath || '').replace(/\\/g, '/');
  if (!value) return false;
  if (!PRIVATE_PAYLOAD_RE.test(value)) return false;
  // `.htaccess` ne finit pas par .json : jamais concerné, mais on reste explicite.
  return !/\.htaccess$/i.test(value);
}

function listTrackedFiles(root = ROOT) {
  const raw = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return raw.split('\0').filter(Boolean);
}

function findTrackedPrivatePayloads(trackedFiles) {
  return trackedFiles.filter(isForbiddenPrivatePayload);
}

function walkJsonFiles(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJsonFiles(full, out);
    else if (entry.isFile() && /\.json$/i.test(entry.name)) out.push(full);
  }
  return out;
}

function findDistPrivatePayloads(root = ROOT) {
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(dist)) return [];
  return walkJsonFiles(dist)
    .map((file) => path.relative(root, file).replace(/\\/g, '/'))
    .filter(isForbiddenPrivatePayload);
}

function findWorkflowStagingViolations(root = ROOT) {
  const dir = path.join(root, '.github', 'workflows');
  let names;
  try {
    names = fs.readdirSync(dir).filter((name) => /\.ya?ml$/i.test(name));
  } catch {
    return [];
  }
  const violations = [];
  for (const name of names) {
    const file = path.join(dir, name);
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      if (WORKFLOW_STAGE_RE.test(line)) {
        violations.push({ file: '.github/workflows/' + name, line: index + 1, content: line.trim() });
      }
    });
  }
  return violations;
}

function isIgnoredByGit(relativePath, root = ROOT) {
  try {
    execFileSync('git', ['check-ignore', '-q', relativePath], { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function checkPrivateDataExposure(options = {}) {
  const root = options.root || ROOT;
  const trackedFiles = options.trackedFiles || listTrackedFiles(root);
  const tracked = findTrackedPrivatePayloads(trackedFiles);
  const distLeaks = options.distLeaks || findDistPrivatePayloads(root);
  const workflowViolations = options.workflowViolations || findWorkflowStagingViolations(root);
  const ignoreProtected = options.ignoreProtected !== undefined
    ? options.ignoreProtected
    : isIgnoredByGit(IGNORE_PROBE, root);

  const failures = [];
  if (tracked.length) failures.push('payloads privés suivis par git: ' + tracked.join(', '));
  if (distLeaks.length) failures.push('payloads privés dans dist/: ' + distLeaks.join(', '));
  if (workflowViolations.length) {
    failures.push('workflow(s) qui stag(ent) _private: ' + workflowViolations
      .map((v) => `${v.file}:${v.line}`).join(', '));
  }
  if (!ignoreProtected) failures.push('.gitignore n\'ignore plus ' + IGNORE_PROBE);

  return {
    ok: failures.length === 0,
    tracked,
    distLeaks,
    workflowViolations,
    ignoreProtected,
    failures
  };
}

function main() {
  const result = checkPrivateDataExposure();
  console.log('PRIVATE-DATA-EXPOSURE — garde dépôt public');
  console.log('  payloads _private/*.json suivis par git : ' +
    (result.tracked.length ? result.tracked.join(', ') : 'aucun ✓'));
  console.log('  payloads _private/*.json dans dist/      : ' +
    (result.distLeaks.length ? result.distLeaks.join(', ') : 'aucun ✓'));
  console.log('  workflows qui stag(ent) _private         : ' +
    (result.workflowViolations.length
      ? result.workflowViolations.map((v) => `${v.file}:${v.line}`).join(', ')
      : 'aucun ✓'));
  console.log('  .gitignore protège ' + IGNORE_PROBE + ' : ' + (result.ignoreProtected ? 'oui ✓' : 'NON ✗'));

  if (!result.ok) {
    for (const failure of result.failures) console.error('::error::' + failure);
    console.error('\nÉCHEC : la prévision premium ne doit jamais être publiée par git.');
    process.exitCode = 1;
    return;
  }
  console.log('\nOK — aucune donnée premium exposée par le dépôt.');
}

if (require.main === module) main();

module.exports = {
  PRIVATE_PAYLOAD_RE,
  IGNORE_PROBE,
  isForbiddenPrivatePayload,
  findTrackedPrivatePayloads,
  findDistPrivatePayloads,
  findWorkflowStagingViolations,
  checkPrivateDataExposure
};
