#!/usr/bin/env node
/**
 * Régression SEO — hreflang des sous-pages FR MQ/GP vers des pages EN/ES
 * RÉELLEMENT émises.
 *
 * Défaut constaté (audit 2026-12-10) : `pages[]` déclarait `enPath`/`esPath`
 * (ex. sargasses-aujourdhui → en/sargassum-today, es/sargazo-hoy) alors que les
 * listes `enPages`/`esPages` ne généraient jamais ces pages. Le build écrivait
 * donc sur MQ ET GP des <link rel="alternate" hreflang="en|es"> vers des URL
 * 404 (vérifié en live : /en/sargassum-today/ -> 404). Un hreflang qui pointe
 * vers un 404 est ignoré par Google et gaspille du crawl.
 *
 * Garde : toute valeur non nulle de enPath/esPath dans pages[] DOIT exister
 * dans enPages/esPages. Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf-8')

function block(start, end) {
  const a = src.indexOf(start)
  const b = src.indexOf(end)
  if (a === -1 || b === -1 || b <= a) throw new Error(`bloc introuvable : ${start} .. ${end}`)
  return src.slice(a, b)
}

const pagesBlock = block('const pages = [', '// Pages communes FR générées')
const enPagesBlock = block('const enPages = [', 'for (const ep of enPages)')
const esPagesBlock = block('const esPages = [', 'for (const ep of esPages)')

const declared = (re) => [...pagesBlock.matchAll(re)].map((m) => m[1])
const emitted = (b) => new Set([...b.matchAll(/path: '([^']+)'/g)].map((m) => m[1]))

const cases = [
  { lang: 'en', declared: declared(/enPath: '([^']+)'/g), emitted: emitted(enPagesBlock) },
  { lang: 'es', declared: declared(/esPath: '([^']+)'/g), emitted: emitted(esPagesBlock) },
]

let failures = 0
for (const c of cases) {
  console.log(`${c.lang} : ${c.declared.length} alternates déclarés, ${c.emitted.size} pages émises`)
  for (const p of c.declared) {
    const ok = c.emitted.has(p)
    if (ok) console.log(`  ✓ ${p}`)
    else { failures++; console.error(`  ✗ ${p} déclaré en hreflang mais jamais généré (404)`) }
  }
}

console.log(failures
  ? `\n${failures} hreflang sans page cible`
  : '\nOK — tous les hreflang en/es pointent vers des pages générées')
process.exit(failures ? 1 : 0)
