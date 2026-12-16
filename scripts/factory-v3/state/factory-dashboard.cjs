#!/usr/bin/env node
/**
 * factory-dashboard.cjs — Tableau de bord Factory V3.
 *
 * Affiche l'état complet : sessions, jobs, heartbeat, modèles, worktrees,
 * preuves, et statut de chaque mission (CREATED / STARTED / RUNNING /
 * BLOCKED / COMPLETED / DELIVERED).
 *
 * Usage :
 *   node scripts/factory-v3/state/factory-dashboard.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const STATE_DIR = path.resolve(__dirname);
const QUEUE_FILE = path.join(STATE_DIR, 'queue.json');
const SESSIONS_FILE = path.join(STATE_DIR, 'sessions.json');
const HEARTBEAT_FILE = path.join(STATE_DIR, 'heartbeat.json');
const STATUS_FILE = path.join(STATE_DIR, 'status.json');
const EVIDENCE_DIR = path.join(STATE_DIR, 'evidence');
const JOURNAL_FILE = path.join(STATE_DIR, 'journal.jsonl');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}
function readText(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
}
function nowIso() { return new Date().toISOString(); }
function pad(n, w = 2) { return String(n).padStart(w, '0'); }
function fmtMs(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${h}h ${pad(m % 60)}m ${pad(s % 60)}s`;
}

function gitStat(worktree) {
  try {
    const out = execSync(`git -C "${worktree}" diff --stat`, { encoding: 'utf8', timeout: 10000 });
    const lines = out.trim().split('\n').filter(Boolean);
    const summary = lines[lines.length - 1] || '';
    const match = summary.match(/(\d+) files? changed/);
    const changed = match ? match[1] : '0';
    return { changed, details: lines.slice(0, -1).map(l => l.trim()) };
  } catch (_) { return { changed: '?', details: [] }; }
}

function statusEmoji(status) {
  const map = {
    CREATED: '○', STARTED: '●', RUNNING: '◐', BLOCKED: '⚠',
    COMPLETED: '✓', DELIVERED: '✔', FAILED: '✗', PARKED: '⏸', IDLE: '–',
  };
  return map[status] || '?';
}

function main() {
  const queue = readJson(QUEUE_FILE) || { jobs: [] };
  const sessions = readJson(SESSIONS_FILE) || { sessions: {} };
  const hb = readJson(HEARTBEAT_FILE);
  const status = readJson(STATUS_FILE);
  const journal = readText(JOURNAL_FILE).split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch (_) { return null; } }).filter(Boolean);

  console.log('╔════════════════════════════════════════════════════════════════════════════════╗');
  console.log('║                    FACTORY V3 — TABLEAU DE BORD 24/7                        ║');
  console.log('╠════════════════════════════════════════════════════════════════════════════════╣');
  console.log(`║  Généré : ${nowIso()}  ║`);
  console.log('╠════════════════════════════════════════════════════════════════════════════════╣');

  // ── RUNNER ──
  console.log('║  RUNNER                                                                ║');
  if (hb) {
    const alive = true; // simplifié
    const hbAge = hb.at ? Date.now() - Date.parse(hb.at) : Infinity;
    console.log(`║   PID: ${hb.pid || '—'}   Phase: ${hb.phase || '—'}   Heartbeat: ${hbAge < 60000 ? 'récent (' + Math.round(hbAge / 1000) + 's)' : 'ÂGÉ (' + fmtMs(hbAge) + ')'}`);
  } else {
    console.log('║   Aucun heartbeat — Factory V3 ne tourne pas');
  }
  console.log('╠════════════════════════════════════════════════════════════════════════════════╣');

  // ── SESSIONS ──
  console.log('║  SESSIONS                                                              ║');
  const sessList = Object.values(sessions.sessions || {});
  if (sessList.length === 0) console.log('║   Aucune session enregistrée');
  for (const s of sessList) {
    const wtStat = gitStat(s.worktree || '');
    console.log(`║   ${statusEmoji(s.status || 'CREATED')} ${s.sessionId}`);
    console.log(`║      Task: ${s.taskId || '—'}   Repo: ${s.repo || '—'}   Branch: ${s.branch || '—'}`);
    console.log(`║      Model: ${s.model || '—'} (${s.modelRole || '—'})   Status: ${s.status || 'CREATED'}   Attempts: ${s.attempts || 0}/${s.maxAttempts || 3}`);
    console.log(`║      Worktree: ${s.worktree || '—'}   Files changed: ${wtStat.changed}`);
  }
  console.log('╠════════════════════════════════════════════════════════════════════════════════╣');

  // ── JOBS ──
  console.log('║  JOBS (file durable)                                                   ║');
  if (queue.jobs.length === 0) console.log('║   Aucun job');
  for (const j of queue.jobs) {
    console.log(`║   ${statusEmoji(j.status)} ${j.jobId}`);
    console.log(`║      Repo: ${j.repo || '—'}   Branch: ${j.branch || '—'}`);
    console.log(`║      Status: ${j.status || '—'}   Attempts: ${j.attempts || 0}/${j.maxAttempts || 3}`);
    console.log(`║      Reason: ${(j.reason || '—').slice(0, 80)}`);
    console.log(`║      Session: ${j.sessionId || '—'}   Model: ${j.model || '—'}`);
  }
  console.log('╠════════════════════════════════════════════════════════════════════════════════╣');

  // ── EVIDENCES ──
  console.log('║  PREUVES (evidence)                                                    ║');
  const evidenceFiles = fs.existsSync(EVIDENCE_DIR) ? fs.readdirSync(EVIDENCE_DIR).filter(f => f.endsWith('.json')) : [];
  if (evidenceFiles.length === 0) console.log('║   Aucune preuve');
  for (const f of evidenceFiles.slice(-5)) {
    const ev = readJson(path.join(EVIDENCE_DIR, f));
    if (ev) {
      console.log(`║   ${f} → verdict=${ev.verdict || '—'} commit=${ev.commit ? ev.commit.slice(0, 8) : '—'} pr=${ev.pr || '—'} ci=${ev.ci || '—'}`);
    }
  }
  console.log('╠════════════════════════════════════════════════════════════════════════════════╣');

  // ── JOURNAL (derniers événements) ──
  console.log('║  JOURNAL (10 derniers événements)                                      ║');
  const recent = journal.slice(-10);
  for (const ev of recent) {
    if (!ev) continue;
    const t = ev.timestamp ? new Date(ev.timestamp).toLocaleTimeString() : '—';
    console.log(`║   [${t}] ${ev.event || '—'} ${ev.jobId || ''} ${ev.step || ''} ${ev.ok !== undefined ? (ev.ok ? '✓' : '✗') : ''}`);
  }
  console.log('╚════════════════════════════════════════════════════════════════════════════════╝');
}

main();
