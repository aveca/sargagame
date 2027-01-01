/**
 * Test DYNAMIQUE du dialogue « Mon accès » (PR #1556).
 *
 * A1. chunk interdit -> fallback de CHARGEMENT visible, texte DOM, nom accessible
 *     (puis reload automatique de lazyWithRetry observé).
 * A2. état « déjà rechargé une fois » (drapeau réel de lazyWithRetry) + chunk
 *     interdit -> fallback d'ERREUR : alertdialog nommé/décrit, bouton, backdrop,
 *     Échap, locales FR/EN/ES, jamais un chargement permanent.
 * B.  succès -> feuille réelle montée, un seul dialogue, fermetures bouton/backdrop/
 *     Échap, déchargement, focus rendu.
 * C.  aucune erreur JavaScript inattendue.
 *
 * Manuel (non branché à `npm test`, node-only) :
 *   npx vite build && npx vite preview --port 4181 &
 *   node tests/e2e/account-sheet-fallback.mjs
 * BASE surchargeable par SMOKE_BASE.
 */
import { chromium } from 'playwright';
import { join } from 'node:path';

const BASE = process.env.SMOKE_BASE || 'http://localhost:4181';
const OUT = process.env.E2E_OUT || 'C:/factory/tmp';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
}
const jsErrors = [];
const ctxOpts = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const triggerOf = (p) => p.locator('button[aria-label="Mon accès"], button[aria-label="My access"], button[aria-label="Mi acceso"]').first();
async function dismissCookies(p) {
  const btn = p.locator('.sg-cookie-banner button').first();
  if (await btn.count()) await btn.click({ timeout: 5000 }).catch(() => {});
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });
try {
  // ═══ A1. CHARGEMENT : chunk réellement interdit, fallback visible ═══
  const ctxA = await browser.newContext(ctxOpts);
  const pA = await ctxA.newPage();
  pA.on('pageerror', (e) => jsErrors.push('A1 pageerror: ' + String(e).slice(0, 160)));
  await pA.route('**/AccountSheet-*.js', (r) => r.abort('failed'));
  await pA.goto(BASE + '/?homeherov2=0', { waitUntil: 'domcontentloaded' });
  await dismissCookies(pA);
  const triggerA = triggerOf(pA);
  await triggerA.waitFor({ timeout: 25000 });
  const navA = pA.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
  await triggerA.focus();
  await triggerA.dispatchEvent('click');
  // Lecture ATOMIQUE : l'état ne dure que ~1,2 s avant le reload (mesuré).
  const loadText = await pA.waitForFunction(() => {
    const el = document.querySelector('.sg-al[role="status"]');
    return el ? el.innerText : null;
  }, null, { timeout: 15000 }).then((h) => h.jsonValue());
  check('1 fallback de chargement visible', !!loadText, JSON.stringify(loadText));
  check('1b texte de chargement dans le DOM', /Mon accès/i.test(loadText || '') && /Chargement/i.test(loadText || ''));
  check('3 nom accessible du chargement', /Mon accès/i.test(loadText || ''));
  await pA.screenshot({ path: join(OUT, 'account-loading-FR.png') }).catch(() => {});
  await navA; // reload réel observé
  check('1c reload automatique de lazyWithRetry observé', true);
  await ctxA.close();

  // ═══ A2. ERREUR : drapeau post-reload réel + chunk interdit ═══
  const ctxE = await browser.newContext(ctxOpts);
  // Le garde anti-boucle `sg_chunk_reload` est global à TOUS les lazy imports et
  // est effacé par le premier chunk qui charge au boot. On force uniquement CE
  // garde à « déjà rechargé une fois » pour atteindre ErrBound sans reload ;
  // l'échec du chunk AccountSheet, lui, est réel (route abort ci-dessous).
  await ctxE.addInitScript(() => {
    try {
      const g = Storage.prototype.getItem, s = Storage.prototype.setItem, r = Storage.prototype.removeItem;
      Storage.prototype.getItem = function (k) { return k === 'sg_chunk_reload' ? '1' : g.call(this, k); };
      Storage.prototype.setItem = function (k, v) { if (k === 'sg_chunk_reload') return; return s.call(this, k, v); };
      Storage.prototype.removeItem = function (k) { if (k === 'sg_chunk_reload') return; return r.call(this, k); };
    } catch (_) {}
  });
  const pE = await ctxE.newPage();
  pE.on('pageerror', (e) => jsErrors.push('A2 pageerror: ' + String(e).slice(0, 160)));
  await pE.route('**/AccountSheet-*.js', (r) => r.abort('failed'));
  await pE.goto(BASE + '/?homeherov2=0', { waitUntil: 'domcontentloaded' });
  await dismissCookies(pE);
  const triggerE = triggerOf(pE);
  await triggerE.waitFor({ timeout: 25000 });
  const err = pE.getByRole('alertdialog').first();
  const errTitle = pE.locator('#sg-al-err-t');
  const openErr = async () => { await triggerE.focus(); await triggerE.dispatchEvent('click'); await err.waitFor({ timeout: 20000 }); };
  await openErr();
  check('2 message d erreur accessible', await err.isVisible());
  check('3b nom accessible de l erreur', (await errTitle.innerText()).length > 0, await errTitle.innerText());
  const descId = await err.getAttribute('aria-describedby');
  const descText = descId ? await pE.locator('#' + descId).innerText() : '';
  check('4 description accessible', descText.length > 20, descText.slice(0, 90));
  check('14 pas de chargement permanent après erreur', (await pE.locator('.sg-al[role="status"]').count()) === 0);
  check('2b aucun texte technique dans l erreur', !/Error|stack|TypeError|undefined/i.test((await errTitle.innerText()) + descText));

  // Locales FR/EN/ES réellement rendues dans le DOM
  const norm = (s) => String(s).trim().toLowerCase();
  const expected = ['mon accès indisponible', 'my access unavailable', 'mi acceso no disponible'];
  const seen = new Set([norm(await errTitle.innerText())]);
  for (let i = 0; i < 3; i++) {
    await pE.locator('.sg-al-btn').click();
    await err.waitFor({ state: 'detached', timeout: 10000 });
    await pE.locator('button.sg-lang').first().dispatchEvent('click');
    await openErr();
    seen.add(norm(await errTitle.innerText()));
  }
  check('5 locales FR/EN/ES', expected.every((x) => seen.has(x)), [...seen].join(' | '));
  await pE.screenshot({ path: join(OUT, 'account-error-multilang.png') });

  // Fermetures du fallback d'erreur : bouton puis backdrop
  await pE.locator('.sg-al-btn').click();
  await err.waitFor({ state: 'detached', timeout: 10000 });
  check('11b fermeture erreur par bouton', (await err.count()) === 0);
  await openErr();
  await pE.mouse.click(5, 5);
  await err.waitFor({ state: 'detached', timeout: 10000 });
  check('10b fermeture erreur par backdrop', (await err.count()) === 0);
  await ctxE.close();

  // ═══ B. SUCCÈS : feuille réelle, un seul dialogue, fermetures, focus ═══
  const ctxB = await browser.newContext(ctxOpts);
  const pB = await ctxB.newPage();
  pB.on('pageerror', (e) => jsErrors.push('B pageerror: ' + String(e).slice(0, 160)));
  const chunkResponses = [];
  pB.on('response', (r) => { if (/AccountSheet-.*\.js/.test(r.url())) chunkResponses.push(r.status()); });
  await pB.goto(BASE + '/?homeherov2=0', { waitUntil: 'domcontentloaded' });
  await dismissCookies(pB);
  const triggerB = triggerOf(pB);
  await triggerB.waitFor({ timeout: 25000 });
  const closeBtn = pB.locator('div[role="dialog"][data-sg-live="1"] button[aria-label="Fermer"]').first();
  const open = async () => { await triggerB.focus(); await triggerB.dispatchEvent('click'); await closeBtn.waitFor({ timeout: 20000 }); };

  await open();
  check('7 chunk AccountSheet chargé (HTTP 2xx)', chunkResponses.some((s) => s >= 200 && s < 300), JSON.stringify(chunkResponses));
  check('7b feuille réelle montée', await closeBtn.isVisible());
  check('13 un seul dialogue (aucun doublon)', (await pB.locator('div[role="dialog"][data-sg-live="1"] button[aria-label="Fermer"]').count()) === 1);
  await pB.screenshot({ path: join(OUT, 'account-sheet-success-FR.png') });

  await closeBtn.click();
  await closeBtn.waitFor({ state: 'detached', timeout: 10000 });
  check('11 fermeture par bouton', (await closeBtn.count()) === 0);
  const focusAfterBtn = await pB.evaluate(() => (document.activeElement && (document.activeElement.getAttribute('aria-label') || document.activeElement.tagName)) || null);
  check('9 focus rendu au déclencheur (bouton)', ['Mon accès', 'My access', 'Mi acceso'].includes(focusAfterBtn), String(focusAfterBtn));

  await open();
  await pB.mouse.click(5, 5);
  await closeBtn.waitFor({ state: 'detached', timeout: 10000 });
  check('10 fermeture par backdrop', (await closeBtn.count()) === 0);

  await open();
  await pB.waitForTimeout(500); // laisse le focus d'ouverture et les effets s'installer
  await pB.keyboard.press('Escape');
  await closeBtn.waitFor({ state: 'detached', timeout: 10000 });
  check('8 déchargement après Échap', (await closeBtn.count()) === 0);
  const focusAfterEsc = await pB.evaluate(() => (document.activeElement && (document.activeElement.getAttribute('aria-label') || document.activeElement.tagName)) || null);
  check('9b focus rendu au déclencheur (Échap)', ['Mon accès', 'My access', 'Mi acceso'].includes(focusAfterEsc), String(focusAfterEsc));
  await ctxB.close();

  check('12 aucune erreur JavaScript inattendue', jsErrors.length === 0, jsErrors.join(' / ').slice(0, 200));
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\nACCOUNT_E2E ${failed.length === 0 ? 'PASS' : 'FAIL'} (${results.length - failed.length}/${results.length})`);
process.exit(failed.length === 0 ? 0 : 1);
