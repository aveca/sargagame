#!/usr/bin/env node
// Non-régression : le sitemap d'un domaine ne doit pas annoncer une URL dont le
// canonical livré pointe vers un AUTRE domaine (sitemap ≠ canonical). Défaut
// mesuré en prod 2026-12-10 sur sargasses-guadeloupe.com : 10 URLs EN/ES
// (6 EN + 4 ES, = GENERIC_INTL) listées dans sitemap.xml alors que leur
// canonical est sargasses-martinique.com (consolidation dédup de prepare-ftp).
'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const {
  GENERIC_INTL_PATHS,
  isGenericIntlPage,
  filterForeignCanonicalEntries,
} = require(path.join(ROOT, 'scripts/lib/generic-intl-pages.cjs'))

let passed = 0
function check(name, condition) {
  assert.ok(condition, name)
  passed++
  console.log('  ✓ ' + name)
}

// Sitemap GP réaliste : les 10 génériques + des contrôles qui DOIVENT rester
// (racines EN/ES self-canonical GP, en/sargassum-map sorti de GENERIC_INTL en
// P0.7, pages île-spécifiques GP, page FR).
const genericEntries = [...GENERIC_INTL_PATHS].map(p =>
  `  <url><loc>https://sargasses-guadeloupe.com/${p}/</loc><lastmod>2026-12-10</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>\n`)
const keepEntries = [
  '  <url><loc>https://sargasses-guadeloupe.com/</loc><lastmod>2026-12-10</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>\n',
  '  <url><loc>https://sargasses-guadeloupe.com/en/</loc><lastmod>2026-12-10</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>\n',
  '  <url><loc>https://sargasses-guadeloupe.com/en/sargassum-map/</loc><lastmod>2026-12-10</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>\n',
  '  <url><loc>https://sargasses-guadeloupe.com/es/</loc><lastmod>2026-12-10</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>\n',
  '  <url><loc>https://sargasses-guadeloupe.com/en/best-beaches-guadeloupe/</loc><lastmod>2026-12-10</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>\n',
  '  <url><loc>https://sargasses-guadeloupe.com/bulletin-sargasses-guadeloupe/</loc><lastmod>2026-12-10</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>\n',
]
const gpSitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  keepEntries.join('') + genericEntries.join('') + '</urlset>\n'

const filtered = filterForeignCanonicalEntries(gpSitemap, 'gp')

// 1. Chaque page consolidée vers MQ disparaît du sitemap GP.
for (const p of GENERIC_INTL_PATHS) {
  check(`GP sitemap sans /${p}/ (canonical MQ)`, !filtered.includes(`https://sargasses-guadeloupe.com/${p}/`))
}
// 2. Les contrôles restent intacts (pas de sur-filtrage).
for (const entry of keepEntries) {
  const loc = entry.match(/<loc>([^<]+)<\/loc>/)[1]
  check(`GP sitemap conserve ${loc}`, filtered.includes(`<loc>${loc}</loc>`))
}
// 3. Le sitemap MQ n'est pas touché : les mêmes pages y sont légitimes (canonical MQ).
const mqSitemap = gpSitemap.replace(/sargasses-guadeloupe\.com/g, 'sargasses-martinique.com')
check('MQ sitemap inchangé (toutes les URLs conservées)',
  filterForeignCanonicalEntries(mqSitemap, 'mq').match(/<loc>/g).length === (mqSitemap.match(/<loc>/g) || []).length)
// 4. Décision P0.7 verrouillée : en/sargassum-map reste self-canonical GP.
check('en/sargassum-map hors GENERIC_INTL (P0.7)', !isGenericIntlPage('/en/sargassum-map/'))
check('normalisation chemin/URL', isGenericIntlPage('https://sargasses-martinique.com/es/mapa-sargazo/'))
// 5. Anti-dérive : source UNIQUE du Set, consommée par prepare-ftp ET par le sitemap.
const prepareSrc = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf8')
const viteSrc = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
check('prepare-ftp lit le Set partagé (pas de copie locale)',
  prepareSrc.includes("require('./lib/generic-intl-pages.cjs')") && !prepareSrc.includes("new Set([\n    'en/best-beaches-no-sargassum'"))
check('vite.config.js filtre le sitemap GP via le Set partagé',
  viteSrc.includes('filterForeignCanonicalEntries') && viteSrc.includes("generic-intl-pages.cjs"))

// 6. Si un build existe localement : le vrai sitemap GP ne contient aucune URL consolidée.
const distSitemap = path.join(ROOT, 'dist/sitemap-guadeloupe.xml')
if (fs.existsSync(distSitemap)) {
  const real = fs.readFileSync(distSitemap, 'utf8')
  for (const p of GENERIC_INTL_PATHS) {
    check(`dist/sitemap-guadeloupe.xml sans /${p}/`, !real.includes(`https://sargasses-guadeloupe.com/${p}/`))
  }
} else {
  console.log('  ⚠ dist/sitemap-guadeloupe.xml absent (pas de build local) — vérification dist sautée')
}

console.log(`\nSITEMAP-GP-CANONICAL PASS (${passed} assertions)\n`)
