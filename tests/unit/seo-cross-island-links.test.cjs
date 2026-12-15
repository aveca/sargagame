#!/usr/bin/env node
'use strict'
// Garde de non-régression — liens internes INTER-ÎLES MQ ↔ GP et faux positif
// /api/mollie-pay du scanneur de liens cassés.
//
// Défaut mesuré (build local complet + prepare-ftp, 2026-12-11) : 30 liens
// cassés dans les paquets de production, en 3 familles :
//   1. /api/mollie-pay ×10 (5 par domaine) — page de paiement servie par le
//      Worker sg-payments, PAS un fichier FTP : faux positif du scanneur.
//   2. pages SEO mono-île liées en relatif depuis l'autre domaine
//      (/saison-sargasses-guadeloupe/, /meilleures-plages-…, /meteo-…,
//      /sargasses-…-cette-semaine/) → 404 internal, la page est supprimée du
//      domaine par prepare-ftp (cross-domain-drops).
//   3. fiches plage MQ absolues réécrites en GP par le swap de domaine
//      (/veilleur-mvp/anse-mitan/ → https://sargasses-guadeloupe.com/plages/anse-mitan/).
//
// Mutation : reverter rewriteCrossIslandLinks sur les pages SEO, retirer
// repointBeachLinksToOwner de prepare-ftp, ou retirer la garde isDynamicRoute
// du scanneur fait échouer ce fichier.
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const { rewriteCrossIslandLinks, repointBeachLinksToOwner } = require(path.join(ROOT, 'scripts/lib/cross-island-links.cjs'))
const { isDynamicRoute } = require(path.join(ROOT, 'scripts/automation/seo-broken-links.cjs'))

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}
function eq(actual, expected, label) {
  check(actual === expected, `${label}${actual === expected ? '' : `\n      attendu: ${expected}\n      réel   : ${actual}`}`)
}

// --- 1. Faux positif route dynamique (Worker sg-payments) ---------------------
check(isDynamicRoute('/api/mollie-pay'), '/api/mollie-pay est une route dynamique')
check(isDynamicRoute('/api/mollie-pay/'), '/api/mollie-pay/ aussi')
check(!isDynamicRoute('/api/mollie-pay-foo'), '/api/mollie-pay-foo n\'est pas couvert par le préfixe')
check(!isDynamicRoute('/api/copernicus/sargassum.json'), 'un asset API statique reste vérifié')

// --- 2. Pages SEO mono-île : absolu vers le domaine qui les sert --------------
const base = {
  mqBeachSlugs: new Set(['plage-des-salines']),
  gpBeachSlugs: new Set(['plage-bois-jolan']),
  mqOnlyPages: new Set(['saison-sargasses-martinique', 'en/best-beaches-martinique']),
  gpOnlyPages: new Set(['saison-sargasses-guadeloupe']),
}
eq(
  rewriteCrossIslandLinks('<a href="/saison-sargasses-guadeloupe/">Saison GP</a>', { ...base, isMQ: true }),
  '<a href="https://sargasses-guadeloupe.com/saison-sargasses-guadeloupe/">Saison GP</a>',
  'MQ : page GP-only → absolu GP'
)
eq(
  rewriteCrossIslandLinks('<a href="/saison-sargasses-martinique/">Saison MQ</a>', { ...base, isMQ: true }),
  '<a href="/saison-sargasses-martinique/">Saison MQ</a>',
  'MQ : page MQ-only reste relative'
)
eq(
  rewriteCrossIslandLinks('<a href="/saison-sargasses-martinique/">Saison MQ</a>', { ...base, isMQ: false }),
  '<a href="https://sargasses-martinique.com/saison-sargasses-martinique/">Saison MQ</a>',
  'GP : page MQ-only → absolu MQ'
)
eq(
  rewriteCrossIslandLinks('<a href="/carte-sargasses/">Carte</a>', { ...base, isMQ: true }),
  '<a href="/carte-sargasses/">Carte</a>',
  'page partagée : lien relatif inchangé'
)
eq(
  rewriteCrossIslandLinks('<a href="/en/best-beaches-martinique/">EN</a>', { ...base, isMQ: false }),
  '<a href="https://sargasses-martinique.com/en/best-beaches-martinique/">EN</a>',
  'GP : chemin EN multi-segments MQ-only → absolu MQ'
)

// --- 3. Fiches plage (comportement historique préservé) -----------------------
eq(
  rewriteCrossIslandLinks('<a class="x" href="/plages/plage-bois-jolan/">Bois</a>', { ...base, isMQ: true }),
  '<a class="x" href="https://sargasses-guadeloupe.com/plages/plage-bois-jolan/">Bois</a>',
  'MQ : fiche plage GP → absolu GP'
)
eq(
  rewriteCrossIslandLinks('<a href="/plages/plage-des-salines/">Salines</a>', { ...base, isMQ: true }),
  '<a href="/plages/plage-des-salines/">Salines</a>',
  'MQ : fiche plage MQ reste relative'
)
eq(
  rewriteCrossIslandLinks('<a href="/plages/inconnue/">Inconnue</a>', { ...base, isMQ: true }),
  'Inconnue',
  'fiche inconnue des deux îles : ancre retirée, texte gardé (jamais de page vide)'
)

// --- 4. Répération post-swap de domaine (prepare-ftp GP) ----------------------
const owner = new Map([
  ['plage-des-salines', 'sargasses-martinique.com'],
  ['plage-bois-jolan', 'sargasses-guadeloupe.com'],
])
eq(
  repointBeachLinksToOwner('<a href="https://sargasses-guadeloupe.com/plages/plage-des-salines/">S</a>', 'sargasses-guadeloupe.com', owner),
  '<a href="https://sargasses-martinique.com/plages/plage-des-salines/">S</a>',
  'GP : fiche MQ repointee vers MQ après le swap'
)
eq(
  repointBeachLinksToOwner('<a href="https://sargasses-guadeloupe.com/plages/plage-bois-jolan/">B</a>', 'sargasses-guadeloupe.com', owner),
  '<a href="https://sargasses-guadeloupe.com/plages/plage-bois-jolan/">B</a>',
  'GP : fiche GP inchangée'
)
eq(
  repointBeachLinksToOwner('<a href="https://sargasses-guadeloupe.com/plages/inconnue/">I</a>', 'sargasses-guadeloupe.com', owner),
  '<a href="https://sargasses-guadeloupe.com/plages/inconnue/">I</a>',
  'slug inconnu : pas de réécriture aveugle'
)

// --- 5. Câblage réel : les générateurs utilisent bien le module --------------
const vite = fs.readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8')
check(vite.includes('rewriteCrossIslandLinks'), 'vite.config.js appelle rewriteCrossIslandLinks')
const pf = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf8')
// Ligne EXÉCUTÉE, pas un commentaire : une mutation qui commente l'appel doit échouer.
check(/^[ \t]*content = repointBeachLinksToOwner\(/m.test(pf), 'prepare-ftp.cjs appelle repointBeachLinksToOwner')
const scan = fs.readFileSync(path.join(ROOT, 'scripts/automation/seo-broken-links.cjs'), 'utf8')
check(/^[ \t]*if \(isDynamicRoute\(r\.path\)\) continue/m.test(scan), 'le scanneur ignore les routes dynamiques')

console.log(failures
  ? `\n${failures} échec(s)`
  : '\nPASS: liens inter-îles et routes dynamiques cohérents')
process.exitCode = failures ? 1 : 0
