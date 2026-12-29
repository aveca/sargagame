#!/usr/bin/env node
/**
 * agent-executor.cjs — Wrapper exécutant une mission Factory V3 via `opencode run`.
 *
 * SESSIONS OPENCODE PERSISTANTES :
 *   - Première exécution : `opencode run --format json <task>` → crée une session,
 *     capture le sessionID depuis la sortie JSON et le stocke dans FACTORY_CTX_FILE.
 *   - Exécutions suivantes : `opencode run --session <sessionId> --format json <task>`
 *     → reprend exactement là où la session s'est arrêtée (contexte conservé).
 *
 * HEARTBEAT : fichier JSON mis à jour toutes les 30 s (configurable), lisible par
 * le superviseur Factory V3 pour détecter un agent figé.
 *
 * INACTIVITÉ : si aucun output stdout pendant INACTIVITY_TIMEOUT_MS (défaut 10 min),
 * l'agent est considéré comme bloqué et l'exécution s'arrête (SIGTERM). Pas de
 * timeout total arbitraire : un agent qui travaille normalement ne meurt jamais
 * à cause d'une limite de 30 min.
 *
 * Variables d'environnement (injectées par executeAgentTask / run.cjs) :
 *   FACTORY_JOB_ID, FACTORY_REPO, FACTORY_BRANCH, FACTORY_TASK, FACTORY_CTX_FILE
 *
 * Aucune simulation : si opencode échoue, la mission est BLOQUÉE / ÉCHEC.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const STATE_DIR = process.env.FACTORY_V3_STATE_DIR || path.resolve(__dirname);
const HEARTBEAT_FILE = path.join(STATE_DIR, 'heartbeat.json');

const jobId = process.env.FACTORY_JOB_ID || '(inconnu)';
const repo = process.env.FACTORY_REPO || '(inconnu)';
const branch = process.env.FACTORY_BRANCH || '(inconnu)';
const task = process.env.FACTORY_TASK || '';
const ctxFile = process.env.FACTORY_CTX_FILE || path.join(STATE_DIR, `${jobId}-agent-ctx.json`);
const modelOverride = process.env.FACTORY_V3_MODEL || null;

// Contrat de mission : préfixé à chaque tâche pour forcer un livrable concret
// (code + tests + commit) au lieu d'un rapport d'exploration.
let contract = '';
try { contract = fs.readFileSync(path.join(STATE_DIR, 'mission-contract.md'), 'utf8'); } catch (_) {}
const fullTask = contract && !task.includes('MISSION CONTRACT') ? `${contract}\n\n# TÂCHE\n\n${task}` : task;

const INACTIVITY_TIMEOUT_MS = Number(process.env.FACTORY_V3_INACTIVITY_MS) || 10 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = Number(process.env.FACTORY_V3_HEARTBEAT_MS) || 30 * 1000;

if (!task) {
  console.error(`[agent-executor] jobId=${jobId} repo=${repo} branch=${branch} : FACTORY_TASK vide — abandon.`);
  process.exit(2);
}

console.log(`[agent-executor] jobId=${jobId} repo=${repo} branch=${branch}`);
console.log(`[agent-executor] inactivité max=${INACTIVITY_TIMEOUT_MS}ms, heartbeat=${HEARTBEAT_INTERVAL_MS}ms`);
console.log(`[agent-executor] tâche=${task.slice(0, 120)}...`);

// ── Heartbeat ────────────────────────────────────────────────────────────────
function writeHeartbeat(phase, extra = {}) {
  const hb = {
    pid: process.pid,
    jobId, repo, branch,
    phase,
    at: new Date().toISOString(),
    uptimeMs: process.uptime() * 1000,
    ...extra,
  };
  try { fs.writeFileSync(HEARTBEAT_FILE, JSON.stringify(hb, null, 2)); } catch (_) {}
}

// ── Lire le sessionId stocké depuis le ctx file ──────────────────────────────
function readStoredSessionId() {
  try {
    const raw = fs.readFileSync(ctxFile, 'utf8');
    const ctx = JSON.parse(raw);
    return ctx.openCodeSessionId || null;
  } catch (_) { return null; }
}

// ── Écrire le sessionId dans le ctx file ─────────────────────────────────────
function writeStoredSessionId(sessionId) {
  try {
    let ctx = {};
    try { ctx = JSON.parse(fs.readFileSync(ctxFile, 'utf8')); } catch (_) {}
    ctx.openCodeSessionId = sessionId;
    ctx.jobId = jobId;
    ctx.repo = repo;
    ctx.branch = branch;
    ctx.updatedAt = new Date().toISOString();
    fs.writeFileSync(ctxFile, JSON.stringify(ctx, null, 2));
  } catch (_) {}
}

// ── Exécuter opencode run et capturer le sessionID depuis le flux JSON ───────
function runOpencode(sessionIdOpt) {
  return new Promise((resolve) => {
    const args = ['run', '--format', 'json'];
    if (modelOverride) {
      args.push('--model', modelOverride);
      console.log(`[agent-executor] modèle forcé : ${modelOverride}`);
    }
    if (sessionIdOpt) args.push('--session', sessionIdOpt);
    args.push(fullTask);

    const child = spawn('opencode', args, {
      cwd: process.cwd(),
      shell: true,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FACTORY_SESSION_ID: sessionIdOpt || '' },
    });

    let stdoutBuffer = '';
    let stderrBuffer = '';
    let lastOutputAt = Date.now();
    let exited = false;
    let exitCode = null;
    let capturedSessionId = null;

    const hbTimer = setInterval(() => {
      writeHeartbeat(exited ? 'exited' : 'running.agent', { exitCode, sessionId: capturedSessionId || sessionIdOpt });
    }, HEARTBEAT_INTERVAL_MS);

    const inactivityTimer = setInterval(() => {
      const idle = Date.now() - lastOutputAt;
      if (idle > INACTIVITY_TIMEOUT_MS && !exited) {
        console.error(`[agent-executor] jobId=${jobId} INACTIVITÉ ${Math.round(idle / 1000)}s > ${INACTIVITY_TIMEOUT_MS / 1000}s — arrêt de l'agent.`);
        try { child.kill('SIGTERM'); } catch (_) {}
        writeHeartbeat('inactivity-killed', { idleMs: idle, killed: true });
        exited = true;
        exitCode = 1;
        clearInterval(hbTimer);
        clearInterval(inactivityTimer);
        resolve({ ok: false, code: 'AGENT_INACTIVE', exitCode: 1, sessionId: capturedSessionId });
      }
    }, 10 * 1000);

    child.stdout.on('data', (data) => {
      const chunk = data.toString();
      stdoutBuffer += chunk;
      lastOutputAt = Date.now();
      // Capturer le sessionID depuis les événements JSON
      for (const line of chunk.split('\n')) {
        if (!line.trim()) continue;
        try {
          const ev = JSON.parse(line);
          if (ev.sessionID && !capturedSessionId) {
            capturedSessionId = ev.sessionID;
            writeStoredSessionId(capturedSessionId);
            console.log(`[agent-executor] session OpenCode capturée : ${capturedSessionId}`);
          }
        } catch (_) {}
      }
      process.stdout.write(chunk.slice(-500));
    });

    child.stderr.on('data', (data) => {
      const chunk = data.toString();
      stderrBuffer += chunk;
      lastOutputAt = Date.now();
      process.stderr.write(chunk.slice(-500));
    });

    child.on('error', (err) => {
      writeHeartbeat('error', { error: err && err.code ? err.code : String(err) });
      console.error(`[agent-executor] jobId=${jobId} erreur spawn :`, err && err.message ? err.message : String(err));
      exited = true;
      exitCode = 2;
      clearInterval(hbTimer);
      clearInterval(inactivityTimer);
      resolve({ ok: false, code: 'AGENT_SPAWN_ERROR', exitCode: 2, sessionId: capturedSessionId });
    });

    child.on('close', (code, signal) => {
      exited = true;
      exitCode = typeof code === 'number' ? code : (signal ? 128 + (typeof signal === 'number' ? signal : 0) : 1);
      writeHeartbeat('exited', { exitCode, stdoutLen: stdoutBuffer.length, stderrLen: stderrBuffer.length, sessionId: capturedSessionId });
      clearInterval(hbTimer);
      clearInterval(inactivityTimer);
      const ok = exitCode === 0 && !stdoutBuffer.includes('Session not found');
      resolve({ ok, code: ok ? 'AGENT_OK' : 'AGENT_FAILURE', exitCode, sessionId: capturedSessionId, stdout: stdoutBuffer, stderr: stderrBuffer });
    });

    process.on('exit', () => {
      try { if (!exited) child.kill('SIGTERM'); } catch (_) {}
      clearInterval(hbTimer);
      clearInterval(inactivityTimer);
    });
  });
}

// ── Point d'entrée ───────────────────────────────────────────────────────────
(async () => {
  const stored = readStoredSessionId();

  let result;
  if (stored) {
    console.log(`[agent-executor] reprise session existante : ${stored}`);
    result = await runOpencode(stored);
  } else {
    console.log(`[agent-executor] création nouvelle session OpenCode`);
    result = await runOpencode(null);
  }

  console.log(`[agent-executor] jobId=${jobId} terminé — ok=${result.ok} code=${result.code} exitCode=${result.exitCode} sessionId=${result.sessionId}`);
  writeHeartbeat('finished', { ok: result.ok, code: result.code, exitCode: result.exitCode, sessionId: result.sessionId });
  process.exit(result.ok ? 0 : 1);
})();
