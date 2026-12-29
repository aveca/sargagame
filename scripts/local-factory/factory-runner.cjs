#!/usr/bin/env node
/**
 * factory-runner.cjs — Continuous Autonomous Factory Runner
 * 
 * Main orchestrator that runs continuously:
 * - Picks tasks from queue (local + GitHub/API discovery)
 * - Routes to appropriate worker (FAST/STRONG/SPECIALIST/FALLBACK)
 * - Implements circuit breaker, fallback, retry with backoff
 * - Handles Git/PR/CI/Deploy lifecycle
 * - Telemetry and recovery
 * 
 * Usage:
 *   node scripts/local-factory/factory-runner.cjs --run
 *   node scripts/local-factory/factory-runner.cjs --run --once
 *   node scripts/local-factory/factory-runner.cjs --status
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync, execFileSync, spawn } = require('child_process');
const { withPreviewServer, stopAllServers, killProcessTree, runBounded } = require('../lib/process-runner.cjs');
const { SessionRegistry } = require('./session-registry.cjs');

// Registre persistant des sessions OpenCode (single-flight par mission).
const sessions = new SessionRegistry();

function printSessionReport() {
  const report = sessions.getReport();
  console.log('\n=== Factory V3 — Session observability report ===');
  console.log(`Generated at: ${report.generated_at}`);
  console.log(`Session TTL: ${report.session_ttl_min} min | Max attempts: ${report.max_session_attempts}`);
  console.log(`Total sessions: ${report.total_sessions}`);
  console.log(`Active sessions: ${report.active_sessions}`);
  console.log(`Completed sessions: ${report.completed_sessions}`);
  console.log(`Failed sessions: ${report.failed_sessions}`);
  console.log(`Orphaned sessions: ${report.orphaned_sessions}`);
  console.log('\nCounters:');
  console.log(`  sessions_created_total:            ${report.counters.sessions_created_total}`);
  console.log(`  sessions_reused_total:             ${report.counters.sessions_reused_total}`);
  console.log(`  duplicate_session_prevented_total: ${report.counters.duplicate_session_prevented_total}`);
  console.log(`  orphan_sessions_total:             ${report.counters.orphan_sessions_total}`);
  console.log(`  recovery_attempts_total:           ${report.counters.recovery_attempts_total}`);
  console.log(`  recovery_failures_total:           ${report.counters.recovery_failures_total}`);
  console.log('\nSessions by mission (key = repository::task_id::job_id):');
  for (const s of report.sessions_by_mission) {
    console.log(`  ${s.key} → status=${s.status}, attempts=${s.attempt_count}, pid=${s.pid}, session=${s.session_id}`);
  }
  console.log('====================================================\n');
}

// Get repo root by walking up from script location
const SCRIPT_DIR = __dirname;
const SCRIPTS_DIR = path.dirname(SCRIPT_DIR); // scripts/
const ROOT = path.dirname(SCRIPTS_DIR); // repo root
const AI_DIR = path.join(ROOT, '.ai');
const QUEUE_DIR = path.join(ROOT, 'queue');
const STATE_DIR = path.join(__dirname, 'state');
const LOGS_DIR = path.join(__dirname, 'logs');

const TASKS_FILE = path.join(AI_DIR, 'tasks.md');
const STATE_FILE = path.join(AI_DIR, 'current_state.md');
const CHANGELOG_FILE = path.join(AI_DIR, 'changelog.md');

fs.mkdirSync(STATE_DIR, { recursive: true });
fs.mkdirSync(LOGS_DIR, { recursive: true });
fs.mkdirSync(QUEUE_DIR, { recursive: true });

const LOCK_FILE = path.join(STATE_DIR, 'factory.lock');
const TELEMETRY_FILE = path.join(STATE_DIR, 'telemetry.json');
const CIRCUIT_BREAKER_FILE = path.join(STATE_DIR, 'circuit-breakers.json');
const WORKER_POOL_FILE = path.join(STATE_DIR, 'worker-pool.json');
const OPENCODE_SEMAPHORE_FILE = path.join(STATE_DIR, 'opencode-semaphore.json');
const HEARTBEAT_FILE = path.join(STATE_DIR, 'heartbeat.json');

const MAX_OPENCODE_CONCURRENT = 2;

const RUNNER_STARTED_AT_MS = Date.now();

// Heartbeat writer — prouve au superviseur que le runner est vivant
function writeHeartbeat(cycle, queueDepth) {
  const heartbeat = {
    state: 'idle',
    startedAtMs: RUNNER_STARTED_AT_MS,
    uptimeMs: Date.now() - RUNNER_STARTED_AT_MS,
    cycle: cycle,
    queueDepth: queueDepth,
    at: new Date().toISOString(),
    timestamp: new Date().toISOString(),
    pid: process.pid,
    host: os.hostname(),
    version: 2,
    currentTask: null
  };
  try {
    fs.writeFileSync(HEARTBEAT_FILE, JSON.stringify(heartbeat, null, 2));
  } catch (e) {
    log('heartbeat.write_error', { error: e.message });
  }
}

// Semaphore for OpenCode concurrency control
function acquireOpenCodeSemaphore(taskId) {
  let semaphore = { count: 0, holders: [] };
  if (fs.existsSync(OPENCODE_SEMAPHORE_FILE)) {
    try { semaphore = JSON.parse(fs.readFileSync(OPENCODE_SEMAPHORE_FILE, 'utf8')); } catch (_) {}
  }
  if (semaphore.count >= MAX_OPENCODE_CONCURRENT) {
    return false;
  }
  semaphore.count++;
  semaphore.holders.push({ taskId, acquiredAt: Date.now() });
  fs.writeFileSync(OPENCODE_SEMAPHORE_FILE, JSON.stringify(semaphore, null, 2));
  return true;
}

function releaseOpenCodeSemaphore(taskId) {
  if (!fs.existsSync(OPENCODE_SEMAPHORE_FILE)) return;
  try {
    const semaphore = JSON.parse(fs.readFileSync(OPENCODE_SEMAPHORE_FILE, 'utf8'));
    semaphore.count = Math.max(0, semaphore.count - 1);
    semaphore.holders = semaphore.holders.filter(h => h.taskId !== taskId);
    fs.writeFileSync(OPENCODE_SEMAPHORE_FILE, JSON.stringify(semaphore, null, 2));
  } catch (_) {}
}

// UX Observer & Local Agent Executor (autonomous loop)
const { runUXObserver } = require('../autopilot/ux-observer.cjs');
const { executeLocalAgentTask, executeCodeTaskLocal } = require('../autopilot/local-agent-executor.cjs');
const autopilotCommon = require('../autopilot/lib/common.cjs');
const autopilotConfig = autopilotCommon.loadConfig();
const selfHealing = require('../autopilot/lib/self-healing.cjs');

// Worker model tiers
const WORKER_TIERS = [
  { name: 'FAST', model: 'gpt-4o-mini', maxTokens: 4096, timeout: 60000, costTier: 'low' },
  { name: 'STRONG', model: 'gpt-4o', maxTokens: 8192, timeout: 180000, costTier: 'medium' },
  { name: 'SPECIALIST', model: 'o1-preview', maxTokens: 32768, timeout: 300000, costTier: 'high' },
  { name: 'FALLBACK', model: 'claude-3.5-sonnet', maxTokens: 8192, timeout: 180000, costTier: 'medium' }
];

// Circuit breaker states
const CB_STATE = { CLOSED: 'closed', OPEN: 'open', HALF_OPEN: 'half_open' };

function loadJSON(file, fallback = {}) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function saveJSON(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2)); }

function log(event, data = {}) {
  const entry = { t: new Date().toISOString(), event, ...data };
  const logFile = path.join(LOGS_DIR, `factory-${new Date().toISOString().slice(0, 10)}.jsonl`);
  fs.appendFileSync(logFile, JSON.stringify(entry) + '\n');
  console.log(`[factory] ${event}`, data);
}

// Lock management
function acquireLock() {
  if (fs.existsSync(LOCK_FILE)) {
    const { pid, at } = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
    if (pidAlive(pid)) {
      const ageMin = (Date.now() - Date.parse(at)) / 60000;
      if (ageMin < 120) {
        console.log(`[factory] Already running (pid ${pid}, ${ageMin.toFixed(0)} min)`);
        process.exit(0);
      }
      log('lock.reclaim', { stalePid: pid, ageMin: Math.round(ageMin) });
    }
  }
  fs.writeFileSync(LOCK_FILE, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
}
function releaseLock() { try { fs.unlinkSync(LOCK_FILE); } catch (_) {} }
function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }

// Circuit Breaker
function loadCircuitBreakers() { return loadJSON(CIRCUIT_BREAKER_FILE, {}); }
function saveCircuitBreakers(cb) { saveJSON(CIRCUIT_BREAKER_FILE, cb); }

function recordFailure(provider) {
  const cb = loadCircuitBreakers();
  const state = cb[provider] || { state: CB_STATE.CLOSED, failures: 0, lastFailure: null, nextAttempt: null };
  state.failures++;
  state.lastFailure = new Date().toISOString();
  
  if (state.failures >= 5 && state.state === CB_STATE.CLOSED) {
    state.state = CB_STATE.OPEN;
    state.nextAttempt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min
    log('circuit.open', { provider, failures: state.failures });
  }
  
  cb[provider] = state;
  saveCircuitBreakers(cb);
}

function recordSuccess(provider) {
  const cb = loadCircuitBreakers();
  if (cb[provider]) {
    cb[provider] = { state: CB_STATE.CLOSED, failures: 0, lastFailure: null, nextAttempt: null };
    saveCircuitBreakers(cb);
  }
}

function canUseProvider(provider) {
  const cb = loadCircuitBreakers();
  const state = cb[provider];
  if (!state || state.state === CB_STATE.CLOSED) return true;
  if (state.state === CB_STATE.OPEN) {
    if (new Date() > new Date(state.nextAttempt)) {
      state.state = CB_STATE.HALF_OPEN;
      saveCircuitBreakers(cb);
      return true;
    }
    return false;
  }
  // HALF_OPEN - allow one request
  return true;
}

function getAvailableWorker(currentTier = 0) {
  for (let i = currentTier; i < WORKER_TIERS.length; i++) {
    const worker = WORKER_TIERS[i];
    if (canUseProvider(worker.model)) return { ...worker, tierIndex: i };
  }
  return null; // All exhausted
}

// Telemetry
function loadTelemetry() { return loadJSON(TELEMETRY_FILE, { cycles: 0, tasks: {}, lastCycle: null }); }
function saveTelemetry(t) { saveJSON(TELEMETRY_FILE, t); }

function recordTelemetry(event, data) {
  const t = loadTelemetry();
  t.events = (t.events || 0) + 1;
  t.lastEvent = new Date().toISOString();
  if (!t.tasks[event]) t.tasks[event] = { count: 0, success: 0, failed: 0 };
  t.tasks[event].count++;
  if (data.success) t.tasks[event].success++;
  else t.tasks[event].failed++;
  saveTelemetry(t);
  log('telemetry', { event, ...data });
}

// Queue management
function loadQueue() {
  if (!fs.existsSync(QUEUE_DIR)) return [];
  return fs.readdirSync(QUEUE_DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => {
      try { return JSON.parse(fs.readFileSync(path.join(QUEUE_DIR, f), 'utf8')); }
      catch { return null; }
    })
    .filter(Boolean);
}

function saveQueueItem(item) {
  const file = path.join(QUEUE_DIR, `${item.id}.json`);
  fs.writeFileSync(file, JSON.stringify(item, null, 2));
}

function removeQueueItem(id) {
  const file = path.join(QUEUE_DIR, `${id}.json`);
  try { fs.unlinkSync(file); } catch (_) {}
}

function requeueItem(item, delayMs = 0) {
  if (delayMs > 0) {
    setTimeout(() => saveQueueItem(item), delayMs);
  } else {
    saveQueueItem(item);
  }
}

// Sync tasks from autopilot queue to factory queue
function syncAutopilotQueue() {
  const autopilotQueuePath = path.join(AI_DIR, 'autopilot', 'queue.json');
  if (!fs.existsSync(autopilotQueuePath)) return 0;
  
  try {
    const autopilotQueue = JSON.parse(fs.readFileSync(autopilotQueuePath, 'utf8'));
    const factoryQueue = loadQueue();
    const factoryIds = new Set(factoryQueue.map(t => t.id));
    
    let synced = 0;
    for (const opp of (autopilotQueue.opportunities || [])) {
      if (opp.status === 'new' && !factoryIds.has(opp.id)) {
        // Convert autopilot opportunity to factory task
        const task = {
          id: opp.id,
          type: opp.type === 'ux_task' ? 'code_task' : 'code_task',
          payload: { ...opp },
          agent: opp.persona || 'coding',
          priority: opp.severity === 'critical' ? 0 : opp.severity === 'high' ? 1 : opp.severity === 'medium' ? 2 : 3,
          createdAt: opp.createdAt,
          retryCount: 0,
          maxRetries: 3
        };
        saveQueueItem(task);
        factoryIds.add(opp.id);
        synced++;
        log('queue.sync_from_autopilot', { id: opp.id, title: opp.title });
      }
    }
    return synced;
  } catch (e) {
    log('queue.sync_error', { error: e.message });
    return 0;
  }
}

// Task execution with fallback
async function executeTask(task, worker) {
  const startTime = Date.now();
  const taskType = task.type || 'unknown';
  
  log('task.start', { id: task.id, type: taskType, worker: worker.name, model: worker.model });
  
  try {
    // Route to appropriate handler
    let result;
    switch (taskType) {
      case 'render_brief':
        result = await executeRenderBrief(task, worker);
        break;
      case 'github_discovery_candidate':
        result = await executeGitHubDiscovery(task, worker);
        break;
      case 'api_candidate':
        result = await executeAPIDiscovery(task, worker);
        break;
      case 'code_task':
        result = await executeCodeTask(task, worker);
        break;
      case 'ux_observer':
        result = await executeUxObserver(task, worker);
        break;
      case 'test_task':
        result = await executeTestTask(task, worker);
        break;
      case 'deploy_task':
        result = await executeDeployTask(task, worker);
        break;
      default:
        // Generic handler via local agent
        result = await executeGenericTask(task, worker);
    }
    
    const duration = Date.now() - startTime;
    log('task.success', { id: task.id, type: taskType, duration, worker: worker.name });
    recordTelemetry('task_success', { taskId: task.id, type: taskType, worker: worker.name, duration, success: true });
    recordSuccess(worker.model);
    
    return { success: true, result, duration, worker: worker.name };
    
  } catch (error) {
    const duration = Date.now() - startTime;
    log('task.error', { id: task.id, type: taskType, duration, error: error.message, worker: worker.name });
    recordTelemetry('task_error', { taskId: task.id, type: taskType, worker: worker.name, duration, error: error.message, success: false });
    
    // Guard: prevent recursive self-healing
    // A task can only receive ONE retry after self-heal
    if (task.__selfHealRetried) {
      log('task.self_heal_guard', { id: task.id, reason: 'already retried after self-heal, not re-entering' });
      throw error;
    }
    
    // Attempt self-healing for factory infrastructure errors
    const context = {
      phase: 'factory-task',
      taskId: task.id,
      command: `executeTask:${taskType}`,
      exitCode: -1,
    };
    
    try {
      const healResult = await selfHealing.handleError(error, context, autopilotConfig, (msg) => log('self-heal', { taskId: task.id, msg }));
      if (healResult.success) {
        log('task.self_healed', { id: task.id, type: taskType, classification: healResult.classification.type });
        // Mark task as having been retried after self-heal
        task.__selfHealRetried = true;
        // Retry the task ONCE after successful self-healing
        try {
          const retryResult = await executeTask(task, worker);
          return retryResult;
        } catch (retryError) {
          log('task.retry_failed', { id: task.id, error: retryError.message });
        }
      } else {
        log('task.self_heal_failed', { id: task.id, reason: healResult.reason });
      }
    } catch (healError) {
      log('task.self_heal_error', { id: task.id, error: healError.message });
    }
    
    // Do not trip a model circuit breaker for application/test/Git failures.
    // Provider health is classified centrally by executeWithFallback().
    throw error;
  }
}

async function executeWithFallback(task) {
  // code_task is LOCAL-ONLY (OpenCode + Ollama) — never falls back to cloud models
  const isCodeTask = task.type === 'code_task';
  let lastError;
  
  const maxTiers = isCodeTask ? 1 : WORKER_TIERS.length;
  
  for (let tierIndex = 0; tierIndex < maxTiers; tierIndex++) {
    const worker = getAvailableWorker(tierIndex);
    if (!worker) {
      log('worker.exhausted', { taskId: task.id, triedTiers: tierIndex });
      throw new Error('All workers exhausted');
    }
    
    try {
      return await executeTask(task, worker);
    } catch (error) {
      lastError = error;
      const is429 = error.message.includes('429') || error.message.includes('rate limit');
      const isTimeout = error.message.includes('timeout') || error.message.includes('TIMEOUT');
      const isModelError = error.message.includes('model') || error.message.includes('provider');
      
      if (is429 || isTimeout || isModelError) {
        recordFailure(worker.model);
      }

      log('worker.fallback', { 
        taskId: task.id, 
        failedWorker: worker.name, 
        error: error.message,
        is429, isTimeout, isModelError,
        nextTier: tierIndex + 1
      });
      
      // code_task never falls back — local agent either works or fails honestly
      if (isCodeTask) {
        throw error;
      }
      
      // Backoff before retry
      const backoff = Math.min(1000 * Math.pow(2, tierIndex) + Math.random() * 1000, 30000);
      log('worker.backoff', { taskId: task.id, backoffMs: backoff });
      await new Promise(r => setTimeout(r, backoff));
      
      // If not a model/provider error, don't fallback to next tier
      if (!is429 && !isTimeout && !isModelError) {
        throw error;
      }
    }
  }
  
  throw lastError || new Error('All workers failed');
}

// Specific task executors
async function executeRenderBrief(task, worker) {
  const { region } = task.payload || {};
  if (!region) throw new Error('Missing region');
  
  const marker = path.join(ROOT, 'scripts', 'video', 'out', `brief-${region}-${new Date().toISOString().slice(0, 10)}.mp4`);
  if (fs.existsSync(marker) && fs.statSync(marker).size > 100000) {
    return { skipped: 'exists', region };
  }
  
  // Use process-runner to execute the render
  const { runBounded } = require('../lib/process-runner.cjs');
  const result = await runBounded('node', [
    path.join(ROOT, 'scripts', 'video', 'make-brief.cjs'), 
    region
  ], { cwd: ROOT, timeout: 8 * 60000 });
  
  const done = fs.existsSync(marker) && fs.statSync(marker).size > 100000;
  if (!done) throw new Error('Render failed - no output file');
  return { rendered: region, size: fs.statSync(marker).size };
}

async function executeGitHubDiscovery(task, worker) {
  const { runDiscovery } = require('../automation/github-discovery.cjs');
  const result = await runDiscovery({ dryRun: false });
  return { candidates: result.candidates, analyzed: result.analyzed };
}

async function executeAPIDiscovery(task, worker) {
  const { runDiscovery } = require('../automation/api-discovery.cjs');
  const result = await runDiscovery({ dryRun: false, verify: true });
  return { candidates: result.candidates, verified: result.verified };
}

async function executeUxObserver(task, worker) {
  log('ux_observer.start', { taskId: task.id });
  
  const result = await runUXObserver();
  
  log('ux_observer.complete', { 
    taskId: task.id, 
    tasksGenerated: result.tasks.length,
    findings: result.findings.length 
  });
  
  return { 
    tasksGenerated: result.tasks.length, 
    tasks: result.tasks.map(t => ({ id: t.id, title: t.title, score: t.score, severity: t.severity })),
    findings: result.findings.length 
  };
}

async function executeCodeTask(task, worker) {
  // Execute locally via OpenCode + Ollama (autonomous, no GitHub issue)
  // The task payload contains the full UX task from autopilot queue
  const taskId = task.payload?.id || task.payload?.taskId || task.id.replace(/^task-/, '');
  const jobId = task.id;
  const repository = task.payload?.repository || 'sargagame';
  log('code_task.local_execution', { taskId, jobId, repository, type: task.payload?.type || 'unknown' });
  
  // === SINGLE-FLIGHT : réutiliser une session existante si valide ===
  // Une mission ne doit jamais provoquer plusieurs sessions OpenCode concurrentes.
  const existing = sessions.findExistingSession(repository, taskId, jobId);
  if (existing.session) {
    sessions.incrementCounter('duplicate_session_prevented_total');
    log('code_task.single_flight_reuse', { taskId, jobId, repository, session_id: existing.session.session_id, status: existing.session.status });
    return { 
      reused: true, 
      reason: 'session_exists', 
      session_id: existing.session.session_id,
      status: existing.session.status,
    };
  }
  
  // Identifiant de session pour cette mission (clé = repository + task_id + job_id).
  const sessionId = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  
  // Enregistrer la session avant tout travail. Persisté pour survivre aux crashes.
  sessions.registerSession({ repository, taskId, jobId, sessionId, worktree: '', pid: process.pid, status: 'created' });
  
  // Acquire semaphore for OpenCode concurrency control
  const acquired = acquireOpenCodeSemaphore(taskId);
  if (!acquired) {
    sessions.incrementCounter('duplicate_session_prevented_total');
    log('code_task.semaphore_wait', { taskId, reason: 'max concurrent OpenCode reached' });
    sessions.closeSession(sessionId, 'failed');
    // Requeue with backoff
    const backoff = Math.min(10000 + Math.random() * 5000, 60000);
    task.nextRetryAt = new Date(Date.now() + backoff).toISOString();
    return { requeued: true, reason: 'semaphore_wait', backoff };
  }
  
  try {
    // Use the full task payload from autopilot queue (contains all UX task fields)
    const uxTask = task.payload;
    
    // Validate required fields
    if (!uxTask.title || !uxTask.files || !uxTask.evidence) {
      throw new Error(`Invalid UX task payload: missing required fields (title, files, evidence)`);
    }
    
    // Marquer la session active + heartbeat initial.
    sessions.registerSession({ repository, taskId, jobId, sessionId, worktree: '', pid: process.pid, status: 'active' });
    sessions.updateHeartbeat(sessionId);
    
    const result = await executeLocalAgentTask(uxTask, autopilotConfig, (msg) => {
      log('code_task', { taskId, msg });
      sessions.updateHeartbeat(sessionId); // heartbeat pendant l'exécution
    });
    
    if (!result.success) {
      throw new Error(result.error || 'Local agent execution failed');
    }
    
    // Fermer la session avec succès.
    sessions.closeSession(sessionId, 'completed');
    
    return { 
      taskId, 
      branch: result.branch, 
      prUrl: result.prUrl, 
      prNumber: result.prNumber,
      commitSha: result.commitSha,
      duration: result.duration,
      session_id: sessionId,
      validation: { before: result.beforeValidation, after: result.afterValidation }
    };
  } catch (e) {
    sessions.closeSession(sessionId, 'failed');
    sessions.incrementCounter('recovery_failures_total');
    throw e;
  } finally {
    releaseOpenCodeSemaphore(taskId);
  }
}

async function executeTestTask(task, worker) {
  // NOTE: bare 'npm'/'npx' do not spawn on Windows without a shell (npm.cmd
  // wrapper). Use the resolved local binaries (node-direct execution) so test
  // tasks work on the Windows factory host too. See process-runner.cjs.
  const pr = require('../lib/process-runner.cjs');
  const { runBounded, NPM_CMD } = pr;
  // playwright's cli.js executed via node directly: node_modules/.bin/playwright
  // is a .cmd wrapper on Windows and cannot spawn without a shell.
  const PLAYWRIGHT_BIN = [process.execPath, path.join(ROOT, 'node_modules', 'playwright', 'cli.js')];
  const testType = task.payload?.testType || 'all';

  let cmd, args;
  switch (testType) {
    case 'smoke':
      cmd = 'node'; args = ['scripts/run-smoke.cjs']; break;
    case 'unit':
      cmd = NPM_CMD; args = ['test']; break;
    case 'e2e':
      cmd = PLAYWRIGHT_BIN; args = ['test']; break;
    case 'build':
      cmd = NPM_CMD; args = ['run', 'build']; break;
    default:
      cmd = NPM_CMD; args = ['test']; break;
  }
  
  const result = await runBounded(cmd, args, { cwd: ROOT, timeout: 300000 });
  return { testType, output: result.stdout };
}

async function executeDeployTask(task, worker) {
  // Trigger deploy via git push
  const { execSync } = require('child_process');
  execFileSync('git', ['push', 'origin', 'main'], { cwd: ROOT, encoding: 'utf8' });
  
  // Wait for workflow
  await waitForWorkflow('daily-copernicus.yml');
  
  return { deployed: true };
}

async function executeGenericTask(task, worker) {
  // Generic implementation via local agent executor
  const taskId = task.payload?.taskId || task.id.replace(/^task-/, '');
  const jobId = task.id;
  const repository = task.payload?.repository || 'sargagame';
  log('generic_task.local_execution', { taskId, jobId, repository });
  
  // === SINGLE-FLIGHT : réutiliser une session existante si valide ===
  const existing = sessions.findExistingSession(repository, taskId, jobId);
  if (existing.session) {
    sessions.incrementCounter('duplicate_session_prevented_total');
    log('generic_task.single_flight_reuse', { taskId, jobId, repository, session_id: existing.session.session_id, status: existing.session.status });
    return { 
      reused: true, 
      reason: 'session_exists', 
      session_id: existing.session.session_id,
      status: existing.session.status,
      taskId,
      prNumber: existing.session.pr_number || null,
      prUrl: existing.session.pr_url || null,
    };
  }
  
  const sessionId = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  sessions.registerSession({ repository, taskId, jobId, sessionId, worktree: '', pid: process.pid, status: 'created' });
  
  try {
    sessions.registerSession({ repository, taskId, jobId, sessionId, worktree: '', pid: process.pid, status: 'active' });
    sessions.updateHeartbeat(sessionId);
    
    // For generic tasks, we still use local agent but with coding persona
    const genericTask = {
      ...task,
      payload: {
        ...task.payload,
        taskId,
        persona: 'coding'
      }
    };
    
    const result = await executeCodeTaskLocal(genericTask, autopilotConfig, (msg) => {
      log('generic_task', { taskId, msg });
      sessions.updateHeartbeat(sessionId);
    });
    
    if (!result.success) {
      throw new Error(result.error || 'Local agent execution failed');
    }
    
    if (!result.prNumber) {
      throw new Error(`No PR created for task ${taskId}`);
    }
    
    sessions.closeSession(sessionId, 'completed');
    sessions.registerSession({ repository, taskId, jobId, sessionId, worktree: '', pid: process.pid, status: 'completed', pr_number: result.prNumber, pr_url: result.prUrl });
    
    return { taskId, prNumber: result.prNumber, completed: true, prUrl: result.prUrl, session_id: sessionId };
  } catch (e) {
    sessions.closeSession(sessionId, 'failed');
    sessions.incrementCounter('recovery_failures_total');
    throw e;
  }
}

async function waitForPR(taskId) {
  // Poll for PR creation
  for (let i = 0; i < 60; i++) {
    try {
      const prs = execSync(`gh pr list --head agent/*/${taskId} --json number`, { cwd: ROOT, encoding: 'utf8' });
      const data = JSON.parse(prs);
      if (data.length > 0) return data[0].number;
    } catch (_) {}
    await new Promise(r => setTimeout(r, 5000));
  }
  return null;
}

async function waitForWorkflow(workflowName) {
  // Poll for workflow completion
  for (let i = 0; i < 180; i++) { // 15 min max
    try {
      const runs = execSync(`gh run list --workflow ${workflowName} --limit 1 --json conclusion,status`, { cwd: ROOT, encoding: 'utf8' });
      const data = JSON.parse(runs);
      if (data.length > 0 && data[0].status === 'completed') {
        return data[0].conclusion === 'success';
      }
    } catch (_) {}
    await new Promise(r => setTimeout(r, 5000));
  }
  return false;
}

// Update tasks.md to mark task as in_progress (list format only - headers are documentation)
function updateTaskInProgress(taskId) {
  const content = fs.readFileSync(TASKS_FILE, 'utf8');
  
  // Check if already claimed (in progress) - list format
  const inProgressMatch = content.match(new RegExp(`^(- \\[~\\] ${taskId} .*in_progress)`, 'm'));
  if (inProgressMatch) return; // Already marked
  
  // Check if already done - list format
  const doneMatch = content.match(new RegExp(`^(- \\[x\\] ${taskId})`, 'm'));
  if (doneMatch) return; // Already done
  
  // Try list format: - [ ] TASK-PX-XXX
  let newContent = content.replace(
    new RegExp(`^(- \\[ \\] ${taskId})`, 'm'),
    `$1 — in_progress by factory_runner`
  );
  
  if (newContent !== content) {
    fs.writeFileSync(TASKS_FILE, newContent);
    execSync(`git add ${TASKS_FILE}`, { cwd: ROOT, encoding: 'utf8' });
    execSync(`git commit -m "chore(tasks): claim ${taskId} by factory_runner"`, { cwd: ROOT, encoding: 'utf8' });
    log('tasks.md.claimed', { taskId });
  }
}

// Queue processing
async function processQueue() {
  let totalProcessed = 0;
  
  while (true) {
    const queue = loadQueue();
    if (!queue.length) {
      if (totalProcessed === 0) log('queue.empty');
      break;
    }
    
    let processedThisRound = 0;
    for (const task of queue) {
      const taskId = task.id;
      
      // Skip if waiting for backoff
      if (task.nextRetryAt && new Date(task.nextRetryAt).getTime() > Date.now()) {
        continue;
      }
      
      // Check if already processing
      const processingFile = path.join(STATE_DIR, `processing-${taskId}.json`);
      if (fs.existsSync(processingFile)) {
        const proc = JSON.parse(fs.readFileSync(processingFile, 'utf8'));
        if (Date.now() - new Date(proc.startedAt).getTime() < 30 * 60 * 1000) {
          log('task.still_processing', { id: taskId });
          continue;
        }
      }
      
      // Update tasks.md to mark as in_progress (mapped to the raw TASK-ID;
      // the queue id `task-<TASK-ID>` matches nothing in tasks.md).
      // Proof-task ids (no TASK-Px-xxx pattern) intentionally no-op here.
      updateTaskInProgress(task.payload?.taskId || taskId.replace(/^task-/, ''));
      
      // Mark as processing
      fs.writeFileSync(processingFile, JSON.stringify({ 
        taskId, 
        startedAt: new Date().toISOString(),
        pid: process.pid 
      }));
      
      try {
        await executeWithFallback(task);
        
        // Mark completed only after successful execution. Keeping the queue item
        // until success makes the task recoverable across runner crashes.
        removeQueueItem(taskId);
        fs.unlinkSync(processingFile);
        log('task.completed', { id: taskId });
        processedThisRound++;
        totalProcessed++;
        
      } catch (error) {
        // Requeue with backoff (synchronous - write immediately)
        fs.unlinkSync(processingFile);
        
        const retryCount = (task.retryCount || 0) + 1;
        const maxRetries = task.maxRetries || 3;
        
        if (retryCount <= maxRetries) {
          const backoff = Math.min(5000 * Math.pow(2, retryCount - 1), 300000); // Max 5 min
          task.retryCount = retryCount;
          task.lastError = error.message;
          task.lastRetryAt = new Date().toISOString();
          
          log('task.requeue', { id: taskId, retry: retryCount, backoff });
          
          // For backoff, we schedule a requeue but also continue processing other tasks
          // The backoff is handled by setting a future retry time
          task.nextRetryAt = new Date(Date.now() + backoff).toISOString();
          saveQueueItem(task);
        } else {
          // Park permanently
          task.status = 'parked';
          task.finalError = error.message;
          task.parkedAt = new Date().toISOString();
          saveQueueItem(task);
          log('task.parked', { id: taskId, error: error.message });
        }
      }
    }
    
    if (processedThisRound === 0) {
      // No tasks were processed this round (all still processing or waiting for backoff)
      break;
    }
  }
  
  return totalProcessed;
}

// Discovery tasks generator
async function generateDiscoveryTasks() {
  // GitHub Discovery - run every 6 hours
  const ghLastRun = path.join(STATE_DIR, 'github-discovery-last.json');
  const ghShouldRun = !fs.existsSync(ghLastRun) || 
    (Date.now() - new Date(JSON.parse(fs.readFileSync(ghLastRun, 'utf8')).timestamp).getTime()) > 6 * 60 * 60 * 1000;
  
  if (ghShouldRun) {
    saveQueueItem({
      id: `gh-discovery-${Date.now()}`,
      type: 'github_discovery_candidate',
      payload: { mode: 'full' },
      priority: 1,
      createdAt: new Date().toISOString(),
      retryCount: 0,
      maxRetries: 2
    });
    fs.writeFileSync(ghLastRun, JSON.stringify({ timestamp: Date.now() }));
    log('queue.add', { task: 'github_discovery' });
  }
  
  // API Discovery - run every 12 hours
  const apiLastRun = path.join(STATE_DIR, 'api-discovery-last.json');
  const apiShouldRun = !fs.existsSync(apiLastRun) || 
    (Date.now() - new Date(JSON.parse(fs.readFileSync(apiLastRun, 'utf8')).timestamp).getTime()) > 12 * 60 * 60 * 1000;
  
  if (apiShouldRun) {
    saveQueueItem({
      id: `api-discovery-${Date.now()}`,
      type: 'api_candidate',
      payload: { verify: true },
      priority: 1,
      createdAt: new Date().toISOString(),
      retryCount: 0,
      maxRetries: 2
    });
    fs.writeFileSync(apiLastRun, JSON.stringify({ timestamp: Date.now() }));
    log('queue.add', { task: 'api_discovery' });
  }
  
  // Check tasks.md for pending tasks (list format only - headers are documentation, not trackers)
  const tasksContent = fs.readFileSync(TASKS_FILE, 'utf8');
  const lines = tasksContent.split('\n');
  
  for (const line of lines) {
    // Format 1 only: liste avec checkbox - [ ] TASK-PX-XXX
    const match = line.match(/^-\s*\[\s*\]\s*(TASK-P\d-\d{3})\s*(.*)/);
    
    if (match) {
      const taskId = match[1];
      const queueId = `task-${taskId}`;
      const queueFile = path.join(QUEUE_DIR, `${queueId}.json`);
      
      if (!fs.existsSync(queueFile)) {
        saveQueueItem({
          id: queueId,
          type: 'code_task',
          payload: { taskId },
          agent: 'coding',
          priority: 0,
          createdAt: new Date().toISOString(),
          retryCount: 0,
          maxRetries: 1
        });
        log('queue.add', { task: taskId });
      }
    }
  }
}

// Recovery functions
async function recoverStaleTasks() {
  const queue = loadQueue();
  const now = Date.now();
  
  for (const task of queue) {
    // Check if task is waiting for backoff
    if (task.nextRetryAt && new Date(task.nextRetryAt).getTime() > now) {
      continue; // Still waiting for backoff
    }
    
    // Stale if no update for 30 min and retryCount > 0
    const lastUpdate = task.lastRetryAt ? new Date(task.lastRetryAt).getTime() : new Date(task.createdAt).getTime();
    if (now - lastUpdate > 30 * 60 * 1000 && task.retryCount > 0) {
      const maxRetries = task.maxRetries || 3;
      // Ne pas relancer indéfiniment : respecter le budget de tentatives.
      if (task.retryCount >= maxRetries) {
        continue; // Laissez processQueue parquer si le budget est épuisé
      }
      log('recovery.stale', { id: task.id, staleMinutes: (now - lastUpdate) / 60000 });
      task.lastError = 'Recovered from stale state';
      task.nextRetryAt = null;
      saveQueueItem(task);
      sessions.incrementCounter('recovery_attempts_total');
    }
  }
}

async function recoverFailedWorkers() {
  // Check for orphaned processes
  const processingFiles = fs.readdirSync(STATE_DIR).filter(f => f.startsWith('processing-'));
  for (const file of processingFiles) {
    const proc = JSON.parse(fs.readFileSync(path.join(STATE_DIR, file), 'utf8'));
    if (!pidAlive(proc.pid)) {
      log('recovery.orphaned', { taskId: proc.taskId, deadPid: proc.pid });
      
      // Requeue the task
      const taskId = proc.taskId;
      const queueFile = path.join(QUEUE_DIR, `${taskId}.json`);
      if (fs.existsSync(queueFile)) {
        const task = JSON.parse(fs.readFileSync(queueFile, 'utf8'));
        task.retryCount = (task.retryCount || 0) + 1;
        task.lastError = 'Worker process died';
        saveQueueItem(task);
      }
      
      fs.unlinkSync(path.join(STATE_DIR, file));
    }
  }
}

// Git operations
function gitStatus() {
  try {
    return execSync('git status --porcelain', { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch { return ''; }
}

function gitCommit(message, files = []) {
  try {
    if (files.length) execSync(`git add ${files.join(' ')}`, { cwd: ROOT, encoding: 'utf8' });
    else execSync('git add -A', { cwd: ROOT, encoding: 'utf8' });
    execSync(`git commit -m "${message}"`, { cwd: ROOT, encoding: 'utf8' });
    return true;
  } catch (e) {
    log('git.commit_failed', { error: e.message });
    return false;
  }
}

function gitPush() {
  try {
    execSync('git push origin main', { cwd: ROOT, encoding: 'utf8' });
    return true;
  } catch (e) {
    log('git.push_failed', { error: e.message });
    return false;
  }
}

// Main loop
async function runCycle() {
  const telemetry = loadTelemetry();
  telemetry.cycles = (telemetry.cycles || 0) + 1;
  telemetry.lastCycle = new Date().toISOString();
  saveTelemetry(telemetry);
  log('cycle.start', { cycle: telemetry.cycles });

  // Heartbeat dès le début de cycle : un cycle long (>10 min de tâches)
  // ne doit pas paraître mort au superviseur.
  writeHeartbeat(telemetry.cycles, loadQueue().length);

  // Rafraîchir le heartbeat pendant tout le cycle (60 s) : un cycle long
  // (>10 min, seuil du superviseur) reste prouvé vivant en continu.
  const heartbeatTimer = setInterval(() => writeHeartbeat(telemetry.cycles, loadQueue().length), 60000);
  try {
  
  // Generate discovery tasks
  await generateDiscoveryTasks();
  
  // Run UX Observer to generate autonomous UX tasks (every 3 cycles = ~3 min)
  if (telemetry.cycles % 3 === 0) {
    log('ux_observer.scheduled', { cycle: telemetry.cycles });
    try {
      await executeUxObserver({ id: `ux-observer-${telemetry.cycles}`, type: 'ux_observer' }, { name: 'UX_OBSERVER' });
    } catch (e) {
      log('ux_observer.error', { error: e.message });
    }
  }
  
  // Sync tasks from autopilot queue
  const synced = syncAutopilotQueue();
  if (synced > 0) log('queue.synced', { count: synced });
  
  // Recover stale/failed
  await recoverStaleTasks();
  await recoverFailedWorkers();
  
  // Detect and mark orphaned sessions (no heartbeat / dead owner).
  const orphaned = sessions.cleanupOrphans();
  if (orphaned > 0) log('recovery.orphan_sessions', { count: orphaned });
  
  // Process queue
  const processed = await processQueue();
  
  // Cleanup temp files
  await stopAllServers();
  
  const queueRemaining = loadQueue().length;
  log('cycle.end', { processed, queueRemaining });
  
  // Écrire heartbeat frais pour prouver au superviseur que le runner est vivant
  writeHeartbeat(telemetry.cycles, queueRemaining);

  return processed;
  } finally {
    clearInterval(heartbeatTimer);
  }
}

async function runContinuous(options = {}) {
  const { once = false, interval = 60000 } = options; // Default 1 min between cycles
  
  log('factory.start', { mode: once ? 'once' : 'continuous', interval });
  
  while (true) {
    try {
      await runCycle();
    } catch (error) {
      log('cycle.error', { error: error.message, stack: error.stack });
    }
    
    if (once) break;
    
    log('cycle.wait', { intervalMs: interval });
    await new Promise(r => setTimeout(r, interval));
  }
  
  log('factory.stop');
}

async function main() {
  const args = process.argv.slice(2);
  const once = args.includes('--once') || args.includes('-1');
  const showStatus = args.includes('--status');
  const interval = parseInt(args.find(a => a.startsWith('--interval='))?.split('=')[1] || '60000');
  
  if (showStatus) {
    const t = loadTelemetry();
    const cb = loadCircuitBreakers();
    const queue = loadQueue();
    
    console.log('\n=== Factory Runner Status ===\n');
    console.log(`Cycles: ${t.cycles}`);
    console.log(`Last cycle: ${t.lastCycle || 'never'}`);
    console.log(`Queue depth: ${queue.length}`);
    console.log(`Circuit breakers: ${Object.keys(cb).length}`);
    console.log(`Tasks:`, t.tasks);
    return;
  }
  
  if (args.includes('--session-report')) {
    printSessionReport();
    return;
  }
  
  acquireLock();
  
  try {
    await runContinuous({ once, interval });
  } finally {
    releaseLock();
  }
}

if (require.main === module) main();

module.exports = { runContinuous, executeWithFallback, getAvailableWorker, recordFailure, recordSuccess, acquireLock, releaseLock, processQueue, recoverStaleTasks, recoverFailedWorkers, loadQueue, saveQueueItem, removeQueueItem };