#!/usr/bin/env node
'use strict';
// Diagnostic cible : MQ mobile 390, clic depuis /offres/ puis etat exact de /premium/.
const path = require('path');
const { ROOT, log } = require('./lib/state.cjs');
const OUT = path.join(ROOT, 'captures');
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 140)));
  await page.goto('https://sargasses-martinique.com/offres/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2500);
  const before = await page.$$eval('#pass a', (as) => as.map((a) => a.getAttribute('href')));
  log('debug', 'CTAs avant clic: ' + before.join(', '));
  await page.click('#pass a');
  await page.waitForURL(/\/premium\//, { timeout: 45000 });
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => ({
    url: location.href,
    readyState: document.readyState,
    title: document.title,
    emailInDom: !!document.querySelector('input[type="email"]'),
    payInDom: !!document.querySelector('#payBtn'),
    emailVisible: (() => { const e = document.querySelector('input[type="email"]'); return !!e && e.offsetParent !== null && e.getBoundingClientRect().width > 0 })(),
    offers: document.querySelectorAll('#offers .offer').length,
    text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 220),
  }));
  log('debug', JSON.stringify(info));
  log('debug', 'erreurs console: ' + (errors.join(' // ') || 'aucune'));
  await page.screenshot({ path: path.join(OUT, 'debug-mq-mobile-apres-clic.png'), fullPage: false });
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
