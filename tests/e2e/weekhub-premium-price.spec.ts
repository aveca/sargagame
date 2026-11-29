import { test, expect } from "@playwright/test"

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

/**
 * V-01 — prix ANNONCÉ sur la carte « Ton Veilleur personnel » du hub « Ma semaine »
 * (revue CRO REV-3, mission SG-P1-002) : le montant n'était découvert qu'après
 * ouverture du paywall — le clic engageait avant de savoir.
 *
 * CORRECTIF : la carte annonce le prix d'entrée (pass trip7), DÉRIVÉ À L'EXÉCUTION
 * de src/lib/pricing.js (source de vérité client, miroir du worker de paiement
 * sg-payments, parité verrouillée par tests/unit/price-parity.test.cjs) et de la
 * devise de la région (MQ/GP = EUR, régions US = USD). Aucun montant figé.
 * Rollback : ?whcta=0 masque la carte entière, prix compris.
 *
 * ── RÉALITÉ PRODUIT VÉRIFIÉ (2026-11-29) ─────────────────────────────────────
 * L'unique entrée du hub est la pastille digest (src/WorldMapView.jsx L2190-2196),
 * gatée par `mapPremium = !!isPremium && !mapForecastOff && wmDecisionAvailable`
 * → ABONNÉ-ONLY. La carte est, elle, rendue pour
 * `showWhCta = !!onPremium && !isPremium && !whctaOff` (src/WeekHub.jsx L196)
 * → NON-ABONNÉ ONLY. AUCUN état utilisateur réel ne peut donc voir cette carte :
 * le chemin est mort depuis sa création (b6211883b — le gate mapPremiumExistait
 * déjà). Ouvrir l'entrée exposerait la prévision J+1..6 : cette donnée est RÉELLE
 * et déjà présente dans beachList pour tout le monde (verrou d'affichage seule-
 * ment, cf. WorldMapView L487-492). → décision data-gating = mission V-02
 * SÉPARÉE (docs/mission-reviews/REV-V-01-weekhub-price.md).
 *
 * Ce spec verrouille donc DEUX choses :
 *   1. NON-EXPOSITION (exécutable ici) : en gratuit, aucun digest, aucun hub,
 *      aucune carte premium → la prévision premium ne fuit pas par un hack de test.
 *   2. PRIX ANNONCÉ : verrouillé à la SOURCE par tests/unit/weekhub-premium-price.test.cjs
 *      + preuve visuelle par le harness tests/harness/weekhub-premium-harness.html
 *      (script scripts/weekhub-audit-shots.mjs sur serveur dev — Playwright tourne
 *      sur le build de production via vite preview, où le harness n'existe pas et
 *      où la carte est inatteignable). Le test E2E du prix ci-dessous sera activé
 *      quand V-02 ouvrira l'entrée du hub.
 */
test.describe("WeekHub — carte premium « Ton Veilleur personnel » (V-01)", () => {
  test("gratuit : ni pastille digest, ni hub, ni carte premium — la prévision J+1..6 n'est pas exposée", async ({ page }) => {
    const errs: string[] = []
    page.on("pageerror", (e) => errs.push(String(e)))

    await page.goto(BASE_URL + "/", { waitUntil: "load" })
    // L'app est montée (marqueurs de la carte en direct).
    await page
      .waitForSelector('svg[data-sg-live="1"] g[style*="cursor"]', { timeout: 30000 })
      .catch(() => {})
    // Laisse la carte peindre : la pastille digest n'existe que si isPremium.
    await page.waitForTimeout(1500)

    // Aucune entrée hub montée pour un gratuit (verrou data-gating J+1..6).
    expect(await page.locator('[aria-haspopup="dialog"]').count()).toBe(0)
    expect(await page.locator('[role="dialog"]').count()).toBe(0)
    // La carte premium (et son prix) n'existe nulle part dans le DOM gratuit.
    expect(await page.getByTestId("wk-premium-price").count()).toBe(0)
    expect(errs).toEqual([])
  })

  test("prix annoncé : la carte affiche « À partir de 7,99 € · paiement unique, sans abonnement » (activable via V-02)", async ({ page }) => {
    // ══ BLOQUÉ PAR V-02 — la carte est inatteignable en production ═══════════
    // Entrée du hub = abonné-only (pastille digest, mapPremium) ; carte = non-
    // abonné-only (showWhCta) → contradiction née avec b6211883b. Ce test
    // s'activera sans changement le jour où l'entrée du hub sera ouverte aux
    // gratuits (V-02 : il faudra d'abord gater la donnée J+1..6 dans WeekHub).
    // En attendant, la preuve passe par le harness :
    //   tests/harness/weekhub-premium-harness.html (rendu direct du composant,
    //   isPremium=false comme en production pour un gratuit dans le hub) ;
    //   node scripts/weekhub-audit-shots.mjs (captures + styles calculés).
    test.skip(true, "V-02 : entrée hub abonné-only → carte ‘Ton Veilleur’ inatteignable en prod (voir REV-V-01). Verrou source + harness en place.")

    await page.goto(BASE_URL + "/", { waitUntil: "load" })
    const digest = page.locator('[aria-haspopup="dialog"]').first()
    await expect(digest).toBeVisible({ timeout: 30000 })
    await digest.click()

    const price = page.getByTestId("wk-premium-price")
    await expect(price).toBeVisible({ timeout: 20000 })
    await expect(price).toHaveText(/À partir de 7,99 € · paiement unique, sans abonnement/)

    // Le prix est DANS le bouton → dans le nom accessible du CTA (annoncé avant
    // l'action, lecteur d'écran inclus).
    const cta = page.getByRole("button", { name: /Veilleur personnel/ }).first()
    await expect(cta).toContainText("7,99 €")

    // Rollback : ?whcta=0 masque la carte entière, prix compris.
    await page.goto(BASE_URL + "/?whcta=0", { waitUntil: "load" })
    await page.locator('[aria-haspopup="dialog"]').first().click()
    expect(await page.getByTestId("wk-premium-price").count()).toBe(0)
  })
})