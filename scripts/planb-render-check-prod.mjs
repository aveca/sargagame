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
// CONTRAT DE PASS (durci 2026-12-01 après constat prod) :
//   PLANB_PROD=PASS exige que CHAQUE scénario soit conforme — rail rendu sur
//   les scénarios « fresh », rail MASQUÉ sur les scénarios « rollback », et
//   page HTTP < 400. Un HTTP 4xx est journalisé `PLANB_<LABEL>_HTTP_<code>`
//   et fait échouer la preuve au lieu de produire un faux PASS sur une 404.
//   La cible fiche/id est RÉGION-AWARE (table REGION_BEACH ci-dessous).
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
//
// 3) Le clic sur la carte. Les pins SVG ne portent AUCUN identifiant
//    (`<g style={{cursor:"pointer"}}>`, WorldMapView.jsx:1562/1572) : cliquer le
//    premier pin ouvrait une plage AU HASARD selon la région. Or `cleanNearby`
//    ne rend le rail QUE si la plage ouverte est avoid/moderate
//    (ChasseHome.jsx:362-363) → sur gp (premier pin = plage propre) le rail
//    absent était un comportement produit HONNÊTE, lu À TORT comme un défaut.
//    Le harnais tape donc le LABEL de carte (`[role="button"][aria-label]`,
//    WorldMapView.jsx:1736) de la plage ciblée — le geste utilisateur réel, et
//    déterministe. La cible étant forcée en « avoid » par la fixture, son label
//    survit au plafond d'affichage des labels (`impacted` d'abord, l.692-723).
//    Label introuvable = refus de mesurer (`PLANB_<LABEL>_PIN_MISSING`).

import { chromium, devices } from 'playwright';
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const BASE = (process.env.PLANB_BASE || '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(BASE)) {
  console.error('PLANB_BASE manquant ou invalide (attendu http(s)://domaine)');
  process.exit(2);
}
const OUT = 'C:/Users/user/AppData/Local/Temp/opencode/planb-prod';
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });

// Région-aware : le harnais codait en dur le slug MQ (`plage-des-salines`) —
// sur les 5 autres domaines il mesurait donc une page 404 et son PASS ne
// prouvait RIEN (constat 2026-12-01, gp : `GET /plages/plage-des-salines` = 404).
// Chaque entrée est vérifiée contre le sitemap de prod + `levels[]` du JSON
// /api/copernicus/sargassum.json du domaine (sonde du 2026-12-01) :
//   · préfixe de build = langue de la région : MQ/GP=/plages/, EN=/beaches/, ES=/playas/ ;
//   · sargId = id réellement présent dans `levels[]` du domaine (gp/sargasses-
//     guadeloupe sert des ids `gp-<slug>` ; les 4 autres régions des ids numérotés).
const REGION_BEACH = {
  'sargasses-martinique.com': { regionId: 'mq', sargId: 'les-salines', page: '/plages/plage-des-salines' },
  'sargasses-guadeloupe.com': { regionId: 'gp', sargId: 'gp-grande-anse', page: '/plages/plage-de-grande-anse' },
  'sargassummiami.com': { regionId: 'florida', sargId: 'fl001', page: '/beaches/miami-beach' },
  'sargassumpuntacana.com': { regionId: 'puntacana', sargId: 'pc001', page: '/beaches/bavaro-beach' },
  'sargassumcancun.com': { regionId: 'rivieramaya', sargId: 'rm001', page: '/playas/playa-delfines' },
  'sargazotulum.com': { regionId: 'tulum', sargId: 'tu001', page: '/playas/playa-paraiso' },
};
// Nom d'affichage de la plage ciblée — repère DOM NATIF de la carte : le label de
// carte est un `<div role="button" aria-label={b.name}>` (WorldMapView.jsx:1736),
// exactement ce que tape un utilisateur. Les pins SVG, eux, ne portent AUCUN id
// (`<g style={{cursor:"pointer"}}>`, WorldMapView.jsx:1562/1572) : cliquer le
// premier pin (`PIN_SEL[0]`) ouvre une plage AU HASARD selon la région.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
function resolvePinName(regionId, sargId) {
  if (regionId === 'mq' || regionId === 'gp') {
    // MQ/GP : beaches-list.json (ids mq0XX/gp0XX) + table de correspondance
    // sentinelle→plage (scripts/lib/sarg-to-beach.cjs, source = Sargasses_PROD.jsx:1741).
    const SARG_TO_BEACH = createRequire(import.meta.url)(resolve(ROOT, 'scripts/lib/sarg-to-beach.cjs')).SARG_TO_BEACH;
    const beachId = SARG_TO_BEACH[sargId];
    if (!beachId) return null;
    const list = JSON.parse(readFileSync(resolve(ROOT, 'public/data/beaches-list.json'), 'utf8'));
    const b = list.find(x => x.id === beachId);
    return b ? b.name : null;
  }
  // Régions récentes : les plages sont INLINE dans regions/<id>.json, idées = id de niveau.
  const region = JSON.parse(readFileSync(resolve(ROOT, `regions/${regionId}.json`), 'utf8'));
  const b = (region.beaches || []).find(x => x.id === sargId);
  return b ? b.name : null;
}
const HOST = (() => { try { return new URL(BASE).hostname; } catch { return ''; } })();
const TARGET = REGION_BEACH[HOST] || null;
if (!TARGET) {
  console.error(`PLANB_BASE hors flotte connue (${HOST || BASE}) — region->beach inconnue, refus de mesurer (eviter un faux PASS).`);
  process.exit(2);
}
const SARG_ID = TARGET.sargId;
const COMIC_SEL = '[data-testid="beach-sheet-verdict"]';
const PAUSED_SEL = '[data-testid="beach-sheet-forecast-paused"]';
const PIN_SEL = 'svg[data-sg-live="1"] g[style*="cursor"]';
const PIN_NAME = TARGET ? resolvePinName(TARGET.regionId, SARG_ID) : null;
if (!PIN_NAME) {
  console.error(`Nom de plage introuvable pour ${HOST}/${SARG_ID} — refus de mesurer (eviter un faux PASS).`);
  process.exit(2);
}
// Label de carte cliquable (chemin utilisateur réel) — sélecteur échappé.
const PIN_LABEL_SEL = `[role="button"][aria-label="${PIN_NAME.replace(/["\\]/g, '\\$&')}"]`;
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

    const url = map ? `${BASE}/${scenario.query}` : `${BASE}${TARGET.page}${scenario.query}`;
    const resp = await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    // Garde anti-faux-positif : mesurer une page 404 ne prouve rien (le harnais
    // codait le slug MQ en dur — 5 domaines sur 6 tombaient en 404, décembre 2026).
    const httpStatus = resp && typeof resp.status === 'function' ? resp.status() : 0;
    if (httpStatus >= 400) {
      console.log(`PLANB_${label.toUpperCase()}: http_${httpStatus} surface=none | url=${url} | NON MESURÉ (harness refusant un 404)`);
      errors.push(`PLANB_${label.toUpperCase()}_HTTP_${httpStatus}`);
      continue;
    }

    await page.waitForFunction(sel => document.querySelectorAll(sel).length >= 1, PIN_SEL, { timeout: 60000 }).catch(() => {});
    // Le LABEL de la plage ciblée doit EXISTER : sinon on refuse de mesurer (un
    // clic sur un pin arbitraire ne prouve rien, et un « rail absent » sur une
    // plage propre est le comportement attendu du produit).
    // `state:'attached'` — le label peut être masqué par CSS (plafond d'affichage,
    // scrim) tout en restant dans le DOM : le clic synthétique passe outre, et
    // exiger la visibilité ferait échouer la mesure À TORT (constat gp, déc. 2026).
    const pinLabel = await page.waitForSelector(PIN_LABEL_SEL, { state: 'attached', timeout: 60000 }).catch(() => null);
    if (map && !pinLabel) {
      console.log(`PLANB_${label.toUpperCase()}: pin_introuvable surface=none | sel=${PIN_LABEL_SEL} | NON MESURÉ (harness refusant un clic arbitraire)`);
      errors.push(`PLANB_${label.toUpperCase()}_PIN_MISSING`);
      continue;
    }

    if (map) {
      await page.evaluate(sel => {
        const el = document.querySelector(sel);
        if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      }, PIN_LABEL_SEL).catch(() => {});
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
// Ancien critère : `errors.filter(e => e.endsWith('_ERROR')).length === 0` —
// il laissait PASSer un run dont TOUS les scénarios étaient absents (les 5
// domaines non-MQ mesuraient une 404 : rail=0, « absent_or_ko », et PASS quand
// même). Tout signal manqué (scénario, rollback, HTTP 4xx) doit désormais
// faire échouer la preuve.
const pass = errors.length === 0;
console.log('PLANB_ERRORS=' + JSON.stringify(errors));
console.log('PLANB_SHOTS=' + shots.join(','));
console.log(pass ? 'PLANB_PROD=PASS' : 'PLANB_PROD=FAIL');
process.exit(pass ? 0 : 1);