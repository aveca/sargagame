#!/usr/bin/env node
'use strict'
// Garde de non-régression — liens internes de la page légale FR /confidentialite/.
//
// Défaut mesuré (scripts/automation/data/broken-links.json, 2026-12-08) : 11 des
// 20 liens internes cassés du domaine MQ venaient de cette SEULE page
// (/cookies/ ×4, /privacy/ ×2, /cgu/ ×2, /terms/). Re-vérifié le 2026-12-11 sur
// le build MQ complet (557 pages HTML) : ces 4 hrefs uniques étaient les SEULS
// liens internes cassés du build. Cause : liens vers des pages qui n'ont jamais
// existé (/cookies/, /cgu/) ou qui n'existent pas sur MQ/GP (/privacy/,
// /terms/ — seul /en/privacy/ est livré).
// Sur les 4 domaines USD, prepare-ftp purgeait confidentialite.html et
// legal.css mais PAS le dossier /confidentialite/ → page non stylée + 8 liens
// 404 mesurés en prod. Les deux formes doivent partir ensemble.
//
// Mutation : remettre un des anciens hrefs, ou retirer la purge USD du dossier,
// fait échouer ce fichier.
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

// --- 1. Résolution d'un href interne contre l'ensemble déployé MQ/GP ----------
const PUBLIC = path.join(ROOT, 'public')
// Pages générées par vite au build (vite.config.js : /previsions/, /fiabilite/),
// absentes de public/ mais réellement servies (vérifiées dans dist/ le 2026-12-11).
const BUILD_GENERATED = new Set(['/previsions/', '/fiabilite/'])

function resolvesOnMqGp(href) {
  const clean = href.split('#')[0].split('?')[0]
  if (!clean || clean === '/') return true
  if (BUILD_GENERATED.has(clean)) return true
  const rel = clean.replace(/^\//, '')
  const candidates = [
    path.join(PUBLIC, rel),
    path.join(PUBLIC, rel, 'index.html'),
    path.join(PUBLIC, rel + '.html'),
    path.join(PUBLIC, rel.replace(/\/$/, '') + '.html'),
  ]
  return candidates.some((c) => fs.existsSync(c) && fs.statSync(c).isFile())
}

// --- 2. La page ne contient plus aucun lien interne mort ----------------------
const PAGE = path.join(PUBLIC, 'confidentialite', 'index.html')
const html = fs.readFileSync(PAGE, 'utf8')
const hrefs = [...new Set([...html.matchAll(/href="(\/[^"]+)"/g)].map((m) => m[1]))]
check(hrefs.length >= 5, `page lue avec ${hrefs.length} liens internes uniques`)
for (const href of hrefs) {
  check(resolvesOnMqGp(href), `${href} résout sur MQ/GP`)
}

// --- 3. Le garde n'est pas vide : les 4 cibles d'origine sont bien absentes ---
for (const dead of ['/cookies/', '/privacy/', '/cgu/', '/terms/']) {
  check(!resolvesOnMqGp(dead), `${dead} n'existe pas (ne doit jamais revenir)`)
}

// --- 4. Canonical consolidé : /confidentialite/ est un doublon de
//        /confidentialite (URL du sitemap et des liens de l'app) -------------
const canonicalOf = (src) => (src.match(/<link rel="canonical" href="([^"]+)"/) || [])[1]
const canonical = canonicalOf(html)
check(canonical === 'https://sargasses-martinique.com/confidentialite',
  `canonical du doublon consolidé (${canonical})`)
const flatHtml = fs.readFileSync(path.join(PUBLIC, 'confidentialite.html'), 'utf8')
check(canonicalOf(flatHtml) === canonical, 'les deux formes partagent le même canonical')
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
check(vite.includes('<loc>${d}/confidentialite</loc>'),
  'le sitemap publie /confidentialite (cible du canonical)')

// --- 5. Packaging USD : les deux formes de la page FR sont purgées -----------
const pf = fs.readFileSync(path.join(ROOT, 'scripts', 'prepare-ftp.cjs'), 'utf8')
const start = pf.indexOf('function prepareNewRegion')
const end = pf.indexOf('\nfunction ', start + 10)
const block = start === -1 ? '' : pf.slice(start, end === -1 ? undefined : end)
check(start !== -1, 'prepareNewRegion localisé')
check(/'confidentialite'/.test(block), "le dossier 'confidentialite' est purgé des domaines USD")
check(/'confidentialite\.html'/.test(block), "le fichier 'confidentialite.html' reste purgé des domaines USD")
check(/'legal\.css'/.test(block), "'legal.css' reste purgé des domaines USD")

console.log(failures
  ? `\n${failures} échec(s)`
  : '\nPASS: liens légaux FR cohérents (MQ/GP) et doublon USD purgé')
process.exitCode = failures ? 1 : 0
