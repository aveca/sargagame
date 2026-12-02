import { test, expect } from "@playwright/test"

/**
 * Preuve navigateur — Mollie on-site checkout (P0-1 fix).
 *
 * Objectif : vérifier que cliquer le CTA Premium ouvre l'étape de paiement
 * on-site (payStep) SANS bannière d'erreur Mollie, sur MQ et GP.
 *
 * Pour MQ/GP : passOnly=true → PassStorefront rend (pas de .pww-gobtn,
 * le CTA est un button inline texte "Débloquer →" / "Unlock →").
 *
 * Critères de succès :
 * 1. Le CTA est visible et cliquable
 * 2. Après clic, le panel de checkout s'ouvre (sg-modal-panel sg-v2-checkout-panel)
 * 3. Aucune bannière d'erreur Mollie n'apparaît (pas de div couleur #FFD9CC avec payError)
 * 4. Pas d'erreur JS critique liée à Mollie
 */
const BASE = process.env.PREVIEW_URL || "http://localhost:4175"

test.describe("Mollie on-site payment proof (MQ + GP)", () => {
  test.beforeEach(async ({ page }) => {
    // Nettoyer localStorage pour forcer isPremium=false et un état vierge
    await page.addInitScript(() => {
      try { localStorage.clear(); sessionStorage.clear() } catch (_) {}
    })
  })

  const runProof = async (page: any, regionPath: string, regionLabel: string) => {
    const jsErrors: string[] = []
    page.on("pageerror", (e) => jsErrors.push(e.message))
    page.on("console", (msg) => {
      if (msg.type() === "error") jsErrors.push(msg.text())
    })

    await page.goto(`${BASE}${regionPath}?paywall=1`, { waitUntil: "load", timeout: 60000 })

    // Le paywall PremiumModal doit apparaître (lazy chunk + deep-link handler)
    const modal = page.locator('[role="dialog"], .sg-modal-panel, .pww-wrap').first()
    await expect(modal).toBeVisible({ timeout: 30000 })

    // CTA Premium : tente .pww-gobtn (WorldPaywall) puis PassStorefront button
    let cta = page.locator(".pww-gobtn").first()
    if (!(await cta.isVisible({ timeout: 5000 }).catch(() => false))) {
      // PassStorefront : button avec texte "Débloquer →" / "Unlock →" / "Desbloquear →"
      cta = page.getByRole("button", { name: /Débloquer|Unlock|Desbloquear/ }).first()
    }
    await expect(cta).toBeVisible({ timeout: 10000 })

    // Clic CTA → ouverture du panel de paiement on-site (payStep)
    await cta.click()

    const checkoutPanel = page.locator(".sg-modal-panel.sg-v2-checkout-panel")
    await expect(checkoutPanel).toBeVisible({ timeout: 15000 })

    // Aucune bannière d'erreur Mollie (payError s'affiche en #FFD9CC)
    const errorBanner = page.locator('div[style*="FFD9CC"]').first()
    const errorVisible = await errorBanner.isVisible({ timeout: 3000 }).catch(() => false)
    expect(errorVisible).toBe(false)

    // Pas d'erreur JS liée à Mollie
    const mollieErrors = jsErrors.filter((e) =>
      /mollie|Mollie|checkout|cannot|failed/i.test(e)
    )
    expect(mollieErrors).toEqual([])

    // L'étape paiement est bien active
    const payStepActive = await page.evaluate(() => !!document.querySelector(".sg-modal-panel.sg-v2-checkout-panel"))
    expect(payStepActive).toBe(true)
  }

  test("MQ — ouverture paiement on-site sans erreur", async ({ page }) => {
    await runProof(page, "/", "Martinique (MQ)")
  })

  test("GP — ouverture paiement on-site sans erreur", async ({ page }) => {
    await runProof(page, "/gp/", "Guadeloupe (GP)")
  })
})
