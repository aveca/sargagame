#!/usr/bin/env node
'use strict';
/**
 * diagnose-paywall.cjs — diagnostic VISUEL prouvé du paywall (desktop + mobile).
 *
 * Ouvre LE SITE RÉEL, attend, collecte : erreurs console, requêtes échouées,
 * texte visible, présence des éléments de paywall, et capture pleine page.
 * Lecture seule, aucune écriture produit.
 *
 * Usage : node scripts/local-automation/diagnose-paywall.cjs <label>
 */
const path = require('path');
const { ROOT, log } = require('./lib/state.cjs');

const label = process.argv[2] || 'diag';
const OUT = path.join(ROOT, 'captures');
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  for (const t of [
    { name: 'desktop', width: 1280, height: 800, isMobile: false },
    { name: 'mobile390', width: 390, height: 844, isMobile: true },
  ]) {
    const ctx = await browser.newContext({ viewport: { width: t.width, height: t.height }, isMobile: t.isMobile, hasTouch: t.isMobile, locale: 'fr-FR' });
    const page = await ctx.newPage();
    const errors = [];
    const failed = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 160)));
    page.on('requestfailed', (r) => failed.push(`${r.url().slice(0, 120)} :: ${(r.failure() || {}).errorText || ''}`));

    await page.goto('https://sargasses-martinique.com/?paywall=1&utm_source=local_capture', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(12000);

    const info = await page.evaluate(() => {
      const txt = document.body ? document.body.innerText : '';
      const modal = document.querySelector('[data-testid="premium-modal"], [class*="premium"], [class*="modal"], [role="dialog"]');
      const map = document.querySelector('#map, .maplibregl-map, canvas');
      return {
        textLen: txt.length,
        textHead: txt.slice(0, 300).replace(/\s+/g, ' '),
        modal: modal ? (modal.className || modal.tagName).toString().slice(0, 120) : null,
        map: !!map,
        buttons: Array.from(document.querySelectorAll('button')).map((b) => (b.innerText || '').trim().slice(0, 40)).filter(Boolean).slice(0, 12),
        bodyBg: getComputedStyle(document.body).backgroundColor,
      };
    });
    const file = path.join(OUT, `${label}-${t.name}-full.png`);
    await page.screenshot({ path: file, fullPage: true });
    log('diag', `--- ${t.name} ---`);
    log('diag', `texte visible: ${info.textLen} car. | head: ${info.textHead}`);
    log('diag', `modal: ${info.modal || 'ABSENT'} | map/canvas: ${info.map} | bodyBg: ${info.bodyBg}`);
    log('diag', `boutons: ${info.buttons.join(' | ')}`);
    log('diag', `erreurs console (${errors.length}): ${errors.slice(0, 5).join(' // ') || 'aucune'}`);
    log('diag', `requetes echouees (${failed.length}): ${failed.slice(0, 5).join(' // ') || 'aucune'}`);
    log('diag', `capture: ${file}`);
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error('diag erreur:', e.message); process.exit(1); });
