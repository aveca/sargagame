#!/usr/bin/env node
'use strict';
/**
 * capture-paywall.cjs — captures avant/après RÉELLES du paywall (preuve visuelle).
 *
 * Usage : node scripts/local-automation/capture-paywall.cjs <label>
 *   ex. : node scripts/local-automation/capture-paywall.cjs avant
 * Sortie : %LOCALAPPDATA%\SargaAutomation\captures\<label>-{desktop,mobile390}.png
 *
 * Navigateur réel (Playwright/Chromium), site de production, viewport desktop
 * 1280x800 et mobile 390x844 (tactile). Aucune écriture produit, lecture seule.
 */
const path = require('path');
const { ROOT, log } = require('./lib/state.cjs');

const label = process.argv[2] || 'capture';
const OUT = path.join(ROOT, 'captures');
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const targets = [
    { name: 'desktop', width: 1280, height: 800, isMobile: false },
    { name: 'mobile390', width: 390, height: 844, isMobile: true },
  ];
  for (const t of targets) {
    const ctx = await browser.newContext({
      viewport: { width: t.width, height: t.height },
      isMobile: t.isMobile, hasTouch: t.isMobile,
      locale: 'fr-FR',
    });
    const page = await ctx.newPage();
    await page.goto('https://sargasses-martinique.com/?paywall=1&utm_source=local_capture', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(6000); // GA différé 6 s (#2042) + rendu
    // Fermer un éventuel bandeau cookies sans le forcer s'il n'existe pas.
    for (const sel of ['button:has-text("Tout accepter")', 'button:has-text("Accepter")', 'button:has-text("J\'accepte")']) {
      try { const b = page.locator(sel).first(); if (await b.isVisible({ timeout: 1000 })) { await b.click(); await page.waitForTimeout(800); break; } } catch (_) {}
    }
    const file = path.join(OUT, `${label}-${t.name}.png`);
    await page.screenshot({ path: file, fullPage: false });
    log('capture', `${t.name} -> ${file}`);
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error('capture erreur:', e.message); process.exit(1); });
