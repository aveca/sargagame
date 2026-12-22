#!/usr/bin/env node
'use strict';
/**
 * cycle-30min.cjs — SargaLocal-Cycle30 : le moteur « en continu » local.
 *
 * Toutes les 30 minutes, verrou anti-chevauchement en tête :
 *   1. auto-merge des PR local/* ouvertes dont TOUS les checks sont verts sur
 *      le SHA exact (règle permanente de merge : jamais redemander) ;
 *   2. health-check des sites live (réutilise scripts/automation/health-check.cjs) ;
 *   3. battement de cœur (heartbeat) pour prouver que la boucle tourne.
 *
 * Aucune action d'argent, aucun envoi, aucun push direct sur main : les merges
 * passent par gh (PR protégée + checks requis), comme le chemin certifié.
 */
const { log, readState, writeState, acquireLock, run, REPO } = require('./lib/state.cjs');

const TASK = 'cycle-30min';
const release = acquireLock('cycle', 25 * 60 * 1000);
if (!release) { log(TASK, 'skip: verrou déjà pris (run précédent en cours)'); process.exit(0); }

try {
  const hb = readState('heartbeat');
  hb.lastRun = new Date().toISOString();
  hb.runs = (hb.runs || 0) + 1;

  // ── 1. Auto-merge des PR local/* vertes sur le SHA exact ──────────────────
  const list = run('gh', ['pr', 'list', '--repo', 'aveca/sargagame', '--state', 'open',
    '--json', 'number,headRefName,mergeStateStatus', '--limit', '50']);
  let merged = 0;
  if (list.code === 0) {
    let prs = [];
    try { prs = JSON.parse(list.stdout); } catch (_) {}
    for (const pr of prs) {
      if (!String(pr.headRefName || '').startsWith('local/')) continue;
      const checks = run('gh', ['pr', 'checks', String(pr.number), '--repo', 'aveca/sargagame']);
      const lines = (checks.stdout || '').split(/\r?\n/).filter(Boolean);
      // Sortie à onglets : nom <TAB> état <TAB> ...  → tout doit être pass/skipping.
      const states = lines.map((l) => l.split('\t')[1]).filter(Boolean);
      const allGreen = states.length > 0 && states.every((s) => /^(pass|skipping)$/.test(s.trim()));
      if (!allGreen) { log(TASK, `PR #${pr.number} (${pr.headRefName}) : checks non verts, on attend`); continue; }
      const m = run('gh', ['pr', 'merge', String(pr.number), '--repo', 'aveca/sargagame', '--squash', '--delete-branch']);
      if (m.code === 0) { merged++; log(TASK, `PR #${pr.number} mergée (checks verts sur SHA exact)`); }
      else log(TASK, `PR #${pr.number} merge refusé : ${(m.stderr || m.stdout).slice(0, 200)}`);
    }
  } else log(TASK, `gh pr list indisponible : ${(list.stderr || list.error || '').slice(0, 160)}`);
  hb.lastMerged = merged;

  // ── 2. Santé des sites live ───────────────────────────────────────────────
  const h = run(process.execPath, ['scripts/automation/health-check.cjs'], { timeout: 180000 });
  hb.lastHealthExit = h.code;
  hb.lastHealthAt = new Date().toISOString();
  log(TASK, `health-check exit=${h.code}${h.code === 0 ? ' (sites OK)' : ' (PROBLÈME site)'}`);
  if (h.code !== 0) {
    const tail = (h.stdout + h.stderr).split(/\r?\n/).filter((l) => /issue|down|TIMEOUT|error/i.test(l)).slice(0, 6);
    tail.forEach((l) => log(TASK, `health: ${l.trim()}`));
  }

  hb.lastEnd = new Date().toISOString();
  writeState('heartbeat', hb);
  log(TASK, `fin de cycle (run #${hb.runs})`);
} finally {
  release();
}
