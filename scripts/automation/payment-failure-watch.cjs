#!/usr/bin/env node
'use strict'

/**
 * payment-failure-watch.cjs — Veille ÉCHECS DE PAIEMENT (email fondateur).
 *
 * POURQUOI CE SCRIPT
 *   Le front émet `sg_payment_failed` + `sg_pay_onsite_error` à chaque paiement
 *   refusé / non confirmé (src/lib/use-pay-gateway.js, src/PremiumModal.jsx).
 *   Ces événements sont écrits dans analytics_events et Lus par PERSONNE :
 *   les 14 échecs du 2026-12-09 (HTTP 400 Mollie) sont restés invisibles —
 *   chacun est un panier perdu et un client qui repart sans son pass.
 *   Ce script ferme la boucle track → détecte → alerte.
 *
 * COMMENT (et ce qu'il ne fait PAS)
 *   - LECTURE SEULE : un SELECT PostgREST sur public.analytics_events, fenêtre
 *     glissante (--hours, défaut 6 h), 500 lignes max. Aucune écriture métier,
 *     aucun prix, aucune connexion à une caisse (Mollie/Stripe ne sont PAS
 *     appelés : la clé MOLLIE_API_KEY n'est pas lue ici). Le script ne peut
 *     donc ni créer un paiement, ni débiter, ni révoquer un accès.
 *   - DÉDOUBLONNAGE par empreinte SHA-256 (16 hex) de l'`id` d'événement :
 *     un échec n'alerte qu'une fois, même si le script tourne toutes les 30 min.
 *     L'état (data/payment-failure-watch-seen.json) ne contient QUE des
 *     empreintes + des horodatages — jamais d'email, de sid, de prix ni de
 *     donnée de paiement. État borné (MAX_HASHES derniers).
 *   - 1er RUN = LIGNE DE BASE (grâce d'installation) : les échecs déjà présents
 *     dans la fenêtre sont COMPTÉS et affichés, pas envoyés — on n'annonce pas
 *     rétroactivement 3 semaines d'historique le jour de l'installation.
 *   - LISTE BLANCHE de champs affichables : seuls plan, provider, method,
 *     http_status et reason sortent de `params`. sid / hostname / source /
 *     message / email sont jetés AVANT tout rendu (RGPD by design). Un `reason`
 *     contenant un email ou un long numérique (numéro de carte partiellment
 *     renvoyé par un prestataire) est assaini avant affichage.
 *   - ÉCHEC BRUYANT, jamais silencieux : si Supabase est injoignable ou la clé
 *     absente, le script sort en code 1 (run CI rouge) — c'est l'inverse du
 *     défaut qu'il corrige (« les échecs existaient, personne ne les voyait »).
 *
 * USAGE
 *   node scripts/automation/payment-failure-watch.cjs                # dry-run
 *   node scripts/automation/payment-failure-watch.cjs --send         # envoie
 *   node scripts/automation/payment-failure-watch.cjs --hours=24 --max=200
 *
 * CLÉS : SUPABASE_URL + SUPABASE_SERVICE_KEY (lecture), SMTP_PASS (envoi).
 * Le même secret SUPABASE_SERVICE_KEY est déjà utilisé par daily-copernicus,
 * sales-lifecycle-emails et relance-gap (aucun nouveau secret à créer).
 */

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { sendEmail, mailReady } = require('./lib/email-send.cjs')

// bridge .env → process.env (exécution locale), comme les autres scripts automation
for (const k of ['SMTP_PASS', 'SMTP_USER', 'SMTP_HOST', 'SMTP_PORT', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY']) {
  if (!process.env[k]) {
    try {
      const t = fs.readFileSync(path.join(__dirname, '../../.env'), 'utf8')
      const m = t.match(new RegExp('^' + k + '=([^\r\n]+)', 'm'))
      if (m) process.env[k] = m[1].trim()
    } catch { /* pas de .env : les variables d'environnement suffisent en CI */ }
  }
}

// ───────────────────────────── configuration ─────────────────────────────

/** Événements RÉELLEMENT émis par le front. `sg_pay_onsite_fail` n'existe que
 *  dans la liste blanche (src/Sargasses_PROD.jsx) : aucun track() ne l'appelle,
 *  l'inclure compterait un échec qui n'arrive jamais. */
const EVENTS = ['sg_payment_failed', 'sg_pay_onsite_error']

/**
 * Champs de `params` dont l'affichage est autorisé. Tout le reste (sid,
 * hostname, source, message, email, consent…) est jeté AVANT tout rendu :
 * l'email qui part vers la boîte fondateur ne doit contenir aucune donnée de
 * session ni de paiement.
 */
const SAFE_PARAM_KEYS = ['plan', 'provider', 'method', 'http_status', 'reason']

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://rswdmjtdzrucqzzukfmd.supabase.co'
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || ''
const DATA_DIR = path.join(__dirname, 'data')
const SEEN_FILE = path.join(DATA_DIR, 'payment-failure-watch-seen.json')
const TO = process.env.FOUNDER_EMAIL || process.env.ALERT_TO || 'yacovassaraf@gmail.com'
const FROM = 'Sargasses Paiement <alerte@sargasses-martinique.com>'

const MAX_HASHES = 1000 // état borné : les N dernières empreintes gardées
const DEFAULT_HOURS = 6
const ROW_LIMIT = 500
const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/g
const LONG_NUM_RE = /\d[\d\s-]{6,}\d/g // 8 chiffres et + : un éventuel numéro de carte

// ───────────────────────── fonctions pures (testables) ─────────────────────────

/** Empreinte courte et stable d'un id d'événement (jamais l'id en clair). */
function hashId(id) {
  return crypto.createHash('sha256').update(`sg-payfail:${String(id)}`).digest('hex').slice(0, 16)
}

function parseArgs(argv) {
  const out = { send: false, hours: DEFAULT_HOURS, max: ROW_LIMIT }
  for (const raw of argv) {
    if (raw === '--send') { out.send = true; continue }
    const m = /^--([a-z-]+)=(.+)$/.exec(raw)
    if (!m) throw new Error(`argument inattendu : ${raw}`)
    if (m[1] === 'hours') out.hours = parseInt(m[2], 10)
    else if (m[1] === 'max') out.max = parseInt(m[2], 10)
    else throw new Error(`option inconnue : --${m[1]}`)
  }
  if (!Number.isFinite(out.hours) || out.hours <= 0) throw new Error('--hours doit être un entier > 0')
  if (!Number.isFinite(out.max) || out.max <= 0) throw new Error('--max doit être un entier > 0')
  return out
}

/** Requête PostgREST en lecture seule : 2 événements, fenêtre, tri desc. */
function buildQuery({ sinceIso, limit = ROW_LIMIT }) {
  const since = encodeURIComponent(String(sinceIso))
  return [
    'select=id,event,island,ts,params',
    `event=in.(${EVENTS.join(',')})`,
    `ts=gte.${since}`,
    'order=ts.desc',
    `limit=${limit}`,
  ].join('&')
}

function sinceIsoFrom(nowIso, hours) {
  const ms = Date.parse(nowIso) - hours * 3600000
  if (!Number.isFinite(ms)) throw new Error(`horodatage invalide : ${nowIso}`)
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** Assainit un texte libre venant du front (un message Mollie peut tout contenir). */
function sanitizeText(value, max = 80) {
  const raw = value == null ? '' : String(value)
  return raw
    .replace(EMAIL_RE, '[email masque]')
    .replace(LONG_NUM_RE, '[nombre masque]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

/**
 * Ligne Supabase → forme affichable. LISTE BLANCHE : `_h` (empreinte) et les 5
 * clés SAFE_PARAM_KEYS seulement. Un sid, hostname, source, message ou email
 * présent dans params ne sortent jamais de cette fonction.
 */
function projectRow(row) {
  const event = String((row && row.event) || '').trim()
  let params = row && row.params
  if (typeof params === 'string') { try { params = JSON.parse(params) } catch { params = {} } }
  if (!params || typeof params !== 'object' || Array.isArray(params)) params = {}
  const out = {
    id: row && row.id != null ? String(row.id) : '',
    event,
    island: String((row && row.island) || '').trim() || 'inconnue',
    ts: String((row && row.ts) || ''),
  }
  for (const k of SAFE_PARAM_KEYS) {
    if (params[k] != null && params[k] !== '') out[k] = sanitizeText(params[k], k === 'reason' ? 80 : 30)
  }
  out._h = out.id ? hashId(out.id) : ''
  return out
}

/** Fusionne les empreintes : les nouvelles devant, état borné à MAX_HASHES. */
function mergeHashes(freshHashes, knownHashes, max = MAX_HASHES) {
  const merged = []
  const seenset = new Set()
  for (const h of [...freshHashes, ...knownHashes]) {
    if (!h || seenset.has(h)) continue
    seenset.add(h)
    merged.push(h)
    if (merged.length >= max) break
  }
  return merged
}

/**
 * Cœur de la décision. `state` = contenu du fichier d'état (null = 1er run).
 * Retourne le mode (baseline / alert / quiet), les événements JAMAIS alertés et
 * le nouvel état d'empreintes (aucune PII : uniquement des hash + horodatages).
 */
function evaluate({ rows, state, nowIso }) {
  const picked = Array.isArray(rows) ? rows.map(projectRow).filter((r) => r.id) : []
  const known = state && Array.isArray(state.hashes) ? state.hashes : null
  if (!known) {
    return {
      mode: 'baseline',
      fresh: [],
      knownCount: picked.length,
      rowsInWindow: picked.length,
      newState: { baselineAt: nowIso, hashes: mergeHashes(picked.map((r) => r._h), []) },
    }
  }
  const seen = new Set(known)
  const fresh = picked.filter((r) => !seen.has(r._h))
  return {
    mode: fresh.length ? 'alert' : 'quiet',
    fresh,
    knownCount: picked.length - fresh.length,
    rowsInWindow: picked.length,
    newState: { baselineAt: (state && state.baselineAt) || nowIso, hashes: mergeHashes(fresh.map((r) => r._h), known) },
  }
}

/** Agrège une liste d'événements projetés : échecs réels vs doublure technique. */
function summarize(events) {
  const byRegion = {}
  let failed = 0
  let errors = 0
  for (const e of events) {
    const isError = e.event === 'sg_pay_onsite_error'
    if (isError) errors += 1
    else failed += 1
    const key = e.island.toLowerCase()
    const bucket = byRegion[key] || (byRegion[key] = { failed: 0, errors: 0, total: 0 })
    if (isError) bucket.errors += 1
    else bucket.failed += 1
    bucket.total += 1
  }
  return { failed, errors, total: events.length, byRegion }
}

/** Régions triées par volume décroissant (déterministe). */
function rankedRegions(summary) {
  return Object.entries(summary.byRegion)
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]))
}

function formatTs(tsIso) {
  const ms = Date.parse(tsIso)
  if (!Number.isFinite(ms)) return String(tsIso || '?')
  try {
    return new Date(ms).toLocaleString('fr-FR', {
      timeZone: 'America/Martinique', dateStyle: 'short', timeStyle: 'short',
    })
  } catch {
    return new Date(ms).toISOString().replace('T', ' ').slice(0, 16)
  }
}

function eventLine(e) {
  const bits = [formatTs(e.ts), e.island, e.event]
  if (e.plan) bits.push(`pass ${e.plan}`)
  if (e.http_status) bits.push(`HTTP ${e.http_status}`)
  if (e.method) bits.push(e.method)
  if (e.reason) bits.push(`« ${e.reason} »`)
  return bits.join(' · ')
}

function subjectFor(summary, hours) {
  const top = rankedRegions(summary)[0]
  const head = summary.failed > 0
    ? `${summary.failed} échec(s) de paiement`
    : `${summary.errors} erreur(s) technique(s) de paiement`
  return `[Sargasses] Paiement : ${head} en ${hours}h${top ? ` — ${top[0]}` : ''}`
}

/** Sujet + HTML de l'alerte. Aucune donnée de session : que des compteurs et
 *  des champs de la liste blanche (plan / provider / http_status / reason). */
function renderEmail({ fresh, summary, hours, sinceIso }) {
  const lines = fresh.slice(0, 40).map(eventLine)
  const regions = rankedRegions(summary)
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;font-weight:600">${k}</td><td style="padding:4px 12px 4px 0">${v.failed}</td><td style="padding:4px 0">${v.errors}</td></tr>`)
    .join('')
  const html = `<div style="font-family:system-ui;max-width:600px;margin:0 auto;padding:20px">
  <h2 style="margin:0 0 4px;font-size:18px;color:#b91c1c">${summary.total} nouvel(aux) événement(s) de paiement en échec</h2>
  <p style="font-size:13px;color:#555;margin:0 0 14px">${summary.failed} paiement(s) refusé(s) ou non confirmé(s) · ${summary.errors} erreur(s) technique(s) · fenêtre ${hours}h (depuis ${formatTs(sinceIso)})</p>
  <table style="font-size:13px;color:#333;border-collapse:collapse;margin:0 0 14px">
    <tr><td style="padding:2px 12px 2px 0;color:#888">Île</td><td style="padding:2px 12px 2px 0;color:#888">Échecs</td><td style="padding:2px 0;color:#888">Erreurs techniques</td></tr>
    ${regions}
  </table>
  <p style="font-size:12px;color:#888;margin:0 0 6px">Détail (${lines.length} affiché(s), plus récent d'abord)</p>
  <ul style="font-size:13px;line-height:1.7;padding-left:18px;margin:0 0 14px;color:#333">${lines.map((l) => `<li>${l}</li>`).join('')}</ul>
  <p style="font-size:13px;color:#444;border-top:1px solid #eee;padding-top:10px">
    Chaque échec est un pass non livré. Le client voit la bannière « rien n'a été débité » et peut réessayer
    (<code>?payretry=1</code>) ; ces tentatives sont aussi reprises par la relance checkout automatique.
    Un <strong>HTTP 500</strong> répété = bug serveur à traiter avant tout le reste ; un <strong>HTTP 400</strong> massif
    sur une île = refas bancaires ciblés (3-D Secure / carte) — à confirmer côté dashboard Mollie.
  </p>
  <p style="font-size:11px;color:#999;margin-top:8px">Auto-veille paiement · analytics_events en lecture seule · aucune donnée de session dans cet email</p>
</div>`
  return { subject: subjectFor(summary, hours), html }
}

// ───────────────────────── accès Supabase (lecture seule) ─────────────────────────

function loadJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return fallback }
}

function svcHeaders() {
  return { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
}

async function fetchFailures({ sinceIso, limit }) {
  if (!SERVICE_KEY) {
    // Échec bruyant ; jamais un skip silencieux (c'est le défaut qu'on corrige).
    throw new Error('SUPABASE_SERVICE_KEY absent — lecture analytics_events impossible')
  }
  const url = `${SUPABASE_URL}/rest/v1/analytics_events?${buildQuery({ sinceIso, limit })}`
  const res = await fetch(url, { headers: svcHeaders(), signal: AbortSignal.timeout(20000) })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Supabase HTTP ${res.status} (${body.slice(0, 120)})`)
  }
  const rows = await res.json().catch(() => [])
  if (!Array.isArray(rows)) throw new Error('réponse Supabase inattendue (objet au lieu de tableau)')
  return rows
}

// ───────────────────────── entrée principale ─────────────────────────

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const DO_SEND = args.send === true
  const hours = args.hours
  const now = new Date()
  const nowIso = now.toISOString()
  const since = sinceIsoFrom(nowIso, hours)
  const state = loadJson(SEEN_FILE, null)

  const rows = await fetchFailures({ sinceIso: since, limit: args.max })
  const result = evaluate({ rows, state, nowIso })
  const summary = summarize(result.fresh)

  console.log('=== payment-failure-watch ===', DO_SEND ? 'SEND' : 'DRY-RUN')
  console.log(`  fenêtre ${hours}h · lus ${result.rowsInWindow} · déjà alertés ${result.knownCount} · nouveaux ${result.fresh.length}`)

  if (result.mode === 'baseline') {
    console.log(`  1er run : ligne de base posée — ${result.rowsInWindow} échec(s) déjà dans la fenêtre, NON envoyés (grâce d'installation).`)
    return { sent: false, reason: 'baseline' }
  }
  if (!result.fresh.length) {
    console.log('  RAS — aucun nouvel échec depuis la dernière alerte.')
    return { sent: false, reason: 'quiet' }
  }

  console.log(`  ⚠️ ${summary.failed} échec(s) de paiement · ${summary.errors} erreur(s) technique(s)`)
  for (const [region, v] of rankedRegions(summary)) console.log(`   • ${region} — ${v.failed} échec(s) / ${v.errors} erreur(s)`)
  for (const e of result.fresh.slice(0, 20)) console.log(`   ${eventLine(e)}`)

  if (!DO_SEND) {
    console.log('\nDRY-RUN — rien envoyé. --send pour envoyer.')
    return { sent: false, reason: 'dry-run' }
  }
  if (!mailReady()) {
    console.error('SMTP_PASS absent — pas d\'envoi.')
    return { sent: false, reason: 'no-smtp' }
  }

  const { subject, html } = renderEmail({ fresh: result.fresh, summary, hours, sinceIso: since })
  const { error } = await sendEmail({
    from: FROM, to: TO, subject, html,
    preheader: `${summary.failed} échec(s) de paiement · ${summary.errors} erreur(s) technique(s) en ${hours}h`,
  })
  if (error) {
    console.error(`SMTP error: ${error.message}`)
    process.exitCode = 1
    return { sent: false, reason: 'smtp' }
  }

  // L'état n'avance QU'après un envoi réussi : un échec SMTP sera retenté au
  // prochain run au lieu d'être perdu.
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(SEEN_FILE, JSON.stringify({ ...result.newState, lastSentAt: nowIso }, null, 2))
  } catch (e) {
    console.error(`écriture état impossible (${e.message}) — l'alerte repartira au prochain run.`)
    process.exitCode = 1
    return { sent: false, reason: 'state-write' }
  }
  console.log(`  Alerte envoyée à ${TO}`)
  return { sent: true, reason: 'sent' }
}

module.exports = {
  EVENTS, SAFE_PARAM_KEYS, MAX_HASHES, DEFAULT_HOURS, ROW_LIMIT,
  hashId, parseArgs, buildQuery, sinceIsoFrom, sanitizeText, projectRow, mergeHashes,
  evaluate, summarize, rankedRegions, eventLine, subjectFor, renderEmail,
}

if (require.main === module) {
  main().catch((e) => {
    console.error('[payment-failure-watch] erreur:', e && e.message)
    process.exit(1)
  })
}