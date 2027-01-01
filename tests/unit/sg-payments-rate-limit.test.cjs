'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('workers/sg-payments/index.js', 'utf8');
const start = source.indexOf('var RATE_LIMIT_CACHE =');
const end = source.indexOf('function normalizeMollieSignature', start);
assert.ok(start >= 0 && end > start, 'rate-limit implementation anchors exist');
const rateLimitSource = source.slice(start, end);

function loadRateLimit({ failGet = false, failPut = false } = {}) {
  const calls = { get: 0, put: 0 };
  const store = new Map();
  const env = {
    TRANSIENTS: {
      async get(key) {
        calls.get++;
        if (failGet) throw new Error('simulated KV read failure');
        return store.has(key) ? store.get(key) : null;
      },
      async put(key, value) {
        calls.put++;
        if (failPut) throw new Error('simulated KV write failure');
        store.set(key, value);
      },
    },
  };
  const context = {
    Map,
    Date,
    Number,
    Math,
    console: { log() {} },
    kv: (e) => e.TRANSIENTS,
    __name: (fn) => fn,
  };
  vm.runInNewContext(rateLimitSource, context, { timeout: 1000 });
  return { rateLimit: context.rateLimit, calls, store, env, context };
}

(async () => {
  {
    const t = loadRateLimit();
    for (let i = 0; i < 99; i++) assert.equal(await t.rateLimit(t.env, 'visitor', 100), true);
    assert.equal(t.calls.get, 1, 'one KV read per isolate/key/day');
    assert.equal(t.calls.put, 0, 'no KV writes before the limit threshold');
    assert.equal(await t.rateLimit(t.env, 'visitor', 100), true);
    assert.equal(t.calls.put, 1, 'one KV write when the configured limit is reached');
    assert.equal(await t.rateLimit(t.env, 'visitor', 100), false, 'next request is rate limited');
    assert.equal(t.calls.put, 1, 'blocked requests do not write KV');
  }
  {
    const t = loadRateLimit();
    for (let i = 0; i < 1000; i++) assert.equal(await t.rateLimit(t.env, 'global', 5000), true);
    assert.equal(t.calls.put, 1, 'global bucket flushes once per 1,000 accepted requests');
  }
  {
    const t = loadRateLimit();
    const concurrent = await Promise.all(Array.from({ length: 100 }, () =>
      t.rateLimit(t.env, 'parallel-visitor', 100)
    ));
    assert.ok(concurrent.every(Boolean), '100 concurrent requests under the limit are accepted');
    assert.equal(t.calls.get, 1, 'concurrent cold start shares one KV read');
    assert.equal(t.calls.put, 1, 'concurrent requests persist the threshold once');
    assert.equal(await t.rateLimit(t.env, 'parallel-visitor', 100), false);
  }
  {
    const t = loadRateLimit({ failGet: true });
    assert.equal(await t.rateLimit(t.env, 'read-failure', 10), false, 'KV read failure fails closed');
    assert.equal(t.calls.put, 0);
  }
  {
    const t = loadRateLimit({ failPut: true });
    assert.equal(await t.rateLimit(t.env, 'write-failure', 2), true);
    assert.equal(await t.rateLimit(t.env, 'write-failure', 2), false, 'KV write failure fails closed at persistence boundary');
  }
  assert.match(rateLimitSource, /if \(entry\.day !== day\) RATE_LIMIT_CACHE\.delete\(key\)/,
    'active counters are not evicted after an idle five-minute flush interval');
  console.log('sg-payments rate-limit tests: PASS');
})().catch((error) => { console.error(error); process.exitCode = 1; });
