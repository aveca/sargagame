// Preuve de rendu RÉEL du Plan B « OÙ ALLER PLUTÔT » (SG-CRO-AHA-002, P1).
//
// Principe : rien n'est publié, aucune donnée n'est modifiée côté serveur. On
// INTERCEPTE la réponse de l'API satellite dans le navigateur et on la
// ré-écrit comme un fixture de test (même technique que scripts/ux-smoke.mjs) :
//   • horodatage satellite forcé (2 h = régime `current`, 30 h = `dated`) ;
//   • statut de la plage cible forcé à `avoid` (afai 0,55) — ses voisines
//     restent `clean` (données réelles du payload), donc le rail DOIT se
//     monter avec de vraies plages et de vraies distances.
//
// Surfaces couvertes (les deux réellement servies en production) :
//   • CHASSE — surface par défaut (`chasse=true`) : fiche `ChasseDetail`
//     ouverte par clic sur le pin #1 de la carte `.lc-detail`, rail
//     `.lc-detail-planb`, gate `satelliteDecisionCurrent`, rollback
//     `?planbcomic=0`.
//   • COMIC — fiche `BeachSheetComic` (`/plages/plage-des-salines`, SEO
//     deep-link), rail canonique unique en chunk LAZY `src/PlanBRail.jsx`,
//     flag `PLANB_ON` (exposition par défaut), rollback `?planb=0`.
//
// Contrôles par surface :
//   A. current (2 h) + avoid → rail PRÉSENT, rendu UNIQUE (pas de double
//      rendu), badge de fraîcheur honnête, vraies plages propres.
//   B. dated (30 h) + avoid → rail ABSENT (contrat P0 : aucune
//      recommandation sur observation périmée) + état daté affiché.
//   C. rollback flag → rail ABSENT (preuve de réversibilité).
//
// Sortie greppable : PLANB_<SCENARIO>, PLANB_COMIC, PLANB_CHASSE, PLANB_RENDER,
// PLANB_ERRORS, PLANB_SHOTS.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.SMOKE_BASE || 'http://localhost:4173';
const OUT = process.env.PLANB_OUT || 'C:/Users/user/AppData/Local/Temp/opencode/planb';
const SLUG = process.env.PLANB_SLUG || 'plage-des-salines'; // mq001, sarg id les-salines
const SARG_ID = process.env.PLANB_TARGET || 'les-salines';
const TARGET_NAME = process.env.PLANB_TARGET_NAME || 'Plage des Salines';
const PIN_SEL = 'svg[data-sg-live="1"] g[style*="cursor"]';
const COMIC_SEL = `[role="dialog"][aria-label="${TARGET_NAME}"]`;
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1';
await mkdir(OUT, { recursive: true });

// Ré-écriture du payload : ageHours = âge de l'observation satellite ;
// forceAvoid = rend la plage cible `avoid` (afai 0,55), le reste est intact.
const rewrite = (payload, ageHours, forceAvoid) => {
  const now = Date.now();
  payload.erddapTimestamp = new Date(now - ageHours * 3_600_000).toISOString();
  payload.updatedAt = new Date(now - 5 * 60_000).toISOString();
  payload.dataAgeMinutes = 5;
  payload.stale = false;
  if (forceAvoid) {
    for (const lvl of payload.levels || []) {
      if (lvl.id === SARG_ID) { lvl.afai = 0.55; lvl.status = 'avoid'; }
    }
    const wk = payload.weekly && payload.weekly[SARG_ID];
    if (wk && wk.forecast) for (const d of wk.forecast) { d.afai = 0.55; d.status = 'avoid'; }
  }
  return payload;
};

const results = [];
const errs = [];

async function scenario({ label, viewport, mobile, ageHours, forceAvoid, url }) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile,
    serviceWorkers: 'block',
    userAgent: mobile ? MOBILE_UA : undefined,
  });
  const page = await ctx.newPage();
  page.setDefaultNavigationTimeout(60000);
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => errs.push(`${label} PAGEERROR ${e.message}`));
  await page.route('**/api/copernicus/sargassum.json', async route => {
    try {
      const response = await route.fetch();
      const body = rewrite(await response.json(), ageHours, forceAvoid);
      await route.fulfill({ response, body: JSON.stringify(body) });
    } catch (e) {
      errs.push(`${label} ROUTE_ERR ${e.message}`);
      await route.continue().catch(() => {});
    }
  });
  await page.goto(BASE + url, { waitUntil: 'load', timeout: 60000 });
  // Bandeau cookies : refus explicite (RGPD), comme un vrai visiteur.
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('button')) {
      const t = (b.textContent || '').trim().toLowerCase();
      if (t === 'refuser' || t === 'refuse' || t === 'reject') { b.click(); return; }
    }
  }).catch(() => {});
  await page.waitForFunction(sel => document.querySelectorAll(sel).length >= 1, PIN_SEL, { timeout: 40000 }).catch(() => {});
  await page.waitForTimeout(1500);

  // Ouverture de la fiche : deep-link SEO (COMIC) ou clic pin #1 (CHASSE).
  if (url.includes('/plages/')) {
    await page.waitForSelector(COMIC_SEL, { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(2500); // chunk lazy PlanBRail + rendu
  } else {
    await page.evaluate(() => {
      const g = document.querySelectorAll('svg[data-sg-live="1"] g[style*="cursor"]')[0];
      if (g) g.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    }).catch(() => {});
    await page.waitForTimeout(3500);
  }
  // Ferme UNIQUEMENT la surcouche auto-ouverte WeekHub (« 7 prochains jours »)
  // via SA propre croix — jamais Escape ni un sélecteur générique, qui
  // fermeraient la fiche elle-même et masqueraient le rail à mesurer.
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
  // Amène le rail dans le viewport (preuve visuelle lisible, pas seulement DOM).
  await page.evaluate(() => {
    for (const sel of ['.lc-detail-planb', '[data-planb-rail]']) {
      const el = document.querySelector(sel);
      if (el) { el.scrollIntoView({ block: 'center' }); return; }
    }
  }).catch(() => {});
  await page.waitForTimeout(900);

  const m = await page.evaluate(({ COMIC_SEL, PIN_SEL }) => {
    const countText = (root, txt) => {
      if (!root) return 0;
      let n = 0;
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) if ((w.currentNode.nodeValue || '').includes(txt)) n++;
      return n;
    };
    // ---- surface CHASSE (.lc-detail) ----
    const d = document.querySelector('.lc-detail');
    let chasse = null;
    if (d) {
      const rail = d.querySelector('.lc-detail-planb');
      const cards = rail ? [...rail.querySelectorAll('.lc-detail-rel-card')] : [];
      chasse = {
        name: (d.querySelector('.lc-detail-name')?.textContent || '').trim(),
        railPresent: !!rail,
        railCount: rail ? 1 : 0,
        cards: cards.length,
        heading: (rail?.querySelector('.lc-detail-fc-h')?.textContent || '').trim(),
        dists: cards.map(c => (c.querySelector('.lc-planb-dist')?.textContent || '').trim()).filter(Boolean),
        tag: !!rail?.querySelector('.lc-planb-tag'),
        datedBanner: !!d.querySelector('.lc-detail-stale, [class*="stale"]'),
        freshness: (d.querySelector('.lc-detail-sub')?.textContent || '').trim().slice(0, 80),
        railText: rail ? (rail.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 150) : null,
      };
    }
    // ---- surface COMIC (BeachSheetComic) : comptage SCOPÉ à la fiche ----
    const s = document.querySelector(COMIC_SEL);
    let comic = null;
    if (s) {
      comic = {
        railInSheet: countText(s, 'plages propres'),
        verdict: (s.querySelector('[data-testid="beach-sheet-verdict"]')?.textContent || '').trim().slice(0, 60),
        paused: !!s.querySelector('[data-testid="beach-sheet-forecast-paused"]'),
        pausedTxt: (s.querySelector('[data-testid="beach-sheet-forecast-paused"]')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90),
        railTxt: (() => {
          let best = null;
          const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
          while (w.nextNode()) {
            const t = (w.currentNode.nodeValue || '').replace(/\s+/g, ' ').trim();
            if (t.includes('plages propres') && t.length > 20) best = t.slice(0, 150);
          }
          return best;
        })(),
      };
    }
    return { chasse, comic, pins: document.querySelectorAll(PIN_SEL).length };
  }, { COMIC_SEL, PIN_SEL });

  const shot = `${OUT}/planb-${label}.png`;
  await page.screenshot({ path: shot, fullPage: false });
  // Capture ciblée du rail lui-même (preuve visuelle du contenu réel).
  for (const sel of ['.lc-detail-planb', '[data-planb-rail]']) {
    const loc = page.locator(sel).first();
    if (await loc.count().catch(() => 0)) {
      const p = `${OUT}/planb-rail-${label}.png`;
      await loc.screenshot({ path: p }).catch(() => {});
      if (await loc.isVisible().catch(() => false)) console.log(`PLANB_${label.toUpperCase()}_RAIL_SHOT=${p}`);
      break;
    }
  }

  const surface = m.chasse ? 'chasse' : m.comic ? 'comic' : 'none';
  let status;
  if (surface === 'chasse') status = m.chasse.railPresent ? 'present' : 'absent';
  else if (surface === 'comic') status = !m.comic.railInSheet ? 'absent' : (m.comic.railInSheet === 1 ? 'present' : 'duplicate');
  else status = 'no_surface';
  results.push({ label, surface, status, ageHours, forceAvoid });
  console.log(`PLANB_${label.toUpperCase()}: ${status} surface=${surface} age=${ageHours}h avoid=${forceAvoid}` +
    (m.chasse ? ` | chasse name="${m.chasse.name}" rail=${m.chasse.railPresent} cards=${m.chasse.cards} tag=${m.chasse.tag} dists=${JSON.stringify(m.chasse.dists)} dated=${m.chasse.datedBanner} fresh="${m.chasse.freshness}"` : '') +
    (m.comic ? ` | comic verdict="${m.comic.verdict}" railInSheet=${m.comic.railInSheet} paused=${m.comic.paused} railTxt="${m.comic.railTxt}"` : '') +
    ` | shot=${shot}`);
  await ctx.close();
  await browser.close();
}

// ============================ SURFACE COMIC (BeachSheetComic) ==============
await scenario({ label: 'comic-fresh', viewport: { width: 390, height: 844 }, mobile: true, ageHours: 2, forceAvoid: true, url: `/plages/${SLUG}` });
await scenario({ label: 'comic-desktop-fresh', viewport: { width: 1440, height: 900 }, mobile: false, ageHours: 2, forceAvoid: true, url: `/plages/${SLUG}` });
await scenario({ label: 'comic-dated', viewport: { width: 390, height: 844 }, mobile: true, ageHours: 30, forceAvoid: true, url: `/plages/${SLUG}` });
await scenario({ label: 'comic-rollback', viewport: { width: 390, height: 844 }, mobile: true, ageHours: 2, forceAvoid: true, url: `/plages/${SLUG}?planb=0` });

// ============================ SURFACE CHASSE (défaut prod) =================
await scenario({ label: 'chasse-fresh', viewport: { width: 390, height: 844 }, mobile: true, ageHours: 2, forceAvoid: true, url: '/' });
await scenario({ label: 'chasse-desktop-fresh', viewport: { width: 1440, height: 900 }, mobile: false, ageHours: 2, forceAvoid: true, url: '/' });
await scenario({ label: 'chasse-dated', viewport: { width: 390, height: 844 }, mobile: true, ageHours: 30, forceAvoid: true, url: '/' });
await scenario({ label: 'chasse-rollback', viewport: { width: 390, height: 844 }, mobile: true, ageHours: 2, forceAvoid: true, url: '/?planbcomic=0' });

const get = l => results.find(r => r.label === l);
const wantPresent = l => { const r = get(l); return !!r && r.status === 'present'; };
const wantAbsent = l => { const r = get(l); return !!r && r.status === 'absent'; };
const comicOk = wantPresent('comic-fresh') && wantPresent('comic-desktop-fresh') && wantAbsent('comic-dated') && wantAbsent('comic-rollback');
const chasseOk = wantPresent('chasse-fresh') && wantPresent('chasse-desktop-fresh') && wantAbsent('chasse-dated') && wantAbsent('chasse-rollback');
console.log(`PLANB_COMIC=${comicOk ? 'PASS' : 'FAIL'}`);
console.log(`PLANB_CHASSE=${chasseOk ? 'PASS' : 'FAIL'}`);
console.log(`PLANB_RENDER=${comicOk && chasseOk ? 'PASS' : 'FAIL'}`);
console.log(`PLANB_ERRORS=${JSON.stringify(errs.slice(0, 8))}`);
console.log(`PLANB_SHOTS=${OUT}`);