#!/usr/bin/env node
/**
 * d6-commercial-measure.mjs
 * SARG-PE2027-D6-COMMERCIAL-20261216-01
 *
 * Mesure l'état RÉEL de /offres/ et /premium/ (Chromium, 390x844 / 768x1024 /
 * 1440x900) à partir du HTML généré par les bibliothèques de production :
 *   scripts/lib/offers-page.cjs  → buildOffersPage(region, iso)
 *   scripts/lib/premium-page.cjs → buildPage(region)
 *
 * Pour chaque page × viewport : polices, couleurs, composants, tailles de
 * texte, cibles tactiles, débordement horizontal, captures PNG, et styles
 * calculés par « rôle » (sélecteurs stables avant/après migration).
 *
 * Usage :
 *   node scripts/measurement/d6-commercial-measure.mjs --mode before
 *   node scripts/measurement/d6-commercial-measure.mjs --mode after
 * Sortie : scripts/measurement/reports/d6-commercial-<mode>/
 */
import { chromium } from 'playwright'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const mode = (args[args.indexOf('--mode') + 1] || 'before').replace(/[^a-z0-9-]/gi, '')
const OUT = path.join(ROOT, 'scripts', 'measurement', 'reports', `d6-commercial-${mode}`)
const WWW = path.join(OUT, 'www')

fs.mkdirSync(OUT, { recursive: true })

const { buildOffersPage } = require(path.join(ROOT, 'scripts/lib/offers-page.cjs'))
const { buildPage } = require(path.join(ROOT, 'scripts/lib/premium-page.cjs'))
const { readObservationIso } = require(path.join(ROOT, 'scripts/lib/home-first.cjs'))
const { offerLang } = require(path.join(ROOT, 'scripts/lib/commercial-catalog.cjs'))

const REGIONS = ['mq', 'florida']
const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1440x900', width: 1440, height: 900 },
]

// ── Préparer une racine statique réelle (polices, scripts, pages générées) ──
fs.rmSync(WWW, { recursive: true, force: true })
fs.mkdirSync(WWW, { recursive: true })
fs.cpSync(path.join(ROOT, 'public', 'fonts'), path.join(WWW, 'fonts'), { recursive: true })
for (const f of ['b2b-capture.js', 'b2b-lead-form.js']) {
  const src = path.join(ROOT, 'public', f)
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(WWW, f))
}
// Le design system réel, servi comme il le sera en production.
fs.mkdirSync(path.join(WWW, 'design-system'), { recursive: true })
fs.copyFileSync(
  path.join(ROOT, 'src', 'design-system', 'ocean-intelligence.css'),
  path.join(WWW, 'design-system', 'ocean-intelligence.css')
)

for (const id of REGIONS) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', `${id}.json`), 'utf8'))
  const dir = path.join(WWW, id)
  fs.mkdirSync(path.join(dir, 'offres'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'premium'), { recursive: true })
  const iso = readObservationIso(ROOT, id)
  fs.writeFileSync(path.join(dir, 'offres', 'index.html'), buildOffersPage(region, iso), 'utf8')
  const premiumRegion = Object.assign({}, region, { primaryLang: offerLang(region) })
  fs.writeFileSync(path.join(dir, 'premium', 'index.html'), buildPage(premiumRegion), 'utf8')
  // Les liens légaux/footer de /offres/ ne sont pas nécessaires au rendu.
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' }
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (p.endsWith('/')) p += 'index.html'
  const file = path.join(WWW, p.replace(/^\/+/, ''))
  if (!file.startsWith(WWW) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.statusCode = 404
    res.end('not found')
    return
  }
  res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream')
  fs.createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`

// ── Extraction dans la page ───────────────────────────────────────────────
function collect() {
  const seen = new Set()
  const fonts = {}
  const colors = {}
  const bgs = {}
  const small = []
  const tinyTargets = []
  const all = Array.from(document.querySelectorAll('body *'))
  for (const el of all) {
    const cs = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) continue
    const txt = (el.childNodes.length && Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) ? el.textContent.trim() : ''
    const fam = cs.fontFamily
    fonts[fam] = (fonts[fam] || 0) + 1
    if (txt) {
      colors[cs.color] = (colors[cs.color] || 0) + 1
      if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)') bgs[cs.backgroundColor] = (bgs[cs.backgroundColor] || 0) + 1
      const px = parseFloat(cs.fontSize)
      if (px < 14 && !seen.has(el)) {
        seen.add(el)
        small.push({ text: txt.slice(0, 60), px, color: cs.color })
      }
    }
    if (el.matches('a, button, input, select, textarea, [role="radio"], [role="button"]')) {
      if (rect.width < 44 || rect.height < 44) {
        tinyTargets.push({ tag: el.tagName.toLowerCase(), text: (el.textContent || el.name || '').trim().slice(0, 40), w: Math.round(rect.width), h: Math.round(rect.height) })
      }
    }
  }
  const ROLE_SELECTORS = {
    body: 'body',
    header: 'header, .oi-header',
    h1: 'h1',
    h2: 'h2',
    lead: '.lead, .sub',
    passCard: '#pass article, .offer, .oi-card',
    price: '#pass article h3, .price',
    perday: '.perday',
    premiumCTA: 'a.btn[href="/premium/"], .oi-btn--primary',
    payButton: '#payBtn, .buy',
    emailInput: '#email',
    incl: '.incl',
    proof: '.proof',
    observation: '.obs',
    offersGrid: '#offers, #pass',
    badge: '.badge, .oi-pill',
    footer: 'footer, .oi-foot, .site-foot',
    footerLink: 'footer a, .links a',
    submit: 'form[data-sg-lead] button[type=submit]',
    proSection: '#pro',
    howSection: '#how',
  }
  const roles = {}
  for (const [role, sel] of Object.entries(ROLE_SELECTORS)) {
    const el = document.querySelector(sel)
    if (!el) { roles[role] = null; continue }
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    roles[role] = {
      sel,
      tag: el.tagName.toLowerCase(),
      fontFamily: cs.fontFamily,
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      lineHeight: cs.lineHeight,
      color: cs.color,
      background: cs.backgroundColor,
      border: cs.borderTopWidth + ' ' + cs.borderTopStyle + ' ' + cs.borderTopColor,
      radius: cs.borderRadius,
      padding: cs.padding,
      w: Math.round(r.width),
      h: Math.round(r.height),
      text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80),
    }
  }
  return {
    title: document.title,
    url: location.pathname,
    bodyFont: getComputedStyle(document.body).fontFamily,
    bodySize: getComputedStyle(document.body).fontSize,
    bg: getComputedStyle(document.body).backgroundColor,
    ink: getComputedStyle(document.body).color,
    hScroll: { scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth },
    fonts,
    colors,
    bgs,
    textUnder14: small,
    targetsUnder44: tinyTargets,
    roles,
  }
}

const browser = await chromium.launch()
const report = { mode, generatedAt: new Date().toISOString(), base: BASE, pages: {} }
try {
  for (const id of REGIONS) {
    for (const pageName of ['offres', 'premium']) {
      const key = `${id}/${pageName}`
      report.pages[key] = {}
      for (const vp of VIEWPORTS) {
        if (id === 'florida' && vp.name !== '390x844') continue
        const ctx = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          deviceScaleFactor: 1,
          reducedMotion: 'reduce',
          locale: id === 'mq' ? 'fr-FR' : 'en-US',
        })
        const page = await ctx.newPage()
        await page.goto(`${BASE}/${id}/${pageName}/`, { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts.ready)
        const data = await page.evaluate(collect)
        const shot = path.join(OUT, `${id}-${pageName}-${vp.name}.png`)
        await page.screenshot({ path: shot, fullPage: true })
        data.screenshot = path.basename(shot)
        report.pages[key][vp.name] = data
        await ctx.close()
      }
    }
  }
} finally {
  await browser.close()
  server.close()
}

fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(report, null, 2))
// Résumé lisible
const lines = [`# Mesure ${mode} — /offres/ et /premium/`, '']
for (const [key, vps] of Object.entries(report.pages)) {
  for (const [vp, d] of Object.entries(vps)) {
    lines.push(`## ${key} @ ${vp}`)
    lines.push(`- body font: ${d.bodyFont} · ${d.bodySize} · bg ${d.bg} · ink ${d.ink}`)
    lines.push(`- texte < 14px: ${d.textUnder14.length} · cibles < 44px: ${d.targetsUnder44.length} · hScroll ${d.hScroll.scrollWidth}/${d.hScroll.clientWidth}`)
    lines.push(`- rôles: h1=${d.roles.h1 && d.roles.h1.fontFamily + ' ' + d.roles.h1.fontSize}; payButton=${d.roles.payButton && d.roles.payButton.background}; footer=${d.roles.footer && d.roles.footer.color}`)
    lines.push('')
  }
}
fs.writeFileSync(path.join(OUT, 'summary.md'), lines.join('\n'), 'utf8')
console.log(lines.join('\n'))
console.log(`\nSortie : ${OUT}`)
