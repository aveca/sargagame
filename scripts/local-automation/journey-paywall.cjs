#!/usr/bin/env node
'use strict';
/**
 * journey-paywall.cjs — parcours réel jusqu'AVANT paiement (jamais de paiement).
 *
 * Ouvre le paywall mobile 390 px, clique le CTA principal, capture chaque étape,
 * et rapporte ce qui est réellement affiché (texte, boutons, erreurs console).
 * Lecture seule : aucun formulaire de paiement n'est soumis.
 *
 * Usage : node scripts/local-automation/journey-paywall.cjs <label>
 */
const path = require('path');
const { ROOT, log } = require('./lib/state.cjs');

const label = process.argv[2] || 'journey';
const OUT = path.join(ROOT, 'captures');
require('fs').mkdirSync(OUT, { recursive: true });

(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });

  await page.goto('https://sargasses-martinique.com/?paywall=1&utm_source=local_journey', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(10000);

  const step = async (name) => {
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => ({
      text: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
      inputs: Array.from(document.querySelectorAll('input')).filter((i) => i.offsetParent !== null).map((i) => `${i.type}${i.placeholder ? ':' + i.placeholder.slice(0, 30) : ''}`),
      buttons: Array.from(document.querySelectorAll('button')).filter((b) => b.offsetParent !== null).map((b) => (b.innerText || '').trim().slice(0, 40)).filter(Boolean).slice(0, 10),
    }));
    const file = path.join(OUT, `${label}-${name}.png`);
    await page.screenshot({ path: file });
    log('journey', `--- ${name} ---`);
    log('journey', `texte: ${info.text}`);
    log('journey', `inputs: ${info.inputs.join(' | ') || 'aucun'} | boutons: ${info.buttons.join(' | ')}`);
    log('journey', `capture: ${file}`);
  };

  await step('0-paywall');

  // Clic sur le CTA du pass recommandé (30 jours).
  const cta = page.locator('button:has-text("Débloquer 30 jours")').first();
  if (await cta.isVisible().catch(() => false)) { await cta.click(); await step('1-apres-cta'); }
  else { log('journey', 'CTA 30 jours non visible'); }

  // Saisie d'un email de test pour atteindre l'étape paiement (jamais soumise).
  const email = page.locator('input[type="email"]').first();
  if (await email.isVisible().catch(() => false)) {
    await email.fill('test-parcours@example.com');
    await page.waitForTimeout(1000);
    await step('2-email-saisi');
  } else { log('journey', 'champ email non visible après CTA'); }

  log('journey', `erreurs console: ${errors.slice(0, 6).join(' // ') || 'aucune'}`);
  await browser.close();
})().catch((e) => { console.error('journey erreur:', e.message); process.exit(1); });
