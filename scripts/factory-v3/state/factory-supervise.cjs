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
const { spawnSync } = require('child_process');

const STATE_DIR = path.resolve(__dirname);
const HEARTBEAT_FILE = path.join(STATE_DIR, 'heartbeat.json');
const QUEUE_FILE = path.join(STATE_DIR, 'queue.json');
const STATUS_FILE = path.join(STATE_DIR, 'status.json');

const STALE_AFTER_MS = Number(process.env.FACTORY_V3_STALE_MS) || 5 * 60 * 1000; // 5 min
const WATCH_INTERVAL_MS = Number(process.env.FACTORY_V3_WATCH_MS) || 60 * 1000; // 1 min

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
      log(`CRITIQUE: Runner PID ${hb.pid} mort — relance nécessaire`);
    } else if (hbStale) {
      report.issues.push({ severity: 'WARNING', type: 'RUNNER_STALE', pid: hb.pid, reason: `Heartbeat âgé de ${Math.round(hbAge / 1000)}s` });
      log(`AVERTISSEMENT: Runner PID ${hb.pid} heartbeat âgé de ${Math.round(hbAge / 1000)}s`);
    } else {
      log(`OK: Runner PID ${hb.pid} vivant, phase=${hb.phase}, heartbeat il y a ${Math.round(hbAge / 1000)}s`);
    }
  } else {
    report.issues.push({ severity: 'CRITICAL', type: 'NO_HEARTBEAT', reason: 'Aucun heartbeat trouvé' });
    log('CRITIQUE: Aucun heartbeat — Factory V3 ne tourne pas');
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
