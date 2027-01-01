#!/usr/bin/env node
'use strict';

/**
 * first-verdict-view.test.cjs — garde-fou mission A2 : l'événement
 * `sg_first_verdict_view` (« premier aha moment » = 1re vue d'un verdict de
 * plage réel) doit être émis UNE SEULE FOIS par navigateur, réinitialisable
 * en QA via `?reset_analytics=1`, via le helper `track()` existant.
 *
 * Contrat vérifié :
 *  1. helper src/lib/first-verdict.js : dédup localStorage `sg_first_verdict_fired`,
 *     payload {beach_id,island,status,source,ts}, statuts réels uniquement.
 *  2. Câblage : BeachSheetComic + BeachSheet (source 'beach_sheet') et
 *     ChasseDetail (source 'chasse_detail').
 *  3. Mesure : `sg_first_verdict_view` dans SG_FUNNEL_EVENTS (Supabase) et
 *     `first_verdict_view` dans FUNNEL_KEYS (funnel-snapshot) — pas de
 *     demi-correctif (cf. funnel-checkout-events.test.cjs contrat 7).
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..', '..');
const HELPER = path.join(root, 'src', 'lib', 'first-verdict.js');

function mockBrowser(search, preset = {}) {
  const data = new Map(Object.entries(preset));
  globalThis.window = { location: { search } };
  globalThis.localStorage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
  return data;
}

async function freshModule(search, preset) {
  mockBrowser(search, preset);
  // Query string = instance de module fraîche (état memFired isolé par cas).
  return import(pathToFileURL(HELPER).href + '?case=' + Math.random());
}

(async () => {
  // ── 1. Feu unique + payload exact ──────────────────────────────────────
  {
    const { trackFirstVerdictView } = await freshModule('');
    const calls = [];
    const track = (e, p) => calls.push([e, p]);
    const beach = { id: 'plage-1', island: 'MQ', status: 'clean' };

    assert.equal(trackFirstVerdictView(track, beach, 'beach_sheet'), true);
    assert.equal(trackFirstVerdictView(track, beach, 'beach_sheet'), false,
      '2e appel même navigateur : ne doit PAS refire');
    assert.equal(trackFirstVerdictView(track, { id: 'plage-2', island: 'MQ', status: 'avoid' }, 'chasse_detail'), false,
      'une autre plage ne doit PAS refire (1er aha moment = global)');
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'sg_first_verdict_view');
    assert.deepEqual(
      { beach_id: calls[0][1].beach_id, island: calls[0][1].island, status: calls[0][1].status, source: calls[0][1].source },
      { beach_id: 'plage-1', island: 'MQ', status: 'clean', source: 'beach_sheet' },
    );
    assert.equal(typeof calls[0][1].ts, 'number');
  }

  // ── 2. Flag localStorage persisté = dédup inter-pages ──────────────────
  {
    const store = mockBrowser('', { sg_first_verdict_fired: '1' });
    const { trackFirstVerdictView } = await import(pathToFileURL(HELPER).href + '?case=persist');
    const calls = [];
    assert.equal(trackFirstVerdictView((e, p) => calls.push([e, p]),
      { id: 'x', island: 'GP', status: 'moderate' }, 'beach_sheet'), false);
    assert.equal(calls.length, 0, 'flag localStorage déjà posé → aucun event');
    assert.ok(store.has('sg_first_verdict_fired'));
  }

  // ── 3. Reset QA ?reset_analytics=1 ─────────────────────────────────────
  {
    const store = mockBrowser('?reset_analytics=1', { sg_first_verdict_fired: '1' });
    const { trackFirstVerdictView } = await import(pathToFileURL(HELPER).href + '?case=reset');
    const calls = [];
    assert.equal(trackFirstVerdictView((e, p) => calls.push([e, p]),
      { id: 'x', island: 'MQ', status: 'avoid' }, 'chasse_detail'), true,
      'reset_analytics=1 doit permettre un refire (QA)');
    assert.equal(calls.length, 1);
    assert.equal(calls[0][1].source, 'chasse_detail');
    // Même page, 2e appel : memFired bloque (pas de spam même avec le param).
    assert.equal(trackFirstVerdictView((e, p) => calls.push([e, p]),
      { id: 'y', island: 'MQ', status: 'clean' }, 'beach_sheet'), false);
    assert.equal(calls.length, 1);
    assert.equal(store.get('sg_first_verdict_fired'), '1', 'flag reposé après refire');
  }

  // ── 4. Jamais de verdict « _loading » / statut inconnu ─────────────────
  {
    const { trackFirstVerdictView } = await freshModule('');
    const calls = [];
    const track = (e, p) => calls.push([e, p]);
    assert.equal(trackFirstVerdictView(track, { id: 'a', island: 'MQ', status: '_loading' }, 'beach_sheet'), false);
    assert.equal(trackFirstVerdictView(track, { id: 'a', island: 'MQ' }, 'beach_sheet'), false);
    assert.equal(trackFirstVerdictView(track, null, 'beach_sheet'), false);
    assert.equal(trackFirstVerdictView(track, { id: 'a', island: 'MQ', status: 'clean' }, 'beach_sheet'), true,
      'le vrai verdict doit pouvoir tirer APRÈS un _loading');
    assert.equal(calls.length, 1);
  }

  // ── 5. Garde-fous : pas de track / pas de navigateur ───────────────────
  {
    const { trackFirstVerdictView } = await freshModule('');
    assert.equal(trackFirstVerdictView(null, { id: 'a', island: 'MQ', status: 'clean' }, 'beach_sheet'), false);
    assert.equal(trackFirstVerdictView(() => {}, { id: 'a', island: 'MQ', status: 'clean' }, 'beach_sheet'), true,
      'track no-op reste un feu valide (flag posé, pas de crash)');
  }

  // ── 6. Câblage source : les 3 surfaces émettent avec la bonne source ───
  {
    const app = fs.readFileSync(path.join(root, 'src', 'Sargasses_PROD.jsx'), 'utf8');
    const chasse = fs.readFileSync(path.join(root, 'src', 'ChasseHome.jsx'), 'utf8');
    const funnel = fs.readFileSync(path.join(root, 'scripts', 'automation', 'funnel-from-supabase.cjs'), 'utf8');

    const allowlist = app.slice(app.indexOf('const SG_FUNNEL_EVENTS'), app.indexOf('export function track'));
    assert.ok(/"sg_first_verdict_view"/.test(allowlist),
      'sg_first_verdict_view doit être dans SG_FUNNEL_EVENTS (sinon jamais dans Supabase)');
    assert.ok(/'first_verdict_view'/.test(funnel.slice(funnel.indexOf('const FUNNEL_KEYS'), funnel.indexOf('async function fetchAll'))),
      'first_verdict_view doit être dans FUNNEL_KEYS (sinon jamais dans funnel-snapshot)');

    const beachSheetCalls = app.match(/trackFirstVerdictView\([^)]*"beach_sheet"\)/g) || [];
    assert.ok(beachSheetCalls.length >= 2,
      'BeachSheetComic + BeachSheet doivent émettre source=beach_sheet (trouvé ' + beachSheetCalls.length + ')');
    assert.ok(/trackFirstVerdictView\(track,\{id:beach\.id,island:beach\.island,status:beach\.status\},"chasse_detail"\)/.test(chasse),
      'ChasseDetail doit émettre source=chasse_detail');
    assert.ok(/from "\.\/lib\/first-verdict\.js"/.test(chasse) && /from "\.\/lib\/first-verdict\.js"/.test(app),
      'les deux surfaces doivent importer le helper partagé');
  }

  console.log('OK first-verdict-view : feu unique localStorage, reset ?reset_analytics=1, payload contractuel, 3 surfaces câblées, allowlist+FUNNEL_KEYS synchronisés');
})().catch((e) => { console.error(e); process.exit(1); });
