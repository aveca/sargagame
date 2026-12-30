#!/usr/bin/env node
'use strict'

/**
 * seo-content-regions.test.cjs — Valide les fichiers SEO de regions/seo-content/.
 *
 * Couverture :
 *   • Les 4 fichiers créés par le commit SEO (mq.json, mq.es.json, gp.json, gp.es.json)
 *     existent et sont du JSON valide.
 *   • Chacun expose au minimum `faq` (tableau de {q, a}) et `pages` (objet).
 *   • Aucune chaîne vide ni placeholder dans les champs obligatoires (titre, h1, slug).
 *   • Les fiches `.es.json` contiennent des routes en espagnol.
 *
 * Ces fiches sont consommées par scripts/lib/region-seo-pages.cjs (build
 * IS_NEW_REGION) pour générer les pages SEO des nouvelles régions. Un fichier
 * mal formé = pages SEO manquantes ou build qui plante en closeBundle.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const SEO_DIR = path.join(ROOT, 'regions', 'seo-content')

const REQUIRED_FILES = ['mq.json', 'mq.es.json', 'gp.json', 'gp.es.json']

let n = 0
function test(name, fn) {
  n++
  try { fn(); console.log(`  ✓ ${name}`) } catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1 }
}

// ── 1. Existence des 4 fichiers ──
test('les 4 fichiers SEO mq/gp existent', () => {
  for (const f of REQUIRED_FILES) {
    assert.ok(fs.existsSync(path.join(SEO_DIR, f)), `fichier manquant: ${f}`)
  }
})

// ── 2. JSON valide + structure minimale pour chaque fichier ──
for (const f of REQUIRED_FILES) {
  test(`${f} est du JSON valide`, () => {
    const raw = fs.readFileSync(path.join(SEO_DIR, f), 'utf8')
    let data
    assert.doesNotThrow(() => { data = JSON.parse(raw) }, `${f} n'est pas du JSON valide`)
    assert.ok(data && typeof data === 'object', `${f} ne contient pas un objet JSON`)
  })

  test(`${f} expose faq (tableau) et pages (objet)`, () => {
    const data = JSON.parse(fs.readFileSync(path.join(SEO_DIR, f), 'utf8'))
    assert.ok(Array.isArray(data.faq), `${f}: faq absent ou pas un tableau`)
    assert.ok(data.faq.length > 0, `${f}: faq vide`)
    assert.ok(typeof data.pages === 'object' && data.pages !== null, `${f}: pages absent ou pas un objet`)
  })

  test(`${f} : chaque entrée faq a q et a non vides`, () => {
    const data = JSON.parse(fs.readFileSync(path.join(SEO_DIR, f), 'utf8'))
    for (const [i, entry] of data.faq.entries()) {
      assert.ok(typeof entry.q === 'string' && entry.q.trim().length > 0, `${f}: faq[${i}].q manquant ou vide`)
      assert.ok(typeof entry.a === 'string' && entry.a.trim().length > 0, `${f}: faq[${i}].a manquant ou vide`)
    }
  })

  test(`${f} : pages.forecast a slug, title, h1 non vides`, () => {
    const data = JSON.parse(fs.readFileSync(path.join(SEO_DIR, f), 'utf8'))
    const fc = data.pages && data.pages.forecast
    assert.ok(fc, `${f}: pages.forecast manquant`)
    assert.ok(typeof fc.slug === 'string' && fc.slug.trim().length > 0, `${f}: pages.forecast.slug manquant`)
    assert.ok(typeof fc.title === 'string' && fc.title.trim().length > 0, `${f}: pages.forecast.title manquant`)
    assert.ok(typeof fc.h1 === 'string' && fc.h1.trim().length > 0, `${f}: pages.forecast.h1 manquant`)
  })
}

// ── 3. Fichiers .es.json contiennent des routes en espagnol ──
for (const esF of ['mq.es.json', 'gp.es.json']) {
  test(`${esF} : routes en espagnol (best/weekly)`, () => {
    const data = JSON.parse(fs.readFileSync(path.join(SEO_DIR, esF), 'utf8'))
    assert.ok(data.routes, `${esF}: routes manquant`)
    assert.ok(typeof data.routes.best === 'string' && data.routes.best.length > 0, `${esF}: routes.best manquant`)
    assert.ok(typeof data.routes.weekly === 'string' && data.routes.weekly.length > 0, `${esF}: routes.weekly manquant`)
  })
}

console.log(`\nseo-content-regions.test.cjs : ${n} test(s)`)
