#!/usr/bin/env node
'use strict'

/**
 * sarga-chat-mobile-text-floor.test.cjs — verrou SARG-FRONT-LOOP-20261216-01 (itération 5).
 *
 * DÉFAUT MESURÉ (build local, Chromium headless 390x844, panneau chat ouvert) :
 *   - titre, messages et bouton Envoyer à 13,5 px, pastilles de suggestion à
 *     12,5 px, statut à 10,5 px : sous le plancher de lisibilité mobile de 14 px ;
 *   - champ de saisie à 13,5 px : iOS Safari zoome la page entière au focus
 *     (règle 16 px) ;
 *   - champ `outline:"none"` : aucun indicateur de focus clavier.
 *
 * CONTRAT : tout texte du chat ≥ 14 px, champ de saisie ≥ 16 px (anti-zoom iOS)
 * et aucun `outline:"none"` sur le champ.
 *
 * Mutation testée : champ remis à 13.5 + outline none -> échec ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(root, 'src/SargaChat.jsx'), 'utf8').replace(/\r\n/g, '\n')

// 1. Plancher typographique mobile sur tout le panneau.
const sizes = [...src.matchAll(/fontSize:(\d+(?:\.\d+)?)/g)].map(m => Number(m[1]))
assert.ok(sizes.length >= 6, `tailles de police attendues (trouvées : ${sizes.join(', ')})`)
for (const size of sizes) {
  assert.ok(size >= 14, `aucune taille de police sous 14 px (reçu ${size} px) : lisibilité mobile`)
}

// 2. Champ de saisie : ≥ 16 px (iOS ne zoome plus) et focus visible.
const inputAt = src.indexOf('name="chatInput"')
assert.ok(inputAt !== -1, 'le champ de saisie chatInput est présent')
const inputSeg = src.slice(inputAt, src.indexOf('/>', inputAt))
const fsMatch = /fontSize:(\d+(?:\.\d+)?)/.exec(inputSeg)
assert.ok(fsMatch, 'le champ déclare une taille de police')
assert.ok(Number(fsMatch[1]) >= 16, `le champ de saisie doit être ≥ 16 px (reçu ${fsMatch[1]} px) : iOS zoome la page en dessous`)
assert.ok(!/outline:"none"/.test(inputSeg), 'aucun outline:none sur le champ : le focus clavier doit rester visible')

console.log('OK — Chat : textes ≥ 14 px, champ 16 px anti-zoom, focus visible.')
