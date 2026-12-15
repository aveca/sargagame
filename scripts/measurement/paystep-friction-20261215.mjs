// Mesure de friction de l'étape de paiement (PremiumModal, Mollie hosted).
// 390x844 iPhone émulé, build local, AUCUN clic sur « Payer » (aucun appel API,
// aucun paiement initié). Lecture seule : mesure, texte, ordre, champs, délais.
//
// Usage : npx vite preview --port 4173 puis
//         node scripts/measurement/paystep-friction-20261215.mjs
import { chromium } from 'playwright';

const BASE = process.env.SMOKE_BASE || 'http://localhost:4173';
const EXTRA_QS = process.env.EXTRA_QS || '';
const OUT = process.env.OUT_DIR || 'scripts/measurement/out-paystep-20261215';
const { mkdir } = await import('node:fs/promises');
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
});
const p = await ctx.newPage();
p.setDefaultNavigationTimeout(60000);
p.setDefaultTimeout(30000);
const errs = [];
p.on('console', (m) => {
  if (m.type() === 'error') {
    const t = m.text();
    if (!t.includes('Content Security Policy') && !t.includes('Refused to connect') && !t.includes('ERR_CONNECTION'))
      errs.push(t.slice(0, 160));
  }
});
p.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e).slice(0, 160)));

const t0 = Date.now();
await p.goto(BASE + '/?paywall=1' + EXTRA_QS, { waitUntil: 'load' });
await p.waitForFunction(() => !window.location.search.includes('paywall=1'), null, { timeout: 20000 });
await p.waitForSelector('.sg-pass-storefront', { timeout: 20000 });
const tStorefront = Date.now() - t0;

// CTA du pass mis en avant (carte p30).
const cta = p.locator('.sg-pass-storefront div[data-pass="p30"] button').first();
await cta.waitFor({ state: 'visible', timeout: 20000 });
const tCtaVisible = Date.now() - t0;

const paywallFacts = await p.evaluate(() => {
  const sec = document.querySelector('.sg-pass-storefront');
  const vis = (el) => {
    const b = el.getBoundingClientRect();
    const c = getComputedStyle(el);
    return b.width > 2 && b.height > 2 && c.display !== 'none' && c.visibility !== 'hidden' && Number(c.opacity) !== 0;
  };
  const fields = [...sec.querySelectorAll('input,select,textarea')].filter(vis).map((e) => e.tagName + ':' + (e.type || ''));
  const btns = [...sec.querySelectorAll('button')].filter(vis).map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 80));
  const ctaEl = sec.querySelector('div[data-pass="p30"] button');
  const r = ctaEl.getBoundingClientRect();
  return {
    fields,
    buttons: btns,
    ctaText: (ctaEl.textContent || '').trim(),
    ctaRect: { y: Math.round(r.y), h: Math.round(r.height), bottom: Math.round(r.bottom) },
    ctaInFirstViewport: r.y >= 0 && r.bottom <= innerHeight,
    scrollHeight: document.documentElement.scrollHeight,
    viewportHeight: innerHeight,
  };
});

await cta.click();
const tClick = Date.now();
await p.waitForSelector('.sg-paygold', { state: 'visible', timeout: 20000 });
const tPayButton = Date.now() - tClick;

const payFacts = await p.evaluate(() => {
  const btn = document.querySelector('.sg-paygold');
  // overlay paiement = ancêtre fixed z 1300
  let root = btn;
  while (root && !(getComputedStyle(root).position === 'fixed' && root !== document.body)) root = root.parentElement;
  const vis = (el) => {
    const b = el.getBoundingClientRect();
    const c = getComputedStyle(el);
    return b.width > 2 && b.height > 2 && c.display !== 'none' && c.visibility !== 'hidden' && Number(c.opacity) !== 0;
  };
  const fields = [...root.querySelectorAll('input,select,textarea')].filter(vis).map((e) => ({
    tag: e.tagName, type: e.type || '', label: e.getAttribute('aria-label') || e.placeholder || '',
  }));
  const buttons = [...root.querySelectorAll('button')].filter(vis).map((b) => ({
    text: (b.textContent || '').trim().slice(0, 100), disabled: b.disabled,
    y: Math.round(b.getBoundingClientRect().y),
  }));
  // blocs de texte visibles, ordre DOM, profondeur minimale (direct text)
  const blocks = [];
  for (const el of root.querySelectorAll('h1,h2,h3,h4,p,div,span,label,a,details,summary,li')) {
    if (!vis(el)) continue;
    const direct = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
    if (!direct) continue;
    const b = el.getBoundingClientRect();
    blocks.push({ tag: el.tagName, text: direct.slice(0, 140), y: Math.round(b.y) });
  }
  const br = btn.getBoundingClientRect();
  return {
    heading: (root.querySelector('h3') || {}).textContent || '',
    fields,
    buttons,
    blocks,
    payButton: { text: btn.textContent.trim(), disabled: btn.disabled, y: Math.round(br.y), bottom: Math.round(br.bottom), inFirstViewport: br.bottom <= innerHeight },
    overlayScrollHeight: root.scrollHeight,
    overlayClientHeight: root.clientHeight,
    innerHeight,
  };
});

await p.screenshot({ path: `${OUT}/paystep-390x844-first.png` });
await p.screenshot({ path: `${OUT}/paystep-390x844-full.png`, fullPage: true });

console.log(JSON.stringify({
  timings: { storefrontVisibleMs: tStorefront, ctaVisibleMs: tCtaVisible, clickToPayButtonMs: tPayButton },
  paywall: paywallFacts,
  paystep: payFacts,
  errors: errs,
}, null, 2));

await browser.close();
