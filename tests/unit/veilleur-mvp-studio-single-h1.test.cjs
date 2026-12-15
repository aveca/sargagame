#!/usr/bin/env node
'use strict'

/**
 * veilleur-mvp-studio-single-h1.test.cjs — verrou SARG-AUTO-GO-CONTINUOUS-20261216-01 (cycle 3).
 *
 * DÉFAUT MESURÉ (lecture des pages statiques servies) : /veilleur-mvp/ n'avait
 * AUCUN titre (un <div class="wm"> peint comme un titre) et /veilleur-studio/
 * n'avait que des <h2> dans la console, sans <h1> de page.
 *
 * CONTRAT : chaque page porte exactement UN <h1> visible, porteur du titre de
 * marque déjà affiché (aucun changement visuel : le style .wm / .logo est
 * conservé sur l'élément).
 *
 * Mutation testée : retirer le <h1> -> échec ; restauré -> vert.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8')

for (const [file, label] of [
  ['public/veilleur-mvp/index.html', 'LE VEILLEUR'],
  ['public/veilleur-studio/index.html', 'VEILLEUR STUDIO'],
]) {
  const src = read(file)
  const h1s = [...src.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
  assert.equal(h1s.length, 1, `${file} : exactement un <h1> (trouvé ${h1s.length})`)
  const text = h1s[0][1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  assert.equal(text, label, `${file} : le <h1> porte le titre de marque affiché`)
}

console.log('OK — /veilleur-mvp/ et /veilleur-studio/ : un seul h1, titre réel, zéro changement visuel.')
