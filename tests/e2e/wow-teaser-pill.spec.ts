import { test, expect, type Page } from "@playwright/test"
import { stubFreshSatellite } from "./helpers/satellite-freshness"

/**
 * E2E pill wow-teaser (#2139 mergée, attribution #2140) — gap QA du 2026-12-24 :
 * aucun test navigateur ne cliquait la pill « Débloquer J+1 → J+6 »
 * ([data-testid="lc-fc-unlock-hint"], ChasseDetail) ni n'assertait l'événement
 * sg_chasse_detail_premium avec from="fcstrip_pill".
 *
 * Parcours réel : carte -> fiche dive (donnée fraîche stubbée) -> pill visible
 * (≥44px) -> clic -> paywall ouvert -> ligne analytics capturée AVEC
 * from="fcstrip_pill" (sink Supabase intercepté en local : 201 factice,
 * AUCUNE ligne insérée). Le sink /collect.php ne transporte pas les params :
 * l'interception Supabase est la seule preuve directe du gate allowlist
 * (SG_FUNNEL_EVENTS, Sargasses_PROD.jsx track()).
 * Rollback : ?wowteaser=0 -> pill absente (rangée toujours tappable).
 * Aucun paiement n'est effectué.
 */

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

async function dismissCookieBanner(page: Page) {
  const btn = page
    .locator(".sg-cookie-banner button, .sg-v2-cookie-banner button")
    .filter({ hasText: /Refuser|Decline|Rechazar/ })
    .first()
  if (await btn.count()) await btn.click().catch(() => {})
}

async function openFicheFromMap(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const hit = document.querySelector('svg g circle[r="22"], svg g circle[r="8"], svg g[style*="cursor"]')
    const g = hit ? hit.closest("g") || hit : null
    if (!g) return null
    ;(g as SVGGElement).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))
    return "pin"
  })
}

test("wow-teaser: clic pill -> paywall + événement fcstrip_pill (mobile)", async ({ page }) => {
  test.setTimeout(120000)
  const jsErrors: string[] = []
  page.on("pageerror", (e) => jsErrors.push(e.message))

  // Opt-in QA analytics local (supabasePhotos.js) — sans lui, localhost n'émet rien.
  await page.addInitScript(() => {
    try { localStorage.setItem("sg_allow_local_analytics", "1") } catch (_) {}
  })
  const bodies: any[] = []
  await page.route("**/rest/v1/analytics_events", async (route) => {
    try { bodies.push(route.request().postDataJSON()) } catch (_) {
      try { bodies.push(JSON.parse(route.request().postData() || "{}")) } catch (_) {}
    }
    await route.fulfill({ status: 201, contentType: "application/json", body: "" })
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await stubFreshSatellite(page)
  await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
  await page.waitForTimeout(4000)
  await dismissCookieBanner(page)
  await page.waitForTimeout(2500)

  const pin = await openFicheFromMap(page)
  expect(pin, "un pin de plage doit être cliquable").not.toBeNull()
  await page.waitForSelector(".lc-detail", { timeout: 20000 })

  // Pill visible, cible tactile ≥44px (socle a11y fiche).
  const pill = page.getByTestId("lc-fc-unlock-hint")
  await expect(pill, "pill Débloquer visible sur la fiche fraîche").toBeVisible({ timeout: 20000 })
  const box = await pill.boundingBox()
  expect(box, "pill mesurable").not.toBeNull()
  expect(box!.height, "pill ≥44px de haut").toBeGreaterThanOrEqual(44)

  await pill.scrollIntoViewIfNeeded()
  await pill.click()

  const panel = page.locator(".sg-modal-panel, [role=dialog]").first()
  await expect(panel, "le paywall doit s'ouvrir après le clic pill").toBeVisible({ timeout: 20000 })
  await expect(panel).toHaveAttribute("aria-modal", "true")

  // Ligne analytics : event + from distinct + beach_id + fc ∈ {0,1}.
  await expect
    .poll(
      () =>
        bodies.some(
          (b) =>
            b?.event === "sg_chasse_detail_premium" &&
            b?.params?.from === "fcstrip_pill" &&
            !!b?.params?.beach_id &&
            (b?.params?.fc === 0 || b?.params?.fc === 1),
        ),
      { timeout: 15000, message: "sg_chasse_detail_premium(from=fcstrip_pill) doit atteindre le sink Supabase (intercepté)" },
    )
    .toBe(true)
  // Distinction : aucun événement pill ne doit porter le from de la rangée.
  expect(
    bodies.some((b) => b?.event === "sg_chasse_detail_premium" && b?.params?.from === "fcstrip"),
    "le clic pill ne doit pas émettre from=fcstrip (attribution distincte)",
  ).toBe(false)

  expect(jsErrors, "aucune exception JS non gérée").toEqual([])
})

test("wow-teaser: rollback ?wowteaser=0 -> pill absente (mobile)", async ({ page }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 390, height: 844 })
  await stubFreshSatellite(page)
  await page.goto(BASE_URL + "/?wowteaser=0", { waitUntil: "load", timeout: 60000 })
  await page.waitForTimeout(4000)
  await dismissCookieBanner(page)
  await page.waitForTimeout(2500)

  const pin = await openFicheFromMap(page)
  expect(pin, "un pin de plage doit être cliquable").not.toBeNull()
  await page.waitForSelector(".lc-detail", { timeout: 20000 })
  await expect(
    page.getByTestId("lc-fc-unlock-hint"),
    "pill absente avec ?wowteaser=0 (comportement antérieur exact)",
  ).toHaveCount(0)
})
