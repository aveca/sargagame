'use strict'

const { execFileSync } = require('node:child_process')

const ALLOWED_PAGES_ONLY_PATHS = Object.freeze([
  '.ai/release-pages-code-only.json',
  'scripts/lib/hotel-landing-fr.cjs',
  'scripts/lib/region-seo-pages.cjs',
  'scripts/automation/prepare-pages-code-only-payload.cjs',
  'src/ChasseHome.jsx',
  'src/WorldMapView.jsx',
  'src/PremiumModal.jsx',
  'src/Sargasses_PROD.jsx',
  'src/BeachSheet.jsx',
  'src/WeekHub.jsx',
  'src/HomeHeroV2.jsx',
  // Scene CSS extraite du chunk JS (SG-P1-002, D-03) : keyframes + regles d'animation de
  // la carte, deplaces hors du JS pour repasser sous le budget eager (210 Ko gzip). Meme
  // doctrine que src/main.jsx ci-dessous : sans cette entree, la release Pages refuse le
  // push (« changed files outside the allowlist ») et le correctif reste sur main sans
  // jamais sortir sur les six domaines.
  'src/WorldMapView.css',
  'src/lib/format-freshness.mjs',
  // Point d'entrée du bundle (`main.jsx` → `dist/` servi sur les 6 domaines) :
  // PR #1536 y posait le snapshot `window.__SG_INITIAL_QS` qui fait survivre les
  // flags de rollback (?passui=0) au nettoyage d'URL des deep-links. Sans cette
  // entrée, la release Pages refusait tout push touchant l'entrée (run
  // 46202713137, job gate) → un correctif entry-module restait sur `main`.
  'src/main.jsx',
  // Outillage de vérification du paywall V2 (lecture seule, Playwright) : il
  // accompagne systématiquement un changement de `src/PremiumModal.jsx`.
  'scripts/paywall-audit-shots.mjs',
  'scripts/paywall-rollback-check.mjs',
  'tests/unit/user-journey-stale-selector-contract.test.cjs',
  'tests/unit/user-journey-report.test.cjs',
  'tests/unit/b2b-hotel-form-contract.test.cjs',
  'tests/unit/bug-2026-015-offer-decoupling.test.cjs',
  'tests/unit/paywall-pass-storefront-v2.test.cjs',
  // Abonnement B2C mensuel (`b2c_monthly`, 9,99 €/mois) : les modules lazy
  // sortis de `src/Sargasses_PROD.jsx` et `src/PremiumModal.jsx` pour rester
  // sous le budget eager de 210 Ko. Le handler de retour Mollie
  // (`src/lib/mollie-return.js`) et le miroir prix (`src/lib/pricing.js`)
  // sont dans le bundle servi : sans ces entrees, le push sur `main` declenche
  // la release et le gate la REFUSE (« changed files outside the allowlist »)
  // — l'abonnement resterait sur `main` sans jamais sortir sur les six
  // domaines. Le chemin de l'argent (`public/api/mollie*.php`) reste hors
  // allowlist : il n'est jamais publishable en Pages-only.
  'src/lib/pricing.js',
  'src/lib/mollie-return.js',
  'src/lib/b2c-sub-recover.js',
  'tests/unit/mollie-return-handler.test.cjs',
  'tests/unit/price-parity.test.cjs',
  'tests/unit/mollie-payment-logic.test.cjs',
  'tests/unit/mollie-verify-subscription.test.cjs',
])

// Fichiers hors allowlist qui n'ont AUCUN effet sur le bundle publie : la
// memoire agent (`.ai/**`) est mise a jour a chaque handoff/PR (un agent qui
// rend compte ecrit dans `.ai/`). Sans cette neutralisation, une PR UI
// accompagnee de sa memoire faisait REFUSER la release Pages entiere
// (run 46198496828, job gate : « changed files outside the allowlist:
// .ai/changelog.md, .ai/current_state.md, .ai/tasks.md ») — le correctif UI
// restait sur `main` sans jamais sortir sur les six domaines. Meme doctrine
// que `cloudflare-production.yml` (`paths-ignore: .ai/**`, garde par
// tests/unit/ai-docs-paths-ignore.test.cjs). Les entrees `.ai/`
// EXPLICITEMENT allowlistees (ex. `.ai/release-pages-code-only.json`)
// restent pertinentes : le filtre ne s'applique qu'aux fichiers rejetes.
const DOC_ONLY_PREFIXES = Object.freeze(['.ai/'])

function isDocOnly(file) {
  return DOC_ONLY_PREFIXES.some((prefix) => file.startsWith(prefix))
}

function validateChangedFiles(files) {
  const normalized = (files || []).map((file) => String(file).replace(/\\/g, '/')).filter(Boolean)
  const outsideAllowlist = normalized.filter((file) => !ALLOWED_PAGES_ONLY_PATHS.includes(file))
  const docOnly = outsideAllowlist.filter(isDocOnly)
  const rejected = outsideAllowlist.filter((file) => !isDocOnly(file))
  // `files` (retourne) = le perimetre effectif de la release : les fichiers
  // de code autorises. Un push 100% memoire ne rebuild rien (ok=false).
  const code = normalized.filter((file) => ALLOWED_PAGES_ONLY_PATHS.includes(file))
  return { ok: code.length > 0 && rejected.length === 0, files: code, rejected, docOnly }
}

function readChangedFiles(before, after) {
  if (!before || !after || /^0+$/.test(before)) {
    throw new Error('PAGES_CODE_ONLY_BEFORE/AFTER missing or invalid; refusing release')
  }
  const output = execFileSync('git', ['diff', '--name-only', before, after], { encoding: 'utf8' })
  return output.split(/\r?\n/).filter(Boolean)
}

if (require.main === module) {
  try {
    const result = validateChangedFiles(readChangedFiles(
      process.env.PAGES_CODE_ONLY_BEFORE,
      process.env.PAGES_CODE_ONLY_AFTER,
    ))
    if (!result.ok) {
      console.error('Refusing Pages-only release: changed files outside the allowlist:', result.rejected.join(', ') || '(empty diff)')
      process.exit(1)
    }
    if (result.docOnly.length > 0) {
      console.log('Doc-only files ignored (no bundle impact):', result.docOnly.join(', '))
    }
    console.log('Pages-only change scope verified:', result.files.join(', '))
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}

module.exports = { ALLOWED_PAGES_ONLY_PATHS, validateChangedFiles, readChangedFiles }
