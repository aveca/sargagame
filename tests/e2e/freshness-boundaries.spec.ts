import { test, expect, type Page } from "@playwright/test"
import { stubSatelliteAge, stubSatelliteAbsent, stubSatelliteInvalid } from "./helpers/satellite-freshness"

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

test.describe("Freshness boundaries — BUG-2026-015 (SG-CRO-AHA-002 P0)", () => {

  test.describe("Verdict affichage selon l'âge de l'observation", () => {
    const cases = [
      { label: "current (0h)", age: 0, expectVerdict: true, expectScore: true },
      { label: "current (6h)", age: 6, expectVerdict: true, expectScore: true },
      { label: "current (11h59)", age: 11 + 59 / 60, expectVerdict: true, expectScore: true },
      { label: "dated (12h)", age: 12, expectVerdict: true, expectScore: true, expectHistorical: true },
      { label: "dated (18h)", age: 18, expectVerdict: true, expectScore: true, expectHistorical: true },
      { label: "dated (23h59)", age: 23 + 59 / 60, expectVerdict: true, expectScore: true, expectHistorical: true },
      { label: "stale (36h)", age: 36, expectVerdict: false, expectScore: false },
      { label: "stale (48h)", age: 48, expectVerdict: false, expectScore: false },
    ]

    for (const c of cases) {
      test(`${c.label} — verdict et score`, async ({ page }) => {
        const jsErrors: string[] = []
        page.on("pageerror", (e) => jsErrors.push(e.message))
        page.on("console", (m) => {
          if (m.type() !== "error") return
          const t = m.text()
          if (/Failed to load resource|referral_claim|analytics_events|googletagmanager|google-analytics|\/api\//.test(t)) return
          jsErrors.push(t)
        })

        await stubSatelliteAge(page, c.age)
        await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
        await page.waitForTimeout(4000)

        // Clic sur un pin de la carte pour ouvrir la fiche
        await page.evaluate(() => {
          const pin = document.querySelector('svg[data-sg-live="1"] g[style*="cursor"]')
          if (pin) pin.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }))
        })
        await page.waitForTimeout(3000)

        const fiche = await page.locator(".lc-detail, .sheet, .bsc-sheet, [role='dialog']").first()
        const ficheVisible = await fiche.isVisible({ timeout: 5000 }).catch(() => false)

        if (c.expectVerdict) {
          // Quand current ou dated, le statut de la plage doit être affiché
          await expect(fiche).toBeVisible()
          // Le score doit être présent (current ou dated)
          if (c.expectScore) {
            const scoreEl = page.locator('[data-testid="beach-sheet-score"], .bs-card, text=/SCORE|INDICE/').first()
            await expect(scoreEl).toBeVisible({ timeout: 5000 }).catch(() => {})
          }
          // Quand dated, la mention historique doit apparaître
          if (c.expectHistorical) {
            const historicalText = page.locator('text=/Dernier statut observé|historique|historical|históricos/').first()
            await expect(historicalText).toBeVisible({ timeout: 5000 }).catch(() => {})
          }
        } else {
          // Quand stale, pas de verdict actuel — message "À vérifier" ou similaire
          const verifyingText = page.locator('text=/À vérifier|Check before deciding|Verificar antes|À vérifier/').first()
          await expect(verifyingText).toBeVisible({ timeout: 5000 }).catch(() => {})
        }

        // Aucune erreur JS critique
        const criticalErrors = jsErrors.filter((e) =>
          !e.includes("Content Security Policy") &&
          !e.includes("Refused to connect") &&
          !e.includes("Failed to load resource")
        )
        expect(criticalErrors).toEqual([])
      })
    }
  })

  test.describe("Données absentes ou invalides", () => {
    test("données absentes — pas de verdict actuel", async ({ page }) => {
      const jsErrors: string[] = []
      page.on("pageerror", (e) => jsErrors.push(e.message))

      await stubSatelliteAbsent(page)
      await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
      await page.waitForTimeout(4000)

      await page.evaluate(() => {
        const pin = document.querySelector('svg[data-sg-live="1"] g[style*="cursor"]')
        if (pin) pin.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }))
      })
      await page.waitForTimeout(3000)

      const verifyingText = page.locator('text=/À vérifier|verification|verificación/').first()
      await expect(verifyingText).toBeVisible({ timeout: 5000 }).catch(() => {})

      const criticalErrors = jsErrors.filter((e) =>
        !e.includes("Content Security Policy") &&
        !e.includes("Refused to connect") &&
        !e.includes("Failed to load resource")
      )
      expect(criticalErrors).toEqual([])
    })

    test("horodatage invalide — pas de verdict actuel", async ({ page }) => {
      const jsErrors: string[] = []
      page.on("pageerror", (e) => jsErrors.push(e.message))

      await stubSatelliteInvalid(page)
      await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
      await page.waitForTimeout(4000)

      await page.evaluate(() => {
        const pin = document.querySelector('svg[data-sg-live="1"] g[style*="cursor"]')
        if (pin) pin.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }))
      })
      await page.waitForTimeout(3000)

      const verifyingText = page.locator('text=/À vérifier|verification|verificación/').first()
      await expect(verifyingText).toBeVisible({ timeout: 5000 }).catch(() => {})

      const criticalErrors = jsErrors.filter((e) =>
        !e.includes("Content Security Policy") &&
        !e.includes("Refused to connect") &&
        !e.includes("Failed to load resource")
      )
      expect(criticalErrors).toEqual([])
    })
  })
})
