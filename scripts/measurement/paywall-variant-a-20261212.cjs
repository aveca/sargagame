#!/usr/bin/env node
'use strict'
// Mesure QA Playwright 390x844 de la VARIANTE A du paywall
// (SARG-PAYWALL-VARIANT-A-20261212). Vérifie sur le RENDU RÉEL :
//   1. aucune taille de police < 14 px, sauf badges capitales (text-transform
//      uppercase) qui restent autorisés à 11 px ;
//   2. les prix affichés sont EXACTEMENT ceux dérivés de src/lib/pricing.js ;
//   3. le CTA de l'offre en avant est AU-DESSUS DU PLI (bottom <= viewport) ;
//   4. les 2 autres durées sont visibles (variante A) ;
//   5. capture d'écran 390x844 pour revue visuelle.
// Aucun paiement réel : la page ?paywall=1 n'ouvre que le storefront.
// Usage : npx vite build && npx vite preview --port 4173, puis
//   node scripts/measurement/paywall-variant-a-20261212.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const BASE = process.env.SMOKE_BASE || 'http://localhost:4173'

// Prix attendus DÉRIVÉS de la source de vérité client (aucune valeur inventée).
const pricing = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'pricing.js'), 'utf8')
const cents = {}
for (const key of ['p30', 'trip7', 'season']) {
  const m = pricing.match(new RegExp(key + ':\\s*Object\\.freeze\\(\\{\\s*eur:\\s*(\\d+),\\s*usd:\\s*(\\d+)'))
  cents[key] = m ? { eur: Number(m[1]), usd: Number(m[2]) } : null
}
const fmtEur = (c) => (c / 100).toFixed(2).replace('.', ',') + ' €'
const fmtUsd = (c) => '$' + (c / 100).toFixed(2)

let failures = 0
const check = (ok, label) => { console.log((ok ? '  OK ' : '  X ') + label); if (!ok) failures++ }

;(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] })
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(30000)
  await page.goto(BASE + '/?paywall=1', { waitUntil: 'load', timeout: 60000 })
  await page.waitForSelector('.sg-pass-storefront', { timeout: 30000 })
  await page.waitForTimeout(1200)

  const data = await page.evaluate(() => {
    const root = document.querySelector('.sg-pass-storefront')
    const vh = window.innerHeight
    const out = { vh, sub14: [], min: Infinity, cta: null, prices: {}, others: [] }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let n
    while ((n = walker.nextNode())) {
      const t = (n.nodeValue || '').trim()
      if (!t) continue
      const el = n.parentElement
      if (!el) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) continue
      const fs = parseFloat(cs.fontSize)
      out.min = Math.min(out.min, fs)
      if (fs < 14) out.sub14.push({ t: t.slice(0, 48), fs, upper: cs.textTransform === 'uppercase' })
    }
    const cta = [...root.querySelectorAll('button')].find(b => /Débloquer|Unlock|Desbloquear/.test((b.getAttribute('aria-label') || b.textContent) || ''))
    if (cta) {
      const r = cta.getBoundingClientRect()
      out.cta = { top: Math.round(r.top), bottom: Math.round(r.bottom), aboveFold: r.top >= 0 && r.bottom <= vh, label: (cta.getAttribute('aria-label') || cta.textContent || '').trim().slice(0, 70) }
    }
    for (const k of ['p30', 'trip7', 'season']) {
      const card = root.querySelector('[data-pass="' + k + '"]')
      out.prices[k] = card ? (card.querySelector('.anton') || {}).textContent : null
      out.prices[k] = out.prices[k] ? out.prices[k].trim() : null
      out.others.push({ k, visible: !!card && card.getBoundingClientRect().height > 0 })
    }
    return out
  })

  const shot = path.join(process.env.TEMP || '/tmp', 'paywall-variant-a-390x844.png')
  await page.screenshot({ path: shot })
  await browser.close()

  check(data.sub14.length === 0 || data.sub14.every(x => x.upper),
    `no text under 14px except uppercase badges (measured: ${JSON.stringify(data.sub14)})`)
  check(data.min >= 11, `absolute font floor >= 11px (measured ${data.min}px)`)

  const pricesOk = ['p30', 'trip7', 'season'].every(k => {
    const shown = data.prices[k]
    if (!cents[k] || !shown) return false
    return shown === fmtEur(cents[k].eur) || shown === fmtUsd(cents[k].usd)
  })
  check(pricesOk, `displayed prices match pricing.js (measured: ${JSON.stringify(data.prices)})`)

  check(!!data.cta && data.cta.aboveFold,
    `featured CTA above the fold at 390x844 (measured: ${JSON.stringify(data.cta)} vs viewport ${data.vh})`)
  check(data.others.every(o => o.visible),
    `the 2 other durations are visible (measured: ${JSON.stringify(data.others)})`)

  console.log('\nPAYWALL_A_MIN_FONT=' + data.min)
  console.log('PAYWALL_A_SUB14=' + JSON.stringify(data.sub14))
  console.log('PAYWALL_A_PRICES=' + JSON.stringify(data.prices))
  console.log('PAYWALL_A_CTA=' + JSON.stringify(data.cta))
  console.log('PAYWALL_A_OTHERS=' + JSON.stringify(data.others))
  console.log('PAYWALL_A_SCREENSHOT=' + shot)
  console.log('\nPAYWALL_A_MEASUREMENT ' + (failures ? 'FAIL' : 'PASS'))
  process.exit(failures ? 1 : 0)
})().catch((e) => { console.error('HARNESS CRASH', e); process.exit(1) })
