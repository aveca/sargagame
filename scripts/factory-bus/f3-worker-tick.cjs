'use strict';

// ============================================================================
// f3-worker-tick — Adaptateur mince sur Factory Mission Bus (corrigé)
// Tick périodique : claim -> vérification type mission -> exécution -> heartbeat
// -> checkpoint -> report -> complete/fail/block.
// Ne duplique pas mission_bus.py : consomme l'API de bus-adapter.cjs.
// Anti-doublon : géré par le fingerprint de mission_bus.py.
// Missions sûres (status/audit/repair/deploy_check) : auto-exécutables.
// Missions sensibles (paiement/checkout/secret/argent) : bloquées, --approve requis.
// ============================================================================

const busAdapter = require('./bus-adapter.cjs');
const {
  claim, checkpoint, report, complete, fail, block,
  state, recover, release, ping, list
} = busAdapter;

const INTERVAL_MS = parseInt(process.env.F3_WORKER_TICK_INTERVAL_MS || '900000', 10); // 15 min par défaut
const LEASE_MIN = parseInt(process.env.F3_WORKER_TICK_LEASE_MIN || '20', 10);
const OWNER = process.env.F3_WORKER_TICK_OWNER || `f3-worker-tick/${require('os').hostname()}`;
const EXECUTOR = process.env.F3_WORKER_TICK_EXECUTOR || 'python C:\\factory\\core\\opencode_executor.py';
const MAX_ATTEMPTS = parseInt(process.env.F3_WORKER_TICK_MAX_ATTEMPTS || '3', 10);
const ONCE = process.env.F3_WORKER_TICK_ONCE === '1';

// Types de mission sûrs (auto-exécutables sans approbation humaine)
const SAFE_TYPES = new Set(['ping', 'status', 'audit', 'repair', 'deploy_check']);

// Mots-clés indiquant une mission sensible (bloquée sauf approbation explicite)
const SENSITIVE_KEYWORDS = [
  'paiement', 'payment', 'checkout', 'secret', 'clef', 'key',
  'argent', 'money', 'prix', 'price', 'webhook', 'dns', 'social',
  'b2b', 'envoi massif', 'massive', 'suppression', 'delete'
];

let running = true;
let missionId = null;
let attempts = 0;

process.on('SIGINT', () => { running = false; });
process.on('SIGTERM', () => { running = false; });

function log(msg) {
  const ts = new Date().toISOString();
  process.stdout.write(`[f3-worker-tick ${ts}] ${msg}\n`);
}

function isSensitiveMission(mission) {
  const text = JSON.stringify(mission).toLowerCase();
  return SENSITIVE_KEYWORDS.some(kw => text.includes(kw.toLowerCase()));
}

function isSafeType(mission) {
  return SAFE_TYPES.has((mission.type || '').toLowerCase());
}

function requireHumanApproval(mission) {
  const constraints = mission.constraints || {};
  return Boolean(constraints.requires_human_approval) || isSensitiveMission(mission) || !isSafeType(mission);
}

function heartbeatNow() {
  if (!missionId) return;
  const res = claim({ missionId, owner: OWNER, leaseMin: LEASE_MIN });
  if (res.ok && res.json) {
    log(`heartbeat OK mission=${missionId} state=${res.json.state}`);
  } else {
    log(`heartbeat ECHEC mission=${missionId}: ${res.stderr || res.code}`);
  }
}

function executeMission(mission) {
  log(`execution debut mission=${mission.mission_id} titre="${mission.title}" type=${mission.type}`);

  // Vérifier si la mission est sensible -> bloquer
  if (requireHumanApproval(mission)) {
    log(`mission BLOQUEE (sensible/non-sure) mission=${mission.mission_id} type=${mission.type}`);
    block({
      missionId: mission.mission_id,
      summary: `Mission bloquée : type ou contenu sensible (${mission.type}). Approbation humaine requise (--approve).`,
      blockers: ['mission_sensible_bloquee'],
      nextTask: 'intervention humaine avec --approve',
      deliver: ['local'],
    });
    missionId = null;
    return;
  }

  // Mission sûre -> exécution via l'exécutant configuré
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
    // exécution sans fenêtre console visible, capture stdout/stderr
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
    // Ne pas laisser l'erreur remonter : on la traite comme un échec de mission,
    // pas comme un crash du worker.
    log(`exécution exception mission=${mission.mission_id} code=${exitCode} stderr=${stderr.slice(0, 200)}`);
  }

  const outcome = exitCode === 0 ? 'executor-ok' : `executor-exit-${exitCode}`;
  log(`execution fin mission=${mission.mission_id} code=${exitCode} outcome=${outcome}`);

  // Checkpoint avec le résultat de l'exécution
  checkpoint({
    missionId: mission.mission_id,
    phase: 'executor',
    contextJson: { executor: EXECUTOR, exitCode, outcome, executedAt: new Date().toISOString() },
    tests: [{ command: EXECUTOR, result: exitCode === 0 ? 'PASS' : `FAIL (exit ${exitCode})` }],
    nextTask: exitCode === 0 ? 'review_and_report' : 'investigate_failure',
  });

  heartbeatNow();

  if (exitCode === 0) {
    complete({
      missionId: mission.mission_id,
      summary: `Mission exécutée avec succès (${EXECUTOR}, exit 0).`,
      tests: [{ command: EXECUTOR, result: 'PASS' }],
      nextTask: 'aucune',
      deliver: ['local'],
    });
    log(`mission terminée mission=${mission.mission_id} statut=completed`);
  } else {
    fail({
      missionId: mission.mission_id,
      summary: `Mission échec (${EXECUTOR}, exit ${exitCode}). Voir logs executor.`,
      tests: [{ command: EXECUTOR, result: `FAIL exit ${exitCode}` }],
      blockers: [`executor-exit-${exitCode}`],
      nextTask: 'réexaminer après correction',
      deliver: ['local'],
    });
    log(`mission échec mission=${mission.mission_id} statut=failed`);
  }
}

function tick() {
  // Récupérer les missions orphelines avant de claim
  try {
    const rec = recover();
    if (rec.ok && rec.json && rec.json.recovered && rec.json.recovered.length > 0) {
      log(`récupération: ${rec.json.recovered.length} mission(s) orpheline(s) reprise(s)`);
    }
  } catch (e) {
    log(`récupération ignorée (erreur): ${e.message}`);
  }

  // Claim la prochaine mission disponible
  const res = claim({ owner: OWNER, leaseMin: LEASE_MIN });
  if (!res.ok) {
    const msg = res.stderr || String(res.code);
    if (msg.includes('aucune mission disponible')) {
      log('aucune mission en attente');
    } else {
      log(`claim ECHEC: ${msg}`);
    }
    return;
  }

  const mission = res.json;
  if (!mission) {
    log('claim retourne aucune mission');
    return;
  }

  missionId = mission.mission_id;
  attempts = mission.attempts || 0;
  log(`mission claimée id=${mission.mission_id} titre="${mission.title}" projet=${mission.project} priorite=${mission.priority} type=${mission.type} tentative=${attempts}`);

  // Vérifier les tentatives max
  if (attempts >= MAX_ATTEMPTS) {
    log(`mission dépasse le nombre max de tentatives (${attempts}), mise en quarantaine/blocage`);
    block({
      missionId: mission.mission_id,
      summary: `Nombre max de tentatives atteint (${attempts}).`,
      blockers: ['max_attempts_exceeded'],
      nextTask: 'intervention humaine requise',
      deliver: ['local'],
    });
    missionId = null;
    return;
  }

  // Vérifier si la mission est sensible avant exécution
  if (requireHumanApproval(mission)) {
    log(`mission BLOQUEE (sensible) mission=${mission.mission_id} type=${mission.type}`);
    block({
      missionId: mission.mission_id,
      summary: `Mission bloquée : type ou contenu sensible (${mission.type}). Approbation humaine requise (--approve).`,
      blockers: ['mission_sensible_bloquee'],
      nextTask: 'intervention humaine avec --approve',
      deliver: ['local'],
    });
    missionId = null;
    return;
  }

  executeMission(mission);
  missionId = null;
}

async function main() {
  log(`démarrage f3-worker-tick owner=${OWNER} intervalle=${INTERVAL_MS}ms exécutant="${EXECUTOR}"`);

  if (!ping()) {
    log('ERREUR: mission_bus.py non joignable. Vérifier python et C:\\factory\\core\\mission_bus.py');
    process.exit(1);
  }
  log('mission_bus.py joignable');

  while (running) {
    try {
      tick();
    } catch (e) {
      log(`ERREUR tick: ${e.message}`);
    }
    if (ONCE) break;
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
  }

  // Rendre le verrou à l'arrêt
  if (missionId) {
    release({ force: true });
    log(`verrou rendue mission=${missionId}`);
  }
  log('arrêt f3-worker-tick');
}

main().catch((e) => {
  log(`ERREUR FATAL: ${e.message}`);
  process.exit(1);
});
