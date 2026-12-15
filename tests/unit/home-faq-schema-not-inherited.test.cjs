#!/usr/bin/env node
/**
 * Non-régression SEO : la FAQPage de la home ne doit pas être héritée.
 *
 * Défaut mesuré le 2026-12-14 (build MQ) : 106 des 557 pages HTML livrées
 * portaient la FAQPage de la home (questions Martinique/Guadeloupe) alors que
 * ces Q/R n'apparaissent pas sur la page, et 30 pages en avaient DEUX (la
 * home + la leur) → schema invalide / richesse perdue.
 *
 * A) 6 régions : le HTML de home GÉNÉRÉ par le transform Vite garde exactement
 *    une FAQPage ; stripHomeFaqSchema la retire et préserve les autres schémas.
 * B) dist/ (si présent) : aucune sous-page livrée ne porte la FAQPage de la home
 *    et aucune n'a plus d'une FAQPage.
 *
 * Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const { stripHomeFaqSchema } = require(path.join(ROOT, 'scripts/lib/home-faq-schema.cjs'))
const REGION_IDS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']

function jsonLdBlocks(html) {
  return [...String(html).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(m => { try { return JSON.parse(m[1]) } catch { return null } })
    .filter(Boolean)
}
function faqBlocks(html) {
  return jsonLdBlocks(html).filter(o => o['@type'] === 'FAQPage')
}
function walkHtml(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['assets', 'api', 'data', 'images', 'icons', 'fonts', 'videos', 'beaches'].includes(e.name)) continue
    const full = path.join(dir, e.name)
    if (e.isDirectory()) walkHtml(full, out)
    else if (e.name.endsWith('.html')) out.push(full)
  }
  return out
}

async function renderRegion(regionId) {
  process.env.VITE_REGION = regionId
  const { loadConfigFromFile } = await import('vite')
  const loaded = await loadConfigFromFile(
    { command: 'build', mode: 'production' },
    path.join(ROOT, 'vite.config.js'),
  )
  assert.ok(loaded && loaded.config, regionId + ': la config Vite se charge')
  const flatten = items => items.flatMap(item => Array.isArray(item) ? flatten(item) : [item])
  const plugin = flatten(loaded.config.plugins || []).find(item => item && item.name === 'region-index-html')
  assert.ok(plugin, regionId + ': plugin region-index-html présent')
  const transform = typeof plugin.transformIndexHtml === 'function'
    ? plugin.transformIndexHtml
    : plugin.transformIndexHtml && plugin.transformIndexHtml.handler
  assert.equal(typeof transform, 'function', regionId + ': transformIndexHtml appelable')

  const sourceHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  const html = await transform(sourceHtml)

  // 1. La home générée porte exactement UNE FAQPage (contrôle anti-sur-strip).
  const homeFaqs = faqBlocks(html)
  assert.equal(homeFaqs.length, 1, regionId + ': la home garde exactement 1 FAQPage')
  assert.ok(Array.isArray(homeFaqs[0].mainEntity) && homeFaqs[0].mainEntity.length > 0,
    regionId + ': la FAQPage de la home a des questions')

  // 2. Le template sous-page n'en garde aucune.
  const stripped = stripHomeFaqSchema(html)
  assert.equal(faqBlocks(stripped).length, 0, regionId + ': aucune FAQPage dans le template sous-page')

  // 3. Aucun autre schéma perdu (seul le bloc FAQPage disparaît).
  assert.equal(jsonLdBlocks(stripped).length, jsonLdBlocks(html).length - 1,
    regionId + ': les autres blocs JSON-LD sont préservés')

  // 4. Idempotent (rejoué sur un HTML déjà nettoyé).
  assert.equal(stripHomeFaqSchema(stripped), stripped, regionId + ': strip idempotent')
  console.log(regionId + ': home FAQPage conservée, héritage sous-page retiré PASS')
}

function normalizeQuestions(faq) {
  return (faq.mainEntity || [])
    .map(q => String(q.name || '').replace(/Martinique|Guadeloupe/g, '<island>'))
}

function checkDist() {
  const dist = path.join(ROOT, 'dist')
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    console.log('dist/ absent (pas de build local) — volet B sauté, volet A (6 régions) fait foi')
    return
  }
  const homeFaqs = faqBlocks(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'))
  assert.equal(homeFaqs.length, 1, 'dist: la home porte exactement 1 FAQPage')
  // Signature = jeu EXACT de questions (normalisées île) : une FAQ de page qui
  // partage une seule question avec la home (ex. /faq/) n'est pas un héritage.
  const signature = faq => normalizeQuestions(faq).sort().join('|')
  const homeSignature = signature(homeFaqs[0])

  let inherited = []
  let duplicated = []
  let pages = 0
  for (const file of walkHtml(dist)) {
    const rel = path.relative(dist, file).split(path.sep).join('/')
    if (rel === 'index.html') continue
    pages++
    const faqs = faqBlocks(fs.readFileSync(file, 'utf8'))
    if (faqs.length > 1) duplicated.push(rel + ' (' + faqs.length + ')')
    if (faqs.some(faq => signature(faq) === homeSignature)) inherited.push(rel)
  }
  assert.deepEqual(inherited.slice(0, 10), [], 'dist: aucune sous-page n hérite la FAQPage de la home (' + pages + ' pages scannées)')
  assert.deepEqual(duplicated.slice(0, 10), [], 'dist: aucune page avec plus d une FAQPage')
  console.log('dist: ' + pages + ' sous-pages sans FAQPage héritée ni doublon PASS')
}

if (process.argv[2] === '--render-region') {
  renderRegion(process.argv[3]).catch(error => {
    console.error(error && error.stack || error)
    process.exit(1)
  })
} else {
  for (const regionId of REGION_IDS) {
    const result = spawnSync(process.execPath, [__filename, '--render-region', regionId], {
      cwd: ROOT,
      env: { ...process.env, VITE_REGION: regionId },
      encoding: 'utf8',
      maxBuffer: 2 * 1024 * 1024,
    })
    if (result.stdout) process.stdout.write(result.stdout)
    if (result.stderr) process.stderr.write(result.stderr)
    assert.equal(result.status, 0, regionId + ': validation de la FAQPage home/sous-page échouée')
  }
  checkDist()
  console.log('HOME_FAQ_SCHEMA_NOT_INHERITED PASS (6 régions)')
}
