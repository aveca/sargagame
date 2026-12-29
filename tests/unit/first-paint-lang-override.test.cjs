#!/usr/bin/env node
'use strict'

/**
 * first-paint-lang-override.test.cjs — le premier peint parle la langue de la PAGE.
 *
 * DÉFAUT RÉEL, MESURÉ SUR LE LIVE (2026-12-15) :
 *   /en/, /es/ et leurs sous-pages (HTML lang="en"/"es", titres anglais/espagnols)
 *   servaient le bloc #sg-first en FRANÇAIS : « Hôtels et clubs de plage »,
 *   « L'état de chaque plage de Martinique », la date au format français et les
 *   CTA « Pro 79 €/mois ou 690 €/an ». Cause racine : vite.config.js dérive ces
 *   pages de htmlSubpage, qui porte déjà le #sg-first injecté par
 *   first-paint-offer avec la langue PRIMAIRE de la région (fr pour MQ/GP).
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. firstPaintInner(region, iso, 'en') parle anglais et ne contient plus de
 *      phrase française du bloc ; idem en espagnol ;
 *   2. injectFirstPaint(html, region, iso, 'en') REMPLACE le bloc français existant
 *      (jamais de doublon) ;
 *   3. sans override, la langue de la région reste la source (non-régression).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { firstPaintInner, injectFirstPaint } = require('../../scripts/lib/home-first.cjs')

const ROOT = path.resolve(__dirname, '../..')
const iso = '2026-12-15T12:00:00.000Z'
const mq = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', 'mq.json'), 'utf8'))

const FR_MARKERS = ['Demain et plan B, avant de partir', "L'état de chaque plage de", 'Dernière observation satellite']
const EN_MARKERS = ['Tomorrow and plan B, before you leave', 'Every Martinique beach', 'Latest satellite observation']
const ES_MARKERS = ['Mañana y plan B, antes de salir', 'El estado de cada playa de', 'Última observación satelital']

// (1) EN
{
  const html = firstPaintInner(mq, iso, 'en')
  for (const m of EN_MARKERS) assert.ok(html.includes(m), `EN : attendu « ${m} »`)
  for (const m of FR_MARKERS) assert.ok(!html.includes(m), `EN : le français « ${m} » ne doit plus apparaître`)
}

// (1) ES
{
  const html = firstPaintInner(mq, iso, 'es')
  for (const m of ES_MARKERS) assert.ok(html.includes(m), `ES : attendu « ${m} »`)
  for (const m of FR_MARKERS) assert.ok(!html.includes(m), `ES : le français « ${m} » ne doit plus apparaître`)
}

// (2) remplacement du bloc existant, jamais de doublon
{
  const shell = '<div id="root"><div id="sg-first">FR</div><div id="sg-boot">x</div></div>'
  const out = injectFirstPaint(shell, mq, iso, 'en')
  assert.equal((out.match(/id="sg-first"/g) || []).length, 1, 'un seul bloc #sg-first après injection')
  assert.ok(out.includes('Tomorrow and plan B, before you leave'), 'EN : le bloc remplacé parle anglais')
  assert.ok(!out.includes('>FR<'), 'EN : l’ancien contenu du bloc est remplacé')
}

// (3) sans override : la langue de la région reste la source
{
  const html = firstPaintInner(mq, iso)
  assert.ok(html.includes('Demain et plan B, avant de partir'), 'défaut : la langue de la région (fr) est conservée')
}
