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
  id: 'casinobabe',
  repo: 'aveca/Casinobabe',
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
  // Cycle 1 : première mission en attente
  console.log('=== CYCLE 1 ===');
  const r1 = await factory.runOnce({ agentCmd: AGENT_CMD });
  console.log('Résultat cycle 1:', JSON.stringify(r1, null, 2));

  // Cycle 2 : seconde mission en attente
  console.log('\n=== CYCLE 2 ===');
  const r2 = await factory.runOnce({ agentCmd: AGENT_CMD });
  console.log('Résultat cycle 2:', JSON.stringify(r2, null, 2));

  // Status final
  console.log('\n=== STATUS FINAL ===');
  factory.printStatus();
}

main().catch((e) => {
  console.error('ERREUR FATALE:', e);
  process.exit(1);
});
