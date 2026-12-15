import { test, expect } from "@playwright/test"

/**
 * SARG-FRONT-LOOP-20261216-01 (itération 4) — dialogue « Trouve ta plage ».
 *
 * Défaut mesuré : `role="dialog" aria-modal="true"` sans gestion du focus.
 * Le clavier tabulait derrière le dialogue, Échap ne fermait pas, et le focus
 * n'était pas rendu au CTA à la fermeture.
 *
 * Contrat : focus initial DANS le dialogue, Tab piégé, Échap ferme,
 * focus rendu au déclencheur.
 */

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

test.describe("Trouve ta plage - dialogue accessible", () => {
  test("focus piege, Echap ferme, focus rendu au declencheur", async ({ page }) => {
    await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
    const cta = page.locator('[data-testid="cta-trouve-ta-plage"]')
    await expect(cta).toBeVisible({ timeout: 30000 })
    // Parcours CLAVIER (le contrat porte sur les utilisateurs clavier/AT : un tap
    // tactile ne déplace pas le focus, il n'y a donc rien à rendre à la fermeture).
    await cta.focus()
    await page.keyboard.press("Enter")
    const dialog = page.locator(".sg-trouve-plage")
    await expect(dialog).toBeVisible({ timeout: 15000 })

    // 1. focus initial dans le dialogue
    await expect
      .poll(async () => page.evaluate(() => !!document.activeElement?.closest?.(".sg-trouve-plage")), { timeout: 5000 })
      .toBe(true)

    // 2. Tab reste piege dans le dialogue (on boucle au-dela du nombre de focusables)
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab")
      const inside = await page.evaluate(() => !!document.activeElement?.closest?.(".sg-trouve-plage"))
      expect(inside, `focus sorti du dialogue au Tab ${i + 1}`).toBe(true)
    }

    // 3. Echap ferme le dialogue
    await page.keyboard.press("Escape")
    await expect(dialog).toHaveCount(0, { timeout: 10000 })

    // 4. focus rendu au declencheur
    await expect
      .poll(async () => page.evaluate(() => document.activeElement?.getAttribute?.("data-testid")), { timeout: 5000 })
      .toBe("cta-trouve-ta-plage")
  })
})
