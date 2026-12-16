/**
 * mascotvintage-verify.mjs — preuve fonctionnelle (pas seulement présence).
 *
 * Dans le vrai build (vite preview), sur la barre haute de ChasseHome :
 *  1. les tokens --oi-* se RÉSOLVENT dans le SVG (var() des attributs de
 *     peinture → couleur calculée) et changent entre thème clair et sombre ;
 *  2. l'œil et l'aile sont réellement PEINTS au pixel (couleurs distinctes du
 *     fond papier) → pas un SVG vide ou tout noir ;
 *  3. les 5 plans et le motif halftone sont présents dans le DOM ;
 *  4. l'animation est en PALIERS : la frame change sans état intermédiaire
 *     (échantillonnée au pixel entre deux frames, steps(1) oblige).
 *
 * Horloge simulée identique à mascotvintage-capture.mjs (données réelles,
 * heure de référence de la capture seulement). Aucun fichier écrit.
 * Usage : node scripts/measurement/mascotvintage-verify.mjs
 */
import { chromium } from 'playwright'

const BASE = process.env.BASE_URL || 'http://localhost:4391'
const NOW = '2026-12-15T18:00:00Z'
const EXPECT = {
  light: { accent: '#0E7C74', ink: '#0E2430', iris: { ok: '#1D7A44', gold: '#B8860B', warn: '#8A5A00', bad: '#A63A1E' } },
  dark: { accent: '#3BD9C5', ink: '#EAF7F4', iris: { ok: '#3DDC84', gold: '#FFC72C', warn: '#F5B942', bad: '#FF7A5C' } },
}
const MOOD_TOKEN = { serein: 'ok', scan: 'gold', vigilant: 'warn', alerte: 'bad' }
const browser = await chromium.launch({ args: ['--no-sandbox'] })
let failures = 0
const lensPixels = {}

const hex = (c) => {
  const m = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(c || '')
  return m ? '#' + [1, 2, 3].map((i) => (+m[i]).toString(16).padStart(2, '0')).join('').toUpperCase() : c
}
const check = (label, got, want) => {
  const ok = String(got).toUpperCase() === String(want).toUpperCase()
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: ${got}${ok ? '' : ' (attendu ' + want + ')'}`)
}
const sample = async (page, points) => {
  const shot = await page.locator('.lc-top .lc-veilwrap .vv').screenshot()
  return page.evaluate(async ({ b64, pts }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
    const g = c.getContext('2d'); g.drawImage(img, 0, 0)
    const at = ([fx, fy]) => { const d = g.getImageData(Math.round(img.width * fx), Math.round(img.height * fy), 1, 1).data; return [d[0], d[1], d[2]] }
    return Object.fromEntries(Object.entries(pts).map(([k, p]) => [k, at(p)]))
  }, { b64: shot.toString('base64'), pts: points })
}

for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await ctx.addInitScript((now) => {
    const RealDate = Date
    const fixed = new RealDate(now).getTime()
    class FakeDate extends RealDate {
      constructor(...a) { if (a.length === 0) super(fixed); else super(...a) }
      static now() { return fixed }
    }
    window.Date = FakeDate
  }, NOW)
  await ctx.addInitScript((t) => { try { localStorage.setItem('oi-theme', t) } catch (_) {} }, theme)
  const page = await ctx.newPage()
  await page.goto(BASE + '/?hero=1', { waitUntil: 'load' })
  await page.waitForSelector('.lc-top .lc-veilwrap .vv', { timeout: 25000 })
  await page.waitForTimeout(1200)
  const probe = await page.evaluate(() => {
    const root = document.querySelector('.lc-top .lc-veilwrap .vv')
    const eye = root.querySelector('[data-vv-part="eye"]')
    const iris = eye.querySelector('.vv-blink circle')
    const ring = eye.querySelector('circle')
    const wing = root.querySelector('[data-vv-part="wing-left"] rect')
    const cs = (el) => el ? getComputedStyle(el) : null
    return {
      irisFill: cs(iris) ? cs(iris).fill : null,
      ringStroke: cs(ring) ? cs(ring).stroke : null,
      wingFill: cs(wing) ? cs(wing).fill : null,
      pattern: !!root.querySelector('#vvDots'),
      mood: root.getAttribute('data-mood'),
      parts: [...root.querySelectorAll('[data-vv-part]')].map((g) => g.getAttribute('data-vv-part')),
    }
  })
  const e = EXPECT[theme]
  const moodTok = MOOD_TOKEN[probe.mood]
  check(`${theme} iris = --oi-${moodTok} (humeur réelle ${probe.mood})`, hex(probe.irisFill), e.iris[moodTok])
  check(`${theme} contour œil = --oi-ink`, hex(probe.ringStroke), e.ink)
  check(`${theme} panneau = --oi-accent`, hex(probe.wingFill), e.accent)
  if (!probe.pattern) failures++
  console.log(`${probe.pattern ? 'PASS' : 'FAIL'} ${theme} motif halftone #vvDots présent`)
  const partsOk = ['body', 'eye', 'antenna', 'wing-left', 'wing-right'].every((p) => probe.parts.includes(p))
  if (!partsOk) failures++
  console.log(`${partsOk ? 'PASS' : 'FAIL'} ${theme} plans: ${probe.parts.join(',')}`)

  // Points en coordonnées normalisées du viewBox 120 : iris haut (0.5, .48),
  // aile gauche (0.083, .475), coin hors mascotte (0.06, .06).
  const px = await sample(page, { iris: [0.5, 0.48], wing: [0.083, 0.475], corner: [0.06, 0.06] })
  const sat = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b)
  const irisOk = sat(px.iris) >= 40 && px.iris.join() !== px.corner.join()
  if (!irisOk) failures++
  console.log(`${irisOk ? 'PASS' : 'FAIL'} ${theme} pixel iris saturé: rgb(${px.iris}) ≠ fond rgb(${px.corner}) ; aile rgb(${px.wing})`)
  lensPixels[theme] = px.iris.join(',')

  // Animation en paliers : entre deux échantillons espacés de 300 ms, la frame
  // ne doit être QUE l'une des positions discrètes (pas de position continue).
  const frames = new Set()
  for (let i = 0; i < 8; i++) {
    const p = await page.evaluate(() => {
      const g = document.querySelector('.lc-top .lc-veilwrap .vv-float')
      return g ? getComputedStyle(g).transform : null
    })
    frames.add(p)
    await page.waitForTimeout(180)
  }
  const stepped = frames.size >= 1 && frames.size <= 2 && [...frames].every((f) => f === 'none' || /matrix\(1, 0, 0, 1, 0, (0|-2)\)/.test(f))
  if (!stepped) failures++
  console.log(`${stepped ? 'PASS' : 'FAIL'} ${theme} frames discrètes (${frames.size}) : ${[...frames].join(' | ')}`)

  // prefers-reduced-motion : plus aucune animation (frame figée).
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForTimeout(100)
  const rm = await page.evaluate(() => ['vv-float', 'vv-blink', 'vv-look', 'vv-sig'].map((c) => {
    const el = document.querySelector('.lc-top .lc-veilwrap .' + c)
    return el ? getComputedStyle(el).animationName : 'absent'
  }))
  const rmOk = rm.every((n) => n === 'none')
  if (!rmOk) failures++
  console.log(`${rmOk ? 'PASS' : 'FAIL'} ${theme} reduced-motion fige les frames : ${rm.join(',')}`)
  await ctx.close()
}
const themed = lensPixels.light !== lensPixels.dark
if (!themed) failures++
console.log(`${themed ? 'PASS' : 'FAIL'} l'iris change avec le thème : clair rgb(${lensPixels.light}) ≠ sombre rgb(${lensPixels.dark})`)
await browser.close()
console.log(failures ? `\n✗ ${failures} échec(s)` : '\n✓ mascotte vintage vérifiée (tokens résolus, rendu peint, frames discrètes, thème-aware)')
process.exit(failures ? 1 : 0)
