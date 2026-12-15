#!/usr/bin/env node
'use strict'
/**
 * cross-domain-drops-single-source.test.cjs - MQ_ONLY / GP_ONLY n'ont qu'UNE
 * source : scripts/lib/cross-domain-drops.cjs (vite build + prepare-ftp +
 * purge serveur).
 *
 * DÉFAUT MESURÉ (avant 2026-12-12) : vite.config.js gardait une copie inline
 * des deux listes en plus du module partagé par prepare-ftp et la purge
 * serveur. Une page ajoutée d'un seul côté rouvrait soit un 404 de lien
 * interne au build, soit un résidu cross-domain indexable sur le serveur
 * (blocker historique « Discovered, currently not indexed » du module).
 *
 * Contrat verrouillé ici :
 *   1. le module exporte les slugs canoniques des deux îles + les communes
 *      générées (commune-seo-pages.cjs) ;
 *   2. aucun slug n'est dans les DEUX listes (sinon la page serait supprimée
 *      des deux domaines) et aucune liste n'a de doublon ;
 *   3. le mapping par région est exact (gp -> MQ_ONLY, mq -> GP_ONLY, USD ->
 *      rien) ;
 *   4. vite.config.js consomme le module et ne réintroduit AUCUNE copie
 *      inline ; prepare-ftp.cjs et purge-cross-domain-residues.cjs aussi.
 *
 * Mutations testées manuellement : retirer 'algues-guadeloupe' du module ->
 * échec 1 ; ajouter 'saison-sargasses-martinique' aux deux listes -> échec 2 ;
 * réintroduire la liste inline dans vite.config.js -> échec 4.
 */

const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const { MQ_ONLY, GP_ONLY, crossDomainDropsFor } = require(path.join(ROOT, 'scripts/lib/cross-domain-drops.cjs'))
const { communeSlugsByIsland } = require(path.join(ROOT, 'scripts/lib/commune-seo-pages.cjs'))

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

// Slugs canoniques historiques (contrat SEO : pages servies sur UNE île).
const CANONICAL_MQ = [
  'saison-sargasses-martinique', 'sargasses-martinique-cette-semaine',
  'meteo-sargasses-martinique', 'meilleures-plages-martinique-sargasses',
  'en/best-beaches-martinique', 'bulletin-sargasses-martinique',
  'sargasses-le-diamant', 'sargasses-sainte-luce',
  'sargasses-sainte-anne-martinique', 'sargasses-les-trois-ilets',
  'que-faire-sargasses-martinique', 'en/what-to-do-sargassum-martinique',
]
const CANONICAL_GP = [
  'saison-sargasses-guadeloupe', 'sargasses-guadeloupe-cette-semaine',
  'meteo-sargasses-guadeloupe', 'meilleures-plages-guadeloupe-sargasses',
  'en/best-beaches-guadeloupe', 'bulletin-sargasses-guadeloupe',
  'que-faire-sargasses-guadeloupe', 'en/what-to-do-sargassum-guadeloupe',
  'sargasses-deshaies', 'sargasses-sainte-anne-guadeloupe',
  'sargasses-gosier', 'sargasses-saint-francois', 'sargasses-bouillante',
  'sargasses-les-saintes', 'sargasses-marie-galante', 'algues-guadeloupe',
]

// --- 1. Slugs canoniques présents du bon côté, absents de l'autre -------------
for (const s of CANONICAL_MQ) {
  check(MQ_ONLY.includes(s), `MQ_ONLY contient ${s}`)
  check(!GP_ONLY.includes(s), `${s} n'est pas dans GP_ONLY`)
}
for (const s of CANONICAL_GP) {
  check(GP_ONLY.includes(s), `GP_ONLY contient ${s}`)
  check(!MQ_ONLY.includes(s), `${s} n'est pas dans MQ_ONLY`)
}

// --- 2. Communes générées incluses --------------------------------------------
const communes = communeSlugsByIsland()
for (const s of communes.mq) check(MQ_ONLY.includes(s), `commune MQ ${s} dans MQ_ONLY`)
for (const s of communes.gp) check(GP_ONLY.includes(s), `commune GP ${s} dans GP_ONLY`)

// --- 3. Invariants : pas de recouvrement, pas de doublon ----------------------
const both = MQ_ONLY.filter(s => GP_ONLY.includes(s))
check(both.length === 0, `aucun slug dans les deux listes (recouvrement: ${JSON.stringify(both)})`)
check(new Set(MQ_ONLY).size === MQ_ONLY.length, 'MQ_ONLY sans doublon')
check(new Set(GP_ONLY).size === GP_ONLY.length, 'GP_ONLY sans doublon')

// --- 4. Mapping par région -----------------------------------------------------
check(JSON.stringify(crossDomainDropsFor('gp')) === JSON.stringify(MQ_ONLY), 'gp -> MQ_ONLY (drop des pages MQ)')
check(JSON.stringify(crossDomainDropsFor('mq')) === JSON.stringify(GP_ONLY), 'mq -> GP_ONLY (drop des pages GP)')
check(crossDomainDropsFor('florida').length === 0, 'région USD (florida) -> aucun drop')
check(crossDomainDropsFor('puntacana').length === 0, 'région USD (puntacana) -> aucun drop')

// --- 5. Source unique : consommateurs, aucune copie inline ---------------------
// Lignes EXÉCUTÉES (ancrées en début de ligne), pas des commentaires : une
// mutation qui commente l'appel ou le remplace par une liste doit échouer.
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
check(/^[ \t]*const _crossDomainDrops = _require\('\.\/scripts\/lib\/cross-domain-drops\.cjs'\)/m.test(vite), 'vite.config.js consomme cross-domain-drops.cjs (ligne exécutée)')
check(/^[ \t]*const MQ_ONLY = new Set\(_crossDomainDrops\.MQ_ONLY\)/m.test(vite), 'vite.config.js dérive MQ_ONLY du module')
check(/^[ \t]*const GP_ONLY = new Set\(_crossDomainDrops\.GP_ONLY\)/m.test(vite), 'vite.config.js dérive GP_ONLY du module')
check(!/new Set\(\['saison-sargasses-martinique'/.test(vite), 'vite.config.js : aucune liste MQ inline')
check(!/new Set\(\['saison-sargasses-guadeloupe'/.test(vite), 'vite.config.js : aucune liste GP inline')

const prepareFtp = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf8')
check(/^[ \t]*const CROSS_DOMAIN = require\('\.\/lib\/cross-domain-drops\.cjs'\)/m.test(prepareFtp), 'prepare-ftp.cjs consomme cross-domain-drops.cjs (ligne exécutée)')
const purge = fs.readFileSync(path.join(ROOT, 'scripts/purge-cross-domain-residues.cjs'), 'utf8')
check(/^[ \t]*const \{ crossDomainDropsFor \} = require\('\.\/lib\/cross-domain-drops\.cjs'\)/m.test(purge), 'purge-cross-domain-residues.cjs consomme cross-domain-drops.cjs (ligne exécutée)')

console.log(failures
  ? `\n${failures} échec(s)`
  : `\nPASS: source unique cross-domain (${MQ_ONLY.length} pages MQ, ${GP_ONLY.length} pages GP)`)
process.exitCode = failures ? 1 : 0
