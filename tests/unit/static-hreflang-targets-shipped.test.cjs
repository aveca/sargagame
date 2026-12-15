#!/usr/bin/env node
/**
 * Régression P1 (SARG-LOOP-SEO-20261216-01) : aucun hreflang alternate mort
 * dans les pages statiques livrées.
 *
 * Mesuré 2026-12-15 sur dist/ (MQ) : /about/ déclarait
 *   <link rel="alternate" hreflang="es" href="https://sargasses-martinique.com/sobre/" />
 * alors qu'AUCUNE page /sobre/ n'est générée nulle part → alternate morte
 * (pire que pas de hreflang : Google la signale et l'ignore). Même page
 * livrée à toutes les régions via prepare-ftp.
 *
 * Le test reconstruit l'ensemble des routes réellement livrées :
 *   - toutes les pages statiques de public/ (+ index.html racine),
 *   - les routes générées au build, via la source unique
 *     GENERIC_INTL_PATHS (scripts/lib/generic-intl-pages.cjs) + une
 *     allowlist explicite et commentée.
 * Toute cible hreflang hors de cet ensemble = échec.
 *
 * Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')

const { GENERIC_INTL_PATHS } = require('../../scripts/lib/generic-intl-pages.cjs')

const ROOT = path.resolve(__dirname, '../..')

let failures = 0
function assert(cond, msg) {
  if (cond) console.log('  ok   ' + msg)
  else { failures++; console.error('  FAIL ' + msg) }
}

function walkHtml(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkHtml(full, out)
    else if (/\.html?$/i.test(entry.name)) out.push(full)
  }
  return out
}

// Routes statiques réellement servies (extensionless inclus : .htaccess sert
// /confidentialite pour confidentialite.html).
const shipped = new Set(['/'])
for (const file of walkHtml(path.join(ROOT, 'public'))) {
  const rel = path.relative(path.join(ROOT, 'public'), file).split(path.sep).join('/')
  if (rel === 'index.html') shipped.add('/')
  else if (rel.endsWith('/index.html')) shipped.add('/' + rel.slice(0, -'index.html'.length))
  else {
    shipped.add('/' + rel)
    if (rel.endsWith('.html')) shipped.add('/' + rel.slice(0, -'.html'.length))
  }
}

// Routes générées au build (pas de fichier dans public/). Source unique pour
// les pages intl génériques ; les cas hors Set sont listés ici explicitement.
const generated = new Set([...GENERIC_INTL_PATHS].map(p => '/' + p + '/'))
generated.add('/en/sargassum-map/') // hub EN généré par vite.config.js (hors GENERIC_INTL_PATHS, cf. commentaire du module)
generated.add('/es/') // home ES générée (public/en/ existe en statique, public/es/ non)

const norm = p => (p !== '/' ? p.replace(/\/+$/, '') : '/')
const served = new Set([...shipped, ...generated].map(norm))
const shippedNorm = new Set([...shipped].map(norm))

const pages = [path.join(ROOT, 'index.html'), ...walkHtml(path.join(ROOT, 'public'))]
const violations = []
let checked = 0
for (const file of pages) {
  const html = fs.readFileSync(file, 'utf8')
  for (const m of html.matchAll(/<link[^>]+hreflang="([^"]+)"[^>]+href="([^"]+)"/g)) {
    const lang = m[1]
    let pathname
    try { pathname = new URL(m[2]).pathname } catch { violations.push(`${path.relative(ROOT, file)} -> ${lang} ${m[2]} (URL invalide)`); continue }
    checked++
    if (!served.has(norm(pathname))) {
      violations.push(`${path.relative(ROOT, file)} -> hreflang="${lang}" ${pathname} (cible jamais livrée)`)
    }
  }
}

console.log(`hreflang vérifiés : ${checked} sur ${pages.length} page(s) source`)
assert(checked > 0, 'au moins un hreflang a été inspecté (le test voit bien les alternates)')
assert(violations.length === 0, `aucun hreflang mort (vu : ${violations.length}${violations.length ? '\n         ' + violations.join('\n         ') : ''})`)

// Garde-fou du garde-fou : /sobre/ n'est livré nulle part (la ligne retirée de
// /about/ ne doit pas être réintroduite sous un autre nom).
assert(!shippedNorm.has('/sobre'), '/sobre/ n\'est pas une page livrée (alternate es de /about/ retirée à raison)')

if (failures) {
  console.error(`\n${failures} assertion(s) en échec`)
  process.exit(1)
}
console.log('\nOK — tous les hreflang pointent vers des pages livrées ou générées')
