#!/usr/bin/env node
'use strict'

/**
 * offres-cancun-title.test.cjs — /offres/ Cancún dit Cancún.
 *
 * DÉFAUT PROUVÉ LIVE 2026-12-22 (sargassumcancun.com/offres/) : titre,
 * H1 et meta affichaient « Riviera Maya » (nom interne de la région
 * rivieramaya) au lieu de Cancún, la destination cherchée par le visiteur
 * du domaine sargassumcancun.com.
 *
 * CONTRAT : titre/H1/meta/JSON-LD/marque de /offres/ rivieramaya nomment
 * Cancún, « Riviera Maya » absent de la page ; prix et hrefs Mollie
 * inchangés ; autres régions inchangées.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const iso = '2026-12-21T12:00:00.000Z'
const load = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))

const html = buildOffersPage(load('rivieramaya'), iso)
assert.match(html, /<title>Pase de sargazo en Cancún: pronóstico 7 días y alertas<\/title>/,
  'rivieramaya : titre Cancún')
assert.match(html, /<h1>Ofertas para Cancún<\/h1>/, 'rivieramaya : H1 Cancún')
assert.match(html, /<meta name="description" content="[^"]*en Cancún\./,
  'rivieramaya : meta description Cancún')
assert.doesNotMatch(html, /Riviera Maya/, 'rivieramaya : plus aucune mention Riviera Maya sur /offres/')
for (const cta of ['Tomar 7 días — $8.99', 'Tomar 30 días — $16.99', 'Tomar 210 días — $27.99']) {
  assert.ok(html.includes('>' + cta + '</a>'), 'rivieramaya : CTA inchangé « ' + cta + ' »')
}
assert.ok(html.includes('href="/premium/"'), 'rivieramaya : parcours unique /premium/ (decision fondateur 2026-12-23)')
assert.doesNotMatch(html, /\/api\/mollie-pay\?plan=p30/, 'rivieramaya : plus de caisse directe 30 j')

const tulum = buildOffersPage(load('tulum'), iso)
assert.match(tulum, /<h1>Ofertas para Tulum<\/h1>/, 'tulum : H1 inchangé')

console.log('OK : /offres/ Cancún titre/H1/meta cohérents, prix et hrefs inchangés')
