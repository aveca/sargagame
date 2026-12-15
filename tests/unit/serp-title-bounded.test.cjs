#!/usr/bin/env node
/**
 * Régression P1 (SARG-LOOP-SEO-20261216-01) : le <title> des fiches plage MQ/GP
 * ne dépasse plus la zone d'affichage SERP et le nom de la plage reste entier.
 *
 * Mesuré 2026-12-15 sur dist/ : 125/136 fiches au-delà de 65 ch, max 88
 * (« Sargasses Plage de Baie-Mahault (Désirade) aujourd'hui (Guadeloupe) —
 * état en temps réel »), tronqué par Google au milieu d'un segment.
 *
 * Le VRAI helper utilisé par vite.config.js (scripts/lib/serp-title.cjs) est
 * exercé sur les 136 plages réelles de public/data/beaches-list.json.
 * Auto-exécutant : exit 0 = OK, exit 1 = échec.
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')

const { SERP_TITLE_MAX, trimAtWord, firstBounded, beachTitle } = require('../../scripts/lib/serp-title.cjs')

const ROOT = path.resolve(__dirname, '../..')
const beaches = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/beaches-list.json'), 'utf8'))

let failures = 0
function assert(cond, msg) {
  if (cond) console.log('  ok   ' + msg)
  else { failures++; console.error('  FAIL ' + msg) }
}

const islandOf = b => (b.island === 'mq' ? 'Martinique' : 'Guadeloupe')

// ── 1. Les 136 plages réelles : bornées, nom entier, préfixe stable, uniques ──
let over = 0
let lost = 0
let dup = 0
const seen = new Set()
for (const b of beaches) {
  const island = islandOf(b)
  const t = beachTitle(b.name, island)
  if (t.length > SERP_TITLE_MAX) { over++; console.error(`       trop long (${t.length}) : ${t}`) }
  if (!t.startsWith('Sargasses ') || !t.includes(b.name)) { lost++; console.error(`       nom perdu : ${t}`) }
  const key = island + '|' + t
  if (seen.has(key)) { dup++; console.error(`       doublon : ${t}`) }
  seen.add(key)
}
assert(beaches.length === 136, `les 136 plages MQ/GP sont lues (vu : ${beaches.length})`)
assert(over === 0, `tous les titres ≤ ${SERP_TITLE_MAX} ch (dépassements : ${over})`)
assert(lost === 0, `nom de plage toujours entier et préfixe « Sargasses » (violations : ${lost})`)
assert(dup === 0, `titres uniques par île (doublons : ${dup})`)

// ── 2b. Un titre enrichi (seo-enrich-content) est borné aussi, jamais coupé en plein mot ──
const enriched = beachTitle('Grande Anse d\'Arlet', 'Martinique', 'Grande Anse d\'Arlet: propre 100% du temps (60j) — Sargasses Martinique')
assert(enriched.length <= SERP_TITLE_MAX, `titre enrichi borné (${enriched.length} ≤ ${SERP_TITLE_MAX}) : ${enriched}`)
assert(/[^\s]$/.test(enriched) && !/[\s—–·,;:&|-]$/.test(enriched), 'titre enrichi sans ponctuation pendante')

// ── 2. Dégradation du suffixe avant le nom : le nom le plus long de la base
//       ne rentre pas avec « aujourd'hui » → il garde son île ──
const longest = beaches.reduce((a, b) => (b.name.length > a.name.length ? b : a))
const tL = beachTitle(longest.name, islandOf(longest))
assert(tL.includes(longest.name), `nom le plus long conservé (${longest.name.length} ch) : ${tL}`)
assert(!tL.includes('aujourd') && tL.includes(islandOf(longest)), `suffixe « aujourd'hui » sacrifié avant l'île : ${tL}`)

// ── 3. Contrat de coupe : idempotent, jamais en plein mot, pas de parenthèse ouverte ──
const short = 'Sargasses Anse Noire (Martinique)'
assert(trimAtWord(short) === short, 'un titre déjà court est inchangé (idempotent)')
const cut = trimAtWord('Sargasses Plage (Truc) aujourd hui et encore des mots qui dépassent la borne', 40)
assert(cut.length <= 40, `coupe bornée (${cut.length} ≤ 40) : ${cut}`)
assert(!/\([^)]*$/.test(cut), 'aucune parenthèse ouvrante orpheline après la coupe')
assert(/[^\s]$/.test(cut) && !/[\s—–·,;:&|-]$/.test(cut), 'aucune ponctuation pendante après la coupe')
assert(firstBounded(['a'.repeat(80), 'court']).length <= SERP_TITLE_MAX, 'firstBounded retombe sur une coupe propre si rien ne rentre')

// ── 4. La preuve a une dent : l'ANCIEN template dépassait la borne sur de
//       vraies plages (si ce n'est plus vrai, ce test ne prouverait plus rien) ──
const oldTemplate = b => `Sargasses ${b.name} aujourd'hui (${islandOf(b)}) — état en temps réel`
const oldOver = beaches.filter(b => oldTemplate(b).length > SERP_TITLE_MAX).length
assert(oldOver > 0, `l'ancien template dépassait la borne sur ${oldOver} plages réelles (mutation de fait détectable)`)

if (failures) {
  console.error(`\n${failures} assertion(s) en échec`)
  process.exit(1)
}
console.log('\nOK — titres de fiches plage bornés, nom entier, uniques (136 plages MQ/GP)')
