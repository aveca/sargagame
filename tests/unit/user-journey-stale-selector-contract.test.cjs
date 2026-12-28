'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const audit = fs.readFileSync(path.join(root, 'scripts/automation/user-journey-audit.cjs'), 'utf8')
const worldMap = fs.readFileSync(path.join(root, 'src/WorldMapView.jsx'), 'utf8')

// The public home renders WorldMapView, not the legacy ChasseHome stale banner.
// Keep the E2E selectors coupled to the real, shared component contract.
for (const selector of [
  'wm-stale-offer',
  'wm-stale-offer-cta',
  'wm-stale-offer-message',
  'wm-stale-offer-last-observation',
]) {
  const marker = 'data-testid="' + selector + '"'
  assert.ok(worldMap.includes(marker), 'WorldMapView exposes ' + selector)
  assert.ok(audit.includes(marker), 'journey audit checks ' + selector)
}

assert.ok(
  audit.includes('page.locator(\'[data-testid="wm-stale-offer-cta"]\').click'),
  'journey audit clicks the current WorldMapView offer CTA',
)
assert.doesNotMatch(
  audit,
  /chasse-home-(?:stale|offer-cta|last-observation)/,
  'journey audit must not use legacy ChasseHome selectors',
)

assert.ok(
  worldMap.includes('data-wm-marker={b.id}'),
  'WorldMapView marks its visible SVG beach markers for pointer journeys',
)
assert.equal(
  (worldMap.match(/data-wm-marker=\{b\.id\}/g) || []).length,
  2,
  'both compact dots and full-size visible pins expose the same marker hook',
)
assert.ok(
  audit.includes("'.sg-maplabel:visible'"),
  'journey audit can click only visible beach labels',
)
assert.ok(
  audit.includes("'g[data-wm-marker]:visible'"),
  'journey audit targets the actual visible SVG marker as a fallback',
)
assert.doesNotMatch(
  audit,
  /button\[data-wm-pin\]|dispatchEvent\(new MouseEvent|pin\.click\(\)/,
  'journey audit must not fake pointer interaction through the hidden keyboard control',
)
assert.ok(
  audit.includes('await locator.click({ timeout: 4000 })'),
  'journey audit uses Playwright pointer clicks on visible controls',
)

console.log('USER_JOURNEY_STALE_SELECTOR_CONTRACT=PASS')
