#!/usr/bin/env node
'use strict';
/**
 * capture-premium-paybar.cjs — récap au point de décision sur /premium/.
 * Mobile 390 + desktop : sélectionne un pass (aucun paiement) et rapporte le
 * texte de la barre de paiement (label du bouton, récap éventuel), capture.
 */
const path = require('path');
const { ROOT, log } = require('./lib/state.cjs');
const OUT = path.join(ROOT, 'captures');
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  for (const vp of [{ name: 'mobile390', width: 390, height: 844, mobile: true }, { name: 'desktop', width: 1280, height: 800, mobile: false }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile });
    const page = await ctx.newPage();
    await page.goto('https://sargasses-martinique.com/premium/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(5000);
    const buys = page.locator('#offers .buy');
    const n = await buys.count();
    if (n) await buys.first().click();
    await page.waitForTimeout(1500);
    const info = await page.evaluate(() => {
      const btn = document.getElementById('payBtn');
      const form = document.getElementById('payForm');
      const sel = document.querySelector('#offers .buy.active');
      return {
        bouton: btn ? btn.textContent.trim() : null,
        passSelectionne: sel ? sel.getAttribute('data-pass') + '/' + sel.getAttribute('data-cents') : null,
        recapVisible: form ? (form.innerText || '').replace(/\s+/g, ' ').slice(0, 200) : null,
        formClasse: form ? form.className : null,
      };
    });
    await page.screenshot({ path: path.join(OUT, `premium-paybar-${vp.name}.png`), fullPage: false });
    log('paybar', `--- ${vp.name} --- ${JSON.stringify(info)}`);
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
