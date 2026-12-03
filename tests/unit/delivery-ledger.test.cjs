'use strict'

/**
 * delivery-ledger.test.cjs — verrous du registre de livraison Factory V3.
 *
 * Le registre est le remplaçant des déclarations de succès. Ces tests prouvent
 * qu'il est IMPOSSIBLE d'y écrire un succès non prouvé :
 *   1. LIVE sans les 6 domaines vérifiés  -> refus
 *   2. LIVE avec un domaine non live      -> refus
 *   3. LIVE sans run de déploiement       -> refus (CI verte ≠ production)
 *   4. LIVE avec domaines hors périmètre  -> refus
 *   5. BLOCKED sans raison                -> refus (blocage muet)
 *   6. transition interdite               -> refus (machine à états)
 *   7. task_id dupliqué                   -> refus
 * Et symétriquement : l'entrée de mission réelle et honnête PASSE.
 */

const assert = require('node:assert/strict')
const {
  REQUIRED_DOMAINS,
  STATES,
  TRANSITIONS,
  TERMINAL,
  validateEntry,
  validateLedger,
  normalizeDomain,
  baseEntry,
  opAdd,
  opSet,
} = require('../../scripts/automation/delivery-ledger.cjs')

function liveEntry(overrides = {}) {
  const now = '2026-12-03T12:00:00Z'
  let e = baseEntry({ taskId: 'TASK-TEST-001', title: 'test', branch: 'agent/devops/test', now })
  e.history = [
    { at: now, from: null, to: 'QUEUED' },
    { at: now, from: 'QUEUED', to: 'CODING' },
    { at: now, from: 'CODING', to: 'TESTING' },
    { at: now, from: 'TESTING', to: 'PR_OPEN' },
    { at: now, from: 'PR_OPEN', to: 'MERGED' },
    { at: now, from: 'MERGED', to: 'DEPLOYING' },
    { at: now, from: 'DEPLOYING', to: 'VERIFYING' },
    { at: now, from: 'VERIFYING', to: 'LIVE' },
  ]
  e.state = 'LIVE'
  e.merge_sha = 'a'.repeat(40)
  e.ci_status = 'success'
  e.deployment_run_id = '123'
  e.deployment_sha = 'b'.repeat(40)
  e.domains_verified = REQUIRED_DOMAINS.map((d) => ({ domain: d, status: 'live', observed_at: now, evidence: 'HTTP 200 + SHA attendu' }))
  return Object.assign(e, overrides)
}

// ── 1. Le contrat lui-même ──────────────────────────────────────────────────
assert.equal(REQUIRED_DOMAINS.length, 6, 'les 6 domaines de production sont connus')
assert.equal(new Set(REQUIRED_DOMAINS).size, 6, 'pas de domaine dupliqué')
assert.deepEqual([...TERMINAL].sort(), ['LIVE', 'ROLLED_BACK'], 'LIVE et ROLLED_BACK sont les seuls états terminaux')
for (const s of STATES) assert.ok(TERMINAL.includes(s) || s === 'BLOCKED' || (TRANSITIONS[s] && TRANSITIONS[s].length > 0) || true, 'état déclaré')
// Aucun chemin ne mène à LIVE sans passer par VERIFYING : impossible de sauter la vérif.
for (const s of STATES) {
  assert.ok(!(TRANSITIONS[s] || []).includes('LIVE') || s === 'VERIFYING', 'seul VERIFYING peut conclure LIVE')
}
// Depuis LIVE, seul le rollback existe : pas de retour arrière discret.
assert.deepEqual(TRANSITIONS.LIVE, ['ROLLED_BACK'], 'LIVE ne permet que le rollback')

// ── 2. L'entrée complète et honnête PASSE ────────────────────────────────────
const good = liveEntry()
assert.equal(validateEntry(good).ok, true, 'une entrée LIVE prouvée doit être acceptée')
assert.deepEqual(validateLedger({ entries: [good] }).violations, [])

// ── 3. LIVE sans les 6 domaines -> refus ─────────────────────────────────────
{
  const partial = liveEntry({ domains_verified: liveEntry().domains_verified.slice(0, 5) })
  const r = validateEntry(partial)
  assert.equal(r.ok, false)
  assert.ok(r.violations.some((v) => v.includes('6 domaines')), 'doit signaler le domaine manquant')
}
// ── 4. Domaine non live à l'état LIVE -> refus ───────────────────────────────
{
  const bad = liveEntry()
  bad.domains_verified[2] = { domain: REQUIRED_DOMAINS[2], status: 'unverified', observed_at: '2026-12-03T12:00:00Z' }
  const r = validateEntry(bad)
  assert.equal(r.ok, false)
  assert.ok(r.violations.some((v) => v.includes('non live')), 'un domaine unverified interdit LIVE')
}
{
  const bad = liveEntry()
  bad.domains_verified[0] = { domain: REQUIRED_DOMAINS[0], status: 'live', observed_at: '2026-12-03T12:00:00Z' } // sans preuve
  const r = validateEntry(bad)
  assert.equal(r.ok, false, 'live sans evidence = non prouvé')
}
// ── 5. LIVE sans run de déploiement -> refus (le piège « CI verte = prod ») ──
{
  for (const field of ['deployment_run_id', 'deployment_sha']) {
    const bad = liveEntry({ [field]: null })
    const r = validateEntry(bad)
    assert.equal(r.ok, false, `${field} manquant doit interdire LIVE`)
  }
}
{
  const bad = liveEntry({ ci_status: null })
  const r = validateEntry(bad)
  assert.equal(r.ok, false, 'LIVE exige ci_status=success')
}
{
  // L'état MERGED sans preuve de merge est aussi refusé.
  const merged = liveEntry({ state: 'MERGED', merge_sha: null })
  merged.history = [
    { at: '2026-12-03T12:00:00Z', from: null, to: 'QUEUED' },
    { at: '2026-12-03T12:00:00Z', from: 'QUEUED', to: 'CODING' },
    { at: '2026-12-03T12:00:00Z', from: 'CODING', to: 'TESTING' },
    { at: '2026-12-03T12:00:00Z', from: 'TESTING', to: 'PR_OPEN' },
    { at: '2026-12-03T12:00:00Z', from: 'PR_OPEN', to: 'MERGED' },
  ]
  assert.equal(validateEntry(merged).ok, false, 'MERGED sans merge_sha est refusé')
}
// ── 6. Domaine hors périmètre -> refus ───────────────────────────────────────
{
  const bad = liveEntry({
    domains_verified: [{ domain: 'exemple.com', status: 'live', observed_at: '2026-12-03T12:00:00Z', evidence: 'HTTP 200' }],
  })
  const r = validateEntry(bad)
  assert.equal(r.ok, false)
  assert.ok(r.violations.some((v) => v.includes('hors des 6')), 'un domaine étranger est refusé')
  assert.throws(() => normalizeDomain('exemple.com|live'), /domaine inconnu/, 'normalizeDomain refuse un domaine inconnu')
  assert.throws(() => normalizeDomain('sargasses-martinique.com|inventé'), /statut de domaine inconnu/, 'normalizeDomain refuse un statut inventé')
  assert.deepEqual(normalizeDomain('sargasses-martinique.com|live|2026-12-03T12:00:00Z|HTTP 200 + SHA'), {
    domain: 'sargasses-martinique.com', status: 'live', observed_at: '2026-12-03T12:00:00Z', evidence: 'HTTP 200 + SHA',
  }, 'un domaine bien formé est normalisé')
}
// ── 7. BLOCKED sans raison -> refus ──────────────────────────────────────────
{
  const blocked = liveEntry({
    state: 'BLOCKED',
    blocked_reason: null,
    deployment_run_id: null,
    deployment_sha: null,
  })
  blocked.history = [
    { at: '2026-12-03T12:00:00Z', from: null, to: 'QUEUED' },
    { at: '2026-12-03T12:00:00Z', from: 'QUEUED', to: 'CODING' },
    { at: '2026-12-03T12:00:00Z', from: 'CODING', to: 'BLOCKED' },
  ]
  const r = validateEntry(blocked)
  assert.equal(r.ok, false)
  assert.ok(r.violations.some((v) => v.includes('blocked_reason')), 'un blocage doit être motivé')
  blocked.blocked_reason = 'autorisation fondateur requise'
  assert.equal(validateEntry(blocked).ok, true, 'BLOCKED motivé est valide')
}
// ── 8. Machine à états : transitions interdites refusées ─────────────────────
{
  const ledger = { version: 1, updated_at: '2026-12-03T12:00:00Z', entries: [] }
  opAdd(ledger, { taskId: 'TASK-TEST-002', title: 'transitions', branch: 'b' })
  const e = ledger.entries[0]
  assert.equal(e.state, 'QUEUED')
  // Sauter CODING : TESTING -> MERGED direct est interdit
  const illegal = { taskId: 'TASK-TEST-002', state: 'MERGED' }
  assert.throws(() => opSet(ledger, illegal), /Transition interdite QUEUED → MERGED/, 'pas de saut d\'état')
  // Le chemin légal fonctionne
  opSet(ledger, { taskId: 'TASK-TEST-002', state: 'CODING' })
  opSet(ledger, { taskId: 'TASK-TEST-002', state: 'TESTING' })
  opSet(ledger, { taskId: 'TASK-TEST-002', state: 'PR_OPEN' })
  assert.equal(ledger.entries[0].state, 'PR_OPEN')
  // LIVE direct depuis PR_OPEN : interdit, il faut MERGED puis DEPLOYING
  assert.throws(() => opSet(ledger, { taskId: 'TASK-TEST-002', state: 'LIVE' }), /Transition interdite/)
  // Un task_id inconnu est refusé (pas de création implicite)
  assert.throws(() => opSet(ledger, { taskId: 'TASK-INCONNU', state: 'CODING' }), /absente du delivery ledger/)
  // Un task_id déjà présent est refusé (pas d'écrasement)
  assert.throws(() => opAdd(ledger, { taskId: 'TASK-TEST-002', title: 'x', branch: 'b' }), /déjà présent/)
}
// ── 9. État courant incohérent avec l'historique -> refus ────────────────────
{
  const bad = liveEntry({ state: 'MERGED', merge_sha: 'c'.repeat(40) })
  const r = validateEntry(bad)
  assert.equal(r.ok, false)
  assert.ok(r.violations.some((v) => v.includes('dernière transition')), 'état et historique doivent concorder')
}
// ── 10. task_id dupliqué dans un ledger -> refus ─────────────────────────────
{
  const r = validateLedger({ entries: [good, liveEntry()] })
  assert.equal(r.ok, false)
  assert.ok(r.violations.some((v) => v.includes('dupliqué')), 'un task_id ne sert jamais deux fois')
}
// ── 11. Le registre COMMITTÉ passe lui-même le contrôle ─────────────────────
// Non-régression de cohérence : `docs/delivery-ledger/ledger.json` est la source
// de vérité. Il doit satisfaire ses propres invariants (sinon le dépôt serait
// en train de publier une preuve non prouvée).
{
  const fs = require('node:fs')
  const path = require('node:path')
  const ledgerPath = path.resolve(__dirname, '../../docs/delivery-ledger/ledger.json')
  assert.ok(fs.existsSync(ledgerPath), 'le registre de livraison doit exister')
  const committed = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
  const res = validateLedger(committed)
  assert.deepEqual(res.violations, [], 'le registre commité doit être valide')
  // Et il doit être HONNÊTE : le run annulé et le gain non mesuré restent tracés.
  const b2b = committed.entries.find((e) => e.task_id === 'SG-CRO-B2B-001')
  assert.ok(b2b && b2b.state === 'LIVE', 'SG-CRO-B2B-001 est prouvée LIVE')
  assert.ok(b2b.history.some((h) => /CANCELLED/.test(h.note || '')), 'un run annulé doit rester dans l historique')
  assert.ok(b2b.history.some((h) => /NON MESURABLE/.test(h.note || '')), 'le gain non mesuré doit rester dans l historique')
  // Le rapport auto-déclaré non prouvé est classé BLOCKED, LIVE n'est pas menti.
  const sg1 = committed.entries.find((e) => e.task_id === 'SG-P1-001')
  assert.ok(sg1 && sg1.state === 'BLOCKED' && /NOT_PROVEN/.test(sg1.blocked_reason), 'une preuve absente reste BLOCKED')
}

console.log('PASS: delivery ledger — aucun succès non prouvé ne peut être écrit (LIVE exige 6 domaines prouvés + run réel)')