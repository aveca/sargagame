#!/usr/bin/env node
'use strict';
/**
 * Garde alias « prix » localisé /tarifs/ + /pricing/ + /precios/ (2026-12-22).
 * Baseline live ce jour (sonde HTTP) : /offres/ 200 sur 6/6 domaines, mais
 * /tarifs/ 404 sur Martinique + Guadeloupe, /pricing/ 404 sur Punta Cana +
 * Miami, /precios/ 404 sur Cancún + Tulum. Le slug d'intent d'achat maximal
 * de chaque langue doit rediriger vers la page d'offres existante (canonique
 * unique, aucun doublon indexable, utm préservés), sans prix figé ni checkout.
 */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');

const { PRICING_ALIAS_SLUG, pricingAliasSlug, buildPricingAliasPage } =
  require('../../scripts/lib/pricing-alias-page.cjs');

const REGIONS = [
  { id: 'mq', domain: 'sargasses-martinique.com', currency: 'EUR', alias: 'tarifs', lang: 'fr' },
  { id: 'gp', domain: 'sargasses-guadeloupe.com', currency: 'EUR', alias: 'tarifs', lang: 'fr' },
  { id: 'puntacana', domain: 'sargassumpuntacana.com', currency: 'USD', alias: 'pricing', lang: 'en' },
  { id: 'florida', domain: 'sargassummiami.com', currency: 'USD', alias: 'pricing', lang: 'en' },
  { id: 'rivieramaya', domain: 'sargassumcancun.com', currency: 'USD', alias: 'precios', lang: 'es' },
  { id: 'tulum', domain: 'sargazotulum.com', currency: 'USD', alias: 'precios', lang: 'es' },
];

assert.deepEqual(PRICING_ALIAS_SLUG, { fr: 'tarifs', en: 'pricing', es: 'precios' });

for (const region of REGIONS) {
  assert.equal(pricingAliasSlug(region), region.alias, region.id + ' slug alias prix');
  const html = buildPricingAliasPage(region);
  assert.ok(html, region.id + ' page alias générée');
  assert.match(html, new RegExp(`<html lang="${region.lang}">`), region.id + ' lang');
  // Canonique unique vers la page d'offres existante du même domaine.
  assert.ok(html.includes(`<link rel="canonical" href="https://${region.domain}/offres/">`),
    region.id + ' canonique /offres/');
  // Redirection sans-JS + JS préservant query/hash (utm d'acquisition).
  assert.ok(html.includes('<meta http-equiv="refresh" content="0; url=/offres/">'),
    region.id + ' meta refresh /offres/');
  assert.ok(html.includes("location.replace('/offres/' + location.search + location.hash)"),
    region.id + ' JS préserve query + hash');
  assert.ok(html.includes('<a href="/offres/">'), region.id + ' lien de secours /offres/');
  // Aucun montant figé, aucun checkout : /offres/ reste la seule source prix.
  assert.doesNotMatch(html, /€|\$|checkout|mollie|stripe/i, region.id + ' aucun prix/checkout');
}

// Câblage générateur : writeCommercialPages écrit l'alias pour chaque région.
const writer = fs.readFileSync(path.join(ROOT, 'scripts/lib/write-commercial-pages.cjs'), 'utf8');
assert.ok(writer.includes("require('./pricing-alias-page.cjs')"), 'writer importe pricing-alias-page');
assert.ok(writer.includes('pricingAliasSlug(region)'), 'writer résout le slug prix');
assert.ok(writer.includes('buildPricingAliasPage(region)'), 'writer écrit la page alias prix');

console.log('pricing-alias-localized-slug: OK (6 régions, tarifs/pricing/precios -> /offres/)');
