#!/usr/bin/env node
'use strict'

/**
 * first-paint-document-outline.test.cjs — un seul <h1> par document servi.
 *
 * DÉFAUT RÉEL, MESURÉ SUR LE LIVE (2026-11-29, REV-4 audit a11y live) :
 *   les 6 accueils de région servaient DEUX <h1> dans le HTML brut :
 *     1. celui du premier peint `#sg-first` (scripts/lib/home-first.cjs) —
 *        écran de chargement que React retire au montage ;
 *     2. celui du bloc <noscript> SEO (index.html:353).
 *   Conséquence : plan de document ambigu (2.4.6), deux titres en compétition
 *   pour les crawlers qui lisent le HTML brut, et un <h1> qui disparaît au
 *   montage de l'app.
 *
 * CAUSE RACINE : le shell de premier peint écrivait son titre d'écran de
 * chargement en <h1> « pour le poids visuel », alors que la mise en forme
 * (font:800 26px/1.05) rend le <p> strictement identique à l'œil.
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. `firstPaintInner` n'émet AUCUN <h1> (ni <H1>), dans les 3 langues
 *      réellement servies (fr, en, es) ;
 *   2. le titre d'écran de chargement reste préservé mot pour mot ET avec la
 *      même mise en forme — le correctif ne perd aucune information ;
 *   3. `injectFirstPaint` sur un shell complet n'introduit aucun <h1> et
 *      conserve l'ancre `id="sg-first"` ;
 *   4. la source du générateur ne contient plus de balise <h1> littérale
 *      (les 3 langues sont écrites à la main, pas générées).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { firstPaintInner, injectFirstPaint } = require('../../scripts/lib/home-first.cjs')

const ROOT = path.resolve(__dirname, '../..')
const iso = '2026-11-29T12:00:00.000Z'

// (4) — la source elle-même : plus aucune balise <h1> littérale.
// Les commentaires sont retirés avant analyse : la charte écrite en tête du
// fichier CITE la balise pour l'interdire, ce n'est pas une émission.
{
  const raw = fs.readFileSync(path.join(ROOT, 'scripts', 'lib', 'home-first.cjs'), 'utf8')
  const src = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '')
  assert.doesNotMatch(src, /<h1[\s>]/i,
    'scripts/lib/home-first.cjs ne doit plus émettre de balise <h1> hors commentaire (le document garde un seul <h1>, celui de l\'app ou du <noscript>)')
  assert.doesNotMatch(src, /<\/h1>/i,
    'scripts/lib/home-first.cjs ne doit plus émettre de balise fermante </h1> hors commentaire')
}

// (1) + (2) — une région par langue réellement servie : gp=fr, florida=en, tulum=es.
const LANG_CASES = [
  { id: 'gp', lang: 'fr', slogan: "L'état de chaque plage de" },
  { id: 'florida', lang: 'en', slogan: 'Every' },
  { id: 'tulum', lang: 'es', slogan: 'El estado de cada playa de' },
]
for (const c of LANG_CASES) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', c.id + '.json'), 'utf8'))
  const html = firstPaintInner(region, iso)

  assert.doesNotMatch(html, /<h1[\s>]/i, c.id + ' (' + c.lang + ') : le premier peint ne doit pas émettre de <h1>')
  assert.doesNotMatch(html, /<\/h1>/i, c.id + ' (' + c.lang + ') : aucune balise fermante </h1>')

  // (2) le titre d'écran de chargement est intact, mot pour mot et en forme.
  assert.match(html, new RegExp('<p style="margin:0 0 8px;font:800 26px\\/1\\.05[^"]*">' +
    c.slogan.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
  c.id + ' : le titre d\'écran de chargement doit rester un <p> au même style')
  assert.match(html, new RegExp(region.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
  c.id + ' : le nom de la région doit rester dans le titre')

  // (3) l'injection dans un shell complet reste sans <h1>.
  const booted = injectFirstPaint('<div id="sg-app"><div id="sg-boot">x</div></div>', region, iso)
  assert.doesNotMatch(booted, /<h1[\s>]/i, c.id + ' : le shell injecté ne doit pas contenir de <h1>')
  assert.match(booted, /id="sg-first"/, c.id + ' : l\'ancre #sg-first doit rester injectée')
}