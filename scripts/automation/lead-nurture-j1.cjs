#!/usr/bin/env node
/**
 * lead-nurture-j1.cjs — NURTURE J+1 des leads `public.leads` (Supabase).
 *
 * Audit 2026-01-01 : submitLead() écrit DEUX sinks en parallèle —
 *   1. Apps Script → Google Sheet 'emails' → fetch-subscribers.cjs →
 *      data/subscribers.json → welcome-email.cjs + drip-email.cjs (J0/J3/J7/J14)
 *   2. Supabase `public.leads` (src/supabasePhotos.js saveLead, RLS insert-only
 *      anon, lecture service_role) — prévu « si Apps Script échoue, le lead
 *      survit »… mais AUCUN script ne lisait cette table : ces leads n'avaient
 *      JAMAIS de suivi email.
 *
 * Ce script = le maillon manquant, en mode FILET DE SÉCURITÉ : il ne cible que
 * les leads que le pipeline Sheet ne couvre PAS déjà :
 *   - email absent de subscribers.json (quand le fichier est présent — il est
 *     gitignoré, fetché au runtime/CI ; son absence ne bloque pas : les fichiers
 *     d'état commités suffisent) ;
 *   - hash absent de welcome-sent / drip-sent / cold-reengage-sent /
 *     welcome-paid* / relance-gap-sent (déjà touchés par un autre email) ;
 *   - pas bounced, pas désabonné (flag subscribers.json), pas email de test,
 *     pas source B2B (b2b_* → drip-b2b-email.cjs).
 *
 * Email unique « voici votre verdict plage » (CTA carte gratuite, localisé
 * FR/EN/ES selon la région), J+1 après la capture. Zéro donnée inventée : le
 * seul chiffre affiché est le nombre réel de plages propres mesuré dans
 * public/api/copernicus (même source que welcome-email.cjs).
 *
 * Gardes quota (mêmes que cold-lead-reengage / relance-gap) : dry-run par
 * défaut (--send requis), plafond --max=40/run, throttle 500 ms, dedup hashé
 * RGPD dans data/lead-nurture-sent.json (flush incrémental), List-Unsubscribe
 * one-click via lib/email-send.cjs, trackingId first-party.
 *
 * Env : SUPABASE_SERVICE_KEY (obligatoire), SUPABASE_URL (optionnel),
 *       SMTP_PASS (obligatoire pour --send).
 * Usage : node scripts/automation/lead-nurture-j1.cjs           # dry-run
 *         node scripts/automation/lead-nurture-j1.cjs --send    # envoie
 *         --min-age-h=20 --max-age-d=14 --max=40
 */
'use strict'

const fs = require('fs')
const path = require('path')
const { emailHash, logId } = require('./lib/email-hash.cjs')
const { sendEmail, brandHeader, mailReady, makeTrackingId } = require('./lib/email-send.cjs')
const { getAllRegions, getRegionByDomain } = require('../../regions/index.cjs')

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://rswdmjtdzrucqzzukfmd.supabase.co'
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || ''

const args = process.argv.slice(2)
const numArg = (name, dflt) => { const a = args.find(x => x.startsWith(`--${name}=`)); const v = a ? parseInt(a.split('=')[1], 10) : NaN; return Number.isFinite(v) ? v : dflt }
const SEND = args.includes('--send')
const MIN_AGE_H = numArg('min-age-h', 20)   // < 20 h = trop tôt (welcome J0 pas encore passé)
const MAX_AGE_D = numArg('max-age-d', 14)   // > 14 j = un « J+1 » serait un mensonge de cadence
const MAX = numArg('max', 40)               // plafond d'envois par run (boîte SMTP mutualisée)
const THROTTLE_MS = 500
const PAGE = 1000

const DATA = path.join(__dirname, 'data')
const SENT_PATH = path.join(DATA, 'lead-nurture-sent.json')
const BOUNCED_PATH = path.join(DATA, 'bounced-emails.json')
const SUBSCRIBERS_PATH = path.join(DATA, 'subscribers.json')
// Fichiers d'état des autres séquences — un hash présent = lead DÉJÀ touché.
const PRIOR_STATE_FILES = [
  'welcome-sent.json', 'drip-sent.json', 'cold-reengage-sent.json',
  'welcome-paid-sent.json', 'welcome-paid-mollie-sent.json', 'relance-gap-sent.json',
]
const WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec'
const unsubUrl = (email, island) => `${WEBHOOK_URL}?action=unsubscribe&email=${encodeURIComponent(email)}&island=${encodeURIComponent(island || '')}`

const REGIONS = getAllRegions()
const REGION_BY_ID = Object.fromEntries(REGIONS.map(r => [r.id, r]))
const SARG_PATH = path.join(__dirname, '../../public/api/copernicus/sargassum.json')
const BEACHES_PATH = path.join(__dirname, '../../public/data/beaches-list.json')
const COPERNICUS_DIR = path.join(__dirname, '../../public/api/copernicus')

const isTestEmail = e => /^test@|(\+test@)|@(test|example)\./i.test(e || '')
const isB2BSource = s => /b2b|pro|hotel|hôtel/i.test(s || '')
const isUnsub = s => s.unsubscribed === true || s.unsubscribed === 1 || /^(1|true|yes|y|oui)$/i.test(String(s.unsubscribed || '').trim())

const loadJson = (p, dflt) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return dflt } }
const saveJson = (p, d) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(d, null, 2)) }
// Les fichiers d'état stockent des hashes RGPD ; les entrées legacy en clair sont
// hashées en mémoire (réécrit hashé à la prochaine sauvegarde — même pattern que
// welcome-email.cjs / drip-email.cjs).
const hashedSet = (arr) => new Set((Array.isArray(arr) ? arr : []).map(e => String(e).includes('@') ? emailHash(e) : e))
// drip-sent.json / lead-nurture-sent.json sont des OBJETS {hash: record}.
const hashedKeys = (obj) => {
  const out = new Set()
  for (const k of Object.keys(obj || {})) out.add(k.includes('@') ? emailHash(k) : k)
  return out
}
const svcHeaders = extra => Object.assign({ apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY }, extra || {})

/** Région d'un lead : hostname d'abord (le plus précis), sinon island. */
function regionForLead(lead) {
  const byDomain = lead && lead.domain ? getRegionByDomain(lead.domain) : null
  if (byDomain) return byDomain
  const id = String((lead && (lead.island || lead.region)) || 'mq').toLowerCase()
  return REGION_BY_ID[id] || REGION_BY_ID.mq
}

/** Nombre réel de plages « clean » pour la région (donnée publique, jamais inventée).
 *  MQ/GP partagent public/api/copernicus/sargassum.json (préfixe gp- pour GP) ;
 *  les nouvelles régions ont leur propre sargassum.json. 0 si donnée absente. */
function cleanCountFor(region) {
  try {
    const isCore = region.id === 'mq' || region.id === 'gp'
    const p = isCore ? SARG_PATH : path.join(COPERNICUS_DIR, region.id, 'sargassum.json')
    const d = loadJson(p, null)
    if (!d || !Array.isArray(d.levels)) return 0
    return d.levels.filter(l => l.status === 'clean'
      && (region.id !== 'gp' || String(l.id).startsWith('gp-'))
      && (region.id !== 'mq' || !String(l.id).startsWith('gp-'))).length
  } catch { return 0 }
}

const T = {
  fr: {
    subject: clean => clean > 0 ? `Votre verdict plage du jour est là 🌅` : `Votre verdict plage du jour est là 🌅`,
    kicker: 'Le Veilleur',
    title: 'Voici votre verdict plage.',
    sub: 'Mesuré au satellite cette nuit — pas deviné.',
    p1: 'Vous avez laissé votre email pour ne plus deviner la plage du jour. La carte reste gratuite : elle vous dit, plage par plage, s\'il y a du sargasse ou non.',
    statLabel: 'plages propres en ce moment',
    cta: 'Voir la carte du jour',
    foot: 'La carte est gratuite, sans compte. Le Pass (prévision 7 jours + alertes) est un paiement unique, sans abonnement.',
    unsub: 'Se désabonner',
  },
  en: {
    subject: () => `Your beach verdict for today is here 🌅`,
    kicker: 'The Watcher',
    title: 'Here is your beach verdict.',
    sub: 'Measured by satellite overnight — not guessed.',
    p1: 'You left your email to stop guessing the beach of the day. The map stays free: it tells you, beach by beach, whether sargassum is there or not.',
    statLabel: 'sargassum-free beaches right now',
    cta: 'See today\'s map',
    foot: 'The map is free, no account needed. The Pass (7-day forecast + alerts) is a one-time payment, no subscription.',
    unsub: 'Unsubscribe',
  },
  es: {
    subject: () => `Tu veredicto de playa de hoy está aquí 🌅`,
    kicker: 'El Vigía',
    title: 'Aquí está tu veredicto de playa.',
    sub: 'Medido por satélite esta noche — no adivinado.',
    p1: 'Dejaste tu email para no adivinar la playa del día. El mapa sigue gratis: te dice, playa por playa, si hay sargazo o no.',
    statLabel: 'playas sin sargazo ahora mismo',
    cta: 'Ver el mapa de hoy',
    foot: 'El mapa es gratis, sin cuenta. El Pase (pronóstico de 7 días + alertas) es un pago único, sin suscripción.',
    unsub: 'Darse de baja',
  },
}

/** Email J+1 « verdict plage » — brandHeader + 1 chiffre réel + CTA carte. */
function buildEmail(region, email, island) {
  const lang = region.primaryLang === 'es' ? 'es' : region.primaryLang === 'en' ? 'en' : 'fr'
  const t = T[lang]
  const domain = region.domain || 'sargasses-martinique.com'
  const cleanCount = cleanCountFor(region)
  const name = region.name || domain
  const from = `${lang === 'es' ? 'Sargazo' : lang === 'en' ? 'Sargassum' : 'Sargasses'} ${name} <alerte@sargasses-martinique.com>`
  const mapUrl = `https://${domain}/?utm_source=email&utm_medium=lead_nurture_j1&utm_campaign=sargasses`
  const stat = cleanCount > 0
    ? `<div style="text-align:center;margin-bottom:18px;padding:16px;background:rgba(34,197,94,.06);border-radius:12px">
        <div style="font-size:32px;font-weight:800;color:#16A34A">${cleanCount}</div>
        <div style="font-size:13px;color:#686868;margin-top:2px">${t.statLabel} ${name}</div>
      </div>` : ''
  const html = `${brandHeader(t.kicker, t.title, t.sub)}
  <div style="background:#fff;padding:24px 22px;font-size:15px;line-height:1.6;color:#1d2b3a">
    ${stat}
    <p style="margin:0 0 18px">${t.p1}</p>
    <div style="text-align:center;margin:22px 0">
      <a href="${mapUrl}" style="display:inline-block;background:linear-gradient(158deg,#FFE47A,#FFC72C,#E89400);color:#0D0D0D;font-weight:800;text-decoration:none;padding:14px 30px;border-radius:12px">${t.cta} →</a>
    </div>
    <p style="font-size:12px;color:#8a97a5;margin:0">${t.foot} · ${domain}</p>
  </div>
  <p style="text-align:center;font-size:11px;color:#aaa;margin:8px 0 20px">
    <a href="${unsubUrl(email, island)}" style="color:#aaa">${t.unsub}</a>
  </p>`
  return { from, subject: t.subject(cleanCount), html, preheader: t.sub }
}

/** Lecture paginée de public.leads (service_role — RLS insert-only anon). */
async function fetchLeads(minIso, maxIso) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const q = `created_at=gte.${encodeURIComponent(minIso)}&created_at=lte.${encodeURIComponent(maxIso)}` +
      `&select=id,email,island,source,domain,created_at&order=created_at.asc`
    let res
    try {
      res = await fetch(`${SUPABASE_URL}/rest/v1/leads?${q}`, {
        headers: svcHeaders({ Range: `${from}-${from + PAGE - 1}` }),
        signal: AbortSignal.timeout(30000),
      })
    } catch (e) { console.warn('[lead-nurture] fetch error:', e && e.message); break }
    if (!res.ok) { console.warn(`[lead-nurture] HTTP ${res.status}: ${await res.text().catch(() => '')}`); break }
    const batch = await res.json().catch(() => [])
    if (!Array.isArray(batch) || !batch.length) break
    rows.push(...batch)
    if (batch.length < PAGE) break
  }
  return rows
}

async function main() {
  console.log(`=== Lead nurture J+1 (public.leads Supabase) === mode=${SEND ? 'SEND' : 'DRY-RUN'} | fenêtre ${MIN_AGE_H}h–${MAX_AGE_D}j | max ${MAX} | smtp=${mailReady() ? 'ok' : 'ABSENT'}`)
  if (!SERVICE_KEY) { console.log('[lead-nurture] SUPABASE_SERVICE_KEY manquant — skip'); return }
  if (SEND && !mailReady()) { console.error('SMTP_PASS manquant — impossible d\'envoyer (--send).'); process.exit(1) }

  const now = Date.now()
  const minIso = new Date(now - MAX_AGE_D * 864e5).toISOString()
  const maxIso = new Date(now - MIN_AGE_H * 3600e3).toISOString()
  const rows = await fetchLeads(minIso, maxIso)
  console.log(`[lead-nurture] ${rows.length} lead(s) dans la fenêtre.`)
  if (!rows.length) return

  // Dédup par email (plusieurs sources possibles) — on garde la plus ancienne.
  const byEmail = new Map()
  for (const r of rows) {
    const em = String(r.email || '').trim().toLowerCase()
    if (!em || !em.includes('@') || isTestEmail(em)) continue
    const h = emailHash(em)
    if (!byEmail.has(h) || String(r.created_at) < String(byEmail.get(h).created_at)) {
      byEmail.set(h, { ...r, email: em })
    }
  }

  // Exclusions : déjà touchés par une autre séquence + bounced + désabonnés.
  const excludedHashes = new Set()
  for (const f of PRIOR_STATE_FILES) {
    const d = loadJson(path.join(DATA, f), null)
    if (!d) continue
    const keys = Array.isArray(d) ? hashedSet(d) : hashedKeys(d)
    for (const k of keys) excludedHashes.add(k)
  }
  const bounced = hashedSet(loadJson(BOUNCED_PATH, []))
  // subscribers.json = pipeline Sheet. Présent → on exclut les emails qu'il
  // couvre déjà (welcome+drip garantis) ET on récupère les désabonnés.
  const subs = loadJson(SUBSCRIBERS_PATH, null)
  const covered = new Set(), unsubscribed = new Set()
  if (subs) {
    const list = Array.isArray(subs) ? subs : (subs.subscribers || Object.values(subs || {}))
    for (const s of list) {
      if (!s || !s.email) continue
      const h = emailHash(s.email)
      covered.add(h)
      if (isUnsub(s)) unsubscribed.add(h)
    }
  } else {
    console.log('[lead-nurture] subscribers.json absent — exclusions limited aux fichiers d\'état commités (welcome/drip/etc.).')
  }
  for (const h of bounced) excludedHashes.add(h)

  const sent = loadJson(SENT_PATH, {})
  const eligible = []
  let stats = { test: 0, b2b: 0, covered: 0, prior: 0, unsub: 0, sent: 0 }
  for (const [h, lead] of byEmail) {
    if (bounced.has(h)) { stats.prior++; continue }
    if (isB2BSource(lead.source)) { stats.b2b++; continue }
    if (covered.has(h)) { stats.covered++; continue }
    if (excludedHashes.has(h)) { stats.prior++; continue }
    if (unsubscribed.has(h)) { stats.unsub++; continue }
    if (sent[h]) { stats.sent++; continue }
    eligible.push({ h, lead })
  }
  console.log(`[lead-nurture] dédup: ${byEmail.size} unique(s) | éligibles: ${eligible.length} | exclus: b2b=${stats.b2b} couverts-sheet=${stats.covered} déjà-touchés/bounced=${stats.prior} désabo=${stats.unsub} déjà-nurturés=${stats.sent}`)
  if (!eligible.length) return

  let done = 0, fail = 0
  for (const { h, lead } of eligible) {
    if (done >= MAX) { console.log(`Plafond ${MAX} atteint — relance plus tard (idempotent).`); break }
    const region = regionForLead(lead)
    const island = region.id.toUpperCase()
    const { from, subject, html, preheader } = buildEmail(region, lead.email, island)
    if (!SEND) {
      console.log(`  ~ [dry] ${logId(lead.email)} (${island}, src=${lead.source || '?'}) « ${subject} »`)
      done++
      continue
    }
    try {
      const { error } = await sendEmail({
        from, to: lead.email, subject, html, preheader,
        unsubUrl: unsubUrl(lead.email, island),
        trackingId: makeTrackingId('lead_nurture_j1', lead.email),
      })
      if (error) { console.log(`  x ${logId(lead.email)}: ${error.message}`); fail++; continue }
      sent[h] = { date: new Date().toISOString(), island, source: lead.source || '' }
      saveJson(SENT_PATH, sent) // flush incrémental (anti re-spam si crash mid-run)
      done++
      console.log(`  + ${logId(lead.email)} (${island}) J+1 envoyé`)
      try {
        await fetch(WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ type: 'email_tracking', to: lead.email, subject, email_type: 'lead_nurture_j1', island, status: 'sent', source: lead.source || '', date: new Date().toISOString() }) })
      } catch {}
      await new Promise(res => setTimeout(res, THROTTLE_MS))
    } catch (e) { console.log(`  x ${logId(lead.email)}: ${e.message}`); fail++ }
  }
  if (SEND) saveJson(SENT_PATH, sent)
  console.log(`Done. ${SEND ? done + ' email(s) envoyé(s)' : done + ' candidat(s) (dry-run)'}${fail ? ` · ${fail} échec(s)` : ''}.`)
}

if (require.main === module) main().catch(e => { console.error('ERREUR:', e.message); process.exit(1) })
module.exports = { buildEmail, regionForLead, cleanCountFor, T }
