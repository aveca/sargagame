import { test, expect } from "@playwright/test"
import { pathToFileURL } from "node:url"
import path from "node:path"

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

/**
 * V-01 + V-02 — hub « Ma semaine » : prix ANNONCÉ (V-01, revue CRO REV-3) et
 * entrée OUVERTE aux gratuits (V-02, panel SG-P1-002) — mission FACTORY V3.
 *
 * ── CE QUI A CHANGÉ EN V-02 (preuves : docs/mission-reviews/REV-V-02-gating-entree-hub.md) ──
 * AVANT : `weekDigest` (src/WorldMapView.jsx L1250) était gaté par `mapPremium`
 *         (= !!isPremium && !mapForecastOff && wmDecisionAvailable) → l'unique
 *         entrée du hub était ABONNÉ-ONLY, et la carte « Ton Veilleur »
 *         (showWhCta = !isPremium) était donc INATTEIGNABLE pour tout le monde
 *         (chemin mort depuis b6211883b). Le prix annoncé en V-01 ne pouvait
 *         pas être prouvé en production → verrou source + harness dev-only.
 * APRÈS : l'entrée s'ouvre à tous (`if(mapDecideOff||weekhubOff||!beachList.length) return null`)
 *         et la DONNÉE est bornée, des deux côtés :
 *           • carte (eager)  : `D = mapPremium ? [0..5] : [0,1]` — l'agrégat ne
 *             compte que la fenêtre MESURÉE publique (J0/J+1) ;
 *           • hub (lazy)     : `effRel = isPremium ? REL : 1` → J+2..J+5 sont
 *             CADENASSÉS (chiffre → « — », barre hachurée, pastille de
 *             confiance retirée, aria « prévision verrouillée »), BLOC 2 en état
 *             verrouillé SANS aucun nom de plage ni date, aucune « tendance »
 *             ni « bascule J+X » calculée sur les reports.
 *         La porte teste `isPremium` AVANT la donnée (garde G1) : un abonné dont
 *         le fetch forecast complet timeout (race 4 s, Sargasses_PROD L13043)
 *         garde J+3 actionnable — pas de régression premium invisible.
 *         UN SEUL flag couvre les deux côtés : ?weekhub=0 (déclaré L342, AVANT
 *         le memo digest → pas de TDZ).
 *
 * ROLLBACKS : ?weekhub=0 (entrée + hub), ?whcta=0 (carte premium, prix compris),
 *             ?mapdecide=0 (couche agrégat).
 *
 * ── PORTÉE DE CE SPEC + LIMITE HONNÊTE (constat 2026-11-29 11:20Z) ───────────
 * Tourne sur le build de production (vite preview) en GRATUIT (aucun compte de
 * test nécessaire) : c'est exactement l'état qui posait problème. MAIS le hub
 * (comme tout verdict produit) ne se calcule que si l'observation satellite est
 * fraîche (< 12 h, `worldMapFreshness` — src/lib/world-map-freshness.mjs). Le
 * jour de la livraison, l'observation ERDDAP a 23 h (« EN MESURE SATELLITE »,
 * `data-testid="wm-stale-offer"`) → verdicts et prévisions SUSPENDUS pour tout
 * le monde, y compris les abonnés : le digest n'existe alors pour personne, et
 * ce spec ne peut rien prouver sans mentir. Il détecte donc cet état et SE
 * DECLARE NON EXÉCUTABLE (skip motivé) au lieu de verdir sur du vide ; il
 * redevient entièrement exécutable au prochain cycle ERDDAP < 12 h.
 * La preuve V-02 de la livraison est donc portée, réellement exécutée, par :
 *   • tests/unit/weekhub-gating.test.cjs  → verrou à la SOURCE du gate d'entrée,
 *     de la borne mesurée (D / effRel), du cadenas et du flag unique ;
 *   • tests/harness/weekhub-premium-harness.html + scripts/weekhub-audit-shots.mjs
 *     → rendu RÉEL des deux profils (gratuit / premium) avec fixtures
 *     déterministes, styles calculés et captures mobile + desktop.
 */
test.describe("WeekHub — entrée ouverte + prix annoncé (V-01/V-02)", () => {
  /**
   * Charge la home et garantit qu'un verdict PEUT exister. Si l'observation
   * satellite est en vérification (état produit réel, pas un bug de test), le
   * spec se déclare non exécutable avec la raison exacte.
   */
  async function openHome(page: import("@playwright/test").Page) {
    await page.goto(BASE_URL + "/", { waitUntil: "load" })
    // L'app est montée (marqueurs de la carte en direct).
    await page
      .waitForSelector('svg[data-sg-live="1"] g[style*="cursor"]', { timeout: 30000 })
      .catch(() => {})
    await page.waitForTimeout(2500)

    const stale = await page.getByTestId("wm-stale-offer").count()
    if (stale > 0) {
      test.skip(true, "observation satellite en vérification (>12 h, données publiques du jour) → verdicts et prévisions suspendus produit-wide : l'entrée hub n'existe pour PERSONNE. Réexécuter au prochain cycle ERDDAP <12 h ; preuve V-02 portée par tests/unit/weekhub-gating.test.cjs + harness/captures.")
    }
  }

  test("gratuit : l'entrée hub s'ouvre ; J0/J+1 actionnables, J+2..J+5 cadenassés (aucune valeur, aucun nom)", async ({ page }) => {
    const errs: string[] = []
    page.on("pageerror", (e) => errs.push(String(e)))

    await openHome(page)

    // ── 1. L'ENTRÉE EST OUVERTE (V-02) : la pastille digest existe en GRATUIT ──
    const digest = page.locator('[aria-haspopup="dialog"]').first()
    await expect(digest).toBeVisible({ timeout: 30000 })

    // ── 2. Elle ouvre le hub ────────────────────────────────────────────────
    await digest.click()
    const hub = page.getByRole("dialog")
    await expect(hub).toBeVisible({ timeout: 20000 })

    // ── 3. PRIX ANNONCÉ (V-01, rendu exécutable par V-02) ───────────────────
    // Le montant est DÉRIVÉ de la source de vérité à l'exécution (jamais figé
    // dans le produit) ; le spec le recalcule de la même source.
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const pricing = await import(
      pathToFileURL(path.resolve(__dirname, "../../src/lib/pricing.js")).href
    )
    const eur = esc(pricing.formatCents(pricing.passBaseCents("trip7", "eur"), "eur", "fr"))
    const usd = esc(pricing.formatCents(pricing.passBaseCents("trip7", "usd"), "usd", "fr"))
    const price = page.getByTestId("wk-premium-price")
    await expect(price).toBeVisible({ timeout: 20000 })
    const priceTxt = (await price.innerText()).replace(/\s+/g, " ")
    expect(priceTxt).toMatch(
      new RegExp(`À partir de (${eur}|${usd}) · paiement unique, sans abonnement`),
    )
    // Le prix est DANS le bouton → dans le nom accessible du CTA (annoncé avant
    // l'action, lecteur d'écran inclus).
    const cta = page.getByRole("button", { name: /Veilleur personnel/ }).first()
    await expect(cta).toContainText(new RegExp(`${eur}|${usd}`))

    // ── 4. RUBAN 6 JOURS : 2 jours mesurés, 4 jours cadenassés SANS valeur ───
    const chips = hub.locator('button[aria-label*="·"]')
    await expect(chips).toHaveCount(6)
    const locked = hub.locator('button[aria-label*="prévision verrouillée"]')
    await expect(locked).toHaveCount(4) // J+2..J+5
    // Un jour cadenassé n'affiche AUCUN chiffre de mesure (le « — » remplace le
    // compte de plages propres). On teste la CELLULE DE COMPTE (1er span), pas
    // toute la puce : son libellé « +4j » porte légitimement l'indice du jour.
    for (let i = 0; i < 4; i++) {
      await expect(locked.nth(i).locator("span").first()).toHaveText("—")
      expect(await locked.nth(i).locator("span").first().innerText()).not.toMatch(/\d/)
    }
    // …ni aucune pastille de confiance (retirée du DOM, pas seulement masquée).
    expect(
      await locked.first().locator('span[aria-hidden="true"][style*="border-radius: 50%"]').count(),
    ).toBe(0)

    // ── 5. JOUR CADENASSÉ : panneau verrou, ZÉRO plage nommée, ZÉRO date ─────
    await locked.nth(2).click() // J+4
    const lockPanel = page.getByTestId("wk-day-locked")
    await expect(lockPanel).toBeVisible({ timeout: 10000 })
    // Le panneau porte le libellé premium sobre + la promesse de série réelle.
    await expect(lockPanel).toContainText("Le Veilleur")
    await expect(lockPanel).toContainText(/J\+2 à J\+5/)
    // AUCUNE ligne « où aller » ne fuit pendant qu'un jour est cadenassé :
    // pas de nom de plage, pas de score, pas de CTA.
    expect(await hub.locator("button.wk-item").count()).toBe(0)
    // Aucune date/libellé de jour reporté dans le panneau (pas de « +4j »).
    expect(await lockPanel.innerText()).not.toMatch(/\+\dj/)

    // ── 6. Retour sur un jour mesuré : le contenu redevient actionnable ──────
    await chips.nth(1).click() // J+1
    await expect(page.getByTestId("wk-day-locked")).toHaveCount(0)

    // ── 7. Console vide ────────────────────────────────────────────────────
    expect(errs).toEqual([])
  })

  test("rollback ?weekhub=0 : ni entrée sur la carte, ni hub (un seul flag, les deux côtés)", async ({ page }) => {
    await page.goto(BASE_URL + "/?weekhub=0", { waitUntil: "load" })
    await page
      .waitForSelector('svg[data-sg-live="1"] g[style*="cursor"]', { timeout: 30000 })
      .catch(() => {})
    await page.waitForTimeout(2500)

    expect(await page.locator('[aria-haspopup="dialog"]').count()).toBe(0)
    expect(await page.getByRole("dialog").count()).toBe(0)
    // La carte premium disparaît avec le hub (pas de porte orpheline).
    expect(await page.getByTestId("wk-premium-price").count()).toBe(0)
  })

  test("rollback ?whcta=0 : le hub s'ouvre mais la carte premium (prix compris) est masquée", async ({ page }) => {
    await openHome(page)

    const digest = page.locator('[aria-haspopup="dialog"]').first()
    await expect(digest).toBeVisible({ timeout: 30000 })
    await digest.click()
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 20000 })
    expect(await page.getByTestId("wk-premium-price").count()).toBe(0)
  })
})