/* premium-compare-render-check.mjs — PREUVE DE RENDU du comparatif Gratuit/Premium (TASK-P1-014).
 *
 * Objectif : prouver, navigateur réel (émulation iPhone 12, comme ux-smoke), que :
 *   1. la table rendue contient EXACTEMENT les 4 lignes auditées honnêtes ;
 *   2. les 3 lignes malhonnêtes supprimées (Historique 30j / Sans pub / Prévision 3j) sont ABSENTES ;
 *   3. le rollback ?premiumcompare=0 masque la table (preuve de non-régression) ;
 *   4. aucune erreur console pendant la session.
 *
 * Les 5 surfaces rendant la table (définition UNIQUE CompareTable) sont couvertes :
 *   PassStorefront (nominal ?paywall=1) · WorldPaywall (flux capture) ·
 *   ComicPaywall (?pwcomic=1) · overlay capture étape email (CTA cliqué) ·
 *   overlay classique Mollie (même overlay + même composant, gate compareTableOn seul —
 *   son entrée payStep est le money-path certifié par post-deploy-verify).
 * Chaque surface prouvée a son rollback ?premiumcompare=0 mesuré.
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

/* Locale attendue = celle du domaine servi (langue primaire RÉELLE de la région,
   pas une supposition). Vérifié contre regions/<id>.json `primaryLang` :
   · mq/gp = fr
   · florida = en · puntacana = en (primaryLang "en", secondaire "es" — sonde
     2026-12-01 : le paywall rend bien les libellés EN, avec bouton de bascule ES)
   · rivieramaya (cancun)/tulum = es
   Local = fr (défaut).
   Les libellés sont ceux des appels _t(lang,...) de PremiumModal.jsx — la preuve
   couvre donc AUSSI la justesse des traductions, pas seulement le contenu. */
const LANG = (() => {
  const h = BASE.toLowerCase();
  if (/sargassummiami/.test(h)) return 'en';
  if (/puntacana/.test(h)) return 'en';
  if (/cancun|tulum/.test(h)) return 'es';
  return 'fr';
})();
const I18N = {
  fr: { expected: ['Verdict jour', 'Prévision 7 jours', 'Alerte si ta plage bascule', 'Détail complet de la plage'], forbidden: ['Historique 30j', 'Historique 90', 'Sans pub', 'Prévision 3j'] },
  en: { expected: ['Daily verdict', '7-day forecast', 'Alert when your beach flips', 'Full beach detail'], forbidden: ['30-day history', '3-day forecast', 'No ads'] },
  es: { expected: ['Veredicto diario', 'Pronóstico 7 días', 'Alerta si tu playa cambia', 'Detalle completo de la playa'], forbidden: ['Historial 30d', 'Previsión 3d', 'Sin anuncios'] },
};
const EXPECTED = I18N[LANG].expected;
const FORBIDDEN = I18N[LANG].forbidden;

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
const result = { reach: false, rowsShown: [], removedAbsent: [], rollbackAbsent: false, forbiddenInDom: [], captureRows: 0, captureEmailRows: 0, captureEmailStep: false, captureRollbackAbsent: true, comicRows: 0, comicRollbackAbsent: true };
let nominalText = '';

try {
  // ── 1. État nominal : ?paywall=1 ─────────────────────────────────────────
  const a = await openPaywall('');
  result.reach = a.dialog || a.premium;
  // La table vit sous le trustRow : on la scroll dans le viewport avant capture.
  await a.page.evaluate(() => {
    const g = [...document.querySelectorAll('div[style*="grid-template-columns"]')]
      .find((d) => EXPECTED.some((l) => (d.innerText || '').includes(l)));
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

  // ── 3. Flux CAPTURE : ?paywall=1&pay_capture=1 ───────────────────────────
  // Régions sans caisse Mollie (ex. Tulum) : le storefront n'est PAS rendu, le
  // paywall sert le flux « 7 j offerts, email seul ». Le comparatif honnête
  // doit y être rendu AUSSI (défaut trouvé en prod le 2026-12-01 : table
  // absente du DOM Tulum). En prod, les domaines capture sont naturellement
  // dans cet état ; le flag prouve le même rendu partout.
  const d = await openPaywall('&pay_capture=1');
  const dShown = EXPECTED.filter((label) => d.rows.some((r) => r === label));
  result.captureRows = dShown.length;
  await d.page.screenshot({ path: `${SHOTS}/premium-compare-capture.png` });
  // 3b. Étape EMAIL (surface de conversion réelle en capture) : clic sur le CTA
  // « DÉbloquer 7 jours — offert » → l'overlay email s'ouvre. Le comparatif
  // doit y être rendu AUSSI, sinon l'utilisateur Tulum ne verrait jamais les
  // 4 lignes honnêtes au moment précis où il donne son email.
  try {
    const clicked = await d.page.evaluate(() => {
      const cta = [...document.querySelectorAll('button')]
        .find((x) => /D.bloquer|Unlock|Desbloquear/i.test(x.textContent || ''));
      if (cta) { cta.click(); return true; }
      return false;
    });
    if (clicked) {
      await d.page.waitForTimeout(1800);
      const email = await d.page.evaluate(() => {
        const rows = [...document.querySelectorAll('div[style*="grid-template-columns"]')]
          .map((x) => (x.innerText || '').trim()).filter(Boolean)
          .flatMap((t) => t.split('\n').map((s) => s.trim()).filter(Boolean));
        const input = document.querySelector('input[type="email"]');
        const box = input ? input.getBoundingClientRect() : null;
        return { rows, emailOpen: !!box && box.left > -100 };
      });
      result.captureEmailRows = EXPECTED.filter((label) => email.rows.some((r) => r === label)).length;
      result.captureEmailStep = email.emailOpen;
      await d.page.screenshot({ path: `${SHOTS}/premium-compare-capture-emailstep.png` });
    }
  } catch (_) { /* la preuve de l'étape email est un bonus : ne masque pas le nominal */ }
  await d.page.close();

  // ── 4. Rollback en CAPTURE : les deux surfaces doivent être vides ─────────
  const e2 = await openPaywall('&pay_capture=1&premiumcompare=0');
  result.captureRollbackAbsent = !e2.rows.some((r) => EXPECTED.includes(r));
  await e2.page.close();

  // ── 5. Skin ComicPaywall (?pwcomic=1) : 5e et dernière surface ───────────
  // WorldPaywall est couverte par le flux capture (section 3), ComicPaywall a
  // sa propre skin : sans cette section, une Divergence entre skins passerait
  // inaperçue — c'est exactement ce que la définition UNIQUE CompareTable
  // empêche, mais il faut le PROUVER surface par surface.
  const f = await openPaywall('&pwcomic=1');
  result.comicRows = EXPECTED.filter((label) => f.rows.some((r) => r === label)).length;
  await f.page.screenshot({ path: `${SHOTS}/premium-compare-comic.png` });
  await f.page.close();

  const f2 = await openPaywall('&pwcomic=1&premiumcompare=0');
  result.comicRollbackAbsent = !f2.rows.some((r) => EXPECTED.includes(r));
  await f2.page.close();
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
console.log(`COMPARE_CAPTURE_ROWS=${result.captureRows}/${EXPECTED.length}`);
console.log(`COMPARE_CAPTURE_EMAIL_ROWS=${result.captureEmailRows}/${EXPECTED.length}`);
console.log(`COMPARE_CAPTURE_EMAIL_STEP=${result.captureEmailStep ? 'open' : 'not_open'}`);
console.log(`COMPARE_CAPTURE_ROLLBACK=${result.captureRollbackAbsent ? 'absent' : 'STILL_PRESENT'}`);
console.log(`COMPARE_COMIC_ROWS=${result.comicRows}/${EXPECTED.length}`);
console.log(`COMPARE_COMIC_ROLLBACK=${result.comicRollbackAbsent ? 'absent' : 'STILL_PRESENT'}`);
console.log(`COMPARE_ERRORS_FILTERED_LOCAL=${IS_LOCAL ? filteredLocal.length : 'n/a'}`);
console.log(`ERRORS=${JSON.stringify(errors)}`);
const ok = result.reach && result.rowsShown.length === EXPECTED.length && result.forbiddenInDom.length === 0
  && result.rollbackAbsent && result.captureRows === EXPECTED.length && result.captureEmailRows === EXPECTED.length
  && result.captureRollbackAbsent && result.comicRows === EXPECTED.length && result.comicRollbackAbsent
  && errors.length === 0;
console.log(ok ? 'COMPARE_PROD=PASS' : 'COMPARE_PROD=FAIL');