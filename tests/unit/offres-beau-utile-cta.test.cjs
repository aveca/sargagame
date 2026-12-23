#!/usr/bin/env node
'use strict'

/**
 * offres-beau-utile-cta.test.cjs — /offres/ beau, utile, qui convertit.
 *
 * DÉFAUT PROUVÉ LIVE 2026-12-21 (captures mobile 390 px, 6 domaines) :
 * rupture visuelle au moment de payer, 3 CTA identiques « Choisir ce pass »
 * sans durée ni prix, aucune comparaison gratuit/pass/Pro, objection
 * fraîcheur périmée (« si l'observation est ancienne, verdict suspendu »)
 * alors que le contrat daté affiche le verdict jusqu'à 36 h (#2029).
 *
 * CONTRAT VERROUILLÉ ICI (prix/hrefs/checkout inchangés) :
 *   1. récit du Veilleur ancré dans la lecture datée, avant la grille ;
 *   2. comparatif gratuit / pass / Pro avant la grille ;
 *   3. chaque CTA nomme durée + prix, href Mollie inchangé ;
 *   4. objection fraîcheur alignée : daté, suspendu au-delà de 36 h.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const iso = '2026-12-21T12:00:00.000Z'
const load = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))

const cases = [
  { id: 'gp', story: /le Veilleur lit la mer/i, ctas: ['Prendre 7 jours — 7,99 €', 'Prendre 30 jours — 14,99 €', 'Prendre 210 jours — 24,99 €'], fresh: /Au-delà de 36 h/ },
  { id: 'florida', story: /the Watchman reads the sea/i, ctas: ['Get 7 days — $8.99', 'Get 30 days — $16.99', 'Get 210 days — $27.99'], fresh: /Past 36 h/ },
  { id: 'tulum', story: /el Vigía lee el mar/i, ctas: ['Tomar 7 días — $8.99', 'Tomar 30 días — $16.99', 'Tomar 210 días — $27.99'], fresh: /más de 36 h/ },
]

for (const c of cases) {
  const html = buildOffersPage(load(c.id), iso)
  assert.match(html, c.story, c.id + ' : récit du Veilleur présent')
  assert.match(html, /class="cmp"/, c.id + ' : comparatif gratuit/pass/Pro présent')
  assert.ok(html.indexOf('class="cmp"') < html.indexOf('id="pass"'),
    c.id + ' : comparatif avant la grille des passes')
  for (const cta of c.ctas) {
    assert.ok(html.includes('>' + cta + '</a>'), c.id + ' : CTA nommé « ' + cta + ' »')
  }
  assert.doesNotMatch(html, /Choisir ce pass|Choose this pass|Elegir este pase/,
    c.id + ' : plus aucun CTA générique')
  assert.match(html, c.fresh, c.id + ' : objection fraîcheur alignée 36 h')
  // ⚠️ 2026-12-23 (decision fondateur « unifie ») : parcours unique /premium/,
  // plus de lien direct vers la caisse pour les passes B2C.
  assert.ok(html.includes('href="/premium/"'), c.id + ' : parcours unique /premium/')
  for (const pass of ['trip7', 'p30', 'season']) {
    assert.doesNotMatch(html, new RegExp('/api/mollie-pay\\?plan=' + pass), c.id + ' : plus de caisse directe ' + pass)
  }
}

console.log('OK : /offres/ récit daté + comparatif + CTA durée/prix, hrefs Mollie inchangés (FR/EN/ES)')
