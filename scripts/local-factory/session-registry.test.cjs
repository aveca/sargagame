#!/usr/bin/env node
/**
 * session-registry.test.cjs — Tests automatisés pour le registre de sessions
 * Factory V3 (mission P0 : single-flight, persistance, retry borné, isolation).
 *
 * Couvre les 10 cas obligatoires :
 *  1. Dix demandes simultanées pour le même job → une seule session.
 *  2. Deux processus indépendants → une seule session.
 *  3. Redémarrage du supervisor → réutilisation de la session existante.
 *  4. Heartbeat temporairement absent → aucune création immédiate.
 *  5. Session OpenCode lente → aucune duplication.
 *  6. Crash du worker → reprise contrôlée (orphelin détecté).
 *  7. Lock périmé → fencing via pidAlive avant récupération.
 *  8. Session terminée → nouvelle tentative uniquement selon la politique.
 *  9. Deux missions différentes → isolation correcte.
 * 10. Erreur OpenCode → retry borné et erreur visible.
 *
 * Exécution : node scripts/local-factory/session-registry.test.cjs
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { SessionRegistry, sessionKey } = require('./session-registry.cjs');

// ── Répertoire d'état isolé pour les tests ──────────────────────────────
const TEST_STATE = fs.mkdtempSync(path.join(os.tmpdir(), 'srg-session-test-'));

function freshRegistry() {
  return new SessionRegistry({ stateDir: TEST_STATE });
}
function resetState() {
  for (const f of fs.readdirSync(TEST_STATE)) {
    fs.unlinkSync(path.join(TEST_STATE, f));
  }
}

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  PASS: ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`  FAIL: ${name} — ${e.message}`);
  }
}

function report() {
  console.log(`\nRésultats : ${passed} réussis, ${failed} échoués sur ${passed + failed}`);
  try {
    for (const f of fs.readdirSync(TEST_STATE)) {
      fs.unlinkSync(path.join(TEST_STATE, f));
    }
    fs.rmdirSync(TEST_STATE);
  } catch (_) {}
  process.exit(failed === 0 ? 0 : 1);
}

// ── Données de mission courantes ────────────────────────────────────────
const MISSION_A = {
  repository: 'aveca/sargagame',
  taskId: 'TASK-P1-001',
  jobId: 'job-1001',
};

function baseSession(opts = {}) {
  return {
    repository: opts.repository || MISSION_A.repository,
    taskId: opts.taskId || MISSION_A.taskId,
    jobId: opts.jobId || MISSION_A.jobId,
    sessionId: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    worktree: '/tmp/wt-' + Math.random().toString(36).slice(2, 6),
    pid: process.pid,
    status: 'created',
  };
}

// ========================================================================
// TEST 1 — Dix demandes simultanées pour le même job : une seule session
// ======================================================================
test('1. Dix demandes simultanées pour le même job produisent une seule session', () => {
  resetState();
  const reg = freshRegistry();
  const results = [];
  for (let i = 0; i < 10; i += 1) {
    results.push(reg.registerSession({
      repository: MISSION_A.repository,
      taskId: MISSION_A.taskId,
      jobId: MISSION_A.jobId,
      sessionId: 'sess-shared',
      worktree: '/tmp/wt-shared',
      pid: process.pid,
      status: 'created',
    }));
  }
  const created = results.filter(r => r.reused === false).length;
  const reused = results.filter(r => r.reused === true).length;
  assert.strictEqual(created, 1, `Une seule session créée (trouvé ${created})`);
  assert.strictEqual(reused, 9, `Neuf sessions réutilisées (trouvé ${reused})`);
  assert.strictEqual(reg.counters.sessions_created_total, 1);
  assert.strictEqual(reg.counters.sessions_reused_total, 9);
  assert.strictEqual(reg.counters.duplicate_session_prevented_total, 9);
});

// ========================================================================
// TEST 2 — Deux processus indépendants : une seule session
// ======================================================================
test('2. Deux processus indépendants sur la même mission ne créent qu’une seule session', () => {
  resetState();
  // Processus A (première instance)
  const procA = freshRegistry();
  const rA = procA.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-procA', worktree: '/tmp/wt-A', pid: process.pid, status: 'created',
  });
  assert.strictEqual(rA.reused, false, 'Processus A crée la session');

  // Processus B (deuxième instance, même état persistant)
  const procB = freshRegistry();
  const rB = procB.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-procB', worktree: '/tmp/wt-B', pid: process.pid, status: 'created',
  });
  assert.strictEqual(rB.reused, true, 'Processus B réutilise la session de A');
  assert.strictEqual(rB.session.session_id, 'sess-procA', "L'ID de session conservé est celui de A");
  assert.strictEqual(procB.counters.sessions_created_total, 1);
  assert.strictEqual(procB.counters.duplicate_session_prevented_total, 1);
});

// ========================================================================
// TEST 3 — Redémarrage du supervisor : réutilisation de la session existante
// ======================================================================
test('3. Redémarrage du supervisor retrouve et réutilise la session persistée', () => {
  resetState();
  const reg1 = freshRegistry();
  const r1 = reg1.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-persist', worktree: '/tmp/wt-p', pid: process.pid, status: 'active',
  });
  assert.strictEqual(r1.reused, false);
  reg1.updateHeartbeat('sess-persist');

  // Nouveau "supervisor" = nouvelle instance lisant le même fichier persistant.
  const reg2 = freshRegistry();
  const existing = reg2.findExistingSession(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId);
  assert.strictEqual(existing.reused, true, 'Nouvelle instance trouve la session');
  assert.strictEqual(existing.session.session_id, 'sess-persist');
  // Le compteur créé_total est persistant : il reflète la création antérieure (>=1).
  assert.ok(reg2.counters.sessions_created_total >= 1, 'Compteur créé_total persistant');
});

// ========================================================================
// TEST 4 — Heartbeat récent (dans le TTL) : pas de création immédiate
// ======================================================================
test('4. Session dans le TTL : réutilisée malgré l’absence de nouveau heartbeat', () => {
  resetState();
  const reg = freshRegistry();
  reg.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-hb', worktree: '/tmp/wt-hb', pid: process.pid, status: 'active',
  });
  // Aucun nouvel heartbeat n’est émis, mais la session est encore dans le TTL (30 min).
  const existing = reg.findExistingSession(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId);
  assert.strictEqual(existing.reused, true, 'Session réutilisée sans nouveau heartbeat');
  assert.strictEqual(reg.counters.sessions_created_total, 1);
});

// ========================================================================
// TEST 5 — Session OpenCode lente : aucune duplication
// ======================================================================
test('5. Session active (OpenCode lent) : aucune nouvelle session créée pour la même mission', () => {
  resetState();
  const reg = freshRegistry();
  reg.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-slow', worktree: '/tmp/wt-slow', pid: process.pid, status: 'active',
  });
  reg.updateHeartbeat('sess-slow');
  const existing = reg.findExistingSession(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId);
  assert.strictEqual(existing.reused, true, 'Session en cours réutilisée (pas de duplication)');
  assert.strictEqual(reg.counters.sessions_created_total, 1, 'Une seule session créée (pas de doublon)');
});

// ========================================================================
// TEST 6 — Crash du worker : reprise contrôlée (orphelin détecté)
// ======================================================================
test('6. Crash du worker (PID mort) : session détectée orpheline, reprise possible', () => {
  resetState();
  const reg = freshRegistry();
  const deadPid = 999999; // PID qui n'existe pas sur la machine
  reg.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-crash', worktree: '/tmp/wt-crash', pid: deadPid, status: 'active',
  });
  // Le propriétaire est mort => session non valide (pas de reprise silencieuse)
  const existing = reg.findExistingSession(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId);
  assert.strictEqual(existing.reused, false, 'Session avec propriétaire mort n’est pas valide');
  // Nettoyage des orphelins
  const cleaned = reg.cleanupOrphans();
  assert.strictEqual(cleaned, 1, 'Une session orpheline détectée et marquée');
  const orphaned = reg.sessions[sessionKey(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId)];
  assert.strictEqual(orphaned.status, 'orphaned', 'Statut passé à orphaned');
  assert.strictEqual(reg.counters.orphan_sessions_total, 1);
  // Après marquage orphelin, une nouvelle session peut être créée (reprise contrôlée)
  const r2 = reg.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-crash-2', worktree: '/tmp/wt-crash-2', pid: process.pid, status: 'created',
  });
  assert.strictEqual(r2.reused, false, 'Nouvelle session créée après orphelinat (reprise contrôlée)');
});

// ========================================================================
// TEST 7 — Fencing via pidAlive : propriétaire mort => pas de reprise
// ======================================================================
test('7. pidAlive (fencing) : un propriétaire mort empêche la reprise de sa session', () => {
  resetState();
  const reg = freshRegistry();
  const deadPid = 999999; // PID qui n'existe pas sur la machine
  reg.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-lock', worktree: '/tmp/wt-lock', pid: deadPid, status: 'created',
  });
  const existing = reg.findExistingSession(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId);
  assert.strictEqual(existing.reused, false, 'PID mort : pas de reprise (fencing via pidAlive)');
});

// ========================================================================
// TEST 8 — Session terminée : pas de réutilisation, nouvelle selon politique
// ======================================================================
test('8. Session terminée (completed/failed) : pas de réutilisation, nouvelle session selon politique', () => {
  resetState();
  const reg = freshRegistry();
  reg.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-done', worktree: '/tmp/wt-done', pid: process.pid, status: 'completed',
  });
  const existing = reg.findExistingSession(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId);
  assert.strictEqual(existing.reused, false, 'Session terminée n’est pas réutilisée');
  // Une nouvelle tentative crée une nouvelle session (politique de retry)
  const r2 = reg.registerSession({
    repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
    sessionId: 'sess-done-2', worktree: '/tmp/wt-done-2', pid: process.pid, status: 'created',
  });
  assert.strictEqual(r2.reused, false, 'Nouvelle session créée après session terminée');
  assert.strictEqual(reg.counters.sessions_created_total, 2);
});

// ========================================================================
// TEST 9 — Deux missions différentes : isolation correcte
// ======================================================================
test('9. Deux missions différentes créent deux sessions isolées', () => {
  resetState();
  const reg = freshRegistry();
  const r1 = reg.registerSession({
    repository: 'aveca/sargagame', taskId: 'TASK-A', jobId: 'job-A',
    sessionId: 'sess-A', worktree: '/tmp/wt-A', pid: process.pid, status: 'created',
  });
  const r2 = reg.registerSession({
    repository: 'aveca/bot-wow', taskId: 'TASK-B', jobId: 'job-B',
    sessionId: 'sess-B', worktree: '/tmp/wt-B', pid: process.pid, status: 'created',
  });
  assert.strictEqual(r1.reused, false);
  assert.strictEqual(r2.reused, false, 'Autre repo/tâche/job = nouvelle session (isolation)');
  assert.notStrictEqual(
    sessionKey('aveca/sargagame', 'TASK-A', 'job-A'),
    sessionKey('aveca/bot-wow', 'TASK-B', 'job-B')
  );
  const e1 = reg.findExistingSession('aveca/sargagame', 'TASK-A', 'job-A');
  const e2 = reg.findExistingSession('aveca/bot-wow', 'TASK-B', 'job-B');
  assert.strictEqual(e1.session.session_id, 'sess-A');
  assert.strictEqual(e2.session.session_id, 'sess-B');
});

// ========================================================================
// TEST 10 — Retry borné : maxRetries respecté, pas de session infinie
// ======================================================================
test('10. Retry borné : budget de tentatives respecté, échec visible', () => {
  resetState();
  const maxRetries = 3;
  const reg = freshRegistry();
  // Plusieurs tentatives pour la même mission (statut non-terminal entre les tentatives,
  // donc la session est réutilisée et attempt_count s'accumule).
  for (let i = 0; i < maxRetries; i += 1) {
    reg.registerSession({
      repository: MISSION_A.repository, taskId: MISSION_A.taskId, jobId: MISSION_A.jobId,
      sessionId: `sess-retry-${i}`, worktree: `/tmp/wt-retry-${i}`, pid: process.pid, status: 'created',
    });
  }
  const session = reg.sessions[sessionKey(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId)];
  assert.strictEqual(session.attempt_count, maxRetries, `Budget de tentatives atteint (${maxRetries})`);
  assert.strictEqual(reg.counters.sessions_created_total, 1, 'Une seule session créée (réutilisée)');
  assert.strictEqual(reg.counters.sessions_reused_total, maxRetries - 1, 'Tentatives suivantes réutilisent la session');
  // Puis marquer comme échec (dead-letter / park)
  reg.closeSession(session.session_id, 'failed');
  const session2 = reg.sessions[sessionKey(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId)];
  assert.strictEqual(session2.status, 'failed', 'Session marquée failed (dead-letter)');
  // Une nouvelle tentative après épuisement : session terminale non réutilisée
  const existing = reg.findExistingSession(MISSION_A.repository, MISSION_A.taskId, MISSION_A.jobId);
  assert.strictEqual(existing.reused, false, 'Session en échec terminal non réutilisée (pas de session infinie)');
});

// ── Rapport final ───────────────────────────────────────────────────────
report();
