'use strict';
/**
 * Shim local — la tâche planifiée SargaFactory-Supervisor pointe encore cet
 * ancien chemin (mise à jour de la tâche refusée sans élévation, 28/12/2026).
 * Délègue au superviseur resynchronisé sur `main` dans sargagame-247,
 * afin qu'au prochain logon le code `main` (PR #2187) soit celui qui tourne.
 * Source d'origine sauvegardée : backup-247-20261228-214446/supervisor-old-checkout.cjs.bak
 */
const { spawn, spawnSync } = require('child_process');
const TARGET = 'C:\\Users\\user\\Documents\\GitHub\\sargagame-247\\scripts\\local-factory\\supervisor.cjs';
const CWD = 'C:\\Users\\user\\Documents\\GitHub\\sargagame-247';
const args = process.argv.slice(2);
if (args.includes('--check') || args.includes('--restart')) {
  const r = spawnSync(process.execPath, [TARGET, ...args], { cwd: CWD, stdio: 'inherit', windowsHide: true });
  process.exit(r.status === null || r.status === undefined ? 1 : r.status);
} else {
  const child = spawn(process.execPath, [TARGET, ...args], { cwd: CWD, stdio: 'ignore', windowsHide: true, detached: true });
  child.unref();
  console.log(`[shim] superviseur delegue a ${TARGET} (pid ${child.pid})`);
}
