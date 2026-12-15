'use strict'

/**
 * Verrou SARG-PERCEIVED-VALUE-CONTENT-20261211-01
 *
 * Défaut mesuré avant correctif : /premium/ (page d'achat) ne montrait AUCUNE
 * preuve chiffrée et n'avait AUCUN lien vers le palmarès public /fiabilite/,
 * alors que public/api/copernicus/track-record.json existe et que la page de
 * fiabilité le publie déjà.
 *
 * Contrat vérifié ici :
 *   1. registre frais couvrant la région → UN chiffre, exactement celui du
 *      registre (J+1 + nombre de comparaisons + période + périmètre), plus la
 *      note de périmètre et le lien vers la page de fiabilité ;
 *   2. registre frais mais région hors périmètre → AUCUN chiffre, lien seul ;
 *   3. registre périmé ou absent → AUCUN chiffre, lien seul ;
 *   4. le lien pointe le slug réellement servi par langue
 *      (/fiabilite/ FR, /reliability/ EN, /fiabilidad/ ES) ;
 *   5. aucun pourcentage supplémentaire n'est inventé dans la section.
 */

const assert = require('node:assert/strict')

const { buildPage } = require('../../scripts/lib/premium-page.cjs')
const { getRegion } = require('../../regions/index.cjs')
const { offerLang } = require('../../scripts/lib/commercial-catalog.cjs')

const freshRecord = {
  regions: ['mq', 'gp'],
  freshness: { stale: false },
  window: { from: '2026-10-08', to: '2026-10-28' },
  sampleSize: 2205,
  overall: { afaiMAE: 0.007 },
  byHorizon: [
    { day: 1, hitRatePct: 87, pairs: 420 },
    { day: 3, hitRatePct: 73, pairs: 378 },
  ],
}

function regionFor(id) {
  const region = getRegion(id)
  return Object.assign({}, region, { primaryLang: offerLang(region) })
}

function proofSection(html) {
  const m = html.match(/<section class="proof"[\s\S]*?<\/section>/)
  assert.ok(m, 'la page /premium/ doit porter une section de preuve')
  return m[0]
}

// 1. MQ (FR) : registre frais couvrant la région → chiffre exact du registre.
const mqHtml = buildPage(regionFor('mq'), { trackRecord: freshRecord })
const mqProof = proofSection(mqHtml)
assert.match(mqProof, /Pourquoi nous croire/, 'MQ : titre FR de la preuve')
assert.match(mqProof, /87 %/, 'MQ : le taux J+1 affiché est celui du registre')
assert.match(mqProof, /420/, 'MQ : le nombre de comparaisons est celui du registre')
assert.match(mqProof, /MQ \+ GP/, 'MQ : le périmètre agrégé est nommé')
assert.match(mqProof, /2026/, 'MQ : la période du registre est datée')
assert.match(mqProof, /href="\/fiabilite\/"/, 'MQ : lien vers la page fiabilité FR servie')
assert.match(mqProof, /pas une garantie plage par plage/,
  'MQ : la portée agrégée est explicitement bornée (pas une garantie plage par plage)')
assert.equal((mqProof.match(/%/g) || []).length, 1,
  'MQ : un seul pourcentage dans la preuve, aucun chiffre inventé')

// 1b. La preuve suit le registre, pas une constante : autre valeur → autre affichage.
const alternate = JSON.parse(JSON.stringify(freshRecord))
alternate.byHorizon[0].hitRatePct = 64
alternate.byHorizon[0].pairs = 311
const altProof = proofSection(buildPage(regionFor('mq'), { trackRecord: alternate }))
assert.match(altProof, /64 %/, 'le taux affiché vient du registre (pas d’une constante)')
assert.match(altProof, /311/, 'les comparaisons affichées viennent du registre')
assert.doesNotMatch(altProof, /87/, 'aucun reste de la valeur précédente')

// 2. Région hors périmètre (Tulum, ES) : aucun chiffre, lien seul.
const tulumProof = proofSection(buildPage(regionFor('tulum'), { trackRecord: freshRecord }))
assert.match(tulumProof, /Por qué confiar/, 'Tulum : titre ES')
assert.match(tulumProof, /href="\/fiabilidad\/"/, 'Tulum : lien vers /fiabilidad/ (slug ES réel)')
assert.doesNotMatch(tulumProof, /87|420|MQ \+ GP/,
  'Tulum : aucun chiffre du registre MQ/GP ne doit fuiter sur une région non couverte')
assert.equal((tulumProof.match(/%/g) || []).length, 0, 'Tulum : aucun pourcentage affiché')

// 2b. Floride (EN) : lien vers /reliability/.
const floridaProof = proofSection(buildPage(regionFor('florida'), { trackRecord: freshRecord }))
assert.match(floridaProof, /Why trust us/, 'Floride : titre EN')
assert.match(floridaProof, /href="\/reliability\/"/, 'Floride : lien vers /reliability/ (slug EN réel)')
assert.doesNotMatch(floridaProof, /87|420/, 'Floride : aucun chiffre hors périmètre')

// 3. Registre périmé : le chiffre disparaît, le lien vers la méthode reste.
const staleProof = proofSection(buildPage(regionFor('mq'), {
  trackRecord: Object.assign({}, freshRecord, { freshness: { stale: true } }),
}))
assert.doesNotMatch(staleProof, /87|420/, 'registre périmé : aucun chiffre publié comme actuel')
assert.match(staleProof, /href="\/fiabilite\/"/, 'registre périmé : lien méthode conservé')

// 3b. Registre absent : idem, rien d’inventé.
const missingProof = proofSection(buildPage(regionFor('mq'), { trackRecord: null }))
assert.doesNotMatch(missingProof, /%/, 'registre absent : aucun pourcentage')
assert.match(missingProof, /href="\/fiabilite\/"/, 'registre absent : lien méthode conservé')

// 4. Complet : le HTML reste une page premium valide (structure d’achat intacte).
assert.match(mqHtml, /<form id="payForm"/, 'le formulaire d’achat reste présent')
assert.match(mqHtml, /\/api\/mollie\.php/, 'le chemin de paiement Mollie reste inchangé')

console.log('PREMIUM_PAGE_TRACK_RECORD_PROOF PASS (chiffre du registre, périmètre borné, lien fiabilité FR/EN/ES, aucun chiffre hors périmètre/périmé/absent)')
