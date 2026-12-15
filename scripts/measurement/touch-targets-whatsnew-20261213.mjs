#!/usr/bin/env node
// SARG-A11Y-WHATSNEW-CLOSE-20261213-01
// Mesure RÉELLE de la fermeture du journal « Nouveautés » (WhatsNewJournal)
// sur le build local (390×844, iPhone 12). Lecture seule, aucune donnée fabriquée.
// Usage : node scripts/measurement/touch-targets-whatsnew-20261213.mjs [base]
// Sortie machine-lisible : WHATSNEW_CLOSE <w>x<h>
import { chromium, devices } from 'playwright'

const BASE = process.argv[2] || 'http://localhost:4173'
const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: devices['iPhone 12'].userAgent,
  // Mesure du build local réel : le SW de l'app ne doit pas servir un bundle pré-caché.
  serviceWorkers: 'block',
})
const page = await context.newPage()

// État réel d'un visiteur qui REVIENT avec une baseline de release plus ancienne :
// le journal « Nouveautés » n'est montré qu'à ce cas (jamais au tout 1er passage).
// Aucune donnée produit n'est inventée : on ne fait que rejouer un historique local.
await page.addInitScript(() => {
  try {
    localStorage.setItem('sg_rel_seen', 'v0')
    localStorage.setItem('sg_visit_count', '2')
  } catch (_) {}
})

try {
  await page.goto(BASE + '/', { waitUntil: 'load', timeout: 60000 })
  await page.waitForFunction(
    () => [...document.querySelectorAll('[role="dialog"]')].some((d) => /Nouveautés|What's new|Novedades/.test(d.getAttribute('aria-label') || '')),
    null,
    { timeout: 25000 },
  )
  await page.waitForTimeout(600)
  const m = await page.evaluate(() => {
    const dlg = [...document.querySelectorAll('[role="dialog"]')].find((d) => /Nouveautés|What's new|Novedades/.test(d.getAttribute('aria-label') || ''))
    if (!dlg) return null
    const btn = [...dlg.querySelectorAll('button')].find((b) => /Fermer|Close|Cerrar/.test(b.getAttribute('aria-label') || ''))
    if (!btn) return null
    const r = btn.getBoundingClientRect()
    return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, label: btn.getAttribute('aria-label') || '' }
  })
  console.log(m ? `WHATSNEW_CLOSE ${m.w}x${m.h} «${m.label}»` : 'WHATSNEW_CLOSE MISSING')
} finally {
  await browser.close()
}
