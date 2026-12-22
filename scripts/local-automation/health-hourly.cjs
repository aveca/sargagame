#!/usr/bin/env node
'use strict';
/**
 * health-hourly.cjs — SargaLocal-HealthHourly : santé des sites live chaque heure.
 *
 * Enveloppe scripts/automation/health-check.cjs (home + API data de chaque région
 * live, 3 essais par site) en ajoutant : log horodaté persistant, état du dernier
 * contrôle, et code de sortie transmis (la tâche planifiée montre l'échec).
 */
const { log, readState, writeState, acquireLock, run } = require('./lib/state.cjs');

const TASK = 'health-hourly';
const release = acquireLock('health', 20 * 60 * 1000);
if (!release) { log(TASK, 'skip: verrou déjà pris'); process.exit(0); }

try {
  const h = run(process.execPath, ['scripts/automation/health-check.cjs'], { timeout: 180000 });
  const state = {
    at: new Date().toISOString(),
    exit: h.code,
    ok: h.code === 0,
    summary: (h.stdout || '').split(/\r?\n/).filter(Boolean).slice(-8),
  };
  writeState('health', state);
  log(TASK, `exit=${h.code} ${state.ok ? '(sites OK)' : '(PROBLÈME site)'}`);
  if (!state.ok) state.summary.forEach((l) => log(TASK, l.trim()));
  process.exitCode = h.code || 0;
} finally {
  release();
}
