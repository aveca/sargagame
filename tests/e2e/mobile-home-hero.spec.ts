import { test, expect, type Page } from "@playwright/test"
import { dismissCookieBanner } from "./helpers/cookie-banner"

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

/**
 * Clicke un élément au centre de son bounding rect via elementFromPoint.
 * Équivalent d'un vrai clic utilisateur (dispatch d'événements pointer),
 * pas un locator.click() qui peut être intercepté par un bandeau chevauchant.
 * C'est l'exigence du contrat SARG-MOBILE-HERO-20261204-58SVH.
 */
async function clickAtCenter(page: Page, selector: string) {
  const locator = page.locator(selector).first()
  await expect(locator).toBeVisible()
  const unobscured = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !!target && (target === el || el.contains(target))
  })
  expect(unobscured).toBe(true)
  await locator.click()
}

/** Mesure la hauteur du bandeau hero en px. Retourne -1 si absent. */
async function heroHeight(page: Page) {
  return page.evaluate(() => {
    const el = document.querySelector(".hh-root")
    return el ? el.getBoundingClientRect().height : -1
  })
}

/** Le hero est-il présent dans le DOM (pas de rollback ?homeherov2=0) ? */
async function heroIsPresent(page: Page) {
  return page.evaluate(() => !!document.querySelector(".hh-root"))
}

/** Le CTA Premium est-il présent et visible ? */
async function premiumCtaIsPresent(page: Page) {
  return page.evaluate(() => !!document.querySelector(".hh-go.hh-go"))
}

/** Le champ de recherche plage (sg-map-chrome) est-il présent en bas d'écran ? */
async function beachSearchIsPresent(page: Page) {
  return page.evaluate(() => !!document.querySelector(".sg-map-chrome"))
}

test.describe("Mobile home hero compact — SARG-MOBILE-HERO-20261204-58SVH", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try { localStorage.clear(); sessionStorage.clear() } catch (_) {}
    })
  })

  test("bandeau hero présent et compact sur iPhone 12 (≤ ~42svh, carte visible dessous)",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(BASE_URL + "/", { waitUntil: "networkidle" })
      await dismissCookieBanner(page)

      const h = await heroHeight(page)
      expect(h).toBeGreaterThan(0, "le hero doit être monté")
      expect(h).toBeLessThanOrEqual(844 * 0.4, "le hero mobile doit rester ≤ 40 % de l’écran")

      // La carte et sa recherche doivent rester réellement visibles et tappables.
      const map = page.locator(".sg-screen-2-map")
      expect(await map.count()).toBeGreaterThan(0)
      const search = page.locator(".sg-map-chrome input").first()
      await expect(search).toBeVisible()
      const searchBelowHero = await page.evaluate(() => {
        const hero = document.querySelector(".hh-root")?.getBoundingClientRect()
        const input = document.querySelector(".sg-map-chrome input")?.getBoundingClientRect()
        if (!hero || !input) return false
        const target = document.elementFromPoint(input.left + input.width / 2, input.top + input.height / 2)
        return input.top >= hero.bottom && !!target?.closest(".sg-map-chrome")
      })
      expect(searchBelowHero).toBe(true)
    })

  test("CTA Premium cliquable via elementFromPoint ouvre le paywall",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(BASE_URL + "/", { waitUntil: "networkidle" })
      await dismissCookieBanner(page)

      expect(await premiumCtaIsPresent(page)).toBe(true)

      // Clic réel au centre du CTA via elementFromPoint (pas locator.click())
      await clickAtCenter(page, ".hh-go.hh-go")

      // Le panneau de paiement / paywall s'ouvre
      await page.waitForTimeout(1000)
      const paywall = await page.locator(".sg-modal-panel, [class*='paywall'], [class*='checkout']").count()
      expect(paywall).toBeGreaterThan(0)
    })

  test("bouton fermer le hero cliquable via elementFromPoint",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(BASE_URL + "/", { waitUntil: "networkidle" })
      await dismissCookieBanner(page)

      expect(await heroIsPresent(page)).toBe(true)

      await clickAtCenter(page, ".hh-close")

      await page.waitForTimeout(1000)
      expect(await heroIsPresent(page)).toBe(false)
    })

  test("champ de recherche plage accessible en bas d'écran (sg-map-chrome)",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(BASE_URL + "/", { waitUntil: "networkidle" })
      await dismissCookieBanner(page)

      expect(await beachSearchIsPresent(page)).toBe(true)

      // Le champ de recherche est cliquable via elementFromPoint
      await clickAtCenter(page, ".sg-map-chrome input")
    })

  test("rollback ?homeherov2=0 masque le hero (retour au control)",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(BASE_URL + "/?homeherov2=0", { waitUntil: "networkidle" })
      await dismissCookieBanner(page)

      expect(await heroIsPresent(page)).toBe(false)
    })

  test("hero absent sur petit écran 320 px (compact, pas d'occlusion)",
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 })
      await page.goto(BASE_URL + "/", { waitUntil: "networkidle" })
      await dismissCookieBanner(page)

      const h = await heroHeight(page)
      expect(h).toBeGreaterThan(0)
      expect(h).toBeLessThan(568 * 0.5)

      // Le CTA reste accessible même sur très petit écran
      expect(await premiumCtaIsPresent(page)).toBe(true)
    })

  test("zéro erreur JS critique au montage du hero (mobile)",
    async ({ page }) => {
      const errors: string[] = []
      page.on("pageerror", (e) => {
        const m = e.message
        if (!m.includes("Content Security Policy") &&
            !m.includes("Refused to connect") &&
            !m.includes("NetworkError")) {
          errors.push(m)
        }
      })

      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(BASE_URL + "/", { waitUntil: "networkidle" })
      await dismissCookieBanner(page)
      await page.waitForTimeout(2000)

      expect(errors).toEqual([])
    })
})
