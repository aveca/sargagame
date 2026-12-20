const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

async function main() {
  const { isLocalAnalyticsHost, isPreviewAnalyticsHost, shouldSendRemoteAnalytics } = await import("../../src/lib/remote-analytics.mjs")

  for (const host of ["localhost", "localhost.", "preview.localhost", "127.0.0.1", "127.2.3.4", "::1", "[::1]", "0.0.0.0", ""]) {
    assert.equal(isLocalAnalyticsHost(host), true, host + " must be local")
    assert.equal(shouldSendRemoteAnalytics(host), false, host + " must not send remote analytics")
  }
  // Staging preview (2026-12-19) : branch/commit aliases never emit into the
  // production funnel; stable Pages production aliases keep emitting (mirror
  // of funnel-analytics-classification.cjs STABLE_PAGES_HOSTS).
  for (const host of ["feature-x.sargagame.pages.dev", "abc123.sargagame-mq.pages.dev", "sargagame-preview.pages.dev", "foo.workers.dev", "foo.vercel.app", "foo.netlify.app", "foo.trycloudflare.com"]) {
    assert.equal(isPreviewAnalyticsHost(host), true, host + " must be preview")
    assert.equal(shouldSendRemoteAnalytics(host), false, host + " must not send remote analytics")
  }
  for (const host of ["sargasses-martinique.com", "sargazotulum.com", "example.org", "sargagame.pages.dev", "sargagame-mq.pages.dev", "sargagame-gp.pages.dev", "sargagame-florida.pages.dev", "sargagame-puntacana.pages.dev", "sargagame-rivieramaya.pages.dev", "sargagame-tulum.pages.dev"]) {
    assert.equal(isLocalAnalyticsHost(host), false, host + " must be production-like")
    assert.equal(isPreviewAnalyticsHost(host), false, host + " must not be preview")
    assert.equal(shouldSendRemoteAnalytics(host), true, host + " must keep remote analytics")
  }
  assert.equal(shouldSendRemoteAnalytics("localhost", true), true, "explicit local opt-in remains possible")

  const root = path.resolve(__dirname, "../..")
  const supabase = fs.readFileSync(path.join(root, "src/supabasePhotos.js"), "utf8")
  const app = fs.readFileSync(path.join(root, "src/Sargasses_PROD.jsx"), "utf8")
  const frustration = fs.readFileSync(path.join(root, "src/useFrustrationDetection.js"), "utf8")

  assert.match(supabase, /export function isRemoteAnalyticsEnabled\(\)/)
  assert.match(supabase, /!isRemoteAnalyticsEnabled\(\).*supabaseConfigured/)
  assert.match(app, /const remoteEnabled=isRemoteAnalyticsEnabled\(\)/)
  assert.match(app, /if\(remoteEnabled\)try\{window\.gtag/)
  assert.doesNotMatch(app, /api_secret|mp.collect/i, "browser source must not contain a client-side Measurement Protocol credential")
  assert.match(app, /if\(remoteEnabled&&critical\)\{/)
  assert.match(app, /if\(!isRemoteAnalyticsEnabled\(\)\|\|!window\.gtag\)return/)
  assert.match(frustration, /logAnalyticsEvent\('sg_frustration_detected', params, island\)/)
  assert.match(frustration, /sanitizeFrustrationAnalytics/)
  // First-party /collect.php flush + queue replay share the same gate.
  assert.match(app, /function sgCollectFlush\(reason\)\{\s*try\{[\s\S]{0,400}?if\(!isRemoteAnalyticsEnabled\(\)\)return/)
  assert.match(app, /if\(isRemoteAnalyticsEnabled\(\)\)\{const q=JSON\.parse\(localStorage\.getItem\("sg_collect_q"\)/)
  // /pro/ pricing beacon (public/pro/pricing-pay.js) is gated the same way.
  const pricingPay = fs.readFileSync(path.join(root, "public/pro/pricing-pay.js"), "utf8")
  assert.match(pricingPay, /var analyticsOff =/)
  assert.match(pricingPay, /function beacon\(event, priceKey\) \{\s*if \(analyticsOff\) return;/)
  // Worker stamps the server-attested hostname on stripe-track events so the
  // /pro/ pricing_view is attributable and staging-excludable at read time.
  const worker = fs.readFileSync(path.join(root, "workers/sg-payments/index.js"), "utf8")
  assert.match(worker, /hostname: fields\.hostname \|\| null/)
  assert.match(worker, /hostname = new URL\(request\.url\)\.hostname\.toLowerCase\(\)/)

  console.log("PASS: loopback/local + staging preview never send remote analytics; production hosts (incl. stable Pages aliases) remain enabled")
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
