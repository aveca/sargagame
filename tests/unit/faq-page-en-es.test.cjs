#!/usr/bin/env node
'use strict'
/**
 * faq-page-en-es.test.cjs — garde page /faq/ régions USD.
 * Baseline live 2026-12-22 ~22:00 -04 : /faq/ en 404 sur Punta Cana, Miami,
 * Cancún, Tulum (200 FR MQ/GP). Verrouille : génération dans la langue du
 * domaine (offerLang), no-op MQ/GP, prix des 3 passes + CTA dérivés du
 * catalogue (aucun prix en dur), observation datée / suspendue ≥ 36 h,
 * aucune promesse temps réel ni jours gratuits, liens cibles existants,
 * câblage build (vite) ET packaging (prepare-ftp).
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const { generateFaqPage } = require(path.join(ROOT, 'scripts/lib/faq-page.cjs'))
const { B2C } = require(path.join(ROOT, 'scripts/lib/commercial-catalog.cjs'))
const p30 = B2C.usd.find(o => o.pass === 'p30')

const src = fs.readFileSync(path.join(ROOT, 'scripts/lib/faq-page.cjs'), 'utf8')
assert.ok(!/\$\d+[.,]\d{2}/.test(src), 'prix en dur dans faq-page.cjs')
assert.ok(src.includes("require('./commercial-catalog.cjs')"), 'prix non dérivé du catalogue')

const now = Date.parse('2026-12-22T20:00:00Z')
for (const [region, lang, must, mustNot] of [
  [{ id: 'florida', name: 'Florida', domain: 'sargassummiami.com', primaryLang: 'en', currency: 'USD' }, 'en',
    ['Frequently asked questions', 'Is this a subscription?', '/refund/', '/reliability/', '/en/sargassum-alerts/'], ['Preguntas frecuentes']],
  [{ id: 'puntacana', name: 'Punta Cana', domain: 'sargassumpuntacana.com', primaryLang: 'en', currency: 'USD' }, 'en',
    ['Frequently asked questions'], ['Preguntas frecuentes']],
  [{ id: 'tulum', name: 'Tulum', domain: 'sargazotulum.com', primaryLang: 'es', currency: 'USD' }, 'es',
    ['Preguntas frecuentes', '¿Es una suscripción?', '/reembolso/', '/fiabilidad/', '/es/alertas-sargazo/'], ['Frequently asked questions']],
  [{ id: 'rivieramaya', name: 'Cancún', domain: 'sargassumcancun.com', primaryLang: 'es', currency: 'USD' }, 'es',
    ['Preguntas frecuentes'], ['Frequently asked questions']],
]) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'faq-'))
  fs.writeFileSync(path.join(dist, 'sitemap.xml'),
    `<?xml version="1.0"?><urlset><url><loc>https://${region.domain}/</loc></url>\n</urlset>`)
  assert.deepEqual(generateFaqPage(region, dist, now), ['faq'], region.id)
  const html = fs.readFileSync(path.join(dist, 'faq/index.html'), 'utf8')
  assert.ok(html.includes(`<html lang="${lang}">`), `${region.id} lang`)
  assert.ok(html.includes(`<link rel="canonical" href="https://${region.domain}/faq/"/>`), `${region.id} canonical`)
  for (const m of must) assert.ok(html.includes(m), `${region.id} manque ${m}`)
  for (const m of mustNot) assert.ok(!html.includes(m), `${region.id} contient ${m}`)
  for (const p of B2C.usd) assert.ok(html.includes(p.price), `${region.id} prix ${p.pass} catalogue`)
  assert.ok(html.includes('data-testid="faq-pass-cta"'), `${region.id} CTA`)
  assert.ok(html.includes(`/premium/?utm_source=faq_${lang}`), `${region.id} CTA cible premium`)
  assert.ok(html.includes(`${p30.days} ${lang === 'es' ? 'días' : 'days'}, ${p30.price}`), `${region.id} CTA durée+prix`)
  assert.ok(html.includes('"@type":"FAQPage"'), `${region.id} FAQPage JSON-LD`)
  assert.ok(!/real-time|tiempo real|free days|días gratis|jours gratuits/i.test(html), `${region.id} promesse interdite`)
  const sm = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8')
  assert.ok(sm.includes(`https://${region.domain}/faq/`), `${region.id} sitemap`)
  generateFaqPage(region, dist, now)
  const sm2 = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8')
  assert.equal(sm2.split('/faq/').length - 1, 1, `${region.id} sitemap doublon`)
}

// MQ/GP intouchés (leur /faq/ FR existe déjà).
assert.deepEqual(generateFaqPage({ id: 'mq', domain: 'sargasses-martinique.com' }, os.tmpdir(), now), [])
assert.deepEqual(generateFaqPage({ id: 'gp', domain: 'sargasses-guadeloupe.com' }, os.tmpdir(), now), [])
assert.deepEqual(generateFaqPage(null, os.tmpdir(), now), [])

// Câblage build + packaging (sans prepare-ftp, page build seule = risque 404 live).
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
const prepare = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf8')
assert.ok(vite.includes("generateFaqPage(REGION, resolve(__dirname, 'dist'))"), 'vite non câblé')
assert.ok(prepare.includes('generateFaqPage(region, out)'), 'prepare-ftp non câblé')

console.log('faq-page-en-es.test.cjs — OK (EN/ES USD, prix catalogue, daté, build+packaging)')
