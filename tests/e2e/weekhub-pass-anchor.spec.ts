import { test, expect } from "@playwright/test"

import { stubFreshSatellite } from "./helpers/satellite-freshness"

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

/**
 * V-03 — ANCRAGE PRIX hub → paywall (mission FACTORY V3, panel SG-P1-002).
 *
 * DÉFAUT : le hub ANNONCE le prix d'entrée trip7 (« À partir de 7,99 € / $8,99 »,
 * dérivé de src/lib/pricing.js — V-01). À l'ouverture, le paywall (`PremiumModal`)
 * met en vedette p30 (14,99 € / $16,99, offre validée 2026-11-09,
 * `featuredKey` L70). Le prix du clic sautait donc de 7,99 à 14,99 sans l'avoir
 * annoncé — sur le chemin de l'argent, c'est le moat d'honnêteté qui saute.
 *
 * CORRECTION : `goPremium` (WeekHub.jsx) pose `?pass=trip7` AVANT d'ouvrir le
 * paywall (`history.replaceState`, jamais pushState). `_passFromUrl`
 * (PremiumModal L1935-1941) lit `window.location.search` EN DIRECT et résout la
 * clé → la carte trip7 reçoit le CTA surligné (`highlighted =
 * key===highlightedKey && !featured`, L131/223). `PremiumModal.jsx` n'est PAS
 * touché (zone interdite SG-P1-002) et p30 RESTE la vedette : on surligne, on
 * ne déloge pas.
 *
 * CE QUE CE SPEC PROUVE (styles COMPUTÉS, jamais une capture headless) :
 *   1. l'URL porte `pass=trip7` après le clic sur la porte du hub ;
 *   2. la CARTE trip7 est surlignée : fond rgba(255,199,44,.09) + bordure
 *      rgba(255,199,44,.5) (PremiumModal L279-280) — donc le prix annoncé et le
 *      prix affiché au clic concordent ;
 *   3. le surlignage est SPÉCIFIQUE : la carte `season` garde son fond
 *      ordinaire rgba(255,255,255,.04) — ce n'est pas un réglage global ;
 *   4. p30 reste la vedette (dégradé or + bordure #FFC72C, L245-246) : on ne
 *      déloge pas l'offre principale ;
 *   5. CONTRÔLE NÉGATIF RÉEL, dans le même run : `?paywall=1` SANS `pass` →
 *      la carte trip7 repasse en fond ordinaire. C'est donc bien le paramètre
 *      qui produit le surlignage ;
 *   6. ROLLBACK : `?whanchor=0` → la porte s'ouvre TOUJOURS (le paywall se
 *      monte, un seul dialog) mais l'ancre n'est plus posée : URL sans `pass`,
 *      carte trip7 ordinaire, p30 toujours vedette. On neutralise une
 *      surbrillance, jamais la conversion.
 *
 * POURQUOI LA CARTE ET PAS LE BOUTON : une règle CSS globale aplatit le fond de
 * TOUS les boutons du paywall (footer inclus) en blanc opaque — y compris celui
 * de la carte en vedette p30 (vérifié : `getComputedStyle(button).backgroundImage
 * === "none"` même en featured). Le signal FIDÈLE de `highlighted` est donc la
 * carte (`[data-pass]` DIV, L279-280), pas le CTA. Comportement préexistant du
 * thème, hors périmètre V-03.
 *
 * PRÉCONDITION DÉTERMINISTE : `stubFreshSatellite` (helper du dépôt,
 * tests/e2e/helpers/satellite-freshness.ts) sert la charge utile RÉELLE du
 * build avec un horodatage ERDDAP « maintenant ». Il ne fabrique AUCUN verdict :
 * NOAA ne publiant qu'une fois par jour, la carte ne peint des statuts que si
 * l'observation a moins de 12 h — sinon l'entrée du hub n'existe pour PERSONNE
 * (état produit réel documenté dans REV-V-02). Seule l'horloge est alignée.
 *
 * LIMITE HONNÊTE (prouvée par le 2e test) : le deep-link de campagne
 * `/?paywall=1&pass=trip7` NE surligne PAS trip7 — l'app nettoie les
 * paramètres de deep-link au boot (Sargasses_PROD L11762-11764, `replaceState`)
 * AVANT que le paywall (chunk LAZY) ne lise l'URL en direct. Le corriger
 * demanderait de toucher `PremiumModal.jsx` (zone interdite SG-P1-002) ou le
 * nettoyage de boot : NON retenu, documenté. Le parcours produit hub → paywall
 * (1er test) est le chemin supporté.
 *
 * LIMITE HONNÊTE 2 : le parcours s'arrête À L'AFFICHAGE DU CTA. Aucun paiement
 * n'est initié (le clic « Débloquer » n'est jamais actionné), conformément au
 * mandat.
 */

const GOLD_CARD_BG = "rgba(255, 199, 44, 0.09)" // fond carte surlignée (L279)
const GOLD_CARD_BORDER = "rgba(255, 199, 44, 0.5)" // bordure carte surlignée (L280)
const PLAIN_CARD_BG = "rgba(255, 255, 255, 0.04)" // fond carte ordinaire (L279)
const GOLD_OR = "rgb(255, 199, 44)" // #FFC72C — vedette (bordure carte, L246)

/** Ouvre la home sur la carte-monde et attend que la carte soit vivante.
 *  `qs` permet d'entrer avec des paramètres d'URL (ex. "?whanchor=0"). */
async function openMap(page: import("@playwright/test").Page, qs = "") {
  await page.goto(BASE_URL + "/" + qs, { waitUntil: "load" })
  await page
    .waitForSelector('svg[data-sg-live="1"] g[style*="cursor"]', { timeout: 30000 })
    .catch(() => {})
  await page.waitForTimeout(2500)
}

/**
 * Télémétrie TIERCE (Microsoft Clarity) : la balise (index.html L258) envoie
 * ses beacons par `navigator.sendBeacon` sur un hôte TOURNANT
 * (f./u./s./j.clarity.ms) — en headless sans sortie réseau, cela produit une
 * erreur console CORS TIERCE, intermittente, qui n'a AUCUN lien avec le code
 * testé. `page.route` ne peut pas l'intercepter (sendBeacon n'est pas routé) :
 * on tente quand même le blocage des hôtes connus (meilleur effort) et on
 * EXCLUT ce bruit du contrôle de console, comme `[sg] referral_claim`
 * (artefact `vite preview`, REV-V-02). L'app reste intégralement exercée.
 */
const THIRD_PARTY_NOISE = /favicon|net::|Failed to fetch|\[sg\] referral_claim|clarity\.ms|access control checks/i

async function blockThirdPartyTelemetry(page: import("@playwright/test").Page) {
  // Regex (pas glob) : vérifié — `**clarity.ms**` n'intercepte AUCUN hôte,
  // /clarity\.ms/ les prend tous (mais ne couvre pas sendBeacon, d'où le filtre
  // THIRD_PARTY_NOISE ci-dessus).
  await page.route(/clarity\.ms/, (route) => route.abort().catch(() => {}))
}

test.describe("V-03 — ancre prix hub → paywall", () => {
  test("le clic sur la porte du hub pose ?pass=trip7 et surligne la carte trip7", async ({ page }) => {
    const consoleErrors: string[] = []
    page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()) })
    page.on("pageerror", (e) => consoleErrors.push(String(e)))

    await stubFreshSatellite(page)
    await blockThirdPartyTelemetry(page)
    await openMap(page)

    // ── 1. ENTRÉE DU HUB (V-02 : ouverte aux gratuits) ───────────────────────
    const digest = page
      .locator('[aria-haspopup="dialog"][aria-label*="hub"], [aria-haspopup="dialog"]')
      .first()
    await expect(digest, "la pastille digest doit être rendue (entrée du hub, V-02)").toBeVisible({ timeout: 30000 })
    await digest.click()

    const hub = page.getByRole("dialog").first()
    await expect(hub, "le hub « Ma semaine » doit s'ouvrir depuis la pastille").toBeVisible({ timeout: 20000 })

    // ── 2. LE PRIX ANNONCÉ (V-01) ───────────────────────────────────────────
    const priceLine = page.getByTestId("wk-premium-price")
    await expect(priceLine, "le prix annoncé V-01 doit être visible dans le hub").toBeVisible({ timeout: 10000 })
    const announced = ((await priceLine.textContent()) || "").replace(/\s+/g, " ")
    expect(announced, "le prix annoncé doit être dérivé de la grille (trip7 = 7,99 € / $8,99)").toMatch(/[78][.,]99/)

    // ── 3. CLIQUER LA PORTE → l'URL doit porter pass=trip7 ───────────────────
    const cta = page.getByRole("button", { name: /Veilleur personnel/ }).first()
    await expect(cta, "la porte de conversion du hub doit être cliquable").toBeVisible({ timeout: 10000 })
    await cta.click()
    await page.waitForFunction(() => /[?&]pass=trip7(?:&|$)/.test(window.location.search), null, { timeout: 15000 })
      .catch(async () => {
        throw new Error("l'URL ne porte pas pass=trip7 après le clic sur la porte du hub — obtenu : " + page.url())
      })
    const url = new URL(page.url())
    expect(url.searchParams.get("pass"), "la porte doit pointer le prix ANNONCÉ (trip7), pas la vedette p30").toBe("trip7")
    expect(url.searchParams.get("pass")).not.toBe("p30")

    // ── 4. LE PAYWALL S'OUVRE ET LA CARTE trip7 EST SURLIGNÉE ────────────────
    const tripCard = page.locator('div[data-pass="trip7"]').first()
    await expect(tripCard, "la carte trip7 doit être rendue dans le paywall").toBeVisible({ timeout: 30000 })
    const tripStyle = await tripCard.evaluate((el) => {
      const s = getComputedStyle(el)
      return { bg: s.backgroundColor, border: s.borderColor }
    })
    expect(tripStyle.bg, "la carte trip7 doit être surlignée (fond doré) : le prix affiché au clic = le prix annoncé").toBe(GOLD_CARD_BG)
    expect(tripStyle.border, "la bordure de la carte surlignée doit être dorée").toBe(GOLD_CARD_BORDER)

    // ── 5. LE SURLIGNAGE EST SPÉCIFIFIQUE (season reste ordinaire) ──────────
    const seasonCard = page.locator('div[data-pass="season"]').first()
    if (await seasonCard.count()) {
      const seasonBg = await seasonCard.evaluate((el) => getComputedStyle(el).backgroundColor)
      expect(seasonBg, "la carte season ne doit PAS être dorée : le surlignage est propre à trip7").toBe(PLAIN_CARD_BG)
    }

    // ── 6. p30 RESTE LA VEDETTE (dégradé or + bordure #FFC72C) ──────────────
    const p30Card = page.locator('div[data-pass="p30"]').first()
    await expect(p30Card, "la carte p30 doit rester rendue").toBeVisible()
    const p30Style = await p30Card.evaluate((el) => {
      const s = getComputedStyle(el)
      return { bg: s.backgroundImage, border: s.borderColor }
    })
    expect(p30Style.bg, "p30 doit rester la vedette (dégradé or) — on surligne, on ne déloge pas").toMatch(/rgba?\(255,\s*199,\s*44/)
    expect(p30Style.border, "p30 doit garder sa bordure dorée de vedette (#FFC72C)").toBe(GOLD_OR)
    const featuredTxt = (await p30Card.textContent()) || ""
    expect(featuredTxt, "p30 doit porter le badge de recommandation").toMatch(/recommandation|recommendation|populaire|popular/i)

    // ── 7. PAS DE MODALES EMPILÉES (le hub se ferme avant le paywall) ───────
    await expect(page.getByRole("dialog"), "un seul modal doit être ouvert (hub fermé avant le paywall)").toHaveCount(1)

    // ── 8. CONTRÔLE NÉGATIF RÉEL : ?paywall=1 SANS pass → trip7 PAS surligné ─
    await page.goto(BASE_URL + "/?paywall=1", { waitUntil: "load" })
    const bareCard = page.locator('div[data-pass="trip7"]').first()
    await expect(bareCard, "le paywall doit s'ouvrir via le deep-link (?paywall=1)").toBeVisible({ timeout: 30000 })
    const bareBg = await bareCard.evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(bareBg, "sans ?pass=trip7, la carte trip7 doit rester ordinaire : c'est bien le paramètre qui surligne").toBe(PLAIN_CARD_BG)

    // Aucun paiement initié : on ne clique JAMAIS « Débloquer ».
    // Exclusions DOCUMENTÉES (artefacts d'environnement de preview, hors périmètre V-03) :
    //   • favicon / net:: / Failed to fetch : réseau headless ;
    //   • `[sg] referral_claim` : le claim de parrainage POST /api/mollie.php, que
    //     `vite preview` sert en TEXTE (pas de runtime PHP) → r.json() échoue.
    //     Reproduit à l'identique sur un chargement NU, sans clic et sans ?pass=
    //     (contrôle exécuté le 2026-11-29) : préexistant, indépendant de V-03 ;
    //   • `clarity.ms` / « access control checks » : beacon TIERCE Microsoft
    //     Clarity (index.html L258) envoyé par sendBeacon sur un hôte tournant
    //     (f./u./s./j.clarity.ms), non routable — voir THIRD_PARTY_NOISE.
    const real = consoleErrors.filter((e) =>
      !THIRD_PARTY_NOISE.test(e))
    expect(real, "console du navigateur").toEqual([])
  })

  test("rollback ?whanchor=0 : la porte s'ouvre SANS poser l'ancre", async ({ page }) => {
    const consoleErrors: string[] = []
    page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()) })
    page.on("pageerror", (e) => consoleErrors.push(String(e)))

    await stubFreshSatellite(page)
    await blockThirdPartyTelemetry(page)
    await openMap(page, "?whanchor=0")

    // Précondition EXPLICITE : le snapshot de query d'entrée (main.jsx L14)
    // porte bien le flag — c'est exactement ce que lit goPremium.
    const snap = await page.evaluate(() => (window as any).__SG_INITIAL_QS || "")
    expect(snap, "précondition : le snapshot d'entrée doit porter ?whanchor=0").toMatch(/[?&]whanchor=0(?:&|$)/)

    const digest = page
      .locator('[aria-haspopup="dialog"][aria-label*="hub"], [aria-haspopup="dialog"]')
      .first()
    await expect(digest, "la pastille digest doit être rendue").toBeVisible({ timeout: 30000 })
    await digest.click()

    const hub = page.getByRole("dialog").first()
    await expect(hub, "le hub doit s'ouvrir").toBeVisible({ timeout: 20000 })

    const cta = page.getByRole("button", { name: /Veilleur personnel/ }).first()
    await expect(cta, "la porte de conversion doit rester cliquable").toBeVisible({ timeout: 10000 })
    await cta.click()
    await page.waitForTimeout(3000)

    // ── 1. L'ANCRE N'EST PAS POSÉE ─────────────────────────────────────────
    const url = new URL(page.url())
    expect(url.searchParams.get("pass"), "avec ?whanchor=0, la porte NE pose PLUS ?pass=trip7").toBe(null)
    expect(url.searchParams.get("whanchor"), "le paramètre de rollback survit au boot (aucun nettoyage ne le prend)").toBe("0")

    // ── 2. LA CARTE trip7 RESTE ORDINAIRE (retour au comportement pré-V-03) ─
    const tripCard = page.locator('div[data-pass="trip7"]').first()
    await expect(tripCard, "le paywall doit s'être ouvert malgré le rollback (la porte n'est PAS coupée)").toBeVisible({ timeout: 30000 })
    const tripBg = await tripCard.evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(tripBg, "avec ?whanchor=0, la carte trip7 doit rester ordinaire : le rollback neutralise l'ancre, pas la conversion").toBe(PLAIN_CARD_BG)

    // ── 3. p30 RESTE LA VEDETTE (rien de délogé) ───────────────────────────
    const p30Card = page.locator('div[data-pass="p30"]').first()
    await expect(p30Card).toBeVisible()
    const p30Bg = await p30Card.evaluate((el) => getComputedStyle(el).backgroundImage)
    expect(p30Bg, "p30 reste la vedette sous rollback").toMatch(/rgba?\(255,\s*199,\s*44/)

    // ── 4. UN SEUL DIALOG (le hub s'est bien fermé) ────────────────────────
    await expect(page.getByRole("dialog"), "un seul modal ouvert (hub fermé avant le paywall)").toHaveCount(1)

    const real = consoleErrors.filter((e) =>
      !THIRD_PARTY_NOISE.test(e))
    expect(real, "console du navigateur").toEqual([])
  })

  test("limite documentée : le deep-link ?paywall=1&pass=trip7 perd le paramètre au boot", async ({ page }) => {
    await stubFreshSatellite(page)
    await page.goto(BASE_URL + "/?paywall=1&pass=trip7", { waitUntil: "load" })

    const tripCard = page.locator('div[data-pass="trip7"]').first()
    await expect(tripCard, "le paywall doit s'ouvrir (deep-link)").toBeVisible({ timeout: 30000 })

    // Fait RÉEL mesuré : le deep-link de campagne NE surligne PAS trip7.
    // L'app nettoie les paramètres de deep-link au boot (replaceState) avant que
    // le paywall LAZY ne lise l'URL en direct (`_passFromUrl`, L1937). Le
    // corriger exigerait de toucher PremiumModal.jsx (zone interdite) → documenté.
    const tripBg = await tripCard.evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(tripBg, "limite honnête : le deep-link de campagne n'ancre pas le prix (URL nettoyée au boot)").toBe(PLAIN_CARD_BG)

    // En revanche la vedette reste p30 : aucun délogement, aucune fausse promesse.
    const p30Card = page.locator('div[data-pass="p30"]').first()
    await expect(p30Card).toBeVisible()
    const p30Bg = await p30Card.evaluate((el) => getComputedStyle(el).backgroundImage)
    expect(p30Bg, "p30 reste la vedette sur le deep-link de campagne").toMatch(/rgba?\(255,\s*199,\s*44/)
  })
})