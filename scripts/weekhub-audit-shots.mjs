// Audit visuel + fonctionnel du hub « Ma semaine » (« Ton Veilleur personnel »,
// src/WeekHub.jsx) — preuve « avant / après » des missions V-01 et V-02.
//
// V-01 (revue CRO REV-3, SG-P1-002) : le prix d'entrée doit être ANNONCÉ sur la
// carte, dérivé de src/lib/pricing.js (aucun montant figé) + devise de la région.
// V-02 (panel SG-P1-002) : l'ENTRÉE du hub est ouverte aux gratuits, mais la
// DONNÉE est bornée des deux côtés (carte : D=[0,1] ; hub : effRel=premium?3:1)
// → J+2..J+5 cadenassés pour un gratuit (aucune valeur, aucune pastille de
// confiance, BLOC 2 verrouillé sans nom de plage) et AUCUNE régression pour un
// abonné (témoin premium : J+3/J+4 restent actionnables, garde G1).
//
// POURQUOI UN HARNESS : rendu du VRAI composant via
// tests/harness/weekhub-premium-harness.html (dev-only, hors bundle), mêmes
// props que WorldMapView L2436-2446. Avant V-02 la carte était inatteignable en
// production (entrée abonnée-only) ; depuis V-02 l'entrée est ouverte, mais le
// rendu par profil reste la preuve la plus déterministe (fixtures figées, pas de
// dépendance au cycle satellite ERDDAP — qui suspend les verdicts >12 h).
//
// Loi du repo respectée : les couleurs/tailles viennent de getComputedStyle()
// (jamais d'une capture) ; les captures ne sont que des artefacts joints.
// AUCUN paiement initié : onPremium du harness est un no-op journalisé.
//
// Usage :
//   npx vite --port 5199                                            (dev, requis)
//   node scripts/weekhub-audit-shots.mjs                             (sortie OUT_DIR)
//   $env:SMOKE_BASE="http://127.0.0.1:5199"; $env:OUT_DIR="C:\...\before"
//
// Sortie : une ligne JSON par variante (WEEKHUB_SHOT) + captures PNG
// (vue + page entière, mobile ET desktop).
// Code de retour : 1 si UNE assertion échoue.
import { chromium } from "playwright"
import fs from "node:fs"

const BASE = process.env.SMOKE_BASE || "http://127.0.0.1:5199"
const OUT = process.env.OUT_DIR || "C:/Users/user/AppData/Local/Temp/opencode/weekhub-audit"
const HARNESS = "/tests/harness/weekhub-premium-harness.html"
const UA_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"

// libellé aria d'un jour cadenassé, par langue (source : WeekHub.jsx L561)
const LOCK_ARIA = { fr: "prévision verrouillée", en: "forecast locked", es: "pronóstico bloqueado" }
// en-tête honnête d'un gratuit (source : WeekHub.jsx L472)
const HONEST = {
  fr: "Mesuré au satellite à J0 et J+1 · J+2 et au-delà avec Le Veilleur",
  en: "Satellite-measured at D0 and D+1 · D+2 and beyond with the Watcher",
  es: "Medido por satélite en D0 y D+1 · D+2 en adelante con el Vigía",
}

// Matrice de preuve : mobile (device principal iPhone 12 390×844) + desktop,
// 3 langues, 2 devises, le témoin premium (G1 : aucun régressé) et le rollback.
const VARIANTS = [
  {
    name: "mobile-free-fr-eur", w: 390, h: 844, isMobile: true, dsf: 2, ua: UA_IPHONE,
    params: "lang=fr&island=mq", profile: "free", lang: "fr",
    expect: "À partir de 7,99 € · paiement unique, sans abonnement",
  },
  {
    name: "mobile-free-en-usd", w: 390, h: 844, isMobile: true, dsf: 2, ua: UA_IPHONE,
    params: "lang=en&island=florida", profile: "free", lang: "en",
    expect: "From $8.99 · one-time payment, no subscription",
  },
  {
    name: "mobile-free-es-eur", w: 390, h: 844, isMobile: true, dsf: 2, ua: UA_IPHONE,
    params: "lang=es&island=mq", profile: "free", lang: "es",
    expect: "Desde 7,99 € · pago único, sin suscripción",
  },
  {
    name: "desktop-free-fr-eur", w: 1440, h: 900, isMobile: false, dsf: 1, ua: undefined,
    params: "lang=fr&island=mq", profile: "free", lang: "fr",
    expect: "À partir de 7,99 € · paiement unique, sans abonnement",
  },
  {
    name: "mobile-premium-temoin", w: 390, h: 844, isMobile: true, dsf: 2, ua: UA_IPHONE,
    params: "lang=fr&island=mq&premium=1", profile: "premium", lang: "fr", expect: null,
  },
  {
    name: "desktop-premium-temoin", w: 1440, h: 900, isMobile: false, dsf: 1, ua: undefined,
    params: "lang=fr&island=mq&premium=1", profile: "premium", lang: "fr", expect: null,
  },
  {
    name: "mobile-whcta-rollback", w: 390, h: 844, isMobile: true, dsf: 2, ua: UA_IPHONE,
    params: "lang=fr&island=mq&whcta=0", profile: "free", lang: "fr", expect: null,
  },
]

fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
let failures = 0

for (const v of VARIANTS) {
  const ctx = await browser.newContext({
    viewport: { width: v.w, height: v.h },
    deviceScaleFactor: v.dsf, isMobile: v.isMobile, hasTouch: v.isMobile, userAgent: v.ua,
  })
  const p = await ctx.newPage()
  const errs = []
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 140)) })
  p.on("pageerror", (e) => errs.push("PAGEERROR " + String(e).slice(0, 140)))

  const t0 = Date.now()
  const bad = []           // assertions V-02 échouées (motivées)
  const facts = {}
  let ok = false
  const shotView = `${OUT}/${v.name}.png`
  const shotFull = `${OUT}/${v.name}-full.png`
  const ck = (cond, label) => { if (!cond) bad.push(label) }

  try {
    await p.goto(`${BASE}${HARNESS}?${v.params}`, { waitUntil: "load", timeout: 60000 })
    await p.waitForSelector('[role="dialog"]', { timeout: 30000 })
    await p.waitForTimeout(900)

    // ── FAITS DE RENDU (getComputedStyle uniquement) ────────────────────────
    Object.assign(facts, await p.evaluate(() => {
      const vis = (el) => {
        if (!el) return false
        const b = el.getBoundingClientRect()
        if (b.width < 2 || b.height < 2) return false
        if (b.bottom < 0 || b.top > innerHeight) return false
        const c = getComputedStyle(el)
        if (c.visibility === "hidden" || c.display === "none" || Number(c.opacity) === 0) return false
        return true
      }
      const price = document.querySelector('[data-testid="wk-premium-price"]')
      const cta = Array.from(document.querySelectorAll('[role="dialog"] button')).find(
        (b) => /Veilleur personnel|Watcher|Vigía/i.test(b.textContent || ""))
      const s = price ? getComputedStyle(price) : null
      const r = price ? price.getBoundingClientRect() : null
      const ctaS = cta ? getComputedStyle(cta) : null
      const accName = cta ? (cta.textContent || "").replace(/\s+/g, " ").trim() : null
      const body = (document.querySelector('[role="dialog"]')?.innerText || "").replace(/\s+/g, " ")
      return {
        harnessProfile: document.documentElement.getAttribute("data-harness-premium"),
        priceText: price ? (price.textContent || "").replace(/\s+/g, " ").trim() : null,
        priceVisible: price ? vis(price) : false,
        priceInViewport: !!r && r.top < innerHeight && r.bottom > 0,
        priceStyle: s ? { color: s.color, fontSize: s.fontSize, fontWeight: s.fontWeight } : null,
        priceBox: r ? { y: Math.round(r.y), h: Math.round(r.height), w: Math.round(r.width) } : null,
        ctaContainsPrice: !!(accName && price && accName.includes((price.textContent || "").trim().slice(0, 12))),
        ctaStyle: ctaS ? { color: ctaS.color, background: ctaS.backgroundImage || ctaS.backgroundColor } : null,
        viewport: { w: innerWidth, h: innerHeight },
      }
    }))

    // ── V-02 : RUBAN 6 JOURS, profils gratifié / premium ────────────────────
    const chips = p.locator("button.wk-chip")
    const chipCount = await chips.count()
    const lockAria = LOCK_ARIA[v.lang]
    const locked = p.locator(`button.wk-chip[aria-label*="${lockAria}"]`)
    const lockedCount = await locked.count()
    facts.chips = chipCount
    facts.lockedChips = lockedCount

    ck(chipCount === 6, `ruban = 6 jours (trouvé ${chipCount})`)
    if (v.profile === "free") {
      ck(lockedCount === 4, `gratuit : 4 jours cadenassés J+2..J+5 (trouvé ${lockedCount})`)
      // aucune valeur de mesure ni pastille de confiance sur un jour cadenassé
      const countCell = locked.first().locator("span").first()
      facts.lockedCountCell = (await countCell.innerText()).trim()
      ck(facts.lockedCountCell === "—", `jour cadenassé : cellule = « — » (trouvé « ${facts.lockedCountCell} »)`)
      ck(!/\d/.test(facts.lockedCountCell), "jour cadenassé : aucun chiffre dans la cellule")
      const dotInLocked = await locked.first()
        .locator('span[aria-hidden="true"][style*="border-radius: 50%"]').count()
      ck(dotInLocked === 0, `pastille de confiance retirée du DOM sur un jour cadenassé (trouvé ${dotInLocked})`)
      // en-tête honnête (G6) : pas de promesse « tendance jusqu'à J+3 »
      const body = await p.locator('[role="dialog"]').innerText()
      const flat = body.replace(/\s+/g, " ")
      facts.headerHonest = flat.includes(HONEST[v.lang])
      ck(facts.headerHonest, `en-tête gratuit honnête (« …${HONEST[v.lang].slice(0, 28)}… ») absent`)

      // parcours : clic sur un jour cadenassé → panneau verrou, ZÉRO plage
      await locked.nth(2).click() // J+4
      await p.waitForSelector('[data-testid="wk-day-locked"]', { timeout: 5000 })
      const panel = p.getByTestId("wk-day-locked")
      facts.lockPanelVisible = await panel.isVisible()
      const panelTxt = (await panel.innerText()).replace(/\s+/g, " ")
      facts.lockPanelHasLabel = /Veilleur|Watcher|Vigía/.test(panelTxt)
      facts.wkItemsWhenLocked = await p.locator("button.wk-item").count()
      ck(facts.lockPanelVisible, "panneau wk-day-locked visible après clic sur un jour cadenassé")
      ck(facts.lockPanelHasLabel, "panneau verrouillé : libellé premium sobre présent")
      ck(facts.wkItemsWhenLocked === 0,
        `AUCUNE plage nommée pendant un jour cadenassé (trouvé ${facts.wkItemsWhenLocked})`)
      ck(!/\+\dj|\+\dd/.test(panelTxt), "panneau verrouillé : aucune date de jour reporté (+Nj)")

      // retour sur un jour mesuré → contenu actionnable
      await chips.nth(1).click() // J+1
      facts.backToMeasured = (await p.getByTestId("wk-day-locked").count()) === 0
      ck(facts.backToMeasured, "retour sur J+1 mesuré : plus de panneau verrouillé")
    } else {
      // témoin premium (G1) : rien de cadenassé, horizon J+4 toujours actionnable
      ck(lockedCount === 0, `abonné : 0 jour cadenassé (trouvé ${lockedCount})`)
      await chips.nth(4).click() // J+4 (au-delà de REL=3)
      facts.premiumHorizonItems = await p.locator("button.wk-item").count()
      facts.premiumLockedPanel = await p.getByTestId("wk-day-locked").count()
      ck(facts.premiumLockedPanel === 0, "abonné : aucun panneau verrouillé sur J+4")
      ck(facts.premiumHorizonItems > 0,
        `abonné (G1) : J+4 reste actionnable (trouvé ${facts.premiumHorizonItems} plage(s))`)
    }

    // ── V-01 : PRIX ANNONCÉ (ou rollback / premium → aucune carte) ───────────
    if (v.expect) {
      ck(facts.priceText === v.expect, `prix annoncé = « ${v.expect} » (trouvé « ${facts.priceText} »)`)
      ck(facts.priceVisible, "prix visible dans le viewport")
      ck(facts.priceInViewport, "prix dans le viewport (pas sous le pli)")
      ck(facts.ctaContainsPrice, "le prix est DANS le nom accessible du CTA")
    } else {
      ck(facts.priceText === null,
        `aucun prix attendu ici (profil ${v.profile}, trouvé « ${facts.priceText} »)`)
    }
    ck(errs.length === 0, `console vide (${JSON.stringify(errs.slice(0, 2))})`)
    ok = bad.length === 0

    // ── CAPTURES (mobile + desktop, vue + page entière) ─────────────────────
    await p.evaluate(() => {
      const el = document.querySelector('[data-testid="wk-day-locked"]')
        || document.querySelector('[data-testid="wk-premium-price"]')
        || document.querySelector('[role="dialog"]')
      if (el) el.scrollIntoView({ block: "center" })
    })
    await p.waitForTimeout(250)
    await p.screenshot({ path: shotView })
    await p.screenshot({ path: shotFull, fullPage: true })
  } catch (e) {
    facts.error = String(e).slice(0, 180)
    ok = false
  }
  if (!ok) failures++
  console.log(`WEEKHUB_SHOT ${v.name} ok=${ok} profile=${v.profile} ms=${Date.now() - t0}`)
  if (bad.length) console.log(`  assertions=${JSON.stringify(bad)}`)
  console.log(`  facts=${JSON.stringify(facts)}`)
  await ctx.close()
}

await browser.close()
console.log(failures === 0 ? "WEEKHUB_AUDIT_OK" : `WEEKHUB_AUDIT_FAILURES=${failures}`)
process.exit(failures === 0 ? 0 : 1)