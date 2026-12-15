#!/usr/bin/env node
/**
 * kpi-funnel-snapshot.cjs — SNAPSHOT KPI SESSION-COHÉRENT du funnel Sargagame
 * (SARG-KPI-DRIVEN-LOOP-20261216-01). READ-ONLY : SELECT Supabase uniquement,
 * aucune écriture, aucune PII en sortie.
 *
 * POURQUOI CE SCRIPT
 *   Le funnel existant compte des ÉVÉNEMENTS : `sg_pass_cta` 31 clics sur
 *   `sg_premium_modal_open` 1 104 ouvertures ressemble à un taux de 2,8 %,
 *   mais ces nombres sont gonflés par les flushs répétés du même buffer
 *   cumulatif et par quelques sessions pathologiques (une session a ouvert le
 *   paywall 1 200 fois sur 7 jours mesurés). Ce script ne compte que des
 *   SESSIONS (sid distinct, présence par session) et vérifie la chaîne.
 *
 * DÉNOMINATEUR HONNÊTE
 *   `sg_session_start` n'est PAS le dénominateur : une grande partie des
 *   visiteurs consent après le premier événement. Le dénominateur est le sid
 *   distinct du résumé de session `sg_session` (params.d), hors bot/démo.
 *   Le résumé est un buffer cumulatif plafonné à 120 événements : les
 *   sessions au cap sont comptées et signalées (pas silencieusement).
 *
 * LIMITES CONNUES (affichées dans le rapport, jamais masquées)
 *   - `sg_conversion` est une déclaration client après retour Mollie : ce
 *     n'est PAS une preuve de paiement ni d'accès Premium. La preuve serveur
 *     (Mollie / payment_grants) est hors de ce script → NOT_VERIFIED.
 *   - Aucune dimension appareil/UA dans analytics_events : le mobile est
 *     NOT_VERIFIED (les champs `de`/`scr` du résumé sont de la télémétrie de
 *     frustration, pas un appareil ; `vh` est un identifiant visiteur haché).
 *   - GA4 n'est pas lu ici (NOT_VERIFIED).
 *
 * USAGE
 *   node scripts/measurement/kpi-funnel-snapshot.cjs --days=7 \
 *       --out=scripts/measurement/reports/kpi-funnel-<date>.md \
 *       --json-out=scripts/measurement/reports/kpi-funnel-<date>.json
 *
 *   # 7 jours après une correction : même commande + comparaison
 *   node scripts/measurement/kpi-funnel-snapshot.cjs --days=7 \
 *       --baseline=scripts/measurement/reports/kpi-funnel-<date>.json
 *
 * SOURCE DE DONNÉES (une seule requise)
 *   SUPABASE_ACCESS_TOKEN                 → Management API, SQL SELECT unique
 *   SUPABASE_URL + SUPABASE_SERVICE_KEY   → REST PostgREST
 *   --source=sql|rest pour forcer.
 *   --rows-file=<jsonl>                  → hors réseau : lignes BRUTES
 *                                          {event, params, ts, island} une par
 *                                          ligne (même forme que la source),
 *                                          pour valider le pipeline en local.
 *
 * GARDE-FOUS
 *   - SQL construit uniquement en SELECT/WITH, refusé sinon (seconde ligne) ;
 *   - fenêtre refusée si elle finit dans le futur (--allow-incomplete pour forcer) ;
 *   - sortie déterministe à données identiques hors `generated_at` ;
 *   - aucune valeur de params (sid, hostname, email…) n'est rendue.
 */

'use strict'

const fs = require('fs')
const path = require('path')

const SCRIPT_VERSION = 1
const SUMMARY_EVENT = 'sg_session'
const EV_CAP = 120 // src/Sargasses_PROD.jsx : _sgc.buf.ev.length < 120
const DAY_MS = 86400000
const REGION_IDS = ['mq', 'gp', 'puntacana', 'florida', 'rivieramaya', 'tulum']

// Groupes d'événements du funnel (noms exacts du front). Un groupe = un cran.
const GROUPS = Object.freeze({
  map: ['sg_map_open', 'sg_home_hero_map_click'],
  beach: ['sg_beach_open'],
  verdict: ['sg_verdict_scan_view', 'sg_verdict_confirm'],
  alt: ['sg_chasse_nearby_pick', 'sg_chasse_card_open', 'sg_planb_view', 'sg_next_suggest_click'],
  paywall: ['sg_premium_modal_open', 'sg_paywall_view', 'pricing_view'],
  cta: ['sg_pass_cta', 'sg_premium_modal_cta', 'CTA_click', 'sg_premium_banner_cta'],
  checkout: ['sg_checkout_started', 'sg_checkout_redirect', 'checkout_started'],
  conversion: ['sg_conversion'],
  paywall_close: ['sg_premium_modal_close'],
  payment_failed: ['sg_payment_failed', 'sg_pay_onsite_error', 'sg_pay_onsite_fail'],
})

/**
 * Étapes du funnel. `prev` = étape exigée en plus de soi-même (chaîne
 * récursive). E (alternative) est une BRANCHE : F (paywall) exige C (fiche
 * ouverte), pas E, parce que le paywall s'ouvre aussi depuis la carte, le
 * bandeau ou le hero. Le rapport l'explique.
 */
const STEPS = Object.freeze([
  { key: 'A', id: 'sessions', label: 'Sessions éligibles (hors bot/démo)', group: null },
  { key: 'B', id: 'map', label: 'Carte atteinte', group: 'map', prev: 'A' },
  { key: 'C', id: 'beach', label: 'Fiche plage ouverte', group: 'beach', prev: 'B' },
  { key: 'D', id: 'verdict', label: 'Verdict vu', group: 'verdict', prev: 'C' },
  { key: 'E', id: 'alt', label: 'Alternative / comparaison (branche)', group: 'alt', prev: 'D' },
  { key: 'F', id: 'paywall', label: 'Paywall ouvert (depuis une fiche)', group: 'paywall', prev: 'C' },
  { key: 'G', id: 'cta', label: 'CTA cliqué', group: 'cta', prev: 'F' },
  { key: 'H', id: 'checkout', label: 'Checkout commencé', group: 'checkout', prev: 'G' },
  { key: 'I', id: 'conversion', label: 'Paiement confirmé (déclaré client)', group: 'conversion', prev: 'H' },
  { key: 'J', id: 'premium', label: 'Premium activé (preuve serveur)', group: null, prev: null,
    notVerified: 'Aucune source serveur joinable à une session dans Supabase : Mollie et payment_grants sont hors script. sg_conversion reste une déclaration client.' },
])

const SQL_EVENTS = Array.from(new Set([SUMMARY_EVENT, ...Object.values(GROUPS).flat()])).sort()

// ───────────────────────────── utilitaires ─────────────────────────────

function parseIso(value, label) {
  const ms = Date.parse(String(value || ''))
  if (!Number.isFinite(ms)) throw new Error(`${label} invalide (ISO 8601 attendu) : ${value}`)
  return ms
}

function iso(ms) {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function parseArgs(argv) {
  const out = {}
  for (const raw of argv) {
    if (!raw.startsWith('--')) throw new Error(`argument inattendu : ${raw}`)
    const body = raw.slice(2)
    const eq = body.indexOf('=')
    if (eq === -1) out[body] = true
    else out[body.slice(0, eq)] = body.slice(eq + 1)
  }
  return out
}

function intArg(value, fallback, label) {
  if (value == null) return fallback
  const n = parseInt(String(value), 10)
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label} doit être un entier > 0`)
  return n
}

function round(x, d = 4) {
  if (x == null || !Number.isFinite(x)) return null
  const f = 10 ** d
  return Math.round(x * f) / f
}

/** Fenêtre glissante [since, until) ; refusée si incomplète (fin dans le futur). */
function resolveWindow(opts = {}) {
  const now = opts.now != null ? opts.now : Date.now()
  let until, since
  if (opts.since || opts.until) {
    if (!opts.since || !opts.until) throw new Error('--since et --until vont ensemble')
    since = parseIso(opts.since, '--since')
    until = parseIso(opts.until, '--until')
  } else {
    const days = intArg(opts.days, 7, '--days')
    until = now
    since = until - days * DAY_MS
  }
  if (until <= since) throw new Error('--until doit être après --since')
  return { since: iso(since), until: iso(until), complete: until <= now }
}

// ───────────────────────────── SQL ─────────────────────────────

/**
 * Garde-fou : une seule instruction SELECT/WITH, aucun mot-clé d'écriture hors
 * littéraux. Le script ne construit que des SELECT ; la garde est une seconde
 * ligne de défense (jamais d'écriture Supabase/D1).
 */
function assertReadOnlySql(sql) {
  const text = String(sql || '')
  if (!/^\s*(select|with)\b/i.test(text)) throw new Error('SQL refusé : SELECT/WITH attendu')
  const noLiterals = text
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, '""')
    .replace(/--[^\n]*/g, ' ')
  if (noLiterals.includes(';')) throw new Error('SQL refusé : une seule instruction')
  if (/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|merge|call|do)\b/i.test(noLiterals)) {
    throw new Error('SQL refusé : mot-clé d’écriture détecté')
  }
  return text
}

/** Projection minimale : résumés tronqués + champs utiles des événements. */
function buildSql({ since, until }) {
  const s = iso(parseIso(since, 'since'))
  const u = iso(parseIso(until, 'until'))
  const list = SQL_EVENTS.map((e) => `'${e.replace(/'/g, "''")}'`).join(', ')
  return assertReadOnlySql(`
select event, island, ts,
  case when event = '${SUMMARY_EVENT}' then jsonb_build_object('d', jsonb_build_object(
    'sid', params->'d'->'sid',
    'region', params->'d'->'region',
    'bot', params->'d'->'bot',
    'demo', params->'d'->'demo',
    'ts', params->'d'->'ts',
    'reason', params->'d'->'reason',
    'ev', coalesce((
      select jsonb_agg(jsonb_build_object('e', ev->>'e', 't', ev->'t'))
      from jsonb_array_elements(
        case when jsonb_typeof(params->'d'->'ev') = 'array' then params->'d'->'ev' else '[]'::jsonb end
      ) ev
    ), '[]'::jsonb)
  ))
  else jsonb_build_object('sid', params->'sid', 'hostname', params->'hostname') end as params
from public.analytics_events
where ts >= '${s}' and ts < '${u}'
  and (event = '${SUMMARY_EVENT}' or event in (${list}))
order by ts asc`)
}

// ───────────────────────── normalisation des lignes ─────────────────────────

function asString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

function asNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function asFlag(value) {
  return value === 1 || value === '1' || value === true || value === 'true'
}

/** Ligne brute → forme normalisée identique pour les adaptateurs REST et SQL. */
function normalizeRow(row) {
  const event = asString(row && row.event)
  const params = row && row.params && typeof row.params === 'object' && !Array.isArray(row.params) ? row.params : {}
  if (event === SUMMARY_EVENT) {
    const d = params.d
    const base = { kind: 'summary', event, island: asString(row.island), ts: asString(row.ts), sid: '', region: '', bot: false, demo: false, bufferTs: null, reason: '', ev: [] }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return { ...base, invalid: 'd_scalar' }
    const sid = asString(d.sid)
    const ev = Array.isArray(d.ev)
      ? d.ev.filter((x) => x && asString(x.e) !== '').map((x) => ({ e: asString(x.e), t: asNumber(x.t) }))
      : null
    return {
      ...base,
      sid,
      region: asString(d.region).toLowerCase(),
      bot: asFlag(d.bot),
      demo: asFlag(d.demo),
      bufferTs: asNumber(d.ts),
      reason: asString(d.reason),
      ev: ev || [],
      invalid: ev === null ? 'ev_scalar' : (sid ? null : 'sid_missing'),
    }
  }
  const sidRaw = params.sid
  return {
    kind: 'event',
    event,
    island: asString(row.island),
    ts: asString(row.ts),
    sid: asString(sidRaw),
    sidState: sidRaw === false ? 'false' : (sidRaw == null ? 'absent' : (asString(sidRaw) ? 'present' : 'invalid')),
    hostname: asString(params.hostname).toLowerCase(),
  }
}

// ───────────────────────── agrégation (pure) ─────────────────────────

/** Sessions depuis les résumés, flushs répétés dédupliqués par (sid, bufferTs). */
function buildSessions(rows) {
  const quality = {
    rows_total: rows.length,
    summary_rows: 0,
    event_rows: 0,
    invalid_summaries: 0,
    duplicate_flushes: 0,
    buffer_groups: 0,
    buffer_conflicts: 0,
    ev_not_monotonic_loads: 0,
    sid_missing_summaries: 0,
  }
  const best = new Map() // `${sid}|${bufferTs}` → meilleur résumé (le plus complet)
  for (const row of rows) {
    if (row.kind !== 'summary') { quality.event_rows++; continue }
    quality.summary_rows++
    if (row.invalid === 'd_scalar' || row.invalid === 'sid_missing') { quality.invalid_summaries++; quality.sid_missing_summaries++; continue }
    if (row.invalid === 'ev_scalar') quality.invalid_summaries++
    const key = `${row.sid}|${row.bufferTs == null ? 'na' : row.bufferTs}`
    const prev = best.get(key)
    if (!prev) { best.set(key, row); continue }
    quality.duplicate_flushes++
    if (row.ev.length > prev.ev.length) best.set(key, row)
    else if (row.ev.length === prev.ev.length && JSON.stringify(prev.ev) !== JSON.stringify(row.ev)) quality.buffer_conflicts++
  }
  quality.buffer_groups = best.size
  const sessions = new Map()
  for (const row of best.values()) {
    let s = sessions.get(row.sid)
    if (!s) {
      s = { sid: row.sid, regions: new Set(), bot: false, demo: false, loads: [], events: new Set(), capped: false }
      sessions.set(row.sid, s)
    }
    s.bot = s.bot || row.bot
    s.demo = s.demo || row.demo
    if (row.region) s.regions.add(row.region)
    if (row.ev.length >= EV_CAP) s.capped = true
    s.loads.push({ bufferTs: row.bufferTs, reason: row.reason, ev: row.ev })
    for (const x of row.ev) s.events.add(x.e)
    for (let i = 1; i < row.ev.length; i++) {
      const a = row.ev[i - 1].t
      const b = row.ev[i].t
      if (a != null && b != null && b < a) { quality.ev_not_monotonic_loads++; break }
    }
  }
  for (const s of sessions.values()) {
    s.region = s.regions.size === 1 ? Array.from(s.regions)[0] : (s.regions.size === 0 ? 'unknown' : 'conflict')
    if (s.region !== 'unknown' && s.region !== 'conflict' && !REGION_IDS.includes(s.region)) s.region = 'unknown'
  }
  return { sessions: Array.from(sessions.values()), quality }
}

function groupHas(session, group) {
  return GROUPS[group].some((e) => session.events.has(e))
}

/** Prérequis récursifs d'une étape (chaîne de `prev`). */
function prerequisites(step) {
  const out = []
  let cur = step.prev
  while (cur) {
    const s = STEPS.find((x) => x.key === cur)
    if (!s) break
    if (s.group) out.push(s)
    cur = s.prev
  }
  return out
}

/**
 * Compte les sessions de chaque étape. `raw` = présence libre du groupe ;
 * `chained` = présence EXIGEANT les prérequis (garantit ≤ 100 %).
 */
function tally(sessions) {
  const count = (fn) => sessions.filter(fn).length
  const raw = {}
  const chained = {}
  for (const step of STEPS) {
    if (!step.group) { raw[step.key] = null; chained[step.key] = null; continue }
    raw[step.key] = count((s) => groupHas(s, step.group))
    const pre = prerequisites(step)
    chained[step.key] = count((s) => groupHas(s, step.group) && pre.every((p) => groupHas(s, p.group)))
  }
  chained.A = sessions.length
  return { A: sessions.length, raw, chained }
}

/** IC 95 % de Wilson pour k/n. null si n = 0 (NOT_VERIFIED). */
function wilson(k, n, z = 1.96) {
  if (!Number.isFinite(n) || n <= 0) return null
  const p = k / n
  const z2 = z * z
  const den = 1 + z2 / n
  const center = (p + z2 / (2 * n)) / den
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / den
  return [Math.max(0, center - half), Math.min(1, center + half)]
}

/**
 * Distribution des ouvertures de paywall par session (expose les outliers).
 * Mesure par CHARGEMENT (buffer) puis maximum : le buffer est une séquence
 * (50 occurrences = 50 ouvertures réelles), mais les flushs successifs sont
 * cumulatifs (additionner les chargements compterait plusieurs fois les mêmes).
 */
function paywallOpenDistribution(sessions) {
  const counts = sessions.map((s) => Math.max(0, ...s.loads.map((l) => l.ev.filter((x) => GROUPS.paywall.includes(x.e)).length)))
  const sorted = counts.slice().sort((a, b) => a - b)
  const q = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))] : 0)
  const sum = counts.reduce((a, b) => a + b, 0)
  return {
    sessions: counts.length,
    total_events: sum,
    mean: counts.length ? round(sum / counts.length, 2) : null,
    p50: q(0.5), p90: q(0.9), p99: q(0.99),
    max: sorted.length ? sorted[sorted.length - 1] : 0,
    sessions_over_20: counts.filter((n) => n > 20).length,
    sessions_zero: counts.filter((n) => n === 0).length,
  }
}

/** Agrégat complet d'une fenêtre. rows = formes normalisées. */
function aggregate(rows, window = {}) {
  const { sessions, quality } = buildSessions(rows)
  const eligible = sessions.filter((s) => !s.bot && !s.demo)
  const t = tally(eligible)

  const steps = STEPS.map((step) => {
    if (!step.group) {
      const isPremium = step.key === 'J'
      return {
        key: step.key, id: step.id, label: step.label,
        sessions: isPremium ? null : t.chained[step.key],
        sessions_raw: isPremium ? null : t.raw[step.key],
        rate_prev: null, rate_a: isPremium ? null : 1,
        ci95_prev: null,
        status: isPremium ? 'NOT_VERIFIED' : 'OK',
        reason: step.notVerified,
      }
    }
    const pre = prerequisites(step)
    const prevStep = step.prev ? STEPS.find((x) => x.key === step.prev) : null
    const den = prevStep ? t.chained[prevStep.key] : null
    const k = t.chained[step.key]
    const ci = den ? wilson(k, den) : null
    return {
      key: step.key, id: step.id, label: step.label,
      sessions: k, sessions_raw: t.raw[step.key],
      rate_prev: den ? round(k / den) : null,
      rate_a: round(t.raw[step.key] / t.chained.A),
      ci95_prev: ci,
      status: den ? 'OK' : 'NOT_VERIFIED',
      prerequisites: pre.map((p) => p.key),
    }
  })

  const byRegion = {}
  for (const region of REGION_IDS) {
    const subset = eligible.filter((s) => s.region === region)
    if (!subset.length) { byRegion[region] = { sessions: 0, status: 'NOT_VERIFIED' }; continue }
    const rt = tally(subset)
    byRegion[region] = {
      sessions: subset.length,
      steps: Object.fromEntries(STEPS.filter((s) => s.group).map((s) => [s.key, { raw: rt.raw[s.key], chained: rt.chained[s.key] }])),
      indicators: Object.fromEntries(indicatorsFrom(rt).map((i) => [i.id, { num: i.numerator, den: i.denominator, value: i.value, status: i.status }])),
    }
  }
  byRegion.unknown = eligible.filter((s) => s.region === 'unknown').length
  byRegion.conflict = eligible.filter((s) => s.region === 'conflict').length

  // Contrôle croisé avec les événements top-level (univers consenti seulement).
  const topSids = new Set(rows.filter((r) => r.kind === 'event' && r.sid).map((r) => r.sid))
  const summarySids = new Set(eligible.map((s) => s.sid))
  let overlap = 0
  for (const sid of topSids) if (summarySids.has(sid)) overlap++

  const dataQuality = {
    ...quality,
    sessions: sessions.length,
    sessions_bot: sessions.filter((s) => s.bot).length,
    sessions_demo: sessions.filter((s) => s.demo).length,
    sessions_eligible: eligible.length,
    sessions_capped_ev: eligible.filter((s) => s.capped).length,
    sessions_region_conflict: eligible.filter((s) => s.region === 'conflict').length,
    sessions_region_unknown: eligible.filter((s) => s.region === 'unknown').length,
    summaries_per_session: sessions.length ? round(quality.summary_rows / sessions.length, 2) : null,
    bot_share: sessions.length ? round(sessions.filter((s) => s.bot).length / sessions.length) : null,
    top_level: {
      distinct_sids: topSids.size,
      overlap_with_summary: overlap,
      sids_without_summary: topSids.size - overlap,
      note: 'Le sid top-level n’existe qu’après consentement ; le résumé de session n’a pas ce biais. Comparer les taux, jamais les volumes bruts.',
    },
  }

  return {
    window: { since: window.since || null, until: window.until || null },
    data_quality: dataQuality,
    funnel: {
      steps,
      indicators: indicatorsFrom(t),
      diagnostics: { paywall_opens_per_session: paywallOpenDistribution(eligible) },
      note: 'Dénominateurs = SESSIONS (sid distinct). E (alternative) est une branche ; F exige la fiche (C), pas E.',
    },
    by_region: byRegion,
    by_device: {
      status: 'NOT_VERIFIED',
      reason: 'Aucun champ appareil/UA dans analytics_events. `de`/`scr` du résumé sont de la télémétrie de frustration (JSON DOM/dwell), `vh` est un identifiant visiteur haché, pas un viewport. GA4 n’est pas lu.',
    },
  }
}

/** Indicateurs de passage (numérateur / dénominateur + IC Wilson). */
function indicatorsFrom(t) {
  const defs = [
    { id: 'I1', label: 'Carte atteinte / sessions', step: 'B', den: 'A' },
    { id: 'I2', label: 'Fiche ouverte / carte atteinte', step: 'C', den: 'B' },
    { id: 'I3', label: 'Verdict vu / fiche ouverte', step: 'D', den: 'C' },
    { id: 'I4', label: 'Alternative-comparaison / verdict (branche)', step: 'E', den: 'D' },
    { id: 'I5', label: 'Paywall ouvert / fiche ouverte', step: 'F', den: 'C' },
    { id: 'I6', label: 'CTA cliqué / paywall ouvert', step: 'G', den: 'F' },
    { id: 'I7', label: 'Checkout commencé / CTA cliqué', step: 'H', den: 'G' },
    { id: 'I8', label: 'Conversion déclarée / checkout (pas une preuve)', step: 'I', den: 'H' },
  ]
  return defs.map((d) => {
    const num = t.chained[d.step]
    const den = t.chained[d.den]
    const ok = Number.isFinite(num) && Number.isFinite(den) && den > 0
    return {
      id: d.id, label: d.label,
      numerator: ok ? num : null, denominator: ok ? den : null,
      value: ok ? round(num / den) : null,
      ci95: ok ? wilson(num, den) : null,
      status: ok ? 'OK' : 'NOT_VERIFIED',
    }
  })
}

// ───────────────────────── comparaison avant/après ─────────────────────────

function erf(x) {
  // Abramowitz & Stegun 7.1.26, précision ~1.5e-7
  const sign = x < 0 ? -1 : 1
  const ax = Math.abs(x)
  const t = 1 / (1 + 0.3275911 * ax)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax)
  return sign * y
}

function normalCdf(x) {
  return 0.5 * (1 + erf(x / Math.SQRT2))
}

function twoProportionTest(k1, n1, k2, n2) {
  if (!n1 || !n2) return null
  const p1 = k1 / n1
  const p2 = k2 / n2
  const se = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2)
  if (!se) return { delta_pp: round((p2 - p1) * 100, 2), relative: null, z: null, p_value: null, ci95_diff: null }
  const z = (p2 - p1) / se
  return {
    delta_pp: round((p2 - p1) * 100, 2),
    relative: p1 > 0 ? round((p2 - p1) / p1) : null,
    z: round(z, 2),
    p_value: round(2 * (1 - normalCdf(Math.abs(z))), 4),
    ci95_diff: [round((p2 - p1) - 1.96 * se), round((p2 - p1) + 1.96 * se)],
  }
}

/**
 * Compare le snapshot courant à une baseline JSON.
 * Alerte seulement si une baisse RELATIVE ≥ alertDrop %, avec les DEUX
 * dénominateurs ≥ minDen (sinon NOT_SIGNIFICANT : on ne crie pas sur du bruit).
 */
function compareReports(before, after, opts = {}) {
  const alertDrop = opts.alertDrop != null ? opts.alertDrop : 25
  const minDen = opts.minDen != null ? opts.minDen : 20
  const b = Object.fromEntries((before.funnel ? before.funnel.indicators : before.indicators || []).map((i) => [i.id, i]))
  const a = Object.fromEntries((after.funnel ? after.funnel.indicators : after.indicators || []).map((i) => [i.id, i]))
  return Object.keys(b).map((id) => {
    const x = b[id]
    const y = a[id]
    if (!x || !y || x.status !== 'OK' || y.status !== 'OK') {
      return { id, label: (x && x.label) || id, verdict: 'NOT_VERIFIED', reason: 'un dénominateur est nul dans au moins une fenêtre' }
    }
    const test = twoProportionTest(x.numerator, x.denominator, y.numerator, y.denominator)
    const lowN = x.denominator < minDen || y.denominator < minDen
    let verdict = 'NO_SIGNIFICANT_CHANGE'
    if (lowN) verdict = 'NOT_SIGNIFICANT'
    else if (test && test.relative != null && test.relative * 100 <= -alertDrop) verdict = 'ALERT_DROP'
    else if (test && test.relative != null && test.relative * 100 >= alertDrop) verdict = 'IMPROVED'
    return {
      id, label: x.label,
      before: x.value, after: y.value,
      before_num_den: [x.numerator, x.denominator], after_num_den: [y.numerator, y.denominator],
      ...test, verdict,
    }
  })
}

// ───────────────────────── rendu Markdown ─────────────────────────

const pct = (x) => (x == null ? 'NOT_VERIFIED' : `${(x * 100).toFixed(2)} %`)
const ci = (c) => (c ? `[${(c[0] * 100).toFixed(1)} ; ${(c[1] * 100).toFixed(1)}]` : 'n/a')

function renderMarkdown(report) {
  const L = []
  const m = report.meta
  L.push(`# Snapshot KPI funnel Sargagame`)
  L.push('')
  L.push(`- Généré : ${m.generated_at}`)
  L.push(`- Fenêtre : [${report.window.since} → ${report.window.until})`)
  L.push(`- Source données : ${m.source}`)
  L.push(`- Version script : v${m.script_version}`)
  L.push('')
  L.push('> Lecture seule. Aucune PII. Comptages par SESSION (sid distinct), jamais par événement.')
  L.push('')

  const q = report.data_quality
  L.push('## Qualité des données')
  L.push('')
  L.push('| Contrôle | Valeur |')
  L.push('|---|---|')
  L.push(`| Lignes lues | ${q.rows_total} |`)
  L.push(`| Résumés de session | ${q.summary_rows} |`)
  L.push(`| Événements top-level | ${q.event_rows} |`)
  L.push(`| Sessions (sid distincts) | ${q.sessions} |`)
  L.push(`| Sessions éligibles (hors bot/démo) | ${q.sessions_eligible} |`)
  L.push(`| Sessions bot / démo exclues | ${q.sessions_bot} / ${q.sessions_demo} |`)
  L.push(`| Part de bots | ${pct(q.bot_share)} |`)
  L.push(`| Résumés en double (même buffer re-flushé) | ${q.duplicate_flushes} |`)
  L.push(`| Résumés invalides / conflits de buffer | ${q.invalid_summaries} / ${q.buffer_conflicts} |`)
  L.push(`| Sessions au cap d’événements (${EV_CAP}) | ${q.sessions_capped_ev} |`)
  L.push(`| Sessions région inconnue / conflit | ${q.sessions_region_unknown} / ${q.sessions_region_conflict} |`)
  L.push(`| Résumés / session | ${q.summaries_per_session} |`)
  L.push(`| sid top-level (consentis) / sans résumé | ${q.top_level.distinct_sids} / ${q.top_level.sids_without_summary} |`)
  L.push('')

  L.push('## Funnel par étape (sessions)')
  L.push('')
  L.push('| Étape | Sessions (chaînées) | Présence brute | Taux / étape préc. | Taux / A | IC 95 % (/ préc.) | Statut |')
  L.push('|---|---|---|---|---|---|---|')
  for (const s of report.funnel.steps) {
    L.push(`| ${s.key} · ${s.label} | ${s.sessions == null ? 'n/a' : s.sessions} | ${s.sessions_raw == null ? 'n/a' : s.sessions_raw} | ${pct(s.rate_prev)} | ${pct(s.rate_a)} | ${ci(s.ci95_prev)} | ${s.status}${s.reason ? ` — ${s.reason}` : ''} |`)
  }
  L.push('')
  const d = report.funnel.diagnostics.paywall_opens_per_session
  L.push(`- Ouvertures de paywall par session : moyenne ${d.mean}, p50 ${d.p50}, p90 ${d.p90}, p99 ${d.p99}, max ${d.max} ; ${d.sessions_over_20} session(s) > 20 ouvertures, ${d.sessions_zero}/${d.sessions} sans aucune. Les totaux d’ÉVÉNEMENTS sont dominés par quelques sessions pathologiques : décider sur la présence par session, jamais sur le total d’événements.`)
  L.push('')

  L.push('## Indicateurs de passage')
  L.push('')
  L.push('| # | Indicateur | Num | Dén | Valeur | IC 95 % | Statut |')
  L.push('|---|---|---|---|---|---|---|')
  for (const i of report.funnel.indicators) {
    L.push(`| ${i.id} | ${i.label} | ${i.numerator == null ? 'n/a' : i.numerator} | ${i.denominator == null ? 'n/a' : i.denominator} | ${pct(i.value)} | ${ci(i.ci95)} | ${i.status} |`)
  }
  L.push('')

  L.push('## Par région')
  L.push('')
  L.push('| Région | Sessions | Fiche | Paywall | CTA | Checkout |')
  L.push('|---|---|---|---|---|---|')
  for (const region of REGION_IDS) {
    const r = report.by_region[region]
    if (!r || r.status === 'NOT_VERIFIED') { L.push(`| ${region} | 0 | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED | NOT_VERIFIED |`); continue }
    const f = r.steps
    L.push(`| ${region} | ${r.sessions} | ${f.C.chained} | ${f.F.chained} | ${f.G.chained} | ${f.H.chained} |`)
  }
  L.push(`| (région inconnue) | ${report.by_region.unknown} | | | | |`)
  L.push(`| (région en conflit) | ${report.by_region.conflict} | | | | |`)
  L.push('')

  L.push('## Par appareil')
  L.push('')
  L.push(`**${report.by_device.status}** — ${report.by_device.reason}`)
  L.push('')

  if (report.comparison) {
    L.push('## Comparaison avant/après (descriptive, non causale)')
    L.push('')
    L.push(`Seuils : alerte si baisse relative ≥ ${report.comparison.alert_drop} % ET les deux dénominateurs ≥ ${report.comparison.min_den}.`)
    L.push('')
    L.push('| # | Indicateur | Avant | Après | Δ points | Relatif | p (exploratoire) | Verdict |')
    L.push('|---|---|---|---|---|---|---|---|')
    for (const c of report.comparison.rows) {
      L.push(`| ${c.id} | ${c.label} | ${pct(c.before)} | ${pct(c.after)} | ${c.delta_pp == null ? 'n/a' : `${c.delta_pp} pts`} | ${c.relative == null ? 'n/a' : `${(c.relative * 100).toFixed(1)} %`} | ${c.p_value == null ? 'n/a' : c.p_value} | ${c.verdict} |`)
    }
    L.push('')
  }

  L.push('## Limites')
  L.push('')
  for (const n of report.limits) L.push(`- ${n}`)
  L.push('')
  return L.join('\n')
}

function buildLimits(report) {
  return [
    'sg_conversion est une déclaration client (retour Mollie) : ce n’est PAS une preuve de paiement ni d’accès Premium. La preuve serveur (Mollie, payment_grants) est hors de ce script → « Premium activé » reste NOT_VERIFIED.',
    'Le résumé de session est un buffer cumulatif plafonné à 120 événements : une session longue peut perdre un événement tardif (les sessions au cap sont comptées dans le rapport).',
    'Aucune dimension appareil/UA dans analytics_events : la segmentation mobile est NOT_VERIFIED (GA4 seulement, non lu ici).',
    'Le sid top-level n’existe qu’après consentement ; le résumé de session n’a pas ce biais. Les volumes des deux univers ne sont pas comparables, seulement les taux.',
    'Les sessions sans résumé de session (sid top-level seul) sont exclues du funnel : le rapport en affiche le nombre.',
    'Avant/après = descriptif : saisonnalité, campagnes et autres livraisons ne sont pas contrôlés. L’échelle de trafic (~1 200 sessions éligibles / 7 j) rend les petits écarts indétectables : lire l’IC, pas seulement le Δ.',
    report.meta && report.meta.source_note ? report.meta.source_note : '',
  ].filter(Boolean)
}

// ───────────────────────── sources de données ─────────────────────────

function projectRef(env) {
  if (env.SUPABASE_PROJECT_REF) return env.SUPABASE_PROJECT_REF
  const url = String(env.SUPABASE_URL || '')
  const m = url.match(/^https?:\/\/([a-z0-9]+)\.supabase\.co/i)
  if (m) return m[1]
  throw new Error('référence projet introuvable : SUPABASE_PROJECT_REF ou SUPABASE_URL requis')
}

function chooseSource(env, forced) {
  if (forced === 'sql' || forced === 'rest') return forced
  if (env.SUPABASE_ACCESS_TOKEN) return 'sql'
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) return 'rest'
  throw new Error('aucune source : SUPABASE_ACCESS_TOKEN (Management API) ou SUPABASE_URL + SUPABASE_SERVICE_KEY (REST) requis')
}

async function fetchWindow(env, window, source) {
  if (source === 'sql') {
    const ref = projectRef(env)
    const sql = buildSql(window)
    const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: sql }),
      signal: AbortSignal.timeout(180000),
    })
    if (!res.ok) throw new Error(`Management API HTTP ${res.status} (${await res.text().catch(() => '')})`)
    const rows = await res.json()
    if (!Array.isArray(rows)) throw new Error('réponse SQL inattendue (objet au lieu de tableau)')
    return rows.map(normalizeRow)
  }
  const base = String(env.SUPABASE_URL).replace(/\/$/, '')
  const key = env.SUPABASE_SERVICE_KEY
  const headers = { apikey: key, Authorization: `Bearer ${key}` }
  const out = []
  const fetchAll = async (filter) => {
    for (let from = 0; ; from += 1000) {
      const q = `select=event,island,params,ts&${filter}&ts=gte.${encodeURIComponent(window.since)}&ts=lt.${encodeURIComponent(window.until)}&order=ts.asc`
      const res = await fetch(`${base}/rest/v1/analytics_events?${q}`, {
        headers: { ...headers, Range: `${from}-${from + 999}` },
        signal: AbortSignal.timeout(120000),
      })
      if (!res.ok) throw new Error(`REST HTTP ${res.status} (${await res.text().catch(() => '')})`)
      const batch = await res.json()
      if (!Array.isArray(batch) || !batch.length) return
      out.push(...batch)
      if (batch.length < 1000) return
    }
  }
  await fetchAll(`event=eq.${SUMMARY_EVENT}`)
  const others = SQL_EVENTS.filter((e) => e !== SUMMARY_EVENT).map((e) => `"${e}"`).join(',')
  await fetchAll(`event=in.(${others})`)
  return out.map(normalizeRow)
}

// ───────────────────────── entrée principale ─────────────────────────

async function main(argv) {
  const args = parseArgs(argv)
  const now = args.now ? parseIso(args.now, '--now') : Date.now()
  const window = resolveWindow({ ...args, now })
  if (!window.complete && !args['allow-incomplete']) {
    throw new Error(`fenêtre non terminée (fin ${window.until}) : --allow-incomplete pour forcer`)
  }
  const source = args['rows-file'] ? 'rows-file' : chooseSource(process.env, args.source)
  const report = {
    meta: {
      script_version: SCRIPT_VERSION,
      generated_at: iso(now),
      source,
      source_note: source === 'rows-file'
        ? 'Entrée --rows-file (lignes normalisées) : aucun accès réseau dans cette exécution.'
        : '',
    },
    window,
    data_quality: null, funnel: null, by_region: null, by_device: null,
    comparison: null,
    limits: [],
  }
  let rows
  if (source === 'rows-file') {
    const raw = fs.readFileSync(path.resolve(args['rows-file']), 'utf8')
    rows = raw.split('\n').filter(Boolean).map((l) => normalizeRow(JSON.parse(l)))
  } else {
    rows = await fetchWindow(process.env, window, source)
  }
  const agg = aggregate(rows, window)
  Object.assign(report, agg)
  if (args.baseline) {
    const before = JSON.parse(fs.readFileSync(path.resolve(args.baseline), 'utf8'))
    const alertDrop = intArg(args['alert-drop'], 25, '--alert-drop')
    const minDen = intArg(args['min-den'], 20, '--min-den')
    report.comparison = { alert_drop: alertDrop, min_den: minDen, rows: compareReports(before, report, { alertDrop, minDen }) }
  }
  report.limits = buildLimits(report)
  const md = renderMarkdown(report)
  if (args.out) {
    const p = path.resolve(args.out)
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, md)
    console.log(`[kpi] rapport écrit ${p}`)
  }
  if (args['json-out']) {
    const p = path.resolve(args['json-out'])
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, JSON.stringify(report, null, 2))
    console.log(`[kpi] JSON écrit ${p}`)
  }
  if (!args.out && !args['json-out']) console.log(md)
  else {
    const s = Object.fromEntries(report.funnel.steps.map((x) => [x.key, x.sessions]))
    console.log(`[kpi] sessions=${report.data_quality.sessions_eligible} A=${s.A} B=${s.B} C=${s.C} D=${s.D} E=${s.E} F=${s.F} G=${s.G} H=${s.H} I=${s.I}`)
    if (report.comparison) {
      for (const c of report.comparison.rows) {
        if (c.verdict === 'ALERT_DROP') console.log(`[kpi] ALERTE baisse ${c.id} ${c.label} : ${(c.relative * 100).toFixed(1)} %`)
      }
    }
  }
  return report
}

module.exports = {
  SCRIPT_VERSION, SUMMARY_EVENT, EV_CAP, GROUPS, STEPS, SQL_EVENTS, REGION_IDS,
  parseArgs, resolveWindow, wilson, round, assertReadOnlySql, buildSql, normalizeRow,
  buildSessions, tally, prerequisites, indicatorsFrom, aggregate,
  twoProportionTest, compareReports, renderMarkdown, chooseSource,
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => { console.error('[kpi] erreur:', e && e.message); process.exit(1) })
}
