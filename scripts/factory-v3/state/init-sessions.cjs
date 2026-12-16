#!/usr/bin/env node
/**
 * init-sessions.cjs — Initialise l'état persistant Factory V3 et enregistre
 * SESSION A (BOT-WOW #445/#282) et SESSION B (SARGAGAME #1899/#1900)
 * comme missions dans la file durable (queue.json) + registre (sessions.json).
 *
 * Ecrit : config.json, sessions.json, queue.json, heartbeat.json, status.json
 * Utilise uniquement les libs Factory V3 (atomic, queue, journal, lock) pour
 * garantir la cohérence du schéma et l'écriture atomique.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const atomic = require('../lib/atomic.cjs');
const queueLib = require('../lib/queue.cjs');
const journalLib = require('../lib/journal.cjs');

const STATE_DIR = path.resolve(__dirname);
const QUEUE_FILE = path.join(STATE_DIR, 'queue.json');
const SESSIONS_FILE = path.join(STATE_DIR, 'sessions.json');
const HEARTBEAT_FILE = path.join(STATE_DIR, 'heartbeat.json');
const STATUS_FILE = path.join(STATE_DIR, 'status.json');
const CONFIG_FILE = path.join(STATE_DIR, 'config.json');
const EVIDENCE_DIR = path.join(STATE_DIR, 'evidence');
const LOGS_DIR = path.join(STATE_DIR, 'logs');
const MISSIONS_DIR = path.join(STATE_DIR, 'missions');

const NOW = atomic.nowIso();
const PID = process.pid;

// ─────────────────────────────────────────────────────────────────────────────
// Modèle qualifié (voir MODEL_QUALIFICATION.md et run.cjs MODEL_CONFIG)
// ─────────────────────────────────────────────────────────────────────────────
const MODEL_CONFIG = {
  primary: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  fallback: 'nvidia/step-5-preview',
  provider: 'nvidia',
  source: 'C:\\Users\\user\\.config\\opencode\\opencode.json',
  toolCall: true,
  reason: 'modèle rapide avec tool calling, disponible gratuitement sur NVIDIA NIM',
};

// ─────────────────────────────────────────────────────────────────────────────
// Répertoires de travail (worktrees isolés par session)
// ─────────────────────────────────────────────────────────────────────────────
const WORKTREE_ROOT = path.resolve(__dirname, '..', '..', 'factory-v3-worktrees');

function ensureDirs() {
  for (const d of [STATE_DIR, EVIDENCE_DIR, LOGS_DIR, MISSIONS_DIR, WORKTREE_ROOT]) {
    atomic.ensureDir(d);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SESSION A — BOT-WOW #445/#282
// ─────────────────────────────────────────────────────────────────────────────
const SESSION_A = {
  sessionId: 'session-a-botwow-445-282',
  taskId: 'BW-P1-002',
  jobId: 'job-session-a-botwow-445-282',
  repo: 'casinobabe',
  repoId: 'casinobabe',
  repoFull: 'aveca/Casinobabe',
  branch: 'agent/coding/BW-445-282-offer-fr-consistency',
  worktree: path.join(WORKTREE_ROOT, 'session-a-botwow'),
  model: MODEL_CONFIG.primary,
  modelRole: 'primary',
  mission: 'BOT-WOW #445/#282 — offer EN/FR consistency, storefront, remove commercial friction, conversion, desktop/mobile tests, verified PR. No price/payment/checkout changes.',
  prompt: `MISSION SESSION A (BOT-WOW #445/#282).
Repository: aveca/Casinobabe (botwow) — local: C:\\Users\\user\\botwow
Branche de travail: agent/coding/BW-445-282-offer-fr-consistency
Modèle: ${MODEL_CONFIG.primary} (NVIDIA NIM)

Objectif: Offre EN/FR cohérente, vitrine commerciale, suppression des frictions commerciales, conversion, tests desktop/mobile, PR vérifiable.
Contraintes: AUCUN changement de prix, paiement, checkout ou fulfillment. Le contrat commercial est déja verifie sur main (9,00 € / 29,00 €, npm run validate OK).

Contexte: La branche main possede deja le index.html correct avec la section commerciale id="buy". Aucune modification n'est necessaire sur les tarifs/Payment Link/checkout/fulfillment.

Tache: Verifier que l'offre commerciale (EN/FR) est coherente sur la vitrine, que les frictions commerciales sont supprimees, que les tests desktop et mobile passent, et preparer une PR verifiable. Ne toucher ni aux prix, ni au paiement, ni au checkout, ni au fulfillment.

Livrable: rapport de session avec preuves (tests passes, diff, PR).`,
  status: 'created',
  createdAt: NOW,
};

// ─────────────────────────────────────────────────────────────────────────────
// SESSION B — SARGAGAME #1899/#1900
// ─────────────────────────────────────────────────────────────────────────────
const SESSION_B = {
  sessionId: 'session-b-sargagame-1899-1900',
  taskId: 'SG-P1-001',
  jobId: 'job-session-b-sargagame-1899-1900',
  repo: 'sargagame',
  repoId: 'sargagame',
  repoFull: 'aveca/sargagame',
  branch: 'agent/coding/SG-1899-1900-page-access-plage-purchase',
  worktree: path.join(WORKTREE_ROOT, 'session-b-sargagame'),
  model: MODEL_CONFIG.primary,
  modelRole: 'primary',
  mission: 'SARGAGAME #1899/#1900 — fix page-access defects, preserve qualified traffic, improve plage→purchase path, use real analytics, test improvements, verifiable PRs. No payment/price/scientific data changes.',
  prompt: `MISSION SESSION B (SARGAGAME #1899/#1900).
Repository: aveca/sargagame — local: C:\\Users\\user\\Documents\\GitHub\\sargagame
Branche de travail: agent/coding/SG-1899-1900-page-access-plage-purchase
Modèle: ${MODEL_CONFIG.primary} (NVIDIA NIM)

Objectif: Corriger les defects d'acces aux pages, preservrer le trafic qualifie, ameliorer le chemin plage->achat, utiliser de vraies analytics, tester les ameliorations, PRs verificables.
Contraintes: AUCUN changement de prix, paiement ou donnees scientifiques.

Contexte: SLA environ 995 min (objectif 900 min). Dernier Sentinel: OPERATIONAL_SLA_BREACHED. ciFailures=6, sensorStatus=PROVEN. Incident #1117. Donnees satellite anciennes (erddapTimestamp 2026-11-28T12:00:00Z, age 26 256 min). Fail-clos sur la fraicheur. Pas de nouvel echec HTTP confirme.

Tache: Diagnostiquer incident #1117, verifier les timestamps des donnees, verifier les 6 echecs CI, verifier le deploiement Cloudflare, controler les 6 domaines (HTTP + contenu LIVE), reconcilier le Sentinel. Ne toucher ni aux prix, ni au paiement, ni aux donnees scientifiques.

Livrable: rapport de session avec preuves (tests passes, diff, PR).`,
  status: 'created',
  createdAt: NOW,
};

function writeJson(file, obj) {
  atomic.writeJsonAtomic(file, obj);
  console.log(`[init] ${path.basename(file)} ecrit`);
}

// 1. config.json — configuration d'execution de l'usine
const config = {
  version: '3.0.0',
  initializedAt: NOW,
  pid: PID,
  model: MODEL_CONFIG,
  agentExecutor: {
    configured: false,
    note: 'FACTORY_V3_AGENT_CMD ou --agent-cmd requis pour executeAgentTask. Aucun executeur defini par defaut : les missions restent BLOQUEES (AGENT_EXECUTOR_NOT_CONFIGURED) tant quaucune commande reelle nest fournie. Aucune simulation.',
  },
  repos: {
    casinobabe: { id: 'casinobabe', repo: 'aveca/Casinobabe', local: 'C:\\Users\\user\\botwow', defaultBranch: 'main', testCmd: 'git diff --check', deployCmd: null },
    sargagame: { id: 'sargagame', repo: 'aveca/sargagame', local: 'C:\\Users\\user\\Documents\\GitHub\\sargagame', defaultBranch: 'main', testCmd: 'npm test', deployCmd: null },
  },
  sessions: [SESSION_A.sessionId, SESSION_B.sessionId],
  maxConcurrentSessions: 2,
  singleFlight: true,
};
writeJson(CONFIG_FILE, config);

// 2. sessions.json — registre des sessions (single-flight par mission)
const sessions = {
  version: '3.0.0',
  updatedAt: NOW,
  sessionTtlMin: 30,
  maxSessionAttempts: 3,
  sessions: {
    [SESSION_A.sessionId]: {
      ...SESSION_A,
      state: SESSION_A.status,
      attempts: 0,
      maxAttempts: 3,
      lastHeartbeatAt: null,
      pid: null,
      token: null,
      owner: 'factory-v3',
      missionKey: `${SESSION_A.repo}|${SESSION_A.branch}|${SESSION_A.mission.slice(0, 40)}`,
    },
    [SESSION_B.sessionId]: {
      ...SESSION_B,
      state: SESSION_B.status,
      attempts: 0,
      maxAttempts: 3,
      lastHeartbeatAt: null,
      pid: null,
      token: null,
      owner: 'factory-v3',
      missionKey: `${SESSION_B.repo}|${SESSION_B.branch}|${SESSION_B.mission.slice(0, 40)}`,
    },
  },
};
writeJson(SESSIONS_FILE, sessions);

// 3. queue.json — file durable des missions (idempotente par dedupeKey)
const queue = {
  version: '3.0.0',
  updatedAt: NOW,
  jobs: [
    {
      ...queueLib.normalize({ jobId: SESSION_A.jobId, repo: SESSION_A.repo, branch: SESSION_A.branch, task: SESSION_A.mission, severity: 1, maxAttempts: 3 }, QUEUE_FILE),
      createdAt: NOW,
      updatedAt: NOW,
      status: 'pending',
      attempts: 0,
      lastHeartbeatAt: null,
      pid: null,
      token: null,
      resumedFrom: null,
      reason: null,
      sessionId: SESSION_A.sessionId,
      taskId: SESSION_A.taskId,
      model: SESSION_A.model,
      modelRole: SESSION_A.modelRole,
      worktree: SESSION_A.worktree,
    },
    {
      ...queueLib.normalize({ jobId: SESSION_B.jobId, repo: SESSION_B.repo, branch: SESSION_B.branch, task: SESSION_B.mission, severity: 1, maxAttempts: 3 }, QUEUE_FILE),
      createdAt: NOW,
      updatedAt: NOW,
      status: 'pending',
      attempts: 0,
      lastHeartbeatAt: null,
      pid: null,
      token: null,
      resumedFrom: null,
      reason: null,
      sessionId: SESSION_B.sessionId,
      taskId: SESSION_B.taskId,
      model: SESSION_B.model,
      modelRole: SESSION_B.modelRole,
      worktree: SESSION_B.worktree,
    },
  ],
};
writeJson(QUEUE_FILE, queue);

// 4. heartbeat.json — battement de coeur du runner (idle, aucune mission en cours)
const heartbeat = {
  pid: PID,
  at: NOW,
  cycle: 0,
  jobId: null,
  status: 'IDLE',
  uptimeMs: 0,
  sessions: { [SESSION_A.sessionId]: 'created', [SESSION_B.sessionId]: 'created' },
  note: 'Factory V3 initialise — sessions creées, aucune execution encore (agent executor non configure)',
};
writeJson(HEARTBEAT_FILE, heartbeat);

// 5. status.json — instantane superviseur
const status = {
  generatedAt: NOW,
  pid: PID,
  stateDir: STATE_DIR,
  runner: {
    startedAt: NOW,
    state: 'CONFIGURED',
    currentJobId: null,
    cycles: 0,
    mode: 'init',
    granted: [],
    lastIdleAt: NOW,
  },
  lock: { locked: false, holder: null, reason: null },
  queue: { total: 2, byStatus: { pending: 2 }, updatedAt: NOW },
  heartbeat,
  stopFilePresent: false,
  jobs: [
    { jobId: SESSION_A.jobId, repo: SESSION_A.repo, branch: SESSION_A.branch, status: 'pending', attempts: 0, reason: null, updatedAt: NOW },
    { jobId: SESSION_B.jobId, repo: SESSION_B.repo, branch: SESSION_B.branch, status: 'pending', attempts: 0, reason: null, updatedAt: NOW },
  ],
  missions: {
    [SESSION_A.jobId]: { jobId: SESSION_A.jobId, state: 'queued', verdict: null, code: null, updatedAt: NOW },
    [SESSION_B.jobId]: { jobId: SESSION_B.jobId, state: 'queued', verdict: null, code: null, updatedAt: NOW },
  },
  granted: [],
};
writeJson(STATUS_FILE, status);

// 6. Journalisation des evenements d'initialisation
journalLib.record(path.join(STATE_DIR, 'journal.jsonl'), {
  event: 'factory.initialized',
  pid: PID,
  at: NOW,
  sessions: [SESSION_A.sessionId, SESSION_B.sessionId],
  jobs: [SESSION_A.jobId, SESSION_B.jobId],
  model: MODEL_CONFIG.primary,
});
journalLib.record(path.join(STATE_DIR, 'journal.jsonl'), {
  event: 'session.created',
  sessionId: SESSION_A.sessionId,
  jobId: SESSION_A.jobId,
  taskId: SESSION_A.taskId,
  repo: SESSION_A.repo,
  branch: SESSION_A.branch,
  model: SESSION_A.model,
  status: 'created',
  at: NOW,
});
journalLib.record(path.join(STATE_DIR, 'journal.jsonl'), {
  event: 'session.created',
  sessionId: SESSION_B.sessionId,
  jobId: SESSION_B.jobId,
  taskId: SESSION_B.taskId,
  repo: SESSION_B.repo,
  branch: SESSION_B.branch,
  model: SESSION_B.model,
  status: 'created',
  at: NOW,
});

console.log('\n=== INITIALISATION TERMINEE ===');
console.log(`Etat: ${STATE_DIR}`);
console.log(`Sessions: ${SESSION_A.sessionId} (${SESSION_A.repo}), ${SESSION_B.sessionId} (${SESSION_B.repo})`);
console.log(`Jobs: ${SESSION_A.jobId}, ${SESSION_B.jobId}`);
console.log(`Modele: ${MODEL_CONFIG.primary}`);
console.log('\nBloquant: executeAgentTask requiert --agent-cmd ou FACTORY_V3_AGENT_CMD.');
console.log('Aucune mission ne sera simulee tant quaucun executeur reel nest configure.');
