#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const app = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
const start = app.indexOf('export function submitLead(email,source){')
const end = app.indexOf('// ── ENGAGEMENT CONTINU', start)
assert.ok(start >= 0 && end > start, 'submitLead must remain a discoverable source function')

const functionSource = app.slice(start, end).replace('export function submitLead', 'function submitLead')
const makeSubmitLead = (options = {}) => {
  const calls = { beacon: [], fetch: [], analytics: [], leads: [] }
  const host = options.host || 'sargasses-martinique.com'
  const navigatorMock = options.noBeacon ? {} : {
    sendBeacon(url, body) {
      calls.beacon.push({ url, body })
      if (options.beaconThrows) throw new Error('simulated sendBeacon failure')
      return options.beaconResult
    }
  }
  const fetchMock = (url, init) => {
    calls.fetch.push({ url, init })
    return Promise.resolve({ ok: true })
  }
  const analyticsMock = (event, params, island) => {
    calls.analytics.push({ event, params, island })
  }
  // Sink Supabase `leads` (table PII, RLS insert-only) — mock isolé : prouve que
  // submitLead le déclenche avec le bon payload, indépendamment du transport.
  const remoteAnalyticsMock = () => options.remoteAnalytics !== false
  const configuredMock = () => options.configured !== false
  const saveLeadMock = (lead) => { calls.leads.push(lead) }
  // Miroir fidèle du stockage local navigateur (clé `sg_email` lue par
  // PremiumModal et par la page /premium/ pour le pré-remplissage).
  const storage = {}
  const storageMock = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v) },
    removeItem: (k) => { delete storage[k] },
  }
  const submit = new Function(
    'IS_NEW_REGION', 'REGION', 'window', 'navigator', 'APPS_SCRIPT_URL', 'fetch', 'logAnalyticsEvent',
    'isRemoteAnalyticsEnabled', 'supabaseConfigured', 'saveLead',
    functionSource + '\nreturn submitLead;'
  )(
    Boolean(options.isNewRegion),
    { id: options.regionId || 'florida' },
    options.noWindowStorage
      ? { location: { hostname: host, search: options.search || '' } }
      : { location: { hostname: host, search: options.search || '' }, localStorage: storageMock },
    navigatorMock,
    'https://example.test/apps-script',
    fetchMock,
    analyticsMock,
    remoteAnalyticsMock,
    configuredMock,
    saveLeadMock
  )
  return { submit, calls, storage }
}

function assertLeadSink(calls, expectedIsland) {
  assert.equal(calls.analytics.length, 1, 'Supabase funnel sink must run exactly once')
  assert.equal(calls.analytics[0].event, 'sg_email_submit')
  assert.equal(calls.analytics[0].island, expectedIsland)
  assert.deepEqual(calls.analytics[0].params, { source: 'b2b_pro', island: expectedIsland })
  assert.equal(Object.hasOwn(calls.analytics[0].params, 'email'), false, 'email must not enter analytics params')
}

// Le sink `leads` (table Supabase dédiée, PII autorisée par convention
// planner_alerts/payment_grants) reçoit email+island+source — c'est LUI qui
// porte l'email, jamais analytics_events.
function assertLeadPersisted(calls, email, source, island) {
  assert.equal(calls.leads.length, 1, 'Supabase leads sink must run exactly once')
  assert.deepEqual(calls.leads[0], { email, island, source })
}

{
  const { submit, calls } = makeSubmitLead({ host: 'sargasses-guadeloupe.com', beaconResult: true })
  submit('hotel@example.test', 'b2b_pro')
  assert.equal(calls.beacon.length, 1)
  assert.equal(calls.fetch.length, 0, 'successful sendBeacon must not duplicate the Apps Script lead')
  assert.equal(JSON.parse(calls.beacon[0].body).email, 'hotel@example.test')
  assertLeadSink(calls, 'GP')
  assertLeadPersisted(calls, 'hotel@example.test', 'b2b_pro', 'GP')
}

{
  const { submit, calls } = makeSubmitLead({ host: 'sargasses-martinique.com', beaconResult: false })
  submit('hotel@example.test', 'b2b_pro')
  assert.equal(calls.beacon.length, 1)
  assert.equal(calls.fetch.length, 1, 'failed sendBeacon must use the keepalive fetch fallback')
  assertLeadSink(calls, 'MQ')
  assertLeadPersisted(calls, 'hotel@example.test', 'b2b_pro', 'MQ')
}

{
  const { submit, calls } = makeSubmitLead({ host: 'sargazotulum.com', isNewRegion: true, regionId: 'tulum', beaconThrows: true })
  submit('hotel@example.test', 'b2b_pro')
  assert.equal(calls.beacon.length, 1)
  assert.equal(calls.fetch.length, 1, 'throwing sendBeacon must use the keepalive fetch fallback')
  assertLeadSink(calls, 'TULUM')
  assertLeadPersisted(calls, 'hotel@example.test', 'b2b_pro', 'TULUM')
}

{
  const { submit, calls } = makeSubmitLead({ host: 'sargassummiami.com', isNewRegion: true, regionId: 'florida', noBeacon: true })
  submit('hotel@example.test', 'b2b_pro')
  assert.equal(calls.beacon.length, 0)
  assert.equal(calls.fetch.length, 1, 'missing sendBeacon must use the keepalive fetch fallback')
  assertLeadSink(calls, 'FLORIDA')
  assertLeadPersisted(calls, 'hotel@example.test', 'b2b_pro', 'FLORIDA')
}

// ── Rollback / gates du sink Supabase `leads` ────────────────────────────────
// Le chemin Apps Script (beacon + fetch keepalive) et l'event analytics NON-PII
// tournent TOUJOURS ; seul le sink `leads` est désactivable/gaté.
{
  const { submit, calls } = makeSubmitLead({ host: 'sargasses-martinique.com', beaconResult: true, search: '?leads_supabase=0' })
  submit('hotel@example.test', 'map_world')
  assert.equal(calls.leads.length, 0, '?leads_supabase=0 must disable the Supabase leads sink')
  assert.equal(calls.analytics.length, 1, 'analytics event must still fire when leads sink is disabled')
  assert.equal(calls.beacon.length, 1, 'Apps Script beacon must be untouched by the rollback flag')
}
{
  const { submit, calls } = makeSubmitLead({ host: 'sargasses-martinique.com', beaconResult: true, configured: false })
  submit('hotel@example.test', 'map_world')
  assert.equal(calls.leads.length, 0, 'unconfigured Supabase must no-op the leads sink')
}
{
  const { submit, calls } = makeSubmitLead({ host: 'localhost:5173', beaconResult: true, remoteAnalytics: false })
  submit('hotel@example.test', 'map_world')
  assert.equal(calls.leads.length, 0, 'remote-analytics gate must keep dev/preview hosts out of the leads table')
  assert.equal(calls.analytics.length, 1, 'analytics sink is still invoked (its own internal gate decides)')
}
{
  // Le payload `leads` doit rester minimal : email + island + source, rien d'autre.
  const { submit, calls } = makeSubmitLead({ host: 'sargasses-martinique.com', beaconResult: true })
  submit('  Lead@Example.TEST ', 'paywall_lead')
  assert.equal(calls.leads.length, 1)
  assert.deepEqual(Object.keys(calls.leads[0]).sort(), ['email', 'island', 'source'])
}

// ── MÉMOIRE LOCALE `sg_email` (pré-remplissage du paiement) ─────────────────
// L'email capturé est mémorisé normalisé (trim + minuscules) sous `sg_email` :
// c'est la clé que lit PremiumModal (defaultValue) et la page /premium/. Ce
// test verrouille le raccourcissement du parcours visiteur → paiement SANS
// toucher au pipeline (aucun appel réseau, aucun événement en plus).
{
  const { submit, storage } = makeSubmitLead({ host: 'sargasses-martinique.com', beaconResult: true })
  submit('  Hotel@Example.TEST ', 'map_world')
  assert.equal(storage.sg_email, 'hotel@example.test', 'captured email must be stored normalized for payment prefill')
}
{
  // Sandbox / navigation privée sans localStorage → la capture doit survivre
  // (aucune exception) et le reste du tunnel doit tourner à l'identique.
  const { submit, calls } = makeSubmitLead({ host: 'sargasses-martinique.com', beaconResult: true, noWindowStorage: true })
  submit('hotel@example.test', 'map_world')
  assert.equal(calls.analytics.length, 1, 'missing window.localStorage must not break the lead funnel')
  assert.equal(calls.beacon.length, 1, 'missing window.localStorage must not break the Apps Script sink')
}
{
  // Un email vide ne doit JAMAIS écraser une valeur déjà présente.
  const { submit, storage } = makeSubmitLead({ host: 'sargasses-martinique.com', beaconResult: true })
  submit('keeper@example.test', 'chasse')
  submit('', 'chasse')
  assert.equal(storage.sg_email, 'keeper@example.test', 'an empty capture must not erase a stored email')
}

console.log('PASS: lead funnel event is persisted when sendBeacon succeeds')
console.log('PASS: keepalive fetch fallback preserves the lead and funnel event')
console.log('PASS: region attribution works for GP, MQ and new USD regions')
console.log('PASS: email remains excluded from analytics payload')
console.log('PASS: lead is persisted to the Supabase leads sink with email+island+source')
console.log('PASS: ?leads_supabase=0 disables only the leads sink (Apps Script untouched)')
console.log('PASS: unconfigured Supabase and remote-analytics gate no-op the leads sink')
console.log('PASS: captured email is stored normalized for payment prefill')
console.log('PASS: a missing window.localStorage never breaks the lead funnel')
console.log('PASS: an empty capture never erases an already stored email')
