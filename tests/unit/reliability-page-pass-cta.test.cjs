#!/usr/bin/env node
'use strict'

/**
 * reliability-page-pass-cta.test.cjs — CTA pass sur la page de confiance.
 *
 * DÉFAUT MESURÉ (2026-12-22, HTML statique live, 6/6 domaines :
 * MQ/GP /fiabilite/, PC/MIA /reliability/, CUN/TUL /fiabilidad/) :
 * un seul CTA (la carte gratuite), aucun prix, aucun lien pass visible
 * (le seul /offres/ était le lien footer FR). La page qui prouve la
 * fiabilité ne proposait jamais l'achat qu'elle rend crédible.
 *
 * Correctif : section pass après la fraîcheur, prix + durée dérivés de
 * commercial-catalog (trip7, devise de la région), 3 langues, honnêteté
 * datée (verdict suspendu à 36 h+, un pass ne crée pas un verdict actuel).
 * Aucun prix modifié, aucun checkout touché.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'scripts', 'lib', 'reliability-page.cjs'), 'utf8');
const { B2C } = require(path.join(root, 'scripts', 'lib', 'commercial-catalog.cjs'));

// ── 1. Prix et durée dérivés du catalogue, jamais codés en dur ─────────────
assert.ok(src.includes("require('./commercial-catalog.cjs')"),
  'le prix doit venir de commercial-catalog');
assert.ok(/\.find\(o => o\.pass === 'trip7'\)/.test(src),
  'le pass affiché doit être le trip7 du catalogue');
for (const cur of ['eur', 'usd']) {
  const trip7 = B2C[cur].find(o => o.pass === 'trip7');
  assert.ok(trip7 && trip7.days > 0 && trip7.price,
    `catalogue ${cur} : trip7 avec prix et durée requis`);
  assert.ok(!src.includes(trip7.price),
    `aucun montant en dur dans reliability-page (${trip7.price})`);
}

// ── 2. Devise par région : EUR MQ/GP, currencyOf(region) ailleurs ──────────
assert.strictEqual((src.match(/currency: 'eur'/g) || []).length, 2,
  'MQ et GP doivent passer currency eur');
assert.ok(src.includes('currency: currencyOf(region)'),
  'les régions USD doivent dériver leur devise de la région');

// ── 3. CTA visible, traçable, vers /offres/ ────────────────────────────────
assert.ok(src.includes('href="/offres/?utm_source=${esc(slug)}-pass"'),
  'CTA pass vers /offres/ avec utm_source <slug>-pass');
assert.ok(src.includes('${passSection(lang, slug,'),
  'la section pass doit être rendue dans la page');
assert.ok(src.indexOf('${freshnessSection(lang, data, slug)}') <
          src.indexOf('${passSection(lang, slug,'),
  'la section pass suit la section fraîcheur (preuve puis offre)');

// ── 4. Trois langues, valeur + durée + prix, honnêteté 36 h ────────────────
for (const frag of [
  'Pass ${days} jours — ${price} une fois',
  '${days}-day Pass — ${price} once',
  'Pase ${days} días — ${price} una vez',
  'suspendu si l’observation a 36 h ou plus',
  'suspended when the observation is 36 h old or more',
  'suspendido si la observación tiene 36 h o más',
  'un pass ne crée pas un verdict actuel',
  'a pass does not create a current verdict',
  'un pase no crea un veredicto actual',
]) {
  assert.ok(src.includes(frag), `fragment manquant : ${frag}`);
}

// ── 5. Aucune promesse interdite ───────────────────────────────────────────
for (const banned of ['7 jours gratuits', '7-day free', 'en direct garanti', 'live guaranteed']) {
  assert.ok(!src.toLowerCase().includes(banned), `promesse interdite : ${banned}`);
}

console.log('reliability-page-pass-cta: OK');
