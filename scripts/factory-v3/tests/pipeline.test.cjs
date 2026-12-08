#!/usr/bin/env node
/**
 * pipeline.test.cjs — tests de bout en bout Factory V3 (hors-ligne, réels).
 *
 * Contrairement à resilience.test.cjs (tests unitaires en processus), ce
 * fichier lance de VRAIS processus `node scripts/factory-v3/run.cjs` contre de
 * VRAIS dépôts git temporaires, avec un état isolé. Rien n'est simulé : si un
 * test passe, c'est que l'orchestrateur s'est réellement comporté ainsi.
 *
 * Ce que ces tests prouvent :
 *   1. une mission sans agent configuré est BLOQUÉE, jamais VERIFIED ;
 *   2. la preuve écrite porte le vrai verdict (aucun faux succès) ;
 *   3. `main` ne peut pas être mutée implicitement, et RIEN n'est committé
 *      avant que le verrou de branche ne décide ;
 *   4. deux runners simultanés → UNE seule exécution (pas de doublon) ;
 *   5. le second runner est refusé (single-runner) ;
 *   6. une mission terminale n'est JAMAIS relancée ;
 *   7. reprise après crash : une mission abandonnée est reprise sans doublon ;
 *   8. une mission qui a épuisé ses tentatives n'est plus reprise ;
 *   9. le fichier STOP provoque un arrêt propre et une remise en file.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const RUN = path.join(ROOT, 'scripts', 'factory-v3', 'run.cjs');
const TMP = path.join(os.tmpdir(), `fv3-pipeline-${process.pid}`);
const STATE = path.join(TMP, 'state');
const REPO = path.join(TMP, 'repo');

let failures = 0;
let checks = 0;
function check(name, ok, detail = '') {
  checks += 1;
  if (ok) { console.log('  ok   ' + name); return true; }
  failures += 1;
  console.log('  FAIL ' + name + (detail ? ' — ' + detail : ''));
  return false;
}

function git(args, cwd = REPO) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/** Crée un dépôt git temporaire sur une branche donnée. */
function makeRepo(dir, branch) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const g = (a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  fs.writeFileSync(path.join(dir, 'README.md'), '# factory-v3 pipeline test\n');
  g(['init', '-q']);
  g(['config', 'user.email', 'test@local']);
  g(['config', 'user.name', 'Factory Test']);
  g(['config', 'commit.gpgsign', 'false']);
  g(['checkout', '-q', '-b', branch]);
  g(['add', '-A']);
  g(['commit', '-q', '-m', 'init']);
  return g(['rev-parse', 'HEAD']).trim();
}

/** Lance la CLI en processus isolé (état + repo temporaires, jamais les vrais). */
function runCli(args, opts = {}) {
  const r = spawnSync(process.execPath, [RUN, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    timeout: Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 120000,
    env: { ...process.env, FACTORY_V3_STATE_DIR: STATE },
  });
  return {
    status: r.status, signal: r.signal, timedOut: !!r.timedOut,
    out: String(r.stdout || ''), err: String(r.stderr || ''),
  };
}

/**
 * Attend qu'un prédicat devienne vrai — attente RÉELLE et bornée, jamais un
 * `sleep` deviné qui « laisse généralement assez de temps ». Retourne `false`
 * à l'échéance : un test qui attend indéfiniment ne rend pas de verdict.
 */
function waitFor(pred, timeoutMs) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    let ok = false;
    try { ok = !!pred(); } catch (_) { ok = false; }
    if (ok) return true;
    if (Date.now() >= end) return false;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}

/** Lance un runner Factory V3 en VRAI processus concurrent (spawn asynchrone). */
function spawnRunner(args) {
  const cp = require('child_process').spawn(process.execPath, [RUN, ...args],
    {
      cwd: ROOT, windowsHide: true,
      env: { ...process.env, FACTORY_V3_STATE_DIR: STATE },
    });
  let out = '';
  cp.stdout.on('data', (d) => { out += d.toString(); });
  cp.stderr.on('data', (d) => { out += d.toString(); });
  return { cp, done: new Promise((res) => cp.on('exit', (code, sig) => res({ code, sig, out }))) };
}

/** Le pid du runner qui a RÉELLEMENT pris le verrou global, lu dans le journal. */
function lockOwnerPid() {
  return journalEvents('runner.started')
    .map(e => e.pid)
    .filter(p => p != null)
    .pop();
}

function readJson(f, fb = null) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return fb; } }
function readLines(f) { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean); } catch (_) { return []; } }
function journalEvents(kind) {
  return readLines(path.join(STATE, 'journal.jsonl'))
    .map(l => { try { return JSON.parse(l); } catch (_) { return null; } })
    .filter(Boolean).filter(e => e.event === kind);
}
function evidenceOf(jobId) {
  return readJson(path.join(STATE, 'evidence', `${jobId}.json`), null);
}
function resetState() {
  fs.rmSync(STATE, { recursive: true, force: true });
  fs.mkdirSync(STATE, { recursive: true });
}

/**
 * Suppression RÉELLE du répertoire temporaire, avec reprises.
 *
 * Contexte mesuré : au premier essai, `fs.rmSync` échoue sur Windows (EPERM /
 * EBUSY) parce que les processus enfants d'un cycle précédent n'ont pas encore
 * relâché leurs handles. Avaler l'erreur en silence laissait un résidu complet
 * (queue, journal, preuve) dans `%TEMP%` après CHAQUE exécution — un test qui
 * laisse son état derrière lui n'est pas un test propre. On réessaie donc, et
 * un échec persistant est déclaré comme un échec (pas masqué).
 */
function rmTmpHard(dir) {
  for (let i = 0; i < 40; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* on réessaie */ }
    if (!fs.existsSync(dir)) return true;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
  return !fs.existsSync(dir);
}

// Agent de test réel : écrit un fichier puis le committe (travail RÉEL).
const AGENT_COMMIT = `node -e "require('fs').appendFileSync('AGENT_WORK.txt','ok\\n')" && git add -A && git commit -q -m "agent: travail reel"`;
const AGENT_SLOW = 'node -e "setTimeout(()=>{},1500)"';
const AGENT_NOOP = 'node -e ""';

// Corps de test asynchrone (pas de top-level await possible en .cjs).
async function main() {

// ============================================================================
// 1. Mission sans agent → BLOCKED (jamais VERIFIED)
// ============================================================================
console.log('=== 1. mission sans agent configuré ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-1');
  const r = runCli([
    '--repo', 'testrepo', '--task', 'corriger X', '--branch', 'agent/test/T-1',
    '--job-id', 'job-noagent', '--repo-path', REPO, '--test-cmd', 'git diff --check',
  ]);
  const ev = evidenceOf('job-noagent');
  const ok = check('la mission est refusée, pas « réussie »', /BLOCKED/.test(r.out), r.out.trim());
  check('verdict de la preuve = BLOCKED', !!ev && ev.verdict === 'BLOCKED', ev ? ev.verdict : 'preuve absente');
  check('jamais VERIFIED sans agent', !!ev && ev.verdict !== 'VERIFIED');
  check('le motif cite l\'exécuteur absent', !!ev && /AGENT_EXECUTOR_NOT_CONFIGURED/.test(ev.verdict + '|' + (ev.steps || []).map(s => s.code).join(',')), ev && ev.verdict);
  const agentStep = ev && (ev.steps || []).find(s => s.name === 'running.agent');
  check('étape agent tracée avec son code réel', !!agentStep && agentStep.code === 'AGENT_EXECUTOR_NOT_CONFIGURED' && agentStep.ok === false, JSON.stringify(agentStep));
  check('aucun sha de commit fabriqué', !!ev && (ev.commit === '' || ev.commit === null), String(ev && ev.commit));
  check('sortie processus cohérente (exit 0, pas un faux échec)', r.status === 0, String(r.status));
}

// ============================================================================
// 2. Agent réel → travail livré, puis BLOCAGE honnête à la PR
// ============================================================================
console.log('=== 2. agent réel, aucune mutation implicite ===');
{
  resetState();
  const headBefore = makeRepo(REPO, 'agent/test/T-2');
  const r = runCli([
    '--repo', 'testrepo', '--task', 'corriger Y', '--branch', 'agent/test/T-2',
    '--job-id', 'job-real', '--repo-path', REPO, '--test-cmd', 'git diff --check',
    '--agent-cmd', AGENT_COMMIT,
  ]);
  const ev = evidenceOf('job-real');
  check('agent réel exécuté jusqu\'au bout', /BLOCKED|VERIFIED|FAILED/.test(r.out), r.out.trim());
  check('commit réel mesuré dans la preuve', !!ev && ev.commit && ev.commit !== '' && ev.commit !== headBefore, String(ev && ev.commit));
  const headAfter = git(['rev-parse', 'HEAD']);
  check('le sha de la preuve EST le sha git réel', !!ev && ev.commit === headAfter, `${ev && ev.commit} vs ${headAfter}`);
  const agentStep = ev && (ev.steps || []).find(s => s.name === 'running.agent');
  check('étape agent prouvée (cmd + status + durée)', !!agentStep && agentStep.ok === true && agentStep.proof && agentStep.proof.cmd, JSON.stringify(agentStep && agentStep.proof));
  const testStep = ev && (ev.steps || []).find(s => s.name === 'testing.tests');
  check('étape tests tracée', !!testStep, JSON.stringify(testStep));
  const prStep = ev && (ev.steps || []).find(s => s.name === 'pr.create');
  check('PR REFUSÉE faute d\'opt-in (pas de PR inventée)', !!prStep && prStep.ok === false && prStep.code === 'NOT_AUTHORIZED', JSON.stringify(prStep));
  check('aucun numéro de PR fabriqué', !!ev && (ev.pr === null || ev.pr === undefined), JSON.stringify(ev && ev.pr));
  const refs = git(['for-each-ref', '--format=%(refname)', 'refs/remotes']);
  check('AUCUNE référence distante créée sans --allow-publish', refs === '', refs);
  const remotes = git(['remote']);
  check('aucun remote ajouté', remotes === '', remotes);
}

// ============================================================================
// 3. Branche protégée : refus AVANT toute mutation
// ============================================================================
console.log('=== 3. verrou de branche protégée ===');
{
  resetState();
  const headBefore = makeRepo(REPO, 'main');
  const r = runCli([
    '--repo', 'testrepo', '--task', 'corriger Z', '--branch', 'main',
    '--job-id', 'job-main', '--repo-path', REPO, '--test-cmd', 'git diff --check',
    '--agent-cmd', AGENT_NOOP, '--allow-publish',
  ]);
  const ev = evidenceOf('job-main');
  const prStep = ev && (ev.steps || []).find(s => s.name === 'pr.create');
  check('mutation sur main refusée', !!prStep && prStep.ok === false && prStep.code === 'PROTECTED_BRANCH', JSON.stringify(prStep));
  check('verdict honnête (BLOCKED, pas VERIFIED)', !!ev && ev.verdict === 'BLOCKED', ev && ev.verdict);
  const headAfter = git(['rev-parse', 'HEAD']);
  check('AUCUN commit créé avant le refus', headAfter === headBefore, `${headAfter} vs ${headBefore}`);
  check('arbre de travail vierge', git(['status', '--porcelain']) === '', git(['status', '--porcelain']));
  const ciStep = ev && (ev.steps || []).find(s => s.name === 'ci.wait');
  check('le pipeline s\'arrête au refus (aucune étape CI ajoutée)', !ciStep, JSON.stringify(ciStep));
  check('aucune conclusion CI fabriquée dans la preuve', !!ev && (ev.ci === null || ev.ci === undefined), JSON.stringify(ev && ev.ci));
  const mergeStep = ev && (ev.steps || []).find(s => s.name === 'merging.merge');
  check('aucune fusion tentée ni inventée', !mergeStep, JSON.stringify(mergeStep));
  check('aucune donnée de fusion dans la preuve', !!ev && (ev.merge === null || ev.merge === undefined), JSON.stringify(ev && ev.merge));
}

// ============================================================================
// 4. Reprise après crash (mission abandonnée) — sans doublon
// ============================================================================
console.log('=== 4. reprise après crash ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-4');
  // On forge l'état qu'un crash laisse : mission `started` par un processus mort.
  fs.writeFileSync(path.join(STATE, 'queue.json'), `${JSON.stringify({
    jobs: [{
      jobId: 'job-crash', repo: 'testrepo', branch: 'agent/test/T-4', task: 'reprendre',
      severity: 1, maxAttempts: 3, status: 'started', attempts: 1,
      dedupeKey: 'testrepo|agent/test/T-4|reprendre',
      createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      updatedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      lastHeartbeatAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      pid: 999999, token: 'token-mort', resumedFrom: null, reason: null,
    }],
    updatedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
  }, null, 2)}\n`, 'utf8');

  const r = runCli([
    '--repo', 'testrepo', '--branch', 'agent/test/T-4', '--repo-path', REPO,
    '--test-cmd', 'git diff --check', '--agent-cmd', AGENT_NOOP,
  ]);
  check('la mission abandonnée a bien été reprise', /BLOCKED|VERIFIED|FAILED/.test(r.out) && !/File vide/.test(r.out), r.out.trim());
  check('événement de reprise journalisé', journalEvents('job.resumed').some(e => e.jobId === 'job-crash'), JSON.stringify(journalEvents('job.resumed')));
  const q = readJson(path.join(STATE, 'queue.json'), { jobs: [] });
  const job = q.jobs.find(j => j.jobId === 'job-crash');
  check('tentative incrémentée (pas écrasée)', !!job && job.attempts === 2, String(job && job.attempts));
  check('PID du processus mort remplacé par le nôtre', !!job && job.pid !== 999999, String(job && job.pid));
  check('UNE SEULE preuve pour cette mission', fs.existsSync(path.join(STATE, 'evidence', 'job-crash.json')) &&
    fs.readdirSync(path.join(STATE, 'evidence')).filter(f => f.includes('job-crash')).length === 1);
  check('UN SEUL démarrage journalisé (pas de doublon)', journalEvents('job.started').filter(e => e.jobId === 'job-crash').length === 1);
  const missions = readJson(path.join(STATE, 'status.json'), { missions: {} }).missions || {};
  const m = missions['job-crash'];
  check('état durable de la mission cohérent', !!m && ['completed', 'blocked', 'failed'].includes(m.state) && !!m.verdict, JSON.stringify(m && { state: m.state, verdict: m.verdict }));
}

// ============================================================================
// 5. Tentatives épuisées → plus jamais reprise
// ============================================================================
console.log('=== 5. tentatives épuisées ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-5');
  fs.writeFileSync(path.join(STATE, 'queue.json'), `${JSON.stringify({
    jobs: [{
      jobId: 'job-exhausted', repo: 'testrepo', branch: 'agent/test/T-5', task: 'epuise',
      severity: 1, maxAttempts: 3, status: 'started', attempts: 3,
      dedupeKey: 'testrepo|agent/test/T-5|epuise',
      createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      updatedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      lastHeartbeatAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      pid: 999999, token: 'token-mort', resumedFrom: null, reason: null,
    }],
    updatedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
  }, null, 2)}\n`, 'utf8');
  const r = runCli(['--repo-path', REPO, '--test-cmd', 'git diff --check']);
  check('file vide apparente : rien à reprendre', /File vide/.test(r.out), r.out.trim());
  check('aucune reprise journalisée', journalEvents('job.resumed').length === 0);
  const q = readJson(path.join(STATE, 'queue.json'), { jobs: [] });
  const job = q.jobs.find(j => j.jobId === 'job-exhausted');
  check('tentatives non modifiées (3)', !!job && job.attempts === 3, String(job && job.attempts));
  check('aucune preuve créée pour une mission non exécutée', !fs.existsSync(path.join(STATE, 'evidence', 'job-exhausted.json')));
}

// ============================================================================
// 6. Mission terminale jamais relancée
// ============================================================================
console.log('=== 6. mission terminale jamais relancée ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-6');
  fs.writeFileSync(path.join(STATE, 'queue.json'), `${JSON.stringify({
    jobs: [{
      jobId: 'job-done', repo: 'testrepo', branch: 'agent/test/T-6', task: 'terminee',
      severity: 1, maxAttempts: 3, status: 'blocked', attempts: 1,
      dedupeKey: 'testrepo|agent/test/T-6|terminee',
      createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      updatedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      lastHeartbeatAt: new Date(Date.now() - 3600 * 1000).toISOString(),
      pid: 999999, token: 'token-mort', resumedFrom: null, reason: 'BLOCKED: ancien blocage',
    }],
    updatedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
  }, null, 2)}\n`, 'utf8');
  const r = runCli(['--repo-path', REPO, '--test-cmd', 'git diff --check']);
  check('mission terminale non relancée', /File vide/.test(r.out), r.out.trim());
  check('aucun job.started', journalEvents('job.started').length === 0);
  check('motif de blocage conservé (historique intact)', /ancien blocage/.test(fs.readFileSync(path.join(STATE, 'queue.json'), 'utf8')));
}

// ============================================================================
// 7. Fichier STOP → arrêt propre + remise en file (pas de mission perdue)
// ============================================================================
console.log('=== 7. arrêt sécurisé (fichier STOP) ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-7');
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(path.join(STATE, 'queue.json'), `${JSON.stringify({
    jobs: [{
      jobId: 'job-stop', repo: 'testrepo', branch: 'agent/test/T-7', task: 'arreter',
      severity: 1, maxAttempts: 3, status: 'pending', attempts: 0,
      dedupeKey: 'testrepo|agent/test/T-7|arreter',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      lastHeartbeatAt: null, pid: null, token: null, resumedFrom: null, reason: null,
    }],
    updatedAt: new Date().toISOString(),
  }, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(STATE, 'STOP'), 'demande d\'arrêt de test\n', 'utf8');

  const r = runCli(['--repo-path', REPO, '--test-cmd', 'git diff --check', '--agent-cmd', AGENT_NOOP]);
  check('arrêt demandé honoré (PARKED, pas d\'exécution)', /PARKED/.test(r.out), r.out.trim());
  const ev = evidenceOf('job-stop');
  check('verdict PARKED (pas de faux succès)', !!ev && ev.verdict === 'PARKED', ev && ev.verdict);
  const agentStep = ev && (ev.steps || []).find(s => s.name === 'running.agent');
  check('l\'agent n\'a PAS été exécuté après l\'arrêt', !agentStep, JSON.stringify(agentStep));
  const q = readJson(path.join(STATE, 'queue.json'), { jobs: [] });
  const job = q.jobs.find(j => j.jobId === 'job-stop');
  check('mission remise en file (status pending, non perdue)', !!job && job.status === 'pending', String(job && job.status));
  check('arrêt journalisé', journalEvents('job.finished').some(e => e.jobId === 'job-stop' && e.verdict === 'PARKED'));

  // Le STOP retiré, la mission doit pouvoir s'exécuter normalement.
  fs.unlinkSync(path.join(STATE, 'STOP'));
  const r2 = runCli(['--repo-path', REPO, '--test-cmd', 'git diff --check', '--agent-cmd', AGENT_NOOP]);
  check('après retrait du STOP, la mission reprend', /BLOCKED|VERIFIED|FAILED/.test(r2.out), r2.out.trim());
  check('l\'agent a cette fois été exécuté', journalEvents('step').some(e => e.step === 'running.agent'), JSON.stringify(journalEvents('step').slice(-1)));
}

// ============================================================
// 7bis. Arrêt RÉPÉTÉ : la mission n’est pas réexécutée sans borne
// ============================================================
console.log('=== 7bis. arret repete : la borne de tentatives sapplique ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-7bis');
  const mk = (attempts, status) => ({
    jobId: 'job-repeat', repo: 'testrepo', branch: 'agent/test/T-7bis', task: 'repeter',
    severity: 1, maxAttempts: 3, status, attempts,
    dedupeKey: 'testrepo|agent/test/T-7bis|repeter',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    lastHeartbeatAt: null, pid: null, token: null, resumedFrom: null, reason: null,
  });
  fs.writeFileSync(path.join(STATE, 'queue.json'), `${JSON.stringify({ jobs: [mk(0, 'pending')] }, null, 2)}\n`, 'utf8');
  // Le STOP reste posé : chaque cycle parcourt la mission puis la remet en file.
  fs.writeFileSync(path.join(STATE, 'STOP'), "demande d'arrêt de test\n", 'utf8');
  const ARGS = ['--repo-path', REPO, '--test-cmd', 'git diff --check'];

  const started = () => journalEvents('job.started').filter(e => e.jobId === 'job-repeat').length;
  const attemptsNow = () => {
    const j = (readJson(path.join(STATE, 'queue.json'), { jobs: [] }).jobs || []).find(x => x.jobId === 'job-repeat');
    return j ? j.attempts : null;
  };

  const r1 = runCli(ARGS);
  check('1er arrêt : mission parcourue puis parquée', /PARKED/.test(r1.out), r1.out.trim());
  check('tentative 1 consommée', attemptsNow() === 1, String(attemptsNow()));

  const r2 = runCli(ARGS);
  check('2e arrêt : tentative 2 consommée', /PARKED/.test(r2.out) && attemptsNow() === 2, String(attemptsNow()));

  const r3 = runCli(ARGS);
  check('3e arrêt : tentative 3 consommée', /PARKED/.test(r3.out) && attemptsNow() === 3, String(attemptsNow()));

  const r4 = runCli(ARGS);
  check('au-delà de la borne : la mission nest PAS réexécutée', /File vide/.test(r4.out), r4.out.trim());
  check('exactement 3 exécutions, pas 4', started() === 3, String(started()));
  const last = (readJson(path.join(STATE, 'queue.json'), { jobs: [] }).jobs || []).find(x => x.jobId === 'job-repeat');
  check('mission conservée en file (non perdue, non dupliquée)',
    !!last && last.status === 'pending' && last.attempts === 3, JSON.stringify({ s: last && last.status, a: last && last.attempts }));
  check('motif du parcage conservé (historique intact)',
    !!last && /arrêt demandé/.test(String(last.reason || '')) && last.code === 'SHUTDOWN',
    JSON.stringify({ reason: last && last.reason, code: last && last.code }));
  check('aucun doublon dans la file',
    (readJson(path.join(STATE, 'queue.json'), { jobs: [] }).jobs || []).filter(j => j.jobId === 'job-repeat').length === 1);

  fs.unlinkSync(path.join(STATE, 'STOP'));
}

// ============================================================================
// 8. Double exécution : deux runners simultanés → UNE seule exécution
// ============================================================================
console.log('=== 8. absence de double exécution (processus concurrents réels) ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-8');
  // Mission unique + deux runners continus lancés EN MÊME TEMPS.
  fs.writeFileSync(path.join(STATE, 'queue.json'), `${JSON.stringify({
    jobs: [{
      jobId: 'job-race', repo: 'testrepo', branch: 'agent/test/T-8', task: 'course',
      severity: 1, maxAttempts: 3, status: 'pending', attempts: 0,
      dedupeKey: 'testrepo|agent/test/T-8|course',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      lastHeartbeatAt: null, pid: null, token: null, resumedFrom: null, reason: null,
    }],
    updatedAt: new Date().toISOString(),
  }, null, 2)}\n`, 'utf8');

  const args = ['--continuous', '--cycle-ms', '400', '--heartbeat-ms', '250',
    '--repo-path', REPO, '--test-cmd', 'git diff --check', '--agent-cmd', AGENT_SLOW];
  // VRAIE concurrence : `spawn` (asynchrone), sinon le second runner ne
  // démarrerait qu'après la mort du premier et le test ne prouverait rien.
  const a = spawnRunner(args);
  const b = spawnRunner(args);
  // Laisse le temps au premier de prendre le verrou global et de démarrer la
  // mission, PUIS on demande l'arrêt : les deux processus doivent sortir.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8000);
  fs.writeFileSync(path.join(STATE, 'STOP'), 'arrêt de test\n', 'utf8');
  const ra = await a.done;
  const rb = await b.done;

  const started = journalEvents('job.started').filter(e => e.jobId === 'job-race').length;
  const locked = journalEvents('runner.locked').length;
  const allOut = ra.out + rb.out;
  const q = readJson(path.join(STATE, 'queue.json'), { jobs: [] });
  const job = q.jobs.find(j => j.jobId === 'job-race');
  check('UN SEUL démarrage de mission malgré deux runners', started === 1, 'démarrages=' + started);
  check('le second runner a été REFUSÉ (single-runner)', locked >= 1, 'refus=' + locked);
  check('le refus est affiché à l\'utilisateur', allOut.includes('Runner déjà actif'), allOut.slice(0, 200));
  check('un seul processus a traité la mission', !!job && job.status !== 'started', String(job && job.status));
  check('une seule preuve créée', fs.readdirSync(path.join(STATE, 'evidence')).filter(f => f.includes('job-race')).length === 1);
  // Contrat de sortie MESURÉ (pas supposé) : `run.cjs:1106` renvoie `code: 130`
  // pour un arrêt demandé (fichier STOP) et `run.cjs:1067/1116` renvoie
  // `code: 3` pour un refus single-runner. Les deux sont DÉLIBÉRÉMENT non
  // nuls : un arrêt ou un refus ne doit jamais sortir en 0 (ce serait un succès
  // fabriqué). Une assertion « code !== null || sig !== null » serait toujours
  // vraie et ne prouverait rien.
  //
  // Les rôles ne sont PAS fixés par l'ordre de lancement : les deux runners
  // partent sans délai, et lequel des deux devient propriétaire du verrou
  // global est une VRAIE course — constatée en CI, où c'est B qui gagnait et
  // le test échouait pour la seule raison qu'il avait parié sur A. La preuve
  // reste déterministe, et même plus forte : le journal porte le pid du runner
  // qui a RÉELLEMENT pris le verrou (`runner.started`) — c'est celui-là, et lui
  // seul, qui honore le STOP ; l'autre est refusé avant d'avoir rien fait.
  const pids = { A: a.cp.pid, B: b.cp.pid };
  const runnerStarted = journalEvents('runner.started');
  const ownerPid = runnerStarted.map(e => e.pid).filter(p => p === pids.A || p === pids.B).pop();
  const owner = ownerPid === pids.A ? ra : rb;
  const refused = ownerPid === pids.A ? rb : ra;
  const ownerIsA = ownerPid === pids.A;
  check('un seul runner a pris le verrou global (pid journalisé)',
    runnerStarted.length === 1 && ownerPid != null,
    `events=${runnerStarted.length} owner=${ownerPid} A=${pids.A} B=${pids.B}`);
  check('le propriétaire du verrou : arrêt demandé → code 130 SANS signal',
    owner.code === 130 && owner.sig === null,
    `owner=${ownerIsA ? 'A' : 'B'} code=${owner.code}/${owner.sig}`);
  check('l\'autre runner : refus single-runner → code 3 SANS signal',
    refused.code === 3 && refused.sig === null,
    `refusé=${ownerIsA ? 'B' : 'A'} code=${refused.code}/${refused.sig}`);
  const refusAffiche = (ra.out.match(/Runner déjà actif/g) || []).length
    + (rb.out.match(/Runner déjà actif/g) || []).length;
  check('exactement un runner a affiché le refus (l\'autre ne l\'a jamais vu)', refusAffiche === 1, `occurrences=${refusAffiche}`);
  check('l\'arrêt du propriétaire est motivé par le fichier STOP',
    journalEvents('runner.stopped').some(e => /STOP/.test(String(e.reason))),
    JSON.stringify(journalEvents('runner.stopped')));
  check('aucun des deux ne sort en 0 (jamais de faux succès)', ra.code !== 0 && rb.code !== 0, `a=${ra.code} b=${rb.code}`);
  check('arrêt propre journalisé', journalEvents('runner.stopped').length >= 1, String(journalEvents('runner.stopped').length));

  // --------------------------------------------------------------------------
  // Contre-épreuve : ordre de lancement INVERSE. Ici le runner parti en SECOND
  // est celui qui se fait refuser, parce que le premier a eu le temps de prendre
  // le verrou AVANT. Si l'une des assertions ci-dessus dépendait de l'ordre de
  // spawn, elle échouerait ici — or c'est exactement l'échec constaté en CI, où
  // sur une machine plus lente c'est le second runner qui gagnait la course.
  // Un test qui ne passe que dans un ordre ne prouve rien sur l'autre.
  // --------------------------------------------------------------------------
  {
    resetState();
    makeRepo(REPO, 'agent/test/T-8b');
    fs.writeFileSync(path.join(STATE, 'queue.json'), `${JSON.stringify({
      jobs: [{
        jobId: 'job-race-2', repo: 'testrepo', branch: 'agent/test/T-8b', task: 'course',
        severity: 1, maxAttempts: 3, status: 'pending', attempts: 0,
        dedupeKey: 'testrepo|agent/test/T-8b|course',
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        lastHeartbeatAt: null, pid: null, token: null, resumedFrom: null, reason: null,
      }],
      updatedAt: new Date().toISOString(),
    }, null, 2)}\n`, 'utf8');

    const first = spawnRunner(args);
    // Le second ne part QUE lorsque le premier a RÉELLEMENT pris le verrou
    // (preuve par le journal, pas par une attente « qui laisse assez de temps »).
    const firstTook = waitFor(() => readLines(path.join(STATE, 'journal.jsonl'))
      .map(l => { try { return JSON.parse(l); } catch (_) { return null; } })
      .filter(Boolean)
      .some(e => e.event === 'runner.started' && e.pid === first.cp.pid), 20000);
    check('runner parti en premier : verrou pris avant le second départ', firstTook,
      `pid attendu=${first.cp.pid} events=${JSON.stringify(journalEvents('runner.started'))}`);
    const second = spawnRunner(args);
    const r2nd = await second.done;
    check('runner parti en SECOND : refusé (single-runner) malgré son ordre de départ',
      r2nd.code === 3 && r2nd.sig === null, `code=${r2nd.code}/${r2nd.sig}`);
    check('le runner refusé n\'a rien exécuté (UN SEUL démarrage de mission)',
      journalEvents('job.started').filter(e => e.jobId === 'job-race-2').length === 1,
      'démarrages=' + journalEvents('job.started').filter(e => e.jobId === 'job-race-2').length);
    check('une seule preuve malgré les deux runners',
      fs.readdirSync(path.join(STATE, 'evidence')).filter(f => f.includes('job-race-2')).length === 1);

    fs.writeFileSync(path.join(STATE, 'STOP'), 'arrêt de test\n', 'utf8');
    const r1st = await first.done;
    check('runner parti en premier : honoré le STOP → code 130 SANS signal',
      r1st.code === 130 && r1st.sig === null, `code=${r1st.code}/${r1st.sig}`);
    check('l\'inversion de l\'ordre ne change rien au contrat de sortie',
      r1st.code === 130 && r2nd.code === 3 && r1st.sig === null && r2nd.sig === null,
      `premier=${r1st.code}/${r1st.sig} second=${r2nd.code}/${r2nd.sig}`);
    check('le second parti n\'est jamais devenu propriétaire du verrou',
      lockOwnerPid() === first.cp.pid, `owner=${lockOwnerPid()} attendu=${first.cp.pid}`);
  }
}

// ============================================================================
// 9. Supervision : --status reflète l'état réel
// ============================================================================
console.log('=== 9. supervision (--status) ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-9');
  runCli(['--repo', 'testrepo', '--task', 'supervision', '--branch', 'agent/test/T-9',
    '--job-id', 'job-status', '--repo-path', REPO, '--test-cmd', 'git diff --check']);
  const r = runCli(['--status']);
  let st = null;
  try { st = JSON.parse(r.out); } catch (_) {}
  check('--status produit un JSON lisible', !!st, r.out.slice(0, 120));
  check('file rapportée avec sa mission', !!st && st.queue && st.queue.total === 1 && st.jobs.length === 1, JSON.stringify(st && st.queue));
  check('verrou absent après arrêt (libéré)', !!st && st.lock && st.lock.locked === false, JSON.stringify(st && st.lock));
  check('mission visible avec son verdict', !!st && st.jobs[0] && st.jobs[0].jobId === 'job-status' && !!st.jobs[0].status, JSON.stringify(st && st.jobs));
  check('aucune autorisation affichée par défaut', !!st && Array.isArray(st.granted) && st.granted.length === 0, JSON.stringify(st && st.granted));
  const hb = readJson(path.join(STATE, 'heartbeat.json'), null);
  check('heartbeat écrit sur disque (pid + horodatage)', !!hb && typeof hb.pid === 'number' && !!hb.at, JSON.stringify(hb));
  check('journal exploitable après incident', readLines(path.join(STATE, 'journal.jsonl')).length >= 5, String(readLines(path.join(STATE, 'journal.jsonl')).length));
}

// ============================================================================
// 10. File durable : idempotence (pas de doublon) + bornage
// ============================================================================
console.log('=== 10. file durable ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-10');
  const r1 = runCli(['--repo', 'testrepo', '--task', 'idempotence', '--branch', 'agent/test/T-10', '--repo-path', REPO, '--job-id', 'job-dup']);
  const q1 = readJson(path.join(STATE, 'queue.json'), { jobs: [] });
  check('première mise en file créée', q1.jobs.length === 1, String(q1.jobs.length));
  const r2 = runCli(['--repo', 'testrepo', '--task', 'idempotence', '--branch', 'agent/test/T-10', '--repo-path', REPO, '--job-id', 'job-dup']);
  const q2 = readJson(path.join(STATE, 'queue.json'), { jobs: [] });
  check('même mission re-envoyée → AUCUN doublon', q2.jobs.length === 1, String(q2.jobs.length));
  check('le client est prévenu (pas de doublon silencieux)', /déjà présente/.test(r2.out), r2.out.trim());
  check('même jobId conservé', q2.jobs[0].jobId === 'job-dup', q2.jobs[0].jobId);
  check('journal trace les deux demandes', journalEvents('job.enqueued').length === 2);
}


// ============================================================================
// 11. Observabilite de la reprise : jamais annoncee AVANT confirmation
// ============================================================================
console.log('=== 11. observabilite de la reprise ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-11a');
  // DEUX missions abandonnees (processus mort, heartbeat expire). Un cycle
  // `once` n'en reprend qu'UNE : la seconde doit rester intacte.
  const stamp = new Date(Date.now() - 3600 * 1000).toISOString();
  const mkAbandoned = (id, branch) => ({
    jobId: id, repo: 'testrepo', branch, task: 'reprendre',
    severity: 1, maxAttempts: 3, status: 'started', attempts: 1,
    dedupeKey: `testrepo|${branch}|reprendre`,
    createdAt: stamp, updatedAt: stamp, lastHeartbeatAt: stamp,
    pid: 999999, token: 'token-mort', resumedFrom: null, reason: null,
  });
  fs.writeFileSync(path.join(STATE, 'queue.json'), `${JSON.stringify({
    jobs: [mkAbandoned('job-stale-a', 'agent/test/T-11a'), mkAbandoned('job-stale-b', 'agent/test/T-11b')],
    updatedAt: stamp,
  }, null, 2)}

`, 'utf8');

  const r = runCli([
    '--repo', 'testrepo', '--repo-path', REPO,
    '--test-cmd', 'git diff --check', '--agent-cmd', AGENT_NOOP,
  ]);
  check('un cycle a traite une mission (pas un echec muet)', /BLOCKED|VERIFIED|FAILED/.test(r.out), r.out.trim());

  // (a) La DETECTION est tracee pour les deux : elle est vraie, quoi qu'il arrive.
  const detected = journalEvents('job.stale_detected');
  check('les DEUX missions abandonnees sont detectees et tracees', detected.length === 2,
    'detections=' + detected.length + ' ids=' + detected.map(e => e.jobId).join(','));
  check('la detection rapporte les attempts MESURES (aucune anticipation)',
    detected.every(e => e.attempts === 1), JSON.stringify(detected.map(e => e.attempts)));

  // (b) L'ANNONCE de reprise n'existe que pour celle que claim() a prise.
  const announced = journalEvents('job.resumed');
  check("UNE SEULE reprise annoncee (claim() n'en prend qu'une par cycle)",
    announced.length === 1, 'annonces=' + announced.length + ' ids=' + announced.map(e => e.jobId).join(','));

  const q = readJson(path.join(STATE, 'queue.json'), { jobs: [] });
  const consumed = q.jobs.filter(j => j.attempts === 2);
  const untouched = q.jobs.filter(j => j.attempts === 1);
  check('UNE SEULE tentative consommee dans la file durable',
    consumed.length === 1 && untouched.length === 1,
    'consumes=' + consumed.map(j => j.jobId).join(',') + ' intacts=' + untouched.map(j => j.jobId).join(','));
  check('la mission annoncee EST la mission reellement consommee',
    !!announced[0] && consumed.length === 1 && announced[0].jobId === consumed[0].jobId,
    'annonce=' + (announced[0] && announced[0].jobId) + ' consomme=' + (consumed[0] && consumed[0].jobId));
  check('les attempts annonces = les attempts persistes par claim()',
    !!announced[0] && consumed.length === 1 && announced[0].attempts === consumed[0].attempts,
    'annonce=' + (announced[0] && announced[0].attempts) + ' file=' + (consumed[0] && consumed[0].attempts));
  check("l'annonce cite le pid du processus reellement mort",
    !!announced[0] && announced[0].previousPid === 999999, JSON.stringify(announced[0] && announced[0].previousPid));
  check('la file conserve la trace du pid mort (resumedFrom.previousPid)',
    consumed.length === 1 && consumed[0].resumedFrom && consumed[0].resumedFrom.previousPid === 999999,
    JSON.stringify(consumed[0] && consumed[0].resumedFrom));

  // (c) La mission NON reprise : aucune trace fantome.
  const missions = readJson(path.join(STATE, 'status.json'), { missions: {} }).missions || {};
  const other = untouched[0] ? missions[untouched[0].jobId] : null;
  check('AUCUN attempts fantome pour la mission non reprise',
    !other || (other.attempts || 0) <= 1, JSON.stringify(other && { state: other.state, attempts: other.attempts }));
  check('AUCUN etat durable « retrying » fabrique pour la mission non reprise',
    !other || other.state !== 'retrying', JSON.stringify(other && other.state));
  check('la mission non reprise reste prenable (status et pid intacts)',
    untouched.length === 1 && untouched[0].status === 'started' && untouched[0].pid === 999999,
    JSON.stringify(untouched[0] && { status: untouched[0].status, pid: untouched[0].pid }));

  // (d) Un seul cycle, une seule preuve, un seul demarrage.
  const names = fs.readdirSync(path.join(STATE, 'evidence')).filter(f => /^job-stale-[ab]\.json$/.test(f));
  check('UNE SEULE preuve ecrite sur les deux missions', names.length === 1, names.join(','));
  const starts = journalEvents('job.started').filter(e => /^job-stale-[ab]$/.test(e.jobId));
  check('UN SEUL demarrage journalise sur les deux missions', starts.length === 1, String(starts.length));
  check('le resume de cycle porte le fait « repris » pour la bonne mission',
    !!announced[0] && journalEvents('cycle.finished').some(e => e.jobId === announced[0].jobId && e.resumed === true),
    JSON.stringify(journalEvents('cycle.finished')));
}

// --- Cas borne : tentatives epuisees => ni detection ni annonce ---------------
console.log('=== 11bis. reprise bornee (tentatives epuisees) ===');
{
  resetState();
  makeRepo(REPO, 'agent/test/T-11c');
  const stamp = new Date(Date.now() - 3600 * 1000).toISOString();
  fs.writeFileSync(path.join(STATE, 'queue.json'), `${JSON.stringify({
    jobs: [{
      jobId: 'job-exhausted-b', repo: 'testrepo', branch: 'agent/test/T-11c', task: 'epuise',
      severity: 1, maxAttempts: 3, status: 'started', attempts: 3,
      dedupeKey: 'testrepo|agent/test/T-11c|epuise',
      createdAt: stamp, updatedAt: stamp, lastHeartbeatAt: stamp,
      pid: 999999, token: 'token-mort', resumedFrom: null, reason: null,
    }],
    updatedAt: stamp,
  }, null, 2)}

`, 'utf8');
  runCli(['--repo', 'testrepo', '--repo-path', REPO, '--test-cmd', 'git diff --check']);
  check('AUCUNE detection tracee pour une mission aux tentatives epuisees',
    journalEvents('job.stale_detected').length === 0, String(journalEvents('job.stale_detected').length));
  check('AUCUNE annonce de reprise (rien a reprendre)',
    journalEvents('job.resumed').length === 0, String(journalEvents('job.resumed').length));
  const qb = readJson(path.join(STATE, 'queue.json'), { jobs: [] });
  const jb = qb.jobs.find(j => j.jobId === 'job-exhausted-b');
  check('attempts reste a 3 (borne respectee, aucune anticipation)', !!jb && jb.attempts === 3, String(jb && jb.attempts));
  check('AUCUNE preuve produite pour une mission jamais executee',
    !fs.existsSync(path.join(STATE, 'evidence', 'job-exhausted-b.json')));
}

} // fin main()

main().then(() => {
  const clean = rmTmpHard(TMP);
  check('aucun résidu laissé dans le répertoire temporaire', clean, clean ? '' : TMP + ' subsiste');
  console.log(`\nPIPELINE : ${checks - failures}/${checks} vérifications OK`);
  if (failures) console.log(`PIPELINE : ${failures} échec(s)`);
  process.exit(failures ? 1 : 0);
}).catch((e) => {
  console.error('PIPELINE : exception inattendue —', e && e.stack ? e.stack : e);
  rmTmpHard(TMP);
  process.exit(1);
});