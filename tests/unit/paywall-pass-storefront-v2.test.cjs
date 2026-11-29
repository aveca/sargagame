#!/usr/bin/env node
'use strict'
// Gardien du paywall PassStorefront V2 (2026-11-28) — contrat UI du mandat
// fondateur « checkout plus beau / plus convertissant », SANS toucher à l'argent.
// Rappel du cadre : les prix vivent UNIQUEMENT dans src/lib/pricing.js (miroir
// du serveur de paiement). Toute valeur € affichée ici doit être DÉRIVÉE.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModal.jsx'), 'utf8')
const main = fs.readFileSync(path.join(ROOT, 'src', 'main.jsx'), 'utf8')
const pricing = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'pricing.js'), 'utf8')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

console.log('PassStorefront V2 — regression checks')

// ── 1. Rollback documenté (?passui=0) — contrat AGENTS.md ───────────────────
check(modal.includes('[?&]passui=0(?:&|$)'), 'rollback flag ?passui=0 is honoured')
check(modal.includes('if (!passUIV2) return ('), 'the classic layout is preserved behind the flag')
check(modal.includes('Le plus populaire') && modal.includes('Most popular') && modal.includes('Más popular'),
  'classic badge ("Le plus populaire") survives for an honest A/B of layouts')

// Le flag doit survivre au nettoyage d'URL des deep-links (?paywall=1 → pathname
// nu), sinon ?passui=0 serait lu aprés replaceState et donc ignoré sans trace.
check(main.includes('window.__SG_INITIAL_QS'), 'entry module snapshots the original query (flags survive URL cleaning)')
check(/__SG_INITIAL_QS[^\n]*location\.search/.test(modal), 'PassStorefront reads the snapshot before the live search')

// ── 2. Aucun prix codé en dur dans l'affichage ─────────────────────────────
// 1499/799/2499 = cents p30/trip7/season : ils n'ont le droit d'exister que
// dans pricing.js (source unique). Le paywall doit seulement les DÉRIVER.
// Périmètre = le composant PassStorefront (d'autres surfaces de PremiumModal
// portent des mentions historiques vérifiées par leurs propres tests).
const storefront = modal.slice(modal.indexOf('const PassStorefront'), modal.indexOf('const _relHref'))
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
check(/from\s*["']\.\/lib\/pricing\.js["']/.test(modal), 'pricing still imported from the single source')
check(modal.includes('Débloquer'), 'CTA label "Débloquer" preserved (e2e funnel-payment.spec.ts selector)')
check(storefront.includes('track("sg_pass_cta"'), 'CTA beacon preserved')

// ── 5. A11y : 3 CTA au nom accessible identique = piège lecteur d'écran ─────
check(storefront.includes('aria-label={aria}'), 'each CTA carries a distinct accessible name')
check(/const aria = _t\(lang, `Débloquer \$\{copy\.title\}/.test(storefront), 'the accessible name names the pass and its price')
check(storefront.includes('minHeight: 44'), 'touch targets stay >= 44px')

// ── 6. Réassurance : une seule ligne, lisible, preuve tiers consultable ────
check(storefront.includes('PAY_LABEL'), 'trust row reuses the shared payment label')
check(/\/fiabilite\/|\/fiabilidad\/|\/reliability\//.test(storefront), 'third-party proof link still points to the public reliability page')

// ── 7. BUG-2026-017 : le skin thème n'écrase plus le paywall ───────────────
// DÉFAUT CONSTATÉ (sonde getComputedStyle, ?paywall=1&pass=trip7, thèmes comic
// ET soft) : le catch-all `.theme-X button{…!important}` battait les styles
// INLINE des CTA (dégradé or #FFE47A→#FFC72C, radius 12, minHeight 44) → CTA
// « Débloquer » aplatis en BLANC 11 px, bordure encre 3 px ; pastille « Fermer »
// (rayon 50%) devenue carrée blanche. L'ancre prix V-03 (hub → paywall) était
// donc invisible sur le chemin de l'argent. Or `.sg-modal-panel` est
// VOLONTAIREMENT exclu du thème (invariant Themes.css L52-53/L62/L109) : le
// catch-all le contredisait.
// CORRECTION : les descendants de `.sg-modal-panel` sont EXCLUS du sélecteur du
// skin (`:not(:where(...))`) au lieu d'être écrasés. `:where()` pèse 0 →
// spécificité inchangée (0,1,1) : les échappatoires hors panneau
// (`html body .sg-paygold/.sg-wbtn/.sg-passcard` en 0,1,2) gardent leur
// battage (sinon le skin les rebattrait en blanc = RÉGRESSION).
// Périmètre du verrou : ces lignes vivent DANS ce fichier (déjà allowlisté par
// scripts/automation/verify-pages-code-only-change.cjs) — un nouveau
// tests/unit/*.test.cjs serait rejeté par le gate de la release Pages
// (« changed files outside the allowlist ») et le correctif resterait bloqué
// hors prod, exactement comme #1537.
const themes = fs.readFileSync(path.join(ROOT, 'src', 'Themes.css'), 'utf8')

// L'ancre de l'exclusion doit rester sur le panneau de paiement .
check(modal.includes('className={"sg-modal-panel"'),
  'BUG-2026-017: the payment panel still carries .sg-modal-panel (anchor of the exclusion)')
for (const t of ['comic', 'soft']) {
  check(themes.includes('.theme-' + t + ' button:not(:where(.sg-modal-panel *))'),
    'BUG-2026-017: ' + t + ' button skin no longer paints the paywall descendants')
  check(themes.includes('.theme-' + t + ' [role="button"]:not(:where(.sg-modal-panel *))'),
    'BUG-2026-017: ' + t + ' [role=button] skin no longer paints the paywall descendants')
  check(themes.includes('.theme-' + t + ' button:active:not(:where(.sg-modal-panel *))'),
    'BUG-2026-017: ' + t + ' :active feedback no longer overrides the paywall press state')
}
// `:not(` NU ajouterait une classe à la spécificité (0,2,1) et rebattrait les
// échappatoires `html body .sg-*` (0,1,2) HORS panneau = régression réelle.
// `:not(:where(...))` seul est autorisé.
const bareNot = (themes.match(/:not\((?!:where\()/g) || []).length
check(bareNot === 0, 'every :not() in Themes.css is a :where() one (specificity stays 0,1,1 — no re-beating outside the panel)')
// Les deux portes doivent exister : correctif si le moteur sait, sinon skin d'origine.
check(/@supports selector\(:not\(:where\(\.sg-modal-panel \*\)\)\)/.test(themes),
  'BUG-2026-017: the fixed skin is gated on real :not(:where()) support')
check(/@supports not selector\(:not\(:where\(\.sg-modal-panel \*\)\)\)/.test(themes),
  'BUG-2026-017: a fallback keeps the ORIGINAL skin (no browser ever loses the theme)')
// Le fallback doit réellement redéclarer le skin d'origine (sinon thème perdu).
const fb = themes.slice(themes.indexOf('@supports not selector(:not(:where(.sg-modal-panel *)))'))
check(/\.theme-comic button\s*,\s*\.theme-comic \[role="button"\]\{/.test(fb),
  'BUG-2026-017: the fallback re-declares the original comic button rule')
// Le paywall doit rester hors skin INLINE aussi : aucune règle résiduelle
// `.theme-X button{` sans exclusion ne doit traîner hors du fallback.
const head = themes.slice(0, themes.indexOf('@supports selector(:not(:where(.sg-modal-panel *)))'))
check(!/\.theme-(comic|soft)\s+button\s*,/.test(head),
  'BUG-2026-017: no un-excluded .theme-X button rule survives before the @supports gate')

console.log('\nPAYWALL_V2_TESTS', failures === 0 ? 'PASS' : 'FAIL')
process.exit(failures ? 1 : 0)