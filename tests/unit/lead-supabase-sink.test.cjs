#!/usr/bin/env node
'use strict'

// Test unitaire du sink Supabase `leads` (saveLead dans src/supabasePhotos.js).
// Prouve : POST keepalive vers /rest/v1/leads, payload {email normalisé, island,
// source, domain}, no-op si Supabase non configuré / email vide, jamais bloquant.

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/supabasePhotos.js'), 'utf8')
const start = src.indexOf('export function saveLead(')
const end = src.indexOf('/**', start + 'export function saveLead('.length)
assert.ok(start >= 0 && end > start, 'saveLead must remain a discoverable source function')

const functionSource = src.slice(start, end).replace('export function saveLead', 'function saveLead')

const makeSaveLead = (options = {}) => {
  const calls = { fetch: [] }
  const fetchMock = (url, init) => {
    calls.fetch.push({ url, init })
    return Promise.resolve({ ok: true })
  }
  const save = new Function(
    'supabaseConfigured', 'SUPABASE_URL', 'headers', 'fetch', 'location',
    functionSource + '\nreturn saveLead;'
  )(
    () => options.configured !== false,
    'https://example.supabase.co',
    (extra) => Object.assign({ apikey: 'anon', Authorization: 'Bearer anon' }, extra || {}),
    fetchMock,
    { hostname: options.hostname || 'www.sargasses-martinique.com' }
  )
  return { save, calls }
}

// 1) Payload nominal : email normalisé (trim+minuscules), island, source, domain sans www.
{
  const { save, calls } = makeSaveLead()
  save({ email: '  Lead@Example.TEST ', island: 'MQ', source: 'paywall_lead' })
  assert.equal(calls.fetch.length, 1)
  const { url, init } = calls.fetch[0]
  assert.equal(url, 'https://example.supabase.co/rest/v1/leads')
  assert.equal(init.method, 'POST')
  assert.equal(init.keepalive, true, 'lead insert must survive page unload')
  const body = JSON.parse(init.body)
  assert.deepEqual(body, {
    email: 'lead@example.test',
    island: 'MQ',
    source: 'paywall_lead',
    domain: 'sargasses-martinique.com',
  })
  assert.equal(init.headers['Content-Type'], 'application/json')
  assert.equal(init.headers.apikey, 'anon')
}

// 2) Champs optionnels → null explicite (jamais undefined dans le JSON).
{
  const { save, calls } = makeSaveLead()
  save({ email: 'a@b.co' })
  const body = JSON.parse(calls.fetch[0].init.body)
  assert.equal(body.island, null)
  assert.equal(body.source, null)
  assert.equal(body.domain, 'sargasses-martinique.com')
}

// 3) Supabase non configuré → no-op silencieux.
{
  const { save, calls } = makeSaveLead({ configured: false })
  save({ email: 'a@b.co', island: 'GP' })
  assert.equal(calls.fetch.length, 0)
}

// 4) Email vide / absent → no-op (jamais de ligne leads sans email).
{
  const { save, calls } = makeSaveLead()
  save({ email: '   ', island: 'MQ' })
  save({})
  save()
  assert.equal(calls.fetch.length, 0)
}

// 5) fetch qui throw / location absente → jamais d'exception vers l'appelant.
{
  const save = new Function(
    'supabaseConfigured', 'SUPABASE_URL', 'headers', 'fetch', 'location',
    functionSource + '\nreturn saveLead;'
  )(
    () => true,
    'https://example.supabase.co',
    (extra) => extra || {},
    () => { throw new Error('network down') },
    undefined
  )
  assert.doesNotThrow(() => save({ email: 'a@b.co', island: 'MQ' }))
}

console.log('PASS: saveLead POSTs a keepalive insert to /rest/v1/leads with normalized payload')
console.log('PASS: optional lead fields serialize as null')
console.log('PASS: unconfigured Supabase no-ops silently')
console.log('PASS: empty/missing email never reaches the leads table')
console.log('PASS: transport failure never throws to the caller')
