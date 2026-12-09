#!/usr/bin/env node
'use strict'

/**
 * delivery-ledger.cjs — Registre de livraison Factory V3 (docs/delivery-ledger).
 *
 * Principe fondateur : le moat du produit est l'honnêteté. Ce script applique la
 * même règle à la livraison. Une entrée ne passe à `LIVE` — le SEUL état terminal
 * de succès — que si elle porte ses preuves :
 *   - `ci_status: success` (run réel),
 *   - `deployment_run_id` + `deployment_sha` (déploiement réel abouti),
 *   - les 6 domaines de production vérifiés avec un statut live observé.
 * Sans quoi `verify` sort en code 1. Aucun succès n'est écrit à la main, aucune
 * CI verte n'est assimilée à une production vérifiée.
 *
 * Usage :
 *   node scripts/automation/delivery-ledger.cjs add --task-id X --title "..." --branch b
 *   node scripts/automation/delivery-ledger.cjs set --task-id X --state MERGED --merge-sha s --pr-url u
 *   node scripts/automation/delivery-ledger.cjs set --task-id X --state LIVE \
 *        --deployment-run-id r --deployment-sha s --ci success \
 *        --domain "sargasses-martinique.com|live|2026-12-03T12:00:00Z|HTTP 200 + fingerprint <sha>"
 *   node scripts/automation/delivery-ledger.cjs set --task-id X --state BLOCKED --reason "..."
 *   node scripts/automation/delivery-ledger.cjs verify
 *   node scripts/automation/delivery-ledger.cjs list
 *   node scripts/automation/delivery-ledger.cjs report
 *
 * Écriture : `docs/delivery-ledger/ledger.json` (versionné). Aucun secret, aucune
 * donnée sensible, aucun champ de preuve inventé.
 */

const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const LEDGER_PATH = path.join(ROOT, 'docs', 'delivery-ledger', 'ledger.json')
const REPOSITORY = 'aveca/sargagame'

/** Les 6 domaines servis en production (régions actives). */
const REQUIRED_DOMAINS = Object.freeze([
  'sargasses-martinique.com',
  'sargasses-guadeloupe.com',
  'sargassummiami.com',
  'sargassumpuntacana.com',
  'sargassumcancun.com',
  'sargazotulum.com',
])

const STATES = Object.freeze([
  'QUEUED', 'CODING', 'TESTING', 'PR_OPEN', 'BLOCKED',
  'MERGED', 'DEPLOYING', 'VERIFYING', 'LIVE', 'ROLLED_BACK',
])

/** États terminaux : plus aucun succès possible ensuite. */
const TERMINAL = Object.freeze(['LIVE', 'ROLLED_BACK'])

/** Transitions autorisées (from -> to). Toute autre est un refus explicite. */
const TRANSITIONS = Object.freeze({
  QUEUED: ['CODING', 'BLOCKED'],
  CODING: ['TESTING', 'BLOCKED'],
  TESTING: ['PR_OPEN', 'CODING', 'BLOCKED'],
  PR_OPEN: ['MERGED', 'CODING', 'BLOCKED'],
  BLOCKED: ['QUEUED', 'CODING', 'TESTING', 'PR_OPEN'],
  MERGED: ['DEPLOYING', 'ROLLED_BACK'],
  DEPLOYING: ['VERIFYING', 'ROLLED_BACK'],
  VERIFYING: ['LIVE', 'DEPLOYING', 'ROLLED_BACK'],
  LIVE: ['ROLLED_BACK'],
  ROLLED_BACK: ['CODING'],
})

const CI_STATUSES = Object.freeze([null, 'pending', 'success', 'failure', 'cancelled'])
const DOMAIN_STATUSES = Object.freeze(['live', 'unreachable', 'mismatch', 'unverified'])

// ─────────────────────────────────────────────────────────────────────────────
// Lecture / écriture
// ─────────────────────────────────────────────────────────────────────────────

function emptyLedger(now) {
  return { version: 1, updated_at: now, entries: [] }
}

function loadLedger() {
  if (!fs.existsSync(LEDGER_PATH)) return emptyLedger(new Date().toISOString())
  let raw
  try {
    raw = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'))
  } catch (error) {
    throw new Error(`Delivery ledger illisible (${path.relative(ROOT, LEDGER_PATH)}): ${error.message}`)
  }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.entries)) {
    throw new Error('Delivery ledger invalide : `entries` doit être un tableau')
  }
  return raw
}

function saveLedger(ledger) {
  ledger.updated_at = new Date().toISOString()
  fs.mkdirSync(path.dirname(LEDGER_PATH), { recursive: true })
  fs.writeFileSync(LEDGER_PATH, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8')
}

function findEntry(ledger, taskId) {
  const entry = ledger.entries.find((e) => e.task_id === taskId)
  if (!entry) {
    throw new Error(`Entrée absente du delivery ledger : ${taskId} (add avant set)`)
  }
  return entry
}

// ─────────────────────────────────────────────────────────────────────────────
// Validation des preuves — le cœur du garde-fou
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Refuse tout état non prouvé. Retourne { ok, violations[] }.
 * Une entrée LIVE sans ses 6 domaines live est une violation, pas un avertissement.
 */
function validateEntry(entry, requiredDomains = REQUIRED_DOMAINS) {
  const violations = []

  if (typeof entry.task_id !== 'string' || !/^[A-Z0-9][A-Z0-9._-]{2,}$/.test(entry.task_id)) {
    violations.push('task_id absent ou non conforme')
  }
  if (entry.repository !== REPOSITORY) {
    violations.push(`repository doit être ${REPOSITORY}`)
  }
  if (typeof entry.title !== 'string' || entry.title.trim() === '') {
    violations.push('title vide')
  }
  if (typeof entry.branch !== 'string' || entry.branch.trim() === '') {
    violations.push('branch vide')
  }
  if (!STATES.includes(entry.state)) {
    violations.push(`état inconnu : ${entry.state}`)
  }
  if (!CI_STATUSES.includes(entry.ci_status ?? null)) {
    violations.push(`ci_status inconnu : ${entry.ci_status}`)
  }

  const domains = Array.isArray(entry.domains_verified) ? entry.domains_verified : []
  for (const d of domains) {
    if (!requiredDomains.includes(d.domain)) {
      violations.push(`domaine hors des 6 domaines de production : ${d.domain}`)
    }
    if (!DOMAIN_STATUSES.includes(d.status)) {
      violations.push(`statut de domaine inconnu (${d.domain}) : ${d.status}`)
    }
  }
  const seen = new Set()
  for (const d of domains) {
    if (seen.has(d.domain)) violations.push(`domaine dupliqué : ${d.domain}`)
    seen.add(d.domain)
  }

  // Historique : transitions légales + dernière transition = état courant.
  const history = Array.isArray(entry.history) ? entry.history : []
  if (history.length === 0) {
    violations.push('historique vide : une entrée doit toujours tracer sa naissance')
  }
  for (let i = 1; i < history.length; i += 1) {
    const allowed = TRANSITIONS[history[i - 1].to] || []
    if (!allowed.includes(history[i].to)) {
      violations.push(
        `transition interdite : ${history[i - 1].to} → ${history[i].to} (autorisées : ${allowed.join(', ') || 'aucune'})`,
      )
    }
  }
  if (history.length > 0 && history[history.length - 1].to !== entry.state) {
    violations.push(`état courant (${entry.state}) != dernière transition (${history[history.length - 1].to})`)
  }

  // État BLOCKED sans raison = blocage muet, interdit.
  if (entry.state === 'BLOCKED' && (!entry.blocked_reason || String(entry.blocked_reason).trim() === '')) {
    violations.push('état BLOCKED sans blocked_reason (un blocage doit être motivé)')
  }

  // MERGED sans preuve de merge.
  if (entry.state === 'MERGED' && !entry.merge_sha) {
    violations.push('MERGED sans merge_sha')
  }

  // DEPLOYING / VERIFYING / LIVE exigent un run de déploiement réel.
  if (['DEPLOYING', 'VERIFYING', 'LIVE'].includes(entry.state)) {
    if (!entry.deployment_run_id) {
      violations.push(`${entry.state} sans deployment_run_id : aucun déploiement réel référencé`)
    }
    if (!entry.deployment_sha) {
      violations.push(`${entry.state} sans deployment_sha`)
    }
  }

  // LIVE : la porte la plus dure. CI verte ≠ production vérifiée.
  if (entry.state === 'LIVE') {
    if (entry.ci_status !== 'success') {
      violations.push(`LIVE exige ci_status=success (reçu : ${entry.ci_status})`)
    }
    if (!entry.deployment_run_id || !entry.deployment_sha) {
      violations.push('LIVE sans preuve de déploiement abouti')
    }
    const missing = requiredDomains.filter((d) => !seen.has(d))
    if (missing.length > 0) {
      violations.push(`LIVE sans les ${requiredDomains.length} domaines vérifiés — manquants : ${missing.join(', ')}`)
    }
    const notLive = domains.filter((d) => requiredDomains.includes(d.domain) && d.status !== 'live')
    for (const d of notLive) {
      violations.push(`domaine non live à l'état LIVE : ${d.domain} (${d.status})`)
    }
    const unproven = domains.filter((d) => d.status === 'live' && !d.evidence)
    for (const d of unproven) {
      violations.push(`domaine live sans preuve observée : ${d.domain} (renseigner evidence)`)
    }
  }

  return { ok: violations.length === 0, violations }
}

function validateLedger(ledger, requiredDomains = REQUIRED_DOMAINS) {
  const violations = []
  const ids = new Set()
  for (const entry of ledger.entries) {
    if (ids.has(entry.task_id)) violations.push(`task_id dupliqué : ${entry.task_id}`)
    ids.add(entry.task_id)
    const res = validateEntry(entry, requiredDomains)
    for (const v of res.violations) violations.push(`[${entry.task_id}] ${v}`)
  }
  return { ok: violations.length === 0, violations }
}

// ─────────────────────────────────────────────────────────────────────────────
// Opérations
// ─────────────────────────────────────────────────────────────────────────────

function normalizeDomain(value) {
  if (!value) throw new Error('--domain attendu : "domaine|status|observed_at|evidence"')
  const [domain, status, observed_at, ...evidence] = String(value).split('|')
  const d = { domain: String(domain || '').trim(), status: String(status || '').trim() }
  if (!REQUIRED_DOMAINS.includes(d.domain)) {
    throw new Error(`domaine inconnu : ${d.domain} (attendu un des 6 : ${REQUIRED_DOMAINS.join(', ')})`)
  }
  if (!DOMAIN_STATUSES.includes(d.status)) {
    throw new Error(`statut de domaine inconnu : ${d.status} (attendu : ${DOMAIN_STATUSES.join(', ')})`)
  }
  if (observed_at) d.observed_at = observed_at
  const ev = evidence.join('|').trim()
  if (ev) d.evidence = ev
  return d
}

function baseEntry({ taskId, title, branch, commitSha, now }) {
  return {
    task_id: taskId,
    repository: REPOSITORY,
    title,
    branch,
    commit_sha: commitSha || null,
    pr_url: null,
    merge_sha: null,
    ci_status: null,
    deployment_run_id: null,
    deployment_sha: null,
    domains_verified: [],
    rollback_ref: null,
    blocked_reason: null,
    state: 'QUEUED',
    created_at: now,
    updated_at: now,
    history: [{ at: now, from: null, to: 'QUEUED', note: 'entrée ouverte' }],
  }
}

function applyPatch(entry, opts, now) {
  if (opts.branch) entry.branch = opts.branch
  if (opts.commitSha) entry.commit_sha = opts.commitSha
  if (opts.prUrl) entry.pr_url = opts.prUrl
  if (opts.mergeSha) entry.merge_sha = opts.mergeSha
  if (opts.ci) entry.ci_status = opts.ci
  if (opts.deploymentRunId) entry.deployment_run_id = opts.deploymentRunId
  if (opts.deploymentSha) entry.deployment_sha = opts.deploymentSha
  if (opts.rollbackRef) entry.rollback_ref = opts.rollbackRef
  if (opts.reason) entry.blocked_reason = opts.reason
  // Une liste non vide remplace la vérification ; une liste VIDE (le cas par
  // défaut de `parseArgv`, qui initialise toujours `domains: []`) ne doit
  // JAMAIS effacer des domaines déjà vérifiés — sinon une entrée en VERIFYING
  // perdait ses preuves et se voyait refuser LIVE (bug terrain 2026-12-03).
  if (opts.domains && opts.domains.length > 0) {
    entry.domains_verified = opts.domains.map(normalizeDomain)
  }
  if (opts.note) {
    entry.history[entry.history.length - 1].note = opts.note
  }
  entry.updated_at = now
}

function opAdd(ledger, opts) {
  if (ledger.entries.some((e) => e.task_id === opts.taskId)) {
    throw new Error(`task_id déjà présent : ${opts.taskId}`)
  }
  const now = new Date().toISOString()
  const entry = baseEntry({ ...opts, now })
  ledger.entries.push(entry)
  return entry
}

function opSet(ledger, opts) {
  const entry = findEntry(ledger, opts.taskId)
  const now = new Date().toISOString()
  const from = entry.state
  const to = opts.state
  const allowed = TRANSITIONS[from] || []
  if (!allowed.includes(to)) {
    throw new Error(
      `Transition interdite ${from} → ${to} (autorisées : ${allowed.join(', ') || 'aucune'}). ` +
      `LIVE et ROLLED_BACK sont terminaux : ouverture via add d'un nouveau task_id.`,
    )
  }
  applyPatch(entry, opts, now)
  entry.state = to
  entry.history.push({ at: now, from, to, note: opts.note || null })
  return entry
}

// ─────────────────────────────────────────────────────────────────────────────
// Rapports
// ─────────────────────────────────────────────────────────────────────────────

function report(ledger) {
  const lines = []
  const byState = new Map()
  for (const e of ledger.entries) byState.set(e.state, (byState.get(e.state) || 0) + 1)
  lines.push(`Delivery ledger — ${ledger.entries.length} entrée(s), MAJ ${ledger.updated_at}`)
  lines.push(`  États : ${STATES.map((s) => `${s}=${byState.get(s) || 0}`).join('  ')}`)
  const live = ledger.entries.filter((e) => e.state === 'LIVE')
  lines.push(`  Livrées LIVE (preuves complètes) : ${live.length}`)
  for (const e of live) {
    lines.push(`    ${e.task_id} — ${e.title} (run ${e.deployment_run_id}, sha ${String(e.deployment_sha).slice(0, 8)}, ${e.domains_verified.length}/6 domaines)`)
  }
  const blocked = ledger.entries.filter((e) => e.state === 'BLOCKED')
  if (blocked.length) {
    lines.push(`  Bloquées : ${blocked.length}`)
    for (const e of blocked) lines.push(`    ${e.task_id} — ${e.blocked_reason}`)
  }
  const wip = ledger.entries.filter((e) => !TERMINAL.includes(e.state) && e.state !== 'BLOCKED')
  if (wip.length) {
    lines.push(`  En cours : ${wip.length}`)
    for (const e of wip) lines.push(`    ${e.task_id} [${e.state}] — ${e.title}`)
  }
  return lines.join('\n')
}

// ─────────────────────────────────────────────────────────────────────────────
// CLI
// ─────────────────────────────────────────────────────────────────────────────

function parseArgv(argv) {
  const opts = { domains: [] }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`valeur manquante pour ${a}`)
      i += 1
      return argv[i]
    }
    if (a === 'add' || a === 'set' || a === 'verify' || a === 'list' || a === 'report') opts.cmd = a
    else if (a === '--task-id') opts.taskId = next()
    else if (a === '--title') opts.title = next()
    else if (a === '--branch') opts.branch = next()
    else if (a === '--commit-sha') opts.commitSha = next()
    else if (a === '--state') opts.state = next()
    else if (a === '--pr-url') opts.prUrl = next()
    else if (a === '--merge-sha') opts.mergeSha = next()
    else if (a === '--ci') opts.ci = next()
    else if (a === '--deployment-run-id') opts.deploymentRunId = next()
    else if (a === '--deployment-sha') opts.deploymentSha = next()
    else if (a === '--rollback-ref') opts.rollbackRef = next()
    else if (a === '--reason') opts.reason = next()
    else if (a === '--note') opts.note = next()
    else if (a === '--domain') opts.domains.push(next())
    else throw new Error(`argument inconnu : ${a}`)
  }
  if (opts.state && !STATES.includes(opts.state)) {
    throw new Error(`--state doit être un de : ${STATES.join(', ')}`)
  }
  if (opts.ci && !CI_STATUSES.includes(opts.ci)) {
    throw new Error(`--ci doit être un de : ${CI_STATUSES.filter(Boolean).join(', ')}`)
  }
  return opts
}

function main() {
  const opts = parseArgv(process.argv.slice(2))
  const ledger = loadLedger()

  if (opts.cmd === 'add') {
    if (!opts.taskId || !opts.title || !opts.branch) {
      throw new Error('add exige --task-id, --title et --branch')
    }
    const entry = opAdd(ledger, opts)
    const res = validateLedger(ledger)
    if (!res.ok) {
      console.error(`Refus d'écriture — ledger invalide :\n - ${res.violations.join('\n - ')}`)
      process.exit(1)
    }
    saveLedger(ledger)
    console.log(`Entrée ouverte : ${entry.task_id} [QUEUED] — ${entry.title}`)
    return
  }

  if (opts.cmd === 'set') {
    if (!opts.taskId || !opts.state) throw new Error('set exige --task-id et --state')
    const entry = opSet(ledger, opts)
    const res = validateLedger(ledger)
    if (!res.ok) {
      console.error(
        `Refus d'écriture — les preuves ne satisfont pas l'état ${entry.state} :\n - ${res.violations.join('\n - ')}`,
      )
      process.exit(1)
    }
    saveLedger(ledger)
    console.log(`${entry.task_id} → ${entry.state}`)
    return
  }

  if (opts.cmd === 'verify' || opts.cmd === 'list' || opts.cmd === 'report' || !opts.cmd) {
    const res = validateLedger(ledger)
    if (opts.cmd === 'verify') {
      if (!res.ok) {
        console.error(`Delivery ledger INVALIDE (${res.violations.length}) :\n - ${res.violations.join('\n - ')}`)
        process.exit(1)
      }
      console.log(`Delivery ledger valide — ${ledger.entries.length} entrée(s), ${ledger.entries.filter((e) => e.state === 'LIVE').length} LIVE prouvée(s)`)
      return
    }
    if (opts.cmd === 'list') {
      for (const e of ledger.entries) {
        console.log(`${e.task_id}\t${e.state}\t${e.title}`)
      }
      return
    }
    console.log(report(ledger))
    if (!res.ok) {
      console.error(`\nATTENTION : ${res.violations.length} violation(s) de preuve dans le ledger.`)
      process.exit(1)
    }
    return
  }

  throw new Error(`commande inconnue : ${opts.cmd} (add | set | verify | list | report)`)
}

if (require.main === module) {
  try {
    main()
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}

module.exports = {
  REPOSITORY,
  REQUIRED_DOMAINS,
  STATES,
  TERMINAL,
  TRANSITIONS,
  CI_STATUSES,
  DOMAIN_STATUSES,
  normalizeDomain,
  validateEntry,
  validateLedger,
  loadLedger,
  baseEntry,
  opAdd,
  opSet,
  report,
}