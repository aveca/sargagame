'use strict'

// Verrou de copie FR de /offres/ : la page servie affichait « Tu pays une
// seule fois par carte » (faute d'accord sur le verbe payer). La forme
// correcte est « Tu paies ». Défaut mesuré sur dist/offres/index.html.
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')
const { offerLang } = require('../../scripts/lib/commercial-catalog.cjs')

const root = path.resolve(__dirname, '../..')
const iso = '2026-11-09T12:00:00.000Z'
const regionIds = fs
  .readdirSync(path.join(root, 'regions'))
  .filter((f) => /^[a-z0-9_-]+\.json$/.test(f) && f !== '_schema.json')
  .map((f) => f.replace(/\.json$/, ''))
const frIds = regionIds.filter((id) => offerLang({ id }) === 'fr')

assert.ok(frIds.length >= 2, 'au moins deux régions francophones servent /offres/ en FR')

for (const id of frIds) {
  const region = JSON.parse(fs.readFileSync(path.join(root, 'regions', id + '.json'), 'utf8'))
  const html = buildOffersPage(region, iso)
  assert.ok(html.includes('lang="fr"'), id + ' : page /offres/ en français')
  assert.ok(html.includes('Tu paies une seule fois par carte.'), id + ' : forme correcte « Tu paies »')
  assert.ok(!html.includes('Tu pays'), id + ' : la faute « Tu pays » ne doit jamais revenir')
}

console.log('PASS offers FR copy grammar')
