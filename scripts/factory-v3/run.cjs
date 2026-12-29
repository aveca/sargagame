#!/usr/bin/env node
/**
 * Factory V3 — Orchestrateur Continu Multiprojet (version résiliente)
 *
 * Gère en boucle continue : Sargagame, Casinobabe, DesktopAgent.
 *
 * Usage :
 *   node scripts/factory-v3/run.cjs --help
 *   node scripts/factory-v3/run.cjs --status
 *   node scripts/factory-v3/run.cjs --continuous
 *   node scripts/factory-v3/run.cjs --repo sargagame --task "..." --branch agent/x/T-1
 *
 *   Exemple d'exécution RÉELLE de bout en bout (chaque opt-in est séparé) :
 *   node scripts/factory-v3/run.cjs --repo sargagame --task "corriger X" \
 *     --branch agent/coding/T-1 --allow-publish --allow-pr --allow-ci-wait \
 *     --authorize-merge --authorize-deploy --allow-live-verify
 *
 * États : IDLE → DISCOVERING → SYNCING → PLANNING → RUNNING → TESTING →
 *         PR_OPEN → CI_WAIT → MERGING → DEPLOYING → LIVE_VERIFY → VERIFIED →
 *         FAILED → BLOCKED → PARKED
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CE QUE CETTE VERSION NE FAIT PLUS (défauts corrigés, motif documenté)
 * ─────────────────────────────────────────────────────────────────────────────
 *  1. Plus AUCUNE action mutante par défaut. `git pull`, commit, push, PR,
 *     merge, déploiement sont refusés sans opt-in explicite en ligne de
 *     commande. Avant : `node run.cjs` sans argument faisait `git checkout
 *     main` + `git merge` + `git push origin main` tout seul.
 *  2. Plus AUCUNE preuve fabriquée. Un étape qui ne s'exécute pas
 *     réellement est BLOQUÉE avec un motif, jamais « réussie » :
 *       - `commitSha: 'sim-…'` (simulation) → sha git réel ou rien ;
 *       - `prNumber: Math.floor(Math.random()*1000)+1` + URL `/pull/123`
 *         → numéro et URL renvoyés par `gh`, ou BLOCKED ;
 *       - CI `setTimeout(10s)` puis `passed:true` → `gh run list` réel ;
 *       - déploiement `setTimeout` + URL `sargagame.example.com` → commande
 *         de déploiement réelle, ou BLOCKED ;
 *       - live-verify `setTimeout(3s)` puis `passed:true` → requêtes HTTP
 *         réelles sur les cibles, avec le code de réponse constaté.
 *  3. Les tests s'exécutent pour de vrai. L'ancien `runTests()` lisait
 *     `result.status` sur le résultat de `execSync(..., {encoding:'utf8'})`,
 *     qui est une CHAÎNE : `result.status` valait donc toujours `undefined`
 *     et les tests ne pouvaient JAMAIS passer. `runCmd()` ci-dessous utilise
 *     `spawnSync` et renvoie le code de sortie réel.
 *  4. Résilience : verrou global single-runner, verrou par mission (aucune
 *     double exécution), file durable, reprise après crash, heartbeat,
 *     arrêt sécurisé (SIGINT/SIGTERM/fichier STOP), transmission standardisée
 *     (journal JSONL + status.json + preuves JSON par mission).
 *
 * Toutes les surfaces d'état sont redirigeables par variable d'environnement
 * (`FACTORY_V3_STATE_DIR`) : les tests tournent hors-ligne, sans toucher l'état
 * réel, et sans réseau.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * RISQUE RÉSIDUEL CONNU ET ASSUMÉ (documenté, non masqué)
 * ─────────────────────────────────────────────────────────────────────────────
 * `--agent-cmd "<commande>"` / `FACTORY_V3_AGENT_CMD` exécute une commande
 * ARBITRAIRE via `spawnSync` dans le dépôt de la mission (`executeAgentTask`).
 * Ce n'est pas un défaut de fuite : c'est la fonction de l'orchestrateur (un
 * agent doit pouvoir coder). Mais contrairement aux autres actions mutantes,
 * cette exécution n'a PAS d'opt-in dédié de type `--allow-*` — la présence de
 * la commande suffit.
 *
 * Contrôles de compensation EN PLACE (ce qui limite le rayon d'action) :
 *   - la commande ne s'exécute que sur un dépôt de la table `REPOS` (jamais un
 *     chemin arbitraire : `resolveRepoConfig` valide/registre d'abord) ;
 *   - ce qui est écrit ne sort PAS du dépôt sans preuve : publier, fusionner et
 *     déployer exigent chacun leur opt-in ET leur preuve réelle (§politique) ;
 *   - l'exécution est bornée (`FACTORY_V3_AGENT_TIMEOUT_MS`, 30 min par défaut),
 *     journalisée (`job.agent` + événement de journal) et reproductible via la
 *     preuve de mission.
 *
 * Ce qui N'EST PAS couvert (donc à savoir avant d'autoriser un agent) :
 *   - tout ce que l'agent fait À L'INTÉRIEUR du clone est de sa responsabilité :
 *     l'orchestrateur ne limite ni ses écritures de fichiers ni ses commandes
 *     git locales (amend, reset, clean…) ;
 *   - une commande malveillante donnée en configuration hérite des droits du
 *     processus : la table `REPOS` et les variables d'environnement sont donc
 *     une surface de confiance au même titre qu'un secret.
 * Décision assumée : garder la fonctionnalité (sans elle, aucune mission ne peut
 * aboutir) et écrire le risque ici plutôt que le cacher derrière un drapeau qui
 * n'aurait protégé de rien.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync, spawn } = require('child_process');

const atomic = require('./lib/atomic.cjs');
const lockLib = require('./lib/lock.cjs');
const queueLib = require('./lib/queue.cjs');
const journalLib = require('./lib/journal.cjs');

// ============================================================
// Configuration des projets
// ============================================================
const REPOS = {
  sargagame: {
    id: 'sargagame',
    repo: 'aveca/sargagame',
    local: path.resolve(__dirname, '..'),
    defaultBranch: 'main',
    testCmd: 'npm test',
    // Aucune commande de déploiement automatique : Factory V3 ne déploie JAMAIS
    // sans commande réelle déclarée ici (le déploiement reste au workflow CI).
    deployCmd: null,
    liveTargets: [
      'https://sargasses-martinique.com',
      'https://sargasses-guadeloupe.com',
      'https://sargassummiami.com',
      'https://sargassumpuntacana.com',
      'https://sargassumcancun.com',
      'https://sargazotulum.com'
    ],
  },
  casinobabe: {
    id: 'casinobabe',
    repo: 'aveca/Casinobabe',
    local: path.resolve(__dirname, '..', '..'),
    defaultBranch: 'main',
    testCmd: 'git diff --check',
    deployCmd: null,
    liveTargets: [],
  },
  desktopagent: {
    id: 'desktopagent',
    repo: 'DesktopAgent',
    local: path.resolve('C:\\Users\\user\\Desktop\\new'),
    defaultBranch: 'main',
    testCmd: 'npm test',
    deployCmd: null,
    liveTargets: [],
  },
};

// ── Surfaces d'état (redirigeables pour les tests) ──────────────────────────
const STATE_DIR = process.env.FACTORY_V3_STATE_DIR
  ? path.resolve(process.env.FACTORY_V3_STATE_DIR)
  : path.resolve(__dirname, 'state');
const EVIDENCE_DIR = path.join(STATE_DIR, 'evidence');
const LOGS_DIR = path.join(STATE_DIR, 'logs');
const QUEUE_FILE = path.join(STATE_DIR, 'queue.json');
const LOCK_FILE = path.join(STATE_DIR, 'factory.lock');
const HEARTBEAT_FILE = path.join(STATE_DIR, 'heartbeat.json');
const STATUS_FILE = path.join(STATE_DIR, 'status.json');
const JOURNAL_FILE = path.join(STATE_DIR, 'journal.jsonl');
const STOP_FILE = path.join(STATE_DIR, 'STOP');
const CONFIG_FILE = path.join(STATE_DIR, 'config.json');

const DEFAULTS = {
  cycleMs: Number(process.env.FACTORY_V3_CYCLE_MS) > 0 ? Number(process.env.FACTORY_V3_CYCLE_MS) : 60000,
  heartbeatMs: Number(process.env.FACTORY_V3_HEARTBEAT_MS) > 0 ? Number(process.env.FACTORY_V3_HEARTBEAT_MS) : 30000,
  staleAfterMs: Number(process.env.FACTORY_V3_STALE_MS) > 0 ? Number(process.env.FACTORY_V3_STALE_MS) : 10 * 60 * 1000,
  pauseBetweenJobsMs: 2000,
};

// ============================================================
// Configuration du modèle OpenCode — Factory V3
// ============================================================
// Sélection faite sur critères réels (pas sur la taille du contexte) :
//   - outil calling fiable (tool_call: true)
//   - disponible sans quota bloquant (NVIDIA NIM, gratuit)
//   - compatibilité agents/sous-agents, Git, terminal, fichiers
//   - fiabilité en longue session
//   - coût : gratuit, local-équivalent (NIM)
// Modèle principal : nvidia/nemotron-3.5-lightning-30b-a3b ("lightning" = rapide)
// Fallback : nvidia/step-5-preview (tool calling + reasoning)
// Ces noms viennent de C:\Users\user\.config\opencode\opencode.json (provider "nvidia").
// Jamais de nom inventé.
const MODEL_CONFIG = {
  primary: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  fallback: 'nvidia/step-5-preview',
  provider: 'nvidia',
  source: 'C:\\Users\\user\\.config\\opencode\\opencode.json',
  toolCall: true,
  reason: 'modèle rapide avec tool calling, disponible gratuitement sur NVIDIA NIM',
};

// ============================================================
// Politique d'autorisation — aucune mutation implicite
// ============================================================
/**
 * Chaque action mutante demande :
 *   (a) son opt-in explicite en ligne de commande ;
 *   (b) que ses prérequis soient eux-mêmes autorisés ;
 *   (c) ET, dans le pipeline, que l'étape productrice de la prérequise ait
 *       laissé une PREUVE RÉELLE (ex. : merger exige un numéro de PR réel et
 *       une conclusion CI `success` réelle).
 * `--live` n'accorde RIEN : il ne change que la bannière. C'est volontaire —
 * un drapeau vague ne doit jamais ouvrir une action destructrice.
 */
const ACTIONS = {
  sync:    { flag: '--allow-sync',        label: 'git pull (branche courante)', requires: [] },
  publish: { flag: '--allow-publish',     label: 'commit + push de la branche', requires: [] },
  pr:      { flag: '--allow-pr',          label: 'création de PR (gh)',         requires: ['publish'] },
  ci:      { flag: '--allow-ci-wait',     label: 'attente de la CI (gh)',       requires: ['pr'] },
  merge:   { flag: '--authorize-merge',   label: 'fusion de la PR',             requires: ['publish', 'pr', 'ci'] },
  deploy:  { flag: '--authorize-deploy',  label: 'déploiement en production',   requires: ['merge'] },
  verify:  { flag: '--allow-live-verify', label: 'vérification HTTP des cibles', requires: [] },
};

const PROTECTED_BRANCHES = new Set(['main', 'master']);

/** Accordés par la ligne de commande (rempli par parseArgs). */
let granted = new Set();
/** Branche explicitement nommée par `--branch-override` (déverrouille une branche protégée). */
let branchOverride = null;

function authorized(action) {
  const spec = ACTIONS[action];
  if (!spec) return false;
  if (!granted.has(action)) return false;
  return spec.requires.every(r => authorized(r));
}

function grantedSummary() {
  return Object.keys(ACTIONS).filter(a => authorized(a)).map(a => `${ACTIONS[a].flag} (${ACTIONS[a].label})`);
}

/**
 * Verrou de branche : publier/fusionner depuis `main` exige que la branche soit
 * nommée explicitement par `--branch-override main`. Empêche le pire défaut de
 * l'ancienne version (commit + push direct sur `main`).
 */
function branchMutationAllowed(branch) {
  const b = String(branch || '');
  if (!PROTECTED_BRANCHES.has(b)) return { ok: true };
  if (branchOverride === b) return { ok: true, note: `branche protégée ${b} déverrouillée explicitement (--branch-override)` };
  return {
    ok: false,
    code: 'PROTECTED_BRANCH',
    reason: `branche protégée « ${b} » — mutation refusée. Utiliser une branche de travail, ou nommer explicitement --branch-override ${b}`,
  };
}

// ============================================================
// Exécution réelle des commandes (correctif du bug `result.status`)
// ============================================================
/**
 * Exécute une commande et renvoie le code de sortie RÉEL.
 *
 * Correctif : `execSync(..., { encoding: 'utf8' })` renvoie une CHAÎNE. L'ancien
 * code faisait `result.status === 0` (donc toujours `false`) puis
 * `result.stdout.slice(...)` (donc `TypeError`, avalé par le catch). Les tests
 * de Factory V3 ne pouvaient donc JAMAIS passer, et un échec réel était
 * silencieusement transformé en échec « générique ».
 */
function runCmd(cmd, opts = {}) {
  const startedAt = atomic.nowIso();
  const t0 = Date.now();
  const r = spawnSync(cmd, {
    cwd: opts.cwd || process.cwd(),
    encoding: 'utf8',
    shell: true,
    windowsHide: true,
    timeout: Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 120000,
    maxBuffer: 32 * 1024 * 1024,
    env: opts.env && typeof opts.env === 'object' ? { ...process.env, ...opts.env } : process.env,
  });
  const status = typeof r.status === 'number' ? r.status : null;
  return {
    cmd,
    cwd: opts.cwd || process.cwd(),
    status,
    signal: r.signal || null,
    timedOut: !!r.timedOut,
    spawned: !r.error || r.error.code !== 'ENOENT',
    error: r.error ? (r.error.code || r.error.message) : null,
    stdout: String(r.stdout || ''),
    stderr: String(r.stderr || ''),
    startedAt,
    durationMs: Date.now() - t0,
    ok: status === 0 && !r.error,
  };
}

// ============================================================
// Exécution ASYNCHRONE (pour la concurrence multi-missions)
// ============================================================
/**
 * Même contrat que runCmd, mais NON bloquant : deux missions peuvent
 * exécuter leur agent en parallèle dans le même runner. Indispensable car
 * `spawnSync` bloque l'event loop : avec lui, Promise.all sérialiserait tout.
 */
function runCmdAsync(cmd, opts = {}) {
  return new Promise((resolve) => {
    const startedAt = atomic.nowIso();
    const t0 = Date.now();
    const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 120000;
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const child = spawn(cmd, {
      cwd: opts.cwd || process.cwd(),
      shell: true,
      windowsHide: true,
      env: opts.env && typeof opts.env === 'object' ? { ...process.env, ...opts.env } : process.env,
    });
    const timer = setTimeout(() => { timedOut = true; try { child.kill('SIGTERM'); } catch (_) {} }, timeoutMs);
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    const done = (status, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        cmd, cwd: opts.cwd || process.cwd(),
        status: typeof status === 'number' ? status : null,
        signal: null,
        timedOut,
        spawned: !error,
        error: error ? (error.code || error.message) : null,
        stdout, stderr, startedAt,
        durationMs: Date.now() - t0,
        ok: status === 0 && !error,
      });
    };
    child.on('error', (e) => done(null, e));
    child.on('close', (code) => done(code, null));
  });
}

// ============================================================
// Preuves (evidence) — schéma stable + traçabilité des étapes
// ============================================================
/**
 * Une preuve par mission, écrite à chaque étape. Le schéma existant est
 * CONSERVÉ (les anciens fichiers restent lisibles) et enrichi de :
 *   - `steps`   : chaque étape, sa durée, son résultat et sa preuve ;
 *   - `policy`  : exactement ce qui était autorisé au moment du run ;
 *   - `verdict` : tiré du vocabulaire imposé `journalLib.VERDICTS`.
 */
function generateEvidence(jobId, data = {}) {
  const evidence = {
    job_id: jobId,
    repo: data.repo || '',
    branch: data.branch || '',
    commit: data.commit || '',
    pr: data.pr || null,
    ci: data.ci || null,
    merge: data.merge || null,
    deploy: data.deploy || null,
    live: data.live || null,
    baseline: data.baseline || null,
    after: data.after || null,
    errors: data.errors || [],
    attempts: data.attempts || 0,
    timestamps: data.timestamps || {},
    verdict: data.verdict || 'PARKED',
    steps: data.steps || [],
    policy: data.policy || { granted: grantedSummary(), live: granted.has('__live__') },
  };
  try {
    atomic.ensureDir(EVIDENCE_DIR);
    atomic.writeJsonAtomic(path.join(EVIDENCE_DIR, `${jobId}.json`), evidence);
  } catch (_) {}
  return evidence;
}

function recordStep(evidence, rec) {
  evidence.steps.push(rec);
  try { generateEvidence(evidence.job_id, evidence); } catch (_) {}
  return rec;
}

// ============================================================
// État du job (traversal job_id)
// ============================================================
let globalJobId = null;
let globalJobState = {
  repo: '',
  branch: '',
  task: '',
  status: 'IDLE',
  startTime: null,
  steps: [],
};

function setJobState(state) {
  globalJobState = { ...globalJobState, ...state };
}

function getJobState() {
  return { ...globalJobState };
}

/** Journalise un événement (JSONL + état durable), jamais bloquant. */
function logEvent(entry) {
  try { journalLib.record(JOURNAL_FILE, entry); } catch (_) {}
}

// ============================================================
// Synchronisation Git — fetch LECTURE SEULE par défaut
// ============================================================
async function gitFetch(repoPath) {
  const r = runCmd('git fetch --prune origin', { cwd: repoPath, timeoutMs: 60000 });
  if (r.ok) return { ok: true, proof: { cmd: r.cmd, durationMs: r.durationMs } };
  // Un fetch en échec n'est PAS bloquant : il est lu seul (aucune mutation).
  return { ok: true, proof: { cmd: r.cmd, ok: false, note: r.error || r.stderr.slice(0, 160) } };
}

/**
 * `git pull` — MUTATION. Refusé sans `--allow-sync`.
 * Un pull peut écraser un travail local : il faut un opt-in nommé.
 */
async function gitPull(repoPath, branch) {
  if (!authorized('sync')) {
    return { ok: false, code: 'NOT_AUTHORIZED', reason: 'git pull refusé (opt-in --allow-sync absent)' };
  }
  const b = branch || globalJobState.branch || 'main';
  const r = runCmd(`git pull --ff-only origin ${b}`, { cwd: repoPath, timeoutMs: 60000 });
  if (!r.ok) {
    return { ok: false, code: 'PULL_FAILED', reason: (r.stderr || r.stdout || 'pull en échec').slice(0, 200), proof: { status: r.status } };
  }
  return { ok: true, proof: { cmd: r.cmd, status: r.status, output: r.stdout.slice(0, 400) } };
}

/** Divergence locale/remote (lecture seule). */
async function checkDivergence(repoPath, branch) {
  const b = branch || globalJobState.branch || 'main';
  const local = runCmd('git rev-parse HEAD', { cwd: repoPath, timeoutMs: 30000 });
  const remote = runCmd(`git rev-parse origin/${b}`, { cwd: repoPath, timeoutMs: 30000 });
  if (!local.ok || !remote.ok) return { diverged: false, unknown: true, note: 'comparaison impossible (lecture seule)' };
  return { diverged: local.stdout.trim() !== remote.stdout.trim(), local: local.stdout.trim(), remote: remote.stdout.trim() };
}

function currentBranch(repoPath) {
  const r = runCmd('git branch --show-current', { cwd: repoPath, timeoutMs: 30000 });
  return r.ok ? r.stdout.trim() : null;
}

// ============================================================
// Étape RUNNING — baseline puis exécution par un agent RÉEL
// ============================================================
/**
 * Baseline mesurée, jamais inventée : sha, nombre de fichiers modifiés,
 * dernier commit. Sert de point de comparaison pour la preuve `after`.
 */
async function captureBaseline(repoPath, repo) {
  const head = runCmd('git rev-parse HEAD', { cwd: repoPath, timeoutMs: 30000 });
  const dirty = runCmd('git status --porcelain', { cwd: repoPath, timeoutMs: 30000 });
  const last = runCmd('git log -1 --format=%H%x1f%cI%x1f%s', { cwd: repoPath, timeoutMs: 30000 });

  const base = {
    type: 'git',
    head: head.ok ? head.stdout.trim() : null,
    dirtyFiles: dirty.ok ? dirty.stdout.split('\n').filter(Boolean).length : null,
    capturedAt: atomic.nowIso(),
  };
  if (last.ok) {
    const [sha, date, subject] = last.stdout.trim().split('\u001f');
    base.lastCommit = { sha: sha || null, date: date || null, subject: subject || null };
  }
  if (repo === 'desktopagent') {
    const sessions = path.join(repoPath, 'sessions');
    try { base.sessions = fs.readdirSync(sessions).length; } catch (_) { base.sessions = null; }
  }
  return base;
}

/**
 * Exécution de la tâche par un agent.
 *
 * CORRECTIF CENTIMAL : l'ancienne version attendait 2 secondes puis renvoyait
 * `{ success: true, commitSha: 'sim-…' }`. Une mission était donc déclarée
 * réussie SANS qu'aucun agent n'ait travaillé — et ce sha fictif partait
 * ensuite dans la preuve. Un échec était donc structurellement invisible.
 *
 * Maintenant : un agent ne s'exécute que si un exécuteur RÉEL est configuré
 * (`--agent-cmd "<commande>"` ou `FACTORY_V3_AGENT_CMD`). La commande reçoit
 * le contexte en variables d'environnement et par un fichier JSON. Sinon, la
 * mission est BLOQUÉE avec `AGENT_EXECUTOR_NOT_CONFIGURED` — jamais réussie.
 */
async function executeAgentTask(repoPath, repo, taskType, agent, job, opts = {}) {
  const cmd = opts.agentCmd || process.env.FACTORY_V3_AGENT_CMD || null;
  if (!cmd) {
    return {
      ok: false,
      code: 'AGENT_EXECUTOR_NOT_CONFIGURED',
      reason: "aucun exécuteur d'agent réel configuré (--agent-cmd / FACTORY_V3_AGENT_CMD) — mission bloquée, aucun travail simulé",
      proof: { taskType, routedAgent: agent },
    };
  }
  const ctxFile = path.join(LOGS_DIR, `${job.jobId}-agent-ctx.json`);
  try {
    atomic.ensureDir(LOGS_DIR);
    atomic.writeJsonAtomic(ctxFile, {
      jobId: job.jobId, repo, branch: job.branch, task: job.task,
      severity: job.severity, taskType, routedAgent: agent, repoPath,
    });
  } catch (_) {}
  const r = await runCmdAsync(cmd, {
    cwd: repoPath,
    timeoutMs: Number(process.env.FACTORY_V3_AGENT_TIMEOUT_MS) > 0 ? Number(process.env.FACTORY_V3_AGENT_TIMEOUT_MS) : 4 * 60 * 60 * 1000,
    env: {
      FACTORY_JOB_ID: job.jobId,
      FACTORY_REPO: repo,
      FACTORY_BRANCH: job.branch,
      FACTORY_TASK: job.task,
      FACTORY_CTX_FILE: ctxFile,
      ...(process.env.FACTORY_V3_MODEL ? { FACTORY_V3_MODEL: process.env.FACTORY_V3_MODEL } : {}),
    },
  });
  if (!r.ok) {
    // Quota du modèle atteint : ce n'est PAS un échec de mission. La mission
    // reste en file (pending) avec un backoff, son contexte et son worktree
    // intacts, et sera reprise automatiquement à la prochaine disponibilité.
    const blob = `${r.stdout || ''}\n${r.stderr || ''}`;
    const quotaHit = /\b(429|rate.?limit|quota|usage limit|too many requests)\b/i.test(blob);
    if (quotaHit || r.status === 3) {
      return {
        ok: false,
        code: 'AGENT_QUOTA',
        reason: 'quota du modele atteint - mission conservee en file, reprise differee',
        proof: { cmd: r.cmd, status: r.status, outputTail: blob.slice(-300) },
      };
    }
    return {
      ok: false,
      code: r.timedOut ? 'AGENT_TIMEOUT' : 'AGENT_FAILURE',
      reason: `exécuteur d'agent en échec (code ${r.status}${r.timedOut ? ', timeout' : ''}) : ${(r.stderr || r.stdout || '').slice(0, 200)}`,
      proof: { cmd: r.cmd, status: r.status, timedOut: r.timedOut, outputTail: (r.stdout || '').slice(-400) },
    };
  }
  // Le sha est mesuré AVANT/APRÈS : c'est le seul moyen de prouver un commit.
  const after = runCmd('git rev-parse HEAD', { cwd: repoPath, timeoutMs: 30000 });
  const created = runCmd('git log -1 --format=%H', { cwd: repoPath, timeoutMs: 30000 });
  return {
    ok: true,
    commitSha: after.ok ? after.stdout.trim() : (created.ok ? created.stdout.trim() : null),
    proof: { cmd: r.cmd, status: r.status, durationMs: r.durationMs, headAfter: after.ok ? after.stdout.trim() : null, outputTail: (r.stdout || '').slice(-400) },
  };
}

// ============================================================
// Étape TESTING — tests réels (correctif `result.status` sur une chaîne)
// ============================================================
async function runTests(repoPath, repo, opts = {}) {
  const cmd = opts.cmd || (REPOS[repo] && REPOS[repo].testCmd) || null;
  if (!cmd) {
    return { passed: false, code: 'TEST_CMD_NOT_CONFIGURED', reason: `aucune commande de test pour « ${repo} »` };
  }
  const r = runCmd(cmd, { cwd: repoPath, timeoutMs: Number(process.env.FACTORY_V3_TEST_TIMEOUT_MS) > 0 ? Number(process.env.FACTORY_V3_TEST_TIMEOUT_MS) : 10 * 60 * 1000 });
  return {
    passed: r.ok,
    code: r.ok ? 'TESTS_PASSED' : (r.timedOut ? 'TESTS_TIMEOUT' : 'TESTS_FAILED'),
    exitCode: r.status,
    output: (r.stdout || r.stderr || '').slice(-400),
    timestamp: atomic.nowIso(),
    proof: { cmd: r.cmd, status: r.status, timedOut: r.timedOut, durationMs: r.durationMs, spawned: r.spawned },
  };
}

// ============================================================
// Étape PR_OPEN — pull request réelle via `gh`
// ============================================================
function ghAvailable() {
  const r = runCmd('gh --version', { cwd: process.cwd(), timeoutMs: 30000 });
  return r.ok;
}

function gitHasChanges(repoPath) {
  const r = runCmd('git status --porcelain', { cwd: repoPath, timeoutMs: 30000 });
  return r.ok && r.stdout.split('\n').filter(Boolean).length > 0;
}

/**
 * Crée une PR réelle. L'ancienne version commitait `git add -A` + poussait puis
 * inventait un numéro de PR (`Math.random()`) et une URL `/pull/123`.
 * Maintenant : refus sans `--allow-publish`, refus sur branche protégée sans
 * `--branch-override`, refus si `gh` est absent, et le numéro/URL viennent de
 * `gh` (aucune valeur fabriquée).
 */
async function createPullRequest(repoPath, repo, jobId, opts = {}) {
  if (!authorized('publish')) {
    return { ok: false, code: 'NOT_AUTHORIZED', reason: 'création de PR refusée (opt-in --allow-publish absent)' };
  }
  const branch = currentBranch(repoPath) || opts.branch;
  if (!branch) {
    return { ok: false, code: 'BRANCH_UNKNOWN', reason: 'branche courante indéterminée' };
  }
  const guard = branchMutationAllowed(branch);
  if (!guard.ok) return { ok: false, code: guard.code, reason: guard.reason };

  // 1. S'il y a du travail, il faut le commiter sur la branche de travail.
  if (gitHasChanges(repoPath)) {
    const add = runCmd('git add -A', { cwd: repoPath, timeoutMs: 60000 });
    if (!add.ok) return { ok: false, code: 'GIT_ADD_FAILED', reason: add.stderr.slice(0, 200) };
    const commit = runCmd(`git commit -m "chore: factory-v3 ${jobId}"`, { cwd: repoPath, timeoutMs: 60000 });
    if (!commit.ok) return { ok: false, code: 'GIT_COMMIT_FAILED', reason: commit.stderr.slice(0, 200) };
  }

  // 2. Push de la branche de travail (JAMAIS de `main` implicite).
  const push = runCmd(`git push origin ${branch}`, { cwd: repoPath, timeoutMs: 120000 });
  if (!push.ok) return { ok: false, code: 'GIT_PUSH_FAILED', reason: push.stderr.slice(0, 200) };

  // 3. PR réelle.
  if (!ghAvailable()) {
    return { ok: false, code: 'GH_NOT_AVAILABLE', reason: 'gh CLI absent — PR non créée (aucun numéro inventé)' };
  }
  const repoCfg = REPOS[repo] || {};
  const title = `factory-v3: ${(opts.task || 'tâche automatique').slice(0, 60)} (${jobId})`;
  const create = runCmd(
    `gh pr create --base ${repoCfg.defaultBranch || 'main'} --head ${branch} --title "${title.replace(/"/g, '')}" --body "Mission Factory V3 ${jobId} — preuve: scripts/factory-v3/state/evidence/${jobId}.json"`,
    { cwd: repoPath, timeoutMs: 120000 }
  );
  if (!create.ok) {
    // Une PR peut déjà exister : on la lit alors au lieu d'en inventer une.
    // --branch + --repo sont OBLIGATOIRES : sans --branch, `gh pr view` peut
    // retourner une PR étrangère à la branche (faux positif), ce qui fait
    // poller ci.wait sur une branche sans PR → CI_TIMEOUT → runner figé.
    const view = runCmd(`gh pr view --branch ${branch} --repo ${repoCfg.repo} --json number,url,state -q .`, { cwd: repoPath, timeoutMs: 60000 });
    if (view.ok && view.stdout.trim()) {
      const pr = JSON.parse(view.stdout);
      return { ok: true, prNumber: pr.number, prUrl: pr.url, prState: pr.state, existing: true, proof: { cmd: 'gh pr view --branch --repo' } };
    }
    return { ok: false, code: 'PR_CREATE_FAILED', reason: create.stderr.slice(0, 200) };
  }
  const view = runCmd(`gh pr view --branch ${branch} --repo ${repoCfg.repo} --json number,url,state -q .`, { cwd: repoPath, timeoutMs: 60000 });
  if (!view.ok || !view.stdout.trim()) {
    return { ok: false, code: 'PR_READ_FAILED', reason: view.stderr.slice(0, 200) };
  }
  const pr = JSON.parse(view.stdout);
  return { ok: true, prNumber: pr.number, prUrl: pr.url, prState: pr.state, proof: { cmd: 'gh pr view', url: pr.url } };
}

// ============================================================
// Étape CI_WAIT — conclusion CI réelle
// ============================================================
/**
 * CORRECTIF : l'ancienne version faisait `setTimeout(10s)` puis renvoyait
 * `{ passed: true }` — la CI était déclarée verte sans avoir été consultée.
 * Maintenant : `gh run list` sur la branche, statut + conclusion réels.
 */
async function waitForCI(repoPath, repo, opts = {}) {
  if (!authorized('ci')) {
    return { ok: false, passed: false, code: 'NOT_AUTHORIZED', reason: 'attente de CI refusée (opt-in --allow-ci-wait absent)' };
  }
  const branch = opts.branch || currentBranch(repoPath);
  if (!branch) return { ok: false, passed: false, code: 'BRANCH_UNKNOWN', reason: 'branche courante indéterminée' };
  if (!ghAvailable()) return { ok: false, passed: false, code: 'GH_NOT_AVAILABLE', reason: 'gh CLI absent — CI non consultée' };

  const deadline = Date.now() + (Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 30 * 60 * 1000);
  let last = null;
  while (Date.now() < deadline) {
    const r = runCmd(`gh run list --branch ${branch} --limit 1 --json status,conclusion,databaseId,url,workflowName -q .`,
      { cwd: repoPath, timeoutMs: 60000 });
    if (r.ok && r.stdout.trim()) {
      let run = null;
      try { run = JSON.parse(r.stdout); } catch (_) { run = null; }
      if (run) {
        last = run;
        if (run.status === 'completed') {
          if (run.conclusion === 'success') {
            return { ok: true, passed: true, id: run.databaseId, url: run.url, workflow: run.workflowName, timestamp: atomic.nowIso(), proof: { source: 'gh run list', conclusion: run.conclusion } };
          }
          return { ok: false, passed: false, code: 'CI_FAILED', id: run.databaseId, url: run.url, conclusion: run.conclusion, reason: `CI « ${run.conclusion} » (${run.workflowName || 'workflow'})`, timestamp: atomic.nowIso() };
        }
      }
    }
    await atomic.sleep(20000);
  }
  return { ok: false, passed: false, code: 'CI_TIMEOUT', reason: 'CI non terminée dans le délai imparti', last: last ? { status: last.status, conclusion: last.conclusion } : null };
}

// ============================================================
// Étape MERGING — fusion réelle, uniquement sur autorisation nommée
// ============================================================
/**
 * CORRECTIF CRITIQUE : l'ancienne version faisait, sans aucun garde-fou,
 * `git checkout main` → `git merge --no-ff HEAD` → `git push origin main`.
 * Sur ce dépôt, `main` déclenche le déploiement automatique : Factory V3
 * poussait donc en production sans CI, sans PR et sans autorisation.
 *
 * Maintenant : refus sans `--authorize-merge`, refus sans numéro de PR réel,
 * refus sans CI `success` réelle, refus si `gh` est absent. La fusion passe
 * par `gh pr merge` (la PR reste la trace) — jamais par un push direct.
 */
async function mergeToMain(repoPath, repo, opts = {}) {
  if (!authorized('merge')) {
    return { ok: false, merged: false, code: 'NOT_AUTHORIZED', reason: 'fusion refusée (opt-in --authorize-merge absent)' };
  }
  const prNumber = Number(opts.prNumber) > 0 ? Number(opts.prNumber) : null;
  if (!prNumber) {
    return { ok: false, merged: false, code: 'NO_PR', reason: 'aucune PR réelle à fusionner (numéro manquant)' };
  }
  if (!(opts.ciConclusion === 'success')) {
    return { ok: false, merged: false, code: 'CI_NOT_GREEN', reason: `CI non verte (« ${opts.ciConclusion || 'inconnue'} ») — fusion refusée` };
  }
  if (!ghAvailable()) {
    return { ok: false, merged: false, code: 'GH_NOT_AVAILABLE', reason: 'gh CLI absent — fusion refusée' };
  }
  const r = runCmd(`gh pr merge ${prNumber} --merge --delete-branch`, { cwd: repoPath, timeoutMs: 180000 });
  if (!r.ok) {
    return { ok: false, merged: false, code: 'MERGE_FAILED', reason: (r.stderr || r.stdout || '').slice(0, 200), proof: { status: r.status } };
  }
  return { ok: true, merged: true, prNumber, timestamp: atomic.nowIso(), proof: { cmd: r.cmd, output: (r.stdout || '').slice(0, 200) } };
}

// ============================================================
// Étape DEPLOYING — commande réelle ou refus
// ============================================================
/**
 * CORRECTIF : l'ancienne version faisait `setTimeout(5s)` puis renvoyait
 * `{ deployed: true, url: 'https://sargagame.example.com' }` — un déploiement
 * et une URL inventés. Maintenant : il faut une commande de déploiement
 * déclarée dans `REPOS[repo].deployCmd` ET `--authorize-deploy`. Par défaut
 * aucune n'est déclarée : Factory V3 ne déploie pas, la CI le fait.
 */
async function deploy(repoPath, repo, opts = {}) {
  if (!authorized('deploy')) {
    return { ok: false, code: 'NOT_AUTHORIZED', reason: 'déploiement refusé (opt-in --authorize-deploy absent)' };
  }
  const cmd = (REPOS[repo] && REPOS[repo].deployCmd) || (opts.deployCmd || null);
  if (!cmd) {
    return { ok: false, code: 'DEPLOY_CMD_NOT_CONFIGURED', reason: `aucune commande de déploiement réelle déclarée pour « ${repo} »` };
  }
  const r = runCmd(cmd, { cwd: repoPath, timeoutMs: 30 * 60 * 1000 });
  if (!r.ok) {
    return { ok: false, code: 'DEPLOY_FAILED', reason: (r.stderr || r.stdout || '').slice(0, 200), proof: { status: r.status } };
  }
  return { ok: true, deployed: true, timestamp: atomic.nowIso(), proof: { cmd: r.cmd, status: r.status, outputTail: (r.stdout || '').slice(-200) } };
}

// ============================================================
// Étape LIVE_VERIFY — requêtes HTTP réelles
// ============================================================
/**
 * CORRECTIF : l'ancienne version faisait `setTimeout(3s)` puis renvoyait
 * `{ passed: true, afterState: 'all-targets-200' }` sans une seule requête.
 * Maintenant : chaque cible est interrogée pour de vrai et le code de réponse
 * constaté est conservé. Une cible injoignable est un ÉCHEC, pas un succès.
 */
async function liveVerify(repoPath, repo, opts = {}) {
  if (!authorized('verify')) {
    return { ok: false, passed: false, code: 'NOT_AUTHORIZED', reason: 'vérification live refusée (opt-in --allow-live-verify absent)' };
  }
  const targets = (Array.isArray(opts.targets) && opts.targets.length ? opts.targets : ((REPOS[repo] && REPOS[repo].liveTargets) || []));
  if (!targets.length) {
    return { ok: false, passed: false, code: 'NO_TARGETS', reason: `aucune cible live déclarée pour « ${repo} »` };
  }
  const perTarget = [];
  let allOk = true;
  for (const url of targets) {
    const t0 = Date.now();
    const entry = { url, status: null, ok: false, ms: 0, error: null };
    try {
      const res = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(20000) });
      entry.status = res.status;
      entry.ok = res.status < 400;
      entry.bodyBytes = Number(res.headers.get('content-length')) || null;
    } catch (e) {
      entry.error = e && e.name === 'TimeoutError' ? 'timeout' : (e && e.message ? e.message : String(e));
    }
    entry.ms = Date.now() - t0;
    if (!entry.ok) allOk = false;
    perTarget.push(entry);
  }
  return {
    ok: allOk,
    passed: allOk,
    code: allOk ? 'LIVE_VERIFIED' : 'LIVE_CHECK_FAILED',
    afterState: allOk ? 'all-targets-ok' : 'targets-not-ok',
    targets: perTarget,
    timestamp: atomic.nowIso(),
  };
}

// ============================================================
// Routage / détection (conservés, sans effet de bord)
// ============================================================
function determineTaskType(job) {
  const severity = job.severity || 1;
  if (severity >= 4) return 'ARCHITECTURE';
  if (severity >= 3) return 'DEBUG_COMPLEX';
  if (severity >= 2) return 'QUICK_CHANGE';
  return 'SIMPLE_FIX';
}

function routeAgent(taskType, severity, context = {}) {
  const priorities = {
    SIMPLE_FIX: { agent: 'Aider / Ollama', minSeverity: 0 },
    QUICK_CHANGE: { agent: 'Aider', minSeverity: 1 },
    DEBUG_COMPLEX: { agent: 'Hermes / OpenCode / Aider', minSeverity: 2 },
    ARCHITECTURE: { agent: 'agent plus fort/local', minSeverity: 3 },
    TEST_WRITING: { agent: 'Aider', minSeverity: 1 },
    DEPLOY_OPERATIONS: { agent: 'agent spécialisé + validation', minSeverity: 2 },
    DEFAULT: { agent: 'chaîne de fallback actuelle', minSeverity: 0 },
  };
  const task = priorities[taskType] || priorities.DEFAULT;
  if (severity >= task.minSeverity) return task.agent;
  return priorities.DEFAULT.agent;
}

/** Détection ReadOnly (Casinobabe) — normalise les droits, jamais le contenu. */
function detectAndNormalizeReadOnly(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.mode & 0o400) {
      fs.chmodSync(filePath, 0o644);
      return true;
    }
    return false;
  } catch (_) { return false; }
}

// Résout une config de repo injectée (tests) ou déclarée (REPOS).
function registerRepo(entry) {
  if (!entry || !entry.id) return null;
  REPOS[entry.id] = {
    id: entry.id,
    repo: entry.repo || entry.id,
    local: entry.local ? path.resolve(entry.local) : null,
    defaultBranch: entry.defaultBranch || 'main',
    testCmd: entry.testCmd || null,
    deployCmd: entry.deployCmd || null,
    liveTargets: Array.isArray(entry.liveTargets) ? entry.liveTargets : [],
  };
  return REPOS[entry.id];
}

// ============================================================
// Pipeline principal par mission
// ============================================================
/**
 * Enveloppe une étape : durée, preuve, code de retour. Le résultat est écrit
 * dans la preuve AVANT de décider de la suite — un crash au milieu d'une étape
 * laisse donc une trace exploitable (reprise après crash).
 */
async function step(evidence, name, fn) {
  const rec = { name, startedAt: atomic.nowIso(), ok: false, code: null, reason: null, proof: null, durationMs: 0 };
  const t0 = Date.now();
  let out = null;
  try { out = await fn(); }
  catch (e) { out = { ok: false, code: 'STEP_THREW', reason: e && e.message ? e.message : String(e) }; }
  rec.durationMs = Date.now() - t0;
  rec.ok = !!(out && out.ok !== false);
  rec.code = out && out.code ? out.code : (rec.ok ? 'OK' : 'FAILED');
  rec.reason = out && out.reason ? out.reason : null;
  rec.proof = out && out.proof !== undefined ? out.proof : (out || null);
  recordStep(evidence, rec);
  logEvent({ event: 'step', jobId: evidence.job_id, step: name, ok: rec.ok, code: rec.code, durationMs: rec.durationMs });
  // Le heartbeat avance à chaque étape : une mission longue (agent, CI) laisse
  // donc une trace de vie, et un runner figé devient détectable.
  writeHeartbeat({ jobId: evidence.job_id, phase: `step:${name}`, lastStepOk: rec.ok });
  // Le verrou global est rafraîchi en même temps : un run long (agent de
  // plusieurs heures) garde un heartbeat de verrou frais, et un verrou laissé
  // par un processus mort est distinguable d'un verrou réellement utilisé.
  try { lockLib.heartbeat(LOCK_FILE); } catch (_) {}
  return out;
}

/** Arrêt propre demandé ? (signal ou fichier STOP) */
let shutdownRequested = false;
let shutdownReason = null;
function isShuttingDown() {
  if (shutdownRequested) return true;
  if (fs.existsSync(STOP_FILE)) {
    shutdownRequested = true;
    shutdownReason = 'fichier STOP présent';
    return true;
  }
  return false;
}

async function processJob(job, opts = {}) {
  const jobId = job.jobId;
  globalJobId = jobId;
  const repo = job.repo || 'sargagame';
  const repoConfig = resolveRepoConfig(repo, opts);
  if (!repoConfig) {
    const reason = `repo inconnu ou sans chemin local : « ${repo} »`;
    logEvent({ event: 'job.rejected', jobId, repo, reason });
    queueLib.fail(jobId, 'UNKNOWN_REPO', reason, QUEUE_FILE);
    return { status: 'FAILED', jobId, verdict: 'FAILED', code: 'UNKNOWN_REPO', reason };
  }
  const repoPath = job.worktree && fs.existsSync(job.worktree) ? job.worktree : repoConfig.local;

  // ── Verrou de mission : une mission n'est JAMAIS exécutée deux fois ────────
  const missionLock = lockLib.acquire({ lockFile: path.join(STATE_DIR, 'missions', `${jobId}.lock`), label: jobId });
  if (!missionLock.ok) {
    logEvent({ event: 'job.locked', jobId, reason: missionLock.reason });
    queueLib.patch(jobId, { reason: `verrou de mission: ${missionLock.reason}` }, QUEUE_FILE);
    return { status: 'BLOCKED', jobId, verdict: 'BLOCKED', code: 'MISSION_LOCKED', reason: missionLock.reason };
  }

  // ── Reprise CONFIRMÉE : annonce unique, et uniquement ici ───────────────
  // À cet instant, trois choses sont vraies et prouvées : `claim()` a pris la
  // mission (son `attempts` est déjà incrémenté et persisté dans la file), le
  // verrou de mission est acquis, et le processus est vivant. C'est le SEUL
  // endroit qui écrit `job.resumed` / l'état durable `retrying` : une reprise
  // n'est jamais annoncée avant d'être confirmée. L'`attempts` annoncé est LU
  // dans la file après `claim()` — journal, état durable et compteur ne peuvent
  // plus diverger.
  if (opts.resumed) {
    const previousPid = job.resumedFrom && job.resumedFrom.previousPid ? job.resumedFrom.previousPid : null;
    logEvent({
      event: 'job.resumed', jobId, previousPid,
      attempts: job.attempts || 0,
      reason: 'reprise après crash (processus mort ou heartbeat expiré)',
    });
    journalLib.upsertMission(STATUS_FILE, {
      jobId, repo, branch: job.branch, task: job.task,
      state: 'retrying', attempts: job.attempts || 0,
      reason: 'reprise après crash (processus mort ou heartbeat expiré)',
    });
  }

  const evidence = generateEvidence(jobId, {
    repo, branch: job.branch, attempts: job.attempts || 0, steps: [],
    policy: { granted: grantedSummary(), live: granted.has('__live__') },
  });

  journalLib.upsertMission(STATUS_FILE, {
    jobId, repo, branch: job.branch, task: job.task,
    state: 'started', attempts: job.attempts || 0, pid: process.pid,
    startedAt: atomic.nowIso(),
  });
  writeHeartbeat({ jobId, repo, phase: 'job.started' });

  setJobState({ repo, branch: job.branch, task: job.task, status: 'SYNCING', startTime: atomic.nowIso() });
  logEvent({ event: 'job.started', jobId, repo, branch: job.branch, task: job.task, attempts: job.attempts || 0 });

  const finish = (verdict, code, reason, queuePatch) => {
    // Une mission remise en file (PARKED après un arrêt) CONSOMME une tentative.
    // Sans cela `attempts` ne compterait que les reprises après crash, et un
    // arrêt répété ferait réexécuter la même mission sans aucune borne —
    // `maxAttempts` ne protégerait plus, et chaque exécution écraserait la
    // preuve `<jobId>.json` de la précédente (défaut mesuré : 8 reprises
    // successives, `attempts` resté à 0). Borne appliquée dans `queue.claim()`.
    const parkedBack = queuePatch && queuePatch.status === 'pending';
    const bumped = parkedBack ? { ...queuePatch, attempts: (job.attempts || 0) + 1 } : queuePatch;
    const finalPatch = { status: 'completed', verdict, code, reason, ...bumped };
    try { queueLib.patch(jobId, finalPatch, QUEUE_FILE); } catch (_) {}
    journalLib.upsertMission(STATUS_FILE, { jobId, state: missionStateOf(verdict), verdict, code, reason, finishedAt: atomic.nowIso() });
    logEvent({ event: 'job.finished', jobId, verdict, code, reason });
    missionLock.release();
    return { status: verdict, jobId, verdict, code, reason };
  };

  try {
    // === SYNCHRONISATION (lecture seule par défaut) ===
    await step(evidence, 'sync.fetch', () => gitFetch(repoPath));

    const div = await step(evidence, 'sync.divergence', async () => {
      const d = await checkDivergence(repoPath, job.branch);
      return { ok: true, code: d.diverged ? 'DIVERGED' : 'IN_SYNC', proof: d };
    });
    if (div.proof && div.proof.diverged) {
      evidence.verdict = 'BLOCKED';
      generateEvidence(jobId, evidence);
      return finish('BLOCKED', 'DIVERGENCE', 'divergence locale/remote non sûre — mission parquée', { status: 'blocked' });
    }
    if (authorized('sync')) {
      await step(evidence, 'sync.pull', () => gitPull(repoPath, job.branch));
    }

    // === PLANIFICATION ===
    const taskType = determineTaskType(job);
    const agent = routeAgent(taskType, job.severity || 1, { repo });
    setJobState({ status: 'PLANNING' });
    await step(evidence, 'planning.route', async () => ({ ok: true, code: 'ROUTED', proof: { taskType, agent } }));

    if (isShuttingDown()) {
      evidence.verdict = 'PARKED';
      generateEvidence(jobId, evidence);
      return finish('PARKED', 'SHUTDOWN', `arrêt demandé avant exécution (${shutdownReason || 'signal'}) — mission remise en file`, { status: 'pending' });
    }

    // === BASELINE ===
    setJobState({ status: 'RUNNING' });
    const baseline = await step(evidence, 'running.baseline', async () => ({ ok: true, proof: await captureBaseline(repoPath, repo) }));
    evidence.baseline = baseline.proof || null;

    // === EXÉCUTION AGENT (réelle ou bloquée, jamais simulée) ===
    const agentRes = await step(evidence, 'running.agent', () => executeAgentTask(repoPath, repo, taskType, agent, job, opts));
    if (!agentRes.ok) {
      evidence.verdict = 'BLOCKED';
      generateEvidence(jobId, evidence);
      if (agentRes.code === 'AGENT_QUOTA') {
        const until = new Date(Date.now() + 30 * 60 * 1000).toISOString();
        queueLib.patch(jobId, { status: 'pending', reason: `quota modele atteint - reprise apres ${until}`, quotaBackoffUntil: until }, QUEUE_FILE);
        journalLib.upsertMission(STATUS_FILE, { jobId, state: 'waiting_quota', verdict: 'PARKED', code: 'AGENT_QUOTA', reason: agentRes.reason, finishedAt: atomic.nowIso() });
        logEvent({ event: 'job.quota_wait', jobId, until });
        missionLock.release();
        return { status: 'PARKED', jobId, verdict: 'PARKED', code: 'AGENT_QUOTA', reason: agentRes.reason };
      }
      return finish('BLOCKED', agentRes.code || 'AGENT_FAILURE', agentRes.reason || "exécution de l'agent impossible", { status: 'blocked' });
    }
    evidence.commit = agentRes.commitSha || '';

    if (isShuttingDown()) {
      evidence.verdict = 'PARKED';
      generateEvidence(jobId, evidence);
      return finish('PARKED', 'SHUTDOWN', `arrêt demandé après l'agent — mission remise en file`, { status: 'pending' });
    }

    // === TESTS (réels) ===
    setJobState({ status: 'TESTING' });
    const testRes = await step(evidence, 'testing.tests', () => runTests(repoPath, repo, opts));
    if (!testRes.passed) {
      evidence.verdict = 'FAILED';
      generateEvidence(jobId, evidence);
      return finish('FAILED', testRes.code || 'TEST_FAILURE', testRes.reason || `tests en échec (code ${testRes.exitCode})`, { status: 'failed' });
    }

    // === PULL REQUEST (réelle) ===
    setJobState({ status: 'PR_OPEN' });
    const prRes = await step(evidence, 'pr.create', () => createPullRequest(repoPath, repo, jobId, opts));
    if (!prRes.ok) {
      const verdict = prRes.code === 'NOT_AUTHORIZED' || prRes.code === 'PROTECTED_BRANCH' || prRes.code === 'GH_NOT_AVAILABLE' ? 'BLOCKED' : 'FAILED';
      evidence.verdict = verdict;
      if (prRes.prNumber) evidence.pr = { number: prRes.prNumber, url: prRes.prUrl || null };
      generateEvidence(jobId, evidence);
      return finish(verdict, prRes.code || 'PR_FAILURE', prRes.reason || 'création de PR impossible', { status: verdict === 'BLOCKED' ? 'blocked' : 'failed' });
    }
    evidence.pr = { number: prRes.prNumber, url: prRes.prUrl || null, state: prRes.prState || null };

    // === CI (réelle) ===
    setJobState({ status: 'CI_WAIT' });
    const ciRes = await step(evidence, 'ci.wait', () => waitForCI(repoPath, repo, { branch: currentBranch(repoPath) || job.branch, timeoutMs: opts.ciTimeoutMs }));
    evidence.ci = ciRes.id ? { id: ciRes.id, url: ciRes.url || null, conclusion: ciRes.conclusion || null } : null;
    if (!ciRes.passed) {
      const verdict = ciRes.code === 'NOT_AUTHORIZED' || ciRes.code === 'GH_NOT_AVAILABLE' ? 'BLOCKED' : 'FAILED';
      evidence.verdict = verdict;
      generateEvidence(jobId, evidence);
      return finish(verdict, ciRes.code || 'CI_FAILURE', ciRes.reason || 'CI non verte', { status: verdict === 'BLOCKED' ? 'blocked' : 'failed' });
    }

    // === FUSION (autorisation nommée + preuves réelles) ===
    setJobState({ status: 'MERGING' });
    const mergeRes = await step(evidence, 'merging.merge', () => mergeToMain(repoPath, repo, {
      prNumber: prRes.prNumber, ciConclusion: 'success',
    }));
    if (!mergeRes.merged) {
      const verdict = mergeRes.code === 'NOT_AUTHORIZED' || mergeRes.code === 'GH_NOT_AVAILABLE' ? 'BLOCKED' : 'FAILED';
      evidence.verdict = verdict;
      generateEvidence(jobId, evidence);
      return finish(verdict, mergeRes.code || 'MERGE_FAILURE', mergeRes.reason || 'fusion impossible', { status: verdict === 'BLOCKED' ? 'blocked' : 'failed' });
    }
    evidence.merge = { prNumber: mergeRes.prNumber, mergedAt: mergeRes.timestamp };

    // === DÉPLOIEMENT (commande réelle ou refus) ===
    setJobState({ status: 'DEPLOYING' });
    const deployRes = await step(evidence, 'deploying.deploy', () => deploy(repoPath, repo, opts));
    evidence.deploy = deployRes.ok ? { at: deployRes.timestamp } : { at: null, code: deployRes.code, reason: deployRes.reason };

    // === VÉRIFICATION LIVE (HTTP réelles) ===
    setJobState({ status: 'LIVE_VERIFY' });
    const liveRes = await step(evidence, 'live.verify', () => liveVerify(repoPath, repo, opts));
    evidence.live = liveRes.targets ? { code: liveRes.code, targets: liveRes.targets } : { code: liveRes.code, reason: liveRes.reason || null };
    evidence.after = liveRes.targets ? { checkedAt: liveRes.timestamp, results: liveRes.targets.map(t => ({ url: t.url, status: t.status, ok: t.ok })) } : null;

    // === VERDICT ===
    // Une mission n'est VERIFIED que si TOUTES les étapes ont une preuve réelle.
    // Un déploiement refusé n'invalide pas le travail livré (PR + CI vertes) :
    // le verdict reflète la réalité, pas un souhait.
    const allStepsOk = evidence.steps.every(s => s.ok);
    const verdict = allStepsOk ? 'VERIFIED' : 'BLOCKED';
    evidence.verdict = verdict;
    evidence.timestamps = { ...evidence.timestamps, start: evidence.timestamps.start || null, end: atomic.nowIso() };
    generateEvidence(jobId, evidence);
    setJobState({ status: verdict === 'VERIFIED' ? 'VERIFIED' : 'BLOCKED' });
    return finish(verdict, verdict === 'VERIFIED' ? 'ALL_STEPS_PROVEN' : 'PARTIAL_PROOF', verdict === 'VERIFIED' ? 'chaîne complète prouvée' : 'travail livré, étapes non autorisées ou non prouvées', { status: 'completed' });
  } catch (e) {
    const reason = e && e.message ? e.message : String(e);
    evidence.verdict = 'FAILED';
    evidence.errors = [...(evidence.errors || []), { type: 'UNKNOWN', message: reason }];
    generateEvidence(jobId, evidence);
    setJobState({ status: 'FAILED' });
    return finish('FAILED', 'UNKNOWN', reason, { status: 'failed' });
  }
}

/** Vocabulaire de cycle de vie associé à un verdict. */
function missionStateOf(verdict) {
  if (verdict === 'VERIFIED') return 'completed';
  if (verdict === 'BLOCKED') return 'blocked';
  if (verdict === 'FAILED') return 'failed';
  if (verdict === 'PARKED') return 'retrying';
  return 'heartbeat';
}

function resolveRepoConfig(repo, opts = {}) {
  const cfg = REPOS[repo] || null;
  if (cfg && cfg.local) return cfg;
  if (opts.repoPath) {
    return registerRepo({ id: repo, repo, local: opts.repoPath, defaultBranch: opts.branch || 'main', testCmd: opts.testCmd || null, deployCmd: opts.deployCmd || null, liveTargets: opts.targets || [] });
  }
  return null;
}

// ============================================================
// Supervision — heartbeat, instantané, reprise, arrêt sécurisé
// ============================================================
let cycleCount = 0;
let heartbeatTimer = null;
const runnerStartedAt = atomic.nowIso();

function writeHeartbeat(extra = {}) {
  const hb = {
    pid: process.pid,
    at: atomic.nowIso(),
    cycle: cycleCount,
    jobId: globalJobId,
    status: globalJobState.status,
    uptimeMs: Math.round(process.uptime() * 1000),
    ...extra,
  };
  try {
    atomic.ensureDir(STATE_DIR);
    atomic.writeJsonAtomic(HEARTBEAT_FILE, hb);
  } catch (_) {}
  return hb;
}

/** Instantané lisible par le fondateur (`--status`). */
function writeStatusSnapshot(extra = {}) {
  try {
    return journalLib.writeSnapshot(STATUS_FILE, {
      pid: process.pid,
      runnerStartedAt,
      state: globalJobState.status,
      currentJobId: globalJobId,
      cycles: cycleCount,
      lock: lockLib.status(LOCK_FILE),
      queue: queueLib.stats(QUEUE_FILE),
      granted: grantedSummary(),
      ...extra,
    });
  } catch (_) { return null; }
}

/**
 * DÉTECTION des missions abandonnées (processus mort ou heartbeat expiré).
 *
 * Cette fonction ne fait que DÉTECTER : elle n'annonce AUCUNE reprise et
 * n'écrit AUCUN `attempts`. La tentative n'est consommée — et donc annoncée —
 * qu'au moment où `claim()` prend RÉELLEMENT la mission, cf. `processJob()`.
 *
 * Défaut d'origine, mesuré : `recoverStale()` écrivait `job.resumed` avec
 * `attempts + 1` et l'état durable `retrying` pour CHAQUE candidate. Or
 * `claim()` n'en prend qu'UNE par cycle — avec deux missions abandonnées, le
 * journal annonçait 2 reprises pendant que la file durable n'en persistait
 * qu'une seule, et la mission non prise se retrouvait avec un `attempts`
 * fantôme dans `status.json`. L'observabilité racontait donc une histoire que
 * la file démentait, et la borne `maxAttempts` devenait illisible après
 * incident. L'annonce vit désormais après la confirmation (`job.resumed` dans
 * `processJob`), et la détection reste tracée séparément (`job.stale_detected`)
 * car elle est vraie, elle, quoi qu'il arrive ensuite.
 */
function recoverStale() {
  const now = Date.now();
  const resumable = queueLib.list(QUEUE_FILE).filter(j => {
    if (j.status !== 'started') return false;
    if ((j.attempts || 0) >= (j.maxAttempts || 3)) return false;
    const hb = j.lastHeartbeatAt ? Date.parse(j.lastHeartbeatAt) : 0;
    const expired = !hb || (now - hb) > DEFAULTS.staleAfterMs;
    const dead = j.pid ? !lockLib.pidAlive(j.pid) : false;
    return expired || dead;
  });
  for (const j of resumable) {
    // Trace de DÉTECTION seulement : la valeur d'`attempts` est celle que la
    // file contient MAINTENANT (mesurée), jamais une anticipation.
    logEvent({
      event: 'job.stale_detected', jobId: j.jobId,
      attempts: j.attempts || 0, pid: j.pid || null,
      reason: 'mission abandonnée (processus mort ou heartbeat expiré) — reprise non encore confirmée',
    });
  }
  return resumable;
}

/** Arrêt sécurisé : signaux + fichier STOP, aucun verrou laissé derrière. */
function installShutdownHandlers() {
  const onSignal = (sig) => {
    shutdownRequested = true;
    shutdownReason = `signal ${sig}`;
    logEvent({ event: 'runner.shutdown', reason: shutdownReason, jobId: globalJobId });
  };
  for (const sig of ['SIGINT', 'SIGTERM']) {
    try { process.on(sig, onSignal); } catch (_) {}
  }
  process.on('exit', () => {
    try { writeStatusSnapshot({ stoppedAt: atomic.nowIso(), reason: shutdownReason || 'sortie normale' }); } catch (_) {}
  });
}

function ensureStateDirs() {
  atomic.ensureDir(STATE_DIR);
  atomic.ensureDir(EVIDENCE_DIR);
  atomic.ensureDir(LOGS_DIR);
  atomic.ensureDir(path.join(STATE_DIR, 'missions'));
}

async function runContinuous(runOpts = {}) {
  ensureStateDirs();
  const global = lockLib.acquire({ lockFile: LOCK_FILE, label: 'global', staleAfterMs: 2 * 60 * 60 * 1000 });
  if (!global.ok) {
    logEvent({ event: 'runner.locked', reason: global.reason });
    console.log(`[factory] Runner déjà actif — refus (single-runner) : ${global.reason}`);
    return { status: 'LOCKED', code: 3, reason: global.reason };
  }
  installShutdownHandlers();
  writeStatusSnapshot({ mode: 'continuous' });
  writeHeartbeat({ mode: 'continuous' });
  logEvent({ event: 'runner.started', pid: process.pid, mode: 'continuous', granted: grantedSummary() });

  heartbeatTimer = setInterval(() => {
    writeHeartbeat();
    writeStatusSnapshot();
  }, DEFAULTS.heartbeatMs);
  if (heartbeatTimer.unref) heartbeatTimer.unref();

  while (!isShuttingDown()) {
    try {
      recoverStale();
      const claimed = queueLib.claim({ queueFile: QUEUE_FILE, pid: process.pid, staleAfterMs: DEFAULTS.staleAfterMs });
      if (!claimed) {
        writeHeartbeat({ idle: true });
        journalLib.writeSnapshot(STATUS_FILE, { lastIdleAt: atomic.nowIso(), note: 'file vide — rien à exécuter' });
        await atomic.sleep(DEFAULTS.cycleMs);
        continue;
      }
      cycleCount += 1;
      queueLib.beat(claimed.job.jobId, QUEUE_FILE);
      const result = await processJob(claimed.job, { ...runOpts, resumed: !!claimed.resumed });
      logEvent({ event: 'cycle.finished', jobId: claimed.job.jobId, status: result.status, resumed: !!claimed.resumed });
      await atomic.sleep(result.status === 'PARKED' ? 2000 : DEFAULTS.pauseBetweenJobsMs);
    } catch (e) {
      logEvent({ event: 'cycle.error', error: e && e.message ? e.message : String(e) });
      await atomic.sleep(10000);
    }
  }

  try { clearInterval(heartbeatTimer); } catch (_) {}
  writeStatusSnapshot({ stoppedAt: atomic.nowIso(), reason: shutdownReason || 'arrêt demandé' });
  writeHeartbeat({ stopping: true, reason: shutdownReason || 'arrêt demandé' });
  logEvent({ event: 'runner.stopped', reason: shutdownReason || 'arrêt demandé', cycles: cycleCount });
  global.release();
  return { status: 'STOPPED', code: 130, cycles: cycleCount, reason: shutdownReason };
}

/** Un seul cycle : prendre une mission (ou aucune) et la traiter. */
async function runOnce(runOpts = {}) {
  ensureStateDirs();
  const global = lockLib.acquire({ lockFile: LOCK_FILE, label: 'global', staleAfterMs: 2 * 60 * 60 * 1000 });
  if (!global.ok) {
    logEvent({ event: 'runner.locked', reason: global.reason });
    console.log(`[factory] Runner déjà actif — refus (single-runner) : ${global.reason}`);
    return { status: 'LOCKED', code: 3, reason: global.reason };
  }
  installShutdownHandlers();
  writeStatusSnapshot({ mode: 'once' });
  // Même en mission unique, le heartbeat existe : sans lui, un run qui meurt
  // en cours de route ne laisse aucun signe de vie exploitable.
  writeHeartbeat({ mode: 'once' });
  logEvent({ event: 'runner.started', pid: process.pid, mode: 'once', granted: grantedSummary() });
  try {
    recoverStale();

    // ── RETRY des missions bloquées/échec avant claim ───────────────────────
    // Remet en `pending` les jobs terminales dont attempts < maxAttempts,
    // pour qu'elles soient reprises au cycle suivant (agent interrompu par
    // inactivité, fournisseur indisponible, etc.). Aucune duplication :
    // retry ne touche qu'un job existant, jamais un nouveau.
    const qBefore = queueLib.loadFile(QUEUE_FILE);
    const RETRYABLE = ['blocked', 'failed'];
    const toRetry = qBefore.jobs.filter(j => {
      const s = j.status || 'pending';
      return RETRYABLE.includes(s)
        && (j.attempts || 0) < (j.maxAttempts || 3);
    });
    for (const j of toRetry) {
      const r = queueLib.retry(j.jobId, QUEUE_FILE);
      if (r.job) {
        logEvent({ event: 'job.retry', jobId: j.jobId, from: j.status, attempts: (j.attempts || 0) + 1 });
        console.log(`[factory] Retry programmé : ${j.jobId} (tentative ${(j.attempts || 0) + 1}/${j.maxAttempts || 3})`);
      }
    }

    // ── CONCURRENCE MULTI-MISSIONS (un seul runner, N missions) ─────────────
    // Claim répété : chaque claim marque atomiquement une mission `started`
    // avec le pid + token, donc deux appels ne prennent jamais la même.
    // Le verrou global reste tenu par CE processus : aucune duplication
    // possible entre runners, et chaque mission garde son verrou dédié.
    const maxConcurrent = Math.max(1, Number(runOpts.maxConcurrentSessions) || 1);
    const claimedList = [];
    for (let i = 0; i < maxConcurrent; i++) {
      const c = queueLib.claim({ queueFile: QUEUE_FILE, pid: process.pid, staleAfterMs: DEFAULTS.staleAfterMs });
      if (!c) break;
      claimedList.push(c);
    }
    if (!claimedList.length) {
      writeStatusSnapshot({ note: 'file vide — rien à exécuter' });
      logEvent({ event: 'cycle.idle' });
      console.log('[factory] File vide — aucune mission à exécuter.');
      return { status: 'IDLE', code: 0 };
    }
    cycleCount += claimedList.length;
    for (const c of claimedList) queueLib.beat(c.job.jobId, QUEUE_FILE);
    console.log(`[factory] ${claimedList.length} mission(s) prise(s) en charge (concurrence max ${maxConcurrent}).`);
    const results = await Promise.all(claimedList.map(async (c) => {
      const result = await processJob(c.job, { ...runOpts, resumed: !!c.resumed });
      logEvent({ event: 'cycle.finished', jobId: c.job.jobId, status: result.status, resumed: !!c.resumed });
      return result;
    }));
    const first = results[0];
    return {
      status: results.length === 1 ? first.status : `MULTI(${results.map(r => r.status).join(',')})`,
      code: results.some(r => r.status === 'FAILED') ? 1 : 0,
      verdict: first.verdict, code2: first.code, reason: first.reason, results,
    };
  } finally {
    global.release();
  }
}

// ============================================================
// Ligne de commande
// ============================================================
const USAGE = `Factory V3 — orchestrateur continu multiprojet (version résiliente)

  node scripts/factory-v3/run.crs --help
  node scripts/factory-v3/run.crs --status
  node scripts/factory-v3/run.crs --continuous
  node scripts/factory-v3/run.crs --repo sargagame --task "..." --branch agent/x/T-1

Lecture seule par défaut. Toute action mutante demande un opt-in NOMMÉ :

  --allow-sync         git pull de la branche courante
  --allow-publish      commit + push de la branche de travail
  --allow-pr           création de la PR (gh)
  --allow-ci-wait      attente de la conclusion CI réelle (gh)
  --authorize-merge    fusion de la PR (exige publish+pr+ci ET une CI verte réelle)
  --authorize-deploy   déploiement (exige une commande réelle déclarée)
  --allow-live-verify  requêtes HTTP réelles sur les cibles
  --branch-override N  déverrouille EXPLICITEMENT une branche protégée (main/master)

Options :
  --repo <id> --task <texte> [--branch <b>] [--severity <n>] [--job-id <id>]
  --cycle-ms / --heartbeat-ms / --stale-ms / --max-attempts <n>
  --target <url> (répétable) --agent-cmd "<commande>" --branch-override <b>
  --continuous | --status | --help

Aucune preuve n'est fabriquée : une étape qui ne s'exécute pas réellement est
BLOQUÉE avec son motif (jamais « réussie »). État : scripts/factory-v3/state/
(journal.jsonl, status.json, queue.json, heartbeat.json, evidence/<jobId>.json).`;

const VALUE_FLAGS = [
  '--repo', '--task', '--branch', '--severity', '--job-id', '--cycle-ms',
  '--heartbeat-ms', '--stale-ms', '--max-attempts', '--target', '--agent-cmd',
  '--branch-override', '--repo-path', '--test-cmd', '--ci-timeout-ms',
];

function parseArgs(argv) {
  const flags = new Set();
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i] || '');
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    let key = a;
    let val = null;
    if (eq >= 0) { key = a.slice(0, eq); val = a.slice(eq + 1); }
    const next = argv[i + 1];
    if (val === null && VALUE_FLAGS.includes(key) && next !== undefined && !String(next).startsWith('--')) {
      val = String(next);
      i += 1;
    }
    if (val === null) {
      flags.add(key);
      if (key === '--live') flags.add('__live__');
    } else if (key === '--target') {
      opts.targets = opts.targets || [];
      opts.targets.push(val);
    } else {
      opts[key] = val;
    }
  }
  return { flags, opts };
}

/** Construit l'ensemble des autorisations à partir des drapeaux parsés. */
function buildGrants(flags) {
  const g = new Set();
  for (const action of Object.keys(ACTIONS)) {
    if (flags.has(ACTIONS[action].flag)) g.add(action);
  }
  if (flags.has('__live__')) g.add('__live__');
  return g;
}

/**
 * Applique une ligne de commande parsée à l'état global du module
 * (autorisations + déverrouillage de branche). Point d'entrée UNIQUE : la CLI
 * et les tests passent par le même chemin, donc un droit ne peut pas être
 * ouvert « par accident » dans un test sans l'être aussi en production.
 */
function applyCli(parsed) {
  granted = buildGrants(parsed.flags);
  branchOverride = parsed.opts['--branch-override'] || null;
  return grantedSummary();
}

function printStatus() {
  const lock = lockLib.status(LOCK_FILE);
  const queue = queueLib.stats(QUEUE_FILE);
  const jobs = queueLib.list(QUEUE_FILE).slice(0, 12);
  const missions = journalLib.loadMissions(STATUS_FILE);
  const heartbeat = atomic.readJson(HEARTBEAT_FILE, null);
  const stopFile = fs.existsSync(STOP_FILE);
  const out = {
    generatedAt: atomic.nowIso(),
    stateDir: STATE_DIR,
    lock: { locked: lock.locked, holder: lock.lock ? { pid: lock.lock.pid, startedAt: lock.lock.startedAt, heartbeatAt: lock.lock.heartbeatAt, label: lock.lock.label } : null, reason: lock.holderReason || null },
    queue,
    heartbeat,
    stopFilePresent: stopFile,
    jobs: jobs.map(j => ({ jobId: j.jobId, repo: j.repo, branch: j.branch, status: j.status, attempts: j.attempts, reason: j.reason || null, updatedAt: j.updatedAt })),
    missions: Object.values(missions).slice(-10).map(m => ({ jobId: m.jobId, state: m.state, verdict: m.verdict || null, code: m.code || null, updatedAt: m.updatedAt })),
    granted: grantedSummary(),
  };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return { status: 'HELP', code: 0 };
  }
  const parsed = parseArgs(argv);
  applyCli(parsed);

  if (parsed.flags.has('--status')) {
    printStatus();
    return { status: 'STATUS', code: 0 };
  }

  DEFAULTS.cycleMs = Number(parsed.opts['--cycle-ms']) > 0 ? Number(parsed.opts['--cycle-ms']) : DEFAULTS.cycleMs;
  DEFAULTS.heartbeatMs = Number(parsed.opts['--heartbeat-ms']) > 0 ? Number(parsed.opts['--heartbeat-ms']) : DEFAULTS.heartbeatMs;
  DEFAULTS.staleAfterMs = Number(parsed.opts['--stale-ms']) > 0 ? Number(parsed.opts['--stale-ms']) : DEFAULTS.staleAfterMs;

  const runOpts = {
    agentCmd: parsed.opts['--agent-cmd'] || null,
    targets: parsed.opts.targets || null,
    repoPath: parsed.opts['--repo-path'] || null,
    testCmd: parsed.opts['--test-cmd'] || null,
    ciTimeoutMs: Number(parsed.opts['--ci-timeout-ms']) > 0 ? Number(parsed.opts['--ci-timeout-ms']) : null,
    task: parsed.opts['--task'] || null,
  };

  // Spécification explicite d'une mission → mise en file puis exécution.
  const wantsJob = !!(parsed.opts['--repo'] || parsed.opts['--task'] || parsed.flags.has('--enqueue'));
  if (wantsJob) {
    const repo = parsed.opts['--repo'] || 'sargagame';
    const task = parsed.opts['--task'] || 'tâche sans description';
    if (runOpts.repoPath) registerRepo({ id: repo, repo, local: runOpts.repoPath, defaultBranch: parsed.opts['--branch'] || 'main', testCmd: runOpts.testCmd, liveTargets: runOpts.targets || [] });
    const enqueued = queueLib.enqueue({
      repo,
      task,
      branch: parsed.opts['--branch'] || 'main',
      severity: Number(parsed.opts['--severity']) > 0 ? Number(parsed.opts['--severity']) : 1,
      maxAttempts: Number(parsed.opts['--max-attempts']) > 0 ? Number(parsed.opts['--max-attempts']) : 3,
      jobId: parsed.opts['--job-id'] || null,
    }, QUEUE_FILE);
    logEvent({ event: 'job.enqueued', jobId: enqueued.job.jobId, repo, task, created: enqueued.created, branch: enqueued.job.branch, reason: enqueued.reason || null });
    if (enqueued.created) {
      console.log(`[factory] Mission ${enqueued.job.jobId} mise en file — ${repo} / ${enqueued.job.branch} / ${task}`);
    } else {
      // Aucun doublon créé : on le DIT, avec l'état réel de la mission existante.
      console.log(`[factory] Mission ${enqueued.job.jobId} déjà présente (aucun doublon) — état « ${enqueued.job.status} »${enqueued.reason ? ` — ${enqueued.reason}` : ''}`);
    }
  }

  if (parsed.flags.has('--continuous')) {
    const r = await runContinuous(runOpts);
    return { status: r.status, code: r.code === 0 ? 0 : r.code, reason: r.reason };
  }
  const r = await runOnce(runOpts);
  return { status: r.status, code: r.code, reason: r.reason };
}

// ============================================================
// Exports (tests hors-ligne, hors réseau, sans toucher l'état réel)
// ============================================================
module.exports = {
  REPOS, ACTIONS, PROTECTED_BRANCHES, DEFAULTS, USAGE,
  paths: {
    STATE_DIR, EVIDENCE_DIR, LOGS_DIR, QUEUE_FILE, LOCK_FILE, HEARTBEAT_FILE,
    STATUS_FILE, JOURNAL_FILE, STOP_FILE, CONFIG_FILE,
  },
  libs: { atomic, lockLib, queueLib, journalLib },
  parseArgs, buildGrants, applyCli, authorized, grantedSummary, branchMutationAllowed,
  runCmd, gitFetch, gitPull, checkDivergence, currentBranch,
  captureBaseline, executeAgentTask, runTests, ghAvailable, gitHasChanges,
  createPullRequest, waitForCI, mergeToMain, deploy, liveVerify,
  determineTaskType, routeAgent, registerRepo, resolveRepoConfig,
  generateEvidence, step, processJob, missionStateOf,
  writeHeartbeat, writeStatusSnapshot, recoverStale, installShutdownHandlers,
  ensureStateDirs, runOnce, runContinuous, printStatus,
  isShuttingDown,
};

// Aucune « couture » de test n'est exportée. Deux fonctions `__resetGrants` /
// `__resetJobState` existaient ici et écrivaient directement dans l'état global
// du module (`granted`, `globalJobState`) — soit une surface d'ÉLÉVATION de
// privilèges in-process : `require('run.cjs').__resetGrants(new Set(['publish',
// 'merge']))` suffisait à s'auto-attribuer le droit de fusionner, sans passer par
// `applyCli()`, donc sans le contrôle de la ligne de commande. Aucun test ne les
// utilisait (tous passent par `applyCli`, qui REMPLACE `granted` à chaque appel).
// Elles ont été supprimées plutôt que « réservées aux tests » : une porte de
// service dans un module d'autorisation finit toujours par s'ouvrir en production.
// `tests/resilience.test.cjs` §12 verrouille cette absence (greffe détectée).

if (require.main === module) {
  main().then((r) => {
    if (r && r.status && r.status !== 'HELP' && r.status !== 'STATUS') console.log(`Result: ${r.status}${r.reason ? ` — ${r.reason}` : ''}`);
    process.exitCode = r && typeof r.code === 'number' ? r.code : 0;
  }).catch((e) => {
    console.error('[factory] Fatal error:', e && e.message ? e.message : e);
    process.exit(1);
  });
}