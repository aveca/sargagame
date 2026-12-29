#!/usr/bin/env node
'use strict';

/**
 * test-previsions-stale-verdict.cjs — /previsions/ + fiche plage : verdict/score
 * périmés masqués au-delà de 12 h (mission SARG-CONTINUOUS-STALE-VERDICT-FIX-20261207,
 * issue #1675). Pattern ux-smoke / test-previsions-landing.cjs (Playwright, DOM réel).
 *
 * Usage : npm run build && (npx vite preview --port 4173 --host &) puis
 *   node scripts/test-previsions-stale-verdict.cjs
 * BASE surchargeable via SMOKE_BASE (défaut http://127.0.0.1:4173).
 *
 * Fixtures : on intercepte /api/copernicus/sargassum.json et on ne réécrit que
 * erddapTimestamp (âge X h) — le `stale:false` d'origine est conservé : le gate
 * d'affichage ne doit pas dépendre du drapeau stale, seulement de l'observation.
 *
 * Sondes (chaque sonde = contexte navigateur neuf, pas de service worker actif) :
 *  (a) 35 h : /previsions/ sans « Vas-y » ni « /100 », avec « À vérifier » ;
 *      fiche mq023 « À vérifier », sans « BAIGNADE OK » ni « 77/100 »,
 *      carte « Prévisions suspendues ».
 *  (b) 6 h : plage modèle + score + ForecastChart J+0/J+1 visibles, 0 occurrence
 *      de « Vérification en cours » dans le panneau landing ; fiche de la plage
 *      modèle : score visible, prévisions non suspendues.
 *  (c) 37 h : identique au cas 35 h.
 *  (d) bornes 11 h 59 → verdict affiché, 12 h 01 → masqué.
 *  (e) câblage statique des 4 correctifs + prédicats de fraîcheur sur fixtures.
 *  (f) modale Veilleur (?exit_veilleur=preview) : 35 h → pas de modale, pas de
 *      score ; 6 h → modale affichée avec score du jour.
 *
 * Sortie : JSON récapitulatif + `PASS — previsions-stale-verdict` (exit 0)
 * ou `FAIL` (exit 1). Captures : /tmp/previsions-stale-verdict/<sonde>.png.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:4173';
const SHOTS = '/tmp/previsions-stale-verdict';
fs.mkdirSync(SHOTS, { recursive: true });

// ---------------------------------------------------------------------------
// 0. Câblage statique des 4 correctifs (échoue vite, sans navigateur).
// ---------------------------------------------------------------------------
const src = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8');

function wiringChecks() {
  // (1) prevHeroPick : gate 12 h en tête du useMemo.
  const heroStart = src.indexOf('const prevHeroPick=useMemo(()=>{');
  assert.ok(heroStart >= 0, 'prevHeroPick introuvable');
  const heroBlock = src.slice(heroStart, heroStart + 400);
  assert.ok(heroBlock.includes('if(!isSatelliteFresh12h(sargData))return null'),
    'prevHeroPick doit retourner null quand isSatelliteFresh12h(sargData) est faux');
  // (2) ForecastLanding : weekly interpolé en repli — le repli ne doit PAS être
  // conditionné par sargId (undefined pour une non-sentinelle, ex : mq023).
  assert.ok(src.includes("((sargId&&enriched[sargId])||enriched[`_interp_${beach?.id}`]||null)"),
    'ForecastLanding doit résoudre (sargId && enriched[sargId]) || enriched[_interp_<beach.id>]');
  // (3) BeachSheetComic : contrat mergé (#1677, cycle 2) — le statut daté
  // (12-36 h) reste citable comme HISTORIQUE via `datedNoTerrain`, jamais
  // comme recommandation actuelle : titre « À vérifier » + mention
  // « Dernier statut observé », score masqué (hasScore c seul).
  const sheetStart = src.indexOf('function BeachSheetComic');
  assert.ok(sheetStart >= 0, 'BeachSheetComic introuvable');
  const sheetHead = src.slice(sheetStart, sheetStart + 6000);
  assert.ok(sheetHead.includes('const hasScore=c&&typeof beach?.score==="number"'),
    'BeachSheetComic : hasScore doit être c && typeof beach?.score === "number"');
  assert.ok(sheetHead.includes('const datedNoTerrain=d&&!_terrainStatus'),
    'BeachSheetComic : datedNoTerrain doit nommer l’état daté sans signalement terrain');
  assert.ok(src.includes('status === "_loading" || datedNoTerrain'),
    'BeachSheetComic : le titre du verdict daté doit retomber sur « À vérifier »');
  assert.ok(!sheetHead.includes('hasScore=(c||d)'),
    'BeachSheetComic : le score ne doit plus être publié en daté (c||d)');
  // (4) exitcapPick : même gate 12 h en tête du useMemo (modale Veilleur +
  // bandeau email). Les rendus exigent déjà exitcapPick (règle « pas de popup
  // sans données ») : null ⇒ ni modale ni bandeau.
  const exitStart = src.indexOf('const exitcapPick=useMemo(()=>{');
  assert.ok(exitStart >= 0, 'exitcapPick introuvable');
  const exitBlock = src.slice(exitStart, exitStart + 400);
  assert.ok(exitBlock.includes('if(!isSatelliteFresh12h(sargData))return null'),
    'exitcapPick doit retourner null quand isSatelliteFresh12h(sargData) est faux');
  assert.ok(src.includes('showExitVeilleur&&!showHero&&!showPrevLanding&&!selectedBeach&&!showPremium&&view==="map"&&exitcapPick&&_homeMsgs.exitIntent&&('),
    'la modale ExitVeilleurCard doit rester gardée par exitcapPick');
  assert.ok(src.includes('showExitCap&&!showHero&&!showPrevLanding&&!selectedBeach&&!showPremium&&view==="map"&&exitcapPick&&_homeMsgs.exitIntent&&('),
    'le bandeau ExitEmailBand doit rester gardé par exitcapPick');
  // Le repli « À vérifier » de la landing existe toujours (PR #1673).
  assert.ok(src.includes('À vérifier — aucune prévision publiée pour le moment'),
    'repli landing « À vérifier » absent');
}

// ---------------------------------------------------------------------------
// Libellés par langue (détection depuis le h1 rendu ; locale forcée fr-FR).
// ---------------------------------------------------------------------------
const L = {
  fr: {
    h1: 'Prévisions 7 jours', fallback: 'À vérifier — aucune prévision publiée pour le moment.',
    checking: 'Vérification en cours', paused: 'Prévisions suspendues',
    swimOk: 'baignade ok', toCheck: 'À vérifier',
  },
  en: {
    h1: '7-day forecast', fallback: 'Check first — no forecast published right now.',
    checking: 'Verification in progress', paused: 'Forecasts paused',
    swimOk: 'safe to swim', toCheck: 'Check before deciding',
  },
  es: {
    h1: 'Pronóstico 7 días', fallback: 'A verificar — ningún pronóstico publicado por el momento.',
    checking: 'Verificación en curso', paused: 'Pronóstico suspendido',
    swimOk: 'baño ok', toCheck: 'Verificar antes de decidir',
  },
};

function detectLang(overlayText, bodyText) {
  const hay = `${overlayText}\n${bodyText}`;
  if (hay.includes(L.fr.h1)) return 'fr';
  if (hay.includes(L.en.h1)) return 'en';
  if (hay.includes(L.es.h1)) return 'es';
  return 'fr';
}

const countOcc = (text, sub) => (text.split(sub).length - 1);

// Texte de l'overlay landing (div fixed z-index 1050 contenant le h1).
async function landingOverlayText(page) {
  return page.evaluate(() => {
    const h1s = [...document.querySelectorAll('h1')];
    const h1 = h1s.find((h) => /Prévisions 7 jours|7-day forecast|Pronóstico 7 días/.test(h.textContent || ''));
    if (!h1) return null;
    let el = h1;
    while (el && el !== document.body) {
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' && el.style.zIndex === '1050') return el.innerText || '';
      el = el.parentElement;
    }
    return h1.closest('div') ? h1.closest('div').innerText || '' : document.body.innerText || '';
  });
}

async function waitLanding(page, timeout = 30000) {
  await page.waitForFunction(() => {
    const h1s = [...document.querySelectorAll('h1')];
    return h1s.some((h) => /Prévisions 7 jours|7-day forecast|Pronóstico 7 días/.test(h.textContent || ''));
  }, { timeout });
}

// Texte de la modale Veilleur (overlay fixed contenant le titre
// « … semaine de plages propres est prête »), ou null si absente.
async function veilleurModalText(page) {
  return page.evaluate(() => {
    const re = /semaine de plages propres est prête|week of clean beaches is ready|semana de playas limpias está lista/i;
    const els = [...document.querySelectorAll('div,section')];
    const hit = els.find((el) => re.test(el.textContent || '') && el.querySelector('input[type="email"]'));
    if (!hit) return null;
    let el = hit;
    while (el && el !== document.body) {
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed') return el.innerText || '';
      el = el.parentElement;
    }
    return hit.innerText || '';
  });
}

function newMobileContext(browser) {
  return browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, locale: 'fr-FR',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
  });
}

async function main() {
  wiringChecks();
  console.log('wiring OK — prevHeroPick 12h + ForecastLanding _interp_ + BeachSheetComic datedNoTerrain (merged #1677) + exitcapPick 12h');

  // (e) Prédicats de fraîcheur sur fixtures (même horloge figée pour tous les cas).
  const { isSatelliteFresh12h, satelliteAgeHours } = await import(
    pathToFileURL(path.join(ROOT, 'src', 'lib', 'format-freshness.mjs')).href
  );
  const now = Date.parse('2026-12-07T23:30:00.000Z');
  const at = (ageMin) => ({ erddapTimestamp: new Date(now - ageMin * 60000).toISOString() });
  const fixtureCases = [
    ['35h', 35 * 60, false], ['6h', 6 * 60, true], ['37h', 37 * 60, false],
    ['11h59', 11 * 60 + 59, true], ['12h01', 12 * 60 + 1, false],
  ];
  for (const [label, ageMin, fresh] of fixtureCases) {
    assert.equal(isSatelliteFresh12h(at(ageMin), now), fresh,
      `fixture ${label} : isSatelliteFresh12h doit être ${fresh}`);
    assert.ok(Math.abs(satelliteAgeHours(at(ageMin), now) - ageMin / 60) < 1e-9,
      `fixture ${label} : âge attendu ${ageMin / 60} h`);
  }
  // Borne exacte : 12 h 00 pile échoue fermé (< 12 h strict).
  assert.equal(isSatelliteFresh12h(at(12 * 60), now), false, '12h00 pile doit échouer fermé');
  console.log('freshness fixtures OK — 35h/6h/37h/11h59/12h01 (+ borne 12h00 fermée)');

  // Payload réel servi par le preview : on ne réécrit que erddapTimestamp.
  const realRes = await fetch(`${BASE}/api/copernicus/sargassum.json`);
  assert.ok(realRes.ok, `preview injoignable ou payload absent (${BASE}/api/copernicus/sargassum.json : HTTP ${realRes.status}) — lancer : npx vite preview --port 4173 --host`);
  const realPayload = await realRes.json();
  assert.ok(realPayload.erddapTimestamp, 'payload réel sans erddapTimestamp');
  const agedPayload = (ageMin) => ({
    ...realPayload,
    erddapTimestamp: new Date(Date.now() - ageMin * 60000).toISOString(),
    // stale d'origine conservé tel quel : le gate ne doit pas le lire.
  });
  console.log(`payload réel : erddapTimestamp=${realPayload.erddapTimestamp} stale=${realPayload.stale}`);

  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const results = {};
  const errors = [];

  // -- (a) 35 h : /previsions/ → repli « À vérifier », sans verdict ni score.
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      isMobile: true, hasTouch: true, locale: 'fr-FR',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
    });
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(30000);
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));
    await page.route('**/api/copernicus/sargassum.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(agedPayload(35 * 60)) }));
    await page.goto(`${BASE}/previsions/`, { waitUntil: 'load', timeout: 60000 });
    await waitLanding(page);
    await page.waitForTimeout(1500);
    const overlay = await landingOverlayText(page);
    assert.ok(overlay, 'overlay landing /previsions/ introuvable (35 h)');
    const lang = detectLang(overlay, '');
    const s = L[lang];
    results['35h-landing'] = { lang, hasFallback: overlay.includes(s.fallback), vasY: countOcc(overlay, lang === 'fr' ? 'Vas-y' : lang === 'en' ? 'Go' : 'Adelante'), score100: (overlay.match(/\d+\/100/g) || []).length };
    assert.ok(overlay.includes(s.fallback), `35 h : le repli « ${s.fallback} » doit s'afficher`);
    assert.equal(countOcc(overlay, lang === 'fr' ? 'Vas-y' : lang === 'en' ? 'Go' : 'Adelante'), 0, '35 h : aucun « Vas-y » sur /previsions/');
    assert.equal((overlay.match(/\d+\/100/g) || []).length, 0, '35 h : aucun « /100 » sur /previsions/');
    await page.screenshot({ path: `${SHOTS}/35h-previsions.png` });
    if (pageErrors.length) errors.push({ label: '35h-landing', pageErrors });
    await ctx.close();
  }

  // -- (a) 35 h : fiche mq023 (deep-link) → « À vérifier », sans score, prévisions suspendues.
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      isMobile: true, hasTouch: true, locale: 'fr-FR',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
    });
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(30000);
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));
    await page.route('**/api/copernicus/sargassum.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(agedPayload(35 * 60)) }));
    await page.goto(`${BASE}/plages/plage-de-la-francaise/`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('[data-testid="beach-sheet-verdict"]', { timeout: 30000 });
    await page.waitForTimeout(1500);
    const sheet = page.locator('.bsc-sheet.bsc-fiche');
    const sheetText = (await sheet.innerText().catch(() => '')) || '';
    const lang = sheetText.includes('Prévisions suspendues') ? 'fr'
      : sheetText.includes('Forecasts paused') ? 'en'
      : sheetText.includes('Pronóstico suspendido') ? 'es' : 'fr';
    const s = L[lang];
    const pausedVisible = await page.locator('[data-testid="beach-sheet-forecast-paused"]').count();
    // La carte [data-testid="beach-sheet-score"] (« Score + facteurs ») est
    // toujours rendue ; seul le NOMBRE « NN/100 » est gardé par hasScore.
    // C'est donc l'absence de « /100 » dans la carte qui prouve le masquage.
    const scoreCardText = await page.locator('[data-testid="beach-sheet-score"]').innerText().catch(() => '');
    results['35h-fiche-mq023'] = {
      lang, hasAChecker: sheetText.includes(s.toCheck),
      baignadeOk: (sheetText.toLowerCase().match(/baignade ok|safe to swim|baño ok/g) || []).length,
      score100: (sheetText.match(/\d+\/100/g) || []).length,
      pausedVisible, scoreCardHas100: (scoreCardText.match(/\d+\/100/g) || []).length,
    };
    assert.ok(sheetText.includes(s.toCheck), `35 h fiche mq023 : « ${s.toCheck} » doit s'afficher`);
    assert.equal((sheetText.toLowerCase().match(/baignade ok|safe to swim|baño ok/g) || []).length, 0, '35 h fiche mq023 : aucun « BAIGNADE OK »');
    assert.equal((sheetText.match(/\d+\/100/g) || []).length, 0, '35 h fiche mq023 : aucun « /100 » (ni 77/100)');
    assert.ok(pausedVisible >= 1, '35 h fiche mq023 : carte « Prévisions suspendues » attendue');
    assert.ok(sheetText.includes(s.paused), `35 h fiche mq023 : libellé « ${s.paused} » attendu`);
    assert.equal((scoreCardText.match(/\d+\/100/g) || []).length, 0, '35 h fiche mq023 : aucun nombre « NN/100 » dans la carte score');
    await page.screenshot({ path: `${SHOTS}/35h-fiche-mq023.png` });
    if (pageErrors.length) errors.push({ label: '35h-fiche-mq023', pageErrors });
    await ctx.close();
  }

  // -- (b) 6 h : landing fraîche + chart, puis fiche de la plage modèle.
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      isMobile: true, hasTouch: true, locale: 'fr-FR',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
    });
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(30000);
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));
    await page.route('**/api/copernicus/sargassum.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(agedPayload(6 * 60)) }));
    await page.goto(`${BASE}/previsions/`, { waitUntil: 'load', timeout: 60000 });
    await waitLanding(page);
    await page.waitForSelector('.fc-bar', { timeout: 30000 });
    await page.waitForTimeout(1500);
    const overlay = await landingOverlayText(page);
    assert.ok(overlay, 'overlay landing /previsions/ introuvable (6 h)');
    const lang = detectLang(overlay, '');
    const s = L[lang];
    const bars = await page.locator('.fc-bar').count();
    results['6h-landing'] = {
      lang, bars, score100: (overlay.match(/\d+\/100/g) || []).length,
      checking: countOcc(overlay, s.checking), hasFallback: overlay.includes(s.fallback),
    };
    assert.ok(!overlay.includes(s.fallback), '6 h : le repli « À vérifier » ne doit pas s’afficher');
    assert.ok((overlay.match(/\d+\/100/g) || []).length >= 1, '6 h : un score « NN/100 » doit s’afficher sur la landing');
    assert.ok(bars >= 2, `6 h : ForecastChart J+0/J+1 attendus (barres .fc-bar >= 2, mesuré ${bars})`);
    assert.equal(countOcc(overlay, s.checking), 0, `6 h : 0 occurrence de « ${s.checking} » dans le panneau landing (régression weekly interpolé)`);
    await page.screenshot({ path: `${SHOTS}/6h-previsions.png` });
    // Fiche de la plage modèle : clic sur le bouton plage (celui qui porte le score).
    const clicked = await page.evaluate(() => {
      const h1s = [...document.querySelectorAll('h1')];
      const h1 = h1s.find((h) => /Prévisions 7 jours|7-day forecast|Pronóstico 7 días/.test(h.textContent || ''));
      let root = h1;
      while (root && root !== document.body) {
        const cs = getComputedStyle(root);
        if (cs.position === 'fixed' && root.style.zIndex === '1050') break;
        root = root.parentElement;
      }
      if (!root) return false;
      const btn = [...root.querySelectorAll('button')].find((b) => /\d+\/100/.test(b.textContent || ''));
      if (!btn) return false;
      btn.click();
      return true;
    });
    assert.ok(clicked, '6 h : bouton plage modèle (avec score) introuvable sur la landing');
    await page.waitForSelector('[data-testid="beach-sheet-verdict"]', { timeout: 30000 });
    await page.waitForTimeout(1200);
    const sheetText = (await page.locator('.bsc-sheet.bsc-fiche').innerText().catch(() => '')) || '';
    const pausedCount = await page.locator('[data-testid="beach-sheet-forecast-paused"]').count();
    const scoreCardText = await page.locator('[data-testid="beach-sheet-score"]').innerText().catch(() => '');
    results['6h-fiche-modele'] = {
      score100: (sheetText.match(/\d+\/100/g) || []).length,
      pausedCount, scoreCardHas100: (scoreCardText.match(/\d+\/100/g) || []).length,
      hasPausedLabel: sheetText.includes(s.paused),
    };
    assert.ok((scoreCardText.match(/\d+\/100/g) || []).length >= 1, '6 h fiche : nombre « NN/100 » visible attendu dans la carte score');
    assert.ok((sheetText.match(/\d+\/100/g) || []).length >= 1, '6 h fiche : « NN/100 » visible attendu');
    assert.equal(pausedCount, 0, '6 h fiche : « Prévisions suspendues » ne doit pas s’afficher');
    await page.screenshot({ path: `${SHOTS}/6h-fiche-modele.png` });
    if (pageErrors.length) errors.push({ label: '6h', pageErrors });
    await ctx.close();
  }

  // -- (f) Modale Veilleur (?exit_veilleur=preview, déclencheur déterministe) :
  // 35 h → pas de modale, pas de score ; 6 h → modale affichée avec score du jour.
  for (const [label, ageMin, expectModal] of [
    ['35h', 35 * 60, false],
    ['6h', 6 * 60, true],
  ]) {
    const ctx = await newMobileContext(browser);
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(30000);
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));
    await page.route('**/api/copernicus/sargassum.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(agedPayload(ageMin)) }));
    await page.goto(`${BASE}/?exit_veilleur=preview`, { waitUntil: 'load', timeout: 60000 });
    if (expectModal) {
      await page.waitForFunction(() => /semaine de plages propres est prête|week of clean beaches is ready|semana de playas limpias está lista/i.test(document.body.innerText || ''), { timeout: 30000 });
    } else {
      // Laisser le temps au chargement des données + à l'effet preview de se
      // déclencher s'il devait le faire (il ne doit pas : exitcapPick null).
      await page.waitForTimeout(8000);
    }
    await page.waitForTimeout(1000);
    const modalText = await veilleurModalText(page);
    const bodyText = (await page.evaluate(() => document.body.innerText || '')) || '';
    results[`${label}-modale-veilleur`] = {
      modalShown: modalText != null,
      hasCleanest: /Aujourd'hui la plus propre|Today's cleanest|La más limpia hoy/.test(modalText || ''),
      modalScore100: (modalText || '').match(/\d+\/100/g) || [],
    };
    if (expectModal) {
      assert.ok(modalText != null, `${label} modale Veilleur : la modale doit s'afficher (données fraîches)`);
      assert.ok(/Aujourd'hui la plus propre|Today's cleanest|La más limpia hoy/.test(modalText), `${label} modale Veilleur : « Aujourd'hui la plus propre » attendu`);
      assert.ok(/\d+\/100/.test(modalText), `${label} modale Veilleur : score « NN/100 » du jour attendu`);
    } else {
      assert.ok(modalText == null, `${label} modale Veilleur : la modale ne doit pas s'afficher (données périmées)`);
      assert.ok(!/Aujourd'hui la plus propre|Today's cleanest|La más limpia hoy/.test(bodyText), `${label} modale Veilleur : aucun « Aujourd'hui la plus propre »`);
    }
    await page.screenshot({ path: `${SHOTS}/${label}-modale-veilleur.png` });
    if (pageErrors.length) errors.push({ label: `${label}-modale-veilleur`, pageErrors });
    await ctx.close();
  }

  // -- (c) 37 h : identique au cas 35 h (landing seule, la fiche est couverte en 35 h).
  // -- (d) bornes 11 h 59 / 12 h 01 : landing affichée / masquée.
  for (const [label, ageMin, expectLanding] of [
    ['37h', 37 * 60, false],
    ['11h59', 11 * 60 + 59, true],
    ['12h01', 12 * 60 + 1, false],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      isMobile: true, hasTouch: true, locale: 'fr-FR',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
    });
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(60000);
    page.setDefaultTimeout(30000);
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));
    await page.route('**/api/copernicus/sargassum.json', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(agedPayload(ageMin)) }));
    await page.goto(`${BASE}/previsions/`, { waitUntil: 'load', timeout: 60000 });
    await waitLanding(page);
    await page.waitForTimeout(1500);
    const overlay = await landingOverlayText(page);
    assert.ok(overlay, `overlay landing /previsions/ introuvable (${label})`);
    const lang = detectLang(overlay, '');
    const s = L[lang];
    const hasFallback = overlay.includes(s.fallback);
    const scoreCount = (overlay.match(/\d+\/100/g) || []).length;
    results[`${label}-landing`] = { lang, hasFallback, scoreCount, expectLanding };
    if (expectLanding) {
      assert.ok(!hasFallback, `${label} : la landing doit s'afficher (verdict frais)`);
      assert.ok(scoreCount >= 1, `${label} : un score « NN/100 » doit s'afficher`);
    } else {
      assert.ok(hasFallback, `${label} : le repli « À vérifier » doit s'afficher`);
      assert.equal(scoreCount, 0, `${label} : aucun « /100 » sur /previsions/`);
    }
    await page.screenshot({ path: `${SHOTS}/${label}-previsions.png` });
    if (pageErrors.length) errors.push({ label: `${label}-landing`, pageErrors });
    await ctx.close();
  }

  await browser.close();
  console.log(JSON.stringify({ results, pageErrors: errors }, null, 2));
  if (errors.length) {
    console.error('ATTENTION — erreurs JS page pendant les sondes (voir JSON ci-dessus)');
    process.exit(1);
  }
  console.log('PASS — previsions-stale-verdict: 35h/37h/12h01 masqués, 6h/11h59 affichés, weekly interpolé résolu, modale Veilleur gated 12h');
}

main().catch((e) => { console.error(e); process.exit(1); });
