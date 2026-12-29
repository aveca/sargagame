/**
 * Copie dist/ vers les dossiers FTP par région (moteur regions/).
 *
 * Deux modes selon la région de build (env VITE_REGION/REGION, défaut mq) :
 * - mq/gp (build partagé historique) : produit martinique-ftp/ ET guadeloupe-ftp/
 *   avec README pour upload FTP — sortie byte-identique à l'ancien script.
 * - nouvelle région (ex: VITE_REGION=puntacana) : produit UNIQUEMENT
 *   <region.ftpDir>/ depuis dist/, sans aucun artefact MQ/GP (sitemaps,
 *   fichiers de vérification Google/Bing, images sociales, routes SEO des
 *   autres domaines, api/stripe-config.php).
 */
const fs = require('fs')
const path = require('path')
const { getAllRegions, getRegion, getBuildRegion } = require('../regions/index.cjs')
const { zoneSlugsFor } = require('./lib/coast-zones.cjs')
const CROSS_DOMAIN = require('./lib/cross-domain-drops.cjs')
const { refreshSatellitePayload } = require('./lib/satellite-freshness.cjs')
const { assertWorkerAssetIgnore } = require('./lib/worker-assetsignore.cjs')

const root = path.join(__dirname, '..')
const dist = path.join(root, 'dist')

// Version unifiée de la flotte : lue depuis public/release-notes.json (`current`),
// le MÊME id pour MQ/GP et toutes les régions USD. Remplace l'ancien schéma
// `<date>-<region>` (qui changeait CHAQUE jour → purge cache + reload quotidien
// destructeur) et le public/version.json figé depuis avril sur MQ/GP. Source
// unique synchronisée par scripts/sync-version.cjs (prebuild).
function fleetVersion() {
  // `b` = hash de build (posé par stamp-sw-hash.cjs dans dist/sw.js CACHE_NAME = sargasses-vNNN-<b>).
  // ESSENTIEL : sans `b` dans le version.json DÉPLOYÉ, la garde de version page-level ne reload
  // jamais sur un deploy de CODE (`current` ne bouge pas). prepare-ftp RÉGÉNÈRE version.json → il
  // doit ré-injecter `b`, sinon le hash du stamp est perdu (bug « version grise coincée » 18/06).
  let b
  try {
    const sw = fs.readFileSync(path.join(dist, 'sw.js'), 'utf-8')
    const m = sw.match(/CACHE_NAME = 'sargasses-v\d+-([a-z0-9]+)'/)
    if (m) b = m[1]
  } catch (e) {}
  try {
    const n = JSON.parse(fs.readFileSync(path.join(root, 'public', 'release-notes.json'), 'utf-8'))
    const v = n.current
    const date = (n.releases && n.releases[0] && n.releases[0].date) || new Date().toISOString().slice(0, 10)
    if (v) return b ? { v, date, b } : { v, date }
  } catch (e) { console.warn('   ⚠ release-notes.json illisible, version.json fallback date:', e.message) }
  const d = new Date().toISOString().slice(0, 10)
  return b ? { v: d, date: d, b } : { v: d, date: d }
}

function copyStampedVersion(out) {
  const src = path.join(dist, 'version.json')
  if (!fs.existsSync(src)) {
    throw new Error('dist/version.json introuvable : le build doit produire la version stampée avant prepare-ftp')
  }

  let version
  try {
    version = JSON.parse(fs.readFileSync(src, 'utf-8'))
  } catch (e) {
    throw new Error(`dist/version.json invalide : ${e.message}`)
  }

  const sw = fs.readFileSync(path.join(dist, 'sw.js'), 'utf-8')
  const match = sw.match(/CACHE_NAME = 'sargasses-v\d+-([a-z0-9]+)'/)
  const swHash = match && match[1]
  if (!version.b || !swHash || version.b !== swHash) {
    throw new Error(`version.json.b (${version.b || 'absent'}) != sw CACHE_NAME hash (${swHash || 'absent'})`)
  }

  fs.copyFileSync(src, path.join(out, 'version.json'))
  return version
}

if (!fs.existsSync(dist)) {
  console.error('Run npm run build first.')
  process.exit(1)
}

// Build per-region slug sets so each FTP folder only ships the beaches that
// actually belong to its domain. Without this, every FTP folder would ship
// all the beach pages → cross-domain duplicate content → Google flags ~90%
// of URLs as "Discovered, currently not indexed".
const slugify = (n) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const BEACHES_LIST = JSON.parse(fs.readFileSync(path.join(root, 'public/data/beaches-list.json'), 'utf-8'))

// Slugs des plages d'une région : inline dans regions/<id>.json (nouvelles
// régions) ou depuis public/data/beaches-list.json filtré par island (mq/gp).
function beachSlugsFor(region) {
  const island = (region.beachFilter && region.beachFilter.island) || region.id
  const list = Array.isArray(region.beaches) && region.beaches.length
    ? region.beaches
    : BEACHES_LIST.filter(b => b.island === island)
  return new Set(list.map(b => slugify(b.name)))
}

// Domaine propriétaire de chaque fiche plage MQ/GP : une fiche plage n'est
// livrée que sur son île, donc un lien absolu /plages/<slug>/ ne doit jamais
// pointer l'autre domaine.
const { repointBeachLinksToOwner } = require('./lib/cross-island-links.cjs')
const BEACH_DOMAIN_BY_SLUG = new Map()
for (const b of BEACHES_LIST) {
  if (b.island === 'mq') BEACH_DOMAIN_BY_SLUG.set(slugify(b.name), 'sargasses-martinique.com')
  else if (b.island === 'gp') BEACH_DOMAIN_BY_SLUG.set(slugify(b.name), 'sargasses-guadeloupe.com')
}

// Régions historiques produites ensemble par le build partagé (défaut) — leur
// sortie doit rester byte-identique à l'ancien script mono-MQ/GP.
const SHARED_LEGACY_IDS = ['mq', 'gp']

// Names that must never be copied into either FTP folder. _gp/ holds the
// GP-flavored mirror of pages whose vite generator runs in a GP→MQ loop
// (where MQ wins in dist/) — it gets overlaid onto guadeloupe-ftp/ later
// so the GP build ends up with GP-correct beach lists, not MQ ones.
// .htpasswd is a password file that must never be served as an asset.
const COPY_SKIP_TOP = new Set(['_gp', '_private', '.htpasswd'])

// skipRel = Set de chemins relatifs POSIX (fichiers ou dossiers) à ne pas
// copier. Un nom simple ('_gp') ne matche qu'à la racine, comme avant.
// Boucles vidéo hero : ne garder que celles de la région (fichiers <beachId>.mp4,
// ~2MB pièce — inutile d'uploader les loops MQ sur le FTP Cancún). Réécrit le
// manifest pour ne lister que les survivantes (le hero ne tente que ce qui existe).
function filterHeroLoops(out, keepPrefixes, title) {
  const dir = path.join(out, 'videos', 'hero')
  if (!fs.existsSync(dir)) return
  let removed = 0
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.mp4')) continue
    // (?:-w)? : variante desktop 1920×1080 (manifest v2) — même région que sa carrée
    const pfx = (f.match(/^([a-z]+)\d+(?:-w)?\.mp4$/) || [])[1]
    if (pfx && keepPrefixes.has(pfx)) continue
    fs.rmSync(path.join(dir, f))
    removed++
  }
  const manifestPath = path.join(dir, 'manifest.json')
  const all = fs.readdirSync(dir).filter(f => f.endsWith('.mp4')).map(f => f.replace('.mp4', ''))
  const ids = all.filter(x => !x.endsWith('-w'))
  const wide = all.filter(x => x.endsWith('-w')).map(x => x.slice(0, -2))
  fs.writeFileSync(manifestPath, JSON.stringify({ v: 2, ids, wide }))
  if (removed) console.log(`   → hero loops hors-région supprimées (${title}): ${removed}, gardées: ${ids.length} (+${wide.length} wide)`)
}

function copyRecursive(src, dest, skipRel = null, rel = '') {
  const stat = fs.statSync(src)
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true })
    for (const name of fs.readdirSync(src)) {
      const childRel = rel ? `${rel}/${name}` : name
      if (name === '_private') continue
      if (skipRel && skipRel.has(childRel)) continue
      copyRecursive(path.join(src, name), path.join(dest, name), skipRel, childRel)
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(src, dest)
  }
}

// Walk `srcDir` and overwrite every matching file under `destDir`. Used to
// stamp the GP-mirror pages on top of guadeloupe-ftp/ after the base copy.
function overlayDir(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return 0
  let count = 0
  for (const name of fs.readdirSync(srcDir)) {
    const s = path.join(srcDir, name)
    const d = path.join(destDir, name)
    if (fs.statSync(s).isDirectory()) {
      fs.mkdirSync(d, { recursive: true })
      count += overlayDir(s, d)
    } else {
      fs.mkdirSync(path.dirname(d), { recursive: true })
      fs.copyFileSync(s, d)
      count++
    }
  }
  return count
}

// App ID OneSignal placeholder du build, remplacé par celui de chaque région
const OLD_ONESIGNAL_APP_ID = '4280dcab-fc43-415d-a9cd-a3da8cf601f1'

// ── Dispatch selon la région de build ──────────────────────────────────────
// VITE_REGION absent ou mq/gp → build partagé historique (les deux îles).
// Autre région → build mono-région (prepareNewRegion, bas de fichier).
const buildRegion = getBuildRegion()
if (!SHARED_LEGACY_IDS.includes(buildRegion.id)) {
  prepareNewRegion(buildRegion)
  return // return top-niveau CJS : on ne touche pas aux dossiers MQ/GP
}

const legacyRegions = SHARED_LEGACY_IDS.map((id) => getRegion(id))

for (const region of legacyRegions) {
  const dir = region.ftpDir
  const title = region.name
  const domain = region.domain
  const onesignalAppId = region.onesignalAppId
  const out = path.join(root, dir)
  if (fs.existsSync(out)) fs.rmSync(out, { recursive: true })
  copyRecursive(dist, out, COPY_SKIP_TOP)
  assertWorkerAssetIgnore(out, 'MQ/GP Worker assets package')

  // Séparation régionale des DONNÉES sargasses (P0 MQ/GP) : le dist/ partagé
  // contient les 21 clés MQ+GP ; sans filtre, chaque domaine sert les plages
  // de l'autre île (post-deploy-verify FAILED côté MQ le 2026-10-10 : 10
  // niveaux gp-* servis sur sargasses-martinique.com). Règle : appartenance
  // via SARG_TO_BEACH + beaches-list (jamais les préfixes seuls) ; seules les
  // clés prouvées étrangères sont retirées (inconnues conservées + alerte,
  // jamais de suppression aveugle). Le JSON global partagé (public/, dist/)
  // n'est JAMAIS modifié ici — seule la copie du dossier FTP est filtrée.
  const copernicusPath = path.join(out, 'api', 'copernicus', 'sargassum.json')
  if (fs.existsSync(copernicusPath)) {
    const { filterCopernicusForIsland } = require('./lib/regional-copernicus.cjs')
    const ownIsland = (region.beachFilter && region.beachFilter.island) || region.id
    const raw = JSON.parse(fs.readFileSync(copernicusPath, 'utf-8'))
    const res = filterCopernicusForIsland(raw, ownIsland)
    fs.writeFileSync(copernicusPath, JSON.stringify(res.json))
    console.log(`   → sargassum.json filtré (${title}): weekly ${res.kept.weekly}/${res.total.weekly}, scores ${res.kept.scores}/${res.total.scores}, levels ${res.kept.levels}/${res.total.levels} gardés, ${res.droppedTotal} étranger(s) supprimé(s)${res.unknownTotal ? `, ${res.unknownTotal} inconnu(s) conservé(s): ${res.unknown.slice(0, 3).join(',')}` : ''}`)
  }

  // GP-mirror overlay is deferred until the END of this iteration (after all
  // content patching) — see comment near the OK log. If we stamped here, the
  // bulk sargasses-martinique→sargasses-guadeloupe URL swap would clobber the
  // cross-island absolute URLs the vite plugin wrote into the editorials.

  // Drop editorial articles that belong to the other island. The build copies
  // public/articles/ verbatim to both FTP folders, and the bulk URL swap would
  // otherwise rewrite a cross-island article's canonical to the wrong domain.
  // Keeping only the island's own articles also avoids duplicate-content risk.
  const articlesDir = path.join(out, 'articles')
  const articlesIndexPath = path.join(articlesDir, 'index.json')
  const ownIsland = region.beachFilter.island
  if (fs.existsSync(articlesIndexPath)) {
    try {
      const idx = JSON.parse(fs.readFileSync(articlesIndexPath, 'utf-8'))
      let removed = 0
      const kept = []
      for (const art of idx.articles || []) {
        if (art.island === ownIsland) { kept.push(art); continue }
        const artDir = path.join(articlesDir, art.slug)
        if (fs.existsSync(artDir)) {
          fs.rmSync(artDir, { recursive: true })
          removed++
        }
      }
      fs.writeFileSync(articlesIndexPath, JSON.stringify({ ...idx, articles: kept }, null, 2))
      if (removed > 0) console.log(`   → articles cross-island supprimés (${title}): ${removed}`)
    } catch (e) { console.warn(`   → articles filter skipped (${title}):`, e.message) }
  }

  // Drop beach pages that don't belong to this island. The build emits
  // dist/plages/<slug>/ for ALL 136 beaches; without this filter both FTP
  // folders ship the full set and Google sees the same beach page on both
  // domains → duplicate content → "Discovered, currently not indexed".
  // Les HUBS de zones côtières (/plages/plages-<zone>/) de l'île passent AUSSI :
  // sans ça la garde les supprimait au packaging (404 MQ du 2026-06-12 — les GP
  // ne survivaient que via le miroir _gp/). Source unique : scripts/lib/coast-zones.cjs.
  const plagesDir = path.join(out, 'plages')
  const islandSlugs = beachSlugsFor(region)
  const ownIslandForZones = (region.beachFilter && region.beachFilter.island) || region.id
  const zoneSlugs = zoneSlugsFor(ownIslandForZones)
  if (islandSlugs && fs.existsSync(plagesDir)) {
    let removed = 0
    for (const entry of fs.readdirSync(plagesDir)) {
      const full = path.join(plagesDir, entry)
      if (!fs.statSync(full).isDirectory()) continue // keep plages/index.html
      if (!islandSlugs.has(entry) && !zoneSlugs.has(entry)) {
        fs.rmSync(full, { recursive: true })
        removed++
      }
    }
    const kept = fs.readdirSync(plagesDir).filter(e => fs.statSync(path.join(plagesDir, e)).isDirectory()).length
    console.log(`   → plages filtrées (${title}): ${kept} gardées (dont ${[...zoneSlugs].filter(z => fs.existsSync(path.join(plagesDir, z))).length} hubs zones), ${removed} supprimées`)
  }

  filterHeroLoops(out, new Set([ownIsland]), title)

  // /about/ (EN/ES) = page confiance des domaines USD. Sur MQ/GP (/a-propos/
  // existe) ce serait un orphelin EN crawlable — miroir du skip 'a-propos' USD.
  try { fs.rmSync(path.join(out, 'about'), { recursive: true, force: true }) } catch (_) {}

  // Drop cross-domain SEO landing pages to fix indexing cannibalization.
  // Source UNIQUE = scripts/lib/cross-domain-drops.cjs (partagée avec la purge
  // serveur purge-cross-domain.cjs) — fin de la dérive qui laissait des résidus
  // orphelins live (ex. communes GP servies 200 sur MQ).
  const MQ_ONLY = new Set(CROSS_DOMAIN.MQ_ONLY)
  const GP_ONLY = new Set(CROSS_DOMAIN.GP_ONLY)

  // Pages EN/ES « génériques » bilingues (Martinique & Guadeloupe), publiées à
  // l'identique sur les DEUX domaines. Sans traitement, le swap GP plus bas les
  // re-canonise en self-GP → 2 copies self-canonical se cannibalisent (Google en
  // drop une). On les consolide vers MQ (canonical/hreflang/og → martinique.com,
  // GA4 GP intact). Set partagé avec la génération des sitemaps (même source) :
  // le sitemap GP n'annonce pas une URL dont le canonical est MQ.
  const GENERIC_INTL = require('./lib/generic-intl-pages.cjs').GENERIC_INTL_PATHS
  // P0.7 (2026-10-22) : 'en/sargassum-map' n'est PAS dans le Set -> self-canonical GP.
  // Preuve GSC (28j vs 28j précédents) : la consolidation MQ faisait perdre -21 clics
  // (-67,7 %) sur la page GP, exclue de l'index GP ; "sargassum map today" = 235 impr,
  // pos 9.6, +20 clics potentiels non captés. Titres déjà différenciés GP-first via le
  // swap ##GP_AMP_MQ## -> risque de cannibalisation cross-domain limité. Réversible :
  // ré-ajouter la clé dans le Set suffit.

  const drops = region.id === 'gp' ? MQ_ONLY : (region.id === 'mq' ? GP_ONLY : new Set())
  let droppedCross = 0
  for (const pageFolder of drops) {
    const fullPath = path.join(out, pageFolder)
    if (fs.existsSync(fullPath)) {
      fs.rmSync(fullPath, { recursive: true, force: true })
      droppedCross++
    }
  }
  if (droppedCross > 0) console.log(`   → pages cross-domain supprimées (${title}): ${droppedCross}`)

  // Remplacer l'ancien OneSignal App ID par le bon pour ce site
  const filesToPatch = [
    'index.html',
    'sarg_carte_satellite_app.html',
    'sarg_carte_satellite_standalone.html',
    'config/push.js',
  ]
  for (const relPath of filesToPatch) {
    const filePath = path.join(out, relPath)
    if (fs.existsSync(filePath)) {
      let content = fs.readFileSync(filePath, 'utf-8')
      if (content.includes(OLD_ONESIGNAL_APP_ID)) {
        content = content.replace(new RegExp(OLD_ONESIGNAL_APP_ID, 'g'), onesignalAppId)
        fs.writeFileSync(filePath, content, 'utf-8')
        console.log(`   → OneSignal appId patché dans ${relPath} (${title})`)
      }
    }
  }

  // Sitemap + robots par domaine
  const sitemapName = `sitemap-${slugify(title)}.xml`
  const sitemapSrc = path.join(out, sitemapName)
  const sitemapDest = path.join(out, 'sitemap.xml')
  if (fs.existsSync(sitemapSrc)) {
    fs.copyFileSync(sitemapSrc, sitemapDest)
    console.log(`   → sitemap.xml (${domain})`)
  }
  const robotsTxt = `User-agent: *
Allow: /
Disallow: /neptunes_fury.html

Sitemap: https://${domain}/sitemap.xml
`
  fs.writeFileSync(path.join(out, 'robots.txt'), robotsTxt, 'utf-8')
  console.log(`   → robots.txt (${domain})`)

  // ── Guadeloupe: patch ALL HTML files (SEO, analytics, geo, schema, OG) ──
  // The index.html is fully rewritten below; this patches every OTHER html file
  // so that subpages (carte-sargasses, previsions, alertes, en/, editorial, plages/*)
  // all carry correct GP branding instead of Martinique leftovers.
  if (region.id === 'gp') {
    function collectHtmlFiles(dirPath) {
      const results = []
      for (const entry of fs.readdirSync(dirPath)) {
        const full = path.join(dirPath, entry)
        const stat = fs.statSync(full)
        if (stat.isDirectory()) {
          results.push(...collectHtmlFiles(full))
        } else if (entry.endsWith('.html')) {
          results.push(full)
        }
      }
      return results
    }
    const allHtmlFiles = collectHtmlFiles(out)
    let patchedCount = 0
    for (const filePath of allHtmlFiles) {
      const relPath = path.relative(out, filePath).replace(/\\/g, '/')
      // Skip root index.html — it is fully rewritten further below
      if (relPath === 'index.html') continue
      let content = fs.readFileSync(filePath, 'utf-8')
      const before = content

      // 0. Protect "Martinique et Guadeloupe" / "Martinique & Guadeloupe" / "Martinique and Guadeloupe"
      //    patterns from double-replacement (→ "Guadeloupe et Guadeloupe"). We swap GP first on the GP site.
      content = content.replace(/Martinique et Guadeloupe/g, '##GP_ET_MQ##')
      content = content.replace(/Martinique &amp; Guadeloupe/g, '##GP_AMP_MQ##')
      content = content.replace(/Martinique & Guadeloupe/g, '##GP_AMPRAW_MQ##')
      content = content.replace(/Martinique and Guadeloupe/g, '##GP_AND_MQ##')
      // 0-es. ESPAGNOL — la graphie « Martinica » ne matchait AUCUNE règle FR/EN :
      // les pages /es/ de GP gardaient title/description/JSON-LD « Martinica »
      // (audit 2026-06-12 : 7 occurrences, 0 « Guadalupe » sur GP /es/). Même
      // mécanique : composite protégé d'abord, puis swap global.
      content = content.replace(/Martinica y Guadalupe/g, '##GP_Y_MQ_ES##')
      content = content.replace(/Martinica/g, 'Guadalupe')
      // Côté GP, le composite passe GP-first : différencie les titles /es/ des
      // deux domaines (sinon 5 pages byte-identiques cross-domain, classe
      // cannibalisation session 38) tout en gardant les deux îles.
      content = content.replace(/##GP_Y_MQ_ES##/g, 'Guadalupe y Martinica')

      // 1. Domain: sargasses-martinique.com → sargasses-guadeloupe.com (canonicals, OG urls, hreflang, JSON-LD, breadcrumbs, sitemaps)
      //    Les énumérations des deux sites (pages légales) sont préservées telles quelles.
      content = require('./lib/gp-domain-swap.cjs').swapMqDomainToGp(content)
      // Le swap a aussi réécrit les liens vers des fiches plage MQ (ex.
      // /veilleur-mvp/anse-mitan/) en URL GP → 404, la fiche n'est livrée qu'en
      // Martinique. On repointe chaque fiche vers son domaine propriétaire.
      content = repointBeachLinksToOwner(content, 'sargasses-guadeloupe.com', BEACH_DOMAIN_BY_SLUG)

      // 2. GA4 + Clarity IDs
      content = content.replace(/G-V8JGMDZZ2Y/g, 'G-Q31VV3LLM9')
      content = content.replace(/w4o6w9aenv/g, 'w4oect7ph3')

      // 3. Geo meta tags
      content = content.replace(/<meta name="geo\.region" content="MQ"\s*\/?>/g, '<meta name="geo.region" content="GP" />')
      content = content.replace(/<meta name="geo\.placename" content="Martinique"\s*\/?>/g, '<meta name="geo.placename" content="Guadeloupe" />')

      // 4. Title tag: "Martinique" → "Guadeloupe" (covers all subpage titles)
      content = content.replace(/(<title>[^<]*?)Martinique([^<]*?<\/title>)/g, '$1Guadeloupe$2')

      // 5. Meta description: "Martinique" → "Guadeloupe"
      content = content.replace(/(<meta name="description" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')

      // 6. OG tags: title, description, site_name, image alt
      content = content.replace(/(<meta property="og:title" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
      content = content.replace(/(<meta property="og:description" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
      content = content.replace(/(<meta property="og:site_name" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
      content = content.replace(/(<meta property="og:image:alt" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')

      // 7. Twitter tags: title, description, image alt
      content = content.replace(/(<meta name="twitter:title" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
      content = content.replace(/(<meta name="twitter:description" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
      content = content.replace(/(<meta name="twitter:image:alt" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')

      // 8. Schema.org JSON-LD: replace "Martinique" in JSON-LD blocks (name, description, publisher, FAQ answers)
      //    Careful: only replace inside <script type="application/ld+json"> blocks
      content = content.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (match, open, json, close) => {
        const patched = json
          .replace(/Sargasses Martinique/g, 'Sargasses Guadeloupe')
          .replace(/Sargassum Martinique/g, 'Sargassum Guadeloupe')
          .replace(/sargasses en Martinique/g, 'sargasses en Guadeloupe')
          .replace(/plages Martinique/g, 'plages Guadeloupe')
          .replace(/"addressRegion"\s*:\s*"Martinique"/g, '"addressRegion":"Guadeloupe"')
          .replace(/"addressCountry"\s*:\s*"MQ"/g, '"addressCountry":"GP"')
        return open + patched + close
      })

      // 9. EN pages: "Martinique" → "Martinique & Guadeloupe" is already correct in the build
      //    but "Sargassum Martinique real-time" → "Sargassum Guadeloupe real-time" for EN root
      if (relPath.startsWith('en/')) {
        content = content.replace(/(<title>[^<]*?)Martinique([^<]*?<\/title>)/g, '$1Guadeloupe$2')
        content = content.replace(/(<meta property="og:title" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
        content = content.replace(/(<meta name="twitter:title" content="[^"]*?)Martinique([^"]*?")/g, '$1Guadeloupe$2')
      }

      // Restore protected bi-island phrases (GP listed first on the GP site)
      content = content.replace(/##GP_ET_MQ##/g, 'Guadeloupe et Martinique')
      content = content.replace(/##GP_AMP_MQ##/g, 'Guadeloupe &amp; Martinique')
      content = content.replace(/##GP_AMPRAW_MQ##/g, 'Guadeloupe & Martinique')
      content = content.replace(/##GP_AND_MQ##/g, 'Guadeloupe and Martinique')

      // Dédup générique EN/ES : repointer UNIQUEMENT canonical/hreflang/og:url vers
      // MQ (le swap ci-dessus vient de les mettre en self-GP). Le reste de la page
      // (GA4 GP, texte, liens internes) reste GP — seul le signal de dédup change.
      const pageKey = relPath.replace(/\/index\.html$/, '')
      if (GENERIC_INTL.has(pageKey)) {
        content = content
          .replace(/(<link rel="canonical" href="https:\/\/)sargasses-guadeloupe\.com/, '$1sargasses-martinique.com')
          .replace(/(<link rel="alternate" hreflang="[a-z-]+" href="https:\/\/)sargasses-guadeloupe\.com/g, '$1sargasses-martinique.com')
          .replace(/(<meta property="og:url" content="https:\/\/)sargasses-guadeloupe\.com/, '$1sargasses-martinique.com')
      }

      if (content !== before) {
        fs.writeFileSync(filePath, content, 'utf-8')
        patchedCount++
      }
    }
    console.log(`   → ${patchedCount} fichiers HTML patchés SEO/analytics/geo pour Guadeloupe`)
  }

  // Index SEO spécifique : seul GP a un template bespoke — voir writeRegionIndex().
  if (region.id === 'gp') writeRegionIndex(region, out)
  const readme = `# Upload FTP ${title} — Sargasses

Contenu prêt à envoyer sur le serveur FTP (hébergement ${title}).

⚠️ IMPORTANT — Pour avoir la même version qu'en local :
1. En local : lance "npm run build" puis "node scripts/prepare-ftp.cjs" (ou "npm run martinique").
2. Envoie sur le FTP **tout le contenu** du dossier ${dir}/ (ce dossier), en remplaçant l'existant.
3. N'envoie PAS une ancienne archive .zip : elle ne contient pas les derniers changements (liens, mentions légales, etc.). Régénère toujours le dossier avec "npm run martinique" puis envoie le dossier frais.

## Upload

1. Connecte-toi en FTP à ton hébergeur (ex. Namecheap, o2switch, etc.).
2. Va à la racine du site (souvent public_html ou www).
3. Envoie **tous les fichiers et dossiers** de ce dossier :
   - index.html (à la racine)
   - sitemap.xml, robots.txt, .htaccess (SEO et redirections)
   - dossier assets/
   - dossier en/ (version anglaise)
   - dossier carte-sargasses/, previsions/
   - dossier api/ (données sargasses + prévisions 7j)
   - mentions-legales.html, confidentialite.html, 404.html
   - neptunes_fury.html (si présent)
   - BUILD.txt (optionnel, pour vérifier la date de build sur le serveur)

Ne pas envoyer ce README (LISEZMOI-FTP.txt) si ton FTP n'accepte que les fichiers du site.

## Contenu

- App Sargasses (Martinique & Guadeloupe) : plages, prévisions 7 jours, dérive.
- Données statiques : api/copernicus/sargassum.json (niveaux + batch hebdo).
- Jeu Neptune's Fury : neptunes_fury.html.

## Après mise en ligne

Ouvre ton domaine (ex. ${domain}) : la page d'accueil doit s'afficher. Les données sargasses et prévisions sont chargées depuis le fichier JSON (pas de serveur Node nécessaire).
`
  fs.writeFileSync(path.join(out, 'LISEZMOI-FTP.txt'), readme.replace(/\n/g, '\r\n'), 'utf-8')
  // Stamp GP-mirror files LAST — after the bulk URL swap and all per-island
  // patching — so the cross-island absolute URLs in editorials survive.
  if (region.id === 'gp') {
    const gpMirror = path.join(dist, '_gp')
    const overlaid = overlayDir(gpMirror, out)
    if (overlaid > 0) console.log(`   → ${overlaid} fichiers GP-mirror overlaid sur guadeloupe-ftp/ (post-patch)`)
  }
  console.log(`OK: ${dir}/ créé (contenu de dist/ + LISEZMOI-FTP.txt)`)
}

// Fichier de build pour vérifier que le FTP contient bien cette version
const buildInfo = `Build: ${new Date().toISOString()}
Généré par: npm run build && node scripts/prepare-ftp.cjs
À envoyer: tout le contenu de ce dossier sur le FTP (remplacer l'existant).
Ne pas utiliser une ancienne .zip : régénérer avec "npm run martinique" ou "npm run daily" puis envoyer le dossier frais.
`
for (const region of legacyRegions) {
  const out = path.join(root, region.ftpDir)
  fs.writeFileSync(path.join(out, 'BUILD.txt'), buildInfo, 'utf-8')
  const version = copyStampedVersion(out)
  console.log(`   → version.json ${region.id} préservé depuis dist/ (${version.v}, b=${version.b})`)
}

console.log('')
console.log('   → Martinique : envoie le contenu de martinique-ftp/ sur le FTP (pas une vieille zip).')
console.log('   → Guadeloupe : envoie le contenu de guadeloupe-ftp/ sur le FTP (pas une vieille zip).')
console.log('   → Si le site en ligne ne change pas : vérifie que tu envoies bien le dossier frais après "npm run martinique".')


// ─────────────────────────────────────────────────────────────────────────
// Fonctions par région (hoistées — utilisées par le dispatch plus haut)
// ─────────────────────────────────────────────────────────────────────────

/**
 * Réécrit l'index.html SEO d'une région dans son dossier FTP.
 * Extrait du bloc GP historique : le build partagé sort un index MQ, GP le
 * réécrit entièrement (SEO + PWA + perf parity). Les autres régions gardent
 * l'index.html région-aware produit par le build vite — n'ajouter un template
 * ici que si une région a besoin d'un index bespoke.
 */
function writeRegionIndex(region, out) {
  if (region.id !== 'gp') return false
  const onesignalAppId = region.onesignalAppId
  const distIndex = path.join(dist, 'index.html')
  let scriptSrc = '/assets/index.js'
  let cssSrc = ''
  let modulePreloads = ''
  if (fs.existsSync(distIndex)) {
    const html = fs.readFileSync(distIndex, 'utf-8')
    const jsMatch = html.match(/type="module"[^>]+src="([^"]+\.js)"/)
    if (jsMatch) scriptSrc = jsMatch[1]
    // CSS applicatif Vite uniquement (pas /fonts/fonts.css, déjà inclus en dur plus bas).
    cssSrc = require('./lib/bundle-css.cjs').pickBundleCss(html)
    // Extract modulepreload hints (React, Leaflet chunks)
    const preloadMatches = html.matchAll(/<link rel="modulepreload"[^>]+>/g)
    for (const m of preloadMatches) modulePreloads += '\n  ' + m[0]
  }
  const gpIndex = `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline' https://js.stripe.com https://js.mollie.com https://www.paypal.com https://www.googletagmanager.com https://static.cloudflareinsights.com https://www.clarity.ms https://scripts.clarity.ms; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https: blob:; connect-src 'self' https://api.mollie.com https://api.stripe.com https://www.mollie.com https://www.paypal.com https://www.google-analytics.com https://region1.analytics.google.com https://www.googletagmanager.com https://script.google.com https://script.googleusercontent.com https://*.clarity.ms https://rswdmjtdzrucqzzukfmd.supabase.co https://apple.com https://www.apple.com https://google.com https://www.google.com https://api.open-meteo.com https://marine-api.open-meteo.com; frame-src 'self' https://js.stripe.com https://www.paypal.com https://js.mollie.com; base-uri 'self'; form-action 'self' https://www.mollie.com https://www.paypal.com;">
    <!-- theme-color pilote en JS (#0d1117 = cadre sombre app) : sinon Safari iOS echantillonne
         le contenu dore derriere sa barre basse -> bande or mouvante en navigateur (pas en PWA). -->
    <link rel="manifest" href="/manifest.json" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <script>
      /* iOS standalone : position:fixed/100vh/100dvh ne descendent pas jusqu'au bord
         bas reel -> bande vide en bas. On mesure la vraie hauteur (window.innerHeight =
         plein ecran sous viewport-fit=cover) -> --sg-vh, #root + html/body s'y collent. */
      (function(){var d=document.documentElement;
        var tc=document.querySelector('meta[name="theme-color"]');
        if(!tc){tc=document.createElement('meta');tc.setAttribute('name','theme-color');document.head.appendChild(tc)}
        tc.setAttribute('content','#0d1117');
        function isSA(){return (window.navigator.standalone===true)||(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)}
        if(isSA())d.classList.add('sg-standalone')
        function vh(){var h=window.innerHeight;if(isSA()&&window.screen&&screen.height>h)h=screen.height;d.style.setProperty('--sg-vh',h+'px')}
        vh();addEventListener('resize',vh,{passive:true});addEventListener('pageshow',vh);
        addEventListener('orientationchange',function(){vh();setTimeout(vh,200);setTimeout(vh,500)});
        addEventListener('load',function(){vh();setTimeout(vh,300)});
        if(window.visualViewport)visualViewport.addEventListener('resize',vh,{passive:true});})();
    </script>
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <title>Plages de Guadeloupe — scores et observations satellite (2026)</title>
    <meta name="description" content="Comparez les scores de 83 plages de Guadeloupe : sargasses, houle, vent et météo marine. Consultez la date de la dernière observation satellite et les tendances disponibles." />
    <link rel="canonical" href="https://sargasses-guadeloupe.com/" />
    <link rel="alternate" hreflang="fr" href="https://sargasses-guadeloupe.com/" />
    <link rel="alternate" hreflang="en" href="https://sargasses-guadeloupe.com/en/" />
    <link rel="alternate" hreflang="es" href="https://sargasses-guadeloupe.com/es/" />
    <link rel="alternate" hreflang="x-default" href="https://sargasses-guadeloupe.com/" />
    <meta name="geo.region" content="GP" />
    <meta name="geo.placename" content="Guadeloupe" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Plages de Guadeloupe — scores et observations satellite (2026)" />
    <meta property="og:description" content="Comparez les scores de 83 plages de Guadeloupe : sargasses, houle, vent et météo marine. Consultez la date de la dernière observation satellite et les tendances disponibles." />
    <meta property="og:url" content="https://sargasses-guadeloupe.com/" />
    <meta property="og:locale" content="fr_FR" />
    <meta property="og:locale:alternate" content="en_US" />
    <meta property="og:site_name" content="Sargasses Guadeloupe" />
    <meta property="og:image" content="https://sargasses-guadeloupe.com/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Score 0-100 par plage en Guadeloupe - sargasses, houle, vent, soleil, eau" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Plages de Guadeloupe — scores et observations satellite (2026)" />
    <meta name="twitter:description" content="Scores par plage : sargasses, mer, vent, soleil et température de l'eau. Date de l'observation satellite et tendances disponibles." />
    <meta name="twitter:image" content="https://sargasses-guadeloupe.com/og-image.png" />
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"WebApplication","name":"Plages Guadeloupe · Score 0-100","description":"Scores de 83 plages en Guadeloupe : sargasses, houle, vent, soleil et température de l'eau. La date de l'observation satellite et les tendances disponibles sont indiquées.","url":"https://sargasses-guadeloupe.com/","applicationCategory":"TravelApplication","operatingSystem":"Web","inLanguage":["fr","en"],"dateModified":"${new Date().toISOString().slice(0,10)}","datePublished":"2026-02-21","publisher":{"@type":"Organization","name":"Sargasses Guadeloupe","logo":"https://sargasses-guadeloupe.com/icon-512.png"},"potentialAction":{"@type":"SearchAction","target":"https://sargasses-guadeloupe.com/plages/{search_term_string}/","query-input":"required name=search_term_string"}}
    </script>
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Quelle plage de Guadeloupe aujourd'hui ?","acceptedAnswer":{"@type":"Answer","text":"Chaque plage reçoit un score 0-100 qui combine 7 facteurs : sargasses, houle, vent, température de l'eau, nuages, UV et marée. Le verdict est daté et suspendu au-delà de 36 h sans nouvelle observation — ouvrez la carte pour voir les meilleures plages selon la dernière observation, en Grande-Terre et Basse-Terre."}},{"@type":"Question","name":"Comment est calculé le score 0-100 ?","acceptedAnswer":{"@type":"Answer","text":"Le score combine 7 facteurs pondérés : sargasses (30%), houle (20%), vent (15%), température eau (10%), nuages (10%), UV (10%), marée (5%). 90+ c'est exceptionnel, 70+ bon, en dessous de 40 mieux vaut éviter."}},{"@type":"Question","name":"Quand arrivent les sargasses en Guadeloupe en 2026 ?","acceptedAnswer":{"@type":"Answer","text":"Les pics sargasses en Guadeloupe sont observés entre avril et septembre, avec un maximum en juin-août. Les côtes sud et est de Grande-Terre (Sainte-Anne, Le Gosier, Saint-François) sont les plus touchées. Les plages sous le vent de Basse-Terre (Malendure, Deshaies) sont généralement épargnées. L'application fonctionne toute l'année et intègre les sargasses dans le score 0-100."}},{"@type":"Question","name":"Quelles plages de Guadeloupe sont sans sargasses ?","acceptedAnswer":{"@type":"Answer","text":"Les plages de la côte sous le vent de Basse-Terre (Malendure, Grande Anse Deshaies, Bouillante) sont rarement touchées. Sur Grande-Terre, consultez la carte et vérifiez l'heure de la dernière observation satellite disponible."}},{"@type":"Question","name":"Comment fonctionnent les prévisions sargasses ?","acceptedAnswer":{"@type":"Answer","text":"Nos prévisions combinent les données satellite Copernicus (indice AFAI), les courants marins et les vents. Aucun taux figé n'est promis : le taux mesuré, son échantillon et sa fenêtre datée sont publiés sur la page fiabilité. Prévisions disponibles pour 83 plages en Guadeloupe, verdict daté et suspendu au-delà de 36 h sans nouvelle observation."}},{"@type":"Question","name":"Les sargasses sont-elles dangereuses pour la santé ?","acceptedAnswer":{"@type":"Answer","text":"Les sargasses en décomposition libèrent du H2S (sulfure d'hydrogène), un gaz toxique. À forte concentration, il irrite les yeux et les voies respiratoires. Évitez les plages marquées en rouge sur notre carte, surtout avec des enfants."}},{"@type":"Question","name":"Où se baigner à Sainte-Anne en Guadeloupe sans sargasses ?","acceptedAnswer":{"@type":"Answer","text":"À Sainte-Anne (Grande-Terre), la plage de Bois Jolan et la plage du Bourg sont les plus surveillées. L'état change selon les vents et courants — consultez la carte et vérifiez la date de la dernière observation satellite disponible avant de partir. Les plages protégées par la barrière de corail sont généralement plus propres."}},{"@type":"Question","name":"Le Gosier est-il touché par les sargasses ?","acceptedAnswer":{"@type":"Answer","text":"La plage du Gosier (Guadeloupe) est exposée aux sargasses en haute saison (juin-août). Elle est située sur la côte sud de Grande-Terre, face à l'îlet du Gosier. Consultez l'observation satellite datée et les conditions locales avant de choisir."}},{"@type":"Question","name":"Quelles plages de Basse-Terre sont épargnées des sargasses ?","acceptedAnswer":{"@type":"Answer","text":"La côte sous-le-vent de Basse-Terre (Malendure, Plage de la Perle à Deshaies, Grande Anse Deshaies, Bouillante) est structurellement protégée des sargasses par le relief de l'île et les courants. Ces plages sont recommandées pendant les pics de saison."}},{"@type":"Question","name":"Comment recevoir une alerte sargasses en Guadeloupe ?","acceptedAnswer":{"@type":"Answer","text":"Activez les notifications push gratuites sur sargasses-guadeloupe.com : vous recevez une alerte quand l'état d'une plage favorite change (arrivée de sargasses, retour à propre). Disponible pour les 83 plages de Guadeloupe."}}]}
    </script>
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"Organization","name":"Sargasses Guadeloupe","url":"https://sargasses-guadeloupe.com","logo":"https://sargasses-guadeloupe.com/icon-512.png","description":"Compagnon plage Guadeloupe — scores par plage combinant sargasses, mer, vent, soleil et température de l'eau. 83 plages couvertes lorsque des observations satellite sont disponibles.","areaServed":{"@type":"AdministrativeArea","name":"Guadeloupe"},"knowsAbout":["plages Guadeloupe","sargasses","baignade","Grande-Terre","Basse-Terre","Sainte-Anne","Le Gosier","Deshaies","météo marine","AFAI"],"sameAs":["https://sargasses-martinique.com","https://www.data.gouv.fr/reuses/sargasses-guadeloupe-carte-temps-reel-palmares-auditable-des-previsions"]}
    </script>
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"SiteNavigationElement","name":["Carte","Plages","Prévisions","Alertes"],"url":["https://sargasses-guadeloupe.com/carte-sargasses/","https://sargasses-guadeloupe.com/plages/","https://sargasses-guadeloupe.com/previsions/","https://sargasses-guadeloupe.com/alertes/"]}
    </script>
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Accueil","item":"https://sargasses-guadeloupe.com/"}]}
    </script>
    <script type="application/ld+json">
    {"@context":"https://schema.org","@type":"Place","name":"Guadeloupe","geo":{"@type":"GeoCoordinates","latitude":16.265,"longitude":-61.551},"containedInPlace":{"@type":"Country","name":"France"},"containsPlace":[{"@type":"Beach","name":"Plage de Bois Jolan","address":{"@type":"PostalAddress","addressLocality":"Sainte-Anne","addressRegion":"Guadeloupe","addressCountry":"GP"}},{"@type":"Beach","name":"Plage du Gosier","address":{"@type":"PostalAddress","addressLocality":"Le Gosier","addressRegion":"Guadeloupe","addressCountry":"GP"}},{"@type":"Beach","name":"Grande Anse Deshaies","address":{"@type":"PostalAddress","addressLocality":"Deshaies","addressRegion":"Guadeloupe","addressCountry":"GP"}},{"@type":"Beach","name":"Plage de Malendure","address":{"@type":"PostalAddress","addressLocality":"Bouillante","addressRegion":"Guadeloupe","addressCountry":"GP"}}]}
    </script>
  <style>
    :root,.theme-light{--sg-bg:#FFFFFF;--sg-bgD:#F7F7F8;--sg-card:#FFFFFF;--sg-cardS:#FAFAFA;--sg-ink:#000000;--sg-mid:#000000;--sg-mute:#333333;--sg-border:rgba(0,0,0,.08);--sg-borderM:rgba(0,0,0,.14);--sg-glass:rgba(255,255,255,.92);--sg-glassBorder:rgba(0,0,0,.06);--sg-rowHover:rgba(0,0,0,.03);--sg-handle:rgba(0,0,0,.25);--sg-card-shadow:0 1px 3px rgba(0,0,0,.06),0 8px 24px rgba(0,0,0,.06);}
    .theme-dark{--sg-bg:#0d1117;--sg-bgD:#161b22;--sg-card:#161b22;--sg-cardS:#21262d;--sg-ink:#e6edf3;--sg-mid:#adbac7;--sg-mute:#8b949e;--sg-border:rgba(255,255,255,.08);--sg-borderM:rgba(255,255,255,.14);--sg-glass:rgba(22,27,34,.85);--sg-glassBorder:rgba(255,255,255,.08);--sg-rowHover:rgba(255,255,255,.06);--sg-handle:rgba(255,255,255,.2);}
    html{font-size:clamp(14px,2.2vw + 12px,16px);-webkit-text-size-adjust:100%}
    html,body{font-family:'Bricolage Grotesque',system-ui,sans-serif;color:var(--sg-ink);height:100dvh;width:100%;margin:0;padding:0;overflow:hidden;overscroll-behavior:none;-webkit-font-smoothing:antialiased}
    html.sg-standalone,html.sg-standalone body{height:var(--sg-vh,100dvh)}
    html{background:#0d1117}body{background:#0d1117 !important}
    /* Safari/defaut : position:fixed;inset:0 atteint le vrai bas -> NE PAS toucher.
       iOS standalone UNIQUEMENT : layout viewport ~44px plus court que l'ecran reel
       -> bande vide. On etend #root a la hauteur MESUREE --sg-vh (= screen.height). */
    #root{position:fixed;top:0;right:0;bottom:0;left:0;overflow:hidden}
    html.sg-standalone #root{bottom:auto;width:100%;height:var(--sg-vh,100dvh)}
    /* iOS 26+ Safari NAVIGATEUR : la barre basse ignore theme-color et se teinte en
       echantillonnant le background d'un element fixed pres du bord bas -> ancre sombre
       dediee = barre constante #0d1117, jamais doree. Navigateur SEULEMENT (cache en PWA). */
    #sg-chin{display:none;position:fixed;left:0;right:0;bottom:-8px;height:14px;width:100%;background:#0d1117;z-index:0;pointer-events:none}
    @supports (-webkit-touch-callout:none){#sg-chin{display:block}}
    html.sg-standalone #sg-chin{display:none}
  </style>
  <link rel="preload" href="/api/copernicus/sargassum.json" as="fetch" crossorigin />
  <link rel="preload" href="/api/weather/beaches-weather.json" as="fetch" crossorigin />
  <link rel="preconnect" href="https://www.clarity.ms" />
  <!-- Stripe : TLS cold-start mesuré à 9-22s sur réseau Caraïbe — préchauffer les
       connexions pendant le chargement de l'app rend le checkout on-site instantané.
       (Template GP figé : garder en phase avec index.html racine.) -->
  <link rel="preconnect" href="https://js.stripe.com" />
  <link rel="preconnect" href="https://m.stripe.network" />
  <link rel="preconnect" href="https://api.stripe.com" />
  <link rel="dns-prefetch" href="https://api.open-meteo.com" />
  <link rel="dns-prefetch" href="https://marine-api.open-meteo.com" />
  <link rel="dns-prefetch" href="https://server.arcgisonline.com" />
  <!-- Polices AUTO-HÉBERGÉES (same-origin) — Google Fonts est bloqué par les navigateurs
       anti-suivi (Edge « Prévention du suivi », Brave Shields) → rendu en police de secours
       « gris/cheap ». Aligné sur l'index racine : plus aucune dépendance Google Fonts. -->
  <link rel="preload" href="/fonts/bricolagegrotesque-3y9K6as8bTXq_nANBjzKo3IeZx8z6up5BeSl9D4dj_x9PpZBMlGIInE.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="/fonts/anton-1Ptgg87LROyAm3Kz-C8.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="/fonts/fonts.css" media="print" onload="this.media='all'" />
  <noscript><link rel="stylesheet" href="/fonts/fonts.css" /></noscript>
  <!-- OneSignal Push — SDK chargé à la demande -->
  <script>
    window.ONESIGNAL_APP_ID="${onesignalAppId}";
    window.loadOneSignal=function(){
      if(window.__osLoaded)return;window.__osLoaded=true;
      var s=document.createElement('script');
      s.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
      s.onload=function(){
        window.OneSignalDeferred=window.OneSignalDeferred||[];
        OneSignalDeferred.push(function(O){O.init({appId:window.ONESIGNAL_APP_ID,allowLocalhostAsSecureOrigin:true,autoPrompt:false});O.Notifications.requestPermission()});
      };document.head.appendChild(s);
    };
  </script>
  <!-- Google Analytics 4 — gtag.js (159 Ko) DIFFÉRÉ à l'idle (injecté dans boot() ci-dessous),
       sorti du chemin critique. Le stub gtag() + dataLayer mettent les events en file → ils
       partent quand gtag.js arrive (zéro perte). Aligné sur l'index racine. -->
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
  gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',functionality_storage:'granted',security_storage:'granted',wait_for_update:500});
  gtag('js',new Date());gtag('config','G-Q31VV3LLM9',{transport_url:'https://www.google-analytics.com'});</script>
  <!-- Stripe.js — chargé à la demande -->
  <script>
    window.loadStripe=function(){
      if(window.Stripe)return Promise.resolve(window.Stripe);
      return new Promise(function(ok){
        var s=document.createElement('script');s.src='https://js.stripe.com/v3/';
        s.onload=function(){ok(window.Stripe)};document.head.appendChild(s);
      });
    };
  </script>
  <!-- Microsoft Clarity + bridge — deferred after first paint -->
  <script>
  (function(){
    function boot(){
      // GA4 gtag.js — injecté ICI (idle) au lieu du <head> eager : 159 Ko sortis du chemin critique.
      var _ga=document.createElement('script');_ga.async=true;_ga.src='https://www.googletagmanager.com/gtag/js?id=G-Q31VV3LLM9';document.head.appendChild(_ga);
      // Clarity = replay : uniquement après consentement (voir index.html).
      window.__sgBootClarity=function(){
        if(window.__sgClarityBooted)return;window.__sgClarityBooted=1;
      (function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","w4oect7ph3");
      };
      try{if(localStorage.getItem('sg_cookie_consent')==='accepted'||/[?&]clarity=1/.test(location.search))window.__sgBootClarity()}catch(e){}
      if(!window.gtag)return;
      var sent={};
      function send(name,data){var key=name+data.target;if(sent[key])return;sent[key]=1;gtag('event',name,data);}
      var clicks=[],RAGE_THRESHOLD=3,RAGE_WINDOW=1500;
      document.addEventListener('click',function(e){
        var now=Date.now(),t=e.target,cn=typeof t.className==='string'?t.className:'',tag=t.tagName+'.'+cn.split(' ')[0]+'#'+(t.id||'');
        clicks.push({time:now,tag:tag});clicks=clicks.filter(function(c){return now-c.time<RAGE_WINDOW});
        var same=clicks.filter(function(c){return c.tag===tag});
        if(same.length>=RAGE_THRESHOLD){send('clarity_rage_click',{target:tag,page:location.pathname,count:same.length});clicks=[];}
      },true);
      document.addEventListener('click',function(e){
        var t=e.target,interactive=['A','BUTTON','INPUT','SELECT','TEXTAREA','LABEL'];
        if(interactive.indexOf(t.tagName)>=0||t.closest('a,button,[role="button"],[data-click],.gbtn,.sg-click,[data-sg-live]'))return;
        var cn=typeof t.className==='string'?t.className:'',tag=t.tagName+'.'+cn.split(' ')[0]+'#'+(t.id||''),url=location.href;
        var preCount=document.getElementsByTagName('*').length;
        setTimeout(function(){
          var postCount=document.getElementsByTagName('*').length;
          if(location.href===url&&Math.abs(postCount-preCount)<5)send('clarity_dead_click',{target:tag,page:location.pathname});
        },2000);
      },true);
      var loaded=Date.now();
      window.addEventListener('beforeunload',function(){
        if(Date.now()-loaded<10000){
          navigator.sendBeacon&&navigator.sendBeacon('https://www.google-analytics.com/g/collect?v=2&tid=G-Q31VV3LLM9&en=clarity_quick_bounce&ep.page='+encodeURIComponent(location.pathname));
        }
      });
    }
    // GA/bridge : 1re interaction OU timer 6 s (pas requestIdleCallback :
    // rIC part dès le premier idle ~0,6-2 s, timeout = plafond, pas délai).
    var _booted=false;function _bootOnce(){if(_booted)return;_booted=true;boot()}
    ['pointerdown','keydown','touchstart'].forEach(function(ev){window.addEventListener(ev,_bootOnce,{once:true,passive:true})});
    setTimeout(_bootOnce,6000);
  })();
  </script>
  <script type="module" crossorigin src="${scriptSrc}"></script>${modulePreloads}
  ${cssSrc ? `<link rel="stylesheet" crossorigin href="${cssSrc}" />` : ''}
</head>
  <body>
    <script>
      (function(){
        try {
          var v = localStorage.getItem("sg_theme");
          if (v === '"dark"') document.documentElement.classList.add("theme-dark");
          else if (v !== '"light"' && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.classList.add("theme-dark");
        } catch (e) {}
      })();
    </script>
    <script>
    window.onerror=function(msg,src,line){
      if(sessionStorage.getItem('sg_crash'))return;
      sessionStorage.setItem('sg_crash','1');
      setTimeout(function(){location.reload()},500);
    };
    window.addEventListener('load',function(){sessionStorage.removeItem('sg_crash')});
    </script>
    <div id="root">
      <div id="sg-boot" aria-hidden="true" style="display:none;position:fixed;inset:0;flex-direction:column;overflow:hidden;background:#0d1117;z-index:0;padding-top:env(safe-area-inset-top,0)">
        <style>
          @keyframes sgBootPulse{0%{box-shadow:0 0 0 0 rgba(255,199,44,.45);transform:scale(1)}70%{box-shadow:0 0 0 16px rgba(255,199,44,0);transform:scale(1.06)}100%{box-shadow:0 0 0 0 rgba(255,199,44,0);transform:scale(1)}}
          @keyframes sgSkSweep{0%{background-position:160% 0}100%{background-position:-160% 0}}
          #sg-boot .sk{background:linear-gradient(100deg,rgba(255,255,255,.05) 30%,rgba(255,255,255,.14) 50%,rgba(255,255,255,.05) 70%);background-size:200% 100%;animation:sgSkSweep 1.5s ease-in-out infinite}
          #sg-boot .dot{width:30px;height:30px;border-radius:50%;background:radial-gradient(circle at 50% 42%,#FFE47A,#FFC72C 55%,#E89400);box-shadow:0 0 0 0 rgba(255,199,44,.45);animation:sgBootPulse 1.5s ease-in-out infinite;flex:0 0 auto}
          @media (prefers-reduced-motion:reduce){#sg-boot .dot,#sg-boot .sk{animation:none}}
        </style>
        <!-- Squelette de l'above-the-fold (barre + carte hero + chips + lignes) : un VRAI
             bloc dimensionné = élément LCP peint dès la 1re réponse HTTP, zéro JS/fetch,
             visuel-only (neutre 5 domaines/langues). React (createRoot) remplace #root. -->
        <div style="display:flex;align-items:center;gap:11px;padding:14px 16px">
          <div class="dot"></div>
          <div class="sk" style="height:15px;width:150px;border-radius:8px"></div>
          <div class="sk" style="height:30px;width:30px;border-radius:50%;margin-left:auto"></div>
        </div>
        <div style="padding:6px 16px 0">
          <div class="sk" style="height:38vh;min-height:220px;border-radius:22px"></div>
        </div>
        <div style="display:flex;gap:10px;padding:16px 16px 0">
          <div class="sk" style="height:34px;flex:1;border-radius:999px"></div>
          <div class="sk" style="height:34px;flex:1;border-radius:999px"></div>
          <div class="sk" style="height:34px;flex:1;border-radius:999px"></div>
        </div>
        <div style="padding:18px 16px 0;display:flex;flex-direction:column;gap:12px">
          <div class="sk" style="height:56px;border-radius:14px"></div>
          <div class="sk" style="height:56px;border-radius:14px"></div>
          <div class="sk" style="height:56px;border-radius:14px"></div>
        </div>
      </div>
      <!-- Révélé par JS uniquement → les crawlers/no-JS voient le <noscript> SEO intact, jamais le boot. React (createRoot) remplace #root au montage → le boot disparaît seul. -->
      <script>(function(){var b=document.getElementById('sg-boot');if(b)b.style.display='flex'})()</script>
      <noscript>
        <h1>Sargasses en Guadeloupe — carte et observations satellite par plage (2026)</h1>
        <p>Comparez les scores de 83 plages de Guadeloupe et consultez l'heure de la dernière observation satellite disponible. Les tendances sont présentées lorsque les données sont suffisamment récentes ; vérifiez l'horodatage avant de vous déplacer.</p>
        <h2>Carte des sargasses en Guadeloupe — observations par plage</h2>
        <p>Notre carte interactive présente les observations Copernicus Marine (indice AFAI) et les conditions marines par plage. Les passages satellites sont intermittents ; l'heure de l'observation est distincte de l'heure de publication.</p>
        <h2>Grande-Terre — plages les plus surveillées</h2>
        <p>Les côtes sud et est de Grande-Terre sont les plus exposées aux échouages de sargasses. Plages surveillées : <a href="/plages/plage-bois-jolan/">Bois Jolan</a> (Sainte-Anne), <a href="/plages/plage-de-sainte-anne/">Plage de Sainte-Anne</a>, <a href="/plages/plage-du-souffleur/">Plage du Souffleur</a> (Port-Louis), <a href="/plages/plage-de-la-caravelle/">Plage de la Caravelle</a>, <a href="/plages/plage-du-gosier/">Le Gosier</a>, <a href="/plages/plage-de-saint-francois/">Saint-François</a>, <a href="/plages/pointe-des-chateaux/">Pointe des Châteaux</a>.</p>
        <h2>Basse-Terre — plages généralement propres</h2>
        <p>La côte sous le vent de Basse-Terre est naturellement protégée des sargasses. Plages rarement touchées : <a href="/plages/plage-de-malendure/">Malendure</a> (Bouillante), <a href="/plages/la-grande-anse-deshaies/">Grande Anse Deshaies</a>, <a href="/plages/plage-de-grande-anse/">Grande Anse</a> (Trois-Rivières).</p>
        <h2>Prévisions sargasses Guadeloupe 7 jours</h2>
        <p>Consultez les prévisions sargasses pour chaque plage de Guadeloupe, de demain à 7 jours. Basées sur les courants marins, le vent et les données satellite. Recevez une alerte push quand l'état de votre plage change.</p>
        <h2>Saison des sargasses en Guadeloupe 2026</h2>
        <p>La saison des sargasses en Guadeloupe s'étend d'avril à septembre, avec des pics entre juin et août. Les courants atlantiques transportent ces algues brunes depuis la mer des Sargasses vers les côtes antillaises. Consultez la <a href="/carte-sargasses/">carte des observations</a> et vérifiez l'horodatage de la dernière mesure ; les <a href="/previsions/">tendances sur 7 jours</a> sont disponibles lorsque les données le permettent.</p>
        <h2>Sargasse Guadeloupe — communes couvertes par le suivi satellite</h2>
        <p>Notre carte sargasse Guadeloupe couvre toutes les communes littorales : Sainte-Anne, Le Gosier, Saint-François, Port-Louis, Petit-Canal, Anse-Bertrand, Morne-à-l'Eau, Le Moule, Capesterre-de-Marie-Galante, Bouillante, Deshaies, Trois-Rivières, Capesterre-Belle-Eau, Goyave, Petit-Bourg, Baillif, Vieux-Habitants, Pointe-Noire, Sainte-Rose, Lamentin. La page indique la date de la dernière observation satellite disponible (indice AFAI) ; les passages ne sont pas continus.</p>
        <h2>Alerte sargasse Guadeloupe aujourd'hui — comment ça marche</h2>
        <p>Activez les notifications push gratuites pour être informé lorsqu'une plage favorite change d'état selon les données reçues. Les notifications dépendent de la disponibilité des nouvelles observations et des permissions accordées sur votre appareil. Vous pouvez aussi <a href="/alertes/">consulter la liste des alertes sargasses actives</a>.</p>
        <h2>Iles satellites — Marie-Galante, Les Saintes, La Désirade</h2>
        <p>Marie-Galante, Les Saintes (Terre-de-Haut, Terre-de-Bas) et La Désirade sont également suivies : ces îles proches de la Guadeloupe ont souvent des conditions sargasses différentes du continent. Consultez les prévisions par plage pour préparer votre excursion en bateau.</p>
        <h2>Données satellite — pourquoi notre carte sargasses est fiable</h2>
        <p>Notre carte sargasses Guadeloupe lit l'observation AFAI (Alternative Floating Algae Index, Wang &amp; Hu 2016) distribuée par NOAA/AOML ERDDAP : composite quotidien daté, verdict suspendu au-delà de 36 h, jamais présenté comme du direct. Échelle par plage unique : AFAI &lt; 0,15 = plage propre (verte), 0,15 à 0,40 = présence modérée (orange), ≥ 0,40 = alerte rouge. Copernicus Marine fournit les courants, pas l'observation d'algues. Les prévisions combinent vent, courants et persistance des bancs observés au large.</p>
        <p>Notre réseau de surveillance sargasses dans la Caraïbe : <a href="https://sargasses-martinique.com/" rel="noopener">Martinique</a> · <a href="https://sargassumpuntacana.com/" rel="noopener">Punta Cana</a> · <a href="https://sargassumcancun.com/" rel="noopener">Cancún &amp; Riviera Maya</a> · <a href="https://sargassummiami.com/" rel="noopener">Miami &amp; Florida</a>.</p>
      </noscript>
    </div>
    <!-- Ancre teinte barre basse Safari iOS 26+ (navigateur) : force #0d1117, cache en PWA. -->
    <div id="sg-chin" aria-hidden="true"></div>
    <script>
    (function(){
      var LOCAL_KEY='sg_v';
      fetch('/version.json',{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){
        if(!d||!d.v)return;
        var cur=d.v+'|'+(d.b||'');
        var prev=localStorage.getItem(LOCAL_KEY);
        localStorage.setItem(LOCAL_KEY,cur);
        if(prev&&prev!==cur&&'caches' in window&&sessionStorage.getItem('sg_vreload')!==cur){
          sessionStorage.setItem('sg_vreload',cur);
          caches.keys().then(function(ks){
            return Promise.all(ks.map(function(k){return caches.delete(k)}));
          }).then(function(){location.reload()});
        }
      }).catch(function(){});
    })();
    if('serviceWorker' in navigator){
      window.addEventListener('load',function(){
        navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(function(reg){
          var upd=function(){try{reg.update()}catch(e){}}
          setInterval(upd,15*60*1000)
          document.addEventListener('visibilitychange',function(){if(!document.hidden)upd()})
        }).catch(function(){})
      })
    }
    </script>
  </body>
</html>
`
  fs.writeFileSync(path.join(out, 'index.html'), gpIndex, 'utf-8')
  try {
    const gpRegion = JSON.parse(fs.readFileSync(path.join(root, 'regions', 'gp.json'), 'utf8'))
    const { injectFirstPaint, readObservationIso } = require('./lib/home-first.cjs')
    const { writeCommercialPages } = require('./lib/write-commercial-pages.cjs')
    const iso = readObservationIso(root)
    const gpHtml = fs.readFileSync(path.join(out, 'index.html'), 'utf8')
    fs.writeFileSync(path.join(out, 'index.html'), injectFirstPaint(gpHtml, gpRegion, iso), 'utf8')
    writeCommercialPages(out, gpRegion, root)
    console.log('   → Guadeloupe : accueil, /offres/ et /premium/ localisés')
  } catch (e) {
    console.warn('   ⚠ pages commerciales Guadeloupe:', e.message)
  }
  console.log(`   → index.html Guadeloupe (SEO + PWA + perf parity) écrit avec script ${scriptSrc}`)
  return true
}

/**
 * Build mono-région (VITE_REGION hors mq/gp), ex: VITE_REGION=puntacana.
 * Produit <region.ftpDir>/ depuis dist/ — région-aware : aucun artefact MQ/GP
 * ne doit atterrir ici (sitemaps MQ/GP, vérifications Google/Bing de la
 * propriété MQ, images sociales/îles mq-gp, routes SEO des autres domaines,
 * _gp/, api/stripe-config.php). Le contenu HTML lui-même vient du build vite
 * région-aware (Phase 1a) ; ici on ne gère que la tuyauterie fichiers.
 */
function prepareNewRegion(region) {
  const dir = region.ftpDir
  const title = region.name
  const domain = region.domain
  const out = path.join(root, dir)
  if (fs.existsSync(out)) fs.rmSync(out, { recursive: true })

  // Exclusions : fichiers régénérés plus bas + artefacts des autres régions.
  const skip = new Set([
    ...COPY_SKIP_TOP,
    '_private', // données premium J+2-7, protégées par .htaccess côté FTP, ne doivent jamais être des assets
    'robots.txt', // régénéré pour region.domain
    'sitemap.xml', // régénéré minimal (racine seule)
    '404.html', // régénéré région-aware (celui du build partagé est MQ/GP)
    'manifest.json', // régénéré région-aware
    'version.json', // régénéré
    'api/stripe-config.php', // secrets Stripe — déployé à part (deploy-stripe-config.cjs)
    // NB : 57a7…846.txt n'est PAS une vérif Google (Google n'utilise pas le format
    // <hexkey>.txt = contenu hexkey) — c'est la CLÉ IndexNow, qui DOIT être servie à
    // la racine de CHAQUE domaine sinon submit-indexnow 403 (cas vécu : cancun/miami
    // renvoyaient le SPA HTML → soumissions rejetées). On la garde donc (pas de skip).
    'BingSiteAuth.xml', // vérification Bing de la propriété MQ (réellement MQ-only)
    // Statiques hérités MQ/GP (FR, branding Martinique) — orphelins sur les
    // domaines EN/ES : confusion de marque + duplicate FR crawlable en 200.
    'weekend.html', 'onboarding.html', 'neptunes_fury.html', 'og-weekend.png',
    // Cartes Leaflet legacy (FR « Martinique & Guadeloupe ») — orphelines crawlables
    // sur les domaines EN/ES. Consolidées vers /carte-sargasses/ sur MQ/GP (canonical),
    // jamais shippées sur les régions USD. 2026-06-16.
    'sarg_carte_satellite_app.html', 'sarg_carte_satellite_standalone.html',
    'og-image.svg', 'islands.svg', 'social-share.png',
    'mentions-legales.html', 'confidentialite.html', 'cgv.html', 'remboursement.html',
    // /confidentialite/ = doublon dossier du meme contenu FR : ses cibles et sa
    // charte (legal.css) sont purgees ci-dessous -> page non stylee + liens 404
    // mesures en prod (2026-12-11). On purge les DEUX formes, pas juste le .html.
    'confidentialite',
    'legal.css', // charte partagée des pages légales FR (MQ/GP) — orpheline sur USD
    'en', // landing /en/ « Sargassum Monitoring Martinique »
    'a-propos', // page confiance 100% FR
    // /offres/ est régénérée par région (write-commercial-pages) avant cette copie.
    'veille', // landing de capture (Funnel A) FR purgée, puis régénérée EN/ES ci-dessous (writeVeillePage) — jamais de 404 ni de FR sur les domaines USD
  ])
  for (const other of getAllRegions()) {
    if (other.id === region.id) continue
    skip.add(`sitemap-${slugify(other.name)}.xml`)
    skip.add(`social-facebook-${other.id}.png`)
    skip.add(`island-${other.id}.svg`)
    for (const route of Object.values(other.routes || {})) skip.add(route)
  }
  // Garder les dossiers de langue secondaire que CETTE région génère réellement
  // (ex. Riviera Maya /en/ : region-seo-pages y écrit son jeu de pages EN, qui a
  // écrasé la landing statique MQ public/en/). Le skip 'en' ci-dessus ne visait que
  // cette landing MQ — inexistante dès qu'une région émet son propre /en/. Même
  // oracle (region-langs.cjs) que region-seo-pages → cohérence build ↔ déploiement.
  for (const d of require('./lib/region-langs.cjs').secondaryLangDirs(region)) skip.delete(d)
  copyRecursive(dist, out, skip)
  // /a-propos/ (page confiance FR) est purgée ci-dessus, mais ses tokens
  // colors_and_type.css sont liés par les pages /pro/* (30 pages) et
  // /research/ livrées sur les domaines USD : sans ce seul fichier, elles
  // chargent un 404 text/html (erreur console MIME mesurée en prod le
  // 2026-12-21 sur puntacana/miami/cancun/tulum /pro/). On livre le CSS
  // seul, jamais la page FR (index.html reste purgé).
  {
    const cssSrc = path.join(dist, 'a-propos', 'colors_and_type.css')
    if (fs.existsSync(cssSrc)) {
      const cssDestDir = path.join(out, 'a-propos')
      fs.mkdirSync(cssDestDir, { recursive: true })
      fs.copyFileSync(cssSrc, path.join(cssDestDir, 'colors_and_type.css'))
    }
  }
  // /veille/ localisée (QA 2026-12-21 : 404 prouvé sur les 4 domaines USD,
  // la page FR étant purgée ci-dessus sans équivalent). Même page, traduite
  // EN/ES selon la région, island code régional, prix USD catalogué.
  // ATTENTION : cet appel doit vivre dans prepareNewRegion — la première
  // version (#2027) l'avait posé dans le chemin partagé MQ/GP (no-op fr),
  // /veille/ restait 404 en live malgré CI verte. Garde : qa-veille-pro.
  {
    const { writeVeillePage } = require('./lib/veille-page.cjs')
    const veille = writeVeillePage(out, region, root)
    if (veille.written) console.log(`   → /veille/ en ${veille.lang} pour ${region.domain}`)
  }
  // Pages alertes EN/ES : le préfixe de la langue primaire (/en/ Miami,
  // /es/ Tulum) est purgé ci-dessus (landing MQ) — réécriture au packaging,
  // sinon 404 live malgré génération au build (cas /veille/ #2027).
  {
    const { generateAlertsPages } = require('./lib/alerts-page.cjs')
    generateAlertsPages(region, out)
  }
  // Page /faq/ EN/ES : réécriture au packaging comme les alertes ci-dessus,
  // sinon la page build seule peut rester 404 en live (404 prouvés
  // 2026-12-22 sur les 4 domaines USD, 200 FR MQ/GP).
  {
    const { generateFaqPage } = require('./lib/faq-page.cjs')
    generateFaqPage(region, out)
  }
  const { writeCommercialPages } = require('./lib/write-commercial-pages.cjs')
  writeCommercialPages(out, region, root)
  const merciSrc = path.join(root, 'public', 'merci')
  const merciDest = path.join(out, 'merci')
  if (fs.existsSync(path.join(merciSrc, 'index.html'))) fs.cpSync(merciSrc, merciDest, { recursive: true })
  const { localizeProPricing, localizeProHome } = require('./lib/localize-pro-pricing.cjs')
  const pricing = localizeProPricing(out, region, root)
  if (pricing.copied) console.log(`   → /pro/pricing/ en ${pricing.lang} pour ${region.domain}`)
  const proHome = localizeProHome(out, region, root)
  if (proHome.copied) console.log(`   → /pro/ en ${proHome.lang} pour ${region.domain}`)
  // Pages /pro/* statiques : le lien « accueil <langue> » pointe /en/ (pro/en)
  // ou /es/ (pro/es). Sur un domaine USD dont c'est la langue PRIMAIRE, la home
  // vit à la racine et /en/ (Miami, Punta Cana) ou /es/ (Cancún, Tulum) est
  // purgé → 404 mesuré en prod le 2026-12-21 (QA liens). On repointe vers /.
  {
    const primary = (region.primaryLang === 'es' ? 'es' : 'en')
    const deadHome = `href="/${primary}/"`
    const proDir = path.join(out, 'pro')
    const walkPro = dir => {
      if (!fs.existsSync(dir)) return
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name)
        if (e.isDirectory()) walkPro(full)
        else if (e.name.endsWith('.html')) {
          const html = fs.readFileSync(full, 'utf-8')
          if (html.includes(deadHome)) fs.writeFileSync(full, html.split(deadHome).join('href="/"'))
        }
      }
    }
    walkPro(proDir)
  }
  assertWorkerAssetIgnore(out, `${region.id} Worker assets package`)

  // Pages partagees (public/about, /research, /investigacion, /for-hotels) :
  // elles codent en dur l hote MQ dans leur canonical/og/hreflang. Livrees
  // telles quelles sur un domaine USD, la page declarait un canonical
  // martinique -> Google la consolidait cote MQ (domaine jamais indexe).
  // On reecrit l hote vers le domaine de la region + on purge les hreflang
  // orphelins. MQ/GP : ce bloc n est jamais atteint (chemin heritage).
  {
    const { rewriteSharedSeoHost } = require('./lib/rewrite-shared-seo.cjs')
    const r = rewriteSharedSeoHost(out, region)
    if (r.files) console.log(`   → canonical hote region (${title}) : ${r.files} fichier(s), ${r.droppedAlts} hreflang orphelin(s) retire(s)`)
  }

  // og:image région-aware : remplace og-image.png (visuel FR "Martinique &
  // Guadeloupe") par le visuel de la région généré par generate-og-images.cjs.
  // URL stable /og-image.png — pas d'invalidation des caches FB/WhatsApp.
  const regionOg = path.join(root, 'regions', 'og', `og-image-${region.id}.png`)
  if (fs.existsSync(regionOg)) {
    fs.copyFileSync(regionOg, path.join(out, 'og-image.png'))
    console.log(`   → og-image.png région-aware (${region.id})`)
  }

  // Photos plages : ne garder que celles de la région — public/beaches pèse
  // ~55MB toutes régions confondues, inutile d'uploader les photos MQ/GP ici.
  const beachesImgDir = path.join(out, 'beaches')
  if (fs.existsSync(beachesImgDir)) {
    const ownIds = new Set((region.beaches || []).map(b => b.id))
    let removedImgs = 0
    for (const f of fs.readdirSync(beachesImgDir)) {
      const full = path.join(beachesImgDir, f)
      // Les sous-dossiers sont les PAGES /beaches/<slug>/ du générateur SEO
      // région — ne purger que les fichiers images hors-région.
      if (fs.statSync(full).isDirectory()) continue
      // L'index parent /beaches/ est une page HTML SEO, pas une photo hors-région.
      // Le préserver avant le filtre qui ne doit retirer que les fichiers média.
      if (f === 'index.html') continue
      const m = f.match(/^gplace-([a-z]{2}\d+)(?:-\d+w)?\.(?:jpg|webp)$/)
      if (m && ownIds.has(m[1])) continue
      fs.rmSync(full)
      removedImgs++
    }
    if (removedImgs) console.log(`   → photos plages hors-région supprimées (${title}): ${removedImgs}`)
  }

  filterHeroLoops(out, new Set((region.beaches || []).map(b => (b.id.match(/^[a-z]+/) || [])[0]).filter(Boolean)), title)

  // Articles éditoriaux : ne garder que ceux de la région (mêmes raisons que
  // le filtre cross-island du build partagé : canonical + duplicate content).
  const articlesDir = path.join(out, 'articles')
  const articlesIndexPath = path.join(articlesDir, 'index.json')
  const ownIsland = (region.beachFilter && region.beachFilter.island) || region.id
  if (fs.existsSync(articlesIndexPath)) {
    try {
      const idx = JSON.parse(fs.readFileSync(articlesIndexPath, 'utf-8'))
      let removed = 0
      const kept = []
      for (const art of idx.articles || []) {
        if (art.island === ownIsland) { kept.push(art); continue }
        const artDir = path.join(articlesDir, art.slug)
        if (fs.existsSync(artDir)) {
          fs.rmSync(artDir, { recursive: true })
          removed++
        }
      }
      fs.writeFileSync(articlesIndexPath, JSON.stringify({ ...idx, articles: kept }, null, 2))
      if (removed > 0) console.log(`   → articles hors-région supprimés (${title}): ${removed}`)
    } catch (e) { console.warn(`   → articles filter skipped (${title}):`, e.message) }
  }

  // Pages plages : ne garder que les plages de la région.
  const plagesDir = path.join(out, 'plages')
  const regionSlugs = beachSlugsFor(region)
  if (fs.existsSync(plagesDir)) {
    let removed = 0
    for (const entry of fs.readdirSync(plagesDir)) {
      const full = path.join(plagesDir, entry)
      if (!fs.statSync(full).isDirectory()) continue // keep plages/index.html
      if (!regionSlugs.has(entry)) {
        fs.rmSync(full, { recursive: true })
        removed++
      }
    }
    const kept = fs.readdirSync(plagesDir).filter(e => fs.statSync(path.join(plagesDir, e)).isDirectory()).length
    console.log(`   → plages filtrées (${title}): ${kept} gardées, ${removed} supprimées`)
  }

  // OneSignal : même patch que le build partagé, avec l'app ID de la région.
  const onesignalAppId = region.onesignalAppId || ''
  if (!onesignalAppId || onesignalAppId.startsWith('TBD')) {
    console.warn(`   ⚠ onesignalAppId non provisionné pour ${region.id} — placeholder laissé tel quel`)
  } else {
    const filesToPatch = [
      'index.html',
      'sarg_carte_satellite_app.html',
      'sarg_carte_satellite_standalone.html',
      'config/push.js',
    ]
    for (const relPath of filesToPatch) {
      const filePath = path.join(out, relPath)
      if (fs.existsSync(filePath)) {
        let content = fs.readFileSync(filePath, 'utf-8')
        if (content.includes(OLD_ONESIGNAL_APP_ID)) {
          content = content.replace(new RegExp(OLD_ONESIGNAL_APP_ID, 'g'), onesignalAppId)
          fs.writeFileSync(filePath, content, 'utf-8')
          console.log(`   → OneSignal appId patché dans ${relPath} (${title})`)
        }
      }
    }
  }

  // robots.txt pour le domaine de la région
  const robotsTxt = `User-agent: *
Allow: /
Disallow: /neptunes_fury.html

Sitemap: https://${domain}/sitemap.xml
`
  fs.writeFileSync(path.join(out, 'robots.txt'), robotsTxt, 'utf-8')
  console.log(`   → robots.txt (${domain})`)

  // sitemap.xml : le générateur SEO région (region-seo-pages.cjs, closeBundle
  // vite) écrit un sitemap complet dans dist/ avec le bon domaine — on le
  // reprend tel quel. Fallback minimal (racine seule) si absent.
  const today = new Date().toISOString().slice(0, 10)
  const distSitemap = path.join(dist, 'sitemap.xml')
  let sitemapDone = false
  if (fs.existsSync(distSitemap)) {
    const sm = fs.readFileSync(distSitemap, 'utf-8')
    if (sm.includes(`https://${domain}/`)) {
      fs.copyFileSync(distSitemap, path.join(out, 'sitemap.xml'))
      const n = (sm.match(/<loc>/g) || []).length
      console.log(`   → sitemap.xml complet (${domain}, ${n} URLs)`)
      sitemapDone = true
    }
  }
  if (!sitemapDone) {
    // Fallback : regions/seo-content/<id>.json absent ⇒ le générateur SEO
    // region-seo-pages n'écrit aucun dist/sitemap.xml. On n'invente PAS de
    // contenu éditorial, mais on liste les pages qui existent RÉELLEMENT dans
    // le dossier déployé. Le fallback « racine seule » laissait /sitemap.xml
    // en 404 (0 URL) ou en 1 URL alors que robots.txt le publiait — c'était
    // précisément l'état de tulum le 07/10/2026.
    // APPARTENANCE A LA REGION (fallback sitemap) : une page n entre dans le
// sitemap que si (a) son canonical ne pointe pas vers un AUTRE domaine — les
// pages FR heritees de public/ (about, research, for-hotels...) sont
// canoniquees vers sargasses-martinique.com, Google les consolide cote MQ :
// les annoncer ici = crawl gaspille + contenu etranger publie sur un domaine
// EN/ES ; et (b) sa langue est emise par la region.
// Constat live 2026-10-22 : le sitemap de secours de Tulum listait 21 URLs
// dont 8 pages FR/MQ/GP et 2 articles d autres iles, et aucune fiche regionale.
// Langues acceptees : celles emises par la region + en/es, car les
// generateurs produisent volontairement /reliability/ (EN) et /fiabilidad/ (ES)
// sur une region a primaire ES (ex. tulum). Seul le FR (et le reste) est
// etranger : les pages FR heritees de public/ sont ainsi ecartees.
const _regionLangs = new Set([...require('./lib/region-langs.cjs').emittedLangs(region), 'en', 'es'])
const _pageBelongsToRegion = (html) => {
  const canon = (html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) || [])[1]
    || (html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i) || [])[1]
  // Page de redirection pure (meta refresh) : aucun contenu a indexer.
  if (/<meta[^>]+http-equiv=["']?refresh/i.test(html)) return false
  if (canon) {
    try { if (new URL(canon).host !== domain) return false } catch (_) { return false }
  }
  const lang = (html.match(/<html[^>]+lang=["']([^"']+)["']/i) || [])[1]
  if (lang) return _regionLangs.has(String(lang).toLowerCase().slice(0, 2))
  return true
}
const SKIP_DIRS = new Set([
      'api', 'assets', 'config', 'data', 'fonts', 'images', 'img', 'audio',
      'confirme', 'pro', 'jeu', 'widget', 'videos', 'themes-lab',
      'cine-atlas', 'scene-atlas', 'veilleur-mvp', 'veilleur-studio',
      'expansion-survey',
    ])
    const SKIP_TOP_FILES = new Set(['404.html', 'neptunes_fury.html', 'comic-cartes.html'])

    const urls = []
    const walk = (dir, segs) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        if (SKIP_DIRS.has(entry.name)) continue
        const next = [...segs, entry.name]
        const child = path.join(dir, entry.name)
        const idx = path.join(child, 'index.html')
        if (fs.existsSync(idx)) {
          const html = fs.readFileSync(idx, 'utf8')
          if (_pageBelongsToRegion(html)) urls.push({ path: `/${next.join('/')}/`, depth: next.length })
        }
        walk(child, next)
      }
    }
    walk(out, [])
    for (const f of fs.readdirSync(out, { withFileTypes: true })) {
      if (f.isFile() && /\.html$/i.test(f.name) && !SKIP_TOP_FILES.has(f.name)) {
        if (/^google[0-9a-f]+\.html$/i.test(f.name)) continue
        if (f.name === 'index.html') urls.push({ path: '/', depth: 0 })
        else urls.push({ path: `/${f.name}`, depth: 1 })
      }
    }

    urls.sort((a, b) => a.path.localeCompare(b.path))
    const entries = urls.map((u) => `  <url>
    <loc>https://${domain}${u.path}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>${u.depth === 0 ? '1.0' : u.depth <= 1 ? '0.8' : '0.6'}</priority>
  </url>`)
    const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>
`
    fs.writeFileSync(path.join(out, 'sitemap.xml'), sitemapXml, 'utf-8')
    console.log(`   → sitemap.xml généré depuis les pages réelles (${domain}, ${urls.length} URLs)`)
    if (urls.length < 5) {
      console.warn(`   ! sitemap très court (${urls.length} URLs) — vérifie regions/seo-content/${region.id}.json`)
    }
  }

  // 404.html région-aware : celui du build partagé est bi-île MQ/GP → on
  // le localise via scripts/lib/localize-404.cjs (dictionnaires EN/ES ancrés
  // sur public/404.html + garde fail-loud). FR = comportement historique.
  const distNotFound = path.join(dist, '404.html')
  if (fs.existsSync(distNotFound)) {
    const html = fs.readFileSync(distNotFound, 'utf-8')
    const { localize404 } = require('./lib/localize-404.cjs')
    fs.writeFileSync(path.join(out, '404.html'), localize404(html, region, title), 'utf-8')
    console.log(`   → 404.html région-aware (${title})`)
  }

  // manifest.json région-aware (base = manifest du build, surcharge branding)
  const distManifest = path.join(dist, 'manifest.json')
  if (fs.existsSync(distManifest)) {
    const base = JSON.parse(fs.readFileSync(distManifest, 'utf-8'))
    const es = region.primaryLang === 'es'
    const manifest = {
      ...base,
      name: es ? `Sargazo ${title}` : `Sargassum ${title}`,
      short_name: es ? `Sargazo ${title}` : `Sargassum ${title}`,
      description: region.primaryLang === 'fr'
        ? `Dernières observations satellitaires publiées pour les plages de ${title}. Vérifiez l'horodatage et le niveau de confiance avant de vous déplacer.`
        : es
          ? `Últimas observaciones satelitales publicadas para las playas de ${title}. Comprueba la hora de observación y el nivel de confianza antes de desplazarte.`
          : `Latest published satellite observations for ${title} beaches. Check the observation time and confidence before travelling.`,
      lang: region.primaryLang || 'en',
      // Chrome de l'app = TOUJOURS sombre #0d1117 (= html + #sg-chin + background_color + meta
      // theme-color posé en JS). On NE prend PAS brand.primary : sinon la barre système mobile
      // (nav bar Android en bas, barre navigateur) se teinte de la couleur de marque (bleu #0EA5E9)
      // ou de l'orange du manifest de base → flash coloré « en bas » au démarrage. Sombre partout.
      theme_color: '#0d1117',
    }
    // Shortcuts hérités MQ/GP : libellés FR vers /carte-sargasses/ et /previsions/
    // qui n'existent pas sur les nouvelles régions (SPA mono-page) → 404 PWA.
    delete manifest.shortcuts
    fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8')
    console.log(`   → manifest.json région-aware (${title})`)
  }

  // version.json doit rester celui du build courant : son b hashé doit matcher
  // le CACHE_NAME du sw.js copié depuis le même dist/. Ne pas le régénérer depuis
  // la version flotte, sinon un build régional peut recevoir le hash d'une autre région.
  const version = copyStampedVersion(out)
  console.log(`   → version.json préservé depuis dist/ (${version.v}, b=${version.b})`)

  // Données sargasses : le front fetche /api/copernicus/sargassum.json (chemin
  // racine, codé en dur). Le dist/ partagé y met les plages MQ/GP → on écrase
  // ce fichier par les données de la région (public/api/copernicus/<id>/) pour
  // que la racine du domaine serve les bonnes plages. Sans ça, le garde
  // anti-données-étrangères du front (ids non concordants) retombe sur les
  // statuts placeholder du JSON région. history.json idem.
  const regionDataDir = path.join(root, 'public', 'api', 'copernicus', region.id)
  const outCopernicus = path.join(out, 'api', 'copernicus')
  if (fs.existsSync(path.join(regionDataDir, 'sargassum.json'))) {
    fs.mkdirSync(outCopernicus, { recursive: true })
    // Purge d'abord les sous-dossiers d'AUTRES régions + les overlays carte
    // MQ/GP copiés depuis dist/ : sans remplacement régional, ils afficheraient
    // les bancs/grille de Martinique sur la carte PC. caribbean-afai.json est
    // conservé : couche AFAI à l'échelle du bassin, pertinente partout.
    //
    // INVARIANT de packaging : n'entre dans cette liste qu'un fichier qui possède
    // AU MOINS une variante régionale (public/api/copernicus/<region>/<fichier>),
    // parce que la boucle ci-dessous ne re-pose QUE les fichiers présents dans
    // public/api/copernicus/<region.id>/ — tout le reste vient de dist/ et n'est
    // jamais réinjecté. Purger un artefact GLOBAL le supprime donc du domaine.
    // C'est exactement le bug qui a mis /api/copernicus/track-record.json en 404
    // sur 4 des 6 domaines (paywall sans preuve de fiabilité) : 2bc0ddc23 avait
    // classé track-record.json, forecast-archive.json et forecast-accuracy.json
    // comme overlays régionaux alors qu'ils sont globaux (une seule copie à la
    // racine de public/api/copernicus/, régions couvertes : mq/gp).
    const REGION_SPECIFIC_OVERLAYS = ['sargassum-banks.json', 'sargassum-grid.json']
    const copernicusRoot = path.join(root, 'public', 'api', 'copernicus')
    for (const entry of REGION_SPECIFIC_OVERLAYS) {
      const hasRegionalVariant = fs.readdirSync(copernicusRoot, { withFileTypes: true })
        .some((d) => d.isDirectory() && fs.existsSync(path.join(copernicusRoot, d.name, entry)))
      if (!hasRegionalVariant) {
        throw new Error(`prepare-ftp: '${entry}' est classé overlay régional mais n'a aucune variante dans public/api/copernicus/<region>/ — c'est un artefact global, le retirer de REGION_SPECIFIC_OVERLAYS (sinon il est purgé de dist/ puis jamais re-posé → 404 sur le domaine)`)
      }
    }
    for (const entry of fs.readdirSync(outCopernicus)) {
      const full = path.join(outCopernicus, entry)
      if (fs.statSync(full).isDirectory()) { fs.rmSync(full, { recursive: true }); continue }
      if (REGION_SPECIFIC_OVERLAYS.includes(entry)) fs.rmSync(full)
    }
    // Puis sert les fichiers RÉGIONAUX à la racine du domaine — y compris les
    // bancs/grille régionaux (pipeline étape 8) quand ils existent. MapView
    // gère toujours leur absence (catch → pas d'overlay) sans casser la carte.
    for (const f of ['sargassum.json', 'history.json', 'sargassum-banks.json', 'sargassum-grid.json']) {
      const src = path.join(regionDataDir, f)
      if (!fs.existsSync(src)) continue
      const dest = path.join(outCopernicus, f)

      // Regional static payloads are copied to the deployed root path. Refresh only
      // freshness metadata at packaging time; never change levels, scores or forecasts.
      if (f === 'sargassum.json') {
        try {
          const payload = JSON.parse(fs.readFileSync(src, 'utf-8'))
          if (payload && payload.source === 'erddap-live') {
            refreshSatellitePayload(payload)
            fs.writeFileSync(dest, JSON.stringify(payload), 'utf-8')
            continue
          }
        } catch (error) {
          console.warn(`   ⚠ fraîcheur régionale non recalculée (${region.id}): ${error.message}`)
        }
      }
      fs.copyFileSync(src, dest)
    }
    // Gating J+2→J+7 : le purge ci-dessus a supprimé le _private/ MQ venu de dist/.
    // On (re)pose le _private/ RÉGIONAL (prévision complète + .htaccess Deny) sinon
    // forecast.php de la région renverrait 503 → premium USD privé de ses J+2-7.
    const regPriv = path.join(regionDataDir, '_private')
    if (fs.existsSync(path.join(regPriv, 'forecast-full.json'))) {
      const outPriv = path.join(outCopernicus, '_private')
      fs.mkdirSync(outPriv, { recursive: true })
      fs.copyFileSync(path.join(regPriv, 'forecast-full.json'), path.join(outPriv, 'forecast-full.json'))
      const htSrc = path.join(regPriv, '.htaccess')
      if (fs.existsSync(htSrc)) fs.copyFileSync(htSrc, path.join(outPriv, '.htaccess'))
      else fs.writeFileSync(path.join(outPriv, '.htaccess'), 'Require all denied\n')
    }
    console.log(`   → data sargasses région servie à la racine (${region.id}/ → api/copernicus/, overlays carte MQ/GP purgés, artefacts globaux (track-record/forecast-*) conservés, banks/grid régionaux si présents, _private/ gaté si présent)`)
  } else {
    console.warn(`   ⚠ pas de public/api/copernicus/${region.id}/sargassum.json — lance d'abord node scripts/fetch-sargassum-live.cjs`)
  }

  // api/ : mêmes endpoints PHP que MQ/GP, copiés depuis public/api/ —
  // SAUF stripe-config.php et mollie-config.php (gitignorés, déployés à part).
  const apiSrc = path.join(root, 'public', 'api')
  if (fs.existsSync(apiSrc)) {
    for (const name of fs.readdirSync(apiSrc)) {
      if (!name.endsWith('.php') || name === 'stripe-config.php' || name === 'mollie-config.php') continue
      fs.mkdirSync(path.join(out, 'api'), { recursive: true })
      fs.copyFileSync(path.join(apiSrc, name), path.join(out, 'api', name))
    }
  }
  // Ceinture + bretelles : jamais de stripe-config.php ni mollie-config.php dans un dossier FTP neuf.
  const strayStripeConfig = path.join(out, 'api', 'stripe-config.php')
  if (fs.existsSync(strayStripeConfig)) fs.rmSync(strayStripeConfig)
  const strayMollieConfig = path.join(out, 'api', 'mollie-config.php')
  if (fs.existsSync(strayMollieConfig)) fs.rmSync(strayMollieConfig)

  // README + BUILD.txt (mêmes repères que MQ/GP)
  const readme = `# Upload FTP ${title} — Sargassum

Contenu prêt à envoyer sur le serveur FTP (${domain}).

1. En local : VITE_REGION=${region.id} npm run build puis VITE_REGION=${region.id} node scripts/prepare-ftp.cjs
2. Envoie sur le FTP **tout le contenu** du dossier ${dir}/ (ce dossier), en remplaçant l'existant.
3. Config Stripe à part : node scripts/deploy-stripe-config.cjs (jamais via ce dossier).
`
  fs.writeFileSync(path.join(out, 'LISEZMOI-FTP.txt'), readme.replace(/\n/g, '\r\n'), 'utf-8')
  const buildInfo = `Build: ${new Date().toISOString()}
Généré par: VITE_REGION=${region.id} npm run build && VITE_REGION=${region.id} node scripts/prepare-ftp.cjs
À envoyer: tout le contenu de ce dossier sur le FTP (remplacer l'existant).
`
  fs.writeFileSync(path.join(out, 'BUILD.txt'), buildInfo, 'utf-8')

  console.log(`OK: ${dir}/ créé (contenu de dist/ + LISEZMOI-FTP.txt)`)
  console.log('')
  console.log(`   → ${title} : envoie le contenu de ${dir}/ sur le FTP (pas une vieille zip).`)
}

