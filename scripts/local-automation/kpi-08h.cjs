#!/usr/bin/env node
'use strict';
/**
 * kpi-08h.cjs — SargaLocal-KPI08 : lecture KPI du matin (08:00, une fois/jour).
 *
 * Exécute scripts/measurement/kpi-funnel-snapshot.cjs (--days=7) en écrivant
 * rapport md + json dans %LOCALAPPDATA%\SargaAutomation\reports, puis consigne
 * UNE ligne de KPI dans le log. Dégrade honnêtement : sans identifiants
 * Supabase dans l'environnement, le script sort en échec explicite → la tâche
 * enregistre NOT_VERIFIED (jamais un chiffre inventé).
 */
const path = require('path');
const { log, readState, writeState, acquireLock, run, REPORTS } = require('./lib/state.cjs');

const TASK = 'kpi-08h';
const release = acquireLock('kpi', 50 * 60 * 1000);
if (!release) { log(TASK, 'skip: verrou déjà pris'); process.exit(0); }

try {
  const day = new Date().toISOString().slice(0, 10);
  const md = path.join(REPORTS, `kpi-funnel-${day}.md`);
  const json = path.join(REPORTS, `kpi-funnel-${day}.json`);
  const r = run(process.execPath, ['scripts/measurement/kpi-funnel-snapshot.cjs', '--days=7', `--out=${md}`, `--json-out=${json}`], { timeout: 300000 });

  const state = { at: new Date().toISOString(), exit: r.code, report: r.code === 0 ? md : null };
  writeState('kpi', state);

  if (r.code === 0) {
    const tail = (r.stdout || '').split(/\r?\n/).filter(Boolean).slice(-6);
    log(TASK, `rapport écrit: ${md}`);
    tail.forEach((l) => log(TASK, l.trim()));
  } else {
    // Pas de chiffre inventé : on dit exactement pourquoi la lecture n'a pas eu lieu.
    log(TASK, `NOT_VERIFIED: kpi-funnel-snapshot exit=${r.code} ${(r.stderr || r.stdout || r.error || '').split(/\r?\n/).filter(Boolean).slice(-3).join(' | ').slice(0, 300)}`);
    process.exitCode = r.code || 1;
  }
} finally {
  release();
}
