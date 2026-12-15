'use strict'
// agent-handoff.cjs — le sélecteur de tâches était aveugle au format actuel
// de .ai/tasks.md (lignes "- [ ] P0 (tag) - …") : il ne reconnaissait que
// l'ancien format "- [ ] TASK-P1-001", d'où "0 pending" alors que le backlog
// en contient. Ce verrou épingle : les deux formats, la détection HUMAN_GATE,
// le saut des tâches gatées, l'ordre de priorité et la tolérance CRLF.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const { parseTasks, findNextTask } = require('../../scripts/agent-handoff.cjs')

const sample = [
  '- [x] P1 (TASK-E2E-HERO-BAND) - **Déjà faite** : rien à faire.',
  '- [ ] P0 (P0.67 §2/§3) - **BLOQUÉ, autorisation fondateur requise** : SLA en rupture.',
  '- [ ] P0 (P0.67 §4, suite) - Auditer puis durcir les autres points de sortie.',
  '- [ ] P1 - **Réduire le modal** (@coding_agent) : trop lourd.',
  '- [~] TASK-P0-001 — in_progress by coding_agent',
  '- [ ] TASK-P1-002 Ancienne tâche legacy',
  '- [ ] P3 (SG-SEO-canonical-pro) - **Question ouverte, décision requise avant tout code** : canonical.',
  '- [ ] Spliter paywall comic en composants séparés'
].join('\n')

const tasks = parseTasks(sample)
assert.equal(tasks.length, 8, 'les 8 lignes de tâches doivent être reconnues (2 formats + libre)')

const pending = tasks.filter(t => t.status === ' ')
assert.equal(pending.length, 6, 'pending = 6 (2 gatées incluses)')

const gated = pending.filter(t => t.gated)
assert.equal(gated.length, 2, '2 tâches HUMAN_GATE détectées (BLOQUÉ + décision requise)')
assert.ok(gated.some(t => t.priority === 0), 'la P0 BLOQUÉe doit être détectée gatée')

const nextAll = findNextTask(tasks)
assert.equal(nextAll.priority, 0, 'sans filtre : la P0 gatée sort en premier (ordre pur)')

const next = findNextTask(tasks, { skipGated: true })
assert.equal(next.priority, 0, 'avec saut des gatées : la prochaine indépendante est une P0')
assert.ok(!next.gated, 'la prochaine indépendante ne doit pas être gatée')
assert.match(next.id, /^P0-/, 'id dérivé préfixé P0')

const legacy = tasks.find(t => t.id === 'TASK-P1-002')
assert.ok(legacy && legacy.priority === 1, 'format legacy TASK-P1-002 toujours reconnu')

const libre = tasks.find(t => t.lineIndex === 7)
assert.equal(libre.priority, 3, 'ligne libre sans priorité = P3 par défaut')

// CRLF : le fichier réel est en CRLF — le parser ne doit perdre aucune ligne.
const crlfTasks = parseTasks(sample.split('\n').join('\r\n'))
assert.equal(crlfTasks.filter(t => t.status === ' ').length, 6, 'CRLF : même nombre de pending reconnus')

// Intégration fichier réel : le backlog vivant doit rester selectable.
const real = parseTasks(fs.readFileSync(path.join(__dirname, '../../.ai/tasks.md'), 'utf8'))
const realPending = real.filter(t => t.status === ' ')
assert.ok(realPending.length >= 5, `backlog réel : ${realPending.length} pending reconnus (ancien parser : 0)`)
assert.ok(realPending.some(t => t.gated), 'backlog réel : au moins une tâche HUMAN_GATE détectée')
const realNext = findNextTask(real, { skipGated: true })
assert.ok(realNext && !realNext.gated, 'backlog réel : prochaine tâche indépendante désignable')

console.log('AGENT_HANDOFF_PARSER PASS (12 assertions)')
