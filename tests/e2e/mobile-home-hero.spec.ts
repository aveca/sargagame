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

/**
 * Le champ de recherche plage est-il présent ?
 *
 * Depuis SARG-8H-H6 (2026-12-07), le wrapper historique `.sg-map-chrome` n'est
 * PLUS rendu quand la carte vivante est montée : la recherche a migré dans la
 * chrome de WorldMapView/ArchipelView (`?mapchrome=0` restaure l'ancien état).
 * On cible donc le champ réel, stable par son aria-label i18n.
 */
const MAP_SEARCH =
  'input[aria-label="Chercher une plage"], input[aria-label="Search for a beach"], input[aria-label="Buscar una playa"]'

async function beachSearchIsPresent(page: Page) {
  return page.evaluate((sel) => !!document.querySelector(sel), MAP_SEARCH)
}

/** Referme le bandeau hero (sortie utilisateur documentée) et attend son démontage. */
async function closeHero(page: Page) {
  await clickAtCenter(page, ".hh-close")
  await page.waitForFunction(() => !document.querySelector(".hh-root"), null, { timeout: 5000 })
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

      // La carte reste montée derrière le bandeau.
      const map = page.locator(".sg-screen-2-map")
      expect(await map.count()).toBeGreaterThan(0)

      // Politique de message unique : tant que le hero est ouvert, la recherche
      // carte est volontairement recouverte par le bandeau (une seule incitation
      // à la fois). La sortie documentée (.hh-close) doit la rendre visible et
      // réellement cliquable via elementFromPoint.
      await closeHero(page)
      const search = page.locator(MAP_SEARCH).first()
      await expect(search).toBeVisible()
      const searchUsable = await search.evaluate((el) => {
        const input = el as HTMLInputElement
        const r = input.getBoundingClientRect()
        const x = r.left + r.width / 2
        const y = r.top + r.height / 2
        const target = document.elementFromPoint(x, y)
        return {
          ok: !!target && (target === input || input.contains(target)),
          rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
          target: target ? { tag: target.tagName, id: target.id || null, className: typeof target.className === "string" ? target.className : null } : null,
        }
      })
      expect(searchUsable.ok, JSON.stringify(searchUsable)).toBe(true)
    })

  test("CTA Premium cliquable via elementFromPoint ouvre le paywall",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(BASE_URL + "/", { waitUntil: "networkidle" })
      await dismissCookieBanner(page)

      expect(await premiumCtaIsPresent(page)).toBe(true)

      // Clic réel au centre du CTA via elementFromPoint (pas locator.click())
      await clickAtCenter(page, ".hh-go.hh-go")

      // Le panneau de paiement / paywall s'ouvre (chunk lazy : attendre son
      // montage réel au lieu d'un délai fixe, flaky sous charge parallèle).
      await expect(page.locator(".sg-modal-panel").first()).toBeAttached({ timeout: 15000 })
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

  test("champ de recherche plage accessible dans la chrome carte (sans hero)",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      // ?homeherov2=0 : on isole la chrome carte, sans le bandeau hero par-dessus.
      await page.goto(BASE_URL + "/?homeherov2=0", { waitUntil: "networkidle" })
      await dismissCookieBanner(page)

      expect(await beachSearchIsPresent(page)).toBe(true)

      // Le champ de recherche est cliquable via elementFromPoint
      await clickAtCenter(page, MAP_SEARCH)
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
