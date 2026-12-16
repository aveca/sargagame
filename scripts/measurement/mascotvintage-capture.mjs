/**
 * mascotvintage-capture.mjs — preuve visuelle AVANT/APRÈS de la mascotte
 * « Veilleur vintage » animée.
 *
 * Surface réelle : barre haute de ChasseHome (?hero=1), capturée dans le build
 * de production servi par `npx vite preview`.
 *   AVANT = ?hero=1&mascotvintage=0  (Veilleur 2D historique = rollback)
 *   APRÈS = ?hero=1                  (Veilleur vintage, défaut)
 *
 * Horloge simulée (Date seulement, timers réels) à l'instant où l'observation
 * satellite RÉELLE du repo (12:00Z) avait moins de 12 h : sans cela ChasseHome
 * affiche honnêtement « À VÉRIFIER » et la barre haute n'existe pas. AUCUNE
 * donnée n'est inventée : mêmes fichiers JSON, même UI, seule l'heure de
 * référence de la capture change.
 *
 * Sortie : docs/reports/assets/mascotvintage/
 *   - {before,after}-{390x844,1440x900}.webp         (plein écran)
 *   - {before,after}-topbar-{390x844,1440x900}.webp   (détail ×2 nearest)
 *   - dark-after-{390x844,1440x900}.webp              (tokens thème sombre)
 *
 * Prérequis : `npm run build` puis `npx vite preview --port 4391`.
 * Usage : node scripts/measurement/mascotvintage-capture.mjs
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'fs'
import sharp from 'sharp'

const BASE = process.env.BASE_URL || 'http://localhost:4391'
const OUT = 'docs/reports/assets/mascotvintage'
const NOW = '2026-12-15T18:00:00Z' // observation réelle 12:00Z → 6 h d'âge
mkdirSync(OUT, { recursive: true })

const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844, mobile: true },
  { name: '1440x900', width: 1440, height: 900, mobile: false },
]
const VARIANTS = [
  { name: 'before', qs: '?hero=1&mascotvintage=0', expectVintage: false },
  { name: 'after', qs: '?hero=1', expectVintage: true },
]

function fakeClockScript(now) {
  return `(() => {
    const RealDate = Date
    const fixed = new RealDate(${JSON.stringify(now)}).getTime()
    class FakeDate extends RealDate {
      constructor(...a) { if (a.length === 0) super(fixed); else super(...a) }
      static now() { return fixed }
    }
    window.Date = FakeDate
  })()`
}

const browser = await chromium.launch({ args: ['--no-sandbox'] })
const summary = []
for (const vp of VIEWPORTS) {
  for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1, isMobile: vp.mobile, hasTouch: vp.mobile,
      colorScheme: theme,
    })
    await ctx.addInitScript(fakeClockScript(NOW))
    await ctx.addInitScript((t) => { try { localStorage.setItem('oi-theme', t) } catch (_) {} }, theme)
    const page = await ctx.newPage()
    const list = theme === 'dark' ? VARIANTS.filter((v) => v.name === 'after') : VARIANTS
    for (const v of list) {
      await page.goto(BASE + '/' + v.qs, { waitUntil: 'load' })
      await page.waitForSelector('.lc-top .lc-veilwrap svg', { timeout: 25000 })
      await page.waitForTimeout(1200) // chunk lazy + fonts + frames posées
      const probe = await page.evaluate(() => {
        const wrap = document.querySelector('.lc-top .lc-veilwrap')
        const svg = wrap && wrap.querySelector('svg')
        const r = svg && svg.getBoundingClientRect()
        return {
          hasVintage: !!(wrap && wrap.querySelector('.vv')),
          has2d: !!(wrap && wrap.querySelector('.lc-veil')),
          width: r ? Math.round(r.width) : 0, height: r ? Math.round(r.height) : 0,
          mood: wrap && wrap.querySelector('[data-mood]') ? wrap.querySelector('[data-mood]').getAttribute('data-mood') : null,
          parts: wrap ? wrap.querySelectorAll('[data-vv-part]').length : 0,
          theme: document.documentElement.getAttribute('data-oi-theme') || 'dark',
        }
      })
      if (probe.hasVintage !== v.expectVintage) throw new Error(`${v.name} ${vp.name}: .vv=${probe.hasVintage}, attendu ${v.expectVintage}`)
      if (probe.width !== 52 || probe.height !== 52) throw new Error(`${v.name} ${vp.name}: dimensions ${probe.width}x${probe.height} ≠ 52x52`)
      if (v.expectVintage && probe.parts !== 5) throw new Error(`${v.name} ${vp.name}: ${probe.parts} plans, attendu 5`)
      const png = await page.screenshot()
      const prefix = theme === 'dark' ? 'dark-' : ''
      const file = `${OUT}/${prefix}${v.name}-${vp.name}.webp`
      await sharp(png).webp({ quality: 82 }).toFile(file)
      const clip = { x: 8, y: 6, width: Math.min(vp.width - 16, 260), height: 70 }
      const png2 = await page.screenshot({ clip })
      const file2 = `${OUT}/${prefix}${v.name}-topbar-${vp.name}.webp`
      await sharp(png2).resize({ width: clip.width * 2, kernel: 'nearest' }).webp({ quality: 90 }).toFile(file2)
      summary.push({ variant: v.name, theme, viewport: vp.name, file, ...probe })
      console.log(`${prefix}${v.name}`.padEnd(14), vp.name.padEnd(8), `.vv=${probe.hasVintage} .lc-veil=${probe.has2d} ${probe.width}x${probe.height} mood=${probe.mood} parts=${probe.parts} theme=${probe.theme}`)
    }
    await ctx.close()
  }
}
await browser.close()
console.log('\n' + JSON.stringify(summary, null, 2))
