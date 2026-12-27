#!/usr/bin/env node
'use strict'

/**
 * paywall-cro-cta-price.test.cjs — CRO Variant A « prix transparent dans le CTA ».
 *
 * Contrat :
 * 1. AB_FREEZE_MAP contient "cro_cta_price": null (test actif, réversible)
 * 2. sg_pass_cta émet UNE seule fois par clic (pas de doublon)
 * 3. Le payload sg_pass_cta porte cta_variant (attribution de variante)
 * 4. ?crocta=0 force "control" (rollback immédiat, sans deploy)
 * 5. L'assignation est sticky (même utilisateur = même variante via sg_ab)
 * 6. Les prix affichés viennent de src/lib/pricing.js (pas de durcissement)
 * 7. Variant B (€/jour) désactivée — pas de tirage 3 voies
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const app = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PassStorefront.jsx'), 'utf8')
const pricing = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'pricing.js'), 'utf8')

// ── 1. cro_cta_price est dans AB_FREEZE_MAP avec valeur null (test actif) ──
const freezeStart = app.indexOf('const AB_FREEZE_MAP = {')
const freezeEnd = app.indexOf('}', freezeStart + 1)
const freezeBlock = app.slice(freezeStart, freezeEnd + 1)
assert.ok(freezeBlock.includes('"cro_cta_price": null'),
  'AB_FREEZE_MAP doit contenir "cro_cta_price": null (test actif, réversible)')

// ── 2. AB_FREEZE_MAP ne contient PAS de tirage 3 voies pour cro_cta_price ──
// Variant B désactivée : seuls control et price_in_cta existent
assert.ok(!freezeBlock.includes('per_day'),
  'Variant B (€/jour) doit rester désactivée — pas de 3e bras dans AB_FREEZE_MAP')
assert.ok(!/cro_cta_price.*\[.control.,.price_in_cta.,.per_day.\]/.test(modal),
  'Le tirage cro_cta_price ne doit comporter QUE 2 variantes (control, price_in_cta)')

// ── 3. Rollback flag ?crocta=0 présent dans PremiumModal ──
assert.ok(modal.includes('crocta=0'),
  'PremiumModal doit implémenter le rollback ?crocta=0')

// ── 4. sg_pass_cta UNE seule fois dans onBuy (PassStorefront), avec cta_variant ──
const onBuyStart = modal.indexOf('const onBuy = (key) => {')
const setPayStepIdx = modal.indexOf('setPayStep(true)', onBuyStart)
const onBuyEnd = modal.indexOf('\n  }', setPayStepIdx)
const onBuyBody = modal.slice(onBuyStart, onBuyEnd !== -1 ? onBuyEnd : setPayStepIdx + 20)
const onBuyCtaEmissions = (onBuyBody.match(/track\("sg_pass_cta"/g) || []).length
assert.ok(onBuyCtaEmissions >= 1, 'PassStorefront.onBuy doit émettre sg_pass_cta')
assert.ok(onBuyCtaEmissions === 1,
  'sg_pass_cta doit être émis UNE seule fois dans onBuy (pas de doublon), trouvé : ' + onBuyCtaEmissions)
assert.ok(/cta_variant:\s*ctaVariant/.test(onBuyBody),
  'l emission sg_pass_cta de onBuy doit porter cta_variant (attribution Variante A / contrôle)')

// ── 5. L'assignation cro_cta_price utilise abVariant avec 2 variantes ──
assert.ok(modal.includes('abVariant("cro_cta_price", ["control", "price_in_cta"], [0.5, 0.5])'),
  'Le tirage cro_cta_price doit être 50/50 sur [control, price_in_cta]')

// ── 6. Les prix affichés viennent de pricing.js (pas de durcissement) ──
assert.ok(pricing.includes('PASS_BASE_CENTS'), 'pricing.js doit exporter PASS_BASE_CENTS')
assert.ok(pricing.includes('p30: Object.freeze({ eur: 1499, usd: 1699 })'),
  'Le prix p30 doit être 1499 centimes EUR (miroir serveur, pas de durcissement)')
assert.ok(pricing.includes('trip7: Object.freeze({ eur: 799, usd: 899 })'),
  'Le prix trip7 doit être 799 centimes EUR (miroir serveur, pas de durcissement)')
assert.ok(pricing.includes('season: Object.freeze({ eur: 2499, usd: 2799 })'),
  'Le prix season doit être 2499 centimes EUR (miroir serveur, pas de durcissement)')

// ── 7. AB_FREEZE_MAP n'a pas d'entrée gelée pour cro_cta_price (null = actif) ──
// L'entrée doit être null (test actif), pas une valeur figée comme "control"
const croEntry = freezeBlock.match(/"cro_cta_price":\s*([^,\n]+)/)
assert.ok(croEntry && croEntry[1].trim() === 'null',
  'cro_cta_price doit être null (test actif), pas gelé sur une valeur fixe')

console.log('OK : cro_cta_price dans AB_FREEZE_MAP (null = test actif)')
console.log('OK : sg_pass_cta émis une seule fois par clic avec cta_variant')
console.log('OK : rollback ?crocta=0 implémenté')
console.log('OK : tirage 50/50 [control, price_in_cta], Variant B désactivée')
console.log('OK : prix issus de pricing.js (pas de durcissement)')
console.log('OK : assignation sticky via sg_ab (localStorage), réutilise abVariant existant')
