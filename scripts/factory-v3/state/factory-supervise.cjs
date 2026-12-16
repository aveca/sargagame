#!/usr/bin/env node
/**
 * factory-supervise.cjs — Supervision permanente de Factory V3.
 *
 * Vérifie :
 *  1. Que le processus orchestrateur (run.cjs) est vivant (PID dans heartbeat.json)
 *  2. Que le heartbeat des sessions est récent (< staleAfterMs)
 *  3. Que les jobs bloqués sont repris (retry) si attempts < maxAttempts
 *
 * Usage :
 *   node scripts/factory-v3/state/factory-supervise.cjs --check    (une fois)
 *   node scripts/factory-v3/state/factory-supervise.cjs --watch    (boucle, toutes les 60s)
 *
 * Peut être appelé par une tâche planifiée Windows toutes les 5 minutes.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const STATE_DIR = path.resolve(__dirname);
const HEARTBEAT_FILE = path.join(STATE_DIR, 'heartbeat.json');
const QUEUE_FILE = path.join(STATE_DIR, 'queue.json');
const STATUS_FILE = path.join(STATE_DIR, 'status.json');
const RESTART_FILE = path.join(STATE_DIR, 'supervisor-restart.json');
const REPO_ROOT = path.resolve(STATE_DIR, '..', '..', '..');

const STALE_AFTER_MS = Number(process.env.FACTORY_V3_STALE_MS) || 5 * 60 * 1000; // 5 min
const WATCH_INTERVAL_MS = Number(process.env.FACTORY_V3_WATCH_MS) || 60 * 1000; // 1 min
const RESTART_COOLDOWN_MS = Number(process.env.FACTORY_V3_RESTART_COOLDOWN_MS) || 10 * 60 * 1000; // 10 min
const LOCK_FILE = path.join(STATE_DIR, 'factory.lock');
const lockLib = require(path.join(STATE_DIR, '..', 'lib', 'lock.cjs'));

/**
 * Nettoie un verrou global périmé quand le runner est mort.
 * `acquire` fait lui-même les contrôles de sécurité (PID vivant ? recyclé ?
 * fail-closed si doute) : si on l'obtient, le détenteur était réellement mort
 * et on relâche immédiatement. Un détenteur vivant n'est JAMAIS préempté.
 */
function clearStaleLock() {
  const r = lockLib.acquire({ lockFile: LOCK_FILE, label: 'supervisor-probe', staleAfterMs: 10 * 60 * 1000 });
  if (r.ok) { r.release(); log('Verrou global périmé nettoyé (détenteur mort)'); return true; }
  log(`Verrou global non nettoyé : ${r.reason}`);
  return false;
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}

function nowIso() { return new Date().toISOString(); }

function log(msg) { console.log(`[${nowIso()}] ${msg}`); }

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) { return e.code === 'EPERM'; }
}

/** Une mission reste à faire ? (pending, ou bloquée/échouée avec tentatives restantes) */
function hasActionableJobs(queue) {
  if (!queue || !Array.isArray(queue.jobs)) return false;
  return queue.jobs.some(j => {
    const s = j.status || 'pending';
    const attempts = Number(j.attempts || 0);
    const max = Number(j.maxAttempts || 3);
    if (s === 'pending' || s === 'started') return attempts < max;
    if (s === 'blocked' || s === 'failed') return attempts < max;
    return false;
  });
}

/**
 * Redémarre réellement le runner (pas seulement le signaler) :
 * processus détaché, fenêtre masquée, verrou global = anti-doublon.
 * Cooldown persistant : deux redémarrages ne peuvent pas s'enchaîner en moins
 * de RESTART_COOLDOWN_MS, même si le superviseur est relancé entre-temps.
 */
function maybeRestart(reason, queue) {
  if (!hasActionableJobs(queue)) { log(`Aucun job actionnable — pas de redémarrage (${reason})`); return null; }
  const last = readJson(RESTART_FILE);
  const lastAt = last && last.at ? Date.parse(last.at) : 0;
  const since = Date.now() - lastAt;
  if (since < RESTART_COOLDOWN_MS) {
    log(`Redémarrage en cooldown (${Math.round((RESTART_COOLDOWN_MS - since) / 1000)}s restantes) — ${reason}`);
    return null;
  }
  const executor = path.join(STATE_DIR, 'agent-executor.cjs');
  const cmd = `node scripts\\factory-v3\\state\\run-cycle.cjs >> scripts\\factory-v3\\state\\supervisor-restart.log 2>&1`;
  const child = spawn('cmd.exe', ['/c', cmd], {
    cwd: REPO_ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: {
      ...process.env,
      FACTORY_V3_AGENT_CMD: `node ${executor}`,
      FACTORY_V3_GRANT_FLAGS: process.env.FACTORY_V3_GRANT_FLAGS || '--allow-publish --allow-pr --allow-ci-wait',
    },
  });
  child.unref();
  try { fs.writeFileSync(RESTART_FILE, JSON.stringify({ at: nowIso(), pid: child.pid, reason }, null, 2)); } catch (_) {}
  log(`Runner REDÉMARRÉ (PID ${child.pid}) — motif : ${reason}`);
  return child.pid;
}

function check() {
  const hb = readJson(HEARTBEAT_FILE);
  const queue = readJson(QUEUE_FILE);
  const status = readJson(STATUS_FILE);

  const report = {
    at: nowIso(),
    heartbeat: hb,
    queueStats: queue ? { total: queue.jobs.length, byStatus: {} } : null,
    issues: [],
  };

  if (queue) {
    for (const j of queue.jobs) report.queueStats.byStatus[j.status] = (report.queueStats.byStatus[j.status] || 0) + 1;
  }

  // 1. Vérifier le heartbeat du runner
  if (hb && hb.pid) {
    const alive = pidAlive(hb.pid);
    const hbAge = hb.at ? Date.now() - Date.parse(hb.at) : Infinity;
    const hbStale = hbAge > STALE_AFTER_MS;
    report.runner = { pid: hb.pid, alive, hbAgeMs: hbAge, stale: hbStale, phase: hb.phase };

    if (!alive) {
      report.issues.push({ severity: 'CRITICAL', type: 'RUNNER_DEAD', pid: hb.pid, reason: `PID ${hb.pid} introuvable` });
      log(`CRITIQUE: Runner PID ${hb.pid} mort`);
      clearStaleLock();
      report.restartPid = maybeRestart(`runner mort (PID ${hb.pid})`, queue);
    } else if (hbStale) {
      report.issues.push({ severity: 'WARNING', type: 'RUNNER_STALE', pid: hb.pid, reason: `Heartbeat âgé de ${Math.round(hbAge / 1000)}s` });
      log(`AVERTISSEMENT: Runner PID ${hb.pid} heartbeat âgé de ${Math.round(hbAge / 1000)}s`);
    } else {
      log(`OK: Runner PID ${hb.pid} vivant, phase=${hb.phase}, heartbeat il y a ${Math.round(hbAge / 1000)}s`);
    }
  } else {
    report.issues.push({ severity: 'CRITICAL', type: 'NO_HEARTBEAT', reason: 'Aucun heartbeat trouvé' });
    log('CRITIQUE: Aucun heartbeat — Factory V3 ne tourne pas');
    clearStaleLock();
    report.restartPid = maybeRestart('aucun heartbeat', queue);
  }

  // 2. Vérifier les jobs bloqués repris
  if (queue) {
    const blocked = queue.jobs.filter(j => j.status === 'blocked');
    for (const j of blocked) {
      const attempts = Number(j.attempts || 0);
      const maxAttempts = Number(j.maxAttempts || 3);
      if (attempts < maxAttempts) {
        log(`Job bloqué repris : ${j.jobId} (tentative ${attempts + 1}/${maxAttempts})`);
        report.issues.push({ severity: 'INFO', type: 'JOB_BLOCKED_RETRY', jobId: j.jobId, attempts });
      } else {
        log(`Job bloqué épuisé : ${j.jobId} (${attempts}/${maxAttempts})`);
      }
    }
  }

  // 3. Résumé
  log(`Résumé: ${report.queueStats ? report.queueStats.total : 0} jobs, ${report.issues.length} problème(s)`);
  return report;
}

function watch() {
  log(`Démarrage de la surveillance (vérification toutes les ${WATCH_INTERVAL_MS / 1000}s)`);
  check();
  const timer = setInterval(check, WATCH_INTERVAL_MS);
  process.on('SIGINT', () => { clearInterval(timer); log('Arrêt de la surveillance'); process.exit(0); });
  process.on('SIGTERM', () => { clearInterval(timer); log('Arrêt de la surveillance'); process.exit(0); });
}

const args = process.argv.slice(2);
if (args.includes('--watch')) watch();
else check();
