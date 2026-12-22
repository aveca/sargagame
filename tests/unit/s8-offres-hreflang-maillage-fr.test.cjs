'use strict'

/**
 * S8 SEO (plan CEO 2026-12-20) — hreflang /offres/ + maillage FR fiches.
 *
 * Baseline live re-vérifiée 2026-12-21 (curl, 6 domaines) :
 * - /offres/ : AUCUN hreflang sur les 6 domaines, titles 26–33 caractères,
 *   slug FR /offres/ partout (canonical auto-référente correcte).
 * - Fiches FR MQ/GP : médiane 13–14 liens internes (11–13 uniques),
 *   1 lien /offres/, 0 lien /premium/ — contre 41 (EN Miami) et 30 (ES Tulum).
 *
 * Contrat verrouillé ici :
 * 1. Chaque /offres/ des 6 régions live émet le MÊME cluster hreflang
 *    réciproque (6 alternates région-différenciées + x-default), self inclus.
 * 2. Titles /offres/ descriptifs dans les bornes SERP (45–65 caractères).
 * 3. Fiches FR (vite.config.js, noscript MQ/GP) : 8 plages voisines et
 *    liens /offres/ + /premium/ + hub /plages/ dans les deux branches
 *    (enrichie et standard).
 */

const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { buildOffersPage } = require('../../scripts/lib/offers-page.cjs')

const root = path.resolve(__dirname, '../..')
const LIVE = ['mq', 'gp', 'florida', 'puntacana', 'rivieramaya', 'tulum']
const regions = Object.fromEntries(LIVE.map(id => [
  id, JSON.parse(fs.readFileSync(path.join(root, 'regions', `${id}.json`), 'utf8')),
]))
const iso = '2026-12-21T12:00:00.000Z'

const EXPECTED_CLUSTER = [
  ['fr-MQ', 'https://sargasses-martinique.com/offres/'],
  ['fr-GP', 'https://sargasses-guadeloupe.com/offres/'],
  ['en-US', 'https://sargassummiami.com/offres/'],
  ['en-DO', 'https://sargassumpuntacana.com/offres/'],
  ['es-MX', 'https://sargassumcancun.com/offres/'],
  ['es', 'https://sargazotulum.com/offres/'],
  ['x-default', 'https://sargasses-martinique.com/offres/'],
]

function hreflangPairs(html) {
  return [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\s*\/?>/g)]
    .map(m => [m[1], m[2]])
}

for (const id of LIVE) {
  const html = buildOffersPage(regions[id], iso)
  assert.deepEqual(
    hreflangPairs(html), EXPECTED_CLUSTER,
    `${id} /offres/ : cluster hreflang réciproque identique sur les 6 domaines (self inclus, x-default)`,
  )
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || ''
  assert.ok(
    title.length >= 45 && title.length <= 65,
    `${id} /offres/ : title descriptif 45–65 car. (reçu ${title.length} : « ${title} »)`,
  )
  // Nom d'affichage commercial : rivieramaya se vend « Cancún »
  // (domaine sargassumcancun.com, revue 2026-12-22), pas son nom interne.
  const displayName = id === 'rivieramaya' ? 'Cancún' : regions[id].name
  assert.ok(title.includes(displayName), `${id} /offres/ : title nomme la région`)
  // Canonical auto-référente inchangée (le slug /offres/ reste l'URL livrée).
  assert.match(html, new RegExp(`<link rel="canonical" href="https://${regions[id].domain}/offres/">`))
}

// ── Maillage fiches FR : générateur MQ/GP dans vite.config.js ──
const vite = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8')
assert.match(
  vite, /const nearby = sameCommune\.slice\(0, 8\)/,
  'fiche FR : 8 plages voisines (était 4, médiane liens internes 13–14 vs 41 EN)',
)
assert.match(
  vite, /sameIsland\.slice\(0, 8 - nearby\.length\)/,
  'fiche FR : complément même île jusqu’à 8 voisines',
)
// Les deux branches noscript (enrichie + standard) lient offres/premium/hub.
const offresLinks = (vite.match(/href="\/offres\/"/g) || []).length
const premiumLinks = (vite.match(/href="\/premium\/"/g) || []).length
assert.ok(offresLinks >= 2, `fiche FR : lien /offres/ dans les 2 branches noscript (trouvé ${offresLinks})`)
assert.ok(premiumLinks >= 2, `fiche FR : lien /premium/ dans les 2 branches noscript (trouvé ${premiumLinks})`)
// Les 136 fiches MQ/GP ont un enrichissement : la branche standard (seule à
// lister les voisines avant S8b) n'est empruntée par aucune fiche live
// échantillonnée 2026-12-21. La section voisines doit donc aussi être
// appendue en branche enrichie, sinon le 4→8 reste sans effet live.
assert.match(
  vite, /enrichedWithImg\.replace\('<\/article>', `\$\{extraSections\}\$\{nearbySection\}/,
  'fiche FR enrichie : section « Plages à proximité » (8 voisines) appendue',
)

console.log('OK — S8 hreflang /offres/ réciproque 6 domaines + titles bornés + maillage FR fiches')
