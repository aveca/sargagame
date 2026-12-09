#!/usr/bin/env node
/**
 * Régression SEO — pages légales MQ/GP : sitemap et canonicals en .html.
 * Constat live 2026-12-08 (seo-sitemap-check.cjs) : les sitemaps MQ/GP listent
 * /mentions-legales, /cgv, /remboursement sans .html → 404 pour cgv et
 * remboursement (aucune règle .htaccess), 301 pour mentions-legales /
 * confidentialite. Correctif : entrées sitemap + canonicals en .html (fichiers
 * réels sur disque, servis 200), overlay GP inchangé.
 *
 * Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const SLUGS = ['mentions-legales', 'confidentialite', 'cgv', 'remboursement']

let failures = 0
function assert(cond, msg) {
  if (cond) { console.log(`  ✓ ${msg}`) } else { failures++; console.error(`  ✗ ${msg}`) }
}

console.log('1) Canonicals des 4 pages légales statiques (forme .html, template MQ)')
for (const slug of SLUGS) {
  const p = path.join(ROOT, 'public', `${slug}.html`)
  assert(fs.existsSync(p), `${slug}.html présent dans public/`)
  if (!fs.existsSync(p)) continue
  const html = fs.readFileSync(p, 'utf-8')
  const m = html.match(/<link rel="canonical" href="([^"]+)" \/>/)
  assert(!!m, `${slug} : canonical présent`)
  if (m) {
    assert(m[1] === `https://sargasses-martinique.com/${slug}.html`,
      `${slug} : canonical en .html template MQ (vu : ${m[1]})`)
    assert(m[1].endsWith('.html'), `${slug} : canonical en .html (pas de hop inutile)`)
  }
}

console.log('2) Bloc sitemap MQ/GP de vite.config.js (entrées .html légales)')
{
  const vc = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf-8')
  for (const slug of SLUGS) {
    assert(vc.includes(`/${slug}.html</loc>`), `sitemap : entrée /${slug}.html présente`)
    assert(vc.includes(`/\${d}/${slug}.html</loc>`) || vc.includes(`\${d}/${slug}.html</loc>`),
      `sitemap : entrée /${slug}.html présente`)
  }
}

console.log('3) Cohérence sitemap ↔ canonical (même chemin, pas de contradiction)')
for (const slug of SLUGS) {
  const html = fs.readFileSync(path.join(ROOT, 'public', `${slug}.html`), 'utf-8')
  const canonPath = (html.match(/<link rel="canonical" href="https:\/\/[^/]+([^"]+)" \/>/) || [])[1]
  assert(canonPath === `/${slug}.html`, `${slug} : chemin canonical == chemin sitemap (/${slug}.html)`)
}

console.log(failures ? `\n${failures} échec(s)` : '\nOK — canonicals et sitemap légaux cohérents (.html)')
process.exit(failures ? 1 : 0)
