#!/usr/bin/env node
'use strict'

/**
 * s5-pont-pro-premium.test.cjs — cycle S5 du plan CEO (2026-12-20),
 * exécuté en revue hebdomadaire du 2026-12-21 : pont Pro sur /premium/.
 *
 * BASELINE (audit plan CEO 2026-12-20, revérifiée live 2026-12-21) :
 * /premium/ ne mentionnait pas l'offre Pro (0 occurrence « pro » dans
 * le HTML statique) ; le pont Pro n'existait que dans la modale.
 * Métrique J+7 : clics sg_b2b_open source=premium_page
 * from=premium_page_pro, par langue/région ; demandes B2B.
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. lien pont Pro statique (sans JS) FR/EN/ES, href par langue
 *      (/pro/pricing/, /pro/en/pricing/, /pro/es/pricing/) ;
 *   2. prix Pro existants inchangés par devise (79 €/mois ou 690 €/an ;
 *      89 $/mois ou 790 $/an), aucun prix nouveau ;
 *   3. cible tactile 44 px, lien secondaire sous le parcours pass
 *      (après la mention légale, avant </main>) ;
 *   4. mesure sg_b2b_open au clic uniquement, checkout Mollie intact,
 *      aucune urgence.
 */

const assert = require('node:assert/strict')
const path = require('node:path')
const { buildPage } = require(path.resolve(__dirname, '..', '..', 'scripts/lib/premium-page.cjs'))

const fr = buildPage({ id: 'mq', name: 'Martinique', domain: 'sargasses-martinique.com', primaryLang: 'fr', currency: 'EUR' }, { trackRecord: null })
const en = buildPage({ id: 'miami', name: 'Miami', domain: 'sargassummiami.com', primaryLang: 'en', currency: 'USD' }, { trackRecord: null })
const es = buildPage({ id: 'tulum', name: 'Tulum', domain: 'sargazotulum.com', primaryLang: 'es', currency: 'USD' }, { trackRecord: null })

// ── 1+2. Lien statique, href par langue, prix par devise ───────────────────
const frStatic = fr.split('<script>')[0]
assert.ok(frStatic.includes('href="/pro/pricing/"'), 'href pont Pro FR absent du HTML statique')
assert.ok(frStatic.includes('Tu accueilles des voyageurs ?'), 'libellé pont Pro FR absent')
assert.ok(frStatic.includes('Pro 79 €/mois ou 690 €/an'), 'prix Pro EUR absent ou modifié')
assert.ok(en.split('<script>')[0].includes('href="/pro/en/pricing/"'), 'href pont Pro EN absent')
assert.ok(en.split('<script>')[0].includes('Pro $89/mo or $790/yr'), 'prix Pro USD EN absent ou modifié')
assert.ok(es.split('<script>')[0].includes('href="/pro/es/pricing/"'), 'href pont Pro ES absent')
assert.ok(es.split('<script>')[0].includes('Pro 89 $/mes o 790 $/año'), 'prix Pro USD ES absent ou modifié')

// ── 3. Position secondaire + cible 44 px ───────────────────────────────────
assert.ok(frStatic.indexOf('class="pro-bridge"') > frStatic.indexOf('legal-note'),
  'pont Pro doit rester sous le parcours pass (après la mention légale)')
assert.ok(/\.pro-bridge\{[^}]*min-height:44px/.test(fr), 'cible tactile 44 px absente')

// ── 4. Mesure au clic, checkout intact, aucune urgence ─────────────────────
assert.ok(fr.includes("sgTrack('sg_b2b_open',{source:'premium_page',from:'premium_page_pro'})"),
  'événement sg_b2b_open premium_page absent')
assert.ok(fr.includes("addEventListener('click'"), 'sg_b2b_open doit partir au clic uniquement')
assert.ok(fr.includes("fetch('/api/mollie.php'") && fr.includes("action: 'create_payment'"),
  'endpoint checkout Mollie modifié')
for (const banned of ['plus que', 'dernière chance', 'last chance', 'última oportunidad']) {
  assert.ok(!frStatic.toLowerCase().includes(banned), `mention interdite : ${banned}`)
}

console.log('s5-pont-pro-premium: OK')
