'use strict'

/**
 * beach-alias-redirects.cjs — alias 301 des fiches plage pour Cloudflare Pages.
 *
 * Contexte (mesuré live 2026-12-19) : les fiches canoniques existent sur les
 * 6 domaines (/plages/<slug>/ MQ+GP, /beaches/<slug>/ EN, /playas/<slug>/ ES,
 * canonical/title/og/twitter corrects, présentes au sitemap), mais les formes
 * plausibles /plage/salines/, /plage/plage-des-salines/, /plages/salines/
 * renvoient 404. Les 114 règles 301 de public/.htaccess sont INERTES en prod :
 * le statique est servi par Cloudflare Pages (public/_headers y est honoré),
 * qui ignore .htaccess. Le mécanisme natif est dist/_redirects, généré ici au
 * build (source = listes de plages, jamais une copie figée qui dérive).
 *
 * Règles émises par plage et par langue émise :
 *   /<singulier>/<slug>/  → /<pluriel>/<slug>/   (plage/beach/playa)
 *   /<singulier>/<court>/ → /<pluriel>/<slug>/   (court = slug sans préfixe
 *   /<pluriel>/<court>/   → /<pluriel>/<slug>/    plage-des-/anse-/playa-/…)
 * + les alias historiques .htaccess dont la cible est une fiche de CE domaine
 * (les autres règles .htaccess restent hors périmètre).
 *
 * Garde-fous : un alias égal à une URL canonique n'est jamais émis (pas
 * d'ombre sur une vraie page, zones côtières incluses si passées en
 * reservedPaths) ; un alias revendiqué par deux fiches différentes est
 * abandonné (ambigu — mieux vaut un 404 honnête qu'une mauvaise plage) ;
 * aucun doublon indexable n'est créé : ce sont des 301 vers l'unique
 * canonical, jamais des pages.
 */

const SHORT_PREFIXES = [
  'plage-des-', 'plage-de-la-', 'plage-de-', 'plage-du-', 'plage-',
  'anse-', 'playa-de-', 'playa-', 'les-', 'le-', 'la-',
]

function shortSlug(slug) {
  if (!slug || typeof slug !== 'string') return ''
  let s = slug
  for (const p of SHORT_PREFIXES) {
    if (s.startsWith(p) && s.length > p.length) { s = s.slice(p.length); break }
  }
  if (s.endsWith('-beach') && s.length > 6) s = s.slice(0, -6)
  return s === slug || s.length < 3 ? '' : s
}

/**
 * entries: [{ canonical: '/plages/plage-des-salines/', aliases: [...] }]
 * reservedPaths: chemins réels à ne jamais rediriger (hubs, zones…).
 * Retourne le texte _redirects (règles triées, déterministe).
 */
function buildAliasRedirects(entries, reservedPaths = []) {
  const canonicals = new Set(entries.map(e => e.canonical))
  const reserved = new Set(reservedPaths)
  const claims = new Map() // alias -> Set(canonical)
  for (const e of entries) {
    for (const alias of e.aliases || []) {
      if (!alias || alias === e.canonical) continue
      if (!claims.has(alias)) claims.set(alias, new Set())
      claims.get(alias).add(e.canonical)
    }
  }
  const lines = []
  for (const alias of [...claims.keys()].sort()) {
    const targets = claims.get(alias)
    if (targets.size !== 1) continue // ambigu → abandonné
    if (canonicals.has(alias) || reserved.has(alias)) continue
    lines.push(`${alias} ${[...targets][0]} 301`)
  }
  return lines.length ? lines.join('\n') + '\n' : ''
}

/**
 * Entrées alias pour une liste de plages {slug} et les dossiers émis.
 * dirs: [{ prefix: ''|'/en'|'/es', plural: 'plages'|'beaches'|'playas',
 *          singular: 'plage'|'beach'|'playa' }]
 */
function beachAliasEntries(beaches, dirs) {
  const entries = []
  for (const b of beaches || []) {
    if (!b || !b.slug) continue
    const short = shortSlug(b.slug)
    for (const d of dirs || []) {
      const canonical = `${d.prefix}/${d.plural}/${b.slug}/`
      const aliases = [`${d.prefix}/${d.singular}/${b.slug}/`]
      if (short) {
        aliases.push(`${d.prefix}/${d.singular}/${short}/`)
        aliases.push(`${d.prefix}/${d.plural}/${short}/`)
      }
      entries.push({ canonical, aliases })
    }
  }
  return entries
}

/**
 * Alias historiques public/.htaccess : seules les règles littérales simples
 * `RewriteRule ^<path>/?$ /plages/<slug>/ [R=301,L]` dont la cible est une
 * fiche canonique de CE domaine (validCanonicals) sont reprises. Tout le
 * reste (www/https, SPA fallback, cibles non-fiche) est ignoré ici.
 */
function parseLegacyHtaccessBeachRedirects(text, validCanonicals) {
  const valid = new Set(validCanonicals || [])
  const entries = []
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^RewriteRule\s+\^([A-Za-z0-9._/-]+?)\/\?\$\s+(\/plages\/[A-Za-z0-9-]+\/)\s+\[[^\]]*R=301/)
    if (!m) continue
    const alias = '/' + m[1].replace(/^\/+|\/+$/g, '') + '/'
    const canonical = m[2]
    if (!valid.has(canonical)) continue
    entries.push({ canonical, aliases: [alias] })
  }
  return entries
}


/** Alias confiance : formes courtes / cross-domaine qui renvoyaient 404 live
 * (mesure 2026-12-28 : /methode/ et /bulletin/ 404 sur les 6 domaines,
 * /methode-carte/ 404 sur les domaines USD, bulletin de l'autre ile 404).
 * 301 vers la page canonique reelle du domaine, jamais de page dupliquee. */
function trustAliasEntries(regionId, primaryLang) {
  if (regionId === 'mq') return [
    { canonical: '/methode-carte/', aliases: ['/methode/', '/methodology/', '/metodologia/'] },
    { canonical: '/bulletin-sargasses-martinique/', aliases: ['/bulletin/'] },
    { canonical: 'https://sargasses-guadeloupe.com/bulletin-sargasses-guadeloupe/', aliases: ['/bulletin-sargasses-guadeloupe/'] },
  ]
  if (regionId === 'gp') return [
    { canonical: '/methode-carte/', aliases: ['/methode/', '/methodology/', '/metodologia/'] },
    { canonical: '/bulletin-sargasses-guadeloupe/', aliases: ['/bulletin/'] },
    { canonical: 'https://sargasses-martinique.com/bulletin-sargasses-martinique/', aliases: ['/bulletin-sargasses-martinique/'] },
  ]
  const method = primaryLang === 'es' ? '/metodologia/' : '/methodology/'
  return [
    { canonical: method, aliases: ['/methode/', '/methode-carte/', '/previsions-methode/'] },
    { canonical: '/', aliases: ['/bulletin/'] },
  ]
}

module.exports = { shortSlug, buildAliasRedirects, beachAliasEntries, parseLegacyHtaccessBeachRedirects, trustAliasEntries }
