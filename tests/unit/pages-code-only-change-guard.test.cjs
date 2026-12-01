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

console.log('PASS: agent memory (.ai/**) is bundle-neutral; UI changes plus handoff are releasable')
