#!/usr/bin/env node
/**
 * journal.cjs — transmission standardisée de l'état Factory V3.
 *
 * Un orchestrateur qui ne laisse aucune trace exploitable après un crash est
 * inutilisable : personne ne sait ce qui était en cours, ni où ça s'est arrêté.
 * Trois artefacts, tous durables et lisibles par un humain :
 *
 *   1. `journal.jsonl` — une ligne JSON par événement (append-only, borné) :
 *      l'historique complet, jamais réécrit ;
 *   2. `missions` (dans `status.json`) — l'état courant de chaque mission, avec
 *      le MÊME vocabulaire de cycle de vie que `scripts/autopilot/lib/
 *      mission-lifecycle.cjs` (`queued → started → heartbeat → completed`,
 *      `blocked`, `failed`, `retrying`) : deux orchestrateurs du dépôt parlent
 *      donc la même langue ;
 *   3. `status.json` — instantané lisible par le fondateur (runner, verrous,
 *      heartbeat, compteurs) : la « supervision ».
 *
 * Aucune valeur n'est inventée ici : `verdict` et `reason` viennent de
 * l'appelant, qui doit avoir une preuve réelle.
 */

'use strict';

const { nowIso, readJson, writeJsonAtomic, appendLine } = require('./atomic.cjs');

/** Vocabulaire de cycle de vie (aligné sur autopilot/mission-lifecycle.cjs). */
const MISSION_STATES = ['queued', 'started', 'heartbeat', 'completed', 'blocked', 'failed', 'retrying', 'waiting_quota'];

/**
 * Vocabulaire des verdicts de mission (imposé, et désormais APPLIQUÉ).
 *
 * Défaut trouvé en revue indépendante : ce tableau était déclaratif. Il contenait
 * `NOT_IMPLEMENTED` qu'AUCUN site de production n'écrivait (grep sur tout
 * `factory-v3` : seule la déclaration et une assertion de test le mentionnaient),
 * et il n'était lu nulle part — donc rien ne l'imposait. Un test affirmait ainsi
 * couvrir un état inatteignable : une garantie décorative.
 *
 * Corrections :
 *   1. les entrées mortes sont retirées — ce tableau est EXACTEMENT l'ensemble
 *      des verdicts que `run.cjs` écrit (`VERIFIED`, `BLOCKED`, `FAILED`,
 *      `PARKED`). `RUNNING` en a aussi été retiré : il n'est jamais un verdict de
 *      mission mais un état de cycle de vie (`MISSION_STATES` le couvre déjà) ;
 *   2. `upsertMission()` rejette maintenant en fail-closed une valeur hors
 *      vocabulaire (`throw`), donc la contrainte est réelle et non déclarée.
 * `tests/resilience.test.cjs` §9 confronte ce tableau aux verdicts réellement
 * écrits dans l'orchestrateur (égalité, pas inclusion).
 */
const VERDICTS = ['VERIFIED', 'BLOCKED', 'FAILED', 'PARKED'];

const HISTORY_MAX = 300;

/** Refuse une valeur hors vocabulaire (fail-closed : jamais d'état libre). */
function assertInVocabulary(value, vocabulary, kind, jobId) {
  if (value === undefined || value === null) return value;
  if (vocabulary.includes(value)) return value;
  throw new Error(
    `[factory-v3] ${kind} hors vocabulaire « ${value} » (mission ${jobId || '?'}) — ` +
    `attendu : ${vocabulary.join(' | ')}`,
  );
}

function record(journalFile, entry = {}) {
  const line = JSON.stringify({ at: nowIso(), ...entry });
  try { appendLine(journalFile, line); } catch (_) {}
  return entry;
}

function loadStatus(statusFile) {
  const s = readJson(statusFile, null);
  if (!s || typeof s !== 'object') return { missions: {}, updatedAt: null };
  if (!s.missions || typeof s.missions !== 'object') s.missions = {};
  return s;
}

function saveStatus(statusFile, status) {
  status.updatedAt = nowIso();
  writeJsonAtomic(statusFile, status);
  return status;
}

/** Crée / met à jour une mission dans l'état durable (sans écraser le reste). */
function upsertMission(statusFile, mission = {}) {
  const status = loadStatus(statusFile);
  const jobId = String(mission.jobId || '');
  if (!jobId) return null;
  // Vocabulaire APPLIQUÉ : un verdict ou un état inconnu est une erreur, pas une
  // valeur silencieusement stockée. Sans ce garde-fou, `status.json` pouvait
  // accumuler des états que personne ne sait lire.
  assertInVocabulary(mission.verdict, VERDICTS, 'verdict', jobId);
  assertInVocabulary(mission.state, MISSION_STATES, 'état de mission', jobId);
  const prev = status.missions[jobId] || {};
  status.missions[jobId] = {
    ...prev,
    ...mission,
    jobId,
    state: mission.state || prev.state || 'queued',
    verdict: mission.verdict !== undefined ? mission.verdict : (prev.verdict || null),
    updatedAt: nowIso(),
  };
  pruneMissions(status);
  saveStatus(statusFile, status);
  return status.missions[jobId];
}

function patchMission(statusFile, jobId, fields = {}) {
  return upsertMission(statusFile, { ...fields, jobId });
}

/** Bornage : les missions terminales les plus anciennes partent. */
function pruneMissions(status) {
  const keys = Object.keys(status.missions);
  if (keys.length <= HISTORY_MAX) return;
  const terminal = keys
    .filter(k => ['completed', 'failed', 'blocked'].includes(status.missions[k].state))
    .sort((a, b) => String(status.missions[a].updatedAt || '').localeCompare(String(status.missions[b].updatedAt || '')));
  let toRemove = keys.length - HISTORY_MAX;
  for (const k of terminal) {
    if (toRemove <= 0) break;
    delete status.missions[k];
    toRemove -= 1;
  }
}

function loadMissions(statusFile) { return loadStatus(statusFile).missions; }
function findMission(statusFile, jobId) { return loadMissions(statusFile)[String(jobId)] || null; }

/** Instantané de supervision (ce que le fondateur lit avec `--status`). */
function writeSnapshot(statusFile, snapshot = {}) {
  const status = loadStatus(statusFile);
  status.runner = { ...(status.runner || {}), ...snapshot, updatedAt: nowIso() };
  saveStatus(statusFile, status);
  return status;
}

module.exports = {
  MISSION_STATES, VERDICTS,
  record, upsertMission, patchMission, loadMissions, findMission, writeSnapshot,
};