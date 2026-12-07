import { test, expect } from "@playwright/test"
import { stubFreshSatellite } from "./helpers/satellite-freshness"
import { dismissCookieBanner } from "./helpers/cookie-banner"

/**
 * lead-sink-ack.spec.ts — non-régression du défaut #1622 → #1633.
 *
 * DÉFAUT RÉEL : le parcours E2E #1622 a exposé un HTTP 500 sur le sink Apps
 * Script (`/macros/s/.../exec`). Les captures email du SPA POSTaient en
 * `no-cors` (réponse opaque : un 500 y est indiscernable d'un succès) puis
 * affichaient « C'est fait ! » QUOI QU'IL ARRIVE — et `localStorage.sg_email`
 * masquait définitivement le formulaire. Lead perdu, croyance de succès.
 *
 * CE QUE CE SPEC GARDE (surface hub /alertes/, la plus déterministe) :
 *   1. sink en 500    → AUCUN succès affiché, formulaire CONSERVÉ, message
 *                       honnête, `sg_email` NON posé (réessai possible).
 *   2. sink qui confirme {ok:true} → succès affiché, `sg_email` posé.
 *   3. sink muet (timeout) → même échec honnête, pas de spinner infini.
 *
 * Le contrat module-level (raisons network/timeout/http/invalid_json/
 * not_saved, messages FR/EN/ES, rollback ?leadack=0) est verrouillé par
 * `tests/unit/lead-sink-ack.test.cjs` ; le contrat des TROIS surfaces (hero,
 * fiche plage, hub) y est aussi asserté sur la source.
 *
 * DEUX CHOIX DE HARNAIS ASSUMÉS (documentés, pas des contournements de prod) :
 *   • `serviceWorkers: "block"` — le SW du site proxifie `fetch` : une requête
 *     ré-émise par le worker n'est PAS vue par `page.route` (limitation
 *     Playwright documentée), le stub serait ignoré et le test neroulerait
 *     pas le code corrigé. Aucun autre spec n'a besoin du SW ici.
 *   • soumission par touche Entrée — le bandeau cookies et le hero flottant
 *     superposent le bouton « S'inscrire » ; `click()` expire en timeout sans
 *     rien tester du correctif.
 */

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"
// Le sink Apps Script répond par un 302 vers script.googleusercontent.com
// (/macros/echo) : intercepter les DEUX hôtes, sinon la redirection s'échappe
// du stub et la vraie production répond à la place (faux test).
const SINK_URL_RE = /script\.google/
// Le vrai sink répond `Access-Control-Allow-Origin: *` : sans cet en-tête, une
// réponse stubée en `mode:"cors"` est bloquée par le navigateur (échec réseau,
// pas le comportement testé).
const CORS = { "Access-Control-Allow-Origin": "*" }

/** Sélecteurs du hub — stables quelle que soit la langue (rôles ARIA). */
const emailInput = "form input[type='email']"
const HONEST_MSG = /n'a pas abouti|did not go through|no se completó/i
const SUCCESS_MSG = /C'est fait|You're in|¡Listo/i

test.use({ serviceWorkers: "block" })

test.describe("Capture email — accusé réel du sink (#1633)", () => {
  test("sink en 500 : aucun succès affiché, formulaire conservé, rien enregistré", async ({ page }) => {
    await stubFreshSatellite(page)

    let posts = 0
    await page.route(SINK_URL_RE, async (route) => {
      const req = route.request()
      if (req.method() === "POST") {
        posts++
        // Le défaut observé le 2026-12-03 : le sink répond 500.
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          headers: CORS,
          body: JSON.stringify({ error: "boom" }),
        })
      } else {
        // GET ?action=beach_reports (signalements communautaires) — inoffensif.
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: CORS,
          body: JSON.stringify({ reports: {} }),
        })
      }
    })

    await page.goto(BASE_URL + "/alertes/", { waitUntil: "load" })
    const input = page.locator(emailInput)
    await expect(input).toBeVisible({ timeout: 30000 })
    // Le bandeau cookies (non bloquant mais superposé) intercepterait un clic.
    await dismissCookieBanner(page)

    await input.fill("plage-test@exemple.com")
    await input.press("Enter")

    // Échec honnête : message explicite, AUCUN texte de succès sur la page.
    await expect(page.getByText(HONEST_MSG)).toBeVisible({ timeout: 15000 })
    await expect(page.getByText(SUCCESS_MSG)).toHaveCount(0)
    // Le formulaire reste (l'utilisateur peut réessayer) — pas de masque définitif.
    await expect(input).toBeVisible()
    // Et surtout : rien n'est marqué comme enregistré côté client.
    expect(await page.evaluate(() => localStorage.getItem("sg_email"))).toBeNull()
    expect(posts).toBe(1)
  })

  test("sink qui confirme {ok:true} : succès affiché, email enregistré", async ({ page }) => {
    await stubFreshSatellite(page)

    let posts = 0
    await page.route(SINK_URL_RE, async (route) => {
      const req = route.request()
      if (req.method() === "POST") {
        posts++
        // Réponse RÉELLE du sink observée en production (#1633) : {ok:true,...}
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: CORS,
          body: JSON.stringify({ ok: true, action: "analytics_event_saved" }),
        })
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: CORS,
          body: JSON.stringify({ reports: {} }),
        })
      }
    })

    await page.goto(BASE_URL + "/alertes/", { waitUntil: "load" })
    const input = page.locator(emailInput)
    await expect(input).toBeVisible({ timeout: 30000 })
    await dismissCookieBanner(page)

    await input.fill("plage-ok@exemple.com")
    await input.press("Enter")

    await expect(page.getByText(SUCCESS_MSG)).toBeVisible({ timeout: 15000 })
    expect(await page.evaluate(() => localStorage.getItem("sg_email"))).toBe("plage-ok@exemple.com")
    expect(posts).toBe(1)
  })

  test("sink muet (timeout) : échec honnête, pas de spinner infini", async ({ page }) => {
    await stubFreshSatellite(page)

    await page.route(SINK_URL_RE, async (route) => {
      const req = route.request()
      if (req.method() === "POST") {
        // Ne répond JAMAIS : le budget de 9 s du module doit prendre le relais.
        return new Promise(() => {})
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: CORS,
        body: JSON.stringify({ reports: {} }),
      })
    })

    await page.goto(BASE_URL + "/alertes/", { waitUntil: "load" })
    const input = page.locator(emailInput)
    await expect(input).toBeVisible({ timeout: 30000 })
    await dismissCookieBanner(page)

    await input.fill("plage-timeout@exemple.com")
    await input.press("Enter")

    // Le message honnête arrive (borné par le timeout du module), jamais un
    // succès, et le formulaire reste utilisable pour un réessai manuel.
    await expect(page.getByText(HONEST_MSG)).toBeVisible({ timeout: 20000 })
    await expect(page.getByText(SUCCESS_MSG)).toHaveCount(0)
    await expect(input).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem("sg_email"))).toBeNull()
  })
})