// tests/unit/mollie-live-regions.test.cjs
// Garde-fou go-live : les 6 domaines lancés doivent avoir une caisse Mollie
// active côté front. MQ/GP (EUR, pas IS_NEW_REGION) sont live par défaut ;
// les régions USD lancées doivent être dans MOLLIE_LIVE_USD, sinon
// PAY_CAPTURE_ONLY leur donne 7 jours de premium gratuits (cas Tulum,
// diagnostic 2026-12-18). Barbados non lancé doit rester en capture.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../src/Sargasses_PROD.jsx'), 'utf8');
let n = 0;
const check = (cond, msg) => { n++; assert.ok(cond, msg); };

const m = src.match(/const MOLLIE_LIVE_USD=new Set\(\[([^\]]*)\]\)/);
check(m, 'MOLLIE_LIVE_USD defini');
const live = new Set([...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]));

for (const region of ['florida', 'puntacana', 'rivieramaya', 'tulum']) {
  check(live.has(region), `region USD lancee en caisse live : ${region}`);
}
check(!live.has('barbados'), 'barbados non lance reste en capture');
check(/IS_NEW_REGION&&!MOLLIE_LIVE_USD\.has\(REGION\.id\)/.test(src),
  'PAY_CAPTURE_ONLY derive toujours de MOLLIE_LIVE_USD');

console.log(`MOLLIE_LIVE_REGIONS_TESTS PASS (${n} assertions)`);
