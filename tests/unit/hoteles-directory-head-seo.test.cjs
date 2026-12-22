#!/usr/bin/env node
'use strict'

/**
 * hoteles-directory-head-seo.test.cjs — head SEO complet de l'annuaire
 * hôtels (/hoteles/ ES, soeur /resorts/ EN, même buildResortDirectory).
 *
 * DÉFAUT MESURÉ (2026-12-21 ~18:16-18:29 -04, HTML statique live, 4/4
 * instances /hoteles/ Cancún, Tulum, Miami /es/, Punta Cana /es/) :
 * hreflang 0, JSON-LD 0, OG = title/description/image/type seulement,
 * twitter = card seule. Les soeurs EN existent live (/resorts/,
 * /en/resorts/) : sans hreflang réciproque, Google n'a aucun signal
 * de langue sur ce hub B2B indexable.
 *
 * Correctif : cluster hreflang es<->en + x-default = primaire (contrat
 * pageShell), OG complet (url/locale/image 1200x630/alt), Twitter
 * complet, JSON-LD honnête CollectionPage/ItemList + BreadcrumbList.
 * Aucun prix/avis/note : la page n'en affiche aucun (vérifié live).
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
const now = Date.parse('2026-12-21T22:00:00Z');

// ── 1. ES primaire (Cancún/Tulum) : cluster réciproque, x-default = ES ─────
const es = buildResortDirectory(region, resorts, beaches, data, 'es', { resortsDir: 'hoteles' },
  '21 de diciembre de 2026', 'sargassumcancun.com', '', now, [
    { lang: 'es', href: 'https://sargassumcancun.com/hoteles/', xDefault: true },
    { lang: 'en', href: 'https://sargassumcancun.com/en/resorts/', xDefault: false },
  ]);
assert.ok(es.includes('<link rel="alternate" hreflang="es" href="https://sargassumcancun.com/hoteles/" />'), 'hreflang es self');
assert.ok(es.includes('<link rel="alternate" hreflang="en" href="https://sargassumcancun.com/en/resorts/" />'), 'hreflang en soeur');
assert.ok(es.includes('<link rel="alternate" hreflang="x-default" href="https://sargassumcancun.com/hoteles/" />'), 'x-default = primaire ES');
assert.ok(es.includes('<link rel="canonical" href="https://sargassumcancun.com/hoteles/">'), 'canonical inchangé');

// ── 2. OG/Twitter complets, alignés title/desc/image du domaine ────────────
for (const tag of [
  '<meta property="og:url" content="https://sargassumcancun.com/hoteles/">',
  '<meta property="og:locale" content="es_MX">',
  '<meta property="og:image" content="https://sargassumcancun.com/og-image.png">',
  '<meta property="og:image:width" content="1200">',
  '<meta property="og:image:height" content="630">',
  '<meta name="twitter:card" content="summary_large_image">',
  '<meta name="twitter:image" content="https://sargassumcancun.com/og-image.png">',
]) assert.ok(es.includes(tag), `balise manquante : ${tag}`);
assert.ok(/<meta name="twitter:title" content="Hoteles de Riviera Maya/.test(es), 'twitter:title = title');
assert.ok(/<meta name="twitter:description" content="Estado publicado/.test(es), 'twitter:description = desc');
assert.ok(/<meta property="og:image:alt" content="Hoteles de Riviera Maya/.test(es), 'og:image:alt = title');

// ── 3. JSON-LD honnête : CollectionPage/ItemList + Breadcrumb, zéro inventé ─
const lds = [...es.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
assert.equal(lds.length, 2, '2 blocs JSON-LD');
const coll = lds.find(o => o['@type'] === 'CollectionPage');
assert.ok(coll, 'CollectionPage présent');
assert.equal(coll.url, 'https://sargassumcancun.com/hoteles/');
assert.equal(coll.inLanguage, 'es');
assert.equal(coll.mainEntity['@type'], 'ItemList');
assert.equal(coll.mainEntity.numberOfItems, 2);
assert.deepEqual(coll.mainEntity.itemListElement.map(i => i.name), ['Hotel Uno', 'Hotel Dos']);
assert.ok(lds.some(o => o['@type'] === 'BreadcrumbList'), 'BreadcrumbList présent');
const ldText = JSON.stringify(lds);
for (const banned of ['aggregateRating', '"offers"', 'priceCurrency', 'reviewCount'])
  assert.ok(!ldText.includes(banned), `JSON-LD ne doit pas inventer : ${banned}`);

// ── 4. ES secondaire (Miami/Punta Cana /es/) : x-default = EN primaire ─────
const esSec = buildResortDirectory({ ...region, name: 'Florida' }, resorts, beaches, data, 'es',
  { resortsDir: 'hoteles' }, '21 de diciembre de 2026', 'sargassummiami.com', '/es', now, [
    { lang: 'en', href: 'https://sargassummiami.com/resorts/', xDefault: true },
    { lang: 'es', href: 'https://sargassummiami.com/es/hoteles/', xDefault: false },
  ]);
assert.ok(esSec.includes('hreflang="x-default" href="https://sargassummiami.com/resorts/"'), 'x-default = primaire EN');
assert.ok(esSec.includes('<link rel="canonical" href="https://sargassummiami.com/es/hoteles/">'), 'canonical /es/');

// ── 5. Sans alternates (mono-langue) : self + x-default, jamais 0 hreflang ─
const mono = buildResortDirectory(region, resorts, beaches, data, 'en', { resortsDir: 'resorts' },
  'December 21, 2026', 'sargassummiami.com', '', now);
assert.ok(mono.includes('<link rel="alternate" hreflang="en" href="https://sargassummiami.com/resorts/" />'), 'self hreflang');
assert.ok(mono.includes('hreflang="x-default" href="https://sargassummiami.com/resorts/"'), 'x-default self');
assert.ok(mono.includes('<meta property="og:locale" content="en_US">'), 'og:locale en_US');

console.log('OK Test 1: hreflang réciproque ES primaire + canonical inchangé');
console.log('OK Test 2: OG/Twitter complets');
console.log('OK Test 3: JSON-LD CollectionPage/ItemList + Breadcrumb, aucun prix/avis inventé');
console.log('OK Test 4: ES secondaire, x-default = EN primaire');
console.log('OK Test 5: mono-langue self + x-default');
