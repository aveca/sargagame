import { test, expect, type Page } from "@playwright/test"
import { stubFreshSatellite } from "./helpers/satellite-freshness"

/**
 * SARG-PE2027-D2-SEARCH-20261216-01 - recherche « Trouve ta plage ».
 *
 * DÉFAUT MESURÉ (cartographie Phase A/B, 390x844 et 1440, build local) : le
 * CTA principal de la carte ouvrait l'overlay TrouvePlage, mais la recherche
 * de la carte restait active DERRIÈRE l'overlay. Le bouton résultat
 * « Plage des Salines / Sainte-Anne » était mesuré à [162, 60, 202, 48] et
 * `elementFromPoint` à son centre renvoyait `DIV.sg-tp__hero` (le hero de
 * l'overlay) : clic Playwright impossible (timeout 8 s). Le CTA menait donc à
 * une impasse : aucune recherche utilisable dans le parcours.
 *
 * CONTRAT VERROUILLÉ ICI, aux deux viewports :
 *   1. le contenu derrière la modale est neutralisé (inert + aria-hidden) ;
 *   2. chaque résultat de la recherche de l'overlay est visible, >= 44 px,
 *      et `elementFromPoint` à son centre renvoie le bouton lui-même ;
 *   3. clic -> fiche de la plage ouverte ;
 *   4. clavier : Tab atteint le résultat, Entrée ouvre la fiche.
 *
 * Rollback : ?tpsearch=0 rend l'ancien panneau d'entrée.
 */

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

// La home charge la carte complète : sous charge CI (2 workers), l'ouverture
// peut dépasser les 30 s par défaut de Playwright.
test.describe.configure({ timeout: 90_000 })

async function openTrouvePlage(page: Page) {
  await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
  const cta = page.locator('[data-testid="cta-trouve-ta-plage"]')
  await expect(cta).toBeVisible({ timeout: 45000 })
  await cta.click()
  await expect(page.locator(".sg-trouve-plage")).toBeVisible({ timeout: 15000 })
}

async function searchSalines(page: Page) {
  const search = page.locator('[data-testid="trouve-plage-search"]')
  await expect(search).toBeVisible()
  await search.fill("Salines")
  const result = page.locator('[data-testid="trouve-plage-result"]').first()
  await expect(result).toBeVisible()
  return { search, result }
}

const viewports = [
  { name: "mobile-390x844", width: 390, height: 844 },
  { name: "desktop-1440x900", width: 1440, height: 900 },
]

for (const vp of viewports) {
  test.describe(`Trouve ta plage - recherche utilisable (${vp.name})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await stubFreshSatellite(page)
    })

    test("résultat visible, cliquable, tactile >= 44 px, et ouvre la fiche", async ({ page }) => {
      await openTrouvePlage(page)
      const { result } = await searchSalines(page)

      const box = await result.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.height, "cible tactile >= 44 px").toBeGreaterThanOrEqual(44)
      expect(box!.width, "cible tactile >= 44 px").toBeGreaterThanOrEqual(44)

      // Le point central du résultat appartient au bouton, jamais au hero.
      const hit = await result.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
      })
      expect(hit, "elementFromPoint au centre === bouton de résultat").toBe(true)

      // Clic réel (timeout court : le défaut mesuré était un timeout 8 s).
      await result.click({ timeout: 8000 })
      const card = page.locator('[data-testid="trouve-plage-result-card"]')
      await expect(card).toBeVisible()
      await expect(card).toContainText("Plage des Salines")
    })

    test("clavier : Tab atteint le résultat, Entrée ouvre la fiche", async ({ page }) => {
      await openTrouvePlage(page)
      const { search } = await searchSalines(page)

      await search.focus()
      // Depuis le champ : Tab -> effacer, Tab -> premier résultat.
      await page.keyboard.press("Tab")
      await page.keyboard.press("Tab")
      await expect
        .poll(async () => page.evaluate(() => document.activeElement?.getAttribute("data-testid")))
        .toBe("trouve-plage-result")

      await page.keyboard.press("Enter")
      await expect(page.locator('[data-testid="trouve-plage-result-card"]')).toBeVisible()
    })

    test("la recherche de la carte derrière la modale est neutralisée (inert)", async ({ page }) => {
      await openTrouvePlage(page)
      const state = await page.evaluate(() => {
        const input = document.querySelector('input[placeholder*="Chercher"]') as HTMLInputElement | null
        if (!input) return null
        input.focus()
        return {
          inert: !!input.closest("[inert]"),
          ariaHidden: !!input.closest('[aria-hidden="true"]'),
          focusable: document.activeElement === input,
        }
      })
      expect(state).not.toBeNull()
      expect(state!.inert, "le fond de page est inert sous la modale").toBe(true)
      expect(state!.ariaHidden, "le fond de page est aria-hidden sous la modale").toBe(true)
      expect(state!.focusable, "la recherche recouverte ne peut plus prendre le focus").toBe(false)
    })
  })
}
