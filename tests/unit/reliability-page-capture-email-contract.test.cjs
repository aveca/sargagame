#!/usr/bin/env node
'use strict';

/**
 * sg_email is a shared string contract: every writer stores the bare address,
 * every reader (paywall prefill, account sheet, restore) uses it verbatim.
 * The /fiabilite/ capture used to store JSON.stringify(email) -> a quoted
 * value that poisoned the /premium/ checkout prefill. This test runs the real
 * capture handler and locks the contract repo-wide.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..');
const srcPath = path.join(root, 'scripts', 'lib', 'reliability-page.cjs');
const src = fs.readFileSync(srcPath, 'utf8');

// ── 1. Behaviour: run the real capture submit handler with DOM stubs ────────
const marker = 'var capForm = document.getElementById("cap-form");';
const start = src.indexOf(marker);
assert.ok(start >= 0, 'capture handler must exist in reliability-page.cjs');
const end = src.indexOf('})();', start);
assert.ok(end > start, 'capture handler boundaries must be found');
const captureCode = src.slice(start, end);

let onSubmit = null;
const elements = {
  'cap-form': { addEventListener: (ev, fn) => { if (ev === 'submit') onSubmit = fn; } },
  'cap-email': { value: '  QA.Cycle48@Example.com  ' },
  'cap-inputs': { style: {} },
  'cap-success': { style: {} },
};
const storage = {};
const context = {
  document: { getElementById: (id) => elements[id] || null },
  localStorage: {
    setItem: (k, v) => { storage[k] = String(v); },
    getItem: (k) => (k in storage ? storage[k] : null),
  },
  track: () => {},
  VARIANT: 'v2',
  fetch: () => ({ catch: () => {} }),
  navigator: {},
  JSON,
  Date,
};
vm.runInNewContext(captureCode, context);
assert.equal(typeof onSubmit, 'function', 'submit handler must be wired');

onSubmit({ preventDefault: () => {} });

assert.equal(storage.sg_email, 'QA.Cycle48@Example.com', 'sg_email must hold the bare trimmed address, never a JSON/quoted value');
assert.equal(storage.sg_email_prompt, 'true', 'capture must still mark the email prompt as done');
assert.equal(elements['cap-success'].style.display, 'block', 'success state must still be shown');
assert.equal(elements['cap-inputs'].style.display, 'none', 'inputs must still be hidden after submit');

// ── 2. Contract: no writer may wrap sg_email in JSON.stringify ──────────────
const SKIP = new Set(['node_modules', 'dist', '.git', 'martinique-ftp', 'guadeloupe-ftp', 'artifacts']);
const EXTS = new Set(['.js', '.jsx', '.cjs', '.mjs', '.html', '.php']);
const offenders = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (SKIP.has(e.name)) continue;
      walk(path.join(dir, e.name));
    } else if (EXTS.has(path.extname(e.name))) {
      const p = path.join(dir, e.name);
      const text = fs.readFileSync(p, 'utf8');
      if (/setItem\(\s*["']sg_email["']\s*,\s*JSON\.stringify/.test(text)) {
        offenders.push(path.relative(root, p));
      }
    }
  }
})(root);
assert.deepEqual(offenders, [], 'sg_email must never be stored JSON-encoded (readers expect the bare address)');

console.log('RELIABILITY_CAPTURE_EMAIL_CONTRACT_TESTS PASS (behaviour + repo-wide storage contract)');
