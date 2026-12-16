#!/usr/bin/env node
'use strict'

/**
 * premium-nudge-banner.test.cjs — garde-fou de la tâche P0 « Bannière premium
 * persistante » (.ai/tasks.md).
 *
 * 1. La matrice de visibilité est EXÉCUTÉE (pas seulement relue) : jamais pour
 *    un premium, jamais sous le paywall, jamais après dismiss sauf ?pnudge=1,
 *    jamais en vitrine ?demo=1 sauf force, rollback ?pnudge=0.
 * 2. Aucun prix n'est écrit ni importé : src/lib/pricing.js doit rester HORS du
 *    chunk eager (contrainte de budget documentée dans Sargasses_PROD.jsx) et
 *    le paywall ouvert par le CTA affiche la grille exacte.
 * 3. Le composant reste un simple nudge : dismiss persisté, CTA vers le
 *    paywall existant, cibles tactiles >= 44 px, a11y, aucun appel réseau ni
 *    référence à un provider de paiement.
 * 4. Le câblage dans Sargasses_PROD.jsx est verrouillé (masqué sous le paywall,
 *    événements de funnel allowlistés).
 */
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')

;(async () => {
  const root = path.resolve(__dirname, '..', '..')
  const {
    PREMIUM_NUDGE_DISMISS_KEY,
    isPremiumNudgeVisible,
    premiumNudgeFlags,
  } = await import('../../src/lib/premium-nudge.mjs')

  let n = 0
  const t = (cond, label) => { n++; assert.ok(cond, label) }

  // ── 1. Matrice de visibilité (exécutée) ────────────────────────────────────
  t(PREMIUM_NUDGE_DISMISS_KEY === 'sg_premium_nudge_dismissed', 'clé de dismiss stable')
  t(isPremiumNudgeVisible({}) === true, 'visible par défaut pour un non-premium')
  t(isPremiumNudgeVisible({ isPremium: true }) === false, 'jamais pour un premium')
  t(isPremiumNudgeVisible({ hidden: true }) === false, 'jamais quand un écran supérieur est ouvert (paywall/B2B/onboarding)')
  t(isPremiumNudgeVisible({ dismissed: true }) === false, 'masqué après dismiss')
  t(isPremiumNudgeVisible({ dismissed: true, search: '?pnudge=1' }) === true, '?pnudge=1 force malgré le dismiss (QA)')
  t(isPremiumNudgeVisible({ search: '?pnudge=0' }) === false, '?pnudge=0 = rollback total')
  t(isPremiumNudgeVisible({ dismissed: true, search: '?pnudge=0&pnudge=1' }) === false, 'le rollback ?pnudge=0 gagne sur la force')
  t(isPremiumNudgeVisible({ search: '?demo=1' }) === false, 'jamais en mode vitrine ?demo=1')
  t(isPremiumNudgeVisible({ search: '?demo=1&pnudge=1' }) === true, '?pnudge=1 force la vitrine (démo)')
  t(isPremiumNudgeVisible({ isPremium: true, search: '?pnudge=1' }) === false, 'un premium ne voit jamais le bandeau, même forcé')
  const flags = premiumNudgeFlags('?a=1&pnudge=0&demo=1')
  t(flags.off === true && flags.demo === true && flags.force === false, 'flags parsés depuis la query')
  t(premiumNudgeFlags(undefined).off === false, 'flags robustes sans query')

  // ── 2. Zéro prix : aucune valeur affichée, pricing.js hors du chunk eager ──
  const helper = fs.readFileSync(path.join(root, 'src', 'lib', 'premium-nudge.mjs'), 'utf8')
  const comp = fs.readFileSync(path.join(root, 'src', 'PremiumNudgeBanner.jsx'), 'utf8')
  const app = fs.readFileSync(path.join(root, 'src', 'Sargasses_PROD.jsx'), 'utf8')
  t(!/^\s*import[^\n]*pricing/m.test(helper), 'le helper n’importe pas la grille de prix')
  t(!/(?:€|\$)\s?\d|\d+[.,]\d{2}\s*€/.test(comp), 'aucun prix littéral dans le composant')
  t(!/from ["'][^"']*pricing/.test(comp) && !/currency=\{PAY_CUR\}/.test(app),
    'pricing.js reste hors du chunk eager (aucun import ajouté)')

  // ── 3. Source du composant ─────────────────────────────────────────────────
  t(/from "\.\/lib\/premium-nudge\.mjs"/.test(comp), 'le composant passe par les helpers purs')
  t(comp.includes('isPremiumNudgeVisible({ isPremium, hidden, dismissed, search })'),
    'visibilité décidée par le helper pur (pas de logique dupliquée)')
  t(/localStorage\.setItem\(PREMIUM_NUDGE_DISMISS_KEY, "1"\)/.test(comp), 'dismiss persisté en localStorage')
  t(/localStorage\.getItem\(PREMIUM_NUDGE_DISMISS_KEY\)/.test(comp), 'dismiss relu au montage')
  t(/onPremium\("premium_nudge"\)/.test(comp), 'le CTA ouvre le paywall existant (aucun nouveau chemin)')
  t(comp.includes('sg_premium_nudge_view') && comp.includes('sg_premium_nudge_click') && comp.includes('sg_premium_nudge_dismiss'),
    'les 3 événements sont émis')
  t(/aria-label=\{tt\(lang/.test(comp), 'le bouton de fermeture porte un aria-label traduit')
  t((comp.match(/44/g) || []).length >= 2, 'cibles tactiles >= 44 px (CTA + fermeture)')
  t(comp.indexOf('useState(') < comp.indexOf('if (!visible) return null')
    && comp.indexOf('useEffect(') < comp.indexOf('if (!visible) return null'),
    'hooks avant le retour anticipé (règles des hooks)')
  t(!/\bfetch\s*\(|XMLHttpRequest|mollie|stripe|paypal/i.test(comp),
    'aucun appel réseau ni provider de paiement dans le nudge')
  t(comp.includes('env(safe-area-inset-bottom') && comp.includes('--sg-consent-h'),
    'respecte la safe-area et la bannière consentement')

  // ── 4. Câblage dans Sargasses_PROD.jsx ────────────────────────────────────
  t(/import PremiumNudgeBanner from "\.\/PremiumNudgeBanner\.jsx"/.test(app), 'composant importé')
  t(/<PremiumNudgeBanner lang=\{lang\} isPremium=\{isPremium\}/.test(app), 'monté avec l’état premium réel')
  t(/hidden=\{showPremium\|\|showProB2B\|\|showWelcome\}/.test(app), 'masqué sous le paywall, le B2B et l’onboarding post-paiement')
  t(/onPremium=\{src=>openPremium\(src\)\}/.test(app), 'CTA branché sur openPremium (tracks sg_paywall_view inclus)')
  t(app.includes('"sg_premium_nudge_view"') && app.includes('"sg_premium_nudge_click"') && app.includes('"sg_premium_nudge_dismiss"'),
    'les 3 événements sont allowlistés dans SG_FUNNEL_EVENTS')

  console.log(`OK premium-nudge-banner : ${n} assertions PASS`)
})().catch(e => { console.error('ÉCHEC premium-nudge-banner :', e.message); process.exit(1) })
