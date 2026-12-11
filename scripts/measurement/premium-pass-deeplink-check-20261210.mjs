#!/usr/bin/env node
/** Mesure ciblée : /?paywall=1&pass=<k> met-il réellement le pass demandé en avant ? */
import { webkit, devices } from 'playwright'
import fs from 'node:fs'

const BASE = process.argv[2] || 'http://localhost:4173'
const SARG = JSON.parse(fs.readFileSync('dist/api/copernicus/sargassum.json', 'utf8'))
SARG.erddapTimestamp = new Date().toISOString(); SARG.updatedAt = SARG.erddapTimestamp; SARG.stale = false
const browser = await webkit.launch()
const ctx = await browser.newContext({ ...devices['iPhone 12'], serviceWorkers: 'block' })
const page = await ctx.newPage()
await page.route('**/api/copernicus/sargassum.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SARG) }))
for (const u of ['**/collect.php', '**/api/track*', '**/api/lead*', '**/script.google.com/**', '**/api/copernicus/forecast*', '**/api/mollie.php'])
  await page.route(u, (r) => r.fulfill({ status: u.includes('mollie') ? 200 : 204, contentType: 'application/json', body: u.includes('mollie') ? '{}' : '' }))
for (const pass of ['p30', 'trip7', 'season']) {
  await page.goto(`${BASE}/?paywall=1&pass=${pass}`, { waitUntil: 'load', timeout: 60000 })
  await page.waitForSelector('.sg-pass-storefront', { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(1200)
  const out = await page.evaluate((p) => {
    const cards = [...document.querySelectorAll('.sg-pass-storefront [data-pass]')].filter((e) => e.tagName !== 'BUTTON' || e.closest('[data-pass]') === e)
    const visible = {}
    for (const k of ['p30', 'trip7', 'season']) visible[k] = [...document.querySelectorAll(`.sg-pass-storefront [data-pass="${k}"]`)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
    const more = [...document.querySelectorAll('.sg-pass-storefront button')].map((b) => b.innerText).find((t) => /Autres durées|Other durations|Otras duraciones/.test(t || ''))
    return { requested: p, visible, moreButton: more || null, cardCount: cards.length }
  }, pass)
  console.log(JSON.stringify(out))
}
await browser.close()
