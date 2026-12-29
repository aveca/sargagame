'use strict';

// Non-regression: the CleanList freshness label has exactly ONE owner:
// src/lib/format-freshness.mjs (cleanListFreshnessLabel). This test MUTATES the
// owner's 12h boundary in a temporary copy and proves the label follows. A
// reimplementation recopied inside src/CleanList.jsx would keep the old
// threshold and fail the static guard below.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '../..');
const LIB_PATH = path.join(ROOT, 'src/lib/format-freshness.mjs');
const CLEANLIST_PATH = path.join(ROOT, 'src/CleanList.jsx');

(async () => {
  const { cleanListFreshnessLabel } = await import(pathToFileURL(LIB_PATH).href);
  const now = Date.parse('2026-12-11T12:00:00.000Z');
  const at = (hours) => new Date(now - hours * 3_600_000).getTime();

  // Exact copy contract, three locales, both boundaries (12h and 36h unchanged).
  assert.equal(cleanListFreshnessLabel(at(0.5), 'fr', now), 'MESURÉ - il y a 1 h');
  assert.equal(cleanListFreshnessLabel(at(5), 'fr', now), 'MESURÉ - il y a 5 h');
  assert.equal(cleanListFreshnessLabel(at(5), 'en', now), 'MEASURED - 5h ago');
  assert.equal(cleanListFreshnessLabel(at(5), 'es', now), 'MEDIDO - hace 5 h');
  assert.equal(cleanListFreshnessLabel(at(11.99), 'fr', now), 'MESURÉ - il y a 11 h'); // heures complètes, horloge unique
  assert.equal(cleanListFreshnessLabel(at(12), 'fr', now), 'mesuré il y a 12 h');
  assert.equal(cleanListFreshnessLabel(at(23.4), 'en', now), 'measured 23h ago');
  assert.equal(cleanListFreshnessLabel(at(35.99), 'es', now), 'medido hace 35 h');
  assert.equal(cleanListFreshnessLabel(at(36), 'fr', now), 'donnée en retard (2 j)');
  assert.equal(cleanListFreshnessLabel(at(49), 'en', now), 'data delayed (2d)');
  assert.equal(cleanListFreshnessLabel(at(49), 'es', now), 'dato en retraso (2 d)');
  assert.equal(cleanListFreshnessLabel(at(5), 'unsupported', now), 'MESURÉ - il y a 5 h');

  // Static guard: CleanList consumes the owner and keeps no local copy.
  const cleanListSource = fs.readFileSync(CLEANLIST_PATH, 'utf8');
  assert.match(cleanListSource,
    /import\s*\{\s*cleanListFreshnessLabel\s*\}\s*from\s*["']\.\/lib\/format-freshness\.mjs["']/,
    'CleanList must import the shared label');
  assert.doesNotMatch(cleanListSource, /function\s+fmtFreshness/,
    'CleanList must not reimplement the freshness formatter');
  assert.doesNotMatch(cleanListSource, /MESURÉ - il y a/,
    'CleanList must not carry a literal copy of the label');
  assert.doesNotMatch(cleanListSource, /donnée en retard/,
    'CleanList must not carry a literal copy of the delayed label');

  // Mutation: flip the owner's 12h boundary to 7h in a temporary copy. The
  // imported label follows the mutation at 8h; a literal copy would not.
  const source = fs.readFileSync(LIB_PATH, 'utf8');
  const marker = 'if (h < 12) {';
  assert.ok(source.includes(marker), 'mutation marker present in the owner');
  const mutatedSource = source.replace(marker, 'if (h < 7) {');
  assert.notEqual(mutatedSource, source, 'mutation actually changed the owner');
  const tmpFile = path.join(os.tmpdir(), 'format-freshness-mutated-' + process.pid + '.mjs');
  fs.writeFileSync(tmpFile, mutatedSource);
  try {
    const mutated = await import(pathToFileURL(tmpFile).href);
    assert.equal(cleanListFreshnessLabel(at(8), 'fr', now), 'MESURÉ - il y a 8 h');
    assert.equal(mutated.cleanListFreshnessLabel(at(8), 'fr', now), 'mesuré il y a 8 h',
      'the label must follow the owner threshold, not a private copy');
  } finally {
    fs.unlinkSync(tmpFile);
  }

  console.log('CLEANLIST_FRESHNESS_SINGLE_SOURCE PASS');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
