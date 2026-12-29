'use strict';

// ============================================================================
// Factory Mission Bus — Adaptateur local (Node.js) sur mission_bus.py
// Fournit poll/claim/heartbeat/lease/preuves/reprise sans doublonner mission_bus.py.
// Toutes les operations passent par l'interface CLI existante de mission_bus.py.
// ============================================================================

const { spawnSync, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = process.env.FACTORY_MISSION_BUS_ROOT || 'C:\\factory';
const MISSION_BUS = path.join(ROOT, 'core', 'mission_bus.py');
const PYTHON = process.env.FACTORY_PYTHON || 'python';

function getattr(obj, prop, def) {
  try { return obj[prop] !== undefined ? obj[prop] : def; } catch (e) { return def; }
}
// Sur Windows, CREATE_NO_WINDOW pour eviter les consoles clignotantes.
const CREATE_NO_WINDOW = (process.platform === 'win32') ? 0x08000000 : 0;

/**
 * Exécute une commande mission_bus.py et retourne le JSON parsé si possible.
 * @param {string[]} args - Arguments passés à mission_bus.py (sans le nom de commande)
 * @param {Object} opts - { timeout, cwd, env }
 * @returns {Object} { ok, code, stdout, stderr, json }
 */
function bus(args, opts = {}) {
  const cmdArgs = [MISSION_BUS, ...args];
  const options = {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    timeout: opts.timeout || 120000,
    cwd: opts.cwd || ROOT,
    env: { ...process.env, ...(opts.env || {}) },
    windowsHide: true,
  };
  if (process.platform === 'win32') {
    options.windowsHide = true;
  }
  try {
    const res = execFileSync(PYTHON, cmdArgs, options);
    return { ok: true, code: 0, stdout: res.toString(), stderr: '', json: tryJson(res.toString()) };
  } catch (e) {
    const stdout = e.stdout ? e.stdout.toString() : '';
    const stderr = e.stderr ? e.stderr.toString() : '';
    return { ok: false, code: e.status || -1, stdout, stderr, json: tryJson(stdout) };
  }
}

function tryJson(text) {
  if (!text || !text.trim()) return null;
  const t = text.trim();
  // Si la sortie contient du texte non-JSON avant, tenter d'extraire le premier objet JSON.
  const first = t.indexOf('{');
  const last = t.lastIndexOf('}');
  if (first === -1 || last === -1 || last < first) return null;
  const slice = t.slice(first, last + 1);
  try { return JSON.parse(slice); } catch (e) { return null; }
}

/**
 * État partagé du bus (mission-bus-state.json).
 */
function state() {
  return bus(['status', '--json']);
}

/**
 * Soumet une nouvelle mission au bus.
 * La sortie de `submit` est l'ID de mission en texte brut (pas du JSON).
 * @param {Object} mission - Objet mission (schema factory.mission.v1)
 * @returns {Object} { ok, code, stdout, stderr, mission_id }
 */
function submit(mission) {
  const res = bus(['submit', '--json', JSON.stringify(mission)]);
  if (res.ok && res.stdout && res.stdout.trim() && !res.json) {
    res.mission_id = res.stdout.trim();
  } else if (res.json) {
    res.mission_id = res.json.mission_id || res.json;
  }
  return res;
}

/**
 * Liste les missions.
 * @param {Object} opts - { state, limit, json }
 * @returns {Object}
 */
function list(opts = {}) {
  const args = ['list'];
  if (opts.state) args.push('--state', opts.state);
  args.push('--limit', String(opts.limit || 20));
  if (opts.json !== false) args.push('--json');
  return bus(args);
}

/**
 * Affiche le détail d'une mission + journal.
 * @param {string} missionId
 * @returns {Object}
 */
function show(missionId) {
  return bus(['show', missionId]);
}

/**
 * Prend le verrou et claim la prochaine mission (ou une mission precise).
 * @param {Object} opts - { owner, missionId, leaseMin, approve }
 * @returns {Object}
 */
function claim(opts = {}) {
  const args = ['claim'];
  if (opts.missionId) args.push('--mission-id', opts.missionId);
  if (opts.owner) args.push('--owner', opts.owner);
  args.push('--lease-min', String(opts.leaseMin || 20));
  if (opts.approve) args.push('--approve');
  return bus(args);
}

/**
 * Enregistre un checkpoint (etape, contexte, tests, bloqueurs, prochaine action).
 * @param {Object} opts - { missionId, phase, contextJson, tests, blockers, nextTask, commit }
 * @returns {Object}
 */
function checkpoint(opts = {}) {
  const args = ['checkpoint', opts.missionId];
  if (opts.phase) args.push('--phase', opts.phase);
  if (opts.contextJson) args.push('--context-json', JSON.stringify(opts.contextJson));
  if (opts.tests) {
    if (Array.isArray(opts.tests)) {
      opts.tests.forEach(t => args.push('--test', `${t.command}=>${t.result}`));
    } else {
      args.push('--tests-json', JSON.stringify(opts.tests));
    }
  }
  if (opts.blockers) opts.blockers.forEach(b => args.push('--blocker', b));
  if (opts.nextTask) args.push('--next-task', opts.nextTask);
  if (opts.commit) args.push('--commit', opts.commit);
  return bus(args);
}

/**
 * Produit un FACTORY_REPORT et le livre (local, github, chatgpt).
 * @param {Object} opts - { missionId, status, summary, tests, blockers, proofs, branch, commit, pr, nextTask, sessionId, deliver, githubRepo, githubIssue, conversationId }
 * @returns {Object}
 */
function report(opts = {}) {
  const args = ['report', opts.missionId, '--status', opts.status || 'completed', '--summary', opts.summary || ''];
  if (opts.tests) {
    if (Array.isArray(opts.tests)) opts.tests.forEach(t => args.push('--test', `${t.command}=>${t.result}`));
    else args.push('--tests-json', JSON.stringify(opts.tests));
  }
  if (opts.blockers) opts.blockers.forEach(b => args.push('--blocker', b));
  if (opts.proofs) args.push('--proofs', JSON.stringify(opts.proofs));
  if (opts.branch) args.push('--branch', opts.branch);
  if (opts.commit) args.push('--commit', opts.commit);
  if (opts.pr) args.push('--pr', opts.pr);
  if (opts.nextTask) args.push('--next-task', opts.nextTask);
  if (opts.sessionId) args.push('--session-id', opts.sessionId);
  if (opts.deliver) {
    if (Array.isArray(opts.deliver)) opts.deliver.forEach(d => args.push('--deliver', d));
    else args.push('--deliver', opts.deliver);
  }
  if (opts.githubRepo) args.push('--github-repo', opts.githubRepo);
  if (opts.githubIssue) args.push('--github-issue', String(opts.githubIssue));
  if (opts.conversationId) args.push('--conversation-id', opts.conversationId);
  return bus(args);
}

/**
 * Termine une mission (rapport + etat final + verrou rendu).
 * @param {Object} opts - { missionId, status, ...reportOpts }
 * @returns {Object}
 */
function finish(opts = {}) {
  const cmd = (opts.status || 'completed') === 'completed' ? 'complete'
    : (opts.status === 'failed' ? 'fail' : 'block');
  const args = [cmd, opts.missionId, '--summary', opts.summary || ''];
  if (opts.tests) {
    if (Array.isArray(opts.tests)) opts.tests.forEach(t => args.push('--test', `${t.command}=>${t.result}`));
    else args.push('--tests-json', JSON.stringify(opts.tests));
  }
  if (opts.blockers) opts.blockers.forEach(b => args.push('--blocker', b));
  if (opts.proofs) args.push('--proofs', JSON.stringify(opts.proofs));
  if (opts.branch) args.push('--branch', opts.branch);
  if (opts.commit) args.push('--commit', opts.commit);
  if (opts.pr) args.push('--pr', opts.pr);
  if (opts.nextTask) args.push('--next-task', opts.nextTask);
  if (opts.deliver) {
    if (Array.isArray(opts.deliver)) opts.deliver.forEach(d => args.push('--deliver', d));
    else args.push('--deliver', opts.deliver);
  }
  if (opts.githubRepo) args.push('--github-repo', opts.githubRepo);
  if (opts.githubIssue) args.push('--github-issue', String(opts.githubIssue));
  if (opts.conversationId) args.push('--conversation-id', opts.conversationId);
  return bus(args);
}

/**
 * Marque une mission comme echec.
 */
function fail(opts) { return finish({ ...opts, status: 'failed' }); }

/**
 * Marque une mission comme bloquee.
 */
function block(opts) { return finish({ ...opts, status: 'blocked' }); }

/**
 * Rend le verrou mission-bus.
 * @param {Object} opts - { force }
 */
function release(opts = {}) {
  const args = ['release'];
  if (opts.force) args.push('--force');
  return bus(args);
}

/**
 * Recupere les missions orphelines (bail expire / PID mort).
 * @returns {Object}
 */
function recover() {
  return bus(['recover']);
}

/**
 * Affiche le dernier checkpoint d'une mission, optionnellement la re-claim.
 * @param {Object} opts - { missionId, claim, owner, approve, leaseMin }
 * @returns {Object}
 */
function resume(opts = {}) {
  const args = ['resume', opts.missionId];
  if (opts.claim) args.push('--claim');
  if (opts.owner) args.push('--owner', opts.owner);
  if (opts.approve) args.push('--approve');
  args.push('--lease-min', String(opts.leaseMin || 20));
  return bus(args);
}

/**
 * Boucle runnee par le bus: claim -> executeur -> checkpoint (verrou tenu).
 * @param {Object} opts - { executor, missionId, owner, interval, timeout, leaseMin, approve, cwd, once }
 * @returns {Object}
 */
function run(opts = {}) {
  const args = ['run', '--executor', opts.executor];
  if (opts.missionId) args.push('--mission-id', opts.missionId);
  if (opts.owner) args.push('--owner', opts.owner);
  args.push('--interval', String(opts.interval || 60));
  if (opts.timeout) args.push('--timeout', String(opts.timeout));
  args.push('--lease-min', String(opts.leaseMin || 20));
  if (opts.approve) args.push('--approve');
  if (opts.cwd) args.push('--cwd', opts.cwd);
  if (opts.once) args.push('--once');
  // run est bloquant: on lance en detached pour ne pas bloquer l'appelant Node.
  const res = spawnSync(PYTHON, [MISSION_BUS, ...args], {
    encoding: 'utf8',
    cwd: opts.cwd || ROOT,
    env: process.env,
    windowsHide: true,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { ok: res.status === 0, code: res.status, stdout: res.stdout ? res.stdout.toString() : '', stderr: res.stderr ? res.stderr.toString() : '' };
}

/**
 * Verifie que mission_bus.py est accessible et repond.
 * @returns {boolean}
 */
function ping() {
  const res = bus(['status', '--json'], { timeout: 10000 });
  return res.ok;
}

module.exports = {
  ROOT,
  MISSION_BUS,
  bus,
  state,
  submit,
  list,
  show,
  claim,
  checkpoint,
  report,
  finish,
  complete: (o) => finish({ ...o, status: 'completed' }),
  fail,
  block,
  release,
  recover,
  resume,
  run,
  ping,
};
