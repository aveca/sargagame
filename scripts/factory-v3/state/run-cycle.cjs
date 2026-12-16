#!/usr/bin/env node
/**
 * run-cycle.cjs — Exécute un cycle Factory V3 (une mission par appel) avec
 * les bons chemins de worktree. Aucune permission mutante n'est accordée :
 * pas de push, pas de PR, pas de merge, pas de deploy. L'agent s'exécute,
 * les tests tournent localement, mais tout reste en lecture/écriture locale
 * dans le worktree.
 */
'use strict';

const path = require('path');
const factory = require('../run.cjs');

const STATE_DIR = __dirname;
const WORKTREE_A = path.resolve(STATE_DIR, '..', '..', 'factory-v3-worktrees', 'session-a-botwow');
const WORKTREE_B = path.resolve(STATE_DIR, '..', '..', 'factory-v3-worktrees', 'session-b-sargagame');

// Enregistrer les repos avec les VRAIS chemins de worktree isolés
factory.registerRepo({
  id: 'botwow',
  repo: 'aveca/bot-wow',
  local: WORKTREE_A,
  defaultBranch: 'main',
  testCmd: 'git diff --check',
  deployCmd: null,
  liveTargets: [],
});
factory.registerRepo({
  id: 'sargagame',
  repo: 'aveca/sargagame',
  local: WORKTREE_B,
  defaultBranch: 'main',
  // `npm test` échoue sur un worktree neuf : tests/sitemap-guard-beach-pages
  // exige dist/ (vite build). Le Gate de ship exige le build de toute façon,
  // donc la commande de test réelle inclut le build.
  testCmd: 'npm run build && npm test',
  deployCmd: null,
  liveTargets: [],
});

const AGENT_CMD = `node "${path.resolve(STATE_DIR, 'agent-executor.cjs')}"`;

// Autorisations par le chemin OFFICIEL (parseArgs + applyCli) : même porte que la
// CLI, aucun backdoor. Exemple : FACTORY_V3_GRANT_FLAGS="--allow-publish --allow-pr --allow-ci-wait"
const grantFlags = (process.env.FACTORY_V3_GRANT_FLAGS || '').split(/\s+/).filter(Boolean);
if (grantFlags.length) {
  factory.applyCli(factory.parseArgs(grantFlags));
  console.log(`[run-cycle] autorisations accordées : ${factory.grantedSummary().join(' | ') || '(aucune)'}`);
}

async function main() {
  // Concurrence bornée : N missions en parallèle dans UN SEUL runner.
  // Défaut 2 (aligné sur config.json maxConcurrentSessions), réglable par env.
  const maxConcurrentSessions = Number(process.env.FACTORY_V3_MAX_CONCURRENT) || 2;
  const runOpts = { agentCmd: AGENT_CMD, maxConcurrentSessions };

  // Cycle 1 : récupère jusqu'à N missions en attente et les traite en parallèle
  console.log(`=== CYCLE 1 (concurrence max ${maxConcurrentSessions}) ===`);
  const r1 = await factory.runOnce(runOpts);
  console.log('Résultat cycle 1:', JSON.stringify(r1, null, 2));

  // Cycle 2 : reprise de ce qui reste (retry/backoff/quota)
  console.log('\n=== CYCLE 2 ===');
  const r2 = await factory.runOnce(runOpts);
  console.log('Résultat cycle 2:', JSON.stringify(r2, null, 2));

  // Status final
  console.log('\n=== STATUS FINAL ===');
  factory.printStatus();
}

main().catch((e) => {
  console.error('ERREUR FATALE:', e);
  process.exit(1);
});
