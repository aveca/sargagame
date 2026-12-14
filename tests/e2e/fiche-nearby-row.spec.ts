import { test, expect, type Page } from "@playwright/test"
import { stubFreshSatellite } from "./helpers/satellite-freshness"

/**
 * SARG-GROWTH-AHA-20261210-01 — rangée comparateur de la fiche plage.
 *
 * Mesure initiale (390×844, build local) : les alternatives (PLAGES VOISINES /
 * OÙ ALLER PLUTÔT) existaient déjà mais à y≈1402 px dans une fiche de 1898 px,
 * SOUS les boutons Partager/Fiche complète → invisibles au moment de décider.
 * La rangée `lc-nearby-row` les remonte sous le score (premier écran).
 *
 * Rollback : ?nearbyrow=0. Aucune assertion de contenu inventé : on vérifie la
 * présence, la position et la navigation vers une plage réelle du pool.
 */

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

/** Ouvre la fiche d'une plage via le premier pin tappable de la carte. */
async function openFirstPinFiche(page: Page) {
  await page.waitForSelector('svg circle[r="22"]', { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(1200)
  await page.evaluate(() => {
    const hit = [...document.querySelectorAll('svg circle[r="22"]')].find((c) => {
      const r = (c as SVGCircleElement).getBoundingClientRect()
      return r.y > 0 && r.y < innerHeight
    })
    if (hit && hit.parentElement) {
      hit.parentElement.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }))
    }
  })
  await page.waitForSelector(".lc-detail", { timeout: 12000 })
  await page.waitForTimeout(600)
}

test.describe("Fiche plage · comparateur au moment de décider", () => {
  test("la rangée alternatives est dans le premier écran et navigue vers une plage réelle", async ({ page }) => {
    await stubFreshSatellite(page)
    await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
    await openFirstPinFiche(page)

    const row = page.locator('[data-testid="lc-nearby-row"]').first()
    await expect(row).toBeVisible()
    const rowBox = await row.boundingBox()
    expect(rowBox).not.toBeNull()
    // Premier écran 390×844 : la rangée doit tenir DANS le viewport (elle était à ~1400 px avant).
    expect(rowBox!.y).toBeLessThan(844)

    // … et AVANT les actions de bas de fiche (la position mesurée du défaut d'origine).
    const actions = page.locator(".lc-detail-actions").first()
    const actBox = await actions.boundingBox()
    if (actBox) expect(rowBox!.y).toBeLessThan(actBox.y)

    const chips = row.locator(".lc-nr-chip")
    expect(await chips.count()).toBeGreaterThanOrEqual(1)

    // Navigation : taper une puce ouvre la fiche de CETTE plage (pas de dead-click).
    const chip = chips.first()
    const chipLabel = (await chip.getAttribute("aria-label")) || ""
    const chipName = chipLabel.split("·")[0].trim()
    expect(chipName.length).toBeGreaterThan(0)
    await chip.click()
    await page.waitForTimeout(800)
    const dialog = page.locator(".lc-detail").first()
    await expect(dialog).toBeVisible()
    expect(await dialog.getAttribute("aria-label")).toBe(chipName)
  })

  test("changer de plage via une voisine remonte la fiche en haut (le verdict reste le contexte)", async ({ page }) => {
    await stubFreshSatellite(page)
    await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
    await openFirstPinFiche(page)

    // L'utilisateur a déjà scrollé dans la fiche avant de comparer les voisines.
    await page.evaluate(() => {
      const s = document.querySelector(".lc-detail-scroll") as HTMLElement | null
      if (s) s.scrollTop = 600
    })
    const scrolled = await page.evaluate(() => Math.round((document.querySelector(".lc-detail-scroll") as HTMLElement).scrollTop))
    expect(scrolled).toBeGreaterThan(0)

    const chip = page.locator(".lc-nr-chip").first()
    const chipName = (((await chip.getAttribute("aria-label")) || "").split("·")[0] || "").trim()
    expect(chipName.length).toBeGreaterThan(0)
    // clic DOM direct : on teste la navigation, pas l'auto-scroll de Playwright
    await page.evaluate(() => { (document.querySelector(".lc-nr-chip") as HTMLElement | null)?.click() })
    await page.waitForTimeout(800)

    // Même instance de fiche réutilisée : la nouvelle plage doit repartir du haut,
    // verdict visible (défaut mesuré avant correctif : scrollTop conservé 600+,
    // verdict hors écran au-dessus).
    const after = await page.evaluate(() => {
      const s = document.querySelector(".lc-detail-scroll") as HTMLElement
      const head = document.querySelector(".lc-detail-head") as HTMLElement | null
      const box = head ? head.getBoundingClientRect() : null
      return {
        name: (document.querySelector(".lc-detail-name")?.textContent || "").trim(),
        scrollTop: Math.round(s.scrollTop),
        verdictTop: box ? Math.round(box.top) : null,
      }
    })
    expect(after.name).toBe(chipName)
    expect(after.scrollTop).toBe(0)
    expect(after.verdictTop).not.toBeNull()
    expect(after.verdictTop as number).toBeGreaterThanOrEqual(0)
  })

  test("rollback ?nearbyrow=0 : la rangée disparaît, la fiche reste complète", async ({ page }) => {
    await stubFreshSatellite(page)
    await page.goto(BASE_URL + "/?nearbyrow=0", { waitUntil: "load", timeout: 60000 })
    await openFirstPinFiche(page)

    await expect(page.locator(".lc-detail").first()).toBeVisible()
    expect(await page.locator('[data-testid="lc-nearby-row"]').count()).toBe(0)
  })
})
