/**
 * Test DYNAMIQUE du dialogue « Mon accès » (PR #1556).
 * - échec de chargement du chunk LazyAccountSheet -> fallback visible .sg-al
 * - succès -> vraie feuille AccountSheet montée
 * - déchargement -> plus rien dans le DOM
 * - fermeture clavier (Échap) + retour du focus
 * - locales FR/EN/ES du fallback sur le CSS réellement construit
 *
 * Manuel (non branché à `npm test`, qui est node-only) :
 *   npx vite build && npx vite preview --port 4181 &
 *   node tests/e2e/account-sheet-fallback.mjs
 * BASE surchargeable par SMOKE_BASE.
 */
import { chromium } from 'playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.SMOKE_BASE || 'http://localhost:4181';
const OUT = process.env.E2E_OUT || 'C:/factory/tmp';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });
try {
  // ── A. ÉCHEC du chunk : le fallback doit être visible, localisé et plein écran ──
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pA = await ctxA.newPage();
  let chunkAborted = false;
  await pA.route('**/AccountSheet-*.js', (r) => { chunkAborted = true; return r.abort('failed'); });
  await pA.goto(BASE + '/?homeherov2=0', { waitUntil: 'domcontentloaded' });
  const trigger = pA.locator('button[aria-label="Mon accès"]').first();
  await trigger.waitFor({ timeout: 25000 });
  // dispatchEvent : teste la logique applicative sans dépendre de la géométrie
  // des overlays (le hero/feuille peuvent intercepter le pointeur).
  await trigger.dispatchEvent('click');
  const fb = pA.locator('.sg-al[role="dialog"]').first();
  await fb.waitFor({ timeout: 15000 });
  check('échec chunk intercepté', chunkAborted);
  check('fallback visible', await fb.isVisible());
  const title = await fb.evaluate((el) => getComputedStyle(el, '::before').content);
  const sub = await fb.evaluate((el) => getComputedStyle(el, '::after').content);
  check('fallback FR titre', title.includes('Mon accès'), title);
  check('fallback FR sous-titre', sub.includes('Chargement'), sub);
  const box = await fb.boundingBox();
  check('fallback couvre l écran', box && box.width >= 390 && box.height >= 800, JSON.stringify(box));
  check('fallback a data-l', await fb.getAttribute('data-l') !== null);
  await pA.screenshot({ path: join(OUT, 'account-fallback-failure-FR.png') });
  await ctxA.close();

  // ── B. SUCCÈS : la vraie feuille se charge, puis se décharge à la fermeture ──
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pB = await ctxB.newPage();
  const chunkResponses = [];
  pB.on('response', (r) => { if (/AccountSheet-.*\.js/.test(r.url())) chunkResponses.push(r.status()); });
  await pB.goto(BASE + '/?homeherov2=0', { waitUntil: 'domcontentloaded' });
  const triggerB = pB.locator('button[aria-label="Mon accès"]').first();
  await triggerB.waitFor({ timeout: 25000 });
  // Un vrai clic donne le focus au bouton avant l'ouverture : reproduit ici.
  await triggerB.focus();
  await triggerB.dispatchEvent('click');
  // La racine du dialogue n'a pas de boîte (enfants position:fixed) : la preuve
  // visible est le bouton Fermer à l'intérieur de la feuille chargée.
  const sheet = pB.locator('div[role="dialog"][data-sg-live="1"] button[aria-label="Fermer"]').first();
  await sheet.waitFor({ timeout: 20000 });
  check('chunk AccountSheet chargé (HTTP 2xx)', chunkResponses.some((s) => s >= 200 && s < 300), JSON.stringify(chunkResponses));
  check('feuille réelle montée', await sheet.isVisible());
  await pB.screenshot({ path: join(OUT, 'account-sheet-success-FR.png') });
  await pB.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached', timeout: 10000 });
  check('déchargement après Échap', (await pB.locator('div[role="dialog"][data-sg-live="1"] button[aria-label="Fermer"]').count()) === 0);
  const focusAfterEsc = await pB.evaluate(() => {
    const el = document.activeElement;
    return el ? (el.getAttribute('aria-label') || el.tagName) : null;
  });
  check('retour du focus au déclencheur', focusAfterEsc === 'Mon accès', String(focusAfterEsc));
  await ctxB.close();

  // ── C. LOCALES du fallback sur le CSS réellement construit ──
  const cssDir = join(process.cwd(), 'dist', 'assets');
  const cssFile = readdirSync(cssDir).filter((f) => f.endsWith('.css')).map((f) => join(cssDir, f))
    .find((f) => readFileSync(f, 'utf8').includes('.sg-al'));
  check('CSS .sg-al trouvé dans dist', !!cssFile, cssFile || '');
  if (cssFile) {
    const css = readFileSync(cssFile, 'utf8');
    const ctxC = await browser.newContext();
    const pC = await ctxC.newPage();
    const expected = { fr: ['Mon accès', 'Chargement'], en: ['My access', 'Loading'], es: ['Mi acceso', 'Cargando'] };
    for (const [lang, [t, s]] of Object.entries(expected)) {
      await pC.setContent(`<style>${css}</style><div class="sg-al" data-l="${lang}" role="dialog"></div>`);
      const got = await pC.evaluate(([tt, ss]) => {
        const el = document.querySelector('.sg-al');
        const before = getComputedStyle(el, '::before').content;
        const after = getComputedStyle(el, '::after').content;
        return { before, after, ok: before.includes(tt) && after.includes(ss) };
      }, [t, s]);
      check(`locale ${lang}`, got.ok, JSON.stringify(got));
    }
    await ctxC.close();
  }
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\nACCOUNT_E2E ${failed.length === 0 ? 'PASS' : 'FAIL'} (${results.length - failed.length}/${results.length})`);
process.exit(failed.length === 0 ? 0 : 1);
