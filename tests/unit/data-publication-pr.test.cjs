#!/usr/bin/env node
'use strict';

// Verrou de non-régression : publication des données Copernicus via PR
// protégée. Cause racine #1777 : `git push origin HEAD:main` est refusé par la
// protection de branche (GH006, « 4 of 4 required status checks are expected »).
// Ce test échoue si le chemin redevient un push direct, si un check requis peut
// manquer sans bloquer le merge, ou si la production peut être déclenchée avant
// le merge.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  REQUIRED_CHECKS,
  REQUIRED_WORKFLOWS,
  validateDataBranch,
  validatePublishBranch,
  selectPendingApprovalRuns,
  evaluateRequiredChecks,
  decideMerge,
  decideAgainstLive,
  decideEarlyPublication,
  decideDeploy,
} = require('../../scripts/lib/data-publication-pr.cjs');

// ── 1. Les 4 checks exigés par la protection de main (lus le 2026-12-14) ──
assert.deepEqual([...REQUIRED_CHECKS], ['test-frontend', 'perf', 'lighthouse-report', 'e2e-funnel'],
  'les 4 checks requis par la protection de main ne doivent jamais être réduits');

// ── 2. Branches de publication ─────────────────────────────────────────────
assert.equal(validateDataBranch('data/copernicus-123456-1').ok, true);
assert.equal(validateDataBranch('data/copernicus-1').ok, true);
for (const bad of ['main', 'master', '', null, 'agent/coding/x', 'data/other-1', 'data/copernicus-1; rm -rf /']) {
  assert.equal(validateDataBranch(bad).ok, false, `branche refusée attendue : ${bad}`);
}
assert.match(validateDataBranch('main').reason, /jamais directement sur main/);

// 2b. Branches de publication des workflows hebdomadaires (jamais main).
assert.equal(validatePublishBranch('chore/weekly-optimize-123-1', ['chore/weekly-optimize-']).ok, true);
assert.equal(validatePublishBranch('chore/weekly-seo-456-1', 'chore/weekly-seo-').ok, true);
for (const bad of ['main', 'master', '', null, 'chore/weekly-optimize-', 'chore/weekly-optimize-1; rm -rf /', 'chore/weekly-optimize-../main', 'agent/coding/x', '/chore/weekly-optimize-1']) {
  assert.equal(validatePublishBranch(bad, ['chore/weekly-optimize-']).ok, false, `branche hebdo refusée attendue : ${bad}`);
}
assert.equal(validatePublishBranch('chore/weekly-optimize-1', []).ok, false, 'aucun préfixe => refus');
assert.match(validatePublishBranch('main', ['chore/weekly-optimize-']).reason, /jamais directement sur main/);

// ── 3. Évaluation des checks ──────────────────────────────────────────────
const run = (name, status, conclusion, started) => ({
  name, status, conclusion, started_at: started || '2026-12-14T10:00:00Z',
});
const allGreen = REQUIRED_CHECKS.map((n) => run(n, 'completed', 'success'));

let ev = evaluateRequiredChecks(allGreen);
assert.equal(ev.ready, true);
assert.deepEqual([...ev.passed].sort(), [...REQUIRED_CHECKS].sort());

// Un check MANQUANT n'est jamais un succès.
ev = evaluateRequiredChecks(allGreen.filter((r) => r.name !== 'e2e-funnel'));
assert.equal(ev.ready, false);
assert.deepEqual(ev.missing, ['e2e-funnel']);

// Un check en échec bloque.
ev = evaluateRequiredChecks(allGreen.map((r) => r.name === 'perf' ? run('perf', 'completed', 'failure') : r));
assert.equal(ev.ready, false);
assert.deepEqual(ev.failed, [{ name: 'perf', conclusion: 'failure' }]);

// Un check en cours bloque.
ev = evaluateRequiredChecks(allGreen.map((r) => r.name === 'test-frontend' ? run('test-frontend', 'in_progress', null) : r));
assert.equal(ev.ready, false);
assert.deepEqual(ev.pending, ['test-frontend']);

// `neutral` / `skipped` ne valent PAS un succès pour un check requis.
for (const conclusion of ['neutral', 'skipped', 'cancelled', 'timed_out']) {
  ev = evaluateRequiredChecks(allGreen.map((r) => r.name === 'lighthouse-report' ? run('lighthouse-report', 'completed', conclusion) : r));
  assert.equal(ev.ready, false, `${conclusion} ne doit pas être accepté`);
}

// Le run le PLUS RÉCENT fait foi : un ancien succès ne masque pas un échec récent.
const staleThenFailed = [
  run('e2e-funnel', 'completed', 'success', '2026-12-14T09:00:00Z'),
  run('e2e-funnel', 'completed', 'failure', '2026-12-14T10:00:00Z'),
];
ev = evaluateRequiredChecks(staleThenFailed);
assert.equal(ev.failed.some((f) => f.name === 'e2e-funnel'), true, 'un échec récent doit l\'emporter sur un succès ancien');

// ── 4. Merge : uniquement 4 checks verts + SHA exact + base main ───────────
const greenChecks = evaluateRequiredChecks(allGreen);
const sha = 'a'.repeat(40);
assert.equal(decideMerge({ checks: greenChecks, prHeadSha: sha, expectedSha: sha, baseBranch: 'main' }).allowed, true);
assert.equal(decideMerge({ checks: greenChecks, prHeadSha: sha, expectedSha: 'b'.repeat(40), baseBranch: 'main' }).allowed, false);
assert.equal(decideMerge({ checks: greenChecks, prHeadSha: sha, expectedSha: sha, baseBranch: 'develop' }).allowed, false);
assert.equal(decideMerge({ checks: evaluateRequiredChecks([]), prHeadSha: sha, expectedSha: sha, baseBranch: 'main' }).allowed, false);

// ── 5. Déploiement : jamais avant le merge, jamais sans main au SHA fusionné ─
assert.equal(decideDeploy({ merged: false, mergeSha: sha, mainSha: sha }).allowed, false);
assert.equal(decideDeploy({ merged: true, mergeSha: sha, mainSha: 'c'.repeat(40) }).allowed, false);
assert.equal(decideDeploy({ merged: true, mergeSha: sha, mainSha: sha }).allowed, true);

// ── 5b. Anti-régression : jamais écraser une observation plus récente ──────
const OLD = '2026-12-10T12:00:00Z';
const MID = '2026-12-11T12:00:00Z';
const NEW = '2026-12-12T12:00:00Z';
assert.equal(decideAgainstLive({ candidateTimestamp: NEW, mainTimestamp: OLD }).allowed, true);
assert.equal(decideAgainstLive({ candidateTimestamp: MID, mainTimestamp: NEW }).allowed, false);
assert.equal(decideAgainstLive({ candidateTimestamp: MID, mainTimestamp: NEW }).alreadyPublished, true);
assert.equal(decideAgainstLive({ candidateTimestamp: NEW, mainTimestamp: NEW }).allowed, false,
  'republier la même observation est inutile');
assert.equal(decideAgainstLive({ candidateTimestamp: NEW, mainTimestamp: null }).allowed, true,
  'main sans observation comparable ne bloque pas');
assert.equal(decideAgainstLive({ candidateTimestamp: null, mainTimestamp: OLD }).allowed, false,
  'une observation candidate non datée n\'est jamais publiée');

// ── 5b-bis. Garde anticipée : même sémantique, avant PR + 4 checks ────────
// Mesuré 2026-12-15→22 : 53/60 PR de données étaient des republications
// fermées non fusionnées après ~4 min de checks. La décision anticipée doit
// aboutir exactement aux mêmes issues que la garde post-checks.
assert.equal(decideEarlyPublication({ candidateTimestamp: NEW, mainTimestamp: OLD }).action, 'proceed',
  'une observation plus récente passe à la PR protégée');
assert.equal(decideEarlyPublication({ candidateTimestamp: NEW, mainTimestamp: NEW }).action,
  'skip-already-published', 'republier la même observation est évité avant PR/checks');
assert.equal(decideEarlyPublication({ candidateTimestamp: MID, mainTimestamp: NEW }).action,
  'skip-already-published', 'une observation plus ancienne que main est évitée avant PR/checks');
assert.equal(decideEarlyPublication({ candidateTimestamp: NEW, mainTimestamp: null }).action, 'proceed',
  'main sans observation comparable ne bloque pas');
assert.equal(decideEarlyPublication({ candidateTimestamp: null, mainTimestamp: OLD }).action, 'fail',
  'une observation candidate non datée échoue avant PR, jamais publiée');

// ── 5c. Approbation des runs `pull_request` en attente ────────────────────
// Prouvé sur #1799 : sans approbation, ces runs maintiennent les 4 contextes
// requis en « expected » et le merge est refusé (HTTP 405) même quand des runs
// `workflow_dispatch` réussissent sur le même SHA exact.
const HEAD = 'd'.repeat(40);
const prRun = (over) => ({
  id: 1, event: 'pull_request', head_sha: HEAD, status: 'completed',
  conclusion: 'action_required', path: '.github/workflows/ci-tests.yml', ...over,
});
let pending = selectPendingApprovalRuns([
  prRun({ id: 10 }),
  prRun({ id: 11, path: '.github/workflows/perf-budget.yml' }),
  prRun({ id: 12, path: '.github/workflows/e2e-funnel.yml' }),
], HEAD);
assert.deepEqual(pending.map((r) => r.id).sort(), [10, 11, 12], 'les runs pull_request en attente des workflows requis doivent être approuvés');
assert.deepEqual(pending.map((r) => r.path).sort(), ['ci-tests.yml', 'e2e-funnel.yml', 'perf-budget.yml']);

// Jamais : un run réussi, un autre SHA, un autre événement, un workflow non requis.
assert.deepEqual(selectPendingApprovalRuns([
  prRun({ id: 20, conclusion: 'success' }),
  prRun({ id: 21, head_sha: 'e'.repeat(40) }),
  prRun({ id: 22, event: 'workflow_dispatch' }),
  prRun({ id: 23, path: '.github/workflows/regional-beach-index.yml' }),
  prRun({ id: 24, conclusion: 'failure' }),
], HEAD), [], 'aucun run hors périmètre ne doit être approuvé');

// Déjà en cours (approbation faite) : plus rien à approuver.
assert.deepEqual(selectPendingApprovalRuns([prRun({ id: 30, status: 'in_progress', conclusion: null })], HEAD), []);
assert.deepEqual(selectPendingApprovalRuns([], HEAD), []);
assert.deepEqual(selectPendingApprovalRuns(null, HEAD), []);
// Les 4 checks requis couvrent exactement les workflows requis.
assert.deepEqual([...REQUIRED_WORKFLOWS.flatMap((w) => [...w.checks])].sort(), [...REQUIRED_CHECKS].sort());

// ── 6. Contrat des workflows : aucun push direct sur main ─────────────────
const root = path.resolve(__dirname, '../..');
for (const file of ['data-refresh.yml', 'daily-copernicus.yml']) {
  const text = fs.readFileSync(path.join(root, '.github/workflows', file), 'utf8');
  // Périmètre strict : le bloc de publication Copernicus (id: publish → id: publish_pr).
  const start = text.indexOf('id: publish');
  const end = text.indexOf('id: publish_pr');
  assert.ok(start > 0 && end > start, `${file} : bloc de publication introuvable`);
  const publishBlock = text.slice(start, end);
  assert.equal(/HEAD:main/.test(publishBlock), false, `${file} ne doit plus pousser sur main`);
  assert.equal(/git push origin "HEAD:\$BRANCH"/.test(publishBlock), false, `${file} ne doit plus pousser sur une branche variable non contrôlée`);
  assert.match(publishBlock, /git push -u origin "HEAD:\$BRANCH"/, `${file} doit pousser la branche de données`);
  assert.match(publishBlock, /data\/copernicus-\$\{GITHUB_RUN_ID\}/, `${file} doit nommer une branche de données unique`);
  assert.match(text, /run: node scripts\/automation\/publish-data-pr\.cjs/, `${file} doit passer par la PR protégée`);
}

// 6b. Contrat des workflows hebdomadaires : jamais de push direct sur main,
// publication via branche dédiée + PR protégée, certification authentifiée.
for (const [file, prefix] of [['weekly-optimize.yml', 'chore/weekly-optimize-'], ['weekly-seo-automation.yml', 'chore/weekly-seo-']]) {
  const text = fs.readFileSync(path.join(root, '.github/workflows', file), 'utf8');
  assert.equal(/git push origin "HEAD:\$BRANCH"/.test(text), false, `${file} ne doit plus pousser sur main via HEAD:$BRANCH`);
  assert.equal(/git push origin "HEAD:main"/.test(text), false, `${file} ne doit jamais pousser sur main`);
  assert.equal(/if git push origin "HEAD:\$BRANCH"/.test(text), false, `${file} ne doit plus avoir de boucle de push direct`);
  assert.ok(text.includes('git push -u origin "HEAD:refs/heads/$BRANCH"'), `${file} doit pousser une branche dédiée`);
  assert.ok(text.includes(prefix), `${file} doit nommer une branche ${prefix}*`);
  assert.match(text, /run: node scripts\/automation\/publish-data-pr\.cjs/, `${file} doit passer par la PR protégée`);
  assert.match(text, new RegExp(`PUBLISH_BRANCH_PREFIXES:\\s*'${prefix.replace(/\//g, '\\/')}'`), `${file} doit déclarer son préfixe autorisé`);
  assert.match(text, /Certification gate \(deploy\)[\s\S]{0,400}GITHUB_TOKEN:\s*\$\{\{\s*secrets\.GITHUB_TOKEN\s*\}\}/, `${file} doit fournir GITHUB_TOKEN au gate de certification`);
}

console.log('DATA_PUBLICATION_PR_CONTRACT PASS');
