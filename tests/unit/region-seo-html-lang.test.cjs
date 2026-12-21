#!/usr/bin/env node
/**
 * Régression SEO S8 (plan CEO 2026-12-20, défaut n°1) : le <html lang> des
 * pages SEO régionales traduites doit être la langue DE LA PAGE, pas celle
 * du template.
 *
 * Défaut mesuré 2026-12-21 sur le VRAI générateur (tpl = index buildé par
 * vite, lang + og:locale = langue primaire, vite.config.js transformIndexHtml) :
 * 227 pages secondaires sur 364 portaient le lang de la langue primaire
 * (florida /es/* lang="en" : 66, puntacana /es/* : 61, rivieramaya /en/* :
 * 67, tulum /en/* : 33 ; 0 erreur côté primaire, 759 pages au total).
 * Cause : pageShell() (scripts/lib/region-seo-pages.cjs) repart du template
 * primaire et remplace title/canonical/hreflang, mais pas <html lang> ni
 * og:locale. Seuls l'index plages et la home secondaire corrigeaient le lang
 * après coup ; hubs, pages éditoriales, fiches plages et resorts traduits
 * gardaient le mauvais signal de langue (hreflang correct, lang contradictoire).
 *
 * Garde : pour les 4 régions bilingues émises, TOUTE page générée porte le
 * lang de son préfixe d'URL (primaire à la racine, secondaire sous /<lang>/)
 * et, quand og:locale est présent, la locale de cette même langue
 * (en_US / es_MX, convention maison vite.config.js + home secondaire).
 * Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const NOW = Date.parse('2026-12-21T12:00:00Z')
const REGIONS = ['florida', 'puntacana', 'rivieramaya', 'tulum']
const LOCALE = { en: 'en_US', es: 'es_MX' }
const { generateRegionSeoPages } = require(path.join(ROOT, 'scripts/lib/region-seo-pages.cjs'))

let failures = 0
function assert (cond, msg) {
  if (cond) console.log('  ok   ' + msg)
  else { failures++; console.error('  FAIL ' + msg) }
}

function walkHtml (dir) {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...walkHtml(full))
    else if (e.name.endsWith('.html')) out.push(full)
  }
  return out
}

for (const id of REGIONS) {
  const region = JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
  const primary = region.primaryLang
  const secondary = primary === 'en' ? 'es' : 'en'
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-seo-lang-'))
  // tpl = index buildé : vite pose lang + og:locale de la langue PRIMAIRE
  // (transformIndexHtml) et retire les og:locale:alternate.
  const tpl = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
    .replace(/<html lang="[^"]*"/, `<html lang="${primary}"`)
    .replace(/(<meta property="og:locale" content=)"[^"]*"/, `$1"${LOCALE[primary]}"`)
    .replace(/<meta property="og:locale:alternate" content="[^"]*" \/>\s*/g, '')
  fs.writeFileSync(path.join(dir, 'index.html'), tpl)
  const data = {
    source: 'erddap-live',
    erddapTimestamp: new Date(NOW).toISOString(),
    updatedAt: new Date(NOW).toISOString(),
    levels: region.beaches.map(b => ({ id: b.id, status: 'clean', score: 80, afai: 0.01, confidence: 90 })),
    weekly: {},
  }
  try {
    generateRegionSeoPages(region, dir, { data, now: NOW, trackRecord: null })
    const files = walkHtml(dir)
    const wrongLang = []
    const wrongLocale = []
    let secondaryPages = 0
    for (const f of files) {
      const rel = path.relative(dir, f).split(path.sep).join('/')
      const expected = rel.startsWith(secondary + '/') ? secondary : primary
      if (expected === secondary) secondaryPages++
      const html = fs.readFileSync(f, 'utf8')
      const lang = (html.match(/<html lang="([^"]*)"/) || [])[1]
      if (lang !== expected) wrongLang.push(`${rel} lang=${lang || '(absent)'} attendu=${expected}`)
      const locale = (html.match(/<meta property="og:locale" content="([^"]*)"/) || [])[1]
      if (locale && locale !== LOCALE[expected]) wrongLocale.push(`${rel} og:locale=${locale} attendu=${LOCALE[expected]}`)
    }
    assert(secondaryPages > 0, `${id} : ${secondaryPages} pages secondaires /${secondary}/ générées (garde non vide)`)
    assert(wrongLang.length === 0, `${id} (${region.domain}) : ${files.length} pages, 0 <html lang> faux (vu : ${wrongLang.length}${wrongLang.length ? ' → ' + wrongLang.slice(0, 3).join(', ') : ''})`)
    assert(wrongLocale.length === 0, `${id} : 0 og:locale faux quand présent (vu : ${wrongLocale.length}${wrongLocale.length ? ' → ' + wrongLocale.slice(0, 3).join(', ') : ''})`)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

if (failures) { console.error(`\n${failures} échec(s)`); process.exit(1) }
console.log('\nOK — lang + og:locale alignés sur la langue de chaque page')
