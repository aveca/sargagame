#!/usr/bin/env node
'use strict'

/**
 * tests/unit/b2b-recurring-cta.test.cjs — TASK-P2-002
 *
 * Verrouille le CTA facturation B2B récurrente sur /pro/ (FR + EN + ES) :
 *  - plans pro_monthly (79 €/mois) et brief_monthly (29 €/mois) de mol_b2b_plans()
 *  - boutons Mollie avec data-plan sur chaque page de pricing
 *  - carte plan Brief + section Essai 30 jours (auto-émission token via b2b-trial.php)
 *  - pricing-pay.js gère les clics [data-plan] → fetch /api/mollie.php create_subscription
 *  - mollie.php expose l'action create_subscription qui valide via mol_b2b_plans()
 */

const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  ok  ' + label)
  else { failures++; console.error('  FAIL ' + label) }
}

console.log('1. mol_b2b_plans() définit pro_monthly (79 €) et brief_monthly (29 €)')
const lib = read('public/api/mollie-lib.php')
check(/function\s+mol_b2b_plans\s*\(\)/.test(lib), 'mol_b2b_plans() est définie')
check(/'pro_monthly'\s*=>\s*\[/.test(lib), 'pro_monthly est un plan')
check(/79\.00/.test(lib), 'pro_monthly = 79,00 €')
check(/'brief_monthly'\s*=>\s*\[/.test(lib), 'brief_monthly est un plan')
check(/29\.00/.test(lib), 'brief_monthly = 29,00 €')
check(/'1 month'/.test(lib), 'interval = 1 mois (récurrent)')

console.log('\n2. Pages pricing FR/EN/ES : boutons Mollie data-plan')
for (const lang of ['', 'en/', 'es/']) {
  const page = read(`public/pro/${lang}pricing/index.html`)
  const label = lang || 'FR'
  check(/data-plan="pro_monthly"/.test(page), `${label} : bouton Mollie pro_monthly présent`)
  check(/data-plan="brief_monthly"/.test(page), `${label} : bouton Mollie brief_monthly présent`)
  check(/id="plan-brief"/.test(page), `${label} : carte plan Brief présente`)
  check(/Payer 79|Pay 79|Pagar 79/.test(page), `${label} : affichage 79 €/mois`)
  check(/Payer 29|Pay 29|Pagar 29/.test(page), `${label} : affichage 29 €/mois`)
  check(/mollieResultPro/.test(page), `${label} : zone résultat Mollie Pro`)
  check(/mollieResultBrief/.test(page), `${label} : zone résultat Mollie Brief`)
}

console.log('\n3. Pages pricing FR/EN/ES : section Essai 30 jours (auto-émission token)')
for (const lang of ['', 'en/', 'es/']) {
  const page = read(`public/pro/${lang}pricing/index.html`)
  const label = lang || 'FR'
  check(/30 jours|30 days|30 días/.test(page), `${label} : mention essai 30 jours`)
  check(/pro\/espace\/\?source=pricing_trial/.test(page), `${label} : lien vers /pro/espace/ avec source=pricing_trial`)
}

console.log('\n4. pricing-pay.js : gestion des clics [data-plan] → mollie.php')
const payjs = read('public/pro/pricing-pay.js')
check(/data-plan/.test(payjs), 'pricing-pay.js sélectionne [data-plan]')
check(/create_subscription/.test(payjs), 'pricing-pay.js appelle create_subscription')
check(/\/api\/mollie\.php/.test(payjs), 'pricing-pay.js POST vers /api/mollie.php')
check(/checkoutUrl/.test(payjs), 'pricing-pay.js redirige vers checkoutUrl')

console.log('\n5. mollie.php : action create_subscription + validation mol_b2b_plans()')
const mollie = read('public/api/mollie.php')
check(/"create_subscription"/.test(mollie) || /create_subscription/.test(mollie), 'mollie.php expose create_subscription')
check(/mol_b2b_plans\(\)/.test(mollie), 'mollie.php valide le plan via mol_b2b_plans()')

console.log('\n6. b2b-trial.php : auto-émission token 30j via sg_widget_sign($email, 30)')
const trial = read('public/api/b2b-trial.php')
check(/sg_widget_sign\s*\(\s*\$email\s*,\s*30\s*\)/.test(trial), 'b2b-trial.php émet token 30j (sg_widget_sign($email, 30))')
check(/'days'\s*=>\s*30/.test(trial) || /"days"\s*:\s*30/.test(trial), 'b2b-trial.php renvoie days: 30')

console.log(`\nB2B_RECURRING_CTA_TESTS ${failures === 0 ? 'PASS' : 'FAIL'}`)
process.exit(failures ? 1 : 0)
