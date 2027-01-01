#!/usr/bin/env node
'use strict'

/**
 * social-reservoir-pr-path.test.cjs — verrou issue #2253.
 *
 * Le run 53033614012 a échoué deux fois :
 *  1. upload Release 422 « file_count limited to 1000 assets per release »
 *     (tag unique `social-reservoir` accumulant ~6 assets/jour) ;
 *  2. push direct sur main protégée rejeté GH006 (checks requis).
 *
 * Invariants verrouillés :
 *  A. Tag de release DATÉ par jour (`social-reservoir-${today}`), jamais le
 *     tag unique historique.
 *  B. Échec d'upload/create Release = exit(1) AVANT indexation (on n'indexe
 *     jamais en « staged » un asset absent de la Release).
 *  C. Le workflow publie l'index via branche `reservoir/<jour>` + PR ;
 *     aucun `git push` direct vers main ne subsiste.
 *  D. Aucun auto-merge n'est armé dans le workflow (merge manuel).
 *  E. Le workflow accorde `pull-requests: write` (sinon gh pr create échoue
 *     « Resource not accessible by integration » — run 53178269525) et
 *     réaligne la branche du jour via fetch + --force-with-lease (rejeu même jour).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const REPO = path.resolve(__dirname, '..', '..')
const script = fs.readFileSync(path.join(REPO, 'scripts/automation/build-social-reservoir.cjs'), 'utf8')
const workflow = fs.readFileSync(path.join(REPO, '.github/workflows/daily-social-reservoir.yml'), 'utf8')

let checks = 0
function ok(cond, msg) { checks++; assert.ok(cond, msg) }

// A. Tag daté
ok(/const TAG = `social-reservoir-\$\{today\}`;/.test(script), 'TAG doit être daté par jour')
ok(!/const TAG = 'social-reservoir';/.test(script), 'ancien tag unique interdit')

// B. Échec bruyant avant indexation : les deux process.exit(1) précèdent l'écriture outbox
const exitIdx = script.indexOf("process.exit(1)")
const writeIdx = script.indexOf("fs.writeFileSync(OUTBOX")
ok(exitIdx > 0 && writeIdx > exitIdx, 'exit(1) upload doit précéder l\'écriture outbox')
ok((script.match(/process\.exit\(1\)/g) || []).length >= 2, 'create ET upload en échec bruyant')

// C. Publication via branche + PR, pas de push direct main
ok(/BRANCH="reservoir\/\$\{DAY\}"/.test(workflow), 'branche reservoir/<jour> attendue')
ok(/gh pr create/.test(workflow), 'PR attendue')
ok(!/git push \|\|/.test(workflow), 'ancien pattern push direct interdit')
ok(!/git push origin main/.test(workflow) && !/git push \n/.test(workflow + '\n'), 'aucun push direct main')

// D. Pas d'auto-merge armé
ok(!/gh pr merge/.test(workflow) && !/--auto\b/.test(workflow), 'aucun auto-merge dans le workflow')

// E. Permission PR + réalignement idempotent de la branche du jour
ok(/^\s*pull-requests:\s*write\s*$/m.test(workflow), 'pull-requests: write requis pour gh pr create')
ok(/git fetch origin "\$\{BRANCH\}"/.test(workflow) && /--force-with-lease/.test(workflow), 'fetch + force-with-lease attendus')

console.log(`social-reservoir-pr-path: ${checks}/${checks} invariants OK`)
