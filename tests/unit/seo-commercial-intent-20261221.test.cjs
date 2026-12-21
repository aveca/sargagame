#!/usr/bin/env node
'use strict';
/**
 * Garde SEO commercial à intent d'achat (2026-12-21).
 * Baseline live mesurée ce jour : /comparatif/ = 404 sur les 6 domaines ;
 * les 32 pages communes générées (MQ+GP) n'avaient AUCUN lien /offres/ ni
 * /premium/ et un titre sans l'intention « aujourd'hui ».
 * Ce test verrouille : page comparatif honnête 6 domaines (sources datées,
 * aucun fait concurrent inventé, aucune fausse note), maillage commercial
 * des communes, sitemaps. Prix = catalogue existant, inchangés.
 */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');

const { buildComparatifPage, COMPARATIF_SLUG } = require('../../scripts/lib/comparatif-page.cjs');
const { communeSeoList, communeNoscripts } = require('../../scripts/lib/commune-seo-pages.cjs');

const REGIONS = [
  { id: 'mq', name: 'Martinique', domain: 'sargasses-martinique.com', currency: 'EUR' },
  { id: 'gp', name: 'Guadeloupe', domain: 'sargasses-guadeloupe.com', currency: 'EUR' },
  { id: 'puntacana', name: 'Punta Cana', domain: 'sargassumpuntacana.com', currency: 'USD' },
  { id: 'florida', name: 'Florida', domain: 'sargassummiami.com', currency: 'USD' },
  { id: 'rivieramaya', name: 'Riviera Maya', domain: 'sargassumcancun.com', currency: 'USD' },
  { id: 'tulum', name: 'Tulum', domain: 'sargazotulum.com', currency: 'USD' },
];

assert.deepEqual(COMPARATIF_SLUG, { fr: 'comparatif', en: 'comparison', es: 'comparativa' });

for (const region of REGIONS) {
  const html = buildComparatifPage(region, '2026-12-20T12:00:00Z');
  const slug = region.id === 'mq' || region.id === 'gp' ? 'comparatif'
    : region.id === 'rivieramaya' || region.id === 'tulum' ? 'comparativa' : 'comparison';
  assert.match(html, new RegExp(`<link rel="canonical" href="https://${region.domain.replace(/\./g, '\\.')}/${slug}/">`), region.id + ' canonical');
  // Cluster hreflang réciproque complet (6 domaines + x-default), identique partout.
  for (const other of REGIONS) {
    const oslug = other.id === 'mq' || other.id === 'gp' ? 'comparatif'
      : other.id === 'rivieramaya' || other.id === 'tulum' ? 'comparativa' : 'comparison';
    assert.ok(html.includes(`https://${other.domain}/${oslug}/`), region.id + ' hreflang vers ' + other.id);
  }
  assert.match(html, /hreflang="x-default"/, region.id + ' x-default');
  // Concurrents réels nommés + sources datées, aucun prix concurrent inventé.
  for (const name of ['Météo-France', 'USF', 'SargaMap', 'SargassumControl', 'HowIsTheSargassum']) {
    assert.ok(html.includes(name), region.id + ' cite ' + name);
  }
  assert.match(html, /2026-12-21|21 décembre 2026|December 21, 2026|21 de diciembre de 2026/, region.id + ' sources datées');
  // Honnêteté : jamais de fausse note/avis, jamais « temps réel » pour nous.
  assert.doesNotMatch(html, /aggregateRating|"review"|ratingValue/i, region.id + ' aucune fausse note schema');
  assert.doesNotMatch(html, /temps réel|real-time|tiempo real/i, region.id + ' aucun faux temps réel');
  assert.match(html, /36\s?h|36 hours|36 horas/, region.id + ' suspension verdict ≥36 h énoncée');
  // Maillage commercial + prix catalogue inchangés.
  assert.match(html, /href="\/offres\/"/, region.id + ' lien offres');
  assert.match(html, /href="\/premium\/"/, region.id + ' lien premium');
  assert.match(html, /href="\/pro\/"/, region.id + ' lien pro');
  const price = region.currency === 'USD' ? '$8.99' : '7,99 €';
  assert.ok(html.includes(price), region.id + ' prix pass inchangé ' + price);
  // Schema honnête présent (FAQ/Breadcrumb), title borné SERP.
  assert.match(html, /FAQPage/, region.id + ' schema FAQ');
  const title = html.match(/<title>([^<]+)<\/title>/)[1];
  assert.ok(title.length <= 62, region.id + ' title ≤62 : ' + title.length + ' ' + title);
}

// Communes : intention « aujourd'hui » + maillage commercial sur les 32 pages.
const pages = communeSeoList();
assert.equal(pages.length, 32, '32 communes générées');
const noscripts = communeNoscripts();
for (const p of pages) {
  assert.match(p.title, /aujourd'hui/i, p.path + ' title intent aujourd’hui');
  assert.ok(p.title.length <= 72, p.path + ' title borné : ' + p.title);
  assert.ok(p.desc.length <= 158, p.path + ' desc ≤158');
  assert.ok(p.desc.includes('7,99 €'), p.path + ' desc prix dès');
  const html = noscripts[p.path];
  assert.match(html, /href="\/offres\/"/, p.path + ' lien offres');
  assert.match(html, /href="\/premium\/"/, p.path + ' lien premium');
  assert.match(html, /href="\/comparatif\/"/, p.path + ' lien comparatif');
  assert.ok(html.includes('7,99 €'), p.path + ' prix pass');
}

// Câblage build + sitemaps (source, pas seulement la lib).
const writeCommercial = fs.readFileSync(path.join(ROOT, 'scripts/lib/write-commercial-pages.cjs'), 'utf8');
assert.match(writeCommercial, /comparatif-page/, 'writeCommercialPages écrit la page comparatif');
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');
assert.match(vite, /\/comparatif\//, 'sitemap MQ/GP annonce /comparatif/');
const regionSeo = fs.readFileSync(path.join(ROOT, 'scripts/lib/region-seo-pages.cjs'), 'utf8');
assert.match(regionSeo, /comparatif|comparison|comparativa/, 'sitemap régional annonce la page comparatif');

console.log('SEO_COMMERCIAL_INTENT_20261221 PASS (comparatif 6 domaines + 32 communes)');
