#!/usr/bin/env node
'use strict'

/**
 * tiny-text-floor.test.cjs — plancher de lisibilité des micro-libellés clients.
 *
 * DÉFAUT MESURÉ (2026-12-16, balayage Chromium 390x844 de toutes les pages
 * publiques : textes visibles rendus sous 10 px) :
 *   - /a-propos/            .src-badge 9 px
 *   - /pro/espace/          .partner .ptag 9 px
 *   - /veilleur/            .brand .lib 9,5 px
 *   - /pro/preparer-saison-sargasses/ (+ EN/ES)  .calbar span 9,5 px
 *
 * Correctif : tous remontés à ≥ 10 px (11 px pour le calendrier et la marque,
 * la place le permet). Le test lit les déclarations CSS réelles et échoue si
 * un de ces libellés repasse sous 10 px (mutation-testé).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8')

const FLOOR = 10

const declarations = [
  ['public/a-propos/index.html', /\.src-badge\{[^}]*font-size:([\d.]+)px/, '.src-badge'],
  ['public/pro/espace/index.html', /\.partner \.ptag\{[^}]*font:700 ([\d.]+)px/, '.partner .ptag'],
  ['public/veilleur/index.html', /\.brand \.lib\{[^}]*font:700 ([\d.]+)px/, '.brand .lib'],
  ['public/pro/preparer-saison-sargasses/index.html', /\.calbar span\{[^}]*font-size:([\d.]+)px/, '.calbar span'],
  ['public/pro/en/prepare-hotel-sargassum-season/index.html', /\.calbar span\{[^}]*font-size:([\d.]+)px/, '.calbar span'],
  ['public/pro/es/preparar-hotel-temporada-sargazo/index.html', /\.calbar span\{[^}]*font-size:([\d.]+)px/, '.calbar span'],
]

for (const [file, re, label] of declarations) {
  const m = re.exec(read(file))
  assert.ok(m, `${file} : règle ${label} introuvable (le libellé doit exister)`)
  const size = Number(m[1])
  assert.ok(size >= FLOOR, `${file} : ${label} à ${size} px < plancher ${FLOOR} px`)
}

console.log(`OK : les ${declarations.length} micro-libellés clients sont à ≥ ${FLOOR} px (aucun texte rendu sous 10 px)`)
