#!/usr/bin/env node
// Génère public/data/photos-manifest.json : droits/attribution par fichier photo.
// Politique : aucun droit n'est connu a priori pour les 457 photos de
// public/beaches/. Chaque entrée porte rights="unverified" et aucune
// attribution n'est inventée (moat = honnêteté : on n'affirme pas une licence
// qu'on ne détient pas). Le fichier est committé ; il peut être enrichi à
// mesure que les sources sont documentées.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..')
const MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'data', 'beaches-images.json'), 'utf8'))
const OUT = path.join(ROOT, 'public', 'data', 'photos-manifest.json')
const files = {}
for (const [beachId, filename] of Object.entries(MAP)) {
  files[filename] = {
    rights: 'unverified',
    attribution: null,
    source: null,
    note: 'Droits non vérifiés — aucun crédit spécifique affiché tant que la source n’est pas documentée.'
  }
}
const manifest = {
  version: 1,
  generatedAt: new Date().toISOString(),
  policy: {
    defaultRights: 'unverified',
    note: 'Droits non vérifiés par fichier. Aucune affirmation de licence n’est faite. Les crédits affichés se limitent à ce qui est connu.'
  },
  files
}
fs.writeFileSync(OUT, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
const n = Object.keys(files).length
console.log(`photos-manifest.json écrit : ${n} fichiers (droits unverified par défaut)`)
