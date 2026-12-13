#!/usr/bin/env node
'use strict'

/**
 * premium-page-input-overflow.test.cjs
 *
 * DÉFAUT MESURÉ (2026-12-13, build local, Playwright iPhone 12 390x844) :
 * sur /premium/, le champ email #email déborde de la fenêtre :
 *   input rect.right = 396 px pour documentElement.clientWidth = 390 px
 *   document.scrollWidth = 396 > clientWidth = 390
 * → 6 px de scroll horizontal sur la page d'achat et bord droit du champ coupé.
 *
 * CAUSE RACINE : `<input style="width:100%;padding:12px;border:1px ...">`.
 * Les <input> sont en `box-sizing: content-box` par défaut : la largeur rendue
 * = 100 % du parent + 24 px de padding + 2 px de bordure. (Les <button> sont
 * en border-box par défaut, d'où l'absence du défaut sur #payBtn.)
 * Les autres pages générées (/offres/, pages SEO régionales) déclarent déjà
 * `box-sizing:border-box` sur leurs inputs.
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. l'input email de /premium/ est en `box-sizing:border-box` pour les
 *      6 régions (3 langues servies : fr, en, es) ;
 *   2. aucun <input> du HTML généré ne combine `width:100%` sans border-box
 *      (règle générale : le défaut ne peut pas revenir par un autre champ).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const REGIONS = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']

const seenLangs = new Set()
for (const id of REGIONS) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
  seenLangs.add(region.primaryLang)
  const html = buildPage(region, { trackRecord: null })

  const email = html.match(/<input[^>]*id="email"[^>]*>/)
  assert.ok(email, `${id}: l input email de /premium/ doit exister`)
  assert.match(
    email[0],
    /box-sizing:\s*border-box/,
    `${id}: l input email doit declarer box-sizing:border-box — ` +
      `width:100% + padding:12px + border:1px en content-box deborde de 26px ` +
      `(mesure : right 396 > viewport 390, scroll horizontal sur la page d achat)`
  )

  for (const m of html.matchAll(/<input[^>]*>/g)) {
    if (/width:\s*100%/.test(m[0])) {
      assert.match(
        m[0],
        /box-sizing:\s*border-box/,
        `${id}: un <input> width:100% sans border-box deborde de son conteneur: ${m[0].slice(0, 120)}`
      )
    }
  }
}

assert.deepStrictEqual(
  [...seenLangs].sort(),
  ['en', 'es', 'fr'],
  'les 6 regions doivent couvrir les 3 langues servies (fr, en, es)'
)

console.log('OK premium-page: input email en border-box (6 regions, 3 langues), aucun input width:100% sans border-box')
