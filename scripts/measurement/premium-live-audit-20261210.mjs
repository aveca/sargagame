#!/usr/bin/env node
/**
 * MESURE LIVE en LECTURE SEULE (aucun clic de paiement) : cohérence des pages
 * carte -> fiche -> paywall sur les domaines réels, et langue du paywall.
 * Usage : node scripts/measurement/premium-live-audit-20261210.mjs
 */
import { webkit, devices } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const OUT = path.resolve('scripts/measurement/reports/premium-audit-20261210')
fs.mkdirSync(OUT, { recursive: true })
const SITES = [
  { host: 'sargasses-martinique.com', label: 'MQ (fr)' },
  { host: 'sargassummiami.com', label: 'Miami (en)' },
  { host: 'sargassumcancun.com', label: 'Cancun (es)' },
]
const report = { at: new Date().toISOString(), mode: 'LIVE READ-ONLY', sites: {} }
const browser = await webkit.launch()
for (const site of SITES) {
  const context = await browser.newContext({ ...devices['iPhone 12'], serviceWorkers: 'block' })
  const page = await context.newPage()
  const S = report.sites[site.host] = { label: site.label }
  try {
    await page.goto(`https://${site.host}/?paywall=1`, { waitUntil: 'load', timeout: 60000 })
    await page.waitForSelector('.sg-pass-storefront', { timeout: 25000 }).catch(() => {})
    await page.waitForTimeout(2500)
    S.paywall = {
      visible: await page.locator('.sg-pass-storefront').first().isVisible().catch(() => false),
      cards: await page.locator('.sg-pass-storefront [data-pass]').evaluateAll((els) => els.map((el) => ({ pass: el.getAttribute('data-pass'), text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 170) }))),
      dialogText: (await page.locator('[role="dialog"]').first().innerText().catch(() => '')).slice(0, 900),
    }
    await page.screenshot({ path: path.join(OUT, `live-${site.host}-paywall.png`) }).catch(() => {})
  } catch (e) { S.error = String(e && e.message || e).slice(0, 300) }
  await context.close()
}
await browser.close()
fs.writeFileSync(path.join(OUT, 'live-report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
