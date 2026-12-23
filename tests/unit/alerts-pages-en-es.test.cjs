#!/usr/bin/env node
'use strict'
/**
 * alerts-pages-en-es.test.cjs — garde pages alertes régions USD.
 * Baseline live 2026-12-22 : /en/sargassum-alerts/ et /es/alertas-sargazo/
 * en 404 sur Miami, Punta Cana, Cancún, Tulum (200 MQ/GP). Verrouille :
 * génération EN+ES par région USD, no-op MQ/GP, CTA durée+prix dérivé du
 * catalogue (aucun prix en dur dans le générateur), observation datée /
 * suspendue ≥ 36 h, aucune promesse temps réel ni jours gratuits,
 * câblage build (vite) ET packaging (prepare-ftp, purge du préfixe primaire).
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const { generateAlertsPages, observationState } = require(path.join(ROOT, 'scripts/lib/alerts-page.cjs'))
const { B2C } = require(path.join(ROOT, 'scripts/lib/commercial-catalog.cjs'))
const p30 = B2C.usd.find(o => o.pass === 'p30')

const src = fs.readFileSync(path.join(ROOT, 'scripts/lib/alerts-page.cjs'), 'utf8')
assert.ok(!/\$\d+[.,]\d{2}/.test(src), 'prix en dur dans alerts-page.cjs')
assert.ok(src.includes("require('./commercial-catalog.cjs')"), 'prix non dérivé du catalogue')

// États d'observation : datée < 36 h, suspendue ≥ 36 h, inconnue sans source.
const now = Date.parse('2026-12-22T20:00:00Z')
assert.equal(observationState({ source: 'erddap-live', erddapTimestamp: '2026-12-21T12:00:00Z' }, now).state, 'dated')
assert.equal(observationState({ source: 'erddap-live', erddapTimestamp: '2026-12-20T00:00:00Z' }, now).state, 'suspended')
assert.equal(observationState({ source: 'other', erddapTimestamp: '2026-12-22T12:00:00Z' }, now).state, 'unknown')
assert.equal(observationState(null, now).state, 'unknown')

for (const region of [
  { id: 'florida', name: 'Florida', domain: 'sargassummiami.com', primaryLang: 'en', currency: 'USD' },
  { id: 'tulum', name: 'Tulum', domain: 'sargazotulum.com', primaryLang: 'es', currency: 'USD' },
]) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'alerts-'))
  fs.writeFileSync(path.join(dist, 'sitemap.xml'),
    `<?xml version="1.0"?><urlset><url><loc>https://${region.domain}/</loc></url>\n</urlset>`)
  const written = generateAlertsPages(region, dist, now)
  assert.deepEqual(written, ['en/sargassum-alerts', 'es/alertas-sargazo'])
  const en = fs.readFileSync(path.join(dist, 'en/sargassum-alerts/index.html'), 'utf8')
  const es = fs.readFileSync(path.join(dist, 'es/alertas-sargazo/index.html'), 'utf8')
  assert.ok(en.includes(`<link rel="canonical" href="https://${region.domain}/en/sargassum-alerts/"/>`), 'canonical EN')
  assert.ok(es.includes(`<link rel="canonical" href="https://${region.domain}/es/alertas-sargazo/"/>`), 'canonical ES')
  assert.ok(en.includes('hreflang="es"') && es.includes('hreflang="en"'), 'hreflang croisés')
  assert.ok(en.includes(`${p30.days} days, ${p30.price}`), 'CTA EN durée+prix catalogue')
  assert.ok(es.includes(`${p30.days} días, ${p30.price}`), 'CTA ES durée+prix catalogue')
  assert.ok(en.includes('data-testid="alerts-pass-cta"') && en.includes('/premium/?utm_source=alerts_en'), 'CTA EN cible premium')
  assert.ok(es.includes('/premium/?utm_source=alerts_es'), 'CTA ES cible premium')
  for (const html of [en, es]) {
    assert.ok(!/real-time|tiempo real|free days|días gratis|jours gratuits/i.test(html), 'promesse interdite')
  }
  const sm = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8')
  assert.ok(sm.includes(`https://${region.domain}/en/sargassum-alerts/`), 'sitemap EN')
  assert.ok(sm.includes(`https://${region.domain}/es/alertas-sargazo/`), 'sitemap ES')
  // Idempotence (build + packaging) : pas de doublon sitemap.
  generateAlertsPages(region, dist, now)
  const sm2 = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8')
  assert.equal(sm2.split('/en/sargassum-alerts/').length - 1, 1, 'sitemap doublon EN')
}

// MQ/GP intouchés.
assert.deepEqual(generateAlertsPages({ id: 'mq', domain: 'sargasses-martinique.com' }, os.tmpdir(), now), [])
assert.deepEqual(generateAlertsPages(null, os.tmpdir(), now), [])

// Câblage build + packaging (sans prepare-ftp, la purge du préfixe primaire
// laisserait Miami /en/ et Tulum /es/ en 404 live).
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
const prepare = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf8')
assert.ok(vite.includes("generateAlertsPages(REGION, resolve(__dirname, 'dist'))"), 'vite non câblé')
assert.ok(prepare.includes('generateAlertsPages(region, out)'), 'prepare-ftp non câblé')

console.log('alerts-pages-en-es.test.cjs — OK (EN/ES USD, CTA catalogue, daté/suspendu, build+packaging)')
