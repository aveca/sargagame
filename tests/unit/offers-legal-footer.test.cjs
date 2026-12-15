#!/usr/bin/env node
'use strict'

/**
 * offers-legal-footer.test.cjs — le pied de page /offres/ donne accès aux pages
 * légales RÉELLEMENT livrées, pas seulement aux CGV.
 *
 * DÉFAUT MESURÉ SUR LE LIVE (2026-12-15) :
 *   https://sargasses-martinique.com/offres/ vend des passes et collecte un
 *   email (formulaire Pro) mais son pied de page ne contenait que
 *   « CGV · Carte » : aucun lien vers Confidentialité ni Remboursement, alors
 *   que /fiabilite/ les liste et que ces pages existent sur le domaine.
 *
 * CONTRAT VERROUILLÉ ICI :
 *   1. MQ (fr) : liens /confidentialite.html et /remboursement.html ;
 *   2. régions USD : slugs localisés de legal-links-table.cjs (en/es) ;
 *   3. jamais de lien inventé quand la page n'est pas livrée pour la langue.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')

const root = path.resolve(__dirname, '../..')
const region = (id) => JSON.parse(fs.readFileSync(path.join(root, 'regions', id + '.json'), 'utf8'))
const iso = '2026-12-15T12:00:00.000Z'

// (1) MQ/GP : pages légales FR statiques historiques.
{
  const html = buildOffersPage(region('mq'), iso)
  assert.match(html, /lang="fr"/)
  assert.ok(html.includes('href="/confidentialite.html"'), 'MQ : lien Confidentialité livré')
  assert.ok(html.includes('href="/remboursement.html"'), 'MQ : lien Remboursement livré')
  assert.ok(html.includes('>Confidentialité</a>'), 'MQ : libellé FR')
}

// (2) Régions USD : slugs localisés du générateur légal.
{
  const html = buildOffersPage(region('florida'), iso)
  assert.match(html, /lang="en"/)
  assert.ok(html.includes('href="/privacy/"'), 'EN : lien Privacy livré')
  assert.ok(html.includes('href="/refund/"'), 'EN : lien Refund livré')
  assert.ok(html.includes('>Privacy</a>'), 'EN : libellé EN')
}
{
  const html = buildOffersPage(region('tulum'), iso)
  assert.match(html, /lang="es"/)
  assert.ok(html.includes('href="/privacidad/"'), 'ES : lien Privacidad livré')
  assert.ok(html.includes('href="/reembolso/"'), 'ES : lien Reembolso livré')
  assert.ok(html.includes('>Privacidad</a>'), 'ES : libellé ES')
}

// (3) Aucun lien fantôme : jamais un slug d'une autre langue.
{
  const html = buildOffersPage(region('mq'), iso)
  assert.ok(!html.includes('/privacidad/'), 'MQ : pas de slug ES inventé')
  assert.ok(!html.includes('/privacy/'), 'MQ : pas de slug EN inventé')
}

console.log('PASS offers legal footer')
