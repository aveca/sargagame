#!/usr/bin/env node
// SARG-A11Y-STORY-CLOSE-20261213-01
// Mesure RÉELLE des fermetures des StoryScenes sur le build local (390×844, iPhone 12).
// Lecture seule : n'écrit aucun fichier du produit, ne fabrique aucune donnée.
// Usage : node scripts/measurement/touch-targets-story-scenes-20261213.mjs [base]
// Sortie machine-lisible : STORY_CLOSE <surface> <w>x<h>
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

async function measure(path, surface, dialogLabel) {
  await page.goto(BASE + path, { waitUntil: 'load', timeout: 60000 })
  await page.waitForFunction(
    (label) => [...document.querySelectorAll('[role="dialog"]')].some((d) => (d.getAttribute('aria-label') || '').includes(label)),
    dialogLabel,
    { timeout: 25000 },
  )
  await page.waitForTimeout(600)
  const m = await page.evaluate((label) => {
    // DIALOG PRÉCIS de la StoryScene (d'autres dialogues - WhatsNewJournal, etc. -
    // peuvent être présents en premier dans le DOM avec leur propre « Fermer »).
    const dlg = [...document.querySelectorAll('[role="dialog"]')].find((d) => (d.getAttribute('aria-label') || '').includes(label))
    if (!dlg) return null
    const btn = [...dlg.querySelectorAll('button')].find((b) => /Fermer|Close|Cerrar/.test(b.getAttribute('aria-label') || ''))
    if (!btn) return null
    const r = btn.getBoundingClientRect()
    return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, label: btn.getAttribute('aria-label') || '' }
  }, dialogLabel)
  if (!m) {
    console.log(`STORY_CLOSE ${surface} MISSING`)
    return
  }
  console.log(`STORY_CLOSE ${surface} ${m.w}x${m.h} «${m.label}»`)
}

try {
  // Surface StoryScenes RÉELLEMENT atteignable par URL : StationStory
  // (/<slug>/?stations=1). Les entrées ?decouverte=1 / ?solutions=1 sont
  // redirigées vers /comprendre-sargasses/ / /nettoyer-sargasses/ (query perdue),
  // donc DiscoveryStory/SolutionsStory ne sont mesurables que si un jour une
  // route les expose à nouveau - leur fermeture est verrouillée par
  // tests/unit/story-scenes-close-touch-target.test.cjs (même style constant).
  await measure('/detection-satellite-sargasses/?stations=1', 'station', 'detection-satellite-sargasses')
} finally {
  await browser.close()
}
