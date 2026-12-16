#!/usr/bin/env node
/**
 * queue.cjs — file DURABLE des missions Factory V3.
 *
 * Objectifs (exigences mission) : file durable, verrouillage des missions,
 * absence de doubles exécutions, reprise après crash.
 *
 * Règles :
 *   - une mission ajoutée deux fois (même repo/branche/tâche) n'est PAS
 *     dupliquée : la file est idempotente par `dedupeKey` ;
 *   - `claim()` est la SEULE façon de démarrer une mission : il la marque
 *     `started` avec le pid + un token, de façon atomique (lecture → écriture
 *     atomique). Deux processus ne peuvent donc pas obtenir la même mission ;
 *   - une mission `started` dont le processus est mort ou dont le heartbeat a
 *     expiré redevient prenable (`resumed`, attempts + 1) : c'est la reprise
 *     après crash. `attempts >= maxAttempts` ⇒ plus jamais prenable ;
 *   - une mission remise en file après un arrêt (`PARKED` → `pending`) consomme
 *     AUSSI une tentative : sinon aucun arrêt répété ne serait jamais borné ;
 *   - une mission terminale (`completed` / `blocked` / `failed`) n'est JAMAIS
 *     relancée : pas de boucle infinie, pas de seconde exécution ;
 *   - l'historique est borné (les missions terminées les plus vieilles partent).
 */

'use strict';

const { nowIso, readJson, writeJsonAtomic } = require('./atomic.cjs');
const { pidAlive } = require('./lock.cjs');

const HISTORY_MAX = 200;
const TERMINAL = ['completed', 'blocked', 'failed'];

function loadFile(queueFile) {
  const q = readJson(queueFile, null);
  if (!q || typeof q !== 'object' || !Array.isArray(q.jobs)) return { jobs: [] };
  return q;
}

function saveFile(q, queueFile) {
  prune(q);
  q.updatedAt = nowIso();
  writeJsonAtomic(queueFile, q);
  return q;
}

/** Bornage : seules les missions terminées sont élaguées (jamais une mission vivante). */
function prune(q) {
  if (q.jobs.length <= HISTORY_MAX) return;
  const terminal = q.jobs
    .filter(j => TERMINAL.includes(j.status))
    .sort((a, b) => String(a.updatedAt || '').localeCompare(String(b.updatedAt || '')));
  let toRemove = q.jobs.length - HISTORY_MAX;
  for (const j of terminal) {
    if (toRemove <= 0) break;
    q.jobs = q.jobs.filter(x => x !== j);
    toRemove -= 1;
  }
}

function dedupeKey(job) {
  return `${job.repo || '?'}|${job.branch || 'main'}|${job.task || '?'}`;
}

/** Identifiant unique GARANTI dans cette file (jamais deux fois le même). */
function newJobId(seed, queueFile) {
  const q = queueFile ? loadFile(queueFile) : { jobs: [] };
  const used = new Set(q.jobs.map(j => j.jobId));
  for (let attempt = 0; attempt < 50; attempt++) {
    const rnd = Math.random().toString(36).slice(2, 8);
    const id = `job-${Date.now()}-${rnd}${seed ? `-${seed}` : ''}`;
    if (!used.has(id)) return id;
  }
  return `job-${Date.now()}-${process.pid}-${used.size}${seed ? `-${seed}` : ''}`;
}

/** Normalise une mission envoyée par l'appelant. */
function normalize(job = {}, queueFile) {
  const repo = String(job.repo || 'sargagame');
  const branch = String(job.branch || 'main');
  const task = String(job.task || 'general');
  return {
    jobId: job.jobId ? String(job.jobId) : newJobId(repo, queueFile),
    repo,
    branch,
    task,
    severity: Number(job.severity) > 0 ? Number(job.severity) : 1,
    maxAttempts: Number(job.maxAttempts) > 0 ? Number(job.maxAttempts) : 3,
    status: 'pending',
    attempts: 0,
    dedupeKey: dedupeKey({ repo, branch, task }),
  };
}

/**
 * Ajoute une mission. Retourne `{job, created}` : si une mission est déjà
 * présente, elle est RENVOYÉE telle quelle (`created: false`) — aucun doublon
 * n'entre dans la file, sous aucune de ses deux identités :
 *
 *   - même `jobId` : un identifiant de mission est DÉFINITIF. Réutiliser un
 *     jobId déjà dans la file (même terminal) ne peut PAS créer une seconde
 *     ligne, sinon deux missions porteraient le même identifiant et la preuve
 *     `/evidence/<jobId>.json` deviendrait ambiguë (défaut constaté : deux
 *     entrées pour `job-dup`, l'une écrasant la preuve de l'autre) ;
 *   - même `dedupeKey` non terminal : une mission en cours ou en attente n'est
 *     pas remise en file.
 *
 * Une mission TERMINALE de même `dedupeKey` PEUT être re-demandée : c'est une
 * nouvelle exécution, avec un nouvel identifiant (jamais le même).
 */
function enqueue(job, queueFile) {
  const q = loadFile(queueFile);
  const wanted = normalize(job, queueFile);
  const byId = q.jobs.find(j => j.jobId === wanted.jobId);
  if (byId) {
    return { job: byId, created: false, reason: `identifiant ${wanted.jobId} déjà utilisé dans la file`, queue: q };
  }
  const existing = q.jobs.find(j => j.dedupeKey === wanted.dedupeKey && !TERMINAL.includes(j.status));
  if (existing) {
    return { job: existing, created: false, reason: 'mission identique déjà en file', queue: q };
  }

  const entry = {
    ...wanted,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    lastHeartbeatAt: null,
    pid: null,
    token: null,
    resumedFrom: null,
    reason: null,
  };
  q.jobs.push(entry);
  saveFile(q, queueFile);
  return { job: entry, created: true, queue: q };
}

function find(jobId, queueFile) {
  const q = loadFile(queueFile);
  return q.jobs.find(j => j.jobId === String(jobId)) || null;
}

/**
 * Prend la prochaine mission exécutable.
 * @param {object} opts
 * @param {string} opts.queueFile
 * @param {number} opts.pid
 * @param {string} [opts.jobId]  force une mission précise
 * @param {number} [opts.staleAfterMs] heartbeat expiré ⇒ mission abandonnée
 * @returns {{job}|{blocked:{reason,code}}|null} null = rien à faire
 */
function claim(opts = {}) {
  const queueFile = opts.queueFile;
  const pid = Number(opts.pid) || process.pid;
  const staleAfterMs = Number(opts.staleAfterMs) > 0 ? Number(opts.staleAfterMs) : 10 * 60 * 1000;
  const q = loadFile(queueFile);
  const now = Date.now();

  const candidates = q.jobs.filter(j => {
    if (opts.jobId) return j.jobId === String(opts.jobId);
    if (TERMINAL.includes(j.status)) return false;
    // Quota modèle atteint : la mission attend sans être consommée.
    if (j.quotaBackoffUntil && Date.parse(j.quotaBackoffUntil) > now) return false;
    if (j.status !== 'pending') {
      // Mission en cours : prenable UNIQUEMENT si son porteur est mort ou
      // muet (heartbeat expiré) — c'est la reprise après crash.
      const hb = j.lastHeartbeatAt ? Date.parse(j.lastHeartbeatAt) : 0;
      const expired = !hb || (now - hb) > staleAfterMs;
      const dead = j.pid ? !pidAlive(j.pid) : false;
      if (!(expired || dead)) return false;
      if ((j.attempts || 0) >= (j.maxAttempts || 3)) return false;
    } else if ((j.attempts || 0) >= (j.maxAttempts || 3)) {
      // Mission DÉJÀ EXÉCUTÉE puis remise en file (arrêt → PARKED → `pending`).
      // Sans cette borne, `attempts` ne compterait que les reprises : un arrêt
      // répété ferait réexécuter la mission à l'infini, `maxAttempts` ne
      // bornant plus rien (défaut mesuré : 8 reprises, `attempts` bloqué à 0).
      return false;
    }
    return true;
  });

  if (!candidates.length) return null;
  candidates.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const job = candidates[0];

  const resuming = job.status === 'started';
  // Le pid du porteur PRÉCÉDENT est capturé avant écrasement : c'est la trace
  // du processus qui est mort. L'ancien code lisait `job.resumedFromPid`, champ
  // que rien n'écrit — donc `resumedFrom.previousPid` valait toujours `null` et
  // le journal ne pouvait plus dire QUI s'était arrêté (défaut de traçabilité :
  // la file et le journal racontaient chacun une moitié de l'histoire).
  const previousPid = resuming ? (job.pid || null) : null;
  job.status = 'started';
  job.pid = pid;
  job.token = `${pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  job.lastHeartbeatAt = nowIso();
  job.updatedAt = nowIso();
  job.attempts = (job.attempts || 0) + (resuming ? 1 : 0);
  if (resuming && !job.resumedFrom) job.resumedFrom = { at: job.updatedAt, previousPid };

  saveFile(q, queueFile);
  return { job, resumed: resuming };
}

/** Heartbeat de mission : prouve qu'elle avance (sinon elle sera reprise). */
function beat(jobId, queueFile) {
  const q = loadFile(queueFile);
  const job = q.jobs.find(j => j.jobId === String(jobId));
  if (!job) return false;
  job.lastHeartbeatAt = nowIso();
  job.updatedAt = nowIso();
  saveFile(q, queueFile);
  return true;
}

function patch(jobId, fields, queueFile) {
  const q = loadFile(queueFile);
  const job = q.jobs.find(j => j.jobId === String(jobId));
  if (!job) return null;
  Object.assign(job, fields, { updatedAt: nowIso() });
  saveFile(q, queueFile);
  return job;
}

function complete(jobId, result, queueFile) {
  return patch(jobId, { status: 'completed', result: result || null, reason: null }, queueFile);
}

function fail(jobId, code, reason, queueFile) {
  return patch(jobId, { status: 'failed', reason: `${code || 'FAILED'}: ${reason || 'inconnu'}` }, queueFile);
}

function block(jobId, code, reason, queueFile) {
  return patch(jobId, { status: 'blocked', reason: `${code || 'BLOCKED'}: ${reason || 'inconnu'}` }, queueFile);
}

function stats(queueFile) {
  const q = loadFile(queueFile);
  const by = {};
  for (const j of q.jobs) by[j.status] = (by[j.status] || 0) + 1;
  return { total: q.jobs.length, byStatus: by, updatedAt: q.updatedAt || null };
}

/**
 * Retry : remet une mission `blocked` (ou `failed`) en `pending` si
 * `attempts < maxAttempts`. Permet de reprendre un job après un blocage
 * (ex. agent interrompu par inactivité) sans recréer la session ni perdre
 * le travail déjà effectué dans le worktree.
 * Retourne {job} si remis en file, ou {blocked:{reason,code}} si non éligible.
 */
function retry(jobId, queueFile) {
  const q = loadFile(queueFile);
  const job = q.jobs.find(j => j.jobId === String(jobId));
  if (!job) return { blocked: { reason: 'job introuvable', code: 'JOB_NOT_FOUND' } };
  const status = job.status || 'pending';
  if (!TERMINAL.includes(status)) {
    return { blocked: { reason: `mission non terminale (« ${status} »)`, code: 'NOT_TERMINAL' } };
  }
  // Une mission COMPLETED a livré son résultat : elle n'est JAMAIS rejouée.
  // Seuls un blocage ou un échec sont repris (dans la limite des tentatives).
  if (status === 'completed') {
    return { blocked: { reason: 'mission déjà terminée (completed) — jamais rejouée', code: 'ALREADY_COMPLETED' } };
  }
  const attempts = Number(job.attempts || 0);
  const maxAttempts = Number(job.maxAttempts || 3);
  if (attempts >= maxAttempts) {
    return { blocked: { reason: `nombre de tentatives épuisé (${attempts}/${maxAttempts})`, code: 'MAX_ATTEMPTS' } };
  }
  // La reprise CONSOMME une tentative : sans cela, blocked → pending → blocked
  // → pending boucherait sans borne (attempts resterait à 0 et maxAttempts ne
  // protégerait plus). Même règle que la reprise après crash dans claim().
  job.status = 'pending';
  job.attempts = attempts + 1;
  job.reason = `reprise programmée (tentative ${attempts + 1}/${maxAttempts})`;
  job.updatedAt = nowIso();
  saveFile(q, queueFile);
  return { job };
}

function list(queueFile) {
  return loadFile(queueFile).jobs.slice().sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

module.exports = {
  HISTORY_MAX, TERMINAL, dedupeKey, newJobId, normalize,
  loadFile, saveFile, enqueue, find, claim, beat, patch, complete, fail, block, retry, stats, list,
};