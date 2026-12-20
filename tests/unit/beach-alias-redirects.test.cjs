'use strict'

/**
 * MVP fiches plage (2026-12-19) — garde-fous :
 *  1. Alias 301 Cloudflare Pages (_redirects généré au build) : les formes
 *     /plage/<slug>/, /plage/<court>/, /plages/<court>/ (et beach/playa)
 *     pointent vers l'unique fiche canonique ; jamais d'alias ambigu, jamais
 *     d'ombre sur une vraie page (hub/zones), alias .htaccess historiques
 *     repris seulement si la cible est une fiche du domaine (.htaccess est
 *     inerte sur Cloudflare Pages — mesuré live : /plage/salines/ = 404).
 *  2. Fiche complète : « Dernier statut observé » ne rend JAMAIS
 *     « Chargement… » (statut réel dérivé, sinon « non validé »), le snapshot
 *     fiche ouverte se rafraîchit à l'hydratation, lien permanent réel et
 *     URL synchronisée (replaceState, rollback ?beachurl=0).
 */

const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..', '..')
const { shortSlug, buildAliasRedirects, beachAliasEntries, parseLegacyHtaccessBeachRedirects } =
  require(path.join(ROOT, 'scripts/lib/beach-alias-redirects.cjs'))

const failures = []
function check(name, cond, detail) {
  if (!cond) { failures.push(name); console.error(`  FAIL: ${name} — ${detail}`) }
  else console.log(`  ok: ${name}`)
}

const slugify = n => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const ALL = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/beaches-list.json'), 'utf8'))
const htaccess = fs.readFileSync(path.join(ROOT, 'public/.htaccess'), 'utf8')

// ── 1. Alias MQ/GP sur données réelles ─────────────────────────────────────
for (const [island, probe] of [['mq', '/plage/salines/ /plages/plage-des-salines/ 301'],
                               ['gp', '/plage/bois-jolan/ /plages/plage-bois-jolan/ 301']]) {
  const beaches = ALL.filter(b => b.island === island).map(b => ({ slug: slugify(b.name) }))
  const entries = beachAliasEntries(beaches, [{ prefix: '', plural: 'plages', singular: 'plage' }])
  const legacy = parseLegacyHtaccessBeachRedirects(htaccess, entries.map(e => e.canonical))
  const txt = buildAliasRedirects([...entries, ...legacy], ['/plages/'])
  check(`${island} : alias forme plausible présent (${probe.split(' ')[0]})`, txt.includes(probe), 'règle absente')
  check(`${island} : alias singulier slug complet`, txt.includes(
    island === 'mq' ? '/plage/plage-des-salines/ /plages/plage-des-salines/ 301'
                    : '/plage/plage-bois-jolan/ /plages/plage-bois-jolan/ 301'), 'règle absente')
  const lines = txt.trim().split('\n')
  const aliases = lines.map(l => l.split(' ')[0])
  check(`${island} : aucun alias en double`, new Set(aliases).size === aliases.length, 'doublon')
  const canonicals = new Set(entries.map(e => e.canonical))
  check(`${island} : aucun alias n'écrase une fiche canonique`,
    aliases.every(a => !canonicals.has(a)), 'ombre sur canonical')
  check(`${island} : toutes les cibles sont des fiches du domaine`,
    lines.every(l => canonicals.has(l.split(' ')[1])), 'cible hors domaine')
  check(`${island} : legacy .htaccess repris (>0)`, legacy.length > 0, 'aucun legacy')
}
// Legacy d'un domaine ne fuit pas sur l'autre (cible GP absente des règles MQ)
{
  const mq = beachAliasEntries(ALL.filter(b => b.island === 'mq').map(b => ({ slug: slugify(b.name) })),
    [{ prefix: '', plural: 'plages', singular: 'plage' }])
  const legacyMq = parseLegacyHtaccessBeachRedirects(htaccess, mq.map(e => e.canonical))
  check('legacy MQ : aucune cible Guadeloupe (bois-jolan/malendure)',
    legacyMq.every(e => !/bois-jolan|malendure/.test(e.canonical)), JSON.stringify(legacyMq.slice(0, 3)))
}

// ── 2. Alias EN/ES (régions) ───────────────────────────────────────────────
{
  const entries = beachAliasEntries([{ slug: 'south-beach' }, { slug: 'playa-delfines' }], [
    { prefix: '', plural: 'beaches', singular: 'beach' },
    { prefix: '/es', plural: 'playas', singular: 'playa' },
  ])
  const txt = buildAliasRedirects(entries)
  check('EN : /beach/south-beach/ → /beaches/south-beach/',
    txt.includes('/beach/south-beach/ /beaches/south-beach/ 301'), txt)
  check('ES : /es/playa/delfines/ → /es/playas/playa-delfines/',
    txt.includes('/es/playa/delfines/ /es/playas/playa-delfines/ 301'), txt)
  check('shortSlug : plage-des-salines → salines', shortSlug('plage-des-salines') === 'salines', shortSlug('plage-des-salines'))
  check('shortSlug : slug sans préfixe inchangé → vide', shortSlug('anse-noire') === 'noire' && shortSlug('tartane') === '', 'court inattendu')
}

// ── 3. Ambiguïté / réservés : jamais de mauvaise plage ─────────────────────
{
  const txt = buildAliasRedirects([
    { canonical: '/plages/plage-a/', aliases: ['/plage/commun/', '/plages/zone-x/'] },
    { canonical: '/plages/plage-b/', aliases: ['/plage/commun/'] },
  ], ['/plages/zone-x/'])
  check('alias ambigu abandonné (404 honnête plutôt que mauvaise plage)', !txt.includes('commun'), txt)
  check('alias réservé (zone) jamais émis', !txt.includes('zone-x'), txt)
}

// ── 4. Fiche : jamais « Chargement… » comme dernier statut ─────────────────
const src = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
check('validBeachStatus dérive le statut de l AFAI, null sinon',
  /function validBeachStatus\(beach\)\{[\s\S]*?statusFromAfai\(beach\.afai\)[\s\S]*?return null/.test(src),
  'helper absent ou incomplet')
check('libellé dernier statut : réel ou « non validé », jamais _loading',
  /const lastObservedStatusLabel = _validSatStatus[\s\S]*?"non validé"/.test(src) &&
  !/lastObservedStatusLabel = \(ST\[_satStatus\] \|\| ST\._loading\)/.test(src),
  'ancien libellé Chargement… encore possible')
check('snapshot fiche rafraîchi à l hydratation (selectedBeach + comicBeach)',
  /refresh\(selectedBeach,setSelectedBeach\)/.test(src) && /refresh\(comicBeach,setComicBeach\)/.test(src),
  'refresh absent')
check('lien permanent réel dans la fiche (a href canonique)',
  /data-testid="beach-sheet-permanent-link"/.test(src) && /href=\{_fichePageUrl\(beach\)\}/.test(src),
  'lien permanent absent')
check('URL modale synchronisée (replaceState + rollback ?beachurl=0)',
  /beachurl=0/.test(src) && /history\.replaceState\(window\.history\.state,"",u\.pathname/.test(src),
  'sync URL absente')

// ── 5. Branchement build : _redirects MQ + miroir GP + régions ─────────────
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
check('vite : dist/_redirects (MQ/régions) généré au build',
  /resolve\(outDir, '_redirects'\)/.test(vite), 'écriture _redirects absente')
check('vite : dist/_gp/_redirects (miroir GP overlay prepare-ftp)',
  /resolve\(outDir, '_gp', '_redirects'\)/.test(vite), 'miroir GP absent')

if (failures.length) {
  console.error(`\nBEACH_ALIAS_REDIRECTS: ${failures.length} échec(s)`)
  process.exit(1)
}
console.log('\nBEACH_ALIAS_REDIRECTS_TESTS PASS')
