#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { buildAgentPrompt } = require('../../scripts/autopilot/lib/agent-prompt.cjs');

const prompt = buildAgentPrompt({
  persona: 'coding agent',
  scopeFiles: 'src/WorldMapView.jsx, src/app-runtime.css, tests/unit/topbar.test.cjs',
  opp: {
    id: 'AUTONOMY-CONTRACT-TEST',
    title: 'Restore mobile search',
    repository_full_name: 'aveca/sargagame',
    issue_number: 1660,
    scope: { files: ['src/WorldMapView.jsx', 'src/app-runtime.css', 'tests/unit/topbar.test.cjs'] },
    task: {
      filesToRead: ['src/WorldMapView.jsx', 'src/app-runtime.css'],
      implementation: 'Fix the measured mobile search width regression',
      tests: ['node tests/unit/topbar.test.cjs'],
      acceptance: ['Search input remains visible at 320px'],
    },
  },
  mission: {
    text: 'Implement the complete mobile search fix across the authorized files.',
    instructions: 'Read, implement, test, inspect diff.',
    acceptance: 'All acceptance criteria pass.',
    constraints: ['No payment changes', 'No direct production writes'],
  },
  wt: '/tmp/sargagame-worktree',
  wtRel: '../sargagame-worktree',
  engine: 'opencode',
});

const required = [
  'Lis TOUS les fichiers autorisés',
  'NE T’ARRÊTE PAS après le premier appel write/edit',
  'Exécute les tests ciblés',
  'Ne demande pas au fondateur une validation pour une action réversible déjà autorisée',
  'workflows GitHub canoniques',
  'Un human gate bloque uniquement la tâche concernée',
  'src/WorldMapView.jsx',
  'src/app-runtime.css',
  'tests/unit/topbar.test.cjs',
  'rapport factuel',
];
for (const token of required) assert.ok(prompt.includes(token), 'missing prompt contract token: ' + token);

const forbidden = [
  'sur ce seul fichier',
  'Fichier modifié.',
  'aucun déploiement en production, aucun merge',
  'Réponds alors par UNE phrase courte',
];
for (const token of forbidden) assert.ok(!prompt.includes(token), 'obsolete early-exit instruction remains: ' + token);

console.log('AUTOPILOT AGENT PROMPT CONTRACT: OK');
