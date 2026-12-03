'use strict'

/**
 * delivery-ledger-domains-persistence.test.cjs — régression : la vérification
 * des domaines survit à une transition d'état.
 *
 * Bug de classe réel, prouvé sur le terrain (2026-12-03) : une entrée passée en
 * VERIFYING avec ses 6 domaines vérifiés se voyait REFUSER le passage en LIVE,
 * le message annonçant les 6 domaines « manquants » alors qu'ils étaient dans
 * le fichier. Cause : `parseArgv` initialise TOUJOURS `opts.domains = []`, et
 * `applyPatch` testait `if (opts.domains)` — un tableau vide est truthy en
 * JavaScript, donc tout `set` sans `--domain` écrasait `domains_verified` avec
 * une liste vide. Le garde-fou a alors fail-closed (refus d'écriture), ce qui
 * est le bon comportement, mais il bloquait aussi les transitions légitimes.
 *
 * Ces tests verrouillent :
 *   1. `set --state LIVE` SANS `--domain` conserve les domaines vérifiés ;
 *      (reproduction EXACTE du chemin CLI : `domains: []` toujours initialisé) ;
 *   2. `set` AVEC `--domain` explicite garde sa sémantique de remplacement ;
 *   3. le fail-closed reste entier : LIVE incomplet toujours refusé.
 */

const assert = require('node:assert/strict')
const {
  REQUIRED_DOMAINS,
  validateEntry,
  validateLedger,
  baseEntry,
  opAdd,
  opSet,
} = require('../../scripts/automation/delivery-ledger.cjs')

const NOW = '2026-12-03T12:00:00Z'
const EVIDENCE = 'HTTP 200 ; /version.json conforme au build déployé'

function buildLedger(taskId = 'TASK-DOMAINS-001') {
  const ledger = { version: 1, updated_at: NOW, entries: [] }
  opAdd(ledger, { taskId, title: 'persistance des domaines', branch: 'agent/devops/domains-test' })
  return ledger
}

/** Passe une entrée de QUEUED à VERIFYING avec ses 6 domaines vérifiés. */
function advanceToVerifying(ledger, taskId) {
  const withDomains = REQUIRED_DOMAINS.map((domain) => `${domain}|live|${NOW}|${EVIDENCE}`)
  opSet(ledger, { taskId, state: 'CODING' })
  opSet(ledger, { taskId, state: 'TESTING' })
  opSet(ledger, { taskId, state: 'PR_OPEN', prUrl: 'https://github.com/aveca/sargagame/pull/1' })
  opSet(ledger, { taskId, state: 'MERGED', mergeSha: '749e401fcb6d28c9ab44e2e12562ee20a18d8aa7' })
  opSet(ledger, {
    taskId,
    state: 'DEPLOYING',
    deploymentRunId: '47139135531',
    deploymentSha: '749e401fcb6d28c9ab44e2e12562ee20a18d8aa7',
  })
  // Cas exact du bug : `domains` fourni (non vide) à l'étape VERIFYING.
  opSet(ledger, { taskId, state: 'VERIFYING', domains: withDomains })
}

// ── 1. Le bug terrain : set sans --domain ne doit PAS vider les domaines ──────
{
  const ledger = buildLedger()
  advanceToVerifying(ledger, 'TASK-DOMAINS-001')
  assert.equal(ledger.entries[0].domains_verified.length, 6, 'pré-condition : 6 domaines à VERIFYING')

  // Reproduction EXACTE du chemin CLI : parseArgv initialise toujours
  // `opts.domains = []`, même quand aucun `--domain` n'est passé.
  const entry = opSet(ledger, {
    taskId: 'TASK-DOMAINS-001',
    state: 'LIVE',
    ci: 'success',
    domains: [],
    note: 'transition LIVE après vérification, sans re-fournir les domaines',
  })

  assert.equal(entry.state, 'LIVE', "l'entrée doit passer LIVE")
  assert.equal(
    entry.domains_verified.length,
    6,
    'BUG : set sans --domain a écrasé domains_verified (attendu 6 domaines conservés)',
  )
  for (const d of entry.domains_verified) {
    assert.equal(d.status, 'live', `domaine ${d.domain} doit rester live`)
    assert.ok(d.evidence && d.evidence.length > 0, `domaine ${d.domain} doit garder sa preuve`)
  }
  const res = validateEntry(entry)
  assert.equal(res.ok, true, `LIVE doit être valide, violations : ${res.violations.join(' | ')}`)
  assert.equal(validateLedger(ledger).ok, true, 'le ledger entier doit rester valide')
}

// ── 2. Sémantique conservée : --domain explicite remplace la liste ───────────
{
  const ledger = buildLedger('TASK-DOMAINS-002')
  advanceToVerifying(ledger, 'TASK-DOMAINS-002')
  const partial = ['sargasses-martinique.com|live|2026-12-03T12:00:00Z|HTTP 200']
  opSet(ledger, { taskId: 'TASK-DOMAINS-002', state: 'DEPLOYING', domains: partial })
  assert.equal(
    ledger.entries[0].domains_verified.length,
    1,
    'un --domain explicite doit toujours remplacer la liste (re-vérification partielle)',
  )
}

// ── 3. Fail-closed intact : LIVE incomplet refusé malgré la correction ───────
{
  const ledger = buildLedger('TASK-DOMAINS-003')
  opSet(ledger, { taskId: 'TASK-DOMAINS-003', state: 'CODING' })
  opSet(ledger, { taskId: 'TASK-DOMAINS-003', state: 'TESTING' })
  opSet(ledger, { taskId: 'TASK-DOMAINS-003', state: 'PR_OPEN' })
  opSet(ledger, { taskId: 'TASK-DOMAINS-003', state: 'MERGED', mergeSha: '1111111111111111111111111111111111111111' })
  opSet(ledger, { taskId: 'TASK-DOMAINS-003', state: 'DEPLOYING', deploymentRunId: '999', deploymentSha: '2222222222222222222222222222222222222222' })
  // Un seul domaine vérifié, puis tentative de LIVE.
  opSet(ledger, {
    taskId: 'TASK-DOMAINS-003',
    state: 'VERIFYING',
    domains: ['sargasses-martinique.com|live|2026-12-03T12:00:00Z|HTTP 200'],
  })
  const live = validateEntry({ ...ledger.entries[0], state: 'LIVE', ci_status: 'success' })
  assert.equal(live.ok, false, 'LIVE avec un seul domaine doit être refusé')
  assert.ok(
    live.violations.some((v) => v.includes('domaines vérifiés')),
    `attendu un refus sur les domaines manquants, reçu : ${live.violations.join(' | ')}`,
  )
}

console.log('delivery-ledger-domains-persistence.test.cjs — PASS (3 groupes)')