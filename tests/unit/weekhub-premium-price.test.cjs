#!/usr/bin/env node
'use strict'

/**
 * weekhub-premium-price.test.cjs — verrou « prix annoncé » de la carte premium
 * du hub (V-01, revue CRO REV-3, mission SG-P1-002).
 *
 * DÉFAUT (constaté 2026-11-29, REV-3, P2) :
 *   la carte « Ton Veilleur personnel » (src/WeekHub.jsx) ne annonçait AUCUN
 *   prix. Le montant n'était découvert qu'après ouverture du paywall — écart
 *   d'attente au point de conversion (le clic engage avant de savoir).
 *
 * CORRECTIF vérrouillé par ce test :
 *   la carte affiche le prix d'entrée (pass trip7), DÉRIVÉ À L'EXÉCUTION de
 *   src/lib/pricing.js (source de vérité client, miroir exact du serveur :
 *   public/api/mollie.php $passPrices, workers/sg-payments PASS_PRICES) et de
 *   la devise de la région (MQ/GP = EUR, régions US = USD, même règle que la
 *   carte WorldMapView). Aucun montant n'est figé dans le code : une évolution
 *   de la grille serveur se propage sans toucher au hub.
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. WeekHub.jsx importe passBaseCents + formatCents depuis ./lib/pricing.js
 *      (le prix vient de la source de vérité, pas d'une constante locale) ;
 *   2. AUCUN montant de pass littéral n'apparaît dans le code rendu
 *      (7,99 / 8,99 / 14,99 / 16,99 / 24,99 / 27,99) — un prix figé dans le
 *      code divergerait du serveur au premier changement de grille ;
 *   3. le prix rendu utilise le pass d'ENTRÉE trip7 (vendu dans les deux
 *      devises → « à partir de » est toujours un prix réellement débitable,
 *      les 3 passes étant affichées au paywall, p30 en avant) ;
 *   4. la devise est dérivée de la région (island mq/gp → eur, sinon usd) —
 *      jamais codée en dur ;
 *   5. la ligne de prix vit DANS la carte, donc sous le même garde-fou
 *      `showWhCta` : le rollback ?whcta=0 continue de masquer carte + prix ;
 *   6. la ligne de prix porte un data-testid stable (wk-premium-price) pour
 *      la preuve E2E (tests/e2e/weekhub-premium-price.spec.ts).
 *
 * Contrôle négatif : chacun de ces cas est vérifiable en réinjectant le défaut
 * (retirer la ligne de prix, ou figer « 7,99 € » dans le JSX → le verrou tombe).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const hubSrc = fs.readFileSync(path.join(ROOT, 'src', 'WeekHub.jsx'), 'utf8')

// Dépile les commentaires : une mention du défaut dans un commentaire est
// saine (elle explique POURQUOI), seules les affirmations sur le code AFFICHÉ
// doivent s'appliquer au code nu.
function stripComments(src) {
  let out = '', i = 0
  const n = src.length
  while (i < n) {
    const c = src[i], d = src[i + 1]
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue }
    out += c; i++
  }
  return out
}

const body = stripComments(hubSrc)

// 1. La vérité des prix est IMPORTÉE, pas recopiée.
assert.match(body,
  /import\s*\{\s*passBaseCents,\s*formatCents\s*\}\s*from\s*["']\.\/lib\/pricing\.js["']/,
  'WeekHub.jsx doit importer passBaseCents + formatCents depuis ./lib/pricing.js (source de vérité serveur)')

// 2. Aucun montant de pass figé dans le code — le prix ne peut pas diverger
//    du serveur en silence.
assert.doesNotMatch(body,
  /7[.,]99|8[.,]99|14[.,]99|16[.,]99|24[.,]99|27[.,]99/,
  'aucun montant de pass ne doit être figé dans WeekHub.jsx : il doit venir de src/lib/pricing.js à l\u2019exécution')

// 3. Pass d'entrée trip7 (les deux devises le vendent → « à partir de » réel).
assert.match(body, /passBaseCents\(\s*["']trip7["']\s*,/, 'le prix annoncé doit dériver du pass d\u2019entrée trip7 (vendu en EUR et USD)')
assert.match(body, /formatCents\(/, 'le prix annoncé doit être formaté par formatCents (localisation fr/en/es + devise)')

// 4. Devise dérivée de la région, jamais codée en dur.
assert.match(body, /island\s*===\s*["']mq["']\s*\|\|\s*island\s*===\s*["']gp["']/,
  'la devise doit suivre la règle de la carte (MQ/GP = EUR, régions US = USD)')
assert.match(body, /["']eur["']/, 'devise eur attendue')
assert.match(body, /["']usd["']/, 'devise usd attendue')

// 5. La ligne de prix vit DANS la carte premium, sous le garde showWhCta
//    (rollback ?whcta=0 inchangé : la carte entière disparaît, prix compris).
assert.match(body, /showWhCta\s*&&\s*\(/, 'la carte premium doit rester sous le garde showWhCta')
const cardStart = body.indexOf('showWhCta && (')
assert.ok(cardStart >= 0, 'carte premium introuvable')
const cardBlock = body.slice(cardStart, cardStart + 4000)
assert.match(cardBlock, /data-testid=["']wk-premium-price["']/,
  'la ligne de prix doit vivre dans la carte premium et porter data-testid="wk-premium-price"')
assert.match(cardBlock, /priceFrom/, 'la carte doit rendre le prix dérivé (priceFrom)')

// 6. Preuve E2E branchable : le testid existe aussi côté sélecteur Playwright.
const e2e = fs.readFileSync(path.join(ROOT, 'tests', 'e2e', 'weekhub-premium-price.spec.ts'), 'utf8')
assert.match(e2e, /wk-premium-price/, 'le spec E2E doit viser le testid wk-premium-price')

// Garde-fou de cohérence : la source de vérité couvre réellement les deux
// devises pour trip7 (sinon « à partir de » mentirait sur une région).
;(async () => {
  const { pathToFileURL } = require('node:url')
  const pricing = await import(pathToFileURL(path.join(ROOT, 'src', 'lib', 'pricing.js')).href)
  for (const cur of ['eur', 'usd']) {
    const cents = pricing.passBaseCents('trip7', cur)
    assert.ok(typeof cents === 'number' && cents > 0, `trip7 doit être vendu en ${cur}`)
  }
  // Le montant formaté est non vide et localisé (jamais un nombre nu).
  for (const lang of ['fr', 'en', 'es']) {
    const s = pricing.formatCents(pricing.passBaseCents('trip7', 'eur'), 'eur', lang)
    assert.ok(/[€$]/.test(s), `formatCents doit localiser le montant (${lang} → ${s})`)
  }
  console.log('weekhub-premium-price.test.cjs — OK (verrou prix annoncé)')
})().catch((e) => { console.error(e); process.exit(1) })