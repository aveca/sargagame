#!/usr/bin/env node
'use strict';
/**
 * Garde alias localisé /offers/ + /ofertas/ (2026-12-22).
 * Baseline live ce jour : /offres/ 200 sur 6/6 domaines, /offers/ 404 sur
 * Punta Cana + Miami, /ofertas/ 404 sur Cancún + Tulum. Le slug naturel
 * EN/ES doit rediriger vers la page d'offres existante (canonique unique,
 * aucun doublon indexable, utm préservés), sans toucher prix ni checkout.
 */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');

const { OFFERS_ALIAS_SLUG, offersAliasSlug, buildOffersAliasPage } =
  require('../../scripts/lib/offers-alias-page.cjs');

const REGIONS = [
  { id: 'mq', domain: 'sargasses-martinique.com', currency: 'EUR', alias: null },
  { id: 'gp', domain: 'sargasses-guadeloupe.com', currency: 'EUR', alias: null },
  { id: 'puntacana', domain: 'sargassumpuntacana.com', currency: 'USD', alias: 'offers' },
  { id: 'florida', domain: 'sargassummiami.com', currency: 'USD', alias: 'offers' },
  { id: 'rivieramaya', domain: 'sargassumcancun.com', currency: 'USD', alias: 'ofertas' },
  { id: 'tulum', domain: 'sargazotulum.com', currency: 'USD', alias: 'ofertas' },
];

assert.deepEqual(OFFERS_ALIAS_SLUG, { en: 'offers', es: 'ofertas' });

for (const region of REGIONS) {
  assert.equal(offersAliasSlug(region), region.alias, region.id + ' slug alias');
  const html = buildOffersAliasPage(region);
  if (!region.alias) {
    assert.equal(html, null, region.id + ' FR : /offres/ est le slug natif, pas d’alias');
    continue;
  }
  const lang = region.alias === 'offers' ? 'en' : 'es';
  assert.match(html, new RegExp(`<html lang="${lang}">`), region.id + ' lang');
  // Canonique unique vers la page d'offres existante du même domaine.
  assert.ok(html.includes(`<link rel="canonical" href="https://${region.domain}/offres/">`),
    region.id + ' canonique /offres/');
  // Redirection sans-JS + JS préservant query/hash (utm d'acquisition).
  assert.match(html, /<meta http-equiv="refresh" content="0; url=\/offres\/">/, region.id + ' refresh');
  assert.ok(html.includes("location.replace('/offres/' + location.search + location.hash)"),
    region.id + ' JS préserve utm');
  assert.match(html, /<a href="\/offres\/">/, region.id + ' lien visible de secours');
  // Aucun prix ni checkout dans l'alias : la cible porte l'offre, inchangée.
  assert.doesNotMatch(html, /€|\$|mollie|stripe|checkout/i, region.id + ' aucun prix/checkout');
}

// Câblage build : writeCommercialPages écrit l'alias quand il existe.
const writeCommercial = fs.readFileSync(path.join(ROOT, 'scripts/lib/write-commercial-pages.cjs'), 'utf8');
assert.match(writeCommercial, /offers-alias-page/, 'writeCommercialPages importe l’alias offres');
assert.match(writeCommercial, /offersAliasSlug\(region\)/, 'alias conditionné à la langue de la région');

console.log('OFFERS_ALIAS_LOCALIZED_SLUG PASS (offers EN x2, ofertas ES x2, FR natif)');
