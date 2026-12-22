#!/usr/bin/env node
'use strict';

/**
 * fiche-dive-observation-freshness.test.cjs
 *
 * CONTRAT D'HONNÊTETÉ DE LA FICHE EN PLONGÉE (variante promue, 100 % des
 * plages éligibles) : la fraîcheur affichée doit être celle de l'OBSERVATION
 * satellite (erddapTimestamp), JAMAIS celle de la republication (updatedAt,
 * rafraîchi à l'heure du build/release). Même contrat que
 * src/observation-freshness.js : daté 12–36 h, suspendu si stale===true OU âge >= 36 h.
 *
 * Défaut d'origine (mesuré en production le 2026-12-06, ~00:55Z) :
 *   erddapTimestamp = 2026-12-04T12:00:00Z (37 h), updatedAt = 23:56:43Z
 *   → la plongée affichait « il y a 1 h · 5 DÉC. · PROPRE · BAIGNADE OK CE
 *     MATIN », en contradiction avec la fiche SPA de la même page
 *     (« À VÉRIFIER · 37 H · pas une confirmation actuelle »).
 *
 * Le moteur est exécuté ici en entier dans une VM avec un DOM stub : on lit le
 * texte RÉELLEMENT rendu (pastille, eyebrow, verdict, soupir, fraîcheur).
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '../..');

const { FICHE_DIVE_ENGINE } = require(path.join(ROOT, 'scripts/lib/fiche-dive-assets.cjs'));

const PUBLIC_MIN = 2160;
const NOW = Date.parse('2026-12-06T00:55:00.000Z');
const H = 3600000;

function makeContext(beachData) {
  const byId = new Map();
  function makeEl(tag) {
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      _txt: '',
      children: [],
      attrs: {},
      listeners: {},
      dataset: {},
      hidden: false,
      firstChild: null,
      style: new Proxy({ setProperty() {}, removeProperty() {} }, {
        get: (t, k) => (k in t ? t[k] : ''),
        set: (t, k, v) => { t[k] = v; return true; },
      }),
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      appendChild(c) { el.children.push(c); el.firstChild = c; el._txt += (c && c.textContent) || ''; return c; },
      insertBefore(c) { return el.appendChild(c); },
      removeChild(c) {
        el.children = el.children.filter(x => x !== c);
        el.firstChild = el.children[el.children.length - 1] || null;
        el._txt = el.children.map(x => x.textContent || '').join('');
        return c;
      },
      remove() {},
      setAttribute(k, v) { el.attrs[k] = String(v); },
      getAttribute(k) { return k in el.attrs ? el.attrs[k] : null; },
      removeAttribute(k) { delete el.attrs[k]; },
      addEventListener() {}, removeEventListener() {},
      querySelector() { return makeEl('div'); },
      querySelectorAll() { return []; },
      getBoundingClientRect() { return { top: 0, left: 0, width: 390, height: 844, bottom: 844, right: 390 }; },
      contains() { return false; },
      closest() { return null; },
      focus() {}, blur() {}, click() {},
      get textContent() { return el._txt; },
      set textContent(v) { el._txt = String(v); el.children = []; el.firstChild = null; },
      get innerHTML() { return el._txt; }, set innerHTML(v) { el._txt = String(v); },
    };
    return el;
  }
  const documentElement = makeEl('html');
  const fakeDocument = {
    documentElement,
    hidden: false,
    body: makeEl('body'),
    createElement: makeEl,
    createElementNS: (_ns, tag) => makeEl(tag),
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    getElementById: (id) => { if (!byId.has(id)) byId.set(id, makeEl('div')); return byId.get(id); },
    querySelector: () => makeEl('div'),
    querySelectorAll: () => [makeEl('div'), makeEl('div'), makeEl('div'), makeEl('div'), makeEl('div'), makeEl('div')],
    addEventListener() {}, removeEventListener() {},
  };
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [NOW])); }
    static now() { return NOW; }
  }
  const sandbox = {
    document: fakeDocument,
    window: {
      __SG_BEACH__: beachData,
      innerHeight: 844, innerWidth: 390, pageYOffset: 0, scrollY: 0,
      matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {}, removeListener() {} }),
      addEventListener() {}, removeEventListener() {},
      location: { href: '/plages/plage-des-salines/', search: '' },
      scrollBy() {}, scrollTo() {},
      setTimeout, clearTimeout, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
      gtag() {},
    },
    location: { search: '', href: '/plages/plage-des-salines/', pathname: '/' },
    navigator: { userAgent: 'node' },
    performance: { now: () => 0 },
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    Date: FixedDate,
    setTimeout, clearTimeout, setInterval, clearInterval,
    console,
  };
  sandbox.window.window = sandbox.window;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(FICHE_DIVE_ENGINE, sandbox, { filename: 'fiche-dive-engine.js' });
  const txt = (id) => (byId.get(id) ? byId.get(id).textContent : '');
  return {
    pillStatus: txt('spStatus').trim(),
    pillFresh: txt('spFresh').trim(),
    verdict: txt('verdictVerbal').replace(/\s+/g, ' ').trim(),
    scoreHeading: txt('h1').replace(/\s+/g, ' ').trim(),
    eyebrow: txt('eb0').replace(/\s+/g, ' ').trim(),
    sub: txt('s0').replace(/\s+/g, ' ').trim(),
    footerFresh: txt('freshTxt').trim(),
  };
}

const BASE = {
  beach: { id: 'mq001', island: 'mq', name: 'Plage des Salines', commune: 'Sainte-Anne',
           lat: 14.3958521, lng: -60.8689802, drive: 52, status: 'clean' },
  score: { score: 64, label: 'BON', breakdown: {}, strengths: ['zéro sargasses'], weaknesses: [] },
  forecast: null, nearby: [], reliability: { overall: 77, calm: 100, peak: null, sample: 2205 },
  updatedAt: new Date(NOW - 59 * 60000).toISOString(), // republication « fraîche » (build)
};

// 1. Le défaut de production : observation de 37 h, republication d'il y a 1 h.
const staleRun = makeContext({
  ...BASE,
  erddapTimestamp: new Date(NOW - 37 * H).toISOString(),
  dataAgeMinutes: 2160,
  stale: true,
});
assert.equal(staleRun.pillStatus, 'À VÉRIFIER', 'pastille = À VÉRIFIER (jamais « Propre » sur 37 h)');
assert.match(staleRun.pillFresh, /il y a 37 h \(périmée\)/, 'fraîcheur = âge RÉEL de l\'observation');
assert.match(staleRun.verdict, /À VÉRIFIER/, 'verdict verbal suspendu sur observation périmée');
assert.match(staleRun.verdict, /PAS ACTUEL/, 'le verdict ne se présente pas comme une confirmation actuelle');
assert.match(staleRun.eyebrow, /OBSERVATION TROP ANCIENNE · IL Y A 37 H · PLAGE DES SALINES/, 'eyebrow = âge de la mesure, pas la date du jour');
assert.match(staleRun.sub, /Dernière mesure satellite : il y a 37 h/, 'soupir honnête : âge de la mesure + suspension');
assert.match(staleRun.sub, /verdict du jour est suspendu/, 'suspension explicite');
assert.match(staleRun.scoreHeading, /DERNIÈRE MESURE/, 'le score est daté de la dernière mesure, pas « du matin »');
assert.ok(!/BAIGNADE OK|CE MATIN|Propre/.test(staleRun.verdict + staleRun.pillStatus), 'aucune affirmation « ce matin » sur une mesure périmée');
assert.match(staleRun.footerFresh, /il y a 37 h \(périmée\)/, 'pied de page = même horloge honnête');

// 2. Observation fraîche : le comportement d'origine est conservé (aucune régression créative).
const freshRun = makeContext({
  ...BASE,
  erddapTimestamp: new Date(NOW - 59 * 60000).toISOString(),
  dataAgeMinutes: 55,
  stale: false,
});
assert.equal(freshRun.pillStatus, 'Propre', 'pastille de statut réelle quand l\'observation est fraîche');
assert.match(freshRun.pillFresh, /il y a 59 min/, 'fraîcheur = âge de l\'observation fraîche');
assert.match(freshRun.verdict, /BAIGNADE OK ?CE MATIN/, 'verdict d\'origine intact quand la mesure est fraîche');
assert.match(freshRun.eyebrow, /MESURÉ AU SATELLITE · \d{1,2} DÉC\. · PLAGE DES SALINES/, 'eyebrow d\'origine intact (date du jour)');
assert.match(freshRun.sub, /mesuré au satellite, pas deviné/, 'soupir d\'origine intact quand la mesure est fraîche');

// 3. Observation inconnue (champ absent) : aucune affirmation temporelle.
const unknownRun = makeContext({ ...BASE, erddapTimestamp: null, dataAgeMinutes: null, stale: null });
assert.equal(unknownRun.pillStatus, 'À VÉRIFIER', 'observation inconnue → pas de verdict actuel');
assert.equal(unknownRun.footerFresh, 'vérification en cours', 'jamais de chrono inventé quand l\'observation est inconnue');
assert.match(unknownRun.sub, /Observation satellite indisponible/, 'soupir = donnée indisponible, pas « ce matin »');

// 4. Le drapeau stale du pipeline suffit à suspendre, même sous le SLA (GP hier : stale=false sur 37 h).
const flagRun = makeContext({
  ...BASE,
  erddapTimestamp: new Date(NOW - 5 * H).toISOString(),
  dataAgeMinutes: 300,
  stale: true,
});
assert.equal(flagRun.pillStatus, 'À VÉRIFIER', 'stale===true suspend le verdict, quel que soit l\'âge calculé');

// 5. L'âge publié (dataAgeMinutes)protège si l'horloge locale ment.
const clockRun = makeContext({
  ...BASE,
  erddapTimestamp: new Date(NOW - 30 * 60000).toISOString(),
  dataAgeMinutes: 37 * 60,
  stale: false,
});
assert.equal(clockRun.pillStatus, 'À VÉRIFIER', 'dataAgeMinutes > SLA ⇒ périmé même avec une erddapTimestamp récente');

// 6. Contrat d'injection : vite.config.js doit nourrir __SG_BEACH__ des 3 champs.
const viteSrc = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');
const injectBlock = viteSrc.slice(viteSrc.indexOf('const sgBeachData'), viteSrc.indexOf('// Build the A/B shell'));
assert.match(injectBlock, /erddapTimestamp:\s*_heroLive\.erddapTimestamp/, 'sgBeachData injecte erddapTimestamp');
assert.match(injectBlock, /dataAgeMinutes:\s*_heroLive\.dataAgeMinutes/, 'sgBeachData injecte dataAgeMinutes');
assert.match(injectBlock, /stale:\s*_heroLive\.stale/, 'sgBeachData injecte stale');
assert.match(viteSrc, /_heroLive\.erddapTimestamp = _lj\.erddapTimestamp/, 'lecture de erddapTimestamp dans le payload');

// 7. Fenêtre DATÉE 32 h (revue 2026-12-22) : verdict daté cohérent avec la
// fiche SPA — jamais « périmée / suspendu » avant 36 h, jamais « ce matin ».
const datedRun = makeContext({
  ...BASE,
  erddapTimestamp: new Date(NOW - 32 * H).toISOString(),
  dataAgeMinutes: 32 * 60,
  stale: false,
});
assert.equal(datedRun.pillStatus, 'Propre · daté', '32h = statut daté, pas À VÉRIFIER');
assert.match(datedRun.pillFresh, /il y a 32 h · verdict daté, pas en direct/, 'âge réel + daté, pas périmée');
assert.match(datedRun.verdict, /BAIGNADE OK/, 'verdict daté conservé à 32 h');
assert.match(datedRun.verdict, /VERDICT DATÉ/, 'verdict dit daté');
assert.ok(!/CE MATIN|périmée|suspendu|TROP ANCIENNE/.test(datedRun.verdict + datedRun.pillFresh + datedRun.eyebrow + datedRun.sub), 'aucun vocabulaire suspension/ce matin à 32 h');
assert.match(datedRun.eyebrow, /VERDICT DATÉ · IL Y A 32 H/, 'eyebrow daté + âge réel');
assert.match(datedRun.sub, /Verdict daté, pas en direct/, 'soupir daté honnête');
assert.match(datedRun.scoreHeading, /DATÉ/, 'score daté à 32 h');

// 8. Frontière 36 h pile : suspension honnête.
const suspendedRun = makeContext({
  ...BASE,
  erddapTimestamp: new Date(NOW - 36 * H).toISOString(),
  dataAgeMinutes: 36 * 60,
  stale: false,
});
assert.equal(suspendedRun.pillStatus, 'À VÉRIFIER', '36h pile = suspension');
assert.match(suspendedRun.pillFresh, /il y a 36 h \(périmée\)/, '36h = périmée honnête');

console.log('fiche-dive observation freshness: OK (stale, fresh, unknown, flag, clock, injection, dated 32h, suspended 36h)');