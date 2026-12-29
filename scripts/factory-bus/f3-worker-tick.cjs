'use strict';

// ============================================================================
// f3-worker-tick — Adaptateur mince sur Factory Mission Bus
// Tick periodique : claim -> execute -> heartbeat -> checkpoint -> report.
// Ne duplique pas mission_bus.py : il consomme l'API de bus-adapter.cjs.
// ============================================================================

const busAdapter = require('./bus-adapter.cjs');
const { claim, checkpoint, report, complete, fail, block, state, recover, release } = busAdapter;

const INTERVAL_MS = parseInt(process.env.F3_WORKER_TICK_INTERVAL_MS || '30000', 10);
const LEASE_MIN = parseInt(process.env.F3_WORKER_TICK_LEASE_MIN || '20', 10);
const OWNER = process.env.F3_WORKER_TICK_OWNER || `f3-worker-tick/${require('os').hostname()}`;
const EXECUTOR = process.env.F3_WORKER_TICK_EXECUTOR || 'python C:\\factory\\core\\opencode_executor.py';
const MAX_ATTEMPTS = parseInt(process.env.F3_WORKER_TICK_MAX_ATTEMPTS || '3', 10);
const ONCE = process.env.F3_WORKER_TICK_ONCE === '1';

let running = true;
let missionId = null;
let attempts = 0;
let lastHeartbeat = 0;

process.on('SIGINT', () => { running = false; });
process.on('SIGTERM', () => { running = false; });

function log(msg) {
  const ts = new Date().toISOString();
  process.stdout.write(`[f3-worker-tick ${ts}] ${msg}\n`);
}

function heartbeatNow() {
  // Le heartbeat est gere par le verrou fichier de mission_bus.py via claim/reclaim.
  // On rafraichit en re-claimant la meme mission si elle est encore claimee par nous.
  if (!missionId) return;
  const res = claim({ missionId, owner: OWNER, leaseMin: LEASE_MIN });
  if (res.ok && res.json) {
    lastHeartbeat = Date.now();
    log(`heartbeat OK mission=${missionId} state=${res.json.state}`);
  } else {
    log(`heartbeat ECHEC mission=${missionId}: ${res.stderr || res.code}`);
  }
}

function executeMission(mission) {
  log(`execution debut mission=${mission.mission_id} titre="${mission.title}" phase=${mission.phase || 'initial'}`);

  const env = {
    ...process.env,
    MISSION_ID: mission.mission_id,
    MISSION_PROJECT: mission.project || '',
    MISSION_STATE: 'C:\\factory\\state\\mission-bus-state.json',
    MISSION_DB: 'C:\\factory\\state\\mission-bus.sqlite3',
  };

  const { execFileSync } = require('child_process');
  const timeoutMs = (mission.constraints && mission.constraints.max_runtime_minutes)
    ? mission.constraints.max_runtime_minutes * 60 * 1000
    : 60 * 60 * 1000;

  let stdout = '', stderr = '', exitCode = -1;
  try {
    const res = execFileSync('cmd.exe', ['/c', EXECUTOR], {
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
      timeout: timeoutMs,
      env,
      windowsHide: true,
    });
    stdout = res.toString();
    exitCode = 0;
  } catch (e) {
    stdout = e.stdout ? e.stdout.toString() : '';
    stderr = e.stderr ? e.stderr.toString() : '';
    exitCode = e.status || -1;
  }

  const outcome = exitCode === 0 ? 'executor-ok' : `executor-exit-${exitCode}`;
  log(`execution fin mission=${mission.mission_id} code=${exitCode} outcome=${outcome}`);

  // Checkpoint avec le resultat de l'execution
  checkpoint({
    missionId: mission.mission_id,
    phase: 'executor',
    contextJson: { executor: EXECUTOR, exitCode, outcome, executedAt: new Date().toISOString() },
    tests: [{ command: EXECUTOR, result: exitCode === 0 ? 'PASS' : `FAIL (exit ${exitCode})` }],
    nextTask: exitCode === 0 ? 'review_and_report' : 'investigate_failure',
  });

  // Heartbeat avant le rapport final
  heartbeatNow();

  if (exitCode === 0) {
    complete({
      missionId: mission.mission_id,
      summary: `Mission executee avec succes (${EXECUTOR}, exit 0).`,
      tests: [{ command: EXECUTOR, result: 'PASS' }],
      nextTask: 'aucune',
      deliver: ['local'],
    });
    log(`mission terminee mission=${mission.mission_id} statut=completed`);
  } else {
    fail({
      missionId: mission.mission_id,
      summary: `Mission echec (${EXECUTOR}, exit ${exitCode}). Voir logs executor.`,
      tests: [{ command: EXECUTOR, result: `FAIL exit ${exitCode}` }],
      blockers: [`executor-exit-${exitCode}`],
      nextTask: 'reexaminer apres correction',
      deliver: ['local'],
    });
    log(`mission echec mission=${mission.mission_id} statut=failed`);
  }
}

function tick() {
  // Recuperer les missions orphelines avant de claim
  const rec = recover();
  if (rec.ok && rec.json && rec.json.recovered && rec.json.recovered.length > 0) {
    log(`recuperation: ${rec.json.recovered.length} mission(s) orpheline(s) reprise(s)`);
  }

  // Claim la prochaine mission disponible
  const res = claim({ owner: OWNER, leaseMin: LEASE_MIN });
  if (!res.ok) {
    if (res.stderr && res.stderr.includes('aucune mission disponible')) {
      log('aucune mission en attente');
    } else {
      log(`claim ECHEC: ${res.stderr || res.code}`);
    }
    return;
  }

  const mission = res.json;
  if (!mission) {
    log('claim retourne aucune mission');
    return;
  }

  missionId = mission.mission_id;
  attempts = 0;
  log(`mission claimee id=${mission.mission_id} titre="${mission.title}" projet=${mission.project} priorite=${mission.priority}`);

  // Verifier les tentatives
  if ((mission.attempts || 0) >= MAX_ATTEMPTS) {
    log(`mission depasse le nombre max de tentatives (${mission.attempts}), mise en quarantaine`);
    block({
      missionId: mission.mission_id,
      summary: `Nombre max de tentatives atteint (${mission.attempts}).`,
      blockers: ['max_attempts_exceeded'],
      nextTask: 'intervention humaine requise',
      deliver: ['local'],
    });
    missionId = null;
    return;
  }

  executeMission(mission);
  missionId = null;
}

async function main() {
  log(`demarrage f3-worker-tick owner=${OWNER} intervalle=${INTERVAL_MS}ms executant="${EXECUTOR}"`);

  if (!busAdapter.ping()) {
    log('ERREUR: mission_bus.py non joignable. Verifier python et C:\\factory\\core\\mission_bus.py');
    process.exit(1);
  }
  log('mission_bus.py joignable');

  while (running) {
    tick();
    if (ONCE) break;
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
  }

  // Rend le verrou a l'arret
  if (missionId) {
    release({ force: true });
    log(`verrou rendue mission=${missionId}`);
  }
  log('arret f3-worker-tick');
}

main().catch((e) => {
  log(`ERREUR FATAL: ${e.message}`);
  process.exit(1);
});
