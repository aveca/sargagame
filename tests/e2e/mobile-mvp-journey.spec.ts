import { test, expect, type Page } from "@playwright/test"
import { stubSatelliteAge } from "./helpers/satellite-freshness"
import { PASS_BASE_CENTS } from "../../src/lib/pricing.js"

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

/**
 * Checklist mobile MVP (iPhone 12 / Chromium, 390×844) — verrouille ce qu'un
 * client doit pouvoir faire à n'importe quelle heure du jour :
 *
 *  1. la fiche plage par URL directe se REND (jamais bloquée sur un écran de
 *     chargement) et garde son CTA d'alerte ;
 *  2. le paywall affiche les 3 passes aux prix de src/lib/pricing.js et le
 *     clic sur un pass ouvre l'étape de paiement avec « Payer » à l'écran ;
 *  3. avec une observation satellite VIEILLE (40 h), la fiche reste HONNÊTE
 *     (aucun verdict présenté comme actuel) et l'OFFRE reste OUVERTE
 *     (BUG-2026-015) : c'est l'état que le funnel existant ne couvrait pas,
 *     car il ne testait que la donnée fraîche stubbée.
 *
 * Aucun paiement réel : le parcours s'arrête à l'étape de paiement.
 */

function failOnPageErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  return errors
}

async function openPaywall(page: Page) {
  await page.goto(BASE_URL + "/?paywall=1", { waitUntil: "load", timeout: 60000 })
  const dialog = page.locator('[role="dialog"]').first()
  await expect(dialog).toBeVisible({ timeout: 20000 })
  return dialog
}

/** Boîte du premier bouton « Payer » (null s'il n'existe pas). */
async function payButtonBox(page: Page) {
  return page.getByRole("button", { name: /^Payer/ }).first().boundingBox()
}

test.describe("Checklist mobile MVP (390×844)", () => {
  test("fiche plage par URL : rendue, jamais bloquée sur un chargement, CTA d'alerte présent", async ({ page }) => {
    const errors = failOnPageErrors(page)
    await page.goto(BASE_URL + "/plages/anse-a-l-ane/", { waitUntil: "load", timeout: 60000 })

    const sheet = page.locator('[role="dialog"]').first()
    await expect(sheet).toBeVisible({ timeout: 20000 })
    // Contenu réel de la fiche = elle a fini de se rendre.
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Anse à l'Âne/i)
    await expect(sheet).toContainText(/Dernière observation satellite/i)
    // L'offre/alerte n'est jamais fermée par la fiche.
    await expect(page.getByRole("button", { name: /Activer mon alerte/i }).first()).toBeVisible({ timeout: 10000 })

    expect(errors.filter((e) => /mollie|payment/i.test(e))).toEqual([])
  })

  test("paywall : 3 passes au prix exact, clic → étape de paiement avec Payer à l'écran", async ({ page }) => {
    const dialog = await openPaywall(page)

    // Prix = source de vérité src/lib/pricing.js (jamais dupliqués ici).
    // Le prix vit dans l'aria-label du bouton (« Débloquer Pass 30 jours — 14,99 € »).
    for (const [key, title] of [["p30", "Pass 30 jours"], ["trip7", "Pass 7 jours"], ["season", "Pass Saison"]] as const) {
      await expect(dialog.getByRole("heading", { name: title, exact: true })).toBeVisible()
      const cents = PASS_BASE_CENTS[key].eur
      const label = (cents / 100).toFixed(2).replace(".", ",") + " €"
      await expect(dialog.getByRole("button", { name: `Débloquer ${title} — ${label}` })).toBeVisible()
    }

    await dialog.getByRole("button", { name: /Débloquer Pass 30 jours/ }).first().click()

    // L'étape de paiement doit s'ouvrir À L'ÉCRAN (pas seulement exister hors
    // écran par transform) : le bouton Payer est dans le viewport 390×844.
    const box = await payButtonBox(page)
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x).toBeLessThan(390)
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.y).toBeLessThan(844)
  })

  test("observation vieille de 40 h : fiche honnête, offre TOUJOURS ouverte", async ({ page }) => {
    await stubSatelliteAge(page, 40)

    await page.goto(BASE_URL + "/plages/anse-a-l-ane/", { waitUntil: "load", timeout: 60000 })
    const sheet = page.locator('[role="dialog"]').first()
    await expect(sheet).toBeVisible({ timeout: 20000 })

    // Honnêteté : la fiche annonce l'âge et suspend les prévisions.
    await expect(sheet).toContainText(/Dernière observation satellite/i)
    await expect(sheet).toContainText(/suspendues/i)
    // …et l'offre reste accessible malgré tout (BUG-2026-015).
    await expect(page.getByRole("button", { name: /Activer mon alerte/i }).first()).toBeVisible({ timeout: 10000 })

    // Le paywall lui-même reste ouvrable et vendable dans cet état.
    const dialog = await openPaywall(page)
    await expect(dialog.getByRole("button", { name: /Débloquer Pass 30 jours/ })).toBeVisible()
  })
})
