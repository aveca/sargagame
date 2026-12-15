'use strict'
// SARG-1117 — captage post-dépôt nocturne. Le grid labellé J-1 12:00Z est
// déposé par AOML peu après 00:00Z (mesuré capté au run de 00:50Z le
// 2026-12-08) : à 01:05 son âge est ~785 min < SLA 900 — la fenêtre fraîche
// réelle du jour. Le run de 00:20 (fetch ~00:21-25) peut manquer le dépôt ;
// 01:05 le capte. Sans nouveau grid, verify-ftp-ready refuse : no-op
// fail-closed, aucun assouplissement du gate.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const wf = fs.readFileSync(path.join(__dirname, '../../.github/workflows/data-refresh.yml'), 'utf8')

assert.ok(wf.includes("- cron: '20 0,6,12,18 * * *'"), 'crons historiques data-refresh conservés')
assert.ok(wf.includes("- cron: '5 1 * * *'"), 'captage post-dépôt 01:05Z présent')
assert.ok(wf.includes('verify-ftp-ready'), 'gate verify-ftp-ready toujours en place (fail-closed)')
assert.match(wf, /BLOCKED_STALE_SOURCE/, 'refus sans nouveau grid documenté dans le workflow')

console.log('DATA_REFRESH_CAPTAGE_CRON PASS (4 assertions)')
