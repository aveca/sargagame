#!/usr/bin/env node
'use strict'

/**
 * analytics-consent-gating.test.cjs — RGPD : AUCUN puits analytics ne reçoit
 * d'événement sans consentement mesure d'audience explicite.
 *
 * DÉFAUT RÉEL (review de la PR #1909) : `sgAnalyticsGranted()` ne protégeait que
 * l'appel GA4. `track()` continuait d'envoyer :
 *   - les événements critiques par `sendBeacon` vers Apps Script (+ file locale),
 *   - les événements allowlistés vers Supabase,
 * et `logAnalyticsEvent()` (src/supabasePhotos.js) écrivait sans vérifier le
 * consentement. Un visiteur ayant REFUSÉ continuait donc d'être mesuré.
 *
 * CONTRAT VERROUILLÉ ICI, puits par puits :
 *   1. GA4          : garde `sgAnalyticsGranted()` (déjà présente) ;
 *   2. beacon Apps Script + file localStorage : refus = ZÉRO beacon, ZÉRO file ;
 *      acceptation = 1 beacon + 1 entrée en file ;
 *   3. Supabase via `logAnalyticsEvent()` : refus = ZÉRO fetch ; acceptation =
 *      1 POST vers `analytics_events` ; `window.sgConsent` prime sur la clé
 *      persistée (même normalisation que le shell).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const app = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8')
const supabase = fs.readFileSync(path.join(root, 'src/supabasePhotos.js'), 'utf8')

// ── 1. GA4 et Supabase : gardes statiques dans track() ──────────────────────
assert.match(app, /if\(remoteEnabled&&sgAnalyticsGranted\(\)\)try\{window\.gtag\("event",event,p\)\}/,
  'GA4 must stay behind sgAnalyticsGranted()')

const supabaseSinkStart = app.indexOf('if(remoteEnabled&&SG_FUNNEL_EVENTS.has(event)){try{')
const supabaseSinkEnd = app.indexOf('\n}', supabaseSinkStart)
assert.ok(supabaseSinkStart >= 0 && supabaseSinkEnd > supabaseSinkStart,
  'the Supabase sink must remain discoverable in track()')
const supabaseSink = app.slice(supabaseSinkStart, supabaseSinkEnd)
const consentIndex = supabaseSink.indexOf('sgAnalyticsGranted()')
const adapterCallIndex = supabaseSink.indexOf('logAnalyticsEvent(event,p,')
assert.ok(consentIndex >= 0 && adapterCallIndex > consentIndex,
  'track() must check sgAnalyticsGranted() BEFORE calling the Supabase adapter')

// ── 2. Beacon Apps Script + file locale : comportement réel ────────────────
const beaconStart = app.indexOf('if(remoteEnabled&&critical){')
const beaconEnd = app.indexOf('// Tracking FIRST-PARTY', beaconStart)
assert.ok(beaconStart >= 0 && beaconEnd > beaconStart, 'the critical beacon block must remain discoverable')
const beaconBlock = app.slice(beaconStart, beaconEnd)

function runBeaconBlock(granted) {
  const beacons = []
  const store = {}
  const run = new Function(
    'remoteEnabled', 'critical', 'event', 'p', 'sgAnalyticsGranted',
    'IS_NEW_REGION', 'REGION', 'window', 'localStorage', 'TRACK_QUEUE_KEY',
    'navigator', 'APPS_SCRIPT_URL', 'Date',
    beaconBlock
  )
  run(
    true, true, 'sg_pass_cta', { cents: 900 },
    () => granted,
    false, { id: 'mq' },
    { location: { hostname: 'sargasses-martinique.com' } },
    {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v) },
    },
    'sg_track_queue',
    { sendBeacon: (url, body) => { beacons.push({ url, body }); return true } },
    'https://example.test/apps-script',
    Date
  )
  return { beacons, store }
}

{
  const denied = runBeaconBlock(false)
  assert.equal(denied.beacons.length, 0,
    'consent refused: no beacon may reach Apps Script')
  assert.equal(Object.hasOwn(denied.store, 'sg_track_queue'), false,
    'consent refused: no event may be queued locally for later replay')

  const granted = runBeaconBlock(true)
  assert.equal(granted.beacons.length, 1,
    'consent granted: the critical event is beaconed exactly once')
  const payload = JSON.parse(granted.beacons[0].body)
  assert.equal(payload.type, 'analytics_event')
  assert.equal(payload.e, 'sg_pass_cta')
  const queued = JSON.parse(granted.store.sg_track_queue)
  assert.equal(queued.length, 1, 'consent granted: the anti-loss queue keeps the event')
  assert.equal(queued[0].e, 'sg_pass_cta')
}

// ── 3. Supabase : comportement réel de logAnalyticsEvent() ─────────────────
const adapterStart = supabase.indexOf('function analyticsConsentGranted()')
const adapterEnd = supabase.indexOf('export async function uploadBeachPhoto', adapterStart)
assert.ok(adapterStart >= 0 && adapterEnd > adapterStart,
  'analyticsConsentGranted + logAnalyticsEvent must remain discoverable')
const adapterSource = supabase.slice(adapterStart, adapterEnd).replace('export function logAnalyticsEvent', 'function logAnalyticsEvent')

function runAdapter(options = {}) {
  const calls = []
  const fetchMock = (url, init) => {
    calls.push({ url, init })
    return Promise.resolve({ ok: true })
  }
  const localStorageMock = { sg_cookie_consent: options.consent }
  const sessionStorageMock = { sg_sid: 'tab-session-123' }
  const windowMock = {
    sgConsent: options.sgConsent,
    location: { hostname: 'sargasses-martinique.com' },
  }
  const make = new Function(
    'isRemoteAnalyticsEnabled', 'supabaseConfigured', 'headers', 'SUPABASE_URL',
    'fetch', 'window', 'localStorage', 'sessionStorage', 'location',
    adapterSource + '\nreturn logAnalyticsEvent;'
  )
  const logAnalyticsEvent = make(
    () => options.remote !== false,
    () => options.configured !== false,
    (extra) => Object.assign({ apikey: 'anon' }, extra || {}),
    'https://supabase.test',
    fetchMock,
    windowMock,
    localStorageMock,
    sessionStorageMock,
    windowMock.location
  )
  logAnalyticsEvent(options.event === undefined ? 'sg_event' : options.event, { source: 'map' }, 'MQ')
  return calls
}

{
  const refused = runAdapter({})
  assert.equal(refused.length, 0,
    'no stored consent: the Supabase adapter must not emit anything')

  const explicitlyDenied = runAdapter({ consent: 'denied' })
  assert.equal(explicitlyDenied.length, 0,
    'explicit refusal: the Supabase adapter must not emit anything')

  const accepted = runAdapter({ consent: 'granted' })
  assert.equal(accepted.length, 1,
    'consent granted: exactly one POST to Supabase')
  assert.ok(accepted[0].url.endsWith('/rest/v1/analytics_events'),
    'the write targets the analytics_events table')
  const body = JSON.parse(accepted[0].init.body)
  assert.equal(body.event, 'sg_event')
  assert.equal(body.params.hostname, 'sargasses-martinique.com')
  assert.equal(body.params.sid, 'tab-session-123',
    'the tab sid is attached only after opt-in')
  assert.equal(body.island, 'MQ')

  const historicalAlias = runAdapter({ consent: 'accepted' })
  assert.equal(historicalAlias.length, 1,
    'the historical "accepted" alias keeps working')

  const sgConsentGranted = runAdapter({ consent: 'denied', sgConsent: { granted: () => true } })
  assert.equal(sgConsentGranted.length, 1,
    'window.sgConsent.granted() is authoritative (same normalization as the shell)')

  const sgConsentDenied = runAdapter({ consent: 'granted', sgConsent: { granted: () => false } })
  assert.equal(sgConsentDenied.length, 0,
    'window.sgConsent refusal wins over a stale stored value')

  const remoteOff = runAdapter({ consent: 'granted', remote: false })
  assert.equal(remoteOff.length, 0,
    'remote analytics disabled (local preview): nothing is emitted')

  const noEvent = runAdapter({ consent: 'granted', event: '' })
  assert.equal(noEvent.length, 0, 'an empty event name is never emitted')
}

console.log('PASS: GA4, Apps Script beacon, local queue and Supabase all stay silent without analytics consent')
console.log('PASS: with consent, each sink receives the event exactly once (beacon + queue + Supabase)')
console.log('PASS: window.sgConsent is authoritative and the historical "accepted" alias still works')
