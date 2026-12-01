/* premium-compare-render-check.mjs — PREUVE DE RENDU du comparatif Gratuit/Premium (TASK-P1-014).
 *
 * Objectif : prouver, navigateur réel (émulation iPhone 12, comme ux-smoke), que :
 *   1. la table rendue contient EXACTEMENT les 4 lignes auditées honnêtes ;
 *   2. les 3 lignes malhonnêtes supprimées (Historique 30j / Sans pub / Prévision 3j) sont ABSENTES ;
 *   3. le rollback ?premiumcompare=0 masque la table (preuve de non-régression) ;
 *   4. aucune erreur console pendant la session.
 *
 * Ouverture du paywall par deep-link ?paywall=1 — le SPA nettoie l'URL mais
 * window.__SG_INITIAL_QS (capturé dans src/main.jsx) préserve les flags de
 * rollback : c'est exactement le piège que compareTableOn (SG_QS) couvre.
 *
 * Artefact local assumé : en preview Vite statique, les .php de public/api sont
 * renvoyés BRUTS (pas d'exécution PHP) → `[sg] referral_claim Unexpected token '<'`.
 * En production (Cloudflare), le PHP s'exécute et renvoie du JSON : l'erreur
 * n'existe pas. Elle est filtrée UNIQUEMENT quand SMOKE_BASE est local, et
 * signalée explicitement via COMPARE_ERRORS_FILTERED_LOCAL.
 *
 * Usage :
 *   SMOKE_BASE=http://localhost:4173 node scripts/premium-compare-render-check.mjs
 *   SMOKE_BASE=https://sargasses-martinique.com node scripts/premium-compare-render-check.mjs
 * Sortie : tokens littéraux COMPARE_ROWS / COMPARE_REMOVED_ABSENT / ROLLBACK / ERRORS + captures PNG.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.SMOKE_BASE || 'http://localhost:4173';
const IS_LOCAL = /localhost|127\.0\.0\.1/.test(BASE);
const SHOTS = process.env.SHOTS_DIR || '.render-proof';

const EXPECTED = ['Verdict jour', 'Prévision 7 jours', 'Alerte si ta plage bascule', 'Détail complet de la plage'];
const FORBIDDEN = ['Historique 30j', 'Historique 90', 'Sans pub', 'Prévision 3j', '30-day history', '3-day forecast', 'No ads'];

const b = await chromium.launch();
const ctx = await b.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
  locale: 'fr-FR',
});

const errors = [];
const filteredLocal = [];
const onPageError = (e) => errors.push(String(e));
const onConsole = (m) => {
  if (m.type() !== 'error') return;
  const t = m.text();
  if (IS_LOCAL && /referral_claim Unexpected token '<'/.test(t)) { filteredLocal.push(t); return; }
  errors.push(t);
};

/** Ouvre le paywall et renvoie {rows, present} de la table comparatif. */
async function openPaywall(qs) {
  const p = await ctx.newPage();
  p.on('pageerror', onPageError);
  p.on('console', onConsole);
  await p.goto(`${BASE}/?paywall=1${qs || ''}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  // Le modal est un chunk LAZY : on attend qu'un élément stable du paywall existe.
  await p.waitForSelector('text=/Payer|Débloquer|Premium|Pass/i', { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(2500); // laisse le lazy chunk monter + peindre
  const data = await p.evaluate(() => {
    const txt = document.body.innerText || '';
    const rows = [...document.querySelectorAll('div[style*="grid-template-columns"]')]
      .map((d) => (d.innerText || '').trim()).filter(Boolean)
      .flatMap((t) => t.split('\n').map((s) => s.trim()).filter(Boolean));
    return { rows, dialog: !!document.querySelector('[role="dialog"]'), premium: /Premium/i.test(txt) };
  });
  return { page: p, ...data };
}

fs.mkdirSync(SHOTS, { recursive: true });
const result = { reach: false, rowsShown: [], removedAbsent: [], rollbackAbsent: false, forbiddenInDom: [] };
let nominalText = '';

try {
  // ── 1. État nominal : ?paywall=1 ─────────────────────────────────────────
  const a = await openPaywall('');
  result.reach = a.dialog || a.premium;
  // La table vit sous le trustRow : on la scroll dans le viewport avant capture.
  await a.page.evaluate(() => {
    const g = [...document.querySelectorAll('div[style*="grid-template-columns"]')]
      .find((d) => (d.innerText || '').includes('Verdict jour'));
    if (g && g.scrollIntoView) g.scrollIntoView({ block: 'center' });
  }).catch(() => {});
  await a.page.screenshot({ path: `${SHOTS}/premium-compare-default.png` });
  result.rowsShown = EXPECTED.filter((label) => a.rows.some((r) => r === label));
  result.removedAbsent = FORBIDDEN.filter((f) => !a.rows.some((r) => r.includes(f)) && !a.rows.some((r) => r.includes(f.replace('é', 'e'))));
  nominalText = (await a.page.evaluate(() => document.body.innerText)) || '';
  result.forbiddenInDom = FORBIDDEN.filter((f) => nominalText.includes(f));
  result.nominalRows = a.rows.length;
  await a.page.close();

  // ── 2. Rollback : ?paywall=1&premiumcompare=0 ────────────────────────────
  const c = await openPaywall('&premiumcompare=0');
  await c.page.screenshot({ path: `${SHOTS}/premium-compare-rollback.png` });
  result.rollbackAbsent = !c.rows.some((r) => EXPECTED.includes(r));
  await c.page.close();
} catch (e) {
  errors.push('FATAL ' + String(e));
}

await b.close();

console.log(`COMPARE_REACH=${result.reach ? 'paywall' : 'NOT_REACHED'}`);
console.log(`COMPARE_ROWS=${JSON.stringify(result.rowsShown)}`);
console.log(`COMPARE_ALL4=${result.rowsShown.length === EXPECTED.length ? 'yes' : 'NO'}`);
console.log(`COMPARE_FORBIDDEN_IN_DOM=${JSON.stringify(result.forbiddenInDom)}`);
console.log(`COMPARE_REMOVED_ABSENT=${result.removedAbsent.length === FORBIDDEN.length ? 'all' : 'PARTIAL'}`);
console.log(`COMPARE_ROLLBACK=${result.rollbackAbsent ? 'absent' : 'STILL_PRESENT'}`);
console.log(`COMPARE_ERRORS_FILTERED_LOCAL=${IS_LOCAL ? filteredLocal.length : 'n/a'}`);
console.log(`ERRORS=${JSON.stringify(errors)}`);
const ok = result.reach && result.rowsShown.length === EXPECTED.length && result.forbiddenInDom.length === 0
  && result.rollbackAbsent && errors.length === 0;
console.log(ok ? 'COMPARE_PROD=PASS' : 'COMPARE_PROD=FAIL');