#!/usr/bin/env node
'use strict'

/**
 * whatsnew-mobile-text-floor.test.cjs — verrou SARG-FRONT-LOOP-20261216-01 (itération 3).
 *
 * DÉFAUT MESURÉ (build local, Chromium headless 390x844, visiteur qui revient :
 * sg_visit_count≥2 + sg_rel_seen absent) : le journal « Nouveautés » rendait
 *   - l'eyebrow « Content de te revoir » à 11,5 px,
 *   - le texte des nouveautés (contenu principal) à 13,5 px,
 *   - le lien premium à 13 px (bouton haut de 18 px seulement),
 *   - le pied de version à 10,5 px,
 * tous sous le plancher de lisibilité mobile de 14 px.
 *
 * CONTRAT : toute taille de police inline du composant est ≥ 14 px, et le lien
 * premium (action secondaire) garde une cible tactile ≥ 44 px de haut.
 *
 * Mutation testée : repasser le texte des items à 13.5 -> échec ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/WhatsNewJournal.jsx'), 'utf8').replace(/\r\n/g, '\n')

// Toutes les tailles de police inline : fontSize:11.5, fontSize:"clamp(...)" (ignoré), ...
const sizes = [...src.matchAll(/fontSize:(\d+(?:\.\d+)?)/g)].map(m => Number(m[1]))
assert.ok(sizes.length >= 4, `tailles de police attendues (trouvées : ${sizes.join(', ')})`)
for (const size of sizes) {
  assert.ok(size >= 14, `aucune taille de police sous 14 px (reçu ${size} px) : lisibilité mobile`)
}

// Cible tactile du lien premium : ≥ 44 px de haut (règle produit, comme la fermeture).
const i = src.indexOf('onClick={onPremium}')
assert.ok(i !== -1, 'le lien premium (onClick={onPremium}) est présent')
const seg = src.slice(i, src.indexOf('</button>', i))
const minH = /minHeight:(\d+)/.exec(seg)
assert.ok(minH && Number(minH[1]) >= 44, `le lien premium doit faire ≥ 44 px de haut (reçu ${minH ? minH[1] : 'aucun minHeight'})`)

console.log('OK — Journal Nouveautés : textes ≥ 14 px et lien premium ≥ 44 px de haut.')
