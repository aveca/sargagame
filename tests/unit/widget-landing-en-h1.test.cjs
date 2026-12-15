#!/usr/bin/env node
'use strict'

/**
 * widget-landing-en-h1.test.cjs — /en/widget/ et /es/widget/ ne doivent plus
 * servir un <h1> français.
 *
 * DÉFAUT MESURÉ (2026-12-16, dist/en/widget/index.html) :
 * la page se déclare `lang="en"` (canonical anglais) mais gardait le h1 FR
 * « Le widget d’observation des plages pour votre site ». Idem /es/widget/.
 *
 * Correctif : localisation centralisée dans scripts/lib/widget-landing-i18n.cjs
 * (utilisée par vite.config), h1 traduit EN/ES, le reste de la page inchangé.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { localizeWidgetLanding, H1_FR } = require('../../scripts/lib/widget-landing-i18n.cjs')

const root = path.resolve(__dirname, '..', '..')
const base = fs.readFileSync(path.join(root, 'public', 'widget', 'index.html'), 'utf8')

// ── 0. La source FR est intacte : h1 français présent, une seule fois ──────
assert.ok(base.includes(H1_FR), 'public/widget/index.html doit garder son h1 FR (source)')

// ── 1. EN : h1 anglais, plus de h1 FR, lang et canonical anglais ──────────
const en = localizeWidgetLanding(base, 'en')
assert.match(en, /<html lang="en">/, 'EN : lang doit être "en"')
assert.ok(!en.includes(H1_FR), 'EN : le h1 français ne doit plus être servi')
const enH1 = /<h1>([^<]*)<\/h1>/.exec(en)
assert.ok(enH1, 'EN : la page doit conserver un <h1>')
assert.match(enH1[1], /widget/i, 'EN : le h1 doit rester une phrase sur le widget, reçu ' + JSON.stringify(enH1[1]))
assert.match(enH1[1], /your website/i, 'EN : le h1 doit être en anglais')
assert.match(en, /<link rel="canonical" href="https:\/\/sargasses-martinique\.com\/en\/widget\/" \/>/, 'EN : canonical /en/widget/')
assert.strictEqual((en.match(/<h1>/g) || []).length, 1, 'EN : un seul <h1>')

// ── 1b. <title> et meta description localisés (même défaut que le h1) ───────
const titleOf = (h) => (/<title>([^<]*)<\/title>/.exec(h) || [])[1] || ''
const descOf = (h) => (/<meta name="description" content="([^"]*)"/.exec(h) || [])[1] || ''
assert.ok(!/sargasses/i.test(titleOf(en)), 'EN : le <title> ne doit plus dire « sargasses » (français), reçu ' + JSON.stringify(titleOf(en)))
assert.match(titleOf(en), /sargassum widget/i, 'EN : le <title> doit être anglais')
assert.ok(!/^Widget gratuit/.test(descOf(en)), 'EN : la description ne doit plus être française, reçu ' + JSON.stringify(descOf(en).slice(0, 40)))
assert.match(descOf(en), /Free widget/i, 'EN : la description doit être anglaise')

// ── 2. ES : h1 espagnol, plus de h1 FR, lang et canonical espagnol ────────
const es = localizeWidgetLanding(base, 'es')
assert.match(es, /<html lang="es">/, 'ES : lang doit être "es"')
assert.ok(!es.includes(H1_FR), 'ES : le h1 français ne doit plus être servi')
const esH1 = /<h1>([^<]*)<\/h1>/.exec(es)
assert.ok(esH1, 'ES : la page doit conserver un <h1>')
assert.match(esH1[1], /widget/i, 'ES : le h1 doit rester une phrase sur le widget, reçu ' + JSON.stringify(esH1[1]))
assert.match(esH1[1], /sitio web/i, 'ES : le h1 doit être en espagnol')
assert.match(es, /<link rel="canonical" href="https:\/\/sargasses-martinique\.com\/es\/widget\/" \/>/, 'ES : canonical /es/widget/')
assert.strictEqual((es.match(/<h1>/g) || []).length, 1, 'ES : un seul <h1>')
assert.ok(!/sargasses/i.test(titleOf(es)), 'ES : le <title> ne doit plus dire « sargasses », reçu ' + JSON.stringify(titleOf(es)))
assert.match(titleOf(es), /sargazo/i, 'ES : le <title> doit être espagnol')
assert.ok(!/^Widget gratuit/.test(descOf(es)), 'ES : la description ne doit plus être française')
assert.match(descOf(es), /Widget gratis/i, 'ES : la description doit être espagnole')

// ── 3. FR (ou autre langue) : la source n'est jamais modifiée ─────────────
assert.strictEqual(localizeWidgetLanding(base, 'fr'), base, 'FR : la page source doit sortir inchangée')

console.log('OK Test 1: /en/widget/ - h1 anglais, plus de h1 français, lang + canonical EN')
console.log('OK Test 2: /es/widget/ - h1 espagnol, plus de h1 français, lang + canonical ES')
console.log('OK Test 3: la page FR source reste inchangée')
