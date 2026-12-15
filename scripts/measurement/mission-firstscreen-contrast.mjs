/**
 * Contraste AA + géométrie des micro-libellés du premier écran.
 * Usage : node scripts/measurement/mission-firstscreen-contrast.mjs [--url http://localhost:4188]
 */
import { chromium } from "playwright"

const arg = (n, f) => { const i = process.argv.indexOf(n); return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : f }
const URL = arg("--url", "http://localhost:4188")

const PROBE = () => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const p = m[1].split(",").map((x) => parseFloat(x))
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
  }
  const lum = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const blend = (top, bottom) => ({
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1,
  })
  const effBg = (el) => {
    let acc = null
    let n = el
    while (n && n !== document.documentElement) {
      const cs = getComputedStyle(n)
      const c = parse(cs.backgroundColor)
      if (c && c.a > 0) acc = acc ? blend(acc, c) : c
      if (acc && acc.a >= 1) return acc
      n = n.parentElement
    }
    return acc || { r: 255, g: 255, b: 255, a: 1 }
  }
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
  const out = []
  for (const el of document.querySelectorAll(".hh-root *, .sg-onink-scope *")) {
    const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
    if (!own) continue
    const r = el.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === "hidden" || cs.display === "none" || parseFloat(cs.opacity) === 0) continue
    const fg = parse(cs.color)
    if (!fg) continue
    // Fond en dégradé (background-image) : non calculable fiablement ici → ignoré.
    let hasGradient = false
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      if (getComputedStyle(n).backgroundImage !== "none") { hasGradient = true; break }
    }
    if (hasGradient) continue
    const bg = effBg(el)
    const fgOpaque = blend(fg, bg)
    const cr = ratio(fgOpaque, bg)
    const fs = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700
    const large = fs >= 24 || (fs >= 18.66 && bold)
    const need = large ? 3 : 4.5
    if (cr < need) out.push({
      text: el.innerText.trim().replace(/\s+/g, " ").slice(0, 60),
      cls: typeof el.className === "string" ? el.className : "",
      fs, bold, cr: Math.round(cr * 100) / 100, need,
      fg: cs.color, bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
    })
  }
  // Géométrie de la pill de fraîcheur carte
  const lbl = document.querySelector(".sg-freshlbl")
  const pill = document.querySelector(".sg-freshpill")
  const geo = lbl && pill ? {
    pill: (() => { const q = pill.getBoundingClientRect(); return { w: q.width, h: q.height, left: q.left } })(),
    label: (() => { const q = lbl.getBoundingClientRect(); return { w: q.width, h: q.height, scrollW: lbl.scrollWidth, clientW: lbl.clientWidth, text: lbl.textContent } })(),
    children: [...pill.children].map((c) => { const q = c.getBoundingClientRect(); return { cls: typeof c.className === "string" ? c.className : c.tagName, w: q.width } }),
  } : null
  return { failures: out, geo }
}

const browser = await chromium.launch()
for (const vp of [{ name: "390x844", width: 390, height: 844, isMobile: true, hasTouch: true }, { name: "1280x800", width: 1280, height: 800 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: vp.isMobile ? 2 : 1 })
  const page = await ctx.newPage()
  await page.goto(URL + "/", { waitUntil: "networkidle", timeout: 60000 })
  await page.waitForTimeout(3000)
  const cookie = page.locator(".sg-cookie-banner button").filter({ hasText: /Refuser|Decline|Rechazar/ }).first()
  if (await cookie.count()) await cookie.click().catch(() => {})
  await page.waitForTimeout(800)
  const r = await page.evaluate(PROBE)
  console.log(`\n===== ${vp.name} =====`)
  console.log("CONTRAST FAILURES:", r.failures.length)
  r.failures.forEach((f) => console.log(`  ${f.cr}:1 (besoin ${f.need}) ${f.fs}px${f.bold ? " bold" : ""} .${f.cls} fg=${f.fg} bg=${f.bg} :: ${f.text}`))
  console.log("FRESH PILL:", JSON.stringify(r.geo))
  await ctx.close()
}
await browser.close()
