'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/pages-code-only-release.yml'), 'utf8')
const production = fs.readFileSync(path.join(ROOT, '.github/workflows/cloudflare-production.yml'), 'utf8')
const payloadScript = fs.readFileSync(path.join(ROOT, 'scripts/automation/prepare-pages-code-only-payload.cjs'), 'utf8')
const rollbackScript = fs.readFileSync(path.join(ROOT, 'scripts/automation/pages-code-only-rollback.cjs'), 'utf8')

assert.match(workflow, /workflow_dispatch:[\s\S]*confirm_production/)
// ─────────────────────────────────────────────────────────────────────────────
// FACTORY V3 (2026-12-03) : VOIE DE LIVRAISON UNIQUE VERS LES SIX DOMAINES.
//
// Ce workflow ne se declenche PLUS sur `push` vers `main`. `cloudflare-production.yml`
// est la SEULE voie automatique (certification-gate + mollie-live-gate + Worker +
// Pages + verify-fleet). Avant, les DEUX publiaient les memes six projets
// Cloudflare Pages (`pages deploy --branch=main`) depuis des portes differentes :
// 5 echecs consecutifs du gate (dont run 46986091048, code + test neuf refuse)
// et un risque de publication concurrente de deux SHA divergents.
// Verrou : pas de declenchement automatique = pas de publication concurrente.
// ─────────────────────────────────────────────────────────────────────────────
assert.doesNotMatch(workflow, /^\s*push:/m,
  'Pages-only release must not auto-deploy on push (single canonical pipeline)')
assert.doesNotMatch(workflow, /github\.event_name == 'push'/,
  'no push branch remains in the Pages-only release')
assert.match(workflow, /workflow_dispatch:/)
assert.match(workflow, /inputs\.confirm_production == true/)
assert.match(workflow, /verify-pages-code-only-change\.cjs/)
// La porte de perimetre reste fail-closed quand un SHA de comparaison est fourni.
assert.match(workflow, /inputs\.before_sha != ''/)
assert.match(workflow, /PAGES_CODE_ONLY_BEFORE: \$\{\{ inputs\.before_sha \}\}/)
assert.match(workflow, /PAGES_CODE_ONLY_AFTER: \$\{\{ github\.sha \}\}/)
// La voie canonique, elle, se declenche bien sur push vers main et publie les Pages.
assert.match(production, /^ {2}push:/m)
assert.match(production, /branches:\s*\n\s*- main/)
assert.match(production, /pages deploy \$\{\{ steps\.prep\.outputs\.dir \}\}/)
// Les six projets Cloudflare Pages sont publies par la voie canonique
// via le job resolve-regions qui construit la matrice dynamiquement.
const rs = production.indexOf('\n  resolve-regions:');
const rb = production.indexOf('\n  build:', rs);
const resolve = production.slice(rs, rb);
assert.ok(rs >= 0 && rb > rs, 'resolve-regions section found before build');
assert.ok(resolve.includes('mq,gp,florida,puntacana,rivieramaya,tulum'), 'resolve-regions defaults to all six regions');
assert.ok(resolve.includes('PROJECT="sargagame"'), 'resolve-regions maps mq to sargagame project');
assert.ok(resolve.includes('PROJECT="sargagame-$REG"'), 'resolve-regions maps other regions to sargagame-<region> projects');
assert.ok(production.includes('--project-name=${{ matrix.project }}'), 'deploy-pages uses matrix.project for project name');
// La meme surface doit etre dans l'allowlist du verificateur de perimetre,
// sinon une release declenchee par ces fichiers serait refusee par
// verify-pages-code-only-change.cjs (refus de release, pas un bug silencieux).
const {
  ALLOWED_PAGES_ONLY_PATHS,
} = require('../../scripts/automation/verify-pages-code-only-change.cjs')
const conversionSurfaces = [
  "src/WorldMapView.jsx",
  "src/world/AroundMeController.jsx",
  "src/PremiumModal.jsx",
  "src/Sargasses_PROD.jsx",
  "src/BeachSheet.jsx",
  "src/WeekHub.jsx",
  "src/HomeHeroV2.jsx",
  "src/main.jsx",
]
for (const p of conversionSurfaces) {
  assert.ok(ALLOWED_PAGES_ONLY_PATHS.includes(p), "Pages-only verify allowlist must include " + p)
}
// Non-regression (2026-11-28) : PR #1536 (paywall PassStorefront V2) posait le
// snapshot `window.__SG_INITIAL_QS` dans `src/main.jsx` — le point d'entree du
// bundle servi. Le push sur `main` a bien DECLENCHE la release (via
// `src/PremiumModal.jsx`) mais le gate l'a REFUSEE (run 46202713137, job gate :
// « changed files outside the allowlist: ... src/main.jsx,
// tests/unit/paywall-pass-storefront-v2.test.cjs, scripts/paywall-*.mjs »).
// Sans ces entrees, tout correctif touchant l'entree ou son outillage de
// verification reste sur `main` sans jamais sortir sur les six domaines.
const paywallV2Paths = [
  'src/main.jsx',
  'scripts/paywall-audit-shots.mjs',
  'scripts/paywall-rollback-check.mjs',
  'tests/unit/paywall-pass-storefront-v2.test.cjs',
]
for (const p of paywallV2Paths) {
  assert.ok(ALLOWED_PAGES_ONLY_PATHS.includes(p),
    "Pages-only verify allowlist must include " + p + " (sinon la release est refusee)")
}
// Le point d'entree du bundle doit etre accepte par la porte de perimetre.
assert.ok(ALLOWED_PAGES_ONLY_PATHS.includes('src/main.jsx'),
  "Pages-only scope guard must accept src/main.jsx (bundle entry — a rollback fix there must reach production)")
// Le garde-fou de perimetre reste ferme sur le chemin de l'argent.
assert.equal(ALLOWED_PAGES_ONLY_PATHS.includes('public/api/mollie.php'), false,
  'payment surface must never be Pages-only publishable')
assert.equal(ALLOWED_PAGES_ONLY_PATHS.includes('workers/sg-payments/index.js'), false,
  'payment worker must never be Pages-only publishable')
assert.match(workflow, /CLOUDFLARE_DEPLOY_ENABLED == 'true'/)
assert.match(workflow, /prepare-pages-code-only-payload\.cjs/)
assert.match(workflow, /pages deploy/)
assert.match(workflow, /check-bundle-budget\.cjs/)
assert.match(workflow, /include-hidden-files: true/)
assert.match(workflow, /needs: \[prepare, capture-rollback\]/)
assert.doesNotMatch(workflow, /wrangler(?:@latest)? deploy|secret put|MOLLIE_API_KEY|SUPABASE_SERVICE_KEY|MOLLIE_WEBHOOK_SECRET/,
  'Pages-only workflow must never deploy a Worker or configure payment secrets')
assert.match(workflow, /user-journey-audit\.cjs/)
assert.match(workflow, /summary\.blocking>0/)
assert.match(workflow, /pages-code-only-rollback\.cjs capture/)
assert.match(workflow, /pages-code-only-rollback\.cjs rollback/)

// ── Non-regression : le gate doit BUILDER avant de tester ───────────────────
// `tests/sitemap-guard-beach-pages.test.cjs` lit l'artefact `dist/` produit par
// Vite. Sans `npm run build` avant `npm test`, le gate echoue et la release
// code-only des six domaines ne peut pas partir (run 42215481383, job `gate`,
// step "Unit and contract tests" -> exit 1).
const gateJob = (() => {
  const lines = workflow.split(/\r?\n/)
  const start = lines.findIndex((l) => /^ {2}gate:\s*$/.test(l))
  assert.ok(start >= 0, 'pages-code-only-release.yml must declare a `gate` job')
  const rest = lines.slice(start + 1)
  const endRel = rest.findIndex((l) => /^ {2}\S/.test(l))
  return (endRel === -1 ? rest : rest.slice(0, endRel)).join('\n')
})()
const gateLines = gateJob.split(/\r?\n/)
const buildStep = gateLines.findIndex((l) => /run:\s*npm run build\b/.test(l))
const testStep = gateLines.findIndex((l) => /run:\s*npm test\b/.test(l))
assert.ok(testStep >= 0, 'gate job must run `npm test`')
assert.ok(buildStep >= 0,
  'gate job must run `npm run build` before the test suite (the sitemap guard reads the Vite artifact `dist/`)')
assert.ok(buildStep < testStep, 'gate job must run `npm run build` BEFORE `npm test`')

// ── Non-regression : la release Pages ne doit pas redeployer le Worker ──────
// Un push sur `main` qui touche l'outillage de release Pages ne doit pas
// declencher cloudflare-production.yml : sa certification-gate finit par
// executer "Deploy Worker" + "Configure Worker secrets", hors perimetre d'une
// release code-only Pages (aucun Worker, aucun secret, aucun paiement).
const productionPathsIgnore = (() => {
  const lines = production.split(/\r?\n/)
  const start = lines.findIndex((l) => /^\s*paths-ignore:\s*$/.test(l))
  if (start < 0) return []
  const keyIndent = lines[start].match(/^\s*/)[0].length
  const itemIndent = keyIndent + 2
  const out = []
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line.trim()) continue
    const indent = line.match(/^\s*/)[0].length
    if (indent < itemIndent) break
    const text = line.trim()
    if (text.startsWith('#')) continue
    const m = text.match(/^-\s*(.+)$/)
    if (!m) break
    out.push(m[1].trim().replace(/^['"]|['"]$/g, ''))
  }
  return out
})()
assert.ok(
  productionPathsIgnore.includes('.github/workflows/pages-code-only-release.yml'),
  'cloudflare-production.yml must ignore pushes touching the Pages release workflow (a release-tooling change must not redeploy the Worker)'
)
assert.ok(
  productionPathsIgnore.includes('tests/unit/pages-code-only-workflow.test.cjs'),
  'cloudflare-production.yml must ignore pushes touching this guard (a guard-only change must not redeploy the Worker)'
)

assert.ok(production.includes('TRIGGER_EVENT: ${{ github.event.workflow_run.event }}'),
  'workflow_run must inspect the originating Daily Copernicus event')
assert.ok(production.includes('if [ "$TRIGGER_EVENT" = "schedule" ] || [ "$TRIGGER_EVENT" = "workflow_dispatch" ]; then'),
  'only scheduled or manually dispatched Daily Copernicus runs may unlock production')

for (const p of ["scripts/lib/hotel-landing-fr.cjs","scripts/lib/region-seo-pages.cjs","scripts/automation/prepare-pages-code-only-payload.cjs","src/ChasseHome.jsx","src/world/AroundMeController.jsx","src/lib/format-freshness.mjs","tests/unit/b2b-hotel-form-contract.test.cjs","tests/unit/bug-2026-015-offer-decoupling.test.cjs"]) {
  assert.ok(productionPathsIgnore.includes(p), "full Worker production workflow must ignore Pages-only path " + p)
}
assert.match(payloadScript, /refreshSatellitePayload/)
assert.match(payloadScript, /METADATA_FIELDS = new Set\(\['dataAgeMinutes', 'stale'\]\)/)
assert.match(payloadScript, /nonMetadataFieldsPreserved: true/)
assert.doesNotMatch(payloadScript, /payload\.updatedAt\s*=/,
  'publication timestamp must not be rewritten as observation time')

assert.match(rollbackScript, /environment === 'production'/)
assert.match(rollbackScript, /metadata\?\.branch === 'main'/)
assert.match(rollbackScript, /deployments\/.*\/rollback/)
assert.equal((rollbackScript.match(/'sargagame(?:-[a-z]+)?'/g) || []).length >= 6, true,
  'rollback snapshot must cover all six production Pages projects')

// The existing full-data/Worker production path remains strict and unchanged.
assert.match(production, /Pre-deploy satellite freshness gate \(all six regions\)/)
assert.match(production, /Recheck satellite freshness immediately before Worker deploy/)
assert.match(production, /Recheck satellite freshness immediately before Pages deploy/)
assert.match(production, /mollie-live-gate:/)

console.log('PASS: Pages-only release is isolated, metadata-only, gated, and rollback-capable')
