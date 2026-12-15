/**
 * Mesure du PREMIER ÉCRAN (mission SARG-HOME-FIRSTSCREEN-OVERHAUL-20261216-01).
 *
 * Pour chaque viewport (390x844 mobile, 1280x800 desktop) sur le build local :
 *  - overlays fixed/sticky/absolute visibles simultanément (z-index, rect, texte)
 *  - chevauchements réels en px² entre ces overlays
 *  - ordre de lecture visuel (top→bottom, left→right)
 *  - texte < 14 px (mobile) et texte tronqué
 *  - captures d'écran avant/après
 *
 * Usage : node scripts/measurement/mission-firstscreen-measure.mjs [--url http://localhost:4188] [--tag before]
 */
import { chromium } from "playwright"
import { mkdirSync } from "node:fs"

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name)
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}
const URL = arg("--url", "http://localhost:4188")
const TAG = arg("--tag", "before")
const OUT = "scripts/measurement/firstscreen"
mkdirSync(OUT, { recursive: true })

const VIEWPORTS = [
  { name: "390x844", width: 390, height: 844, isMobile: true, hasTouch: true, dpr: 2 },
  { name: "1280x800", width: 1280, height: 800, isMobile: false, hasTouch: false, dpr: 1 },
]

const PROBE = () => {
  const vw = window.innerWidth, vh = window.innerHeight
  const visible = (el) => {
    const cs = getComputedStyle(el)
    if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return false
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return false
    return r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw
  }
  const describe = (el) => {
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    const ownText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join(" ")
      .replace(/\s+/g, " ")
    const text = (ownText || el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 110)
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      cls: typeof el.className === "string" ? el.className.split(/\s+/).filter(Boolean).slice(0, 4).join(".") : null,
      role: el.getAttribute("role") || null,
      z: cs.zIndex,
      pos: cs.position,
      pe: cs.pointerEvents,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      text,
    }
  }
  const all = Array.from(document.querySelectorAll("body *"))
  const overlays = []
  const seen = new Set()
  for (const el of all) {
    const cs = getComputedStyle(el)
    const positioned = cs.position === "fixed" || cs.position === "sticky" ||
      (cs.position === "absolute" && Number(cs.zIndex) >= 100)
    if (!positioned || !visible(el)) continue
    const r = el.getBoundingClientRect()
    const key = `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`
    if (seen.has(key)) continue
    // garde les overlays qui portent du contenu ou un z-index élevé
    const z = Number(cs.zIndex) || 0
    const hasText = (el.innerText || "").trim().length > 2
    const isNamed = el.className && typeof el.className === "string" &&
      /hh-root|sg-map-chrome|cookie|banner|popup|modal|toast|premium|paywall|fab|mapnav|freshpill|onboard/i.test(el.className)
    if (z < 100 && !hasText && !isNamed) continue
    if (!hasText && !isNamed) continue
    // ignore les conteneurs plein écran purement structurels (racine app)
    if (r.width >= vw && r.height >= vh && z < 10) continue
    seen.add(key)
    overlays.push(describe(el))
    ;(window.__missionOverlayNodes ||= []).push(el)
  }
  // intersections px² (on ignore les paires parent/enfant : même surface)
  const nodes = window.__missionOverlayNodes || []
  const inter = []
  for (let i = 0; i < overlays.length; i++) {
    for (let j = i + 1; j < overlays.length; j++) {
      const na = nodes[i], nb = nodes[j]
      if (na && nb && (na.contains(nb) || nb.contains(na))) continue
      const a = overlays[i].rect, b = overlays[j].rect
      const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
      const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
      if (w * h > 200) inter.push({ a: i, b: j, area: w * h })
    }
  }
  // texte trop petit / tronqué
  const smallText = [], truncated = []
  const textSeen = new Set()
  for (const el of all) {
    if (!visible(el)) continue
    const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
    if (!own) continue
    const cs = getComputedStyle(el)
    const fs = parseFloat(cs.fontSize)
    const txt = el.innerText.trim().replace(/\s+/g, " ").slice(0, 80)
    if (!txt) continue
    const key = `${el.tagName}.${cs.fontSize}:${txt}`
    if (textSeen.has(key)) continue
    textSeen.add(key)
    if (fs < 14) smallText.push({ fs, text: txt, cls: typeof el.className === "string" ? el.className.split(/\s+/).slice(0, 3).join(".") : null })
    // Troncature RÉELLE : on mesure la boîte des NŒUDS TEXTE (Range), pas
    // scrollWidth (qui inclut les pseudo-éléments décoratifs animés, ex. le
    // shine du CTA → faux positif de 1416 px).
    let clipped = false
    try {
      // Un débordement ne « tronque » que si la boîte (ou un parent proche) le
      // CLIPPE ; sinon le texte reste peint (ex. titre Anton qui dépasse de 3 px).
      const clips = (node) => {
        const c = getComputedStyle(node)
        return c.overflowX !== "visible" || c.overflowY !== "visible" || c.textOverflow === "ellipsis"
      }
      let clipper = el
      for (let k = 0; k < 4 && clipper && !clips(clipper); k++) clipper = clipper.parentElement
      if (clipper && clips(clipper)) {
        const range = document.createRange()
        range.selectNodeContents(el)
        const box = clipper.getBoundingClientRect()
        const rects = [...range.getClientRects()]
        const over = Math.max(0, ...rects.filter((r) => r.width > 1).map((r) => Math.max(r.right - box.right, r.bottom - box.bottom)))
        clipped = over > 1
        if (clipped) el.__missionOver = Math.round(over)
      }
    } catch (_) {}
    if (clipped && txt.length > 2) truncated.push({ text: txt, cw: el.clientWidth, ch: el.clientHeight, over: el.__missionOver || 0, cls: typeof el.className === "string" ? el.className.split(/\s+/).slice(0, 3).join(".") : null })
  }
  return { vw, vh, overlays, inter, smallText, truncated }
}

const browser = await chromium.launch()
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.dpr, isMobile: vp.isMobile, hasTouch: vp.hasTouch,
    locale: "fr-FR",
  })
  const page = await ctx.newPage()
  await page.goto(URL.includes("?") ? URL : URL + "/", { waitUntil: "networkidle", timeout: 60000 })
  await page.waitForTimeout(3500)
  await page.screenshot({ path: `${OUT}/${TAG}-${vp.name}-with-cookie.png` })
  const cookie = page.locator(".sg-cookie-banner button").filter({ hasText: /Refuser|Decline|Rechazar/ }).first()
  if (await cookie.count()) { await cookie.click().catch(() => {}); await page.waitForTimeout(800) }
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${OUT}/${TAG}-${vp.name}.png` })
  const m = await page.evaluate(PROBE)
  console.log(`\n===== ${vp.name} (${TAG}) =====`)
  console.log("OVERLAYS:", m.overlays.length)
  m.overlays
    .map((o, i) => ({ ...o, i }))
    .sort((a, b) => (Number(b.z) || 0) - (Number(a.z) || 0))
    .forEach((o) => {
      console.log(`  [${o.i}] z=${o.z} ${o.pos} ${o.pe} ${o.rect.x},${o.rect.y} ${o.rect.w}x${o.rect.h} .${o.cls || ""} ${o.role ? "role=" + o.role : ""} :: ${o.text}`)
    })
  console.log("OVERLAPS (px²):")
  m.inter.sort((a, b) => b.area - a.area).forEach(({ a, b, area }) => {
    console.log(`  ${area}px²  [${a}] ${m.overlays[a].cls || m.overlays[a].tag}  ×  [${b}] ${m.overlays[b].cls || m.overlays[b].tag}`)
  })
  console.log("TEXT < 14px:", m.smallText.length)
  m.smallText.slice(0, 40).forEach((s) => console.log(`  ${s.fs}px .${s.cls || ""} :: ${s.text}`))
  console.log("TRUNCATED:", m.truncated.length)
  m.truncated.slice(0, 25).forEach((s) => console.log(`  +${s.over}px box ${s.cw}x${s.ch} .${s.cls || ""} :: ${s.text}`))
  await ctx.close()
}
await browser.close()
