import { test, expect, type Page } from "@playwright/test"
import { stubSatelliteAge } from "./helpers/satellite-freshness"

/**
 * SARG-AFAI-DATED-LAYER-20261210-01 — preuve navigateur (iPhone 12, 390×844).
 *
 * La couche AFAI (champ de sargasses au large) doit rester VISIBLE en état daté
 * 12–36 h quand la grille porte un horodatage d'observation valide, et rester
 * MASQUÉE hors fenêtre ou sans horodatage. Elle n'est jamais présentée comme
 * actuelle : opacité réduite + horloge « il y a X h ».
 */
const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

/** Sert la grille RÉELLE du build en ajustant UNIQUEMENT son horodatage d'observation. */
async function stubAfaiGridAge(page: Page, ageHours: number | null) {
  await page.route("**/api/copernicus/sargassum-grid.json*", async (route) => {
    const response = await route.fetch()
    let body: any = {}
    try {
      body = await response.json()
    } catch {
      body = {}
    }
    if (ageHours == null) delete body.erddapTimestamp
    else body.erddapTimestamp = new Date(Date.now() - ageHours * 3_600_000).toISOString()
    await route.fulfill({ response, json: body })
  })
}

const gridState = (page: Page) => page.locator("[data-afai-grid-state]").first()

test.describe("Couche AFAI datée 12–36 h", () => {
  for (const c of [
    { age: 2, mode: "current", chip: false, opacity: "1" },
    { age: 20, mode: "dated", chip: true, opacity: "0.5" },
    { age: 40, mode: "hidden", chip: false, opacity: "0" },
  ]) {
    test(`${c.age} h → ${c.mode}`, async ({ page }) => {
      await stubSatelliteAge(page, c.age)
      await stubAfaiGridAge(page, c.age)
      await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
      await page.waitForTimeout(4000)

      await expect(gridState(page)).toHaveAttribute("data-afai-grid-state", c.mode)
      await expect(gridState(page)).toHaveAttribute("opacity", c.opacity)

      const chip = page.locator('[data-testid="wm-afai-dated"]')
      if (c.chip) {
        await expect(chip).toBeVisible()
        await expect(chip).toContainText(/il y a 20 h|20h ago|hace 20 h/)
        await expect(chip).not.toContainText(/actuel|aujourd'hui|today|current/i)
      } else {
        await expect(chip).toHaveCount(0)
      }
    })
  }

  test("grille sans horodatage → masquée (fail-safe)", async ({ page }) => {
    await stubSatelliteAge(page, 20)
    await stubAfaiGridAge(page, null)
    await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
    await page.waitForTimeout(4000)
    await expect(gridState(page)).toHaveAttribute("data-afai-grid-state", "hidden")
    await expect(page.locator('[data-testid="wm-afai-dated"]')).toHaveCount(0)
  })

  test("rollback ?afaigrid=0 → masquée même à 20 h", async ({ page }) => {
    await stubSatelliteAge(page, 20)
    await stubAfaiGridAge(page, 20)
    await page.goto(BASE_URL + "/?afaigrid=0", { waitUntil: "load", timeout: 60000 })
    await page.waitForTimeout(4000)
    await expect(gridState(page)).toHaveAttribute("data-afai-grid-state", "hidden")
    await expect(page.locator('[data-testid="wm-afai-dated"]')).toHaveCount(0)
  })
})
