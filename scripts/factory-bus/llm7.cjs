'use strict';

// ============================================================================
// LLM7 — Adaptateur mince sur Factory Mission Bus
// Verifie la disponibilite des modeles Ollama locaux et publie le statut sur le bus.
// Ne duplique pas mission_bus.py : il consomme l'API de bus-adapter.cjs.
// ============================================================================

const busAdapter = require('./bus-adapter.cjs');
const { execFileSync } = require('child_process');
const { state, submit, claim, checkpoint, report, complete, fail, recover } = busAdapter;

const INTERVAL_MS = parseInt(process.env.LLM7_INTERVAL_MS || '60000', 10);
const OWNER = process.env.LLM7_OWNER || `llm7/${require('os').hostname()}`;
const ONCE = process.env.LLM7_ONCE === '1';

// Modeles attendus (positions selon model-router.js / supervisor.js / agent-executor.js)
const EXPECTED_MODELS = [
  'ollama/qwen2.5-coder:7b',
  'ollama/qwen2.5-coder:1.5b',
  'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b',
];

let running = true;
process.on('SIGINT', () => { running = false; });
process.on('SIGTERM', () => { running = false; });

function log(msg) {
  const ts = new Date().toISOString();
  process.stdout.write(`[llm7 ${ts}] ${msg}\n`);
}

function listOllamaModels() {
  try {
    const res = execFileSync('ollama', ['list'], {
      encoding: 'utf8',
      maxBuffer: 2 * 1024 * 1024,
      timeout: 15000,
      windowsHide: true,
    });
    const lines = res.toString().trim().split('\n');
    // Ligne d'entete: NAME            ID              SIZE      MODIFIED
    const models = [];
    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].trim().split(/\s+/);
      if (parts.length >= 1) models.push(parts[0]);
    }
    return models;
  } catch (e) {
    log(`ollama list ECHEC: ${e.message}`);
    return [];
  }
}

function checkModelAvailability() {
  const installed = listOllamaModels();
  const status = {};
  for (const model of EXPECTED_MODELS) {
    // Le nom Ollama est la partie apres le prefixe fournisseur (ollama/...)
    const ollamaName = model.split('/').slice(1).join('/');
    const installedShort = installed.map(m => m.split(':')[0]);
    const available = installed.some(m => m === ollamaName || m === model);
    status[model] = { installed: ollamaName, available };
  }
  return { installed, status };
}

function publishModelReport(modelStatus) {
  const unavailable = Object.entries(modelStatus.status)
    .filter(([, v]) => !v.available)
    .map(([k]) => k);

  const summary = unavailable.length === 0
    ? `Tous les modeles attendus sont disponibles (${Object.keys(modelStatus.status).length}).`
    : `Modeles manquants: ${unavailable.join(', ')}.`;

  // Soumet une mission de diagnostic au bus (type status, kind model_check)
  const mission = {
    schema: 'factory.mission.v1',
    project: 'factory-control',
    type: 'status',
    kind: 'model_check',
    priority: 'P2',
    title: 'LLM7 verification disponibilite modeles',
    objective: 'Verifier que tous les modeles references par le router sont disponibles localement.',
    source: { agent: 'llm7', channel: 'local' },
    constraints: { requires_human_approval: false },
    acceptance: [],
    params: { job_id: `llm7-${Date.now()}` },
    context: { models: modelStatus },
  };

  const res = submit(mission);
  if (!res.ok) {
    log(`soumission mission LLM7 ECHEC: ${res.stderr || res.code}`);
    return;
  }
  const missionId = res.json;
  log(`mission LLM7 soumise id=${missionId}`);

  // Claim et complete immediatement (diagnostic one-shot)
  const claimed = claim({ missionId, owner: OWNER, leaseMin: 5 });
  if (!claimed.ok) {
    log(`claim mission LLM7 ECHEC: ${claimed.stderr || claimed.code}`);
    return;
  }

  checkpoint({
    missionId,
    phase: 'model_check',
    contextJson: { models: modelStatus.status, checkedAt: new Date().toISOString() },
    tests: [{ command: 'ollama list', result: unavailable.length === 0 ? 'OK' : `MISSING ${unavailable.join(', ')}` }],
    nextTask: unavailable.length === 0 ? 'aucune' : 'installer les modeles manquants',
  });

  const finishRes = complete({
    missionId,
    summary,
    tests: [{ command: 'ollama list', result: unavailable.length === 0 ? 'OK' : `MISSING ${unavailable.join(', ')}` }],
    nextTask: unavailable.length === 0 ? 'aucune' : 'installer les modeles manquants',
    deliver: ['local'],
  });
  if (finishRes.ok) {
    log(`rapport LLM7 publie: ${summary}`);
  } else {
    log(`publication rapport LLM7 ECHEC: ${finishRes.stderr || finishRes.code}`);
  }
}

async function main() {
  log(`demarrage LLM7 owner=${OWNER} intervalle=${INTERVAL_MS}ms`);

  if (!busAdapter.ping()) {
    log('ERREUR: mission_bus.py non joignable.');
    process.exit(1);
  }

  while (running) {
    try {
      recover();
      const modelStatus = checkModelAvailability();
      log(`modeles installes: ${modelStatus.installed.join(', ') || '(aucun)'}`);
      publishModelReport(modelStatus);
    } catch (e) {
      log(`ERREUR tick LLM7: ${e.message}`);
    }
    if (ONCE) break;
    await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
  }

  log('arret LLM7');
}

main().catch((e) => {
  log(`ERREUR FATAL: ${e.message}`);
  process.exit(1);
});
