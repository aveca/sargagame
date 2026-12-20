const LOOPBACK_HOSTS = new Set(["localhost", "::1", "0.0.0.0"])

// Cloudflare Pages STABLE production aliases — real production surfaces, kept
// emitting. Mirror of STABLE_PAGES_HOSTS in
// scripts/automation/funnel-analytics-classification.cjs (the reading-side
// contract): branch/commit preview aliases are staging and must NOT emit
// into the production funnel (measured 2026-12-19: *.pages.dev rows mixed
// into analytics_events). Keep both lists in sync.
const STABLE_PAGES_HOSTS = new Set([
  "sargagame.pages.dev",
  "sargagame-mq.pages.dev",
  "sargagame-gp.pages.dev",
  "sargagame-florida.pages.dev",
  "sargagame-puntacana.pages.dev",
  "sargagame-rivieramaya.pages.dev",
  "sargagame-tulum.pages.dev",
])

const PREVIEW_HOST_SUFFIXES = [
  ".pages.dev",
  ".workers.dev",
  ".vercel.app",
  ".netlify.app",
  ".trycloudflare.com",
]

function normalizeHost(hostname) {
  return String(hostname ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
}

export function isLocalAnalyticsHost(hostname) {
  const host = normalizeHost(hostname)
  if (!host || LOOPBACK_HOSTS.has(host)) return true
  if (/^127(?:\.\d{1,3}){3}$/.test(host)) return true
  return host.endsWith(".localhost")
}

export function isPreviewAnalyticsHost(hostname) {
  const host = normalizeHost(hostname)
  if (!host || STABLE_PAGES_HOSTS.has(host)) return false
  return PREVIEW_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
}

export function shouldSendRemoteAnalytics(hostname, allowLocal = false) {
  if (allowLocal === true) return true
  return !isLocalAnalyticsHost(hostname) && !isPreviewAnalyticsHost(hostname)
}
