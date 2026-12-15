/**
 * Playwright smoke — /previsions/ (pathname-gated landing + override ?prev_az).
 * Usage: npx vite preview --port 8790 --strictPort & node scripts/test-previsions-landing.cjs
 * Probes: default (/previsions/ sans paramètre → landing), variant (?prev_az=1 → landing),
 * control (?prev_az=0 → carte brute, pas de landing).
 */
const { chromium } = require("playwright")

async function probe(url, label) {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  const errors = []
  page.on("pageerror", e => errors.push(e.message))
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()) })
  await page.goto(url, { waitUntil: "networkidle", timeout: 30000 })
  await page.waitForTimeout(1500)
  const hasLanding = await page.evaluate(() => {
    const h1 = document.body.innerText || ""
    return /Prévisions 7 jours|7-day forecast|Pronóstico 7 días/i.test(h1)
  })
  const hasChart = await page.locator(".fc-bar, .gbtn").count()
  await page.screenshot({ path: `scripts/ss-previsions-${label}.png`, fullPage: true })
  await browser.close()
  return { label, hasLanding, hasChart, errors }
}

;(async () => {
  const base = "http://127.0.0.1:8790/previsions/"
  const deflt = await probe(base, "default")
  const variant = await probe(base + "?prev_az=1", "variant")
  const control = await probe(base + "?prev_az=0", "control")
  console.log(JSON.stringify({ default: deflt, variant, control }, null, 2))
  const fail =
    deflt.errors.length ||
    variant.errors.length ||
    control.errors.length ||
    !deflt.hasLanding ||
    deflt.hasChart < 1 ||
    !variant.hasLanding ||
    variant.hasChart < 1 ||
    control.hasLanding
  if (fail) {
    console.error("FAIL")
    process.exit(1)
  }
  console.log("PASS — default+variant show landing+chart, control shows map only")
})()
