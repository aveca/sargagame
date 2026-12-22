'use strict';

// scripts/lib/data-publication-pr.cjs — logique pure de la publication des
// données Copernicus via PR (branche `main` protégée : 4 checks requis).
//
// POURQUOI : `git push origin HEAD:main` depuis un workflow est refusé par la
// protection de branche (`GH006: Protected branch update failed` /
// `4 of 4 required status checks are expected`). Contourner la protection est
// interdit ; le chemin canonique est une PR depuis une branche de données, avec
// les quatre checks exigés VERTS sur le SHA exact, puis un merge qui n'est
// autorisé que si toutes les preuves concordent.
//
// CONTRAT DES QUATRE CHECKS : ils sont imposés par la protection de `main`
// (lus le 2026-12-14 : test-frontend, perf, lighthouse-report, e2e-funnel).
// Ce module n'en retire jamais un : `evaluateRequiredChecks` exige la présence
// ET le succès de CHACUN, et `decideMerge` refuse tant que l'ensemble n'est pas
// vert sur le SHA de tête attendu.
//
// CE MODULE NE MODIFIE AUCUN SEUIL : ni SLA 900 min, ni seuil public 2160 min.

const PRODUCTION_BRANCH = 'main';
const DATA_BRANCH_PREFIX = 'data/copernicus-';
const DATA_BRANCH_RE = /^data\/copernicus-[A-Za-z0-9._-]+$/;

// Les 4 contextes requis par la protection de `main` (ordre stable pour les tests).
const REQUIRED_CHECKS = Object.freeze([
  'test-frontend',
  'perf',
  'lighthouse-report',
  'e2e-funnel',
]);

// Workflows qui produisent ces 4 contextes (un seul workflow par famille de checks).
const REQUIRED_WORKFLOWS = Object.freeze([
  Object.freeze({ file: 'ci-tests.yml', checks: Object.freeze(['test-frontend']) }),
  Object.freeze({ file: 'perf-budget.yml', checks: Object.freeze(['perf', 'lighthouse-report']) }),
  Object.freeze({ file: 'e2e-funnel.yml', checks: Object.freeze(['e2e-funnel']) }),
]);

/**
 * Sélectionne les runs `pull_request` en attente d'approbation sur le SHA de la
 * PR. POURQUOI : ouvrir la PR déclenche les workflows `pull_request`, mais leurs
 * runs restent `action_required` (approbation requise pour une PR créée par le
 * jeton du bot). Ces runs en attente remettent les 4 contextes requis en
 * « expected » et BLOQUENT le merge, même si des runs `workflow_dispatch`
 * réussissent sur le même SHA (prouvé sur #1799 : HTTP 405 « 4 of 4 required
 * status checks are expected »). Seuls les runs des workflows requis sont
 * retournés ; dès qu'un run est approuvé, sa conclusion n'est plus
 * `action_required` et il n'est plus sélectionné.
 */
function selectPendingApprovalRuns(runs, expectedSha, workflows = REQUIRED_WORKFLOWS) {
  const wanted = new Set(workflows.map((w) => w.file));
  const selected = [];
  for (const run of Array.isArray(runs) ? runs : []) {
    if (!run || run.head_sha !== expectedSha) continue;
    if (run.event !== 'pull_request') continue;
    if (run.conclusion !== 'action_required') continue;
    const file = String(run.path || '').split('/').pop();
    if (!wanted.has(file)) continue;
    selected.push({ id: run.id, path: file, status: run.status || 'completed', conclusion: run.conclusion });
  }
  return selected;
}

/**
 * Refuse toute branche qui n'est pas une branche de données dédiée.
 * `main` est explicitement refusée : la publication ne pousse jamais dessus.
 */
function validateDataBranch(branch) {
  const name = String(branch ?? '');
  if (!name) return { ok: false, reason: 'branche absente' };
  if (name === PRODUCTION_BRANCH) {
    return { ok: false, reason: 'refus : une publication de données ne pousse jamais directement sur main' };
  }
  if (!DATA_BRANCH_RE.test(name)) {
    return { ok: false, reason: `refus : "${name}" n'est pas une branche de publication ${DATA_BRANCH_PREFIX}*` };
  }
  return { ok: true, reason: 'branche de publication dédiée' };
}

/**
 * Refuse toute branche qui n'est pas une branche de publication dédiée.
 * Utilisé par les workflows d'automatisation (hebdomadaires) qui publient
 * leurs commits via PR et jamais par push direct sur `main`.
 * `prefixes` est une liste de préfixes autorisés (ex. `chore/weekly-`).
 */
function validatePublishBranch(branch, prefixes) {
  const name = String(branch ?? '');
  if (!name) return { ok: false, reason: 'branche absente' };
  if (name === PRODUCTION_BRANCH) {
    return { ok: false, reason: 'refus : une publication ne pousse jamais directement sur main' };
  }
  if (name.includes('..') || name.startsWith('/') || name.endsWith('/') || /\s/.test(name)) {
    return { ok: false, reason: `refus : nom de branche invalide "${name}"` };
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(name)) {
    return { ok: false, reason: `refus : caractères interdits dans "${name}"` };
  }
  const list = (Array.isArray(prefixes) ? prefixes : String(prefixes ?? '').split(','))
    .map((p) => String(p).trim())
    .filter(Boolean);
  if (!list.length) return { ok: false, reason: 'refus : aucun préfixe de branche autorisé' };
  const matched = list.some((p) => /^[A-Za-z0-9._/-]+$/.test(p) && p !== PRODUCTION_BRANCH && !p.includes('..') && name.startsWith(p) && name.length > p.length);
  if (!matched) {
    return { ok: false, reason: `refus : "${name}" n'est pas une branche de publication autorisée (${list.join(', ')})` };
  }
  return { ok: true, reason: 'branche de publication dédiée' };
}

/** Plus la clé est grande, plus le check-run est récent. */
function checkRunOrder(run) {
  const started = Date.parse(String(run.started_at || run.completed_at || ''));
  const completed = run.status === 'completed' ? 1 : 0;
  return (Number.isFinite(started) ? started : 0) * 10 + completed;
}

/** Dernier check-run par nom (un même nom peut avoir plusieurs runs). */
function latestCheckRunsByName(checkRuns) {
  const latest = new Map();
  for (const run of Array.isArray(checkRuns) ? checkRuns : []) {
    if (!run || typeof run.name !== 'string') continue;
    const prev = latest.get(run.name);
    if (!prev || checkRunOrder(run) >= checkRunOrder(prev)) latest.set(run.name, run);
  }
  return latest;
}

/**
 * Évalue les checks requis sur le SHA exact. Un check absent n'est PAS un
 * succès ; un check `neutral`/`skipped`/`cancelled` n'est PAS un succès.
 */
function evaluateRequiredChecks(checkRuns, required = REQUIRED_CHECKS) {
  const latest = latestCheckRunsByName(checkRuns);
  const passed = [];
  const pending = [];
  const missing = [];
  const failed = [];
  for (const name of required) {
    const run = latest.get(name);
    if (!run) { missing.push(name); continue; }
    if (run.status !== 'completed') { pending.push(name); continue; }
    if (run.conclusion === 'success') { passed.push(name); continue; }
    failed.push({ name, conclusion: run.conclusion || 'unknown' });
  }
  return {
    ready: failed.length === 0 && pending.length === 0 && missing.length === 0,
    passed,
    pending,
    missing,
    failed,
  };
}

/**
 * Autorise le merge UNIQUEMENT si les 4 checks sont verts sur le SHA de tête
 * attendu et que la PR cible `main`.
 */
function decideMerge({ checks, prHeadSha, expectedSha, baseBranch } = {}) {
  if (!checks || checks.ready !== true) {
    return { allowed: false, reason: 'les 4 checks requis ne sont pas tous verts sur le SHA de tête' };
  }
  if (!prHeadSha || !expectedSha || prHeadSha !== expectedSha) {
    return { allowed: false, reason: 'SHA de tête de PR inattendu (la PR doit porter exactement le commit publié)' };
  }
  if (baseBranch !== PRODUCTION_BRANCH) {
    return { allowed: false, reason: `base de PR "${baseBranch}" refusée : seul ${PRODUCTION_BRANCH} est déployable` };
  }
  return {
    allowed: true,
    reason: `4 checks verts (${REQUIRED_CHECKS.join(', ')}) sur ${String(expectedSha).slice(0, 8)}`,
  };
}

/**
 * Garde anti-régression avant merge : `main` peut avoir avancé depuis la
 * création de la branche de données. Ne jamais écraser une observation plus
 * récente (ni republier la même) déjà en ligne.
 */
function decideAgainstLive({ candidateTimestamp, mainTimestamp } = {}) {
  const candidate = Date.parse(String(candidateTimestamp ?? ''));
  if (!Number.isFinite(candidate)) {
    return { allowed: false, alreadyPublished: false, reason: 'observation candidate illisible' };
  }
  const main = Date.parse(String(mainTimestamp ?? ''));
  if (!Number.isFinite(main)) {
    return { allowed: true, alreadyPublished: false, reason: 'main sans observation comparable' };
  }
  if (main >= candidate) {
    return { allowed: false, alreadyPublished: true, reason: `main porte déjà ${mainTimestamp} (>= ${candidateTimestamp})` };
  }
  return { allowed: true, alreadyPublished: false, reason: `candidat ${candidateTimestamp} plus récent que main ${mainTimestamp}` };
}

/**
 * Même garde anti-republication, évaluée AVANT l'ouverture de la PR et
 * l'attente des 4 checks. Mesuré 2026-12-15→22 : 53 des 60 PR de données
 * étaient des republications (observation candidate == main) fermées non
 * fusionnées après ~4 min de checks chacune, le slot de concurrency du
 * workflow de capture restant occupé pendant ce temps. La sémantique est
 * strictement celle de `decideAgainstLive` (déjà publié = rien à merger,
 * candidat illisible = refus fail-closed) ; seule l'heure de la décision
 * change. La garde post-checks reste en place pour la course où main
 * avancerait pendant l'attente des checks.
 */
function decideEarlyPublication({ candidateTimestamp, mainTimestamp } = {}) {
  const decision = decideAgainstLive({ candidateTimestamp, mainTimestamp });
  if (decision.allowed) return { action: 'proceed', reason: decision.reason };
  if (decision.alreadyPublished) return { action: 'skip-already-published', reason: decision.reason };
  return { action: 'fail', reason: decision.reason };
}

/**
 * Autorise le déclenchement production UNIQUEMENT après un merge vérifié :
 * `main` doit pointer exactement sur le SHA fusionné.
 */
function decideDeploy({ merged, mergeSha, mainSha } = {}) {
  if (merged !== true) return { allowed: false, reason: 'PR non fusionnée' };
  if (!mergeSha || !mainSha || mergeSha !== mainSha) {
    return { allowed: false, reason: 'main n\'est pas au SHA fusionné : pas de dispatch production' };
  }
  return { allowed: true, reason: 'merge vérifié, dispatch production autorisé' };
}

module.exports = {
  PRODUCTION_BRANCH,
  DATA_BRANCH_PREFIX,
  REQUIRED_CHECKS,
  REQUIRED_WORKFLOWS,
  validateDataBranch,
  validatePublishBranch,
  selectPendingApprovalRuns,
  latestCheckRunsByName,
  evaluateRequiredChecks,
  decideMerge,
  decideAgainstLive,
  decideEarlyPublication,
  decideDeploy,
};
