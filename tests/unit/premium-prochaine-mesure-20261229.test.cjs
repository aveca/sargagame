#!/usr/bin/env node
'use strict'
/**
 * premium-prochaine-mesure-20261229.test.cjs
 *
 * Defaut : les surfaces premium (page /premium/ et modale) affichaient la
 * derniere observation mais pas la prochaine mesure attendue, alors que la
 * fiche plage la montre deja (nextObservationLine, #2212). Au point de
 * decision, le visiteur ne savait pas quand la donnee se renouvelle.
 *
 * Contrat : meme libelle honnete FR/EN/ES (observation J+1, publiee apres
 * traitement, sans heure garantie), rien si horodatage illisible, prix et
 * checkout inchanges.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const { buildPage } = require(path.join(ROOT, 'scripts/lib/premium-page.cjs'))
const { formatNextObservationLine } = require(path.join(ROOT, 'scripts/lib/home-first.cjs'))

const ISO = '2026-12-28T12:00:00Z'
const cases = [
  { region: { id: 'mq', name: 'Martinique', domain: 'sargasses-martinique.com', primaryLang: 'fr', currency: 'EUR' },
    next: /Prochaine mesure satellite attendue : observation du .*29.*\(publiée après traitement, sans heure garantie\)/,
    pay: 'Payer 7,99 € — accès 7 jours' },
  { region: { id: 'florida', name: 'Miami', domain: 'sargassummiami.com', primaryLang: 'en', currency: 'USD' },
    next: /Next satellite reading expected: observation dated .*29.*\(published after processing, no guaranteed time\)/,
    pay: 'Pay $8.99 — 7 days access' },
  { region: { id: 'tulum', name: 'Tulum', domain: 'sargazotulum.com', primaryLang: 'es', currency: 'USD' },
    next: /Próxima medición satelital esperada: observación del .*29.*\(publicada tras el procesamiento, sin hora garantizada\)/,
    pay: 'Pagar $8.99 — acceso 7 días' },
]

for (const c of cases) {
  const html = buildPage(c.region, { trackRecord: null, iso: ISO })
  assert.match(html, /data-testid="premium-next-observation"/, `${c.region.id} : ligne prochaine mesure presente`)
  assert.match(html, c.next, `${c.region.id} : libelle prochaine mesure localise date J+1`)
  assert.ok(html.includes(c.pay), `${c.region.id} : prix/bouton inchanges`)
  const noIso = buildPage(c.region, { trackRecord: null, iso: 'illisible' })
  assert.ok(!noIso.includes('premium-next-observation'), `${c.region.id} : rien affiche si horodatage illisible`)
}

assert.equal(formatNextObservationLine(null, 'fr'), null)
assert.equal(formatNextObservationLine('illisible', 'en'), null)
assert.match(formatNextObservationLine(ISO, 'es'), /Próxima medición/)

const modal = fs.readFileSync(path.join(ROOT, 'src/PremiumModal.jsx'), 'utf8')
assert.ok(modal.includes('nextObservationLine'), 'modale : helper prochaine mesure importe')
assert.ok(modal.includes('data-testid="pass-stale-answer-next"'), 'modale : ligne prochaine mesure rendue')
assert.ok(modal.includes('(staleCtx||datedCtx)?nextObservationLine(sargData,lang):null'),
  'modale : seulement en contexte date/perime, comme la derniere observation')

console.log('premium-prochaine-mesure-20261229: OK')
