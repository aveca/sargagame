#!/usr/bin/env node
'use strict'
// S4 plan CEO 2026-12-20 : modale directe sans interposition, trip7 présélectionné (2026-12-29).
// Baseline modal→CTA 0,54 % ; lecture J+7 par source/langue. Prix/checkout intacts.
const fs = require('fs'); const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModal.jsx'), 'utf8')
const storefront = modal.slice(modal.indexOf('const PassStorefront'), modal.indexOf('const _relHref'))
let failures = 0
const check = (ok, label) => { if (ok) console.log('  OK ' + label); else { failures++; console.error('  X ' + label) } }
console.log('S4 direct modal — regression checks')
check(storefront.includes('const featuredKey = "trip7"'), 'trip7 is the featured/recommended pass')
check(storefront.includes('data-preselected="true"'), 'featured card is marked preselected')
check(storefront.includes('const orderedPassKeys=[featuredKey,...otherPassKeys]'), 'trip7 renders first in the modal')
check((storefront.match(/orderedPassKeys\.map/g) || []).length === 2, 'V1 rollback and V2 both render trip7 first')
check(modal.includes('PASS_KEYS.includes(p)?resolvePass(p,PAY_CUR):"trip7"'), 'no/invalid ?pass= defaults to trip7, not p30')
check(!modal.includes('resolvePass(p,PAY_CUR):"p30"'), 'p30 is never the modal default highlight')
check(storefront.includes('Débloquer ${days} jours — ${price}'), 'CTA names derived duration and price (FR)')
check(storefront.includes('Unlock ${days} days — ${price}'), 'CTA names derived duration and price (EN)')
check(storefront.includes('Desbloquear ${days} días — ${price}'), 'CTA names derived duration and price (ES)')
check(!storefront.includes('Autres durées'), 'no interposition toggle for other durations')
check(!/14,99|7,99|24,99/.test(storefront), 'no hardcoded formatted price')
check(storefront.includes('onClick={() => onBuy(key)}'), 'money path unchanged: onBuy(key)')
check(storefront.includes('track("sg_pass_cta"'), 'CTA beacon preserved')
check(/passmore=0/.test(storefront), 'rollback ?passmore=0 preserved')
console.log('\nS4_DIRECT_MODAL_TESTS', failures === 0 ? 'PASS' : 'FAIL')
process.exit(failures ? 1 : 0)
