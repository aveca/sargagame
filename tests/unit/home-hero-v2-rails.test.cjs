#!/usr/bin/env node
// Verrou SARG-UI-INTERACTIVITY-20261212-01 : les cartes plage du hero d'accueil
// sont ALIMENTÉES (plus de jointure d'ids vide) et INTERACTIVES (tap -> fiche).
// Mutation-testé : voir le rapport de mission (retirer le filtre/tri ou le
// handler fait échouer ce fichier).
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const ROOT = path.join(__dirname, '../..')

;(async () => {
  const { rankBeachesForHero } = await import('../../src/lib/hero-ranked-beaches.mjs')

  // ── 1. Logique pure : filtre les entrées sans nom/état/score, trie par score ──
  const input = [
    { id: 'mq001', name: 'Plage des Salines', status: 'clean', score: 62 },
    { id: 'mq002', name: 'Anse Caritan', status: 'avoid', score: 91 },
    { id: 'mq003', name: 'Sans état', score: 99 },
    { id: 'mq004', name: 'Sans score', status: 'clean' },
    { id: 'mq005', name: 'Score non numérique', status: 'clean', score: 'n/a' },
    null,
  ]
  assert.deepStrictEqual(
    rankBeachesForHero(input).map(b => b.id),
    ['mq002', 'mq001'],
    'tri score décroissant + entrées invalides filtrées'
  )
  assert.deepStrictEqual(rankBeachesForHero(null), [], 'null -> []')
  assert.deepStrictEqual(rankBeachesForHero(undefined), [], 'undefined -> []')
  assert.deepStrictEqual(rankBeachesForHero([]), [], '[] -> []')
  // la liste d'entrée n'est jamais mutée
  const before = input.map(b => b && b.id).join(',')
  rankBeachesForHero(input)
  assert.strictEqual(input.map(b => b && b.id).join(','), before, 'entrée non mutée')

  // ── 2. Source : le join mort a disparu, la carte est un vrai bouton ──
  const hero = fs.readFileSync(path.join(ROOT, 'src/HomeHeroV2.jsx'), 'utf8')
  assert.doesNotMatch(hero, /byId\[l\.id\]/, 'plus de jointure levels x beaches-list par id')
  assert.doesNotMatch(hero, /beaches-list\.json/, 'le hero ne dépend plus du JSON brut des plages')
  assert.match(hero, /rankBeachesForHero\(beaches\)/, 'les rangées consomment la liste mappée du parent')
  assert.match(hero, /role="button"/, 'les cartes portent un rôle interactif')
  assert.match(hero, /onClick=\{open\}/, 'les cartes ont un handler de tap')
  assert.match(hero, /onOpenBeach/, 'le hero reçoit l’action d’ouverture de fiche')

  // ── 3. Parent : la prop et l'action sont câblées (même sortie que la carte) ──
  const prod = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
  assert.match(prod, /<LazyHomeHeroV2[\s\S]{0,400}?beaches=\{dataReady\?\(allBeaches/, 'le parent passe allBeaches au hero')
  assert.match(prod, /<LazyHomeHeroV2[\s\S]{0,700}?onOpenBeach=\{\(b\)=>\{\s*setSelectedBeach\(b\)/, 'le parent ouvre la fiche sélectionnée')

  console.log('PASS home-hero-v2-rails')
})().catch(e => { console.error('FAIL home-hero-v2-rails:', e.message); process.exit(1) })
