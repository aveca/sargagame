#!/usr/bin/env node
/**
 * Régression P1 (SARG-LOOP-SEO-20261216-01) : toute URL annoncée au sitemap
 * régional doit avoir AU MOINS un lien entrant dans le HTML généré.
 *
 * Mesuré 2026-12-15 sur les 5 régions servies par region-seo-pages.cjs :
 * /offres/ figurait dans chaque sitemap régional mais AUCUNE page générée ne
 * la liait → orpheline interne, découvrable seulement par le sitemap. Le lien
 * est désormais posé depuis les hubs de la langue primaire (même règle que
 * /premium/ : page racine seulement, pas de /<lang>/offres/).
 *
 * Le VRAI générateur est appelé région par région puis le HTML écrit est
 * analysé (graphe de liens réel + sitemap réel) : si le lien disparaît, ce
 * test échoue. Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { generateRegionSeoPages } = require('../../scripts/lib/region-seo-pages.cjs')

const ROOT = path.resolve(__dirname, '../..')
const NOW = Date.parse('2026-12-15T12:00:00Z')
const REGIONS = ['florida', 'puntacana', 'rivieramaya', 'tulum', 'barbados']

let failures = 0
function assert(cond, msg) {
  if (cond) console.log('  ok   ' + msg)
  else { failures++; console.error('  FAIL ' + msg) }
}

function loadRegion(id) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))
}

function fixture(region) {
  return {
    source: 'erddap-live',
    erddapTimestamp: new Date(NOW).toISOString(),
    updatedAt: new Date(NOW).toISOString(),
    levels: region.beaches.map(beach => ({
      id: beach.id, status: 'clean', score: 80, afai: 0.01, confidence: 90,
    })),
    weekly: {},
  }
}

function walkHtml(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkHtml(full))
    else if (entry.name.endsWith('.html')) out.push(full)
  }
  return out
}

function fileToUrl(file, dir) {
  let rel = path.relative(dir, file).split(path.sep).join('/')
  if (rel === 'index.html') return '/'
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length)
  return '/' + rel
}

for (const id of REGIONS) {
  const region = loadRegion(id)
  console.log(`\n${id} (${region.domain})`)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-seo-inbound-'))
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(dir, 'index.html'))
  try {
    generateRegionSeoPages(region, dir, { data: fixture(region), now: NOW, trackRecord: null })

    // Graphe réel d'entrants sur le HTML écrit.
    const incoming = new Map()
    for (const file of walkHtml(dir)) {
      const from = fileToUrl(file, dir)
      const html = fs.readFileSync(file, 'utf8')
      for (const m of html.matchAll(/href\s*=\s*["']([^"'#]+)/gi)) {
        const href = m[1].trim().split('?')[0]
        if (/^(mailto|tel|javascript):/i.test(href)) continue
        let target
        if (/^https?:\/\//i.test(href)) {
          let u
          try { u = new URL(href) } catch { continue }
          if (u.hostname !== region.domain) continue
          target = u.pathname
        } else if (href.startsWith('/')) {
          target = href
        } else {
          continue
        }
        target = target.replace(/\/+/g, '/')
        if (target === from) continue
        if (!incoming.has(target)) incoming.set(target, new Set())
        incoming.get(target).add(from)
      }
    }

    const sitemap = fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8')
    const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace(/^https?:\/\/[^/]+/, ''))
    const orphans = urls.filter(u => !incoming.has(u) || incoming.get(u).size === 0)
    assert(orphans.length === 0, `${urls.length} URLs sitemap, 0 sans lien entrant (vu : ${orphans.length}${orphans.length ? ' → ' + orphans.join(', ') : ''})`)
    assert(urls.includes('/offres/'), '/offres/ est bien annoncée au sitemap')
    assert(((incoming.get('/offres/') || new Set()).size) > 0, '/offres/ reçoit au moins un lien entrant')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

if (failures) {
  console.error(`\n${failures} assertion(s) en échec`)
  process.exit(1)
}
console.log('\nOK — chaque URL du sitemap régional est liée depuis le HTML généré')
