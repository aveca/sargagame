#!/usr/bin/env node
/**
 * Verrou SARG-AHA-FOR-ALL-20261214-01 : le premier écran du bandeau hero
 * montre une plage NOMMÉE avec son ÉTAT et l'ÂGE RÉEL de la mesure, au-dessus
 * du CTA, sans scroll (390x844 et 360x640, contexte froid).
 *
 * Mutation-testé (rapport de mission) :
 *   - déplacer la synthèse sous .hh-acts        => échoue (ordre)
 *   - retirer la règle de hauteur écran court   => échoue (CSS)
 *   - relâcher `decisionAvailable === true`     => échoue (honnêteté)
 */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const ROOT = path.join(__dirname, '../..')

;(async () => {
  const { heroBestBeach } = await import('../../src/lib/hero-best-beach.mjs')

  // ── 1. Logique pure : jamais de plage inventée ────────────────────────────
  const beach = { id: 'mq014', name: 'Anse Charpentier', status: 'clean', score: 85 }
  assert.strictEqual(heroBestBeach(null, true, 'il y a 2 h'), null, 'null -> null')
  assert.strictEqual(heroBestBeach(undefined, true, 'il y a 2 h'), null, 'undefined -> null')
  assert.strictEqual(heroBestBeach({ id: 'x', status: 'clean' }, true, 'il y a 2 h'), null, 'sans nom -> null')
  assert.strictEqual(heroBestBeach({ id: 'x', name: 'X' }, true, 'il y a 2 h'), null, 'sans état -> null')
  assert.strictEqual(heroBestBeach('plage', true, 'il y a 2 h'), null, 'entrée non objet -> null')

  // ── 2. Honnêteté : « actuel » UNIQUEMENT dans la fenêtre 12 h ─────────────
  assert.strictEqual(heroBestBeach(beach, true, 'il y a 2 h').current, true, '<12 h : actuel')
  assert.strictEqual(heroBestBeach(beach, false, 'il y a 4 j').current, false, '>=12 h : daté')
  assert.strictEqual(heroBestBeach(beach, undefined, 'il y a 4 j').current, false, 'inconnu : daté (fail-closed)')
  assert.strictEqual(heroBestBeach(beach, 'true', 'il y a 4 j').current, false, 'seul true strict compte')

  // ── 3. Âge : libellé partagé tel quel, jamais inventé ────────────────────
  assert.strictEqual(heroBestBeach(beach, true, 'il y a 2 h').age, 'il y a 2 h')
  assert.strictEqual(heroBestBeach(beach, true, '  ').age, null, 'libellé vide -> null (l’UI dit inconnu)')
  assert.strictEqual(heroBestBeach(beach, true, null).age, null)
  assert.strictEqual(heroBestBeach(beach, true, 'il y a 2 h').name, 'Anse Charpentier')

  // non mutation de l'entrée
  const frozen = JSON.stringify(beach)
  heroBestBeach(beach, true, 'il y a 2 h')
  assert.strictEqual(JSON.stringify(beach), frozen, 'entrée non mutée')

  // ── 4. Source : synthèse AVANT le CTA, alimentée par les vraies plages ────
  const hero = fs.readFileSync(path.join(ROOT, 'src/HomeHeroV2.jsx'), 'utf8')
  const iNow = hero.indexOf('className="hh-now')
  const iActs = hero.indexOf('className="hh-acts')
  assert.ok(iNow > 0, 'la synthèse .hh-now existe')
  assert.ok(iActs > 0 && iNow < iActs, 'la synthèse est rendue AVANT .hh-acts (premier écran)')
  assert.match(hero, /heroBestBeach\(ranked\[0\], decisionAvailable, bestAge\)/, 'la synthèse consomme la plage N°1 réelle + l’âge')
  assert.match(hero, /onOpenBeach\(ranked\[0\]\)/, 'tap = ouverture de la fiche de la plage N°1')
  assert.doesNotMatch(hero, /\.dataAgeMinutes/, 'l’âge ne vient JAMAIS de dataAgeMinutes (instantané de pipeline)')
  assert.match(hero, /formatFreshnessAge\(sargData\?\.erddapTimestamp/, 'l’âge vient de l’horodatage satellite partagé')
  assert.match(hero, /best\.current \? "" : t\.measured/, 'hors fenêtre 12 h l’âge est préfixé « mesuré » (état daté explicite)')
  // Le statut daté n'est plus peint comme un verdict actuel (vert « propre ») :
  // la puce passe en neutre et l'écrit. Mutation : retirer « aged » => échec.
  assert.match(hero, /best\.current \? "" : " aged"/, 'hors fenêtre 12 h la puce de statut porte la classe neutre « aged »')
  assert.match(hero, /\.hh-now-chip\.aged\{background:#E7E3D8!important/, 'la puce datée est neutre (jamais la couleur d’un verdict actuel)')
  assert.match(hero, /aged: "daté"/, 'la copie FR du statut daté existe')
  assert.match(hero, /aged: "dated"/, 'la copie EN du statut daté existe')
  assert.match(hero, /aged: "fechado"/, 'la copie ES du statut daté existe')

  // ── 5. Rollback ?aha=0 : classe conditionnelle + règle de hauteur scopée ──
  assert.match(hero, /get\("aha"\) !== "0"/, 'le rollback ?aha=0 est lu')
  assert.match(hero, /ahaOn \? " hh-aha" : ""/, 'la classe .hh-aha est conditionnée par le rollback')
  assert.match(hero, /@media \(max-width:640px\) and \(max-height:700px\)\{\s*\.hh-aha \.hh-hero-frame\{display:none\}/,
    'écran court : le panneau destination cède la place à la synthèse (CTA visible)')

  console.log('PASS home-hero-aha-first-screen')
})().catch(e => { console.error('FAIL home-hero-aha-first-screen:', e.message); process.exit(1) })
