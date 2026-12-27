#!/usr/bin/env node
'use strict'
// Gardien du paywall PassStorefront V2 (2026-11-28) — contrat UI du mandat
// fondateur « checkout plus beau / plus convertissant », SANS toucher à l'argent.
// Rappel du cadre : les prix vivent UNIQUEMENT dans src/lib/pricing.js (miroir
// du serveur de paiement). Toute valeur € affichée ici doit être DÉRIVÉE.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const storefrontSrc = fs.readFileSync(path.join(ROOT, 'src', 'PassStorefront.jsx'), 'utf8')
const sharedSrc = fs.readFileSync(path.join(ROOT, 'src', 'PremiumPaywallShared.jsx'), 'utf8')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModalBody.jsx'), 'utf8')
const combined = storefrontSrc + '\n' + sharedSrc + '\n' + modal
const main = fs.readFileSync(path.join(ROOT, 'src', 'main.jsx'), 'utf8')
const pricing = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'pricing.js'), 'utf8')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

console.log('PassStorefront V2 — regression checks')

// ── 1. Rollback documenté (?passui=0) — contrat AGENTS.md ───────────────────
check(combined.includes('[?&]passui=0(?:&|$)'), 'rollback flag ?passui=0 is honoured')
check(combined.includes('if (!passUIV2) return ('), 'the classic layout is preserved behind the flag')
check(combined.includes('Le plus populaire') && combined.includes('Most popular') && combined.includes('Más popular'),
  'classic badge ("Le plus populaire") survives for an honest A/B of layouts')

// Le flag doit survivre au nettoyage d'URL des deep-links (?paywall=1 → pathname
// nu), sinon ?passui=0 serait lu aprés replaceState et donc ignoré sans trace.
check(main.includes('window.__SG_INITIAL_QS'), 'entry module snapshots the original query (flags survive URL cleaning)')
check(/__SG_INITIAL_QS[^\n]*location\.search/.test(combined), 'PassStorefront reads the snapshot before the live search')

// ── 2. Aucun prix codé en dur dans l'affichage ─────────────────────────────
// 1499/799/2499 = cents p30/trip7/season : ils n'ont le droit d'exister que
// dans pricing.js (source unique). Le paywall doit seulement les DÉRIVER.
// Périmètre = le composant PassStorefront (d'autres surfaces de PremiumModal
// portent des mentions historiques vérifiées par leurs propres tests).
const storefront = combined.slice(combined.indexOf('const PassStorefront'), combined.indexOf('const _relHref'))
check(storefront.length > 500, 'PassStorefront block is locatable')
check(!/\b(1499|799|2499)\b/.test(storefront), 'no hardcoded pass cents in PassStorefront')
check(!/14,99|7,99|24,99/.test(storefront), 'no hardcoded formatted price in PassStorefront')
check(/PASS_DAYS\[key\]/.test(storefront), 'card duration comes from PASS_DAYS (pricing.js)')
check(/passEffectiveCents\(key, cur\)/.test(storefront), 'displayed amount comes from passEffectiveCents (what is charged)')

// ── 3. Les nouveautés V2 sont bien des calculs, pas des avis ────────────────
check(/pdCents=\(k\)=>passEffectiveCents\(k,cur\)\/100\/PASS_DAYS\[k\]/.test(storefront),
  'price-per-day is computed from PASS_DAYS + effective cents (never hand-written)')
check(/bestRateKey=PASS_KEYS\.reduce/.test(storefront), 'the "lowest per day" badge is an argmin over the real grid')
check(/savingEur=\(k\)=>\{const r=REF_BELOW\[k\]/.test(storefront), 'the saving is arithmetic against the pass just below')
check(pricing.includes('PASS_DAYS = Object.freeze({ p30: 30, trip7: 7, season: 210 })'),
  'pricing.js still mirrors the 3 server passes (untouched)')

// ── 4. Chemin de l'argent intact (seule la mise en page change) ─────────────
check(storefront.includes('onClick={() => onBuy(key)}'), 'every card still calls the same onBuy(key)')
check(/from\s*["']\.\/lib\/pricing\.js["']/.test(combined), 'pricing still imported from the single source')
check(combined.includes('Débloquer'), 'CTA label "Débloquer" preserved (e2e funnel-payment.spec.ts selector)')
check(storefront.includes('track("sg_pass_cta"'), 'CTA beacon preserved')

// ── 5. A11y : 3 CTA au nom accessible identique = piège lecteur d'écran ─────
check(storefront.includes('aria-label={aria}'), 'each CTA carries a distinct accessible name')
check(/const aria = _t\(lang, `Débloquer \$\{copy\.title\}/.test(storefront), 'the accessible name names the pass and its price')
check(storefront.includes('minHeight: 44'), 'touch targets stay >= 44px')

// ── 6. Réassurance : une seule ligne, lisible, preuve tiers consultable ────
check(storefront.includes('PAY_LABEL'), 'trust row reuses the shared payment label')
check(/\/fiabilite\/|\/fiabilidad\/|\/reliability\//.test(storefront), 'third-party proof link still points to the public reliability page')

console.log('\nPAYWALL_V2_TESTS', failures === 0 ? 'PASS' : 'FAIL')
process.exit(failures ? 1 : 0)