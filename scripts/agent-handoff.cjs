#!/usr/bin/env node
/**
 * agent-handoff.cjs — Script de handoff automatisé entre agents
 * 
 * Usage:
 *   node scripts/agent-handoff.cjs                    # Mode interactif
 *   node scripts/agent-handoff.cjs --auto             # Mode auto (pick + claim, hors HUMAN_GATE)
 *   node scripts/agent-handoff.cjs --task TASK-P1-001 # Forcer une tâche
 *   node scripts/agent-handoff.cjs --complete         # Marquer tâche courante done
 *   node scripts/agent-handoff.cjs --status           # Afficher état actuel
 *   node scripts/agent-handoff.cjs --resume           # Checkpoint lecture seule : état + prochaine tâche indépendante (reprise après arrêt)
 *   node scripts/agent-handoff.cjs --next-json        # JSON {id,agent_type,priority} de la prochaine tâche non gatée (pour workflows)
 *   node scripts/agent-handoff.cjs --claim-only <id>  # Claim + commit seul, sans création de branche (pour workflows)
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const AI_DIR = '.ai';
const TASKS_FILE = path.join(AI_DIR, 'tasks.md');
const STATE_FILE = path.join(AI_DIR, 'current_state.md');
const CHANGELOG_FILE = path.join(AI_DIR, 'changelog.md');
const HANDOFF_TEMPLATE = path.join(AI_DIR, 'handoff-template.md');

const args = process.argv.slice(2);
const AUTO = args.includes('--auto');
const FORCE_TASK = args.find(a => a.startsWith('--task='))?.split('=')[1] || args[args.indexOf('--task') + 1];
const COMPLETE = args.includes('--complete');
const STATUS = args.includes('--status');
const RESUME = args.includes('--resume');
const NEXT_JSON = args.includes('--next-json');
const CLAIM_ONLY_IDX = args.indexOf('--claim-only');
const CLAIM_ONLY_ID = CLAIM_ONLY_IDX >= 0 ? args[CLAIM_ONLY_IDX + 1] : null;

function readFile(p) { return fs.readFileSync(p, 'utf-8'); }
function writeFile(p, c) { fs.writeFileSync(p, c, 'utf-8'); }
function run(cmd) { return execSync(cmd, { encoding: 'utf-8', stdio: 'pipe' }).trim(); }

function slugify(text, max = 48) {
  const slug = String(text || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/g, '');
  return slug || 'task';
}

// Une tâche est "gatée" (HUMAN_GATE) si son libellé exige une autorisation ou
// une décision fondatrice explicite. Ces tâches sont comptées mais JAMAIS
// auto-claimées : le superviseur passe à la prochaine tâche indépendante.
const GATED_RE = /BLOQUÉ|BLOQUE|autorisation fondateur|HUMAN_GATE|décision requise|decision requise/i;

function parseTasks(content) {
  const lines = content.split('\n');
  const tasks = [];
  let currentSection = '';
  const seenIds = new Set();

  const pushTask = (task) => {
    if (seenIds.has(task.id)) task.id = `${task.id}-${task.lineIndex}`;
    seenIds.add(task.id);
    tasks.push(task);
  };

  lines.forEach((rawLine, lineIndex) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line.startsWith('## ')) currentSection = line.slice(3).trim();

    // Format 1 (legacy) : liste avec checkbox - [ ] TASK-PX-XXX
    let match = line.match(/^-\s*\[([ x~])\]\s*(TASK-P\d-\d{3})\b(.*)/);
    if (match) {
      pushTask({
        status: match[1], id: match[2],
        priority: Number((match[2].match(/TASK-P(\d)-/) || [])[1] ?? 3),
        rest: match[3].trim(), section: currentSection, lineIndex, raw: line,
        gated: GATED_RE.test(line)
      });
      return;
    }

    // Format 2 (actuel tasks.md) : - [ ] P0 (tag) - **Titre** ... / - [ ] P1 - ...
    match = line.match(/^-\s*\[([ x~])\]\s*P([0-3])\b\s*(?:\((.*?)\))?\s*-?\s*(.*)$/);
    if (match) {
      const priority = Number(match[2]);
      const tag = (match[3] || '').trim();
      const rest = (match[4] || '').trim();
      const titleMatch = rest.match(/\*\*(.+?)\*\*/);
      const slugSource = tag || (titleMatch ? titleMatch[1] : rest);
      pushTask({
        status: match[1], id: `P${priority}-${slugify(slugSource)}`,
        priority, rest, section: currentSection, lineIndex, raw: line,
        gated: GATED_RE.test(line)
      });
      return;
    }

    // Format 3 : liste libre sans priorité explicite, traitée en P3.
    match = line.match(/^-\s*\[([ x~])\]\s+(.+)$/);
    if (match && !/^-\s*\[([ x~])\]\s*$/.test(line)) {
      pushTask({
        status: match[1], id: `P3-${slugify(match[2])}`,
        priority: 3, rest: match[2].trim(), section: currentSection, lineIndex, raw: line,
        gated: GATED_RE.test(line)
      });
    }
  });
  return tasks;
}

function findNextTask(tasks, { skipGated = false } = {}) {
  const pending = tasks.filter(t => t.status === ' ' && t.id && (!skipGated || !t.gated));
  if (!pending.length) return null;
  pending.sort((a, b) => (a.priority - b.priority) || (a.lineIndex - b.lineIndex));
  return pending[0];
}

function getAgentTypeForTask(taskId) {
  const content = readFile(TASKS_FILE);
  const lines = content.split('\n');
  for (const line of lines) {
    if (line.includes(taskId)) {
      const roleMatch = line.match(/Rôle\s*:\s*(\w+)_agent/);
      if (roleMatch) return roleMatch[1];
      const parenMatch = line.match(/\((\w+)_agent\)/);
      if (parenMatch) return parenMatch[1];
    }
  }
  const priority = taskId.split('-')[1]?.[0];
  if (priority === '0') return 'coding';
  return 'coding';
}

function claimTask(taskId, agentType) {
  const tasks = parseTasks(readFile(TASKS_FILE));
  const task = tasks.find(t => t.id === taskId);
  if (!task) {
    console.log(`❌ Task ${taskId} introuvable dans ${TASKS_FILE} (format non reconnu ?)`);
    return false;
  }
  if (task.status === '~') {
    console.log(`⏭ Task ${taskId} already in progress, skipping claim`);
    return false;
  }
  if (task.status === 'x') {
    console.log(`⏭ Task ${taskId} already done, skipping claim`);
    return false;
  }
  if (task.gated) {
    console.log(`⛔ Task ${taskId} est HUMAN_GATE (autorisation/décision fondatrice) — claim refusé, passer à la tâche indépendante suivante`);
    return false;
  }

  const lines = readFile(TASKS_FILE).split('\n');
  const hadCR = lines[task.lineIndex].endsWith('\r');
  const clean = hadCR ? lines[task.lineIndex].slice(0, -1) : lines[task.lineIndex];
  lines[task.lineIndex] = clean.replace(/-\s*\[ \]/, '- [~]')
    + ` — in_progress by ${agentType}_agent` + (hadCR ? '\r' : '');
  writeFile(TASKS_FILE, lines.join('\n'));
  run(`git add ${TASKS_FILE}`);
  run(`git commit -m "chore(tasks): claim ${taskId} by ${agentType}_agent"`);
  console.log(`✅ Claimed ${taskId} for ${agentType}_agent`);
  return true;
}

function completeTask(taskId, agentType) {
  const tasks = parseTasks(readFile(TASKS_FILE));
  const task = tasks.find(t => t.id === taskId && t.status === '~')
    || tasks.find(t => t.status === '~');
  if (!task) {
    console.log('❌ No task in progress to complete');
    return false;
  }
  const lines = readFile(TASKS_FILE).split('\n');
  const hadCR = lines[task.lineIndex].endsWith('\r');
  const clean = hadCR ? lines[task.lineIndex].slice(0, -1) : lines[task.lineIndex];
  lines[task.lineIndex] = clean.replace(/-\s*\[~\]/, '- [x]')
    + ` → done by ${agentType}_agent (${new Date().toISOString().split('T')[0]})` + (hadCR ? '\r' : '');
  writeFile(TASKS_FILE, lines.join('\n'));
  run(`git add ${TASKS_FILE}`);
  run(`git commit -m "chore(tasks): complete ${task.id} by ${agentType}_agent"`);
  console.log(`✅ Completed ${task.id}`);
  return true;
}

function createBranch(taskId, agentType) {
  const branch = `agent/${agentType}/${taskId}`;
  run(`git checkout -b ${branch}`);
  console.log(`✅ Created branch: ${branch}`);
  return branch;
}

function generateHandoff(taskId, agentType, branch, summary, files, tests, issues, nextActions) {
  const template = readFile(HANDOFF_TEMPLATE);
  const now = new Date().toISOString().replace('T', ' ').split('.')[0] + ' UTC';
  
  const handoff = `## ${now} · Agent: ${agentType.charAt(0).toUpperCase() + agentType.slice(1)} Agent (${agentType})

### Travail effectué
- **Résumé 1 ligne** : ${summary}
- **Détails** :
${summary.split('. ').map(s => `  - ${s.trim()}.`).join('\n')}

### Fichiers modifiés
${files.map(f => `- \`${f}\``).join('\n')}

### Tests réalisés
${tests.map(t => `- [x] ${t}`).join('\n')}

### Problèmes restants / Blockers
${issues.map(i => `- [ ] ${i}`).join('\n') || '- [ ] Aucun'}

### Prochaine action recommandée
${nextActions.map((a, i) => `${i + 1}. ${a}`).join('\n')}

### Branche / PR
- Branche : \`${branch}\`
- PR : #<à créer>
- Commit head : \`${run('git rev-parse --short HEAD')}\`

---

`;
  
  const stateContent = readFile(STATE_FILE);
  const newState = handoff + stateContent;
  writeFile(STATE_FILE, newState);
  console.log(`✅ Updated ${STATE_FILE}`);
}

function addChangelogEntry(taskId, agentType, summary, files) {
  const now = new Date().toISOString().split('T')[0];
  const entry = `## ${now} — ${agentType}_agent

**${taskId} : ${summary}**

${summary.split('. ').map(s => `- ${s.trim()}.`).join('\n')}

**Fichiers modifiés :**
${files.map(f => `- \`${f}\``).join('\n')}

---

`;
  const content = readFile(CHANGELOG_FILE);
  const newContent = content.replace(/^---$/m, `---\n\n${entry}`);
  writeFile(CHANGELOG_FILE, newContent);
  console.log(`✅ Updated ${CHANGELOG_FILE}`);
}

function showStatus() {
  console.log('\n=== AGENT HANDOFF STATUS ===\n');
  
  const state = readFile(STATE_FILE);
  const firstEntry = state.split('---')[1]?.trim();
  if (firstEntry) {
    console.log('📋 Dernier handoff :');
    console.log(firstEntry.split('\n').slice(0, 10).join('\n'));
    console.log('...');
  }
  
  const tasks = parseTasks(readFile(TASKS_FILE));
  const pending = tasks.filter(t => t.status === ' ').length;
  const inProgress = tasks.filter(t => t.status === '~').length;
  const done = tasks.filter(t => t.status === 'x').length;
  
  console.log(`\n📊 Tasks: ${pending} pending, ${inProgress} in progress, ${done} done`);
  
  const next = findNextTask(tasks, { skipGated: true });
  if (next) {
    console.log(`\n🎯 Prochaine tâche indépendante: ${next.id} (${next.section})`);
  }
  
  try {
    const gitStatus = run('git status --short');
    if (gitStatus) {
      console.log('\n🔄 Git changes:');
      console.log(gitStatus);
    } else {
      console.log('\n🔄 Git: clean');
    }
    
    const branch = run('git branch --show-current');
    console.log(`\n🌿 Current branch: ${branch}`);
  } catch (e) {
    console.log('\n🔄 Git: not a repo or error');
  }
}

// Checkpoint de reprise — LECTURE SEULE : aucun fichier modifié, aucun commit.
// Un superviseur (ou un nouvel agent après un arrêt de session) relance cette
// commande pour retrouver : branche/head exacts, dernier handoff committé,
// compteurs de tâches, tâche en cours éventuelle, prochaine tâche
// INDÉPENDANTE (les items HUMAN_GATE sont listés mais jamais proposés).
function showResume() {
  console.log('\n=== AGENT HANDOFF RESUME (checkpoint, lecture seule) ===\n');

  try {
    const branch = run('git branch --show-current');
    const head = run('git rev-parse HEAD');
    console.log(`🌿 Branche : ${branch}`);
    console.log(`🔖 Head    : ${head}`);
  } catch (_) {
    console.log('🌿 Branche/head : inconnu (pas un worktree git)');
  }

  try {
    const state = readFile(STATE_FILE);
    const title = state.split('\n').find(l => l.startsWith('## '));
    if (title) console.log(`📋 Dernier handoff committé : ${title}`);
  } catch (_) { /* état illisible : la reprise continue sur les tâches */ }

  const tasks = parseTasks(readFile(TASKS_FILE));
  const pending = tasks.filter(t => t.status === ' ');
  const gatedPending = pending.filter(t => t.gated);
  const inProgress = tasks.filter(t => t.status === '~');
  const done = tasks.filter(t => t.status === 'x');
  console.log(`\n📊 Tasks: ${pending.length} pending (${gatedPending.length} HUMAN_GATE), ${inProgress.length} in progress, ${done.length} done`);

  for (const t of inProgress) console.log(`🔒 En cours : ${t.id} — ${t.raw.slice(0, 110)}`);

  const next = findNextTask(tasks, { skipGated: true });
  if (next) {
    console.log(`\n🎯 Prochaine tâche indépendante : ${next.id} (P${next.priority}, ${getAgentTypeForTask(next.id)}_agent)`);
    console.log(`   ${next.raw.slice(0, 140)}`);
    console.log(`   Reprise : node scripts/agent-handoff.cjs --task ${next.id}`);
  } else {
    console.log('\n✅ Aucune tâche indépendante en attente (tout est done ou HUMAN_GATE).');
  }

  if (gatedPending.length) {
    console.log('\n⛔ HUMAN_GATE en attente (non dispatchées, décision fondatrice) :');
    for (const t of gatedPending) console.log(`   - ${t.id} (P${t.priority})`);
  }
}

function main() {
if (RESUME) {
  showResume();
  process.exit(0);
}

if (NEXT_JSON) {
  const tasks = parseTasks(readFile(TASKS_FILE));
  const next = findNextTask(tasks, { skipGated: true });
  console.log(JSON.stringify(next ? { id: next.id, agent_type: getAgentTypeForTask(next.id), priority: next.priority } : {}));
  process.exit(0);
}

if (CLAIM_ONLY_ID) {
  const agentType = getAgentTypeForTask(CLAIM_ONLY_ID);
  process.exit(claimTask(CLAIM_ONLY_ID, agentType) ? 0 : 1);
}

if (STATUS) {
  showStatus();
  process.exit(0);
}

if (COMPLETE) {
  const tasks = parseTasks(readFile(TASKS_FILE));
  const inProg = tasks.find(t => t.status === '~');
  if (!inProg) {
    console.log('❌ No task in progress');
    process.exit(1);
  }
  
  const agentType = getAgentTypeForTask(inProg.id);
  completeTask(inProg.id, agentType);
  console.log('✅ Task marked complete. Remember to:');
  console.log('  1. Update .ai/changelog.md');
  console.log('  2. Update .ai/current_state.md with handoff template');
  console.log('  3. Push branch and create PR');
  process.exit(0);
}

if (FORCE_TASK) {
  const agentType = getAgentTypeForTask(FORCE_TASK);
  claimTask(FORCE_TASK, agentType);
  createBranch(FORCE_TASK, agentType);
  console.log(`\n🚀 Ready to work on ${FORCE_TASK} as ${agentType}_agent`);
  console.log(`Branch: agent/${agentType}/${FORCE_TASK}`);
  process.exit(0);
}

if (AUTO) {
  const tasks = parseTasks(readFile(TASKS_FILE));
  const next = findNextTask(tasks, { skipGated: true });
  
  if (!next) {
    console.log('✅ No pending tasks!');
    process.exit(0);
  }
  
  const agentType = getAgentTypeForTask(next.id);
  claimTask(next.id, agentType);
  const branch = createBranch(next.id, agentType);
  
  console.log(`\n🚀 Auto-picked: ${next.id} for ${agentType}_agent`);
  console.log(`Branch: ${branch}`);
  console.log(`\nNext steps:`);
  console.log(`  1. Work on the task`);
  console.log(`  2. Run Gate de ship: npm run build && node scripts/check-bundle-budget.cjs && node scripts/ux-smoke.mjs`);
  console.log(`  3. Run: node scripts/agent-handoff.cjs --complete`);
  console.log(`  4. Push + PR (auto-merge if CI green)`);
  process.exit(0);
}

console.log('\n🤖 Agent Handoff CLI');
console.log('====================\n');

showStatus();

const tasks = parseTasks(readFile(TASKS_FILE));
const next = findNextTask(tasks, { skipGated: true });

if (next) {
  console.log(`\n🎯 Suggested: ${next.id} (${next.section})`);
  const agentType = getAgentTypeForTask(next.id);
  console.log(`   Agent: ${agentType}_agent`);
  console.log(`   Run: node scripts/agent-handoff.cjs --auto`);
  console.log(`   Or:  node scripts/agent-handoff.cjs --task ${next.id}`);
} else {
  console.log('\n✅ All tasks completed!');
}

console.log('\nCommands:');
console.log('  --auto           Pick and claim next task automatically');
console.log('  --task TASK-ID   Force claim a specific task');
console.log('  --complete       Mark current in-progress task as done');
console.log('  --status         Show current status');
console.log('  --resume         Checkpoint lecture seule (reprise après arrêt)');
console.log('  --next-json      JSON de la prochaine tâche indépendante');
console.log('  --claim-only ID  Claim + commit sans branche');
}
if (require.main === module) main();

module.exports = { parseTasks, findNextTask, slugify, GATED_RE };