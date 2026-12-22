#!/usr/bin/env node
'use strict';
/**
 * state.cjs — socle commun des tâches planifiées locales (SargaLocal-*).
 *
 * Portée volontairement minuscule : chemins d'état, log horodaté, verrou
 * anti-chevauchement (fichier exclusif + péremption), état JSON.
 *
 * RUNTIME HORS DÉPÔT : logs et état vivent dans %LOCALAPPDATA%\SargaAutomation
 * (jamais commités : ce sont des traces d'exécution, pas du produit).
 * En cas de conflit entre deux runs, le verrou fait échouer le second run
 * proprement (exit 0, ligne "skip: lock") au lieu de doubler le travail.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..', '..');
const ROOT = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'SargaAutomation');
const LOGS = path.join(ROOT, 'logs');
const STATE = path.join(ROOT, 'state');
const REPORTS = path.join(ROOT, 'reports');

for (const d of [ROOT, LOGS, STATE, REPORTS]) fs.mkdirSync(d, { recursive: true });

function stamp() { return new Date().toISOString(); }

function log(task, message) {
  const day = new Date().toISOString().slice(0, 10);
  const line = `${stamp()} [${task}] ${message}`;
  console.log(line);
  try { fs.appendFileSync(path.join(LOGS, `${task}-${day}.log`), line + '\n'); } catch (_) { /* le log est un confort */ }
}

function readState(name) {
  try { return JSON.parse(fs.readFileSync(path.join(STATE, `${name}.json`), 'utf8')); } catch (_) { return {}; }
}
function writeState(name, obj) {
  try { fs.writeFileSync(path.join(STATE, `${name}.json`), JSON.stringify(obj, null, 2)); } catch (_) { /* état non bloquant */ }
}

/** Verrou anti-chevauchement. Retourne release() ou null si déjà pris. */
function acquireLock(name, ttlMs) {
  const file = path.join(STATE, `${name}.lock`);
  try {
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid, at: stamp() }), { flag: 'wx' });
    return () => { try { fs.unlinkSync(file); } catch (_) {} };
  } catch (_) {
    try {
      const age = Date.now() - fs.statSync(file).mtimeMs;
      if (age > ttlMs) { fs.unlinkSync(file); return acquireLock(name, ttlMs); } // verrou périmé (crash)
    } catch (_) {}
    return null;
  }
}

/** Exécute une commande sans jamais jeter ; retourne { code, stdout, stderr }. */
function run(cmd, args, opts = {}) {
  const { spawnSync } = require('child_process');
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: opts.timeout || 120000, cwd: opts.cwd || REPO, env: process.env });
  return { code: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error ? String(r.error.message) : null };
}

module.exports = { REPO, ROOT, LOGS, STATE, REPORTS, log, readState, writeState, acquireLock, run, stamp };
