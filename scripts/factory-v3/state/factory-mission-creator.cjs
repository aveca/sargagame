#!/usr/bin/env node
/**
 * factory-mission-creator.cjs — Créateur de missions Factory V3.
 *
 * Rôle : alimenter la file avec UNE mission réelle à la fois, tirée du backlog
 * (.ai/tasks.md), isolée dans son propre worktree Git. Jamais d'inflation :
 *  - si une mission est déjà en attente/en cours, il ne crée rien ;
 *  - une tâche du backlog n'est créée qu'une fois (registre persistant) ;
 *  - les tâches touchant prix/paiement/checkout/secrets sont ignorées.
 *
 * Usage :
 *   node scripts/factory-v3/state/factory-mission-creator.cjs --dry-run
 *   node scripts/factory-v3/state/factory-mission-creator.cjs
 *
 * Prérequis : exécuté depuis la racine du dépôt sargagame (ou SARGAGAME_ROOT).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const STATE_DIR = path.resolve(__dirname);
const REPO_ROOT = process.env.SARGAGAME_ROOT || path.resolve(STATE_DIR, '..', '..', '..');
const QUEUE_FILE = path.join(STATE_DIR, 'queue.json');
const CREATED_FILE = path.join(STATE_DIR, 'created-missions.json');
// Chemin COURT obligatoire : les noms de fichiers du dépôt (captures de plages)
// dépassent MAX_PATH quand on ajoute un chemin de worktree long sous le repo.
const WORKTREES_DIR = process.env.FACTORY_V3_WORKTREES_DIR || path.join(require('os').homedir(), '.factory-worktrees');
const TASKS_FILE = path.join(REPO_ROOT, '.ai', 'tasks.md');

const MAX_PENDING = Number(process.env.FACTORY_V3_MAX_PENDING) || 2; // borne anti-inflation
const DRY_RUN = process.argv.includes('--dry-run');

const queueLib = require(path.join(STATE_DIR, '..', 'lib', 'queue.cjs'));

function sh(cmd, cwd, timeoutMs) {
  const r = spawnSync(cmd, { cwd: cwd || REPO_ROOT, shell: true, encoding: 'utf8', windowsHide: true, timeout: timeoutMs || 120000 });
  return { ok: r.status === 0, out: String(r.stdout || ''), err: String(r.stderr || '') };
}

function readJson(file, def) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return def; }
}

// ── 1. Anti-inflation : une mission active bloque toute création ─────────────
const queue = queueLib.loadFile(QUEUE_FILE);
const active = queue.jobs.filter(j => ['pending', 'started'].includes(j.status || 'pending'));
if (active.length >= MAX_PENDING) {
  console.log(`[creator] ${active.length} mission(s) déjà active(s) (max ${MAX_PENDING}) — rien à créer.`);
  process.exit(0);
}

// ── 2. Lire le backlog et choisir la première tâche P0/P1 non faite ──────────
let tasksMd = '';
try { tasksMd = fs.readFileSync(TASKS_FILE, 'utf8'); }
catch (e) {
  console.log(`[creator] backlog introuvable (${TASKS_FILE}) — rien à créer.`);
  process.exit(0);
}

const FORBIDDEN = /(paiement|payment|checkout|prix|price|mollie|stripe|webhook|secret|\.env)/i;
const created = readJson(CREATED_FILE, {});
const candidates = [];
for (const line of tasksMd.split('\n')) {
  const m = line.match(/^- \[ \] (P[0-3]) - \*\*(.+?)\*\*/);
  if (!m) continue;
  const [, priority, title] = m;
  if (FORBIDDEN.test(title)) continue;
  if (created[title]) continue;
  candidates.push({ priority, title, line: line.trim() });
}
candidates.sort((a, b) => a.priority.localeCompare(b.priority));

if (!candidates.length) {
  console.log('[creator] aucune tâche P0/P1 nouvelle et autorisée dans le backlog — rien à créer.');
  process.exit(0);
}

const chosen = candidates[0];
console.log(`[creator] mission choisie : ${chosen.priority} - ${chosen.title}`);
console.log(`[creator] source : ${chosen.line.slice(0, 160)}`);

const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const slug = chosen.title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const branch = `agent/growth/${slug}-${stamp}`;
const worktree = path.join(WORKTREES_DIR, `mission-${slug}-${stamp}`);
const jobId = `job-growth-${slug}-${stamp}`;

if (DRY_RUN) {
  console.log(`[creator] DRY RUN — serait créé : branch=${branch} worktree=${worktree} jobId=${jobId}`);
  process.exit(0);
}

// ── 3. Worktree dédié depuis origin/main (isolation par mission) ─────────────
sh('git fetch --prune origin');
const base = sh('git rev-parse --verify origin/main').ok ? 'origin/main' : 'HEAD';
fs.mkdirSync(WORKTREES_DIR, { recursive: true });
const add = sh(`git worktree add -b "${branch}" "${worktree}" ${base}`, REPO_ROOT, 10 * 60 * 1000);
if (!add.ok) {
  console.error(`[creator] échec création worktree : ${(add.err || add.out).slice(0, 300)}`);
  process.exit(1);
}
console.log(`[creator] worktree créé : ${worktree} (branche ${branch}, base ${base})`);

// ── 4. Enfiler LA mission (une seule) ────────────────────────────────────────
const task = `${chosen.priority} - ${chosen.title} (source .ai/tasks.md). Implemente reellement la tache dans ce worktree isole, adapte/ecris les tests, execute la suite, corrige jusqu'a vert, puis commit conventionnel. Livrable : commit + fichiers modifies + resultat des tests.`;
const enq = queueLib.enqueue({
  jobId, repo: 'sargagame', branch, task, maxAttempts: 3, severity: chosen.priority === 'P0' ? 3 : 2,
  worktree,
}, QUEUE_FILE);

if (!enq.created) {
  console.log(`[creator] mission déjà présente (${enq.job.jobId}) — aucun doublon.`);
  sh(`git worktree remove --force "${worktree}"`);
  process.exit(0);
}

created[chosen.title] = { jobId, branch, worktree, at: new Date().toISOString(), priority: chosen.priority };
fs.writeFileSync(CREATED_FILE, JSON.stringify(created, null, 2));
console.log(`[creator] mission enfilée : ${jobId} → ${branch}`);
