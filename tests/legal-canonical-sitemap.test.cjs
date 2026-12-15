#!/usr/bin/env node
/**
 * Régression SEO — pages légales MQ/GP : sitemap et canonicals en extensionless.
 * Constat live 2026-12-09 (curl) : Cloudflare Pages sert les 4 pages légales en
 * extensionless directement (HTTP 200, pas de redirection) et redirige (307)
 * les URLs .html vers l'extensionless. Le sitemap et les canonicals doivent
 * donc déclarer la forme extensionless (la forme servie en 200,
 * auto-référente), pas le .html qui redirige. Les liens internes du footer
 * légal sont aussi alignés en extensionless pour éviter tout saut de redirection.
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

console.log('1) Canonicals des 4 pages légales statiques (forme extensionless, template MQ)')
for (const slug of SLUGS) {
  const p = path.join(ROOT, 'public', `${slug}.html`)
  assert(fs.existsSync(p), `${slug}.html présent dans public/`)
  if (!fs.existsSync(p)) continue
  const html = fs.readFileSync(p, 'utf-8')
  const m = html.match(/<link rel="canonical" href="([^"]+)" \/>/)
  assert(!!m, `${slug} : canonical présent`)
  if (m) {
    assert(m[1] === `https://sargasses-martinique.com/${slug}`,
      `${slug} : canonical en extensionless template MQ (vu : ${m[1]})`)
    assert(!m[1].endsWith('.html'), `${slug} : canonical sans .html (pas de hop inutile)`)
  }
}

console.log('2) Bloc sitemap MQ/GP de vite.config.js (entrées extensionless légales)')
{
  const vc = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf-8')
  for (const slug of SLUGS) {
    assert(vc.includes(`/${slug}</loc>`), `sitemap : entrée /${slug} présente`)
    assert(vc.includes(`/\${d}/${slug}</loc>`) || vc.includes(`\${d}/${slug}</loc>`),
      `sitemap : entrée /${slug} présente`)
  }
}

console.log('3) Cohérence sitemap ↔ canonical (même chemin, pas de contradiction)')
for (const slug of SLUGS) {
  const html = fs.readFileSync(path.join(ROOT, 'public', `${slug}.html`), 'utf-8')
  const canonPath = (html.match(/<link rel="canonical" href="https:\/\/[^/]+([^"]+)" \/>/) || [])[1]
  assert(canonPath === `/${slug}`, `${slug} : chemin canonical == chemin sitemap (/${slug})`)
}

console.log(failures ? `\n${failures} échec(s)` : '\nOK — canonicals et sitemap légaux cohérents (extensionless)')
process.exit(failures ? 1 : 0)
