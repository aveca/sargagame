'use strict'
// Garde anti-récurrence (#1143) : chaque chemin `node scripts/...cjs`
// référencé par un workflow doit exister dans le dépôt. Le cron quotidien
// appelait scripts/automation/ux-daily.cjs (inexistant) avec
// continue-on-error : le tracking UX journalier a silencieusement cessé
// de tourner (données gelées depuis 2026-08-05) sans aucun signal rouge.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const DIR = path.join(ROOT, '.github/workflows')
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.yml') || f.endsWith('.yaml'))
assert.ok(files.length >= 20, `workflows scannés insuffisants (${files.length})`)

const missing = []
let refs = 0
for (const f of files) {
  const text = fs.readFileSync(path.join(DIR, f), 'utf8')
  const paths = new Set([...text.matchAll(/node\s+(scripts\/[\w./-]+\.cjs)/g)].map(m => m[1]))
  for (const p of paths) {
    refs++
    if (!fs.existsSync(path.join(ROOT, p))) missing.push(`${f} -> ${p}`)
  }
}

assert.ok(refs >= 100, `références node scripts/* scannées insuffisantes (${refs})`)
assert.deepEqual(missing, [], 'chemins de scripts référencés par les workflows mais absents du dépôt:\n' + missing.join('\n'))

console.log(`WORKFLOW_SCRIPT_PATHS PASS (${refs} références vérifiées, ${files.length} workflows)`)
