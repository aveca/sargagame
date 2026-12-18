#!/usr/bin/env node
/**
 * Daily Stats Check — reads metrics from Apps Script backend
 * and logs them for monitoring. Run after each ERDDAP update.
 *
 * Reads from: Apps Script ?action=stats
 * Writes to:  scripts/automation/data/daily-metrics.json
 */
const fs = require('fs')
const path = require('path')
const https = require('https')

const STATS_URL = 'https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec?action=stats'
const FUNNEL_URL = 'https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec?action=funnel'
const EMAIL_STATS_URL = 'https://script.google.com/macros/s/AKfycbwkV1tQSEmrZ_zFPcIHBXh1EidFy16z72lx6ztABtVp4Ae3AikFHeGwN6JFMccbpoU07w/exec?action=email_stats'
const METRICS_PATH = path.join(__dirname, 'data', 'daily-metrics.json')
const SARG_PATH = path.join(__dirname, '../../public/api/copernicus/sargassum.json')

// Timeout APPS SCRIPT — mesuré LIVE 2026-12-02 : `?action=funnel` répond en
// 35-48 s CHAÎNE COMPLÈTE (302 → googleusercontent → 200, JSON valide) ;
// `?action=stats` et `?action=email_stats` en ~2-3 s. L'ancien timeout de 10 s
// tuait SYSTEMATIQUEMENT la requête funnel avant même le 302 → fetch null →
// carry-forward silencieux → la série funnel de daily-metrics.json est restée
// FIGÉE (mêmes valeurs, dates qui avancent) du 2026-11-24 au 2026-12-02 :
// 8+ jours de mesure fantôme. 90 s = ~2× la latence mesurée la plus lente
// (marge cold start), surchargeable par env en CI sans changer le code.
const FETCH_TIMEOUT_MS = Number(process.env.STATS_TIMEOUT_MS || 90000)

function fetchJSONOnce(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, res => {
      // Follow redirects (Apps Script returns 302)
      if (res.statusCode === 302 || res.statusCode === 301) {
        return fetchJSONOnce(res.headers.location).then(resolve).catch(reject)
      }
      let data = ''
      res.on('data', d => data += d)
      res.on('end', () => {
        try { resolve(JSON.parse(data)) } catch { resolve(null) }
      })
    })
    req.on('error', () => resolve(null))
    req.setTimeout(FETCH_TIMEOUT_MS, () => { req.destroy(); resolve(null) })
  })
}

// UNE seconde tentative en cas de timeout/erreur socket : le cold start Apps
// Script échoue souvent à la première requête (2e mesure LIVE du 2026-12-02 :
// 48 s, JSON valide). Retry UNIQUEMENT sur échec réel (null) — jamais sur une
// réponse valide (la fonction ne fait que lire, aucun double comptage possible).
function fetchJSON(url, attempt = 0) {
  return fetchJSONOnce(url).then(r => {
    if (r != null || attempt > 0) return r
    console.log(`  (timeout/erreur ${FETCH_TIMEOUT_MS} ms — nouvelle tentative)`)
    return fetchJSON(url, attempt + 1)
  })
}

// Vérité email opens/clicks (pixel first-party, track-open.php / track-click.php).
// Skip si SUPABASE_SERVICE_KEY absent (runs locaux).
async function emailEventsTruth() {
  try {
    const { main: aggregate } = require('./email-events-from-supabase.cjs')
    return await aggregate()
  } catch { return null }
}

// Vérité Stripe (lecture seule) — payments_real du funnel est connu MENTEUR
// (réconciliations 2026-06-10/11 : 15 réels vs 1 affiché). Dé-gelé 2026-07-02 :
// STRIPE_SECRET_KEY passe désormais AUSSI en env au step CI (daily-copernicus)
// — le secret est déjà exposé à 4 autres steps du même workflow (cart-recovery,
// welcome-paid, dunning), l'ancien argument « la clé ne va pas en CI » était
// caduc, et son absence FIGEAIT le bloc stripe en carry-forward permanent
// → revenue-watch aveugle depuis le 23/06. Fallback .env pour les runs locaux.
async function stripeTruth() {
  try {
    let key = (process.env.STRIPE_SECRET_KEY || '').trim()
    if (!key) {
      const env = fs.readFileSync(path.join(__dirname, '../../.env'), 'utf8')
      key = ((env.match(/STRIPE_SECRET_KEY=([^\r\n]+)/) || [])[1] || '').trim()
    }
    if (!key) return null
    const get = p => new Promise((res, rej) => {
      https.get({ host: 'api.stripe.com', path: p, headers: { Authorization: 'Bearer ' + key } }, r => {
        let b = ''; r.on('data', c => b += c); r.on('end', () => { try { res(JSON.parse(b)) } catch (e) { rej(e) } })
      }).on('error', rej)
    })
    const act = await get('/v1/subscriptions?status=active&limit=100')
    const pd = await get('/v1/subscriptions?status=past_due&limit=100')
    const mrr = {}
    // Attribution par source — metadata.source est posé par create-checkout.php
    // (front : utm_source=email → openPremium → source 'deeplink_email' ; 'nav',
    // 'alertes_landing'… pour les autres surfaces). Les subs antérieurs au checkout
    // on-site (Payment Links legacy) n'ont pas de source → '(none)'. C'est la mesure
    // « combien rapporte l'email » : ce KPI démarre à 0 et se remplit dès qu'une
    // vente vient d'un clic mail (B, 2026-06-17). emailAttributed = floor (MRR en €,
    // les passes one-time ne sont pas comptés ici — c'est de l'abonnement seulement).
    const bySource = {}
    let emailActive = 0, emailMrrEur = 0
    for (const s of act.data || []) {
      const pl = s.plan || s.items?.data?.[0]?.plan || {}
      const m = (pl.interval === 'year' ? (pl.amount || 0) / 12 : (pl.amount || 0)) / 100
      mrr[s.currency] = Math.round(((mrr[s.currency] || 0) + m) * 100) / 100
      const src = (s.metadata && s.metadata.source) || '(none)'
      if (!bySource[src]) bySource[src] = { active: 0, mrrEur: 0 }
      bySource[src].active++
      if (s.currency === 'eur') bySource[src].mrrEur = Math.round((bySource[src].mrrEur + m) * 100) / 100
      if (/email/i.test(src)) { emailActive++; if (s.currency === 'eur') emailMrrEur = Math.round((emailMrrEur + m) * 100) / 100 }
    }
    // KPI checkout 30j roulants — abandon = revenu sur la table + signal friction.
    // Audit 2026-06-17 : le « plein de paiements bloqués » = SURTOUT de l'abandon de
    // checkout hébergé (Payment Links USD trip-pass + sub EUR legacy), PAS des cartes
    // refusées (≈10-12 PaymentIntents/30j seulement). On suit donc le TAUX DE
    // COMPLÉTION dans la durée. status=open = session encore vivante → ignorée ;
    // fermée/expirée non payée = abandon réel. Détail par motif/région : voir
    // scripts/analyze-failed-payments.cjs (on-demand). Échec/erreur → bloc null,
    // carry-forward dans main().
    let checkout = null
    try {
      const since = Math.floor((Date.now() - 30 * 864e5) / 1000)
      const base = `/v1/checkout/sessions?created%5Bgte%5D=${since}&limit=100`
      const sess = []
      let url = base
      for (let i = 0; i < 12; i++) {
        const pg = await get(url)
        if (!pg || !pg.data) break
        sess.push(...pg.data)
        if (!pg.has_more) break
        url = `${base}&starting_after=${pg.data[pg.data.length - 1].id}`
      }
      let reached = 0, paid = 0, recoverable = 0
      const lostCents = {}
      for (const x of sess) {
        if (x.status === 'open') continue // encore ouverte → pas (encore) un abandon
        reached++
        if (x.payment_status === 'paid') { paid++; continue }
        if (x.customer_details?.email || x.customer_email) recoverable++ // joignable → cart-recovery
        if (x.amount_total) lostCents[x.currency] = Math.round((lostCents[x.currency] || 0) + x.amount_total)
      }
      checkout = {
        windowDays: 30, reached, paid,
        completionRate: reached ? Math.round((paid / reached) * 1000) / 10 : null,
        recoverable, lostCents,
      }
    } catch {}
    return {
      active: (act.data || []).length,
      mrr,
      pastDue: (pd.data || []).length,
      cancelScheduled: (act.data || []).filter(s => s.cancel_at_period_end).length,
      checkout,
      bySource,
      emailAttributed: { active: emailActive, mrrEur: emailMrrEur },
    }
  } catch { return null }
}

// Vérité Mollie (CAISSE ACTIVE — pass B2C + abos B2B) : jusqu'ici AUCUNE métrique
// repo (les 2 vraies ventes B2C de juin n'étaient visibles que via les markers
// welcome-paid-mollie). Paiements 'paid' des 30 derniers jours PAR DEVISE
// (count + somme), remboursements (amountRefunded) et chargebacks
// (amountChargedBack) sur cette même fenêtre, paiements B2B (metadata plan/b2b
// OU description de paylink annuel — les payment-links n'acceptent PAS de
// metadata), et payeurs distincts en hash8 (logId, RGPD : jamais d'email en
// clair, corrélable aux markers *-sent.json). Clé : env MOLLIE_API_KEY (CI) OU
// .env local. Échec/absence → null → carry-forward dans main() (même mécanique
// que le bloc stripe). ⚠️ Fenêtre GLISSANTE : un refund sur un paiement plus
// vieux que 30 j n'apparaît pas ici — la détection temps réel vit dans
// mollie-webhook.php (alerte fondateur).
// Agrégation par île+devise (mission attribution) : calculée sur les mêmes
// objets bruts, clés ADDITIVES (paid/refunds/chargebacks/b2b/payers calculés
// exactement comme avant). Enveloppe sûre : toute erreur interne → clés
// absentes (jamais de bloc partiel), le bloc global reste la vérité.
function islandAggregation(rows, since) {
  try {
    const { aggregateMollieByIsland } = require('./lib/mollie-island.cjs')
    const agg = aggregateMollieByIsland(rows, { sinceMs: since, nowMs: Date.now() })
    return {
      byIsland: agg.byIsland,
      unattributed: agg.unattributed,
      islandMeta: { period: agg.period, test: agg.test, duplicates: agg.duplicates, unmappedBeachIds: agg.unmappedBeachIds },
    }
  } catch (e) {
    console.log(`Attribution par île indisponible (${(e && e.message || e).split('\n')[0]}) — bloc global seul conservé`)
    return {}
  }
}
async function mollieTruth() {
  let key = (process.env.MOLLIE_API_KEY || '').trim()
  if (!key) {
    try {
      const env = fs.readFileSync(path.join(__dirname, '../../.env'), 'utf8')
      key = ((env.match(/MOLLIE_API_KEY=([^\r\n]+)/) || [])[1] || '').trim()
    } catch {}
  }
  if (!key) return null
  const { logId } = require('./lib/email-hash.cjs')
  const since = Date.now() - 30 * 864e5
  const round2 = n => Math.round(n * 100) / 100
  const addCur = (obj, cur, val) => { obj[cur] = round2((obj[cur] || 0) + val) }
  try {
    const paid = {}                                    // devise → { count, total }
    const refunds = { count: 0, total: {} }            // paiements 30j avec amountRefunded > 0
    const chargebacks = { count: 0, total: {} }
    const payers = new Set()
    const rows = [] // objets bruts pour l'agrégation par île (lib dédiée, même fenêtre)
    let b2b = 0
    let url = 'https://api.mollie.com/v2/payments?limit=250'
    for (let pg = 0; pg < 12 && url; pg++) {
      const r = await fetch(url, { headers: { Authorization: 'Bearer ' + key } })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j || !j._embedded) { if (pg === 0) return null; break } // page 1 KO = pas de bloc (carry-forward)
      let pastWindow = false
      for (const p of j._embedded.payments || []) {
        rows.push(p)
        const created = Date.parse(p.createdAt || '')
        if (!isNaN(created) && created < since) { pastWindow = true; continue } // tri antéchronologique Mollie
        if (p.status !== 'paid') continue
        const cur = (p.amount && p.amount.currency) || 'EUR'
        const val = parseFloat((p.amount && p.amount.value) || '0') || 0
        if (!paid[cur]) paid[cur] = { count: 0, total: 0 }
        paid[cur].count++
        paid[cur].total = round2(paid[cur].total + val)
        const ref = parseFloat((p.amountRefunded && p.amountRefunded.value) || '0') || 0
        if (ref > 0) { refunds.count++; addCur(refunds.total, cur, ref) }
        const cb = parseFloat((p.amountChargedBack && p.amountChargedBack.value) || '0') || 0
        if (cb > 0) { chargebacks.count++; addCur(chargebacks.total, cur, cb) }
        const m = p.metadata || {}
        // Préfixe SANS le tiret cadratin — même forme EXACTE que mollie-webhook.php
        // (annualGrid) et b2b-funnel.cjs : les 3 détections paylink doivent matcher
        // le même ensemble, sinon le compteur b2b diverge du grant (panel 2026-07-02).
        if (m.b2b === '1' || /^(pro|brief|territory)_/.test(m.plan || '') ||
            (!m.email && /^(Sargasses|Sargassum) Pro /.test(p.description || ''))) b2b++
        const em = m.email || m.customerEmail || ''
        if (String(em).includes('@')) payers.add(logId(em))
      }
      if (pastWindow) break
      url = (j._links && j._links.next && j._links.next.href) || null
    }
    return { windowDays: 30, paid, refunds, chargebacks, b2b, payers: [...payers].sort(), ...islandAggregation(rows, since) }
  } catch { return null }
}

// GA4 (sessions/users de la VEILLE — journée complète, stable) — uniquement là
// où GOOGLE_SERVICE_ACCOUNT_JSON existe (runs CI). Champ préservé sur les runs
// sans credentials, même mécanique que le point Stripe (#27 série KPI).
async function ga4Yesterday() {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) return null
  try {
    const { getAnalyticsData } = require('./lib/google-auth.cjs')
    const analyticsdata = getAnalyticsData()
    if (!analyticsdata) return null
    const out = { date: new Date(Date.now() - 864e5).toISOString().slice(0, 10) }
    for (const [k, pid] of [['mq', process.env.GA4_PROPERTY_ID_MQ], ['gp', process.env.GA4_PROPERTY_ID_GP]]) {
      if (!pid) continue
      const res = await analyticsdata.properties.runReport({
        property: `properties/${pid}`,
        requestBody: {
          dateRanges: [{ startDate: 'yesterday', endDate: 'yesterday' }],
          metrics: [{ name: 'sessions' }, { name: 'totalUsers' }],
        },
      })
      const row = res.data.rows && res.data.rows[0]
      out[k] = row ? { sessions: Number(row.metricValues[0].value), users: Number(row.metricValues[1].value) } : { sessions: 0, users: 0 }
    }
    return (out.mq || out.gp) ? out : null
  } catch (e) { console.log('GA4 series skip:', String(e.message).slice(0, 80)); return null }
}

async function main() {
  console.log('=== Daily Stats Check ===')
  const now = new Date()

  // 1. Fetch stats from Apps Script
  console.log('Fetching stats from Apps Script...')
  const stats = await fetchJSON(STATS_URL)

  if (!stats || stats.error) {
    console.log('Could not fetch stats:', stats?.error || 'no response')
    console.log('(Apps Script may not be deployed yet)')
  } else {
    console.log(`Payments: ${stats.payments} (${stats.revenue} EUR)`)
    console.log(`Emails: ${stats.emails}`)
    console.log(`Feedbacks: ${stats.feedbacks} (avg rating: ${stats.avgRating})`)
    console.log(`Emails sent: ${stats.emailsSent}`)
  }

  // 1b. Série funnel complète (KPI « en série » — user 2026-06-11). Source :
  // endpoint funnel (mêmes compteurs que la session-startup). ⚠️ payments_real
  // est connu TROMPEUR (réconciliation Stripe 2026-06-10 : 15 réels vs 1 affiché)
  // — stocké pour l'historique, la vérité paiements reste Stripe (clé locale).
  console.log('Fetching funnel from Apps Script...')
  const funnel = await fetchJSON(FUNNEL_URL)
  if (funnel && !funnel.error) {
    console.log(`Funnel: ${funnel.session_start} sessions | ${funnel.premium_modal_open} modals | ${funnel.premium_modal_cta} CTA | ${funnel.checkout_redirect} redirects | ${funnel.email_submit} emails`)
  }

  // 1c. Engagement email (opens/clicks/bounces) — cumuls Resend via Apps Script.
  // Jamais persisté jusqu'ici (check-email-status.cjs les jetait dans les logs CI).
  // On les met EN SÉRIE : les deltas jour-à-jour = activité réelle de lecture/clic
  // (B, 2026-06-17 — répondre à « qu'est-ce que l'email rapporte »).
  console.log('Fetching email engagement from Apps Script...')
  const emailStats = await fetchJSON(EMAIL_STATS_URL)
  if (emailStats && !emailStats.error && emailStats.counts) {
    const c = emailStats.counts, r = emailStats.rates || {}
    // Garde-fou intégrité — UNIQUEMENT les états physiquement impossibles. ⚠️ NE PAS
    // ajouter `opened > delivered` ni `openRate > 100` : `opened`/`open` sont des
    // ÉVÉNEMENTS Resend (ouvertures répétées), donc dépasser delivered/100% est NORMAL
    // pour une liste engagée (cf. memory reference_email_system § ROI). Seul
    // `delivered > sent` (ou compteur négatif) est réellement impossible → tag .error
    // → carry-forward dernière valeur saine. (NB: l'anomalie observée 18-20/06 =
    // delivered/opened/clicked FIGÉS pendant que sent monte = staleness côté endpoint
    // Apps Script, pas une valeur impossible ; à diagnostiquer côté Apps Script.)
    const impossible =
      (c.delivered != null && c.sent != null && c.delivered > c.sent) ||
      [c.sent, c.delivered, c.opened, c.clicked, c.bounced].some(n => n != null && n < 0)
    if (impossible) {
      console.log(`⚠️  EMAIL STATS IMPOSSIBLES (ignorés, carry-forward): sent=${c.sent} delivered=${c.delivered} opened=${c.opened} — bug endpoint Apps Script email_stats`)
      emailStats.error = 'invalid_counts'
    } else {
      // ⚠️ delivered/opened/clicked/bounced = CUMULS encore servis par
      // l'endpoint (mesuré LIVE 2026-12-02 : 836 / 907 / 538 / 37) — ils ne
      // bougeront plus (envoi de masse arrêté depuis 2026-06-19, SMTP sans
      // événements) mais ils sont RÉELS et désormais persistés tels quels
      // (tracking `endpoint_cumul_resend`) : la mesure du niveau email redevient
      // possible. La vérité du JOUR reste le pixel first-party (uniques) ou
      // l'attribution conversion (stripe.emailAttributed, email-roi.cjs).
      console.log(`Email: ${c.sent} envoyés (réel) | cumuls endpoint: ${c.delivered} delivered · ${c.opened} opens · ${c.clicked} clics · ${c.bounced} bounced (figés depuis l'arrêt Resend — persistance honnête)`)
    }
  }

  // 1d. Email events from pixel tracking (track-open.php / track-click.php).
  const emailEventsResult = await emailEventsTruth()
  if (emailEventsResult) {
    console.log(`Email events (pixel): ${emailEventsResult.opens?.unique ?? 0} unique opens, ${emailEventsResult.clicks?.unique ?? 0} unique clicks`)
  }

  // 2. Check pipeline freshness
  let pipelineOk = false
  try {
    const sarg = JSON.parse(fs.readFileSync(SARG_PATH, 'utf-8'))
    const age = (now - new Date(sarg.updatedAt)) / 3600000 // hours
    pipelineOk = age < 12
    console.log(`Pipeline: ${sarg.source} | age: ${age.toFixed(1)}h | ${pipelineOk ? 'OK' : 'STALE'}`)
  } catch { console.log('Pipeline: no sargassum.json found') }

  // 3. Save daily snapshot
  const dataDir = path.join(__dirname, 'data')
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true })

  let metrics = []
  try { metrics = JSON.parse(fs.readFileSync(METRICS_PATH, 'utf-8')) } catch {}

  const today = now.toISOString().slice(0, 10)
  // Carry-forward anti-trous : quand une source échoue (fetch null/timeout/302),
  // on NE clobber PAS par null — on garde la dernière valeur connue (run plus tôt
  // aujourd'hui en priorité, sinon jour précédent). Sans ça, un run raté plus tard
  // dans la journée écrasait un run réussi (upsert « last write wins ») → trous
  // permanents sur des jours clos (ex. 06-12 funnel, 06-13 stripe, 06-17 stats).
  const priorRows = metrics.slice() // snapshot AVANT l'upsert (inclut les runs du jour)
  const lastKnown = (field) => {
    for (let i = priorRows.length - 1; i >= 0; i--) {
      if (priorRows[i][field] != null) return priorRows[i][field]
    }
    return null
  }
  // Ligne complète de la dernière valeur connue d'un champ — sert à DATER
  // précisément une valeur reportée (carry-forward). Sans ça, une ligne
  // « fraîche » (date du jour) peut porter des valeurs d'il y a 8 jours sans
  // qu'aucun lecteur ne puisse le savoir — exactement le défaut qui a figé la
  // série funnel du 2026-11-24 au 2026-12-02.
  const lastKnownRow = (field) => {
    for (let i = priorRows.length - 1; i >= 0; i--) {
      if (priorRows[i][field] != null) return priorRows[i]
    }
    return null
  }
  // Upsert by date: drop any prior same-day rows so the last write of the day wins.
  // Without this, 4x/day crons + local runs bloat the file (90-day cap = ~15 real days)
  // and trend detection below would compare same-day dups instead of day-over-day.
  metrics = metrics.filter(r => r.date !== today)
  const statsOk = stats && !stats.error // fetch réussi → on prend la valeur live (0 inclus)
  const funnelOk = !!(funnel && !funnel.error)
  const emailOk = !!(emailStats && !emailStats.error && emailStats.counts) ||
    !!(emailEventsResult && emailEventsResult.opens)
  // Vérités money — consultées UNE fois ici (lecture seule) pour pouvoir
  // estampiller leur fraîcheur réelle dans dataQuality ci-dessous.
  const stripeVal = await stripeTruth()
  const mollieVal = await mollieTruth()
  const ga4Val = await ga4Yesterday()
  // Fraîcheur par source : 'live' (mesurée à ce run) | 'carry' (valeur
  // antérieure réutilisée) | 'missing' (jamais mesurée). Une ligne porte
  // désormais la preuve de ce qu'elle mesure — un lecteur (revenue-watch,
  // session-startup, autopilot) peut détecter une mesure fantôme au lieu de
  // prendre des datées fraîches pour des valeurs fraîches.
  const mark = (live, field) => (live ? 'live' : (lastKnownRow(field) ? 'carry' : 'missing'))
  const dataQuality = {
    stats: mark(statsOk, 'payments'),
    funnel: mark(funnelOk, 'funnel'),
    email: mark(emailOk, 'email'),
    stripe: mark(!!stripeVal, 'stripe'),
    mollie: mark(!!mollieVal, 'mollie'),
    ga4: mark(!!ga4Val, 'ga4'),
  }
  const staleSources = Object.entries(dataQuality)
    .filter(([, v]) => v !== 'live')
    .map(([k]) => k)
  metrics.push({
    date: today,
    time: now.toISOString(),
    payments: statsOk ? (stats.payments ?? null) : lastKnown('payments'),
    revenue: statsOk ? (stats.revenue ?? null) : lastKnown('revenue'),
    emails: statsOk ? (stats.emails ?? null) : lastKnown('emails'),
    feedbacks: statsOk ? (stats.feedbacks ?? null) : lastKnown('feedbacks'),
    avgRating: statsOk ? (stats.avgRating ?? null) : lastKnown('avgRating'),
    pipelineOk,
    // Série funnel (cumuls Apps Script — les DELTAS jour-à-jour font la série)
    funnel: funnelOk ? {
      sessions: funnel.session_start ?? null,
      lockClicks: funnel.forecast_lock_click ?? null,
      modalOpens: funnel.premium_modal_open ?? null,
      modalCta: funnel.premium_modal_cta ?? null,
      sampleStarts: funnel.sample_start ?? null,
      emailSubmits: funnel.email_submit ?? null,
      checkoutRedirects: funnel.checkout_redirect ?? null,
      conversions: funnel.conversion ?? null,
      paymentsReal: funnel.payments_real ?? null, // ⚠️ trompeur, cf. memory
      revenueReal: funnel.revenue_real ?? null,
      // Rates RECALCULÉS depuis les comptes (SARG-8H-O9b, 2026-12-07) :
      // l'endpoint sert des pourcentages ENTIERS tronqués — modal_to_cta=0
      // alors que le réel est 1,13% (22/1948, 05/12) ; ab-eval affichait
      // « modal→cta 0% ». Pourcentages à 2 décimales, null si dénominateur
      // nul/absent. Les clés non dérivables des comptes gardent la valeur
      // endpoint (lock_to_modal, modal_to_any_action, cta_to_checkout_open…).
      rates: (() => {
        const pct = (n, d) => (Number.isFinite(n) && Number.isFinite(d) && d > 0) ? Math.round(10000 * n / d) / 100 : null
        return {
          ...(funnel.rates || {}),
          session_to_lock: pct(funnel.forecast_lock_click, funnel.session_start),
          modal_to_cta: pct(funnel.premium_modal_cta, funnel.premium_modal_open),
          modal_to_sample: pct(funnel.sample_start, funnel.premium_modal_open),
          cta_to_redirect: pct(funnel.checkout_redirect, funnel.premium_modal_cta),
          redirect_to_payment: pct(funnel.payments_real, funnel.checkout_redirect),
        }
      })(),
    } : lastKnown('funnel'),
    // Engagement email — pixel first-party (track-open.php / track-click.php) via
    // Supabase analytics_events. Les uniques (opens/clicks) sont agrégés par
    // email-events-from-supabase.cjs. Fallback : volume envoyé depuis Apps Script.
    email: (() => {
      const ev = emailEventsResult
      const endpointCounts = emailStats && !emailStats.error && emailStats.counts
      const prevEmail = lastKnown('email') || {}
      // Cumuls endpoint — mesuré LIVE 2026-12-02 : sent 5882, delivered 836,
      // opened 907, clicked 538, bounced 37. L'ancien code ne persistait QUE
      // `sent` et jetait opened/clicked/delivered à null (« SMTP n'émet pas
      // d'événements ») → daily-metrics affichait 0 ouvert / 0 clic alors que
      // la source sert les vrais cumuls : le ROI email devenait invisible.
      // On persiste les cumuls EN LES NOMMANT (`endpoint_cumul_resend`) : le
      // NIVEAU redevient mesurable ; les deltas resteront ~0 tant que l'envoi
      // de masse est arrêté (dernier dispatch 2026-06-19) — c'est honnête. La
      // vérité du JOUR reste le pixel first-party (uniques) quand il existe.
      const base = endpointCounts
        ? {
            sent: emailStats.counts.sent ?? null,
            delivered: emailStats.counts.delivered ?? null,
            opened: emailStats.counts.opened ?? null,
            clicked: emailStats.counts.clicked ?? null,
            bounced: emailStats.counts.bounced ?? null,
            cumulFromEndpoint: true,
          }
        : {
            sent: prevEmail.sent ?? null,
            delivered: prevEmail.delivered ?? null,
            opened: prevEmail.opened ?? null,
            clicked: prevEmail.clicked ?? null,
            bounced: prevEmail.bounced ?? null,
            cumulFromEndpoint: false,
          }
      const rate = (n, d) => (n != null && d ? Math.round((n / d) * 10000) / 100 : null)
      if (ev && ev.opens) {
        return {
          ...base,
          opened: ev.opens.unique ?? null,
          clicked: ev.clicks?.unique ?? null,
          openRate: rate(ev.opens.unique, base.sent),
          clickRate: ev.clickRate ?? rate(ev.clicks?.unique, base.sent),
          tracking: 'pixel_first_party',
        }
      }
      return {
        ...base,
        openRate: rate(base.opened, base.sent),
        clickRate: rate(base.clicked, base.sent),
        tracking: base.cumulFromEndpoint ? 'endpoint_cumul_resend' : 'smtp_no_events',
      }
    })(),
    // Vérité Stripe (CI + local depuis 2026-07-02) — carry-forward dernière valeur connue
    stripe: stripeVal || lastKnown('stripe'),
    // Vérité Mollie (caisse active) — carry-forward dernière valeur connue
    mollie: mollieVal || lastKnown('mollie'),
    // GA4 veille (runs CI seulement) — carry-forward dernière valeur connue
    ga4: ga4Val || lastKnown('ga4'),
    // Preuve de fraîcheur de CETTE ligne (voir mark() plus haut).
    dataQuality,
    staleSources,
  })
  // Bannière de mesure partielle — VISIBLE dans les logs CI. Une ligne peut
  // être écrite avec des valeurs sûres mais anciennes ; personne ne doit pouvoir
  // confondre ça avec une mesure du jour (le défaut d'origine était muet).
  if (staleSources.length) {
    const detail = staleSources
      .filter(s => dataQuality[s] === 'carry')
      .map(s => `${s} (valeur du ${lastKnownRow(s === 'stats' ? 'payments' : s)?.date ?? '?'})`)
      .join(', ')
    console.log(`⚠️ MESURE PARTIELLE — non mesuré à ce run, valeur antérieure réutilisée : ${detail || staleSources.join(', ')}`)
  }

  // Keep last 90 days
  if (metrics.length > 90) metrics = metrics.slice(-90)
  fs.writeFileSync(METRICS_PATH, JSON.stringify(metrics, null, 2), 'utf-8')
  console.log(`Metrics saved (${metrics.length} days)`)

  // 4. Trend detection — compare today vs last entry from a prior date
  const curr = metrics[metrics.length - 1]
  const prev = [...metrics].reverse().find(r => r.date !== curr.date)
  // KPI checkout (abandon / complétion) — visible chaque run
  const co = curr.stripe?.checkout
  if (co) {
    const lost = Object.entries(co.lostCents || {}).map(([c, n]) => `${(n / 100).toFixed(2)} ${c.toUpperCase()}`).join(' · ') || '—'
    // NB: ne couvre QUE le checkout hébergé (Payment Links — USD trip-pass + sub EUR
    // legacy). Les conversions on-site (subscribe/pay_once) ne créent PAS de session
    // → invisibles ici. Ce n'est donc PAS le taux de conversion global, c'est le
    // taux d'abandon sur la page Stripe hébergée (signal friction USD surtout).
    console.log(`Checkout HÉBERGÉ (Payment Links) 30j: ${co.paid}/${co.reached} payés-sur-page (${co.completionRate ?? '–'}%) | ${co.recoverable} joignables | sur la table: ${lost}`)
    const prevCo = prev?.stripe?.checkout
    if (prevCo?.completionRate != null && co.completionRate != null && co.completionRate < prevCo.completionRate - 5) {
      console.log(`⚠️  COMPLÉTION PAYMENT-LINK EN BAISSE: ${prevCo.completionRate}% -> ${co.completionRate}% (friction page hébergée ? voir scripts/analyze-failed-payments.cjs)`)
    }
  }
  // KPI MOLLIE (caisse active) — visible chaque run. Les deltas/alertes vivent
  // dans revenue-watch.cjs ; ici on rend juste la vérité lisible dans les logs.
  const mo = curr.mollie
  if (mo) {
    const paidLine = Object.entries(mo.paid || {}).map(([c, v]) => `${v.count}× ${v.total} ${c}`).join(' · ') || '0 paiement'
    const refLine = mo.refunds && mo.refunds.count
      ? ` | ⚠️ refunds ${mo.refunds.count} (${Object.entries(mo.refunds.total).map(([c, v]) => `${v} ${c}`).join(' · ')})` : ''
    const cbLine = mo.chargebacks && mo.chargebacks.count ? ` | 🔴 chargebacks ${mo.chargebacks.count}` : ''
    console.log(`Mollie 30j: ${paidLine} | ${(mo.payers || []).length} payeur(s) distinct(s) | B2B ${mo.b2b || 0}${refLine}${cbLine}`)
    if (mo.byIsland) {
      const islLine = Object.entries(mo.byIsland).map(([isl, b]) => `${isl}: ` + (Object.entries(b.paid || {}).map(([c, v]) => `${v.count}× ${v.total} ${c}`).join('+') || '0')).join(' · ')
      const unatt = mo.unattributed ? Object.entries(mo.unattributed.paid || {}).map(([c, v]) => `${v.count}× ${v.total} ${c}`).join('+') : ''
      console.log(`Mollie par île: ${islLine || '—'}${unatt ? ` | non attribué: ${unatt}` : ''}`)
    }
  }
  // KPI ATTRIBUTION EMAIL (« qu'est-ce que l'email rapporte » — B). Démarre à 0,
  // se remplit dès qu'une vente porte une source *email*. Détail : scripts/automation/email-roi.cjs
  const att = curr.stripe?.emailAttributed
  if (att) {
    console.log(`Email attribué: ${att.active} abonné(s) actifs · €${att.mrrEur}/mois (source=*email* dans Stripe)`)
    if (att.active === 0) console.log('  (encore 0 — normal : l\'attribution démarre au déploiement, les 15 abonnés actuels sont pré-on-site sans source)')
  }
  // Delta engagement email (clics ouverts depuis le dernier point connu)
  const em = curr.email, pe = prev?.email
  if (em && pe && em.clicked != null && pe.clicked != null && em.clicked > pe.clicked) {
    console.log(`Email clics: ${pe.clicked} -> ${em.clicked} (+${em.clicked - pe.clicked}) | ouverts +${(em.opened ?? 0) - (pe.opened ?? 0)}`)
  }
  if (prev) {
    if (prev.payments != null && curr.payments != null && curr.payments > prev.payments) {
      console.log(`NEW PAYMENT DETECTED: ${prev.payments} -> ${curr.payments}`)
    }
    if (prev.emails != null && curr.emails != null && curr.emails > prev.emails) {
      console.log(`NEW EMAIL SIGNUP: ${prev.emails} -> ${curr.emails} (+${curr.emails - prev.emails})`)
    }
    if (prev.feedbacks != null && curr.feedbacks != null && curr.feedbacks > prev.feedbacks) {
      console.log(`NEW FEEDBACK: ${prev.feedbacks} -> ${curr.feedbacks}`)
    }
  }

  console.log('Done.')
}

main().catch(e => console.error(e))
