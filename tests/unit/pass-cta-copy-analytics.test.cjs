#!/usr/bin/env node
'use strict'
// Mission Analytics E1 (2026-12-31, PR #2261) : le CTA « Débloquer X j — prix »
// (rollback ?cta_copy=0) doit être mesurable. Contrat :
//   1. Les DEUX surfaces du storefront (PassStorefront dans PremiumModal et
//      PassOffer) émettent `cta_copy` (1 = nouveau libellé durée+prix, défaut ;
//      0 = repli legacy) sur sg_pass_offer_view ET sg_pass_cta, via le même
//      helper track() — aucun appel dupliqué.
//   2. funnel-from-supabase.cjs ventile pass_cta / pass_offer_view par bras
//      dans `by_cta_copy` (production uniquement, '(none)' si absent).
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModal.jsx'), 'utf8')
const offer = fs.readFileSync(path.join(ROOT, 'src', 'PassOffer.jsx'), 'utf8')
const { computeFunnel } = require('../../scripts/automation/funnel-from-supabase.cjs')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  ✓ ' + label)
  else { failures++; console.error('  ✗ ' + label) }
}

console.log('E1 cta_copy analytics — regression checks')

// ── 1. PassStorefront (PremiumModal) ────────────────────────────────────────
const storefront = modal.slice(modal.indexOf('const PassStorefront'), modal.indexOf('const _relHref'))
check(storefront.length > 500, 'PassStorefront block is locatable')
check(/ctaCopyOff[^\n]*cta_copy=0/.test(storefront) || storefront.includes('?cta_copy=0'), 'flag rollback ?cta_copy=0 toujours présent')
check(storefront.includes('const ctaCopyArm = ctaCopyOff ? 0 : 1'), 'bras E1 dérivé du flag (1 défaut / 0 legacy)')
check((storefront.match(/cta_copy: ctaCopyArm/g) || []).length >= 4,
  'cta_copy porté par les 4 emissions storefront (sbeacon+track × view+cta), trouvé : ' +
  (storefront.match(/cta_copy: ctaCopyArm/g) || []).length)
check(storefront.includes('track("sg_pass_offer_view"') && storefront.includes('cta_copy: ctaCopyArm'),
  'sg_pass_offer_view porte cta_copy')
check(storefront.includes('track("sg_pass_cta"') && storefront.includes('cta_copy: ctaCopyArm'),
  'sg_pass_cta porte cta_copy')
// UNE seule émission sg_pass_cta dans onBuy (pas de doublon introduit).
const onBuyBody = storefront.slice(storefront.indexOf('const onBuy'), storefront.indexOf('const proHref'))
check((onBuyBody.match(/track\("sg_pass_cta"/g) || []).length === 1,
  'une seule émission sg_pass_cta dans PassStorefront.onBuy')

// ── 2. PassOffer (même flag E1, surface autonome) ───────────────────────────
check(offer.includes('const ctaCopyArm=ctaCopyOff?0:1'), 'PassOffer dérive le même bras E1')
check((offer.match(/cta_copy:ctaCopyArm/g) || []).length >= 4,
  'cta_copy porté par les emissions PassOffer (sbeacon+track × view+cta), trouvé : ' +
  (offer.match(/cta_copy:ctaCopyArm/g) || []).length)

// ── 3. Ventilation funnel-from-supabase ─────────────────────────────────────
const rows = [
  // bras 1 (défaut, nouveau CTA)
  { event: 'sg_pass_offer_view', island: 'MQ', params: { hostname: 'sargasses-martinique.com', cta_copy: 1, d: '{"sid":"e1-1","region":"mq"}' } },
  { event: 'sg_pass_cta', island: 'MQ', params: { hostname: 'sargasses-martinique.com', cta_copy: 1, d: '{"sid":"e1-1","region":"mq"}' } },
  { event: 'sg_pass_offer_view', island: 'MQ', params: { hostname: 'sargasses-martinique.com', cta_copy: 1, d: '{"sid":"e1-2","region":"mq"}' } },
  { event: 'sg_pass_cta', island: 'MQ', params: { hostname: 'sargasses-martinique.com', cta_copy: 1, d: '{"sid":"e1-3","region":"mq"}' } },
  // bras 0 (rollback legacy) — cta_copy peut arriver en string depuis certains sinks
  { event: 'sg_pass_offer_view', island: 'MQ', params: { hostname: 'sargasses-martinique.com', cta_copy: '0', d: '{"sid":"e1-4","region":"mq"}' } },
  { event: 'sg_pass_cta', island: 'MQ', params: { hostname: 'sargasses-martinique.com', cta_copy: 0, d: '{"sid":"e1-4","region":"mq"}' } },
  // sans prop = lignes pré-instrumentation
  { event: 'sg_pass_cta', island: 'MQ', params: { hostname: 'sargasses-martinique.com', d: '{"sid":"e1-5","region":"mq"}' } },
  // hors production : jamais compté dans by_cta_copy
  { event: 'sg_pass_cta', island: 'gp', params: { hostname: 'localhost', cta_copy: 1, d: '{"sid":"e1-6","region":"gp"}' } },
]
const res = computeFunnel(rows)
check(res.by_cta_copy['1'].pass_offer_view === 2, 'by_cta_copy[1].pass_offer_view = 2')
check(res.by_cta_copy['1'].pass_cta === 2, 'by_cta_copy[1].pass_cta = 2')
check(res.by_cta_copy['1'].offer_view_to_cta === 100, 'by_cta_copy[1].offer_view_to_cta = 100')
check(res.by_cta_copy['0'].pass_offer_view === 1, 'by_cta_copy[0] accepte la string "0"')
check(res.by_cta_copy['0'].pass_cta === 1, 'by_cta_copy[0].pass_cta = 1')
check(res.by_cta_copy['(none)'].pass_cta === 1, 'by_cta_copy[(none)] pour les lignes sans prop')
check(res.by_cta_copy['(none)'].pass_offer_view === undefined, 'aucune offer_view sans prop dans le jeu')
check(!('2' in res.by_cta_copy) && res.by_cta_copy['1'].pass_cta === 2,
  'le localhost (non-production) n entre pas dans by_cta_copy')

console.log('\nPASS_CTA_COPY_ANALYTICS_TESTS', failures === 0 ? 'PASS' : 'FAIL')
process.exit(failures ? 1 : 0)
