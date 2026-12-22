#!/usr/bin/env node
/**
 * Maillage interne : aucune URL de sitemap sans lien entrant statique.
 *
 * Audit maillage 2026-12-14 : des dizaines d'URLs annoncées dans les sitemaps
 * n'avaient AUCUN <a href> entrant dans le HTML généré (découvrables seulement
 * par le sitemap). Ce test lit de la SORTIE générée, jamais une intention :
 *
 *   1. Données de maillage MQ/GP (scripts/lib/editorial-rail.cjs) : chaque
 *      membre d'une grappe reçoit un lien de chaque frère (jamais de soi-même) ;
 *      chaque page servie par un hub de langue est listée par ce hub.
 *      Verrou : les URLs qui étaient orphelines avant la mission restent ciblées.
 *   2. Régions USD (Punta Cana, Riviera Maya, Florida, Tulum) : exécute le
 *      générateur régional (scripts/lib/region-seo-pages.cjs) + la page santé
 *      dans un dossier temporaire (template index.html du dépôt), puis scanne
 *      le sitemap émis contre les liens entrants réels.
 *   3. MQ/GP build complet : martinique-ftp/ et guadeloupe-ftp/ quand ils
 *      existent et sont complets (prepare-ftp avant `npm test` en CI) → scan
 *      réel. Best-effort : un autre test de la suite peut supprimer ces
 *      artefacts en cours d'exécution, d'où le SKIP explicite (jamais un faux
 *      succès : le SKIP est imprimé).
 *
 * Critère : tout <loc> du sitemap du domaine DOIT avoir ≥ 1 lien entrant
 * <a href> interne dans le HTML du même site (exclut les liens vers soi-même).
 *
 * MUTATION TESTÉE (rouge attendu, vérifié le 2026-12-14) :
 *   - retirer `beaches` de hubLinks() dans region-seo-pages.cjs
 *     → /beaches/ et /es/playas/ orphelins sur les 4 régions USD ;
 *   - retirer `bulletin-sargasses-martinique` de la grappe « Quotidien » MQ
 *     (editorial-rail.cjs) → échec du verrou REQUIRED_TARGETS.
 */
'use strict'
const { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdtempSync, rmSync, mkdirSync, copyFileSync } = require('fs')
const { resolve, relative, sep, posix, join } = require('path')
const os = require('os')

const ROOT = resolve(__dirname, '..', '..')
let failures = 0
const fail = msg => { failures++; console.error(`  ✗ ${msg}`) }
const ok = msg => console.log(`  ✓ ${msg}`)

// ── Scanner : même sémantique que scripts/automation/seo-link-graph.cjs, mais
//    restreinte aux VRAIS liens ancrés (<a href>) : un <link rel=canonical> ou
//    hreflang n'est pas un lien de maillage cliquable. ──
const SKIP_DIRS = new Set(['assets', 'icons', 'images', 'data', 'api', 'fonts', 'videos'])
const ASSET_EXT_RE = /\.(js|mjs|css|png|jpe?g|gif|svg|ico|webp|avif|json|xml|txt|pdf|woff2?|ttf|map|mp4|webm)$/i

function walkHtml(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue
    const full = resolve(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) out.push(...walkHtml(full))
    else if (entry.endsWith('.html')) out.push(full)
  }
  return out
}
function fileToUrlPath(file, ftpRoot) {
  const rel = relative(ftpRoot, file).split(sep).join('/')
  if (rel === 'index.html') return '/'
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length)
  return '/' + rel
}
function extractAnchors(html) {
  const links = new Set()
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"'#]+)/gi)) {
    let href = m[1].trim()
    if (!href) continue
    if (href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) continue
    href = href.split('?')[0]
    if (ASSET_EXT_RE.test(href)) continue
    links.add(href)
  }
  return links
}
function resolveInternal(href, fromUrl, domain) {
  if (/^https?:\/\//i.test(href)) {
    try {
      const u = new URL(href)
      if (u.hostname !== domain) return null
      return u.pathname || '/'
    } catch { return null }
  }
  if (href.startsWith('#')) return null
  if (href.startsWith('/')) return href
  const fromDir = fromUrl.endsWith('/') ? fromUrl : fromUrl.replace(/[^/]*$/, '')
  return posix.normalize(fromDir + href)
}
const normalizePath = p => {
  if (!p) return '/'
  let n = p.replace(/\/+/g, '/')
  if (!n.startsWith('/')) n = '/' + n
  return n
}

/** Retourne { sitemap, orphans, pages } pour un site déjà construit. */
function scanSite(ftpRoot, domain) {
  const incoming = new Map()
  const allPages = new Set()
  for (const file of walkHtml(ftpRoot)) {
    const fromUrl = normalizePath(fileToUrlPath(file, ftpRoot))
    allPages.add(fromUrl)
    const html = readFileSync(file, 'utf-8')
    for (const href of extractAnchors(html)) {
      const target = resolveInternal(href, fromUrl, domain)
      if (!target) continue
      const norm = normalizePath(target)
      if (norm === fromUrl) continue
      if (!incoming.has(norm)) incoming.set(norm, new Set())
      incoming.get(norm).add(fromUrl)
    }
  }
  const smPath = resolve(ftpRoot, 'sitemap.xml')
  const sitemap = existsSync(smPath) ? readFileSync(smPath, 'utf-8') : ''
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim())
    .filter(u => u.startsWith(`https://${domain}`))
    .map(u => normalizePath(new URL(u).pathname))
    // Une URL de sitemap dont la page n'existe pas dans CETTE sortie est du
    // ressort du garde sitemap du build (ex. /offres/ est écrit par
    // writeCommercialPages dans le vrai build, pas par ce générateur).
    .filter(u => allPages.has(u))
  const orphans = locs.filter(u => !(incoming.get(u)?.size))
  return { sitemap: locs.length, orphans, pages: allPages.size }
}

function assertNoOrphans(label, ftpRoot, domain, minSitemap) {
  const { sitemap, orphans, pages } = scanSite(ftpRoot, domain)
  if (sitemap < minSitemap) return fail(`${label}: sitemap=${sitemap} URLs (< ${minSitemap}) — sitemap absent/incomplet, test non concluant`)
  if (orphans.length) return fail(`${label}: ${orphans.length} URL(s) de sitemap sans lien entrant : ${orphans.join(', ')}`)
  ok(`${label}: ${sitemap} URLs de sitemap, toutes avec ≥ 1 lien entrant (${pages} pages scannées)`)
}

// ── 1. Données de maillage MQ/GP (pur, sans artefact) ──
console.log('Maillage statique MQ/GP :')
{
  const { EDITORIAL_RAIL, LANGUAGE_HUB_NAV, railFor, languageHubNav } = require(resolve(ROOT, 'scripts/lib/editorial-rail.cjs'))
  // URLs qui n'avaient AUCUN lien entrant avant la mission : elles doivent
  // rester ciblées (retirer un membre → rouge).
  const REQUIRED_RAIL = {
    mq: ['bulletin-sargasses-martinique', 'conditions', 'que-faire-sargasses-martinique', 'en/what-to-do-sargassum-martinique', 'sargasses-pour-hotels', 'investigacion'],
    gp: ['bulletin-sargasses-guadeloupe', 'conditions', 'que-faire-sargasses-guadeloupe', 'en/what-to-do-sargassum-guadeloupe', 'algues-guadeloupe', 'sargasses-bouillante', 'sargasses-les-saintes', 'sargasses-marie-galante', 'sargasses-pour-hotels', 'investigacion'],
  }
  const REQUIRED_HUB = {
    en: ['en/best-beaches-no-sargassum', 'en/sargassum-season', 'en/satellite-sargassum-detection', 'en/sargassum-health'],
    es: ['es/mapa-sargazo', 'es/mejores-playas-sin-sargazo', 'es/temporada-sargazo', 'es/alertas-sargazo'],
  }
  for (const island of ['mq', 'gp']) {
    for (const [heading, paths] of EDITORIAL_RAIL[island]) {
      if (paths.length < 2) { fail(`${island}/${heading}: grappe à ${paths.length} membre(s) → aucun lien entrant`); continue }
      for (const p of paths) {
        const rail = railFor(island, p)
        for (const sib of paths.filter(x => x !== p)) {
          if (!rail.includes(`href="/${sib}/"`)) fail(`${island}: ${p} ne lie pas son frère ${sib}`)
        }
        if (rail.includes(`href="/${p}/"`)) fail(`${island}: ${p} se lie lui-même`)
      }
    }
    for (const target of REQUIRED_RAIL[island]) {
      if (!EDITORIAL_RAIL[island].some(([, paths]) => paths.includes(target))) {
        fail(`${island}: ${target} n'a plus aucun lien entrant dans le rail`)
      }
    }
    ok(`${island}: ${EDITORIAL_RAIL[island].length} grappes, ${REQUIRED_RAIL[island].length} cibles verrouillées toutes ciblées`)
  }
  for (const hubKey of ['en', 'es']) {
    const nav = languageHubNav(hubKey, null)
    for (const target of REQUIRED_HUB[hubKey]) {
      if (!nav.includes(`href="/${target}/"`)) fail(`hub ${hubKey}: ${target} n'est plus listée`)
    }
    for (const it of LANGUAGE_HUB_NAV[hubKey].items) {
      if (languageHubNav(hubKey, it.path).includes(`href="/${it.path}/"`)) fail(`hub ${hubKey}: ${it.path} se lie lui-même`)
    }
    ok(`hub ${hubKey}: ${LANGUAGE_HUB_NAV[hubKey].items.length} entrées, ${REQUIRED_HUB[hubKey].length} cibles verrouillées toutes listées`)
  }
}

// ── 2. Régions USD : génération réelle dans un dossier temporaire ──
// Template = index.html du dépôt (aucune dépendance à dist/ : un autre test
// de la suite supprime dist/ et les dossiers FTP en fin d'exécution).
console.log('Régions USD (génération region-seo-pages + santé) :')
{
  const { generateRegionSeoPages } = require(resolve(ROOT, 'scripts/lib/region-seo-pages.cjs'))
  const { generateHealthPages } = require(resolve(ROOT, 'scripts/lib/health-page.cjs'))
  const { getAllRegions } = require(resolve(ROOT, 'regions/index.cjs'))
  const regions = Object.values(getAllRegions()).filter(r => !['mq', 'gp', 'barbados'].includes(r.id))
  const tmpBase = mkdtempSync(join(os.tmpdir(), 'sg-maillage-'))
  const savedLog = console.log
  try {
    for (const region of regions) {
      const outDir = resolve(tmpBase, region.id)
      mkdirSync(outDir, { recursive: true })
      copyFileSync(resolve(ROOT, 'index.html'), resolve(outDir, 'index.html'))
      // Simule les pages partagées réellement déployées : hubLinks ne les lie
      // que si elles existent (aucun 404 inventé).
      mkdirSync(resolve(outDir, 'about'), { recursive: true })
      writeFileSync(resolve(outDir, 'about', 'index.html'), '<html><body>about</body></html>')
      mkdirSync(resolve(outDir, 'for-hotels'), { recursive: true })
      writeFileSync(resolve(outDir, 'for-hotels', 'index.html'), '<html><body>hotels</body></html>')
      console.log = () => {}
      try {
        generateRegionSeoPages(region, outDir, { now: Date.now() })
        generateHealthPages(region, outDir)
      } finally {
        console.log = savedLog
      }
      assertNoOrphans(region.id, outDir, region.domain, 40)
      // Les pages partagées ne sont pas dans le sitemap régional : vérifier
      // explicitement leur lien entrant depuis l'annuaire des plages.
      const beachDir = region.primaryLang === 'es' ? 'playas' : 'beaches'
      const beachIdx = resolve(outDir, beachDir, 'index.html')
      if (existsSync(beachIdx)) {
        const html = readFileSync(beachIdx, 'utf-8')
        if (!html.includes('href="/about/"')) fail(`${region.id}: /about/ déployé mais non lié`)
        if (!html.includes('href="/for-hotels/"')) fail(`${region.id}: /for-hotels/ déployé mais non lié`)
        // Maillage cross-domain : le footer réseau de l'annuaire (même
        // networkFooter que hubs/fiches/intent) doit lier les 5 AUTRES
        // domaines. Tulum manquait de NETWORK (live 2026-12-22 : 4 liens
        // sur Punta Cana/Miami/Cancún) — retirer une entrée → rouge ici.
        const NETWORK_DOMAINS = [
          'sargasses-martinique.com', 'sargasses-guadeloupe.com',
          'sargassumpuntacana.com', 'sargassumcancun.com',
          'sargassummiami.com', 'sargazotulum.com',
        ]
        for (const domain of NETWORK_DOMAINS.filter(d => d !== region.domain)) {
          if (!html.includes(`href="https://${domain}/"`)) {
            fail(`${region.id}: footer réseau sans lien vers ${domain}`)
          }
        }
      } else {
        fail(`${region.id}: annuaire ${beachDir}/ absent — garde footer réseau non concluante`)
      }
    }
  } finally {
    console.log = savedLog
    try { rmSync(tmpBase, { recursive: true, force: true }) } catch {}
  }
}

// ── 3. MQ/GP : build complet (prepare-ftp) quand l'artefact est complet ──
// Best-effort assumé : tests/unit/prepare-ftp-region.test.cjs régénère puis
// supprime dist/ et les dossiers FTP (effet de bord préexistant), donc un
// artefact peut disparaître selon l'ordre d'exécution. SKIP imprimé, jamais un
// faux succès ; la couverture déterministe MQ/GP est l'étape 1.
console.log('MQ/GP (build prepare-ftp, si complet) :')
for (const [label, dir, domain, min] of [
  ['MQ', 'martinique-ftp', 'sargasses-martinique.com', 150],
  ['GP', 'guadeloupe-ftp', 'sargasses-guadeloupe.com', 150],
]) {
  const ftpRoot = resolve(ROOT, dir)
  const sm = resolve(ftpRoot, 'sitemap.xml')
  const smText = existsSync(sm) ? readFileSync(sm, 'utf-8') : ''
  if (!smText || (smText.match(/<loc>/g) || []).length < min) {
    console.log(`  ↷ ${label}: ${dir}/ absent ou incomplet (pas de build, ou artefact supprimé par un autre test) — SKIP`)
    continue
  }
  assertNoOrphans(label, ftpRoot, domain, min)
}

if (failures) {
  console.error(`\nÉCHEC : ${failures} assertion(s) de maillage interne non satisfaite(s).`)
  process.exit(1)
}
console.log('\nMaillage interne OK : 0 URL de sitemap sans lien entrant.')
