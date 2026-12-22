#!/usr/bin/env node
'use strict'

/**
 * reliability-page-head-complet.test.cjs — head SEO complet des pages fiabilité.
 *
 * DÉFAUT MESURÉ (2026-12-21, HTML statique live, 10/10 instances :
 * MQ/GP /fiabilite/, PC/MIA/CUN/TUL /reliability/ + /fiabilidad/) :
 * og:image absent, og:locale absent, twitter:* absent partout ;
 * hreflang absent sur les 2 pages FR (3 sur les EN/ES bilingues).
 * Les accueils des 6 domaines portent og:image 1200x630 + twitter complet :
 * la page de confiance partagée sans image ni carte Twitter casse le partage.
 *
 * Correctif : og:locale (LOCALES), og:image /og-image.png du domaine +
 * dimensions + alt, twitter card/title/description/image, et hreflang
 * auto-référent + x-default quand il n'y a pas de sœur de langue (MQ/GP).
 * Aucun prix, checkout, contenu ni chiffre touché.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'scripts', 'lib', 'reliability-page.cjs'), 'utf8');

// ── 1. OG complet : locale, image du domaine, dimensions, alt ───────────────
assert.ok(/const ogLocale = \(LOCALES\[lang\] \|\| 'fr-FR'\)\.replace\('-', '_'\)/.test(src),
  'og:locale doit dériver de LOCALES[lang]');
assert.ok(/const ogImage = `https:\/\/\$\{domain\}\/og-image\.png`/.test(src),
  'og:image doit pointer /og-image.png du domaine de la page');
for (const tag of [
  '<meta property="og:locale" content="${ogLocale}"/>',
  '<meta property="og:image" content="${ogImage}"/>',
  '<meta property="og:image:width" content="1200"/>',
  '<meta property="og:image:height" content="630"/>',
  '<meta property="og:image:alt" content="${esc(title)}"/>',
]) {
  assert.ok(src.includes(tag), `balise manquante : ${tag}`);
}

// ── 2. Twitter complet, aligné sur title/desc/image ─────────────────────────
for (const tag of [
  '<meta name="twitter:card" content="summary_large_image"/>',
  '<meta name="twitter:title" content="${esc(title)}"/>',
  '<meta name="twitter:description" content="${esc(desc)}"/>',
  '<meta name="twitter:image" content="${ogImage}"/>',
]) {
  assert.ok(src.includes(tag), `balise manquante : ${tag}`);
}

// ── 3. hreflang : sœurs bilingues inchangées + auto-référent FR ─────────────
assert.ok(/alternates\.map\(a => `<link rel="alternate" hreflang="\$\{a\.lang\}" href="\$\{a\.href\}"\/>`\)/.test(src),
  'les hreflang des régions bilingues doivent rester émis');
assert.ok(src.includes('<link rel="alternate" hreflang="${lang}" href="${canonical}"/>'),
  'sans sœur de langue (MQ/GP), hreflang auto-référent requis');
assert.ok((src.match(/hreflang="x-default"/g) || []).length >= 2,
  'x-default requis dans les deux branches (bilingue et FR)');

console.log('OK Test 1: og:locale + og:image 1200x630 + alt émis');
console.log('OK Test 2: twitter card/title/description/image émis');
console.log('OK Test 3: hreflang bilingue conservé + auto-référent FR');
