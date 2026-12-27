#!/usr/bin/env node
'use strict'

/**
 * bug-2026-020b-hot-intent-copy.test.cjs — verrou BUG-2026-020 (option b').
 *
 * DÉFAUT : le CTA du panneau dormant `pw_hot_intent` (PremiumModal.jsx)
 * appelait `startCheckout("monthly","hot_intent")` — abonnement RÉCURRENT —
 * alors que son propre sous-texte promettait « Pass dès 7,99 € · paiement
 * unique, sans abonnement ». Deux vérités contradictoires dans le même bouton
 * (défaut d'honnêteté dormant : aucune porte naturelle n'ouvre ce panneau
 * aujourd'hui — cf. .ai/bugs.md, recensement des 8 sources hot).
 *
 * CORRECTION (arbitrage fondateur « option 2 » = activer/corriger, appliqué ici
 * au volet (b') « corriger la copie incohérente ») : l'ACTION est alignée sur la
 * PROMESSE, pas l'inverse — la copie disait la vérité du produit (doctrine
 * PASS-ONLY, 2026-06-26), c'est l'appel de paiement qui mentait.
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. le CTA du panneau chaud n'appelle PLUS `startCheckout("monthly", …)` ;
 *   2. il existe un `startHotIntentCheckout` qui pose un PASS (passCtxRef) avec
 *      le SKU annoncé par la copie (`trip7` → 7,99 € / $8.99 one-time) ;
 *   3. ce helper ne touche JAMAIS `payPlanRef.current` (aucun abonnement) ;
 *   4. le prix vient de `passBaseCents` (source de vérité src/lib/pricing.js),
 *      jamais d'un montant codé en dur ;
 *   5. la copie elle-même reste inchangée : « paiement unique, sans abonnement » ;
 *   6. le CTA reste câblé sur le parcours PASS déjà existant (startTripPass
 *      pour l'USD-capture, startHotIntentCheckout pour l'EUR).
 *
 * Contrôle négatif : chacun de ces cas est vérifiable en réinjectant le défaut.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModalBody.jsx'), 'utf8')

function stripComments(src) {
  let out = '', i = 0, n = src.length
  while (i < n) {
    const c = src[i], d = i + 1 < n ? src[i + 1] : ''
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; out += c; i++
      while (i < n) { if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue }
        out += src[i]; if (src[i] === q) { i++; break }; i++ }
      continue
    }
    out += c; i++
  }
  return out
}

const code = stripComments(modal).replace(/\r\n/g, '\n')

// 1. AUCUN appel abonnement sur le bras chaud.
assert.ok(
  !/onClick=\{\(\)=>startCheckout\("monthly"/.test(code),
  'le CTA pw_hot_intent ne doit plus appeler startCheckout("monthly",…) — abonnement récurrent'
)
assert.ok(
  !/startCheckout\("monthly","hot_intent"\)/.test(code),
  'startCheckout("monthly","hot_intent") doit avoir disparu du code nu'
)

// 2. + 3. + 4. helper PASS dédié.
assert.match(code, /const startHotIntentCheckout=useCallback\(\(\)=>\{/, 'helper startHotIntentCheckout manquant')
const helper = (code.match(/const startHotIntentCheckout=useCallback\(\(\)=>\{[\s\S]*?\},\[source,setPayStep\]\)/) || [''])[0]
assert.ok(helper.length > 0, 'corps de startHotIntentCheckout introuvable')
assert.match(helper, /passCtxRef\.current=\{/, 'le helper doit poser un contexte de PASS (passCtxRef)')
assert.match(helper, /pass:"trip7"/, 'le SKU posé doit être celui annoncé par la copie (trip7 = pass 7 jours)')
assert.match(helper, /passBaseCents\("trip7"/, 'le prix doit venir de pricing.js (passBaseCents), jamais codé en dur')
assert.ok(
  !/payPlanRef\.current=/.test(helper),
  'le helper ne doit JAMAIS toucher payPlanRef.current (aucun abonnement possible)'
)
assert.match(helper, /setPayStep\(true\)/, 'le helper doit révéler l’étape de paiement')

// 5. la copie dit toujours la vérité.
assert.match(code, /Pass dès 7,99 € · paiement unique, sans abonnement/, 'la copie one-time du CTA a disparu — ne pas la changer')
// Isole le panneau chaud (de `if(pwHot&&beach){` à la fin de son return) pour
// vérifier qu'AUCUN prix legacy par mois n'y réapparaît.
const _pStart = code.indexOf('if(pwHot&&beach){')
assert.ok(_pStart >= 0, 'panneau pw_hot_intent introuvable')
const _pEnd = code.indexOf('\n  }\n', _pStart)
const panel = _pEnd > _pStart ? code.slice(_pStart, _pEnd) : ''
assert.ok(panel.length > 500, 'extraction du panneau pw_hot_intent trop courte — vérifier la structure')
assert.ok(
  !/PRICE_MO|PRICE_YR|4,99|\/mois|par mois/.test(panel),
  'aucun prix legacy “4,99 €/mois” ne doit réapparaître dans le panneau chaud'
)

// 6. le CTA reste câblé sur le parcours PASS existant.
assert.match(
  code,
  /\(IS_NEW_REGION\?startTripPass:startHotIntentCheckout\)\(\)/,
  'le CTA doit router vers startTripPass (USD) ou startHotIntentCheckout (EUR)'
)

// Non-régression : les deux helpers PASS historiques existent toujours.
assert.match(code, /const startTripPassEur=useCallback\(\(\)=>\{/, 'startTripPassEur (parcours PASS EUR) doit rester câblé')
assert.match(code, /const startTripPass=useCallback/, 'startTripPass (parcours PASS USD) doit rester câblé')

console.log('OK — BUG-2026-020 (b\') : CTA pw_hot_intent aligné sur sa promesse (PASS one-time, aucun abonnement)')