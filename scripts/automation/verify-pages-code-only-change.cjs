'use strict'

const { execFileSync } = require('node:child_process')

// ─────────────────────────────────────────────────────────────────────────────
// Périmètre d'une release Pages-only (Factory V3, 2026-12-03)
//
// ANCIENNE RÈGLE (abandonnée) : énumération fichier par fichier. Elle a produit
// la classe de bug « correctif mergé jamais déployé » à au moins 7 reprises :
// chaque nouveau fichier accompagnant un correctif (un test neuf, une page
// `public/`, une CSS, un script) faisait REFUSER la release entière.
//   - run 46198496828 : `src/PremiumModal.jsx` + `.ai/*` → refus (mémoire agent)
//   - run 46202713137 : `src/main.jsx` + son test + `scripts/paywall-*.mjs` → refus
//   - run 46986091048 : `tests/unit/paywall-stale-answer.test.cjs` → refus
//   - et skip silencieux : `public/pro/hotels/index.html` (PR #1611) n'était dans
//     AUCUNE liste → la release ne se déclenchait même pas.
// Corriger cas par cas = reproduire le bug. La règle est donc désormais inversée :
// on INTERDIT les périmètres qui ne doivent JAMAIS sortir par la voie Pages
// (Worker, chemin de l'argent, pipeline), tout le reste du front est publiable.
//
// Invariant de sécurité préservé : la release Pages-only ne publie jamais de
// Worker, jamais d'endpoint de paiement, jamais de secret, jamais de pipeline.
// ─────────────────────────────────────────────────────────────────────────────

// Périmètres JAMAIS publies par la voie Pages-only, meme s'ils sont ranges sous
// un prefixe publie (ex. `public/api/` est sous `public/`).
const FORBIDDEN_SCOPE_PREFIXES = Object.freeze([
  'workers/', // Worker Cloudflare (dont sg-payments) : voie cloudflare-production uniquement
  'public/api/', // endpoints servs (mollie*.php, ...) : shadow code, jamais publie ici
  '.github/', // pipelines : un changement de pipeline ne se deploie pas lui-meme
])

// Prefixes de fichiers qui n'ont AUCUN effet sur l'artefact servi : la memoire
// agent (`.ai/**`) et la documentation (`docs/**`, racine `*.md`).
// Meme doctrine que `cloudflare-production.yml` (`paths-ignore`). Un push 100%
// memoire ne rebuild rien (ok=false) mais ne doit JAMAIS bloquer une release.
const DOC_ONLY_PREFIXES = Object.freeze(['.ai/', 'docs/'])
const DOC_ONLY_EXACT = Object.freeze(['AGENTS.md', 'CLAUDE.md', 'NEXT_SESSION.md', 'README.md', '.gitignore']) // .gitignore: aucun effet sur l'artefact servi, ne doit pas refuser la release (#2188)

// Chemins explicitement publies, conserves pour la compatibilite des consommateurs
// existants (tests de non-regression, outillage). Ne sert PLUS de cloture : un
// fichier hors de cette liste mais dans un prefixe publie est autorise.
const ALLOWED_PAGES_ONLY_PATHS = Object.freeze([
  '.ai/release-pages-code-only.json',
  'scripts/lib/hotel-landing-fr.cjs',
  'scripts/lib/region-seo-pages.cjs',
  'scripts/automation/prepare-pages-code-only-payload.cjs',
  'src/ChasseHome.jsx',
  'src/WorldMapView.jsx',
  'src/world/AroundMeController.jsx',
  'src/PremiumModal.jsx',
  'src/Sargasses_PROD.jsx',
  'src/BeachSheet.jsx',
  'src/WeekHub.jsx',
  'src/HomeHeroV2.jsx',
  'src/WorldMapView.css',
  'src/lib/format-freshness.mjs',
  'src/main.jsx',
  'scripts/paywall-audit-shots.mjs',
  'scripts/paywall-rollback-check.mjs',
  'tests/unit/user-journey-stale-selector-contract.test.cjs',
  'tests/unit/user-journey-report.test.cjs',
  'tests/unit/b2b-hotel-form-contract.test.cjs',
  'tests/unit/bug-2026-015-offer-decoupling.test.cjs',
  'tests/unit/paywall-pass-storefront-v2.test.cjs',
])

// Prefixes publies : tout ce qui alimente l'artefact Pages servi (bundle, assets
// statiques, pages regionales) ou son outillage de construction / verification.
// Un fichier inconnu hors de ces prefixes reste REFUSE (refus explicite, jamais
// un skip silencieux) : l'ajout se fait alors en une ligne, une fois pour toutes.
const PUBLISHABLE_SCOPE_PREFIXES = Object.freeze([
  'src/', // sources du bundle servi
  'tests/', // jamais publies, jamais bloquants
  'regions/', // configuration des 6 regions (artefact regional)
  'design/', // ressources de design servies
  'public/', // assets statiques + pages B2B/hotels servies (hors `public/api/`)
  'scripts/', // outillage de build / verification (jamais publie lui-meme)
  'index.html',
  'vite.config.js',
  'vite.metafile-tmp.config.mjs',
  'package.json',
  'package-lock.json',
])

function isDocOnly(file) {
  if (DOC_ONLY_EXACT.includes(file)) return true
  return DOC_ONLY_PREFIXES.some((prefix) => file.startsWith(prefix))
}

function isForbidden(file) {
  return FORBIDDEN_SCOPE_PREFIXES.some((prefix) => file.startsWith(prefix))
}

function isPublishable(file) {
  return ALLOWED_PAGES_ONLY_PATHS.includes(file)
    || PUBLISHABLE_SCOPE_PREFIXES.some((prefix) => file.startsWith(prefix))
}

function validateChangedFiles(files) {
  const normalized = (files || []).map((file) => String(file).replace(/\\/g, '/')).filter(Boolean)
  const forbidden = normalized.filter(isForbidden)
  // Une entree explicitement publie (ex. `.ai/release-pages-code-only.json`)
  // n'est PAS blanchie par le filtre doc-only : celui-ci ne s'applique qu'aux
  // fichiers qui ne sont pas dans le perimetre de publication.
  const docOnly = forbidden.length === 0
    ? normalized.filter((file) => isDocOnly(file) && !isPublishable(file))
    : []
  const rejected = normalized.filter((file) => !isForbidden(file) && !isDocOnly(file) && !isPublishable(file))
  // `files` = perimetre effectif de la release : les fichiers publies.
  const code = normalized.filter((file) => !isForbidden(file) && isPublishable(file))
  return { ok: forbidden.length === 0 && rejected.length === 0 && code.length > 0, files: code, rejected, docOnly, forbidden }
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
    if (result.forbidden.length > 0) {
      console.error('Refusing Pages-only release: money-path / Worker / pipeline files touched:', result.forbidden.join(', '))
      process.exit(1)
    }
    if (!result.ok) {
      console.error('Refusing Pages-only release: changed files outside the Pages scope:', result.rejected.join(', ') || '(empty diff)')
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

module.exports = {
  ALLOWED_PAGES_ONLY_PATHS,
  PUBLISHABLE_SCOPE_PREFIXES,
  FORBIDDEN_SCOPE_PREFIXES,
  DOC_ONLY_PREFIXES,
  DOC_ONLY_EXACT,
  validateChangedFiles,
  readChangedFiles,
}