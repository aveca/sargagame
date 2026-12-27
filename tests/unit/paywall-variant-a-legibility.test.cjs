#!/usr/bin/env node
'use strict'
// Gardien SARG-PAYWALL-VARIANT-A-20261212 (Sargagame).
//
// Variante A « L'essentiel » (choix fondateur) : une offre en avant, les 2 autres
// durées VISIBLES mais discrètes, AUCUN texte < 14 px dans le storefront V2
// (les 2 badges capitales sont passés de 11 à 14 px le 2026-12-16, décision
// fondateur « >= 14 px mobile »), et tous les prix restent DÉRIVÉS de
// src/lib/pricing.js (jamais écrits en dur).
//
// MUTATION-TESTÉ : en passant un `fontSize: 14` du storefront à 13 (mutation
// locale, non committée), ce fichier échoue (voir la PR pour la sortie réelle) ;
// remis à 14, il repasse. Le test échoue aussi si un prix en €/$ est écrit en
// dur dans le storefront ou si les autres durées redeviennent repliées par
// défaut.
//
// Rollbacks documentés : ?passmore=0 replie les autres durées ;
// ?passui=0 rend la V1 classique.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModalBody.jsx'), 'utf8')
const storefront = fs.readFileSync(path.join(ROOT, 'src', 'PassStorefront.jsx'), 'utf8')
const pricing = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'pricing.js'), 'utf8')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

console.log('PassStorefront Variante A — lisibilité, hiérarchie, prix dérivés')

// ── 0. Périmètres ────────────────────────────────────────────────────────────
const shared = fs.readFileSync(path.join(ROOT, 'src', 'PremiumPaywallShared.jsx'), 'utf8')
const v2 = storefront.slice(storefront.indexOf('const trustRow'))
const compare = shared.slice(shared.indexOf('export const CompareRow ='), shared.indexOf('// Skeleton during prewarm'))
check(storefront.length > 500, 'PassStorefront block is locatable')
check(v2.length > 500, 'V2 storefront render block is locatable')
check(compare.length > 300, 'CompareRow/CompareTable block is locatable')

// ── 1. Aucun texte explicite < 14 px (badges capitales 11 px PROUVÉS) ──────
// Chaque taille < 14 doit vivre dans un objet de style qui est un BADGE :
// textTransform uppercase ET pastille (borderRadius 999) dans la même fenêtre.
function subFourteen(block, kind) {
  const out = []
  const re = kind === 'font'
    ? /font:\s*"[^"]*?(\d+(?:\.\d+)?)px/g
    : /fontSize:\s*(\d+(?:\.\d+)?)/g
  for (const m of block.matchAll(re)) {
    const n = parseFloat(m[1])
    if (n >= 14) continue
    const ctx = block.slice(Math.max(0, m.index - 260), m.index + 420)
    const isBadge = /textTransform:\s*"uppercase"/.test(ctx) && /borderRadius:\s*999/.test(ctx)
    out.push({ n, isBadge, ctx: ctx.replace(/\s+/g, ' ').slice(-160) })
  }
  return out
}
const v2Explicit = subFourteen(v2, 'fontSize')
const v2Shorthand = subFourteen(v2, 'font')
const anyFontV2 = [...v2.matchAll(/fontSize:\s*\d|font:\s*"[^"]*?\d+(?:\.\d+)?px/g)]
check(anyFontV2.length > 0, 'font sizes are locatable in the V2 storefront')
const below = [...v2Explicit, ...v2Shorthand]
check(below.every(x => x.isBadge),
  `every text under 14px is a PROVEN badge (uppercase + pill) — offenders: ${JSON.stringify(below.filter(x => !x.isBadge).map(x => x.n))}`)
check(below.length === 0,
  `no sub-14px text survives (badges raised to 14px), found ${below.length}`)
// Le comparatif Gratuit/Premium est rendu DANS le storefront : même plancher.
const cmp = [...subFourteen(compare, 'fontSize'), ...subFourteen(compare, 'font')]
check(cmp.length === 0, `no text under 14px in the compare table (found ${cmp.length})`)

// ── 2. Prix exacts, DÉRIVÉS de pricing.js (jamais en dur) ─────────────────
// Aucun montant € ni €/jour ni économie écrit à la main dans le storefront.
for (const hard of ['14,99', '7,99', '24,99', '0,50', '1,14', '0,12', '19,25', '19,24']) {
  check(!v2.includes(hard), `no hardcoded amount "${hard}" in the V2 storefront`)
}
check(/passEffectiveCents\(key, cur\)/.test(v2), 'displayed price comes from passEffectiveCents (what is charged)')
check(/PASS_DAYS\[key\]/.test(v2), 'duration comes from PASS_DAYS (pricing.js)')
check(/perDayLabel\(eff, days\)/.test(v2), 'price per day is computed (perDayLabel), never written')
check(/savingEur\(key\)/.test(v2), 'the saving is arithmetic (savingEur), never written')
check(pricing.includes('PASS_DAYS = Object.freeze({ p30: 30, trip7: 7, season: 210 })'),
  'pricing.js still mirrors the 3 server passes (source of truth untouched)')

// ── 3. Les 2 autres durées sont VISIBLES par défaut (variante A) ──────────
check(/return !\/\[\?&\]passmore=0\(\?:&\|\$\)\/\.test\(SG_QS\(\)\)/.test(storefront),
  'other durations are visible by default; ?passmore=0 is the documented fold rollback')
// S4 (2026-12-20) : plus de bouton d'interposition « autres durées » ; le repli
// ne survit que comme rollback ?passmore=0 (état initial), jamais un tap requis.
check(/if \(!showOtherPasses\) return null/.test(v2) && !/setShowOtherPasses/.test(v2),
  'S4: no interposition toggle; fold only via ?passmore=0 rollback, open by default')
check(storefront.includes('?passui=0'), 'classic V1 rollback ?passui=0 stays documented')

// ── 4. Chemin de l'argent intact (mise en page seule) ─────────────────────
check(v2.includes('onClick={() => onBuy(key)}'), 'every card still calls the same onBuy(key)')
check(storefront.includes('track("sg_pass_cta"'), 'CTA beacon preserved')
check(v2.includes('setPayStep(true)') || storefront.includes('setPayStep(true)'), 'checkout entry (setPayStep) untouched')
check(storefront.includes('minHeight: 44'), 'touch targets stay >= 44px')

console.log('\nPAYWALL_VARIANT_A_TESTS', failures === 0 ? 'PASS' : 'FAIL')
process.exit(failures ? 1 : 0)
