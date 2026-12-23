#!/usr/bin/env node
'use strict'

/**
 * hoteles-directory-pro-cta.test.cjs — CTA Pro sur l'annuaire hôtels
 * (/hoteles/ ES, soeur /resorts/ EN, même buildResortDirectory).
 *
 * DÉFAUT MESURÉ (2026-12-23 ~00:30 -04, live sargazotulum.com/hoteles/ +
 * générateur main 5ac004aa) : surface indexable à intention B2B dont le
 * seul CTA était un mailto — aucun lien vers le funnel Pro /?pro=1 déjà
 * utilisé par la landing hôtels (buildHotelLanding, utm_campaign=
 * b2b_widget_<id>), aucun prix affiché au point de décision.
 *
 * Correctif : CTA secondaire Pro (même prix/essai que la landing du même
 * fichier : 89 US$/mois, 30 j sans carte — aucun prix modifié), UTM
 * dédié b2b_directory_<id> pour attribuer la source. Le mailto reste
 * premier, inchangé.
 */

const assert = require('node:assert/strict');
const { buildResortDirectory } = require('../../scripts/lib/region-seo-pages.cjs');

const region = { id: 'rivieramaya', name: 'Riviera Maya', emails: { support: 'alerte@sargasses-martinique.com' } };
const resorts = [
  { name: 'Hotel Uno', slug: 'hotel-uno', area: 'Cancún', beachId: 'b1' },
  { name: 'Hotel Dos', slug: 'hotel-dos', area: 'Tulum', beachId: 'b1' },
];
const beaches = [{ id: 'b1', name: 'Playa Uno', lv: {} }];
const data = { levels: [], weekly: {} };
const now = Date.parse('2026-12-23T04:30:00Z');

// ES /hoteles/ : CTA Pro prix+essai, UTM dédié, mailto conservé en premier
const es = buildResortDirectory(region, resorts, beaches, data, 'es', { resortsDir: 'hoteles' },
  '23 de diciembre de 2026', 'sargazotulum.com', '', now, [
    { lang: 'es', href: 'https://sargazotulum.com/hoteles/', xDefault: true },
    { lang: 'en', href: 'https://sargazotulum.com/en/resorts/', xDefault: false },
  ]);
assert.ok(es.includes('href="https://sargazotulum.com/?pro=1&amp;utm_source=directory&amp;utm_medium=b2b&amp;utm_campaign=b2b_directory_rivieramaya"'), 'CTA Pro /?pro=1 UTM directory ES');
assert.ok(es.includes('89 US$/mes'), 'prix Pro ES affiché (même que landing)');
assert.ok(es.includes('prueba de 30 días sin tarjeta'), 'essai 30 j ES');
assert.ok(es.indexOf('class="cta"') < es.indexOf('class="cta2"'), 'mailto premier, Pro secondaire');
assert.ok(es.includes('mailto:'), 'mailto conservé');

// EN /resorts/ : même contrat
const en = buildResortDirectory(region, resorts, beaches, data, 'en', { resortsDir: 'resorts' },
  '23 December 2026', 'sargassummiami.com', '', now, [
    { lang: 'en', href: 'https://sargassummiami.com/resorts/', xDefault: true },
    { lang: 'es', href: 'https://sargassummiami.com/es/hoteles/', xDefault: false },
  ]);
assert.ok(en.includes('href="https://sargassummiami.com/?pro=1&amp;utm_source=directory&amp;utm_medium=b2b&amp;utm_campaign=b2b_directory_rivieramaya"'), 'CTA Pro /?pro=1 UTM directory EN');
assert.ok(en.includes('$89/mo'), 'prix Pro EN affiché (même que landing)');
assert.ok(en.includes('30-day free trial, no card'), 'essai 30 j EN');

console.log('hoteles-directory-pro-cta: OK');
