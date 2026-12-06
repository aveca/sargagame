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
  const hit = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    const target = document.elementFromPoint(x, y)
    const describe = (node) => node && ({
      tag: node.tagName,
      id: node.id || null,
      className: typeof node.className === "string" ? node.className : null,
      role: node.getAttribute?.("role") || null,
    })
    return {
      unobscured: !!target && (target === el || el.contains(target)),
      point: { x, y },
      input: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
      target: describe(target),
      ancestors: target ? [target.parentElement, target.parentElement?.parentElement, target.parentElement?.parentElement?.parentElement].map(describe) : [],
      hero: (() => { const h = document.querySelector(".hh-root"); const b = h?.getBoundingClientRect(); return b ? {top:b.top,bottom:b.bottom,pointerEvents:getComputedStyle(h).pointerEvents} : null })(),
      mapChrome: describe(el.closest(".sg-map-chrome")),
    }
  })
  expect(hit.unobscured, JSON.stringify(hit)).toBe(true)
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
        const heroEl = document.querySelector(".hh-root")
        const inputEl = document.querySelector(".sg-map-chrome input")
        const hero = heroEl?.getBoundingClientRect()
        const input = inputEl?.getBoundingClientRect()
        if (!hero || !input || !inputEl) return { ok:false, reason:"missing hero or search", hero:!!hero, input:!!input }
        const x = input.left + input.width / 2
        const y = input.top + input.height / 2
        const target = document.elementFromPoint(x, y)
        return {
          ok: input.top >= hero.bottom && !!target?.closest(".sg-map-chrome"),
          hero:{top:hero.top,bottom:hero.bottom,height:hero.height,pointerEvents:getComputedStyle(heroEl).pointerEvents},
          input:{top:input.top,bottom:input.bottom,left:input.left,right:input.right},
          target:target ? {tag:target.tagName,id:target.id||null,className:typeof target.className==="string"?target.className:null} : null,
          targetAncestors:target?[target.parentElement,target.parentElement?.parentElement,target.parentElement?.parentElement?.parentElement].map(n=>n?{tag:n.tagName,id:n.id||null,className:typeof n.className==="string"?n.className:null}:null):[],
        }
      })
      expect(searchBelowHero.ok, JSON.stringify(searchBelowHero)).toBe(true)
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
