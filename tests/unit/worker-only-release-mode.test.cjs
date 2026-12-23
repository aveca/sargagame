#!/usr/bin/env node
'use strict'
// Garde livraison Worker-only (2026-12-23, Sargasses #1250) :
//  - `worker_only` est un input workflow_dispatch booleen, defaut false ;
//  - seul `deploy-pages` est ecarte quand il vaut true : le job `deploy`
//    (Worker) garde toute sa preparation d'assets, sa garde de fraicheur et
//    sa verification d'empreinte, sinon des fichiers disparaitraient du
//    manifest d'assets (api/mollie-config.php) ;
//  - aucun nouveau workflow : une seule architecture de livraison.
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
// Fins de ligne normalisees : git convertit en CRLF sous Windows.
const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/cloudflare-production.yml'), 'utf8').replace(/\r\n/g, '\n')
const workflows = fs.readdirSync(path.join(ROOT, '.github/workflows'))

let failures = 0
const check = (ok, label) => {
  if (ok) console.log(`  ok   ${label}`)
  else { failures += 1; console.error(`  FAIL ${label}`) }
}

console.log('Mode de livraison Worker-only')

check(/worker_only:\n\s+description: [^\n]+\n\s+required: false\n\s+type: boolean\n\s+default: false/.test(wf),
  'input worker_only booleen, defaut false')
check(/deploy-pages:\n(?:.*\n)*?\s+if: [^\n]*github\.event\.inputs\.worker_only != 'true'/.test(wf),
  'deploy-pages ecarte quand worker_only=true')
check(/deploy:\n(?:.*\n)*?\s+- name: Deploy Worker/.test(wf),
  'le job deploy (Worker) reste present')
check(wf.includes('Recheck satellite freshness immediately before Worker deploy'),
  'la garde de fraicheur pre-deploy du Worker reste')
check(wf.includes('write-mollie-config.cjs'),
  'la generation mollie-config reste dans le chemin Worker (assets complets)')
check(wf.includes('Verify deploy fingerprint'),
  'la verification d\'empreinte post-deploy du Worker reste')
check(!workflows.includes('worker-only-release.yml'),
  'aucun workflow parallele ajoute (une seule architecture)')
check(!/worker_only/.test(fs.readFileSync(path.join(ROOT, '.github/workflows/sg-payments.yml'), 'utf8')),
  'sg-payments.yml intouche')

console.log(failures ? `WORKER-ONLY RELEASE: ${failures} ECHEC(S)` : 'WORKER-ONLY RELEASE: OK')
process.exit(failures ? 1 : 0)
