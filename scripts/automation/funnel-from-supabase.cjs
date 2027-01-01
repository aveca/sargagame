/**
 * funnel-from-supabase.cjs — AGRÉGATION DU FUNNEL depuis Supabase (remplace le
 * compteur Apps Script / Code.js action=funnel → plus AUCUN `clasp push`).
 *
 * Lit public.analytics_events (écrit par le front via logAnalyticsEvent, cf.
 * src/supabasePhotos.js) sur une fenêtre glissante, compte les étapes du funnel et
 * calcule les taux — même logique que Code.js (sg_ strippé, pass_cta = vrai CTA
 * pass-only). Sortie : scripts/automation/data/funnel-snapshot.json (+ résumé
 * stdout). Ne crashe jamais ; skip propre si SUPABASE_SERVICE_KEY absent.
 *
 * Revenu = Stripe/Mollie, JAMAIS ce funnel (engagement only) — cf. CLAUDE.md.
 *
 * /premium/ (instrumenté #1732) envoie ses beacons à /collect.php : chaque ligne
 * Supabase a event='sg_session' et le vrai event imbriqué dans params.d
 * ({type:'premium_page', ev, p, t}). Ces beacons sont isolés dans la section
 * `premium_page` (offre vue → choisie → clic acheter, dimensions région/langue)
 * sous le CONTRAT STRICT émis par trackingScript() : ev ∈ {sg_pass_offer_view,
 * sg_pass_cta, sg_checkout_started}, p.page === '/premium/', p.region ∈
 * {mq,gp,florida,puntacana,rivieramaya,tulum}, p.lang ∈ {fr,en,es}. Tout beacon
 * hors contrat (ou non-production) est ignoré : il n'est JAMAIS réinjecté dans
 * les compteurs du funnel applicatif (counts, observed/unverified, by_region,
 * by_host, cta_total, taux) - cf. #1733.
 *
 * Usage : node scripts/automation/funnel-from-supabase.cjs [--days=28]
 * Env   : SUPABASE_SERVICE_KEY (GH secret), SUPABASE_URL (optionnel).
 */

const fs = require('fs')
const path = require('path')

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://rswdmjtdzrucqzzukfmd.supabase.co'
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || ''
const OUT_PATH = path.join(__dirname, 'data', 'funnel-snapshot.json')
const DAYS = (() => { const a = process.argv.find((x) => x.startsWith('--days=')); const n = a ? parseInt(a.slice(7), 10) : 28; return Number.isFinite(n) && n > 0 ? n : 28 })()
const PAGE = 1000 // cap REST Supabase par requête → pagination par Range

function svcHeaders(extra) {
  return Object.assign({ apikey: SERVICE_KEY, Authorization: 'Bearer ' + SERVICE_KEY }, extra || {})
}

// Étapes comptées (clé = nom event sans le préfixe sg_, comme Code.js).
const FUNNEL_KEYS = [
  'session_start', 'forecast_lock_click', 'premium_modal_open', 'premium_modal_cta',
  // pass_offer_view n'est émis que par /premium/ (cf. premium-page.cjs #1732).
  // A2 (2026-12-31) — « premier aha moment » : 1re vue d'un verdict réel,
  // 1×/navigateur (localStorage sg_first_verdict_fired). Miroir de
  // SG_FUNNEL_EVENTS (src/Sargasses_PROD.jsx).
  'pass_offer_view', 'first_verdict_view',
  'pass_cta', 'conversion', 'email_submit', 'checkout_started', 'checkout_redirect',
  'payment_failed', 'sos_checkout_start', 'sos_checkout_error',
  // Funnel B2B séquentiel (2026-07-02) — miroir de SG_FUNNEL_EVENTS.
  'b2b_offer_view', 'b2b_step', 'b2b_intent', 'b2b_trial_activated',
  // ⚠️ 2026-11-27 — TROU DE MESURE DU CHEMIN DE L'ARGENT. Toute la famille
  // `pay_*` de PremiumModal était ABSENTE d'ici ET de SG_FUNNEL_EVENTS →
  // GA4 only, jamais Supabase. L'étape entre `pass_cta` (clic « acheter »)
  // et `checkout_started` (soumission du formulaire carte) était donc
  // indiagnostiquable. Mesure du 2026-11-27 :
  //   10 pass_cta → checkout_started = 0
  // sans aucun moyen de distinguer « abandon au formulaire » de « parti en
  // wallet », ni de savoir si l'écran de paiement a seulement été atteint.
  // Ces clés + les 2 taux ci-dessous ferment le trou. Mesure pure.
  'pay_wallet_start', 'pay_email_captured', 'pay_onsite_open', 'pay_onsite_back',
  'pay_onsite_3ds', 'pay_onsite_error', 'pay_onsite_fail',
  // 2026-12-17 — RETOUR DE PAIEMENT. Les clients qui reviennent d'un paiement
  // annulé / expiré / échoué / non confirmé voyaient un paywall MUET : aucune
  // trace de cette étape n'existait. `payment_retry_view` compte les bannières
  // de relance affichées (statut + pass) = la mesure du correctif de retour.
  // Miroir exact de SG_FUNNEL_EVENTS (contrat : les deux moitiés synchronisées).
  'payment_retry_view',
  // 2026-12-24 — FICHE DIVE : sg_chasse_detail_premium (ports paywall de la
  // fiche vivante ChasseDetail : pill wow-teaser #2139 from=fcstrip_pill,
  // rangée 7j from=fcstrip, early_cta, offre) allowlisté côté front dans le
  // même lot (#2140) — sans cette clé, les lignes Supabase restent brutes et
  // le snapshot ne les compte jamais. La ventilation par `from` reste en
  // requête directe sur params (pas de bloc by-source dédié ici).
  'chasse_detail_premium',
]

async function fetchAll(cutoffIso) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const q = `select=event,island,params,ts&ts=gte.${encodeURIComponent(cutoffIso)}&order=ts.asc`
    let res
    try {
      res = await fetch(`${SUPABASE_URL}/rest/v1/analytics_events?${q}`, {
        headers: svcHeaders({ Range: `${from}-${from + PAGE - 1}` }),
        signal: AbortSignal.timeout(30000),
      })
    } catch (e) { console.error('[funnel] fetch error:', e && e.message); break }
    if (!res.ok) { console.error(`[funnel] HTTP ${res.status}: ${await res.text().catch(() => '')}`); break }
    const batch = await res.json().catch(() => [])
    if (!Array.isArray(batch) || !batch.length) break
    rows.push(...batch)
    if (batch.length < PAGE) break
  }
  return rows
}

const {
  parseEventParams,
  normalizeHost,
  normalizeEvent,
  normalizeRegion,
  classifyAnalyticsHost,
  sessionIdFromParams,
} = require('./funnel-analytics-classification.cjs')

// Contrat exact de scripts/lib/premium-page.cjs trackingScript() : noms bruts
// (sg_ inclus), page fixe, région et langue explicites sur CHAQUE beacon.
const PREMIUM_PAGE_EVENT_NAMES = {
  sg_pass_offer_view: 'pass_offer_view',
  sg_pass_cta: 'pass_cta',
  sg_checkout_started: 'checkout_started',
}
const PREMIUM_PAGE_REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']
const PREMIUM_PAGE_LANGS = ['fr', 'en', 'es']

// Valide STRICTEMENT un beacon /premium/ déjà aplati par parseEventParams().
// Retourne { name, region, lang } ou null (absent / inconnu / malformé).
function premiumPageBeacon(params) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return null
  if (params.type !== 'premium_page') return null
  const name = typeof params.ev === 'string' ? PREMIUM_PAGE_EVENT_NAMES[params.ev.trim()] : undefined
  if (!name) return null
  const p = params.p
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null
  if (p.page !== '/premium/') return null
  const region = typeof p.region === 'string' ? p.region.trim().toLowerCase() : ''
  if (!PREMIUM_PAGE_REGIONS.includes(region)) return null
  const lang = typeof p.lang === 'string' ? p.lang.trim().toLowerCase() : ''
  if (!PREMIUM_PAGE_LANGS.includes(lang)) return null
  return { name, region, lang }
}

function computeFunnel(rows) {
  const counts = {}
  const observedCounts = {}
  const unverifiedCounts = {}
  for (const k of FUNNEL_KEYS) {
    counts[k] = 0
    observedCounts[k] = 0
    unverifiedCounts[k] = 0
  }

  const byRegion = {}
  const byHost = {}
  const bySourceModal = {}
  // E1 (2026-12-31, CTA « Débloquer X j — prix », PR #2261, rollback ?cta_copy=0) :
  // les events pass_offer_view / pass_cta portent params.cta_copy = 1 (nouveau
  // libellé durée+prix, défaut) ou 0 (legacy). Ventilation additive pour mesurer
  // l'impact du nouveau CTA ; '(none)' = lignes antérieures à l'instrumentation
  // ou surfaces sans le flag.
  const byCtaCopy = {}
  const unverifiedByRegion = {}
  const sessionsByRegion = {}
  const observedSessionsByRegion = {}
  const sessionsByHost = {}
  const hostClassCounts = { production: 0, local_test: 0, preview: 0, unknown_host: 0 }
  // /premium/ (collect.php) : une ligne sg_session par beacon, le VRAI event est
  // imbriqué dans params.d = {type:'premium_page', ev, p, t} (cf. handleCollect
  // workers/sg-payments + scripts/lib/premium-page.cjs). Compté à part pour
  // mesurer « offre vue → offre choisie → clic acheter » sans mélanger avec les
  // mêmes noms d'events émis par l'app.
  const premiumPageCounts = { pass_offer_view: 0, pass_cta: 0, checkout_started: 0 }
  const premiumPageByRegion = {}
  const premiumPageByLang = {}

  for (const r of rows) {
    const params = parseEventParams(r.params)
    const attribution = classifyAnalyticsHost(params, r.island)
    const region = attribution.region
    const host = attribution.host
    const sid = sessionIdFromParams(params)
    hostClassCounts[attribution.hostClass]++

    if (sid) {
      observedSessionsByRegion[region] = observedSessionsByRegion[region] || new Set()
      observedSessionsByRegion[region].add(sid)
      if (attribution.hostClass === 'production') {
        sessionsByRegion[region] = sessionsByRegion[region] || new Set()
        sessionsByRegion[region].add(sid)
        if (host) {
          sessionsByHost[host] = sessionsByHost[host] || new Set()
          sessionsByHost[host].add(sid)
        }
      }
    }

    // Compte un event (nom normalisé sans sg_) dans le funnel global. Les lignes
    // hors production restent visibles en diagnostic, jamais dans les comptes.
    const recordEvent = (name, attr = attribution) => {
      if (!Object.prototype.hasOwnProperty.call(counts, name)) return
      observedCounts[name]++
      if (attr.hostClass !== 'production') {
        unverifiedCounts[name]++
        unverifiedByRegion[attr.region] = unverifiedByRegion[attr.region] || {}
        unverifiedByRegion[attr.region][name] = (unverifiedByRegion[attr.region][name] || 0) + 1
        return
      }
      counts[name]++
      byRegion[attr.region] = byRegion[attr.region] || {}
      byRegion[attr.region][name] = (byRegion[attr.region][name] || 0) + 1
      if (attr.host) {
        byHost[attr.host] = byHost[attr.host] || {}
        byHost[attr.host][name] = (byHost[attr.host][name] || 0) + 1
      }
      // Qualification des ouvertures modale par source (SARG-8H) : les events
      // premium_modal_open/cta et pass_cta portent params.source (émis par
      // openPremium(source) côté app). Le dénominateur global mélange
      // exposition auto (locks, teasers) et intention — la ventilation par
      // source rend le taux modal→cta lisible par surface. Production only
      // (même gate que counts ci-dessus) ; source absente → "(none)".
      if (name === 'premium_modal_open' || name === 'premium_modal_cta' || name === 'pass_cta') {
        const srcKey = typeof params.source === 'string' && params.source ? params.source : '(none)'
        bySourceModal[srcKey] = bySourceModal[srcKey] || { opens: 0, cta: 0 }
        if (name === 'premium_modal_open') bySourceModal[srcKey].opens++
        else bySourceModal[srcKey].cta++
      }
      // Même gate production que counts (recordEvent ne passe ce bloc que pour
      // les lignes production). Clé normalisée '0'/'1'/'(none)'.
      if (name === 'pass_cta' || name === 'pass_offer_view') {
        const rawCopy = params.cta_copy
        const copyKey = rawCopy === 0 || rawCopy === '0' ? '0'
          : rawCopy === 1 || rawCopy === '1' ? '1' : '(none)'
        byCtaCopy[copyKey] = byCtaCopy[copyKey] || {}
        byCtaCopy[copyKey][name] = (byCtaCopy[copyKey][name] || 0) + 1
      }
    }

    recordEvent(normalizeEvent(r.event))
    // /premium/ : mesuré À PART. Un beacon hors contrat strict (ou servi par un
    // hôte non-production) est ignoré, jamais réinjecté dans le funnel applicatif.
    const premiumBeacon = premiumPageBeacon(params)
    if (premiumBeacon) {
      // Le payload /premium/ ne porte pas d'hôte, mais collect.php stocke
      // island = hostname de la requête (attestation serveur, cf. handleCollect
      // workers/sg-payments). On l'utilise UNIQUEMENT pour vérifier la production.
      const premiumAttr = classifyAnalyticsHost(
        { ...params, hostname: params.hostname || params.host || params.domain || String(r.island || '') },
        r.island
      )
      if (premiumAttr.hostClass === 'production') {
        premiumPageCounts[premiumBeacon.name]++
        const bumpDimension = (store, key) => {
          store[key] = store[key] || {}
          store[key][premiumBeacon.name] = (store[key][premiumBeacon.name] || 0) + 1
        }
        bumpDimension(premiumPageByRegion, premiumBeacon.region)
        bumpDimension(premiumPageByLang, premiumBeacon.lang)
      }
    }
  }

  const pct = (n, d) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0)
  const ctaTotal = counts.premium_modal_cta + counts.pass_cta
  const rates = {
    session_to_lock: pct(counts.forecast_lock_click, counts.session_start),
    lock_to_modal: pct(counts.premium_modal_open, counts.forecast_lock_click),
    modal_to_cta: pct(ctaTotal, counts.premium_modal_open),
    cta_to_checkout_started: pct(counts.checkout_started, ctaTotal),
    // ⚠️ 2026-11-27 : ces 2 taux n'existaient pas → « 10 clics → 0 checkout »
    // était indiagnostiquable. `cta_to_pay_started` = part de l'intention de
    // paiement réellement partie (wallet OU formulaire soumis) vs clics CTA.
    // ⚠️ Pas un pourcentage de sessions : un MÊME utilisateur peut passer par
    // les deux (il tape Apple Pay, ça échoue, il soumet la carte). La somme
    // dépasse donc parfois la base — d'où le plafond à 100 : un taux >100 %
    // est un artefact de comptage, jamais un signal.
    cta_to_pay_started: Math.min(100, pct(counts.pay_wallet_start + counts.checkout_started, ctaTotal)),
    // Part des clics CTA qui ont au moins laissé un email = lead chaud
    // récupérable par la relance panier abandonné.
    cta_to_email_captured: pct(counts.pay_email_captured, ctaTotal),
    checkout_started_to_conversion: pct(counts.conversion, counts.checkout_started),
    cta_to_redirect: pct(counts.checkout_redirect, ctaTotal),
    cta_to_conversion: pct(counts.conversion, ctaTotal),
  }
  const toCounts = source => Object.fromEntries(
    Object.entries(source).map(([region, ids]) => [region, ids.size])
  )
  const distinctSessionsByRegion = toCounts(sessionsByRegion)
  const observedDistinctSessionsByRegion = toCounts(observedSessionsByRegion)
  const distinctSessionsByHost = toCounts(sessionsByHost)
  const byIsland = Object.fromEntries(
    Object.entries(byRegion).map(([region, regionCounts]) => [region.toUpperCase(), regionCounts])
  )
  const unverifiedByIsland = Object.fromEntries(
    Object.entries(unverifiedByRegion).map(([region, regionCounts]) => [region.toUpperCase(), regionCounts])
  )
  const verifiedRows = hostClassCounts.production
  // Mesure dédiée /premium/ : offre vue → choisie → clic acheter (events imbriqués
  // dans les beacons collect.php, cf. premiumPageCounts ci-dessus).
  const premiumPage = {
    counts: premiumPageCounts,
    rates: {
      offer_view_to_cta: pct(premiumPageCounts.pass_cta, premiumPageCounts.pass_offer_view),
      cta_to_checkout_started: pct(premiumPageCounts.checkout_started, premiumPageCounts.pass_cta),
    },
    by_region: premiumPageByRegion,
    by_lang: premiumPageByLang,
  }

  return {
    counts,
    observed_counts: observedCounts,
    unverified_counts: unverifiedCounts,
    cta_total: ctaTotal,
    rates,
    premium_page: premiumPage,
    by_region: byRegion,
    by_island: byIsland,
    by_host: byHost,
    by_source_modal: Object.fromEntries(
      Object.entries(bySourceModal).map(([s, v]) => [s, { opens: v.opens, cta: v.cta, modal_to_cta: v.opens > 0 ? pct(v.cta, v.opens) : null }])
    ),
    // E1 cta_copy : compteurs par bras + taux offre vue → CTA par bras.
    by_cta_copy: Object.fromEntries(
      Object.entries(byCtaCopy).map(([k, v]) => [k, {
        ...v,
        offer_view_to_cta: pct(v.pass_cta || 0, v.pass_offer_view || 0),
      }])
    ),
    unverified_by_region: unverifiedByRegion,
    unverified_by_island: unverifiedByIsland,
    distinct_sessions_by_region: distinctSessionsByRegion,
    observed_distinct_sessions_by_region: observedDistinctSessionsByRegion,
    distinct_sessions_by_host: distinctSessionsByHost,
    data_quality: {
      total_rows: rows.length,
      verified_production_rows: verifiedRows,
      local_test_rows: hostClassCounts.local_test,
      preview_rows: hostClassCounts.preview,
      unknown_host_rows: hostClassCounts.unknown_host,
      unverified_rows: rows.length - verifiedRows,
    },
  }
}

async function main() {
  if (!SERVICE_KEY) { console.log('[funnel] SUPABASE_SERVICE_KEY manquant — skip (aucune agrégation).'); return }
  const cutoff = new Date(Date.now() - DAYS * 86400000).toISOString()
  const rows = await fetchAll(cutoff)
  const funnel = computeFunnel(rows)
  const snapshot = { window_days: DAYS, since: cutoff, total_rows: rows.length, ...funnel }
  try {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true })
    fs.writeFileSync(OUT_PATH, JSON.stringify(snapshot, null, 2))
    console.log(`[funnel] écrit ${OUT_PATH}`)
  } catch (e) { console.error('[funnel] write error:', e && e.message) }
  console.log(`[funnel] ${DAYS}j · ${rows.length} events`)
  console.log('[funnel] counts:', JSON.stringify(funnel.counts))
  console.log('[funnel] rates :', JSON.stringify(funnel.rates))
  for (const [s, v] of Object.entries(funnel.by_source_modal || {}).sort((a, b) => b[1].opens - a[1].opens)) {
    console.log(`[funnel] modal source=${s} opens=${v.opens} cta=${v.cta} modal_to_cta=${v.modal_to_cta}`)
  }
  for (const [k, v] of Object.entries(funnel.by_cta_copy || {})) {
    console.log(`[funnel] cta_copy=${k} offer_view=${v.pass_offer_view || 0} cta=${v.pass_cta || 0} offer_view_to_cta=${v.offer_view_to_cta}`)
  }
}

if (require.main === module) {
  main().catch((e) => { console.error('[funnel] erreur non fatale:', e && e.message); process.exit(0) })
}

module.exports = { FUNNEL_KEYS, parseEventParams, normalizeHost, normalizeEvent, normalizeRegion, classifyAnalyticsHost, sessionIdFromParams, computeFunnel, fetchAll }
