// Mutation-test du verrou SARG-CONV-CHECKOUT-20261215-01 :
// retire le bloc de recap valeur, verifie que le test ECHOUE, restaure, reverifie.
// Ne commite rien : la source est restauree a l'identique en fin de script.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const FILE = path.join(ROOT, 'src', 'PremiumModal.jsx');
const TEST = path.join(ROOT, 'tests', 'unit', 'paywall-paystep-value-recap.test.cjs');
const backup = fs.readFileSync(FILE, 'utf8');

const runTest = () => {
  try {
    execFileSync(process.execPath, [TEST], { cwd: ROOT, stdio: 'pipe' });
    return { ok: true, out: '' };
  } catch (e) {
    return { ok: false, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

const before = runTest();
if (!before.ok) { console.error('MUTATION ABORT: le test doit passer AVANT mutation'); process.exit(1); }

const start = backup.indexOf('{PAY_VALUE_RECAP&&');
const end = backup.indexOf('{/* SARG-PAYWALL-PAYMENT-PROMISE-HONESTY', start);
if (start < 0 || end < 0) { console.error('MUTATION ABORT: bloc introuvable'); process.exit(1); }
fs.writeFileSync(FILE, backup.slice(0, start) + backup.slice(end));

const mutated = runTest();
fs.writeFileSync(FILE, backup);
const after = runTest();

const restored = fs.readFileSync(FILE, 'utf8') === backup;
console.log(JSON.stringify({
  testBeforeMutation: before.ok,
  testAfterRemovingBlock: mutated.ok,
  mutationCaught: !mutated.ok,
  firstFailure: (mutated.out.match(/AssertionError[^\n]*/) || [''])[0].slice(0, 160),
  sourceRestored: restored,
  testAfterRestore: after.ok,
}, null, 2));
process.exit(mutated.ok || !after.ok || !restored ? 1 : 0);
