import { test, expect, type Page } from "@playwright/test"
import { stubFreshSatellite, stubSatelliteAge } from "./helpers/satellite-freshness"
import { dismissCookieBanner } from "./helpers/cookie-banner"

/**
 * SARG-PE2027-D4-MAP-20261216-01 - carte interactive décision, couche clavier.
 *
 * DÉFAUT MESURÉ avant (build local, 390x844) : le SVG de la carte contient
 * 53 <g> cliquables et ZÉRO élément focusable ; les 53 labels HTML sont tous en
 * `visibility:hidden` au repos. Un utilisateur clavier ou lecteur d'écran
 * n'avait donc AUCUNE plage atteignable ni nommée sur la carte.
 *
 * CONTRAT VERROUILLÉ ICI (les deux viewports) :
 *   1. un bouton nommé par plage existe, cible 44 px, UN SEUL arrêt de tabulation
 *      (roving) ;
 *   2. les flèches déplacent le focus réel, Entrée ouvre la fiche ;
 *   3. en état DATÉ (12–36 h) le nom accessible annonce l'âge de l'observation,
 *      jamais le mot du verdict courant ;
 *   4. les labels pointeur ne sont plus des doublons d'arrêt de tabulation ;
 *   5. rollback ?mappinkbd=0 : ancien markup restauré (0 bouton clavier).
 *
 * La fraîcheur satellite est épinglée par le helper partagé : les statuts par
 * plage restent ceux du build, seule l'horloge de l'observation est alignée.
 */

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"
const VERDICT_WORDS = /(Propre|Modéré|À éviter|Clean|Moderate|Avoid|Limpia|Moderado|Evitar)/

test.describe.configure({ timeout: 90_000 })

async function gotoMap(page: Page, search = "") {
  await page.goto(BASE_URL + "/" + search, { waitUntil: "load", timeout: 60000 })
  await dismissCookieBanner(page)
  // Les labels existent dans TOUS les modes (y compris rollback) : ancre stable.
  await expect(page.locator(".sg-maplabel").first()).toBeAttached({ timeout: 45000 })
}

async function firstPin(page: Page) {
  const pin = page.locator("[data-wm-pin]").first()
  await expect(pin).toBeAttached({ timeout: 15000 })
  return pin
}

const viewports = [
  { name: "mobile-390x844", width: 390, height: 844 },
  { name: "desktop-1440x900", width: 1440, height: 900 },
]

for (const vp of viewports) {
  test.describe(`Carte - clavier/lecteur d'écran (${vp.name})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await stubFreshSatellite(page)
    })

    test("un seul arrêt de tabulation, cible 44 px, flèches + Entrée ouvrent la fiche", async ({ page }) => {
      await gotoMap(page)
      const first = await firstPin(page)

      const pins = page.locator("[data-wm-pin]")
      expect(await pins.count(), "toutes les plages sont dans la couche").toBeGreaterThan(2)

      // Roving tabindex : un seul pin est tabbable.
      expect(await page.locator('[data-wm-pin][tabindex="0"]').count()).toBe(1)

      // Cible 44 px (exigence du contrat d'accessibilité).
      const box = await first.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)

      // Nom accessible non vide.
      const label = await first.getAttribute("aria-label")
      expect(label && label.length).toBeGreaterThan(3)

      // Flèche droite -> focus réel déplacé sur le pin suivant.
      await first.focus()
      const firstId = await page.evaluate(() => document.activeElement?.getAttribute("data-wm-pin"))
      await page.keyboard.press("ArrowRight")
      const secondId = await page.evaluate(() => document.activeElement?.getAttribute("data-wm-pin"))
      expect(secondId).not.toBe(firstId)
      expect(secondId).toBeTruthy()

      // Entrée (activation native du bouton) -> fiche ouverte.
      await page.keyboard.press("Enter")
      await expect(page.locator('[role="dialog"]').first()).toBeVisible({ timeout: 20000 })
    })

    test("les labels pointeur ne sont plus des doublons d'arrêt de tabulation", async ({ page }) => {
      await gotoMap(page)
      expect(await page.locator('.sg-maplabel[tabindex="0"]').count()).toBe(0)
    })

    test("état DATÉ (12–36 h) : le nom accessible dit l'âge, jamais le verdict courant", async ({ page }) => {
      // Ré-épinglage à 34 h AVANT navigation : dernier état observé, pas un verdict actuel.
      await page.unroute("**/api/copernicus/sargassum.json*").catch(() => {})
      await stubSatelliteAge(page, 34)
      await gotoMap(page)
      const first = await firstPin(page)

      const label = (await first.getAttribute("aria-label")) || ""
      expect(label, "l'âge de l'observation est annoncé").toMatch(/il y a/i)
      expect(label, "aucun mot de verdict courant réutilisé").not.toMatch(VERDICT_WORDS)
    })

    test("rollback ?mappinkbd=0 : ancien markup restauré", async ({ page }) => {
      await gotoMap(page, "?mappinkbd=0")
      expect(await page.locator("[data-wm-pin]").count()).toBe(0)
      expect(await page.locator('.sg-maplabel[tabindex="0"]').count()).toBeGreaterThan(0)
    })
  })
}
