#!/usr/bin/env node
/**
 * lock.cjs — verrous Factory V3 : single-runner (global) + un-par-mission.
 *
 * Sémantique reprise de `scripts/autopilot/lib/lock.cjs` (module déjà prouvé
 * et testé sur ce dépôt) et rendue PARAMÉTRABLE par chemin, parce que Factory
 * V3 doit verrouiller deux granularités sans écrire dans `.ai/autopilot/` :
 *
 *   1. verrou global   — UN SEUL orchestrateur tourne sur une machine ;
 *   2. verrou mission  — une mission (jobId) n'est JAMAIS exécutée deux fois,
 *                        même si deux runners l'attrapent en même temps.
 *
 * Garanties (identiques au module source, elles sont la raison de son existence) :
 *   - acquisition ATOMIQUE (`flag: 'wx'`) : pas de fenêtre TOCTOU ;
 *   - second runner refusé proprement `{ok:false, code:'LOCKED'}` ;
 *   - un détenteur vivant n'est JAMAIS préempté (fail-closed) : un processus
 *     hung bloque le runner au lieu d'être tué par erreur ;
 *   - PID recyclé détecté (heure de démarrage du processus) ;
 *   - reprise d'un verrou poussiéreux AVEC preuve conservée
 *     (`.stale-<ts>.json`, jamais de suppression silencieuse) ;
 *   - lock corrompu/illisible ⇒ REFUS (on ne devine jamais) ;
 *   - release/heartbeat réservés au détenteur (pid + token).
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { nowIso, writeJsonAtomic, readJson } = require('./atomic.cjs');

const STALE_AFTER_MS_DEFAULT = 120 * 60 * 1000;       // garde-fou ultime (2 h)
const HEARTBEAT_FRESH_MS_DEFAULT = 10 * 60 * 1000;    // observabilité seulement

/** Locks détenus par CE processus, indexés par chemin (global + missions). */
const owned = new Map();

function pidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('tasklist', ['/FI', `PID eq ${n}`, '/NH'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
      return new RegExp(`\\b${n}\\b`).test(out);
    } catch (_) { return false; }
  }
  try { process.kill(n, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/**
 * Heure de démarrage d'un processus (anti-recyclage de PID).
 * `null` = invérifiable ⇒ l'appelant doit fail-closed (considérer vivant).
 */
function processStartTime(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return null;
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('powershell',
        ['-NoProfile', '-Command', `(Get-Process -Id ${n} -ErrorAction Stop).StartTime.ToString('o')`],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000, windowsHide: true }).trim();
      const t = new Date(out).getTime();
      return Number.isFinite(t) ? t : null;
    }
    const stat = fs.readFileSync(`/proc/${n}/stat`, 'utf8');
    const m = stat.match(/\)\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+(\d+)/);
    if (m) {
      const clk = Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim()) || 100;
      const btime = Number(fs.readFileSync('/proc/stat', 'utf8').match(/btime\s+(\d+)/)[1]);
      return (btime + Number(m[1]) / clk) * 1000;
    }
    return null;
  } catch (_) { return null; }
}

/** Lecture brute : distingue absent / corrompu / illisible. */
function readLockRaw(file) {
  let raw = null;
  try { raw = fs.readFileSync(file, 'utf8'); }
  catch (e) { return { state: e.code === 'ENOENT' ? 'missing' : 'unreadable', error: e.message }; }
  try { return { state: 'ok', lock: JSON.parse(raw) }; }
  catch (e) { return { state: 'corrupt', error: e.message }; }
}

function readLock(file) { return readJson(file, null); }

/**
 * Le détenteur déclaré est-il réellement vivant ?
 * FAIL-CLOSED : doute ⇒ vivant. Un lock vivant n'est jamais préempté.
 */
function holderAlive(holder) {
  if (!holder || typeof holder.pid !== 'number') return { alive: false, reason: 'no-pid' };
  if (!pidAlive(holder.pid)) return { alive: false, reason: `pid ${holder.pid} mort` };
  const holderSince = new Date(holder.startedAt).getTime();
  const procStart = processStartTime(holder.pid);
  if (procStart == null) {
    return { alive: true, reason: `pid ${holder.pid} vivant (démarrage invérifiable — fail-closed)` };
  }
  if (Number.isFinite(holderSince) && procStart > holderSince + 60000) {
    return { alive: false, reason: `PID ${holder.pid} recyclé (processus démarré après le lock)` };
  }
  return { alive: true, reason: `pid ${holder.pid} vivant` };
}

function isOwner(file) {
  const mine = owned.get(file);
  if (!mine) return false;
  const cur = readLock(file);
  return !!cur && cur.pid === mine.pid && cur.token === mine.token;
}

function newEntry(label) {
  return {
    pid: process.pid,
    ppid: process.ppid,
    token: crypto.randomBytes(8).toString('hex'),
    label: label || '',
    startedAt: nowIso(),
    heartbeatAt: nowIso(),
    host: require('os').hostname(),
    argv: process.argv.slice(1, 4).join(' ').slice(0, 160),
  };
}

function hold(file, entry, how) {
  owned.set(file, entry);
  const release = () => releaseLock(file);
  if (!hold._sig) {
    hold._sig = true;
    // Sortie normale : le verrou est libéré même si l'appelant oublie.
    process.on('exit', () => { for (const f of Array.from(owned.keys())) releaseLock(f); });
    for (const sig of ['SIGINT', 'SIGTERM']) {
      try { process.on(sig, () => { for (const f of Array.from(owned.keys())) releaseLock(f); process.exit(130); }); } catch (_) {}
    }
  }
  return { ok: true, entry, release, how, file };
}

/** Vérifie qu'on possède bien ce qu'on vient d'écrire (anti-TOCTOU résiduel). */
function claimVerified(file, entry, how) {
  const cur = readLock(file);
  if (!cur || cur.pid !== entry.pid || cur.token !== entry.token) {
    return { ok: false, reason: 'vérification post-écriture échouée — un concurrent a gagné, refus', code: 'LOCKED' };
  }
  return hold(file, entry, how);
}

function acquireContended(file) {
  const cur = readLock(file);
  return {
    ok: false,
    reason: `course d'acquisition perdue — verrou détenu par PID ${cur && cur.pid} (démarré ${cur && cur.startedAt})`,
    holder: cur,
    code: 'LOCKED',
  };
}

/**
 * Tente d'acquérir `file`.
 * @param {object} opts
 * @param {string} opts.lockFile    chemin du verrou (obligatoire)
 * @param {string} opts.label       'global' | jobId (traçabilité)
 * @param {number} opts.staleAfterMs garde-fou ultime (défaut 2 h)
 * @returns {{ok:true, entry, release, how}|{ok:false, reason, code, holder}}
 */
function acquire(opts = {}) {
  const file = opts.lockFile;
  if (!file) return { ok: false, reason: 'acquire: lockFile obligatoire', code: 'CONFIG' };
  const label = opts.label || '';
  const staleAfter = Number(opts.staleAfterMs) > 0 ? Number(opts.staleAfterMs) : STALE_AFTER_MS_DEFAULT;

  const raw = readLockRaw(file);

  if (raw.state === 'missing') {
    const entry = newEntry(label);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify(entry, null, 2)}\n`, { flag: 'wx', encoding: 'utf8' });
    } catch (e) {
      if (e.code === 'EEXIST') return acquireContended(file);
      return { ok: false, reason: `verrou non acquis (FS: ${e.message})`, code: 'LOCKED' };
    }
    return claimVerified(file, entry, 'créé (atomique)');
  }

  if (raw.state === 'corrupt' || raw.state === 'unreadable') {
    // Fail-closed : on ne devine jamais, le fichier est préservé pour diagnostic.
    return {
      ok: false,
      reason: `verrou ${raw.state} (${file}) — refus fail-closed, intervention requise : inspecter puis supprimer le fichier. Détail : ${raw.error || ''}`.slice(0, 300),
      code: raw.state === 'corrupt' ? 'CORRUPT' : 'UNREADABLE',
    };
  }

  const existing = raw.lock;
  const ha = holderAlive(existing);
  const age = existing && existing.startedAt ? Date.now() - new Date(existing.startedAt).getTime() : Infinity;
  if (ha.alive && age < staleAfter) {
    return {
      ok: false,
      reason: `verrou détenu par PID ${existing.pid} depuis ${existing.startedAt} (âge ${(age / 60000).toFixed(0)} min, ${ha.reason})`,
      holder: existing,
      code: 'LOCKED',
    };
  }
  if (ha.alive) {
    // Fenêtre dépassée MAIS pid vivant → jamais de préemption (fail-closed).
    return {
      ok: false,
      reason: `verrou tenu par PID vivant ${existing.pid} au-delà de la fenêtre (${(age / 60000).toFixed(0)} min) — refus fail-closed, ne jamais préempter un processus vivant`,
      holder: existing,
      code: 'LOCKED',
    };
  }
  // Stale sûr (pid mort ou recyclé) → reprise AVEC preuve conservée.
  return takeover(file, existing, `reprise stale (${ha.reason})`, label);
}

/** Reprise d'un verrou poussiéreux : backup horodaté PUIS remplacement vérifié. */
function takeover(file, existing, why, label) {
  const entry = newEntry(label);
  try {
    const bak = `${file}.stale-${nowIso().replace(/[:.]/g, '').slice(0, 15)}.json`;
    fs.mkdirSync(path.dirname(bak), { recursive: true });
    fs.writeFileSync(bak, `${JSON.stringify({ takenAt: nowIso(), takenBy: process.pid, why, previous: existing }, null, 2)}\n`, 'utf8');
  } catch (_) {}
  // Relecture anti-course : si le verrou a changé, un concurrent a gagné.
  const cur = readLock(file);
  if (cur && (cur.pid !== (existing && existing.pid) || cur.token !== (existing && existing.token))) {
    return { ok: false, reason: 'reprise avortée — le verrou a changé pendant la vérification (concurrent actif), refus', holder: cur, code: 'LOCKED' };
  }
  try { writeJsonAtomic(file, entry); }
  catch (e) { return { ok: false, reason: `reprise échouée (FS: ${e.message})`, code: 'LOCKED' }; }
  return claimVerified(file, entry, why);
}

/** Rafraîchit `heartbeatAt` — réservé au détenteur (prouve « encore utilisé »). */
function heartbeat(file) {
  if (!isOwner(file)) return { ok: false, reason: 'non-détenteur — heartbeat refusé' };
  const cur = readLock(file);
  if (!cur) return { ok: false, reason: 'verrou disparu' };
  cur.heartbeatAt = nowIso();
  try {
    writeJsonAtomic(file, cur);
    owned.set(file, cur);
    return { ok: true, heartbeatAt: cur.heartbeatAt };
  } catch (e) { return { ok: false, reason: e.message }; }
}

function releaseLock(file) {
  const mine = owned.get(file);
  if (!mine) return false;
  const cur = readLock(file);
  if (cur && cur.pid === mine.pid && cur.token === mine.token) {
    try { fs.unlinkSync(file); } catch (_) {}
    owned.delete(file);
    return true;
  }
  owned.delete(file);
  return false;
}

function release(file) { return releaseLock(file); }

function status(file) {
  const raw = readLockRaw(file);
  if (raw.state === 'missing') return { locked: false, file };
  if (raw.state !== 'ok') return { locked: false, file, state: raw.state, error: raw.error };
  const l = raw.lock;
  const ha = holderAlive(l);
  const now = Date.now();
  return {
    locked: ha.alive,
    file,
    lock: l,
    holderReason: ha.reason,
    ageMs: l.startedAt ? now - new Date(l.startedAt).getTime() : null,
    heartbeatAgeMs: l.heartbeatAt ? now - new Date(l.heartbeatAt).getTime() : null,
    heartbeatFresh: l.heartbeatAt ? (now - new Date(l.heartbeatAt).getTime()) < HEARTBEAT_FRESH_MS_DEFAULT : false,
    ownedBySelf: isOwner(file),
  };
}

module.exports = {
  acquire, release, heartbeat, status,
  pidAlive, processStartTime, holderAlive, readLock,
  STALE_AFTER_MS_DEFAULT,
};