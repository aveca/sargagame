'use strict'

const assert = require('node:assert/strict')
const { ALLOWED_PAGES_ONLY_PATHS, validateChangedFiles } = require('../../scripts/automation/verify-pages-code-only-change.cjs')

assert.equal(validateChangedFiles(['.ai/release-pages-code-only.json']).ok, true)
assert.equal(validateChangedFiles([
  'scripts/lib/hotel-landing-fr.cjs',
  'scripts/lib/region-seo-pages.cjs',
  'tests/unit/b2b-hotel-form-contract.test.cjs',
]).ok, true)
assert.equal(validateChangedFiles([]).ok, false)
assert.equal(validateChangedFiles(['workers/sargagame/index.js']).ok, false)
assert.equal(validateChangedFiles(['workers/sg-payments/index.js']).ok, false)
assert.equal(validateChangedFiles(['wrangler.template.jsonc']).ok, false)
assert.equal(validateChangedFiles(['.github/workflows/cloudflare-production.yml']).ok, false)
assert.equal(validateChangedFiles([
  '.ai/release-pages-code-only.json',
  'workers/sg-payments/index.js',
]).ok, false)
assert.ok(ALLOWED_PAGES_ONLY_PATHS.includes('src/ChasseHome.jsx'))
assert.ok(ALLOWED_PAGES_ONLY_PATHS.includes('src/HomeHeroV2.jsx'))

// ── Non-regression (2026-11-28, run 46198496828) : la memoire agent est
// NEUTRE pour la release bundle. La PR #1531 (UI a11y) etait refusee par le
// gate « changed files outside the allowlist: .ai/changelog.md,
// .ai/current_state.md, .ai/tasks.md » alors que son code UI etait
// parfaitement autorise : le correctif UI restait sur `main` sans jamais
// sortir sur les six domaines. Meme doctrine que `cloudflare-production.yml`
// (paths-ignore `.ai/**`) : un handoff ne rebuild rien, mais il ne doit
// JAMAIS bloquer une release de code.
// Contre-epreuve : sur l'ancien verificateur, le premier cas echouait (ok=false).
const uiPlusMemory = validateChangedFiles([
  'src/PremiumModal.jsx',
  '.ai/current_state.md',
  '.ai/changelog.md',
  '.ai/tasks.md',
])
assert.equal(uiPlusMemory.ok, true, 'a UI change plus agent memory must be authorized')
assert.equal(uiPlusMemory.rejected.length, 0)
assert.deepEqual(uiPlusMemory.docOnly.sort(), ['.ai/changelog.md', '.ai/current_state.md', '.ai/tasks.md'])
assert.deepEqual(uiPlusMemory.files, ['src/PremiumModal.jsx'])
assert.equal(validateChangedFiles(['src/HomeHeroV2.jsx']).ok, true)
// Un push 100% memoire ne rebuild rien (le push trigger ne le declenche pas non
// plus) : ok=false, sans rejetter pour autant.
assert.equal(validateChangedFiles(['.ai/current_state.md']).ok, false)
// Mais la memo NE blanchit PAS un fichier interdit : Worker + memoire = refus.
assert.equal(validateChangedFiles([
  '.ai/changelog.md',
  'workers/sg-payments/index.js',
]).ok, false)
// L'entree `.ai/` explicitement allowlistee reste pertinente.
assert.equal(validateChangedFiles(['.ai/release-pages-code-only.json']).ok, true)

// ─────────────────────────────────────────────────────────────────────────────
// Non-regression FACTORY V3 (2026-12-03) : la classe de bug « correctif merge
// jamais deploye » par la release Pages. L'ancien verificateur enumeraient les
// fichiers autorises un par un : chaque NOUVEAU fichier accompagnant un correctif
// faisait refuser la release entiere, et un fichier hors `paths:` ne la
// declenchait meme pas (skip silencieux). Cas reels, tous reproduits ici :
//   - run 46986091048 : code + test neuf + memoire -> refus
//   - run 46202713137 : entree du bundle + son test + scripts -> refus
//   - run 46198496828 : UI + memoire -> refus
//   - PR #1611 : page B2B `public/pro/**` -> hors perimetre, aucun declenchement
// Le perimetre remplace desormais l'enumeration : tout le front est publiable,
// seuls le Worker, le chemin de l'argent et les pipelines sont interdits.
// Contre-epreuve : sur l'ancien verificateur, les trois premiers cas echouaient.
// ─────────────────────────────────────────────────────────────────────────────
const {
  PUBLISHABLE_SCOPE_PREFIXES,
  FORBIDDEN_SCOPE_PREFIXES,
} = require('../../scripts/automation/verify-pages-code-only-change.cjs')

const realBlockedPushes = [
  ['run 46986091048 (code + test neuf + memoire)', [
    'tests/unit/paywall-stale-answer.test.cjs',
    'src/PremiumModal.jsx',
    '.ai/current_state.md',
  ]],
  ['run 46202713137 (entree bundle + test + outillage)', [
    'src/main.jsx',
    'tests/unit/paywall-pass-storefront-v2.test.cjs',
    'scripts/paywall-audit-shots.mjs',
  ]],
  ['run 46198496828 (UI + memoire agent)', [
    'src/PremiumModal.jsx',
    '.ai/current_state.md',
    '.ai/changelog.md',
    '.ai/tasks.md',
  ]],
  ['PR #1611 (page B2B servie + test + memoire)', [
    'public/pro/hotels/index.html',
    'public/pro/en/hotels/index.html',
    'tests/unit/b2b-hotels-cta-magnet.test.cjs',
    '.ai/changelog.md',
  ]],
]
for (const [label, files] of realBlockedPushes) {
  const r = validateChangedFiles(files)
  assert.equal(r.ok, true, 'a real push that used to be refused/skipped must now be releasable: ' + label)
  assert.equal(r.rejected.length, 0, label)
  assert.equal(r.forbidden.length, 0, label)
  assert.ok(r.files.length > 0, label + ' must publish at least one file')
  assert.deepEqual(r.docOnly.filter((f) => f.startsWith('.ai/')).sort(), files.filter((f) => f.startsWith('.ai/')).sort(), label)
}

// Une page B2B servie est publiable seule (elle entre dans l'artefact Pages).
assert.equal(validateChangedFiles(['public/pro/hotels/index.html']).ok, true)
// Un test neuf accompagne systematiquement un correctif : il ne doit JAMAIS bloquer.
assert.equal(validateChangedFiles(['tests/unit/mon-nouveau.test.cjs']).ok, true)
// La documentation n'est pas dans le bundle et ne doit pas bloquer une release.
assert.equal(validateChangedFiles(['docs/mission-registry/x.md', 'src/WorldMapView.jsx']).ok, true)
assert.equal(validateChangedFiles(['AGENTS.md', 'src/WorldMapView.jsx']).ok, true)

// Invariant de securite : le chemin de l'argent et les workflows restent interdits.
assert.equal(validateChangedFiles(['src/PremiumModal.jsx', 'workers/sg-payments/index.js']).ok, false)
assert.equal(validateChangedFiles(['src/PremiumModal.jsx', 'public/api/mollie.php']).ok, false)
assert.equal(validateChangedFiles(['src/PremiumModal.jsx', '.github/workflows/cloudflare-production.yml']).ok, false)
assert.equal(validateChangedFiles(['wrangler.jsonc']).ok, false)
assert.equal(validateChangedFiles(['wrangler.template.jsonc']).ok, false)
// Le prefixe interdit gagne meme sous un prefixe publie (`public/api/**`).
assert.equal(FORBIDDEN_SCOPE_PREFIXES.includes('public/api/'), true)
assert.equal(PUBLISHABLE_SCOPE_PREFIXES.includes('public/'), true)
// Le front est dans le perimetre, les endpoints servis ne le sont pas.
assert.equal(PUBLISHABLE_SCOPE_PREFIXES.includes('src/'), true)
assert.equal(FORBIDDEN_SCOPE_PREFIXES.includes('workers/'), true)
// Aucun prefixe interdit ne doit etre publie (contradiction de configuration).
for (const p of FORBIDDEN_SCOPE_PREFIXES) {
  assert.equal(PUBLISHABLE_SCOPE_PREFIXES.includes(p), false, 'forbidden prefix must not be publishable: ' + p)
}

console.log('PASS: Factory V3 — Pages scope (not enumeration): real blocked pushes now release, money path still forbidden')
