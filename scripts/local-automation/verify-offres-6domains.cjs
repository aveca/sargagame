#!/usr/bin/env node
'use strict';
/**
 * verify-offres-6domains.cjs — verification LIVE du parcours unique /offres/.
 *
 * Pour chacun des 6 domaines, en desktop 1280 et mobile 390 px :
 *   1. ouvre https://<domaine>/offres/ ;
 *   2. lit les liens B2C de la grille #pass -> doit etre /premium/ (jamais /api/mollie-pay) ;
 *   3. clique le premier CTA -> doit atteindre /premium/ avec champ email + bouton Mollie ;
 *   4. S'ARRETE ICI. Ne clique JAMAIS le bouton de paiement.
 *
 * Usage : node scripts/local-automation/verify-offres-6domains.cjs
 * Sortie : tableau PASS/FAIL + captures MQ desktop/mobile dans captures/.
 */
const path = require('path');
const { ROOT, log } = require('./lib/state.cjs');

const DOMAINS = [
  'sargasses-martinique.com', 'sargasses-guadeloupe.com', 'sargassummiami.com',
  'sargassumpuntacana.com', 'sargassumcancun.com', 'sargazotulum.com',
];
const OUT = path.join(ROOT, 'captures');
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const rows = [];
  for (const domain of DOMAINS) {
    for (const vp of [{ name: 'desktop', width: 1280, height: 800 }, { name: 'mobile390', width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.name !== 'desktop', hasTouch: vp.name !== 'desktop' });
      const page = await ctx.newPage();
      let result = { domain, vp: vp.name, pass: false, reason: '' };
      try {
        await page.goto(`https://${domain}/offres/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.waitForTimeout(2500);
        const b2c = await page.$$eval('#pass a', (as) => as.map((a) => a.getAttribute('href') || ''));
        if (b2c.length < 3) throw new Error(`${b2c.length} CTA B2C trouves (<3)`);
        const directs = b2c.filter((h) => h.includes('/api/mollie-pay'));
        if (directs.length) throw new Error(`CTA direct caisse: ${directs[0]}`);
        const notPremium = b2c.filter((h) => !h.startsWith('/premium/'));
        if (notPremium.length) throw new Error(`CTA hors /premium/: ${notPremium[0]}`);
        if (domain === 'sargasses-martinique.com') {
          await page.screenshot({ path: path.join(OUT, `offres-${vp.name}-avant-clic.png`) });
        }
        await page.click('#pass a');
        await page.waitForURL(/\/premium\//, { timeout: 45000 });
        await page.waitForTimeout(2500);
        // Mobile : la barre de paiement (#payForm) est volontairement reveal-on-scroll
        // (classe paybar-wait, mesure live 2026-12-22, script premium-page.cjs).
        // On suit le parcours reel : selection d'un pass (aucun paiement) = revelation.
        if (vp.name !== 'desktop') {
          const buy = page.locator('#offers .buy').first();
          if (await buy.count()) { await buy.click(); }
          await page.locator('#offers').scrollIntoViewIfNeeded();
          await page.waitForTimeout(1200);
        }
        const hasEmail = await page.locator('input[type="email"]').first().isVisible().catch(() => false);
        const hasPay = await page.locator('#payBtn').first().isVisible().catch(() => false);
        if (!hasEmail || !hasPay) {
          const state = await page.evaluate(() => `${location.href} ready=${document.readyState} emailDom=${!!document.querySelector('input[type="email"]')} payDom=${!!document.querySelector('#payBtn')}`);
          throw new Error(`/premium/: email=${hasEmail} bouton=${hasPay} [${state}]`);
        }
        if (domain === 'sargasses-martinique.com') {
          await page.screenshot({ path: path.join(OUT, `offres-${vp.name}-apres-clic-premium.png`) });
        }
        result.pass = true;
        result.reason = 'offres -> /premium/ (email + Mollie), arret avant paiement';
      } catch (e) {
        result.reason = String(e.message).slice(0, 160);
      }
      rows.push(result);
      log('verify-offres', `${result.pass ? 'PASS' : 'FAIL'} ${domain} ${vp.name} :: ${result.reason}`);
      await ctx.close();
    }
  }
  await browser.close();
  const fail = rows.filter((r) => !r.pass).length;
  log('verify-offres', `resultat: ${rows.length - fail}/${rows.length} PASS`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('verify-offres erreur:', e.message); process.exit(1); });
