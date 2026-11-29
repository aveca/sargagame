// Audit visuel de la carte premium du hub « Ma semaine » (« Ton Veilleur
// personnel », src/WeekHub.jsx) — preuve « avant / après » de la mission V-01
// (revue CRO REV-3, SG-P1-002) : le prix d'entrée doit être ANNONCÉ sur la carte,
// dérivé de src/lib/pricing.js (aucun montant figé) + devise de la région.
//
// POURQUOI UN HARNESS : la carte est inatteignable en production — l'unique
// entrée du hub (pastille digest, WorldMapView) est abonné-only, la carte est
// non-abonné-only (chemin mort depuis b6211883b, cf.
// docs/mission-reviews/REV-V-01-weekhub-price.md). On rend donc le VRAI
// composant via tests/harness/weekhub-premium-harness.html (dev-only, hors
// bundle), avec isPremium=false = l'état qu'aurait un gratuit dans le hub.
//
// Loi du repo respectée : les couleurs/tailles viennent de getComputedStyle()
// (jamais d'une capture) ; les captures ne sont que des artefacts joints.
// AUCUN paiement initié : onPremium du harness est un no-op journalisé.
//
// Usage :
//   npx vite --port 5173                                  (serveur dev, requis)
//   node scripts/weekhub-audit-shots.mjs                  (sortie dans OUT_DIR)
//   $env:SMOKE_BASE="http://127.0.0.1:5173"; $env:OUT_DIR="C:\\...\\before"
//
// Sortie : une ligne JSON par variante (WEEKHUB_SHOT) + captures PNG.
// Code de retour : 1 si UNE assertion échoue (prix manquant, mauvais montant,
// devise fausse, carte visible là où elle doit être cachée, erreur JS).
import { chromium } from "playwright"

const BASE = process.env.SMOKE_BASE || "http://127.0.0.1:5173"
const OUT = process.env.OUT_DIR || "C:/Users/user/AppData/Local/Temp/opencode/weekhub-audit"
const HARNESS = "/tests/harness/weekhub-premium-harness.html"

// Matrice de preuve : mobile (device principal iPhone 12 390×844) + desktop,
// 3 langues, 2 devises, et les 2 prévisions négatives (abonné / ?whcta=0).
const VARIANTS = [
  {
    name: "mobile-fr-eur", w: 390, h: 844, isMobile: true, dsf: 2,
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    params: "lang=fr&island=mq", expect: "À partir de 7,99 € · paiement unique, sans abonnement",
  },
  {
    name: "mobile-en-usd", w: 390, h: 844, isMobile: true, dsf: 2,
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    params: "lang=en&island=florida", expect: "From $8.99 · one-time payment, no subscription",
  },
  {
    name: "mobile-es-eur", w: 390, h: 844, isMobile: true, dsf: 2,
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    params: "lang=es&island=mq", expect: "Desde 7,99 € · pago único, sin suscripción",
  },
  {
    name: "desktop-fr-eur", w: 1440, h: 900, isMobile: false, dsf: 1, ua: undefined,
    params: "lang=fr&island=mq", expect: "À partir de 7,99 € · paiement unique, sans abonnement",
  },
  {
    name: "mobile-premium-hidden", w: 390, h: 844, isMobile: true, dsf: 2,
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    params: "lang=fr&island=mq&premium=1", expect: null, // abonné → AUCUNE carte
  },
  {
    name: "mobile-whcta-rollback", w: 390, h: 844, isMobile: true, dsf: 2,
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    params: "lang=fr&island=mq&whcta=0", expect: null, // rollback prod → carte + prix cachés
  },
]

const browser = await chromium.launch()
let failures = 0

for (const v of VARIANTS) {
  const ctx = await browser.newContext({
    viewport: { width: v.w, height: v.h },
    deviceScaleFactor: v.dsf,
    isMobile: v.isMobile,
    hasTouch: v.isMobile,
    userAgent: v.ua,
  })
  const p = await ctx.newPage()
  const errs = []
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 140)) })
  p.on("pageerror", (e) => errs.push("PAGEERROR " + String(e).slice(0, 140)))

  const t0 = Date.now()
  let facts = {}
  let ok = false
  const shotView = `${OUT}/${v.name}.png`
  const shotFull = `${OUT}/${v.name}-full.png`
  try {
    await p.goto(`${BASE}${HARNESS}?${v.params}`, { waitUntil: "load", timeout: 60000 })
    await p.waitForSelector('[role="dialog"]', { timeout: 30000 })
    await p.waitForTimeout(900) // laisse la carte premium se peindre

    facts = await p.evaluate(() => {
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
      const ctaR = cta ? cta.getBoundingClientRect() : null
      // Nom accessible du CTA (le prix doit être dedans : annoncé avant l'action).
      const accName = cta ? (cta.textContent || "").replace(/\s+/g, " ").trim() : null
      return {
        priceText: price ? (price.textContent || "").replace(/\s+/g, " ").trim() : null,
        priceVisible: price ? vis(price) : false,
        priceInViewport: !!r && r.top < innerHeight && r.bottom > 0,
        priceStyle: s ? { color: s.color, fontSize: s.fontSize, fontFamily: s.fontFamily.slice(0, 40), fontWeight: s.fontWeight } : null,
        priceBox: r ? { y: Math.round(r.y), h: Math.round(r.height), w: Math.round(r.width) } : null,
        ctaText: cta ? (cta.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80) : null,
        ctaContainsPrice: !!(accName && price && accName.includes((price.textContent || "").trim().slice(0, 12))),
        ctaStyle: ctaS ? { color: ctaS.color, background: ctaS.backgroundImage || ctaS.backgroundColor } : null,
        ctaBox: ctaR ? { y: Math.round(ctaR.y), h: Math.round(ctaR.height) } : null,
        viewport: { w: innerWidth, h: innerHeight },
      }
    })

    if (v.expect) {
      // La carte DOIT annoncer exactement ce prix, visible, dans le nom accessible.
      ok = !!facts.priceText &&
        facts.priceText === v.expect &&
        facts.priceVisible &&
        facts.priceInViewport &&
        facts.ctaContainsPrice &&
        errs.length === 0
    } else {
      // Prévision négative : AUCUNE carte, AUCUN prix.
      ok = facts.priceText === null && errs.length === 0
    }

    await p.evaluate(() => {
      const el = document.querySelector('[data-testid="wk-premium-price"]') || document.querySelector('[role="dialog"]')
      if (el) el.scrollIntoView({ block: "center" })
    })
    await p.waitForTimeout(250)
    await p.screenshot({ path: shotView })
    await p.screenshot({ path: shotFull, fullPage: true })
  } catch (e) {
    facts = { error: String(e).slice(0, 160) }
    ok = false
  }
  if (!ok) failures++
  console.log(`WEEKHUB_SHOT ${v.name} ok=${ok} ms=${Date.now() - t0} errors=${JSON.stringify(errs.slice(0, 4))}`)
  console.log(`  facts=${JSON.stringify(facts)}`)
  await ctx.close()
}

await browser.close()
console.log(failures === 0 ? "WEEKHUB_AUDIT_OK" : `WEEKHUB_AUDIT_FAILURES=${failures}`)
process.exit(failures === 0 ? 0 : 1)