#!/usr/bin/env node
// SARG-PREMIUM-INPUT-OVERFLOW-20261213-01
// Mesure RÉELLE du débordement horizontal de /premium/ sur le build local
// (390x844, iPhone 12). Lecture seule : n'écrit aucun fichier du produit.
// Usage : node scripts/measurement/premium-input-overflow-20261213.mjs [base]
//   (après `npm run build` puis `npx vite preview --port 4173`)
// Sortie machine-lisible :
//   PREMIUM_INPUT width=<w> right=<r> viewport=<vw> overflow_px=<n>
//   PREMIUM_DOC scrollWidth=<sw> clientWidth=<cw> overflow=<yes|no>
// Exit 1 si l'input ou le document dépasse le viewport (défaut), 0 sinon.
import { chromium, devices } from 'playwright'

const BASE = process.argv[2] || 'http://localhost:4173'
const browser = await chromium.launch({ args: ['--no-sandbox'] })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: devices['iPhone 12'].userAgent,
  // Mesure du build local réel : le SW de l'app ne doit pas servir un bundle pré-caché.
  serviceWorkers: 'block',
})
const page = await context.newPage()
let failed = 0
try {
  await page.goto(BASE + '/premium/', { waitUntil: 'load', timeout: 60000 })
  await page.waitForSelector('#email', { timeout: 30000 })
  await page.waitForTimeout(400)
  const m = await page.evaluate(() => {
    const el = document.getElementById('email')
    const r = el.getBoundingClientRect()
    const de = document.documentElement
    return {
      w: Math.round(r.width * 10) / 10,
      right: Math.round(r.right * 10) / 10,
      vw: de.clientWidth,
      sw: de.scrollWidth,
      cw: de.clientWidth,
    }
  })
  const inputOverflow = Math.max(0, Math.round((m.right - m.vw) * 10) / 10)
  const docOverflow = m.sw > m.cw + 1
  console.log(`PREMIUM_INPUT width=${m.w} right=${m.right} viewport=${m.vw} overflow_px=${inputOverflow}`)
  console.log(`PREMIUM_DOC scrollWidth=${m.sw} clientWidth=${m.cw} overflow=${docOverflow ? 'yes' : 'no'}`)
  if (inputOverflow > 0 || docOverflow) failed = 1
} catch (e) {
  console.log('PREMIUM_INPUT HARNESS_CRASH ' + String(e.message).slice(0, 120))
  failed = 1
} finally {
  await browser.close()
}
process.exit(failed)
