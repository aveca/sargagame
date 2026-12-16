#!/usr/bin/env node
/**
 * session-registry.cjs — Registre persistant des sessions OpenCode par mission.
 *
 * Garantit le SINGLE-FLIGHT : une seule session active par mission (clé =
 * repository + task_id + job_id). Avant toute création de session, le registre
 * est consulté ; si une session valide existe déjà, elle est réutilisée.
 *
 * Persiste dans state/sessions.json pour survivre aux crashes du runner.
 * Fournit aussi les compteurs d'observabilité requis par la mission P0.
 *
 * États de session : created | active | completed | failed | orphaned
 */

'use strict';

const fs = require('fs');
const path = require('path');

const STATE_DIR = path.join(__dirname, 'state');
const SESSIONS_FILE = path.join(STATE_DIR, 'sessions.json');

// Une session sans heartbeat depuis plus de ce délai (min) est considérée orpheline.
const SESSION_TTL_MIN = 30;
// Nombre maximal de tentatives de création/reprise de session par mission.
const MAX_SESSION_ATTEMPTS = 3;

function loadJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function saveJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

/**
 * Construire la clé d'unicité d'une mission : repository + task_id + job_id.
 */
function sessionKey(repository, taskId, jobId) {
  return `${repository || 'unknown'}::${taskId || 'unknown'}::${jobId || 'unknown'}`;
}

/**
 * Vérifier si une session est encore valide (reprenable).
 * - statut pas terminal (completed/failed/orphaned)
 * • heartbeat récent (< SESSION_TTL_MIN)
 * • propriétaire (PID) encore vivant
 */
function isSessionValid(session) {
  if (!session) return false;
  const terminal = ['completed', 'failed', 'orphaned'];
  if (terminal.includes(session.status)) return false;

  const lastActivity = new Date(session.last_activity || session.created_at || 0).getTime();
  const ageMin = (Date.now() - lastActivity) / 60000;
  if (ageMin > SESSION_TTL_MIN) return false; // heartbeat expiré

  if (session.pid && !pidAlive(session.pid)) return false; // propriétaire mort

  return true;
}

class SessionRegistry {
  constructor(options = {}) {
    const stateDir = options.stateDir || STATE_DIR;
    this.SESSIONS_FILE = path.join(stateDir, 'sessions.json');
    fs.mkdirSync(stateDir, { recursive: true });
    this.sessions = loadJSON(this.SESSIONS_FILE, {});
    this.counters = loadJSON(this.SESSIONS_FILE + '.counters', {
      sessions_created_total: 0,
      sessions_reused_total: 0,
      duplicate_session_prevented_total: 0,
      orphan_sessions_total: 0,
      recovery_attempts_total: 0,
      recovery_failures_total: 0,
    });
  }

  save() {
    saveJSON(this.SESSIONS_FILE, this.sessions);
    saveJSON(this.SESSIONS_FILE + '.counters', this.counters);
  }

  /**
   * Chercher une session existante et valide pour une mission.
   * Retourne { session, reused: true } si trouvée et valide, sinon { session: null, reused: false }.
   */
  findExistingSession(repository, taskId, jobId) {
    const key = sessionKey(repository, taskId, jobId);
    const s = this.sessions[key];
    if (s && isSessionValid(s)) {
      return { session: s, reused: true };
    }
    return { session: null, reused: false };
  }

  /**
   * Enregistrer (créer ou réutiliser) une session pour une mission.
   * Retourne { session, reused }.
   * Si une session valide existe déjà, elle est réutilisée (pas de doublon).
   */
  registerSession({ repository, taskId, jobId, sessionId, worktree, pid, status = 'created' }) {
    const key = sessionKey(repository, taskId, jobId);
    const existing = this.sessions[key];

    if (existing && isSessionValid(existing)) {
      // Réutiliser la session existante : maj heartbeat + compteurs.
      existing.last_activity = new Date().toISOString();
      existing.status = status || existing.status;
      existing.attempt_count = (existing.attempt_count || 0) + 1;
      this.counters.sessions_reused_total += 1;
      this.counters.duplicate_session_prevented_total += 1;
      this.save();
      return { session: existing, reused: true };
    }

    // Créer une nouvelle session.
    const session = {
      session_id: sessionId,
      repository: repository || 'unknown',
      task_id: taskId || 'unknown',
      job_id: jobId || 'unknown',
      worktree: worktree || '',
      pid: pid || null,
      status: status || 'created',
      created_at: new Date().toISOString(),
      last_activity: new Date().toISOString(),
      attempt_count: 1,
    };
    this.sessions[key] = session;
    this.counters.sessions_created_total += 1;
    this.save();
    return { session, reused: false };
  }

  /**
   * Mettre à jour le heartbeat d'une session (identifiée par session_id).
   */
  updateHeartbeat(sessionId) {
    for (const key of Object.keys(this.sessions)) {
      if (this.sessions[key].session_id === sessionId) {
        this.sessions[key].last_activity = new Date().toISOString();
        this.sessions[key].status = 'active';
        this.save();
        return true;
      }
    }
    return false;
  }

  /**
   * Clôturer une session (identifiée par session_id) avec un statut terminal.
   */
  closeSession(sessionId, status) {
    for (const key of Object.keys(this.sessions)) {
      if (this.sessions[key].session_id === sessionId) {
        this.sessions[key].status = status;
        this.sessions[key].last_activity = new Date().toISOString();
        this.save();
        return true;
      }
    }
    return false;
  }

  /**
   * Marquer comme orphelines les sessions dont le propriétaire est mort ou le
   * heartbeat expiré, sans les supprimer (conservation pour audit).
   */
  cleanupOrphans() {
    let cleaned = 0;
    const now = Date.now();
    for (const key of Object.keys(this.sessions)) {
      const s = this.sessions[key];
      if (s.status === 'completed' || s.status === 'failed' || s.status === 'orphaned') continue;

      const lastActivity = new Date(s.last_activity || s.created_at || 0).getTime();
      const ageMin = (now - lastActivity) / 60000;
      const pidDead = s.pid && !pidAlive(s.pid);

      if (ageMin > SESSION_TTL_MIN || pidDead) {
        s.status = 'orphaned';
        s.last_activity = new Date().toISOString();
        this.counters.orphan_sessions_total += 1;
        cleaned += 1;
      }
    }
    if (cleaned > 0) this.save();
    return cleaned;
  }

  /**
   * Incrémenter un compteur d'observabilité.
   */
  incrementCounter(name, val = 1) {
    this.counters[name] = (this.counters[name] || 0) + 1;
    this.save();
  }

  /**
   * Rapport d'observabilité : état des sessions + compteurs.
   * Permet de vérifier qu'une mission ne produit pas une succession infinie de sessions.
   */
  getReport() {
    const sessions = Object.values(this.sessions);
    return {
      generated_at: new Date().toISOString(),
      session_ttl_min: SESSION_TTL_MIN,
      max_session_attempts: MAX_SESSION_ATTEMPTS,
      total_sessions: sessions.length,
      active_sessions: sessions.filter(s => s.status === 'created' || s.status === 'active').length,
      completed_sessions: sessions.filter(s => s.status === 'completed').length,
      failed_sessions: sessions.filter(s => s.status === 'failed').length,
      orphaned_sessions: sessions.filter(s => s.status === 'orphaned').length,
      sessions_by_mission: sessions.map(s => ({
        key: sessionKey(s.repository, s.task_id, s.job_id),
        session_id: s.session_id,
        status: s.status,
        created_at: s.created_at,
        last_activity: s.last_activity,
        attempt_count: s.attempt_count,
        pid: s.pid,
        worktree: s.worktree,
      })),
      counters: { ...this.counters },
    };
  }
}

module.exports = { SessionRegistry, sessionKey, isSessionValid, SESSION_TTL_MIN, MAX_SESSION_ATTEMPTS };
