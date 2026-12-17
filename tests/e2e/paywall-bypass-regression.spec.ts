import { test, expect, type Page } from "@playwright/test"

/**
 * Régression paywall — aucun paramètre d'URL ne peut accorder le premium.
 *
 * CONTOURNEMENT RÉEL, MESURÉ SUR LE LIVE (2026-12-08, lecture seule, aucun paiement) :
 *   `/?paywall=1&pass=p30&utm_source=landing_pass` affichait immédiatement
 *   « PREMIUM ACTIVÉ — Paiement validé » (splash plein écran) et débloquait le
 *   contenu premium en session, sans aucun paiement. Reproductible en onglet vierge
 *   (bureau + mobile) ; disparaissait au rechargement sans paramètres.
 *   Cause : `?pass=` posait `sg_premium_welcome` sans vérification ET `?paywall=1`
 *   retournait `isPremium=true` dans l'initialiser (src/Sargasses_PROD.jsx).
 *
 * Ce spec verrouille le correctif ET le flux légitime :
 *   (a) `?paywall=1&pass=p30` seul n'accorde NI premium NI « Paiement validé »
 *       (le deep-link ouvre toujours le paywall, avec p30 en avant — l'entrée
 *       commerciale est préservée, pas le contournement) ;
 *   (b) un retour Mollie VÉRIFIÉ côté serveur (`?mollie_return=1` + payment_status
 *       `paid`, simulé ici par interception de route — aucun vrai paiement)
 *       accorde toujours l'accès + le splash « Paiement validé ».
 *
 * Aucun vrai paiement n'est effectué. Le serveur Mollie est simulé par
 * interception de route (la source de vérité reste le serveur : l'app ne fait
 * confiance qu'à sa réponse `paid`, jamais aux paramètres d'URL).
 */

const BASE_URL = process.env.PREVIEW_URL || "http://localhost:4173"

async function dismissCookieBanner(page: Page) {
  const btn = page
    .locator(".sg-cookie-banner button")
    .filter({ hasText: /Refuser|Decline|Rechazar/ })
    .first()
  if (await btn.count()) await btn.click().catch(() => {})
}

async function premiumState(page: Page) {
  return page.evaluate(() => ({
    sgPremium: localStorage.getItem("sg_premium"),
    passEnd: localStorage.getItem("sg_premium_pass_end"),
    welcome: localStorage.getItem("sg_premium_welcome"),
  }))
}

async function assertNoSplash(page: Page) {
  await expect(page.getByText("Paiement validé").first()).toHaveCount(0)
  await expect(page.getByText("Premium activé").first()).toHaveCount(0)
}

for (const vp of [
  { name: "mobile", width: 390, height: 844, mobile: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1" },
  { name: "desktop", width: 1440, height: 900, mobile: false, ua: undefined },
]) {
  test(`(a) ?paywall=1&pass=p30 n'accorde ni premium ni « Paiement validé » (${vp.name})`, async ({ page }) => {
    const jsErrors: string[] = []
    page.on("pageerror", (e) => jsErrors.push(e.message))

    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.goto(BASE_URL + "/?paywall=1&pass=p30&utm_source=landing_pass", { waitUntil: "load", timeout: 60000 })
    await page.waitForTimeout(4000)
    await dismissCookieBanner(page)
    await page.waitForTimeout(1500)

    // 1) AUCUN splash « Paiement validé » : le deep-link n'est pas une preuve de paiement.
    await assertNoSplash(page)

    // 2) Le paywall S'OUVRE toujours (l'entrée commerciale est préservée) avec p30 en avant.
    const modal = page.locator('[role="dialog"], .sg-modal-panel, .pww-wrap').first()
    await expect(modal, "le paywall doit toujours s'ouvrir via ?paywall=1").toBeVisible({ timeout: 20000 })
    await expect(modal.getByText(/Pass 30 jours/i).first()).toBeVisible({ timeout: 15000 })

    // 3) AUCUN droit posé : ni flag premium, ni pass time-boxé, ni flag d'accueil.
    const st = await premiumState(page)
    expect(st.sgPremium, "sg_premium ne doit pas être posé par ?paywall=1&pass=p30").toBeNull()
    expect(st.passEnd, "sg_premium_pass_end ne doit pas être posé par ?paywall=1&pass=p30").toBeNull()
    expect(st.welcome, "sg_premium_welcome ne doit pas être posé par ?pass=").toBeNull()

    // 4) Après fermeture du paywall, l'accueil reste celui d'un NON-premium.
    const close = page.getByLabel(/Fermer|Close|Cerrar/i).first()
    if (await close.count()) await close.click().catch(() => {})
    await page.waitForTimeout(1500)
    await expect(page.getByText("DÉCOUVRIR PREMIUM").first()).toHaveCount(1)

    // 5) Rechargement sans paramètres : toujours verrouillé (pas d'état persistant).
    await page.goto(BASE_URL + "/", { waitUntil: "load", timeout: 60000 })
    await page.waitForTimeout(3000)
    await assertNoSplash(page)
    const st2 = await premiumState(page)
    expect(st2.sgPremium).toBeNull()
    expect(st2.passEnd).toBeNull()

    expect(jsErrors, "aucune exception JS non gérée").toEqual([])
  })

  test(`(a) ?paywall=1 seul n'accorde pas le premium (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.goto(BASE_URL + "/?paywall=1", { waitUntil: "load", timeout: 60000 })
    await page.waitForTimeout(4000)
    await dismissCookieBanner(page)
    await assertNoSplash(page)
    const modal = page.locator('[role="dialog"], .sg-modal-panel, .pww-wrap').first()
    await expect(modal, "le paywall doit s'ouvrir via ?paywall=1").toBeVisible({ timeout: 20000 })
    const st = await premiumState(page)
    expect(st.sgPremium).toBeNull()
    expect(st.passEnd).toBeNull()
    expect(st.welcome).toBeNull()
  })

  test(`(a) ?pass=p30 seul n'accorde rien et n'ouvre pas le paywall (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.goto(BASE_URL + "/?pass=p30", { waitUntil: "load", timeout: 60000 })
    await page.waitForTimeout(4000)
    await dismissCookieBanner(page)
    await assertNoSplash(page)
    const modal = page.locator('[role="dialog"], .sg-modal-panel, .pww-wrap').first()
    await expect(modal, "le paywall ne doit pas s'ouvrir sur ?pass=p30 seul").toHaveCount(0)
    const st = await premiumState(page)
    expect(st.sgPremium).toBeNull()
    expect(st.passEnd).toBeNull()
    expect(st.welcome).toBeNull()
    await expect(page.getByText("DÉCOUVRIR PREMIUM").first()).toHaveCount(1)
  })
}

test("(b) retour Mollie vérifié : le paiement confirmé accorde toujours l'accès (desktop)", async ({ page }) => {
  const paymentId = "test-mollie-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8)
  const email = "test-payeur@example.com"
  let statusCalls = 0

  // Contexte d'un vrai retour 3DS : le paiement est en attente dans le stockage.
  // Posé avant le montage de l'app, uniquement sur l'URL de retour.
  await page.addInitScript(
    ({ pid, em }: { pid: string; em: string }) => {
      try {
        if (window.location.search.includes("mollie_return=1")) {
          const ctx = { paymentId: pid, email: em, pass: "p30", days: 30, plan: "p30" }
          sessionStorage.setItem("sg_mollie_pending", JSON.stringify(ctx))
          localStorage.setItem("sg_mollie_pending", JSON.stringify(ctx))
        }
      } catch (_) {}
    },
    { pid: paymentId, em: email }
  )

  // Le serveur Mollie est simulé : il répond `paid` (source de vérité).
  // L'app ne fait confiance qu'à cette réponse, jamais aux paramètres d'URL.
  await page.route("**/api/mollie.php", async (route) => {
    const body = route.request().postData() || ""
    if (body.includes("payment_status")) {
      statusCalls++
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ paid: true, status: "paid" }),
      })
    } else {
      await route.continue()
    }
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(BASE_URL + "/?mollie_return=1", { waitUntil: "load", timeout: 60000 })
  await dismissCookieBanner(page)

  // Le handler vérifie payment_status, pose l'accès, purge l'URL (reload propre),
  // puis le splash « Paiement validé » s'affiche sur la page rechargée.
  await expect(page.getByText("Paiement validé").first()).toBeVisible({ timeout: 30000 })
  await expect(page.getByText("Premium activé").first()).toBeVisible({ timeout: 10000 })
  expect(statusCalls, "le retour doit vérifier payment_status côté serveur").toBeGreaterThan(0)

  // L'accès est posé et time-boxé (pass 30 jours), avec anti-replay.
  const st = await page.evaluate((pid: string) => ({
    passEnd: localStorage.getItem("sg_premium_pass_end"),
    done: localStorage.getItem("sg_mollie_done_" + pid),
    pending: sessionStorage.getItem("sg_mollie_pending"),
  }), paymentId)
  expect(st.passEnd, "sg_premium_pass_end doit être posé après paiement vérifié").not.toBeNull()
  expect(Number(st.passEnd)).toBeGreaterThan(Date.now())
  expect(st.done, "l'anti-replay sg_mollie_done_<paymentId> doit être posé").toBe("1")
  expect(st.pending, "le pending doit être purgé après le retour").toBeNull()

  // L'URL est nettoyée (plus de ?mollie_return=1) : revisiter le lien ne re-grante pas.
  expect(page.url().split("?")[0]).toBe(BASE_URL + "/")

  // Actualisation après paiement légitime : les droits persistent (passEnd) et
  // l'accueil « Paiement validé » n'est PAS rejoué (flag consommé au 1er affichage).
  await page.reload({ waitUntil: "load", timeout: 60000 })
  await page.waitForTimeout(3000)
  const st2 = await page.evaluate(() => ({
    passEnd: localStorage.getItem("sg_premium_pass_end"),
    premium: localStorage.getItem("sg_premium"),
  }))
  expect(Number(st2.passEnd), "le pass doit survivre à l'actualisation").toBeGreaterThan(Date.now())
  await assertNoSplash(page)
})

test("(c) retour Mollie NON vérifié : aucun droit accordé + redirection payment_failed", async ({ page }) => {
  const paymentId = "test-mollie-unpaid-" + Date.now().toString(36)
  let statusCalls = 0

  await page.addInitScript(({ pid }: { pid: string }) => {
    try {
      if (window.location.search.includes("mollie_return=1")) {
        const ctx = { paymentId: pid, email: "test-unpaid@example.com", pass: "p30", days: 30, plan: "p30" }
        sessionStorage.setItem("sg_mollie_pending", JSON.stringify(ctx))
        localStorage.setItem("sg_mollie_pending", JSON.stringify(ctx))
      }
    } catch (_) {}
  }, { pid: paymentId })

  // Le serveur répond `pending` (jamais payé) : l'app ne doit accorder AUCUN droit,
  // même si l'URL prétend revenir de Mollie (?mollie_return=1).
  await page.route("**/api/mollie.php", async (route) => {
    const body = route.request().postData() || ""
    if (body.includes("payment_status")) {
      statusCalls++
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ paid: false, status: "pending", terminal: false }),
      })
    } else {
      await route.continue()
    }
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(BASE_URL + "/?mollie_return=1", { waitUntil: "load", timeout: 60000 })

  // 3 tentatives de vérification (2 s d'espace) puis redirection d'échec vers
  // /?payment_failed=1. L'URL est nettoyée aussitôt par l'effet retry : on attend
  // le marqueur durable (sessionStorage sg_payment_retry), pas l'URL transitoire.
  // NB : l'app NAVIGUE pendant cette attente (?mollie_return=1 → /?payment_failed=1
  // → URL nettoyée). Un `page.evaluate` qui tombe pendant la navigation lève
  // « Execution context was destroyed » — l'évaluation est donc protégée (retour
  // null) pour que le poll survive aux navigations au lieu d'échouer au hasard.
  const readRetryMarker = () =>
    page.evaluate(() => sessionStorage.getItem("sg_payment_retry")).catch(() => null)
  await expect.poll(readRetryMarker, { timeout: 30000 }).not.toBeNull()
  expect(statusCalls, "le retour doit avoir interrogé payment_status").toBeGreaterThan(0)

  const st = await page.evaluate(() => ({
    premium: localStorage.getItem("sg_premium"),
    passEnd: localStorage.getItem("sg_premium_pass_end"),
    welcome: localStorage.getItem("sg_premium_welcome"),
  }))
  expect(st.premium, "un retour non payé ne pose jamais sg_premium").toBeNull()
  expect(st.passEnd, "un retour non payé ne pose jamais sg_premium_pass_end").toBeNull()
  expect(st.welcome, "un retour non payé ne pose jamais sg_premium_welcome").toBeNull()
  await assertNoSplash(page)

  // ── 2026-12-17 — CONTRAT DE RELANCE (retour de paiement échoué) ──────────
  // Avant le correctif, le client qui revenait d'un paiement non abouti voyait
  // un paywall MUET : le message d'échec était collé SANS CLÉ à la fin de l'URL
  // (`&status=canceledPaiement annulé`, espaces non encodés) et produit par un
  // `_t()` à signature inversée → rien ne s'affichait, et en anglais qui plus est.
  // Le paywall doit EXPLIQUER l'échec et pré-remplir l'email déjà saisi.
  const retry = await page.evaluate(() => {
    try { return JSON.parse(sessionStorage.getItem("sg_payment_retry") || "null") } catch (_) { return null }
  })
  expect(retry, "le contexte de relance doit être durable (sessionStorage)").not.toBeNull()
  expect(retry.status, "le code de statut doit être conservé pour la bannière").toBe("unconfirmed")
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("sg_email")), { timeout: 15000 })
    .toBe("test-unpaid@example.com")
  await expect
    .poll(
      () =>
        page
          .getByText(/Paiement non confirmé|Payment not confirmed|Pago no confirmado/)
          .first()
          .isVisible()
          .catch(() => false),
      { timeout: 30000 }
    )
    .toBe(true)
  // Le message doit rester HONNÊTE : aucun débit abouti (aucune promesse inventée).
  await expect(
    page.getByText(/rien n'a été débité|nothing was charged|no se cobró nada/).first()
  ).toBeVisible()
})

// ── 2026-12-17 — Retour d'un paiement ANNULE (statut terminal Mollie) ──────────
// Le cas le plus fréquent de l'abandon : le client ferme la page Mollie. Il
// revient avec un statut terminal `canceled` → bannière localisée + aucun droit.
test("(e) retour Mollie annulé (terminal) : bannière honnête, aucun droit accordé", async ({ page }) => {
  const paymentId = "test-mollie-canceled-" + Date.now().toString(36)

  await page.addInitScript(({ pid }: { pid: string }) => {
    try {
      if (window.location.search.includes("mollie_return=1")) {
        const ctx = { paymentId: pid, email: "test-canceled@example.com", pass: "p30", days: 30, plan: "p30" }
        sessionStorage.setItem("sg_mollie_pending", JSON.stringify(ctx))
        localStorage.setItem("sg_mollie_pending", JSON.stringify(ctx))
      }
    } catch (_) {}
  }, { pid: paymentId })

  await page.route("**/api/mollie.php", async (route) => {
    const body = route.request().postData() || ""
    if (body.includes("payment_status")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ paid: false, status: "canceled", terminal: true }),
      })
    } else {
      await route.continue()
    }
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(BASE_URL + "/?mollie_return=1", { waitUntil: "load", timeout: 60000 })

  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("sg_payment_retry")), { timeout: 30000 })
    .not.toBeNull()

  const retry = await page.evaluate(() => {
    try { return JSON.parse(sessionStorage.getItem("sg_payment_retry") || "null") } catch (_) { return null }
  })
  expect(retry.status, "le statut terminal doit traverser l'URL nettoyée").toBe("canceled")

  await expect
    .poll(
      () =>
        page.getByText(/Paiement annulé|Payment canceled|Pago cancelado/).first()
          .isVisible().catch(() => false),
      { timeout: 30000 }
    )
    .toBe(true)
  await expect(
    page.getByText(/rien n'a été débité|nothing was charged|no se cobró nada/).first()
  ).toBeVisible()

  const st = await page.evaluate(() => ({
    premium: localStorage.getItem("sg_premium"),
    passEnd: localStorage.getItem("sg_premium_pass_end"),
    welcome: localStorage.getItem("sg_premium_welcome"),
  }))
  expect(st.premium, "un paiement annulé n'accorde jamais le premium").toBeNull()
  expect(st.passEnd, "un paiement annulé n'accorde jamais de pass").toBeNull()
  expect(st.welcome, "un paiement annulé n'affiche jamais « Paiement validé »").toBeNull()
})

// ── 2026-12-17 — ROLLBACK de la bannière de relance (?payretry=0) ──────────────
// La bannière est additive et réversible : `?payretry=0` doit la faire
// disparaître SANS fermer le parcours commercial (le paywall s'ouvre toujours).
test("(f) ?payretry=0 : parcours commercial intact, bannière de relance absente", async ({ page }) => {
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem(
        "sg_payment_retry",
        JSON.stringify({ email: "test-rollback@example.com", plan: "p30", status: "canceled", ts: Date.now() })
      )
    } catch (_) {}
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(BASE_URL + "/?payment_failed=1&payretry=0", { waitUntil: "load", timeout: 60000 })
  await page.waitForTimeout(5000)

  await expect(page.getByText(/Paiement annulé|Payment canceled|Pago cancelado/)).toHaveCount(0)
  // Le paywall reste ouvert : seules les nouvelles surfaces sont désactivables.
  await expect(page.locator('[role="dialog"]')).toHaveCount(1)
})

test("(d) paramètres d'URL falsifiés : aucun droit accordé", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(BASE_URL + "/?premium=1&success=1&session_id=fake&pass=p30&paywall=0", { waitUntil: "load", timeout: 60000 })
  await page.waitForTimeout(4000)
  await dismissCookieBanner(page)
  await assertNoSplash(page)
  const st = await premiumState(page)
  expect(st.sgPremium, "?premium=1&success=1 ne doit rien accorder").toBeNull()
  expect(st.passEnd, "?session_id=fake ne doit rien accorder").toBeNull()
  expect(st.welcome, "aucun accueil premium sur paramètres falsifiés").toBeNull()
})
