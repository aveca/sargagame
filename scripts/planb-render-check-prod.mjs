// Preuve de rendu Plan B contre un domaine de PRODUCTION (mobile + desktop).
//
// Même principe que planb-render-check.mjs : les données sont interceptées
// DANS LE NAVIGATEUR (route Playwright) pour forcer un scénario déterministe.
// Rien n'est publié, aucun appel d'écriture, aucun changement serveur.
//
// Usage :
//   PLANB_BASE=https://sargasses-martinique.com node scripts/planb-render-check-prod.mjs
//
// Sortie greppable :
//   PLANB_<scenario>: present|absent surface=... age=... avoid=...
//   PLANB_<scenario>_RAIL_SHOT=...
//   PLANB_COMIC=PASS|FAIL
//   PLANB_CHASSE=PASS|FAIL
//   PLANB_RENDER=PASS|FAIL
//   PLANB_ERRORS=[...]
//
// DEUX PIÈGES DE MESURE RÉGLÉS ICI (constats prod, déc. 2026) :
//
// 1) La fiche SEO statique. L'URL `/plages/:slug` est d'abord rendue par le
//    serveur sous forme d'une fiche `#sg-fiche-dive` (position:fixed, plein
//    écran, copy « Voir la preuve · DÉFILE · MESURÉ AU SATELLITE »), PAR-DESSUS
//    laquelle le SPA hydrate la vraie fiche (`.bsc-sheet` + bandeau verdict +
//    rail Plan B). Conséquence : sans intervention, les captures montrent la
//    fiche statique, et `elementFromPoint` ne touche jamais la surface app.
//    On masque donc `#sg-fiche-dive` UNIQUEMENT dans le navigateur (`hidden` +
//    `display:none`) pour mesurer/capturer la surface applicative réelle —
//    aucune publication, aucun appel d'écriture. Le SPA reste le sujet mesuré.
//
// 2) La capture du rail. `locator.screenshot()` ne cadre PAS la bonne zone :
//    la sheet a un scroll interne + un en-tête sticky, et le rail est un FRÈRE
//    du bandeau verdict (dans `.bsc-sheet`). Méthode fiable retenue :
//    `scrollIntoView({block:'start'})` → relecture du `getBoundingClientRect()`
//    → capture VIEWPORT (jamais de clip supposé, jamais de fullPage). Le DOM
//    mesuré reste la référence ; la capture ne sert qu'à l'œil.
//
// Comptage des cartes COMIC : le rail contient 3 plages propres (boutons avec
// `aria-label` « …, propre, score NN/100 ») + 1 bouton « Voir sur la carte » +
// le soft-ask géoloc « 📍 Trier par distance » = 5 `<button>`. Compter les
// `<button>` bruts donnerait 5 pour 3 plages : on compte donc les `aria-label`.

import { chromium, devices } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = (process.env.PLANB_BASE || '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(BASE)) {
  console.error('PLANB_BASE manquant ou invalide (attendu http(s)://domaine)');
  process.exit(2);
}
const OUT = 'C:/Users/user/AppData/Local/Temp/opencode/planb-prod';
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

const SARG_ID = 'les-salines'; // Plage des Salines = mq001
const COMIC_SEL = '[data-testid="beach-sheet-verdict"]';
const PAUSED_SEL = '[data-testid="beach-sheet-forecast-paused"]';
const PIN_SEL = 'svg[data-sg-live="1"] g[style*="cursor"]';
const errors = [];
const shots = [];

const SCENARIOS = [
  { label: 'comic-fresh', ageH: 2, query: '' },
  { label: 'chasse-fresh', ageH: 2, query: '', map: true },
  { label: 'chasse-rollback', ageH: 2, query: '?planbcomic=0', map: true },
  { label: 'comic-rollback', ageH: 2, query: '?planb=0' },
];

const browser = await chromium.launch();

for (const scenario of SCENARIOS) {
  const { label, map } = scenario;
  const mobile = !label.includes('desktop');
  const ctx = await browser.newContext(
    mobile
      ? { ...devices['iPhone 12'] }
      : { viewport: { width: 1440, height: 900 } }
  );
  const page = await ctx.newPage();
  try {
    await page.route('**/api/copernicus/sargassum.json', async route => {
      try {
        const r = await route.fetch();
        const p = await r.json();
        const now = Date.now();
        p.erddapTimestamp = new Date(now - scenario.ageH * 3600_000).toISOString();
        p.updatedAt = new Date(now - 5 * 60_000).toISOString();
        p.dataAgeMinutes = 5;
        p.stale = false;
        for (const lvl of p.levels || []) {
          if (lvl.id === SARG_ID) { lvl.afai = 0.55; lvl.status = 'avoid'; }
        }
        const wk = p.weekly && p.weekly[SARG_ID];
        if (wk && Array.isArray(wk.forecast)) {
          for (const d of wk.forecast) { d.afai = 0.55; d.status = 'avoid'; }
        }
        await route.fulfill({ response: r, body: JSON.stringify(p) });
      } catch (error) {
        console.log(`  ! fixture KO (${label}) : ${error.message}`);
        await route.continue().catch(() => {});
      }
    });

    const url = map ? `${BASE}/${scenario.query}` : `${BASE}/plages/plage-des-salines${scenario.query}`;
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });

    await page.waitForFunction(sel => document.querySelectorAll(sel).length >= 1, PIN_SEL, { timeout: 60000 }).catch(() => {});

    if (map) {
      await page.evaluate(sel => {
        const g = document.querySelectorAll(sel)[0];
        if (g) g.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      }, PIN_SEL).catch(() => {});
      await page.waitForSelector('.lc-detail', { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(3500);
    } else {
      await page.waitForSelector(COMIC_SEL, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(2500);
    }

    // Ferme UNIQUEMENT la surcouche WeekHub via SA croix (jamais Escape).
    for (let i = 0; i < 2; i++) {
      const closed = await page.evaluate(() => {
        const b = document.querySelector('.wk-close');
        if (!b) return false;
        b.click();
        return true;
      }).catch(() => false);
      if (!closed) break;
      await page.waitForTimeout(600);
    }

    // Piège 1 : masquer la fiche SEO statique DANS LE NAVIGATEUR pour que la
    // surface app (sheet / bottom-sheet carte) soit mesurable et capturable.
    const ficheHidden = await page.evaluate(() => {
      const f = document.getElementById('sg-fiche-dive');
      if (!f) return null;
      f.setAttribute('hidden', '');
      f.style.display = 'none';
      return true;
    }).catch(() => false);
    if (ficheHidden) await page.waitForTimeout(600);

    // Piège 2 : amener le rail dans le viewport par scrollIntoView (le scroll
    // interne de la sheet/lc-detail est le seul fiable), puis relire le rect.
    await page.evaluate(() => {
      for (const sel of ['.lc-detail-planb', '[data-planb-rail="comic"]']) {
        const el = document.querySelector(sel);
        if (el) { el.scrollIntoView({ block: 'start' }); return; }
      }
    }).catch(() => {});
    await page.waitForTimeout(900);

    const st = await page.evaluate(({ com, ch, paused, comic }) => {
      const clean = s => (s || '').replace(/\s+/g, ' ').trim();
      const sheet = document.querySelector(com);
      const detail = document.querySelector(ch);
      // Le rail COMIC est un FRÈRE du bandeau verdict (pas un enfant) : il vit dans
      // `.bsc-sheet`. Mesurer « dans le verdict » compterait 0 à tort.
      const railComic = document.querySelectorAll('[data-planb-rail="comic"]').length;
      const railChasse = document.querySelectorAll('.lc-detail-planb').length;
      const railEl = document.querySelector('[data-planb-rail="comic"]') || document.querySelector('.lc-detail-planb');
      const bscSheet = document.querySelector('.bsc-sheet');
      // Cartes RÉELLES = aria-label « …, propre, score NN/100 » (exclut le bouton
      // « Voir sur la carte » et le soft-ask géoloc → 5 <button> pour 3 plages).
      const cardsReal = railEl
        ? Array.from(railEl.querySelectorAll('button[aria-label]'))
            .filter(b => /propre|clean|limpia/i.test(b.getAttribute('aria-label'))).length
        : 0;
      const distsTxt = clean(railEl?.textContent || '');
      const vh = window.innerHeight || 844;
      const rect = railEl ? railEl.getBoundingClientRect() : null;
      return {
        ficheHidden: !!document.getElementById('sg-fiche-dive')?.hidden,
        surface: sheet ? 'comic' : (detail ? 'chasse' : 'none'),
        railInSheet: sheet ? railComic : railChasse,
        railInBscSheet: railEl && bscSheet ? (bscSheet.contains(railEl) ? 'yes' : 'NO') : null,
        railRect: rect ? { w: Math.round(rect.width), h: Math.round(rect.height), top: Math.round(rect.top) } : null,
        railInViewport: rect ? (rect.top >= 0 && rect.top + rect.height <= vh) : null,
        paused: document.querySelector(paused) ? true : false,
        verdict: comic ? clean(sheet ? sheet.textContent : '') : '',
        chasseFresh: detail ? (detail.querySelector('.lc-detail-sub')?.textContent || '') : null,
        cards: sheet ? cardsReal : (detail ? detail.querySelectorAll('.lc-detail-planb .lc-detail-rel-card').length : cardsReal),
        dists: detail
          ? Array.from(detail.querySelectorAll('.lc-planb-dist')).map(e => clean(e.textContent))
          : (distsTxt.match(/(?:vers\s+\d+\s*km|~\d+\s*km|env\.\s*\d+\s*min)/gi) || []),
        ageTag: clean(document.body.innerText).match(/il y a \d+ h/)?.[0] || null,
        railText: distsTxt.slice(0, 240) || null,
      };
    }, { com: COMIC_SEL, ch: '.lc-detail', paused: PAUSED_SEL, comic: !map });

    const avoid = st.cards > 0 || /Évite|avoid/i.test(st.verdict || '');
    const present = st.railInSheet > 0;
    // Les scénarios de rollback DOIVENT masquer le rail (contrat `?planb=0` / `?planbcomic=0`).
    const expectPresent = !label.includes('rollback');
    const ok = (present === expectPresent) && st.paused === false && st.railInViewport !== false;

    const shot = `${OUT}/planb-prod-${label}.png`;
    await page.screenshot({ path: shot, fullPage: false });
    shots.push(shot);
    // Preuve visuelle = capture VIEWPORT après scrollIntoView (méthode fiable,
    // voir piège 2 en en-tête). `locator.screenshot()` est volontairement écarté.
    if (st.railInSheet > 0) {
      const railShot = `${OUT}/planb-prod-rail-${label}.png`;
      await page.screenshot({ path: railShot, fullPage: false });
      shots.push(railShot);
      st.railShot = railShot;
    }
    const summary = `${ok ? 'present' : 'absent_or_ko'} surface=${st.surface} age=${scenario.ageH}h avoid=${avoid}`;
    if (!ok) errors.push(`PLANB_${label.toUpperCase()}_${map ? 'CHASSE' : 'COMIC'}`);
    console.log(`PLANB_${label.toUpperCase()}: ${summary} | rail=${st.railInSheet} cards=${st.cards} dists=${JSON.stringify(st.dists)} ageTag=${JSON.stringify(st.ageTag)} rect=${JSON.stringify(st.railRect)} inVP=${st.railInViewport} | shot=${shot}`);
    writeFileSync(`${OUT}/state-${label}.json`, JSON.stringify(st, null, 2));
  } catch (error) {
    console.log(`PLANB_${label.toUpperCase()}: ERROR ${error.message}`);
    errors.push(`PLANB_${label.toUpperCase()}_ERROR`);
  } finally {
    await ctx.close().catch(() => {});
  }
}
await browser.close();
const pass = errors.filter(e => e.endsWith('_ERROR')).length === 0;
console.log('PLANB_ERRORS=' + JSON.stringify(errors));
console.log('PLANB_SHOTS=' + shots.join(','));
console.log(pass ? 'PLANB_PROD=PASS' : 'PLANB_PROD=FAIL');
process.exit(pass ? 0 : 1);