#!/usr/bin/env node
'use strict';
/**
 * diagnose-premium-mobile.cjs — pourquoi /premium/ semble sans formulaire a 390 px ?
 * Ouvre la page directement, attend, et rapporte : DOM du formulaire, visibilite,
 * texte, largeur, erreurs console. Lecture seule, aucun clic paiement.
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
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 140)));
    await page.goto('https://sargasses-martinique.com/premium/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(6000);
    const info = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const vis = (el) => !!el && el.offsetParent !== null && el.getBoundingClientRect().width > 0;
      const email = q('input[type="email"]');
      const pay = q('#payBtn');
      const offers = q('#offers');
      return {
        title: document.title,
        emailInDom: !!email, emailVisible: vis(email),
        payInDom: !!pay, payVisible: vis(pay),
        offersCards: offers ? offers.querySelectorAll('.offer').length : 0,
        bodyWidth: document.body.getBoundingClientRect().width,
        text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
      };
    });
    await page.screenshot({ path: path.join(OUT, `diag-premium-${vp.name}.png`), fullPage: true });
    log('diag-premium', `--- ${vp.name} ---`);
    log('diag-premium', JSON.stringify(info));
    log('diag-premium', `erreurs console: ${errors.join(' // ') || 'aucune'}`);
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
