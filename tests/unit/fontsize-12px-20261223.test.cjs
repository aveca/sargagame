#!/usr/bin/env node
'use strict'
// Garde plancher typographique NUMÉRIQUE des micro-textes (2026-12-23).
//
// Cycle précédent (#2130, 9114f42e) : les 11,5 px en font shorthand sont
// passés à 12 px. Ce cycle traite le volet NUMÉRIQUE : les 36 occurrences de
// `fontSize: 11.5` restantes (9 fichiers) sont à 12 px, plus 10 micro-libellés
// 9,5–10,5 px de texte courant relevés à 12 px (PassOffer, PremiumModal,
// PayGatewayHandler, EngagementOverlays, WorldView3D). Les badges capitales,
// compteurs décoratifs (« /100 », échelle AFAI) et glyphes aria-hidden restent
// sous 12 px : planchers documentés par les gardes existantes
// (paywall-legibility-tap-targets : badges capitales plancher 11 ;
// mapchip-legibility-floor : clamp 11–12 px en CSS).
//
// RÈGLES VERROUILLÉES :
//  1. aucun `fontSize` numérique strictement entre 11 et 12 (11,5 inclus)
//     hors commentaires, dans TOUT src/ ;
//  2. ratchet par fichier traité : les occurrences < 12 restantes sont
//     plafonnées à l'état mesuré ci-dessous par valeur. Tout nouveau texte
//     sous 12 px (ou retour d'un 11,5) échoue ; relever une taille existante
//     fait baisser le compteur et passe.
//
// Preuve négative : sur origin/main (avant ce commit) ce test échoue sur la
// règle 1 (36 × 11,5) ET sur la règle 2 (compteurs > plafonds). Vérifié en
// lançant ce même fichier dans un worktree propre d'origin/main.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')

// Plafonds < 12 px par fichier traité, par valeur (état après ce cycle).
// Justification des restes : badges capitales/eyebrows (plancher 11 établi),
// compteurs décoratifs dans des anneaux de score (« /100 », « /10 »), échelles
// de graphiques, libellés de chips. Un cycle ultérieur peut les relever en
// baissant ces plafonds.
const CAPS = {
  'src/ChasseHome.jsx': {},
  'src/components/CompareTable.jsx': { 11: 3 },
  'src/components/PayGatewayHandler.jsx': { 11: 4 },
  'src/EngagementOverlays.jsx': { 9: 4, 10: 7, 11: 10, 10.5: 3 },
  'src/PassOffer.jsx': { 11: 3 },
  'src/PlanBRail.jsx': { 9: 2, 10: 1, 11: 3 },
  'src/PremiumModal.jsx': { 11: 3, 10.5: 1, 9.5: 3 },
  'src/Sargasses_PROD.jsx': { 7: 2, 8: 2, 9: 16, 10: 42, 11: 60, 10.5: 15, 8.5: 2, 9.5: 6 },
  'src/WorldMapView.jsx': {},
  'src/WorldView3D.jsx': {},
}

// Hors commentaires : blocs /* … */ (y compris {/* … */} JSX) d'abord, puis
// commentaires de ligne // (sauf après « : » pour ne pas tronquer les URL).
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, '$1'))
    .join('\n')
}

function walkSrc(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walkSrc(p, acc)
    else if (/\.(jsx?|tsx?)$/.test(e.name)) acc.push(p)
  }
  return acc
}

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

console.log('Micro-textes numériques — plancher 12 px')

const files = walkSrc(path.join(ROOT, 'src'))
let totalDecls = 0
const between11and12 = []
for (const abs of files) {
  const rel = path.relative(ROOT, abs).split(path.sep).join('/')
  const code = stripComments(fs.readFileSync(abs, 'utf8'))
  code.split(/\r?\n/).forEach((line, i) => {
    const re = /fontSize\s*:\s*([0-9]+(?:\.[0-9]+)?)/g
    let m
    while ((m = re.exec(line))) {
      const v = parseFloat(m[1])
      totalDecls++
      if (v > 11 && v < 12) between11and12.push(`${rel}:${i + 1} (${v})`)
    }
  })
}
check(totalDecls > 500, `déclarations fontSize numériques trouvées (${totalDecls})`)
check(between11and12.length === 0,
  `aucun fontSize numérique entre 11 et 12 hors commentaires (11,5 interdit)${between11and12.length ? ' : ' + between11and12.join(', ') : ''}`)

for (const [rel, caps] of Object.entries(CAPS)) {
  const abs = path.join(ROOT, rel)
  check(fs.existsSync(abs), `${rel} : fichier traité présent`)
  if (!fs.existsSync(abs)) continue
  const code = stripComments(fs.readFileSync(abs, 'utf8'))
  const counts = {}
  code.split(/\r?\n/).forEach((line) => {
    const re = /fontSize\s*:\s*([0-9]+(?:\.[0-9]+)?)/g
    let m
    while ((m = re.exec(line))) {
      const v = parseFloat(m[1])
      if (v < 12) counts[v] = (counts[v] || 0) + 1
    }
  })
  const offenders = []
  for (const [v, n] of Object.entries(counts)) {
    const cap = caps[v] || 0
    if (n > cap) offenders.push(`${v}px ×${n} > plafond ${cap}`)
  }
  check(offenders.length === 0,
    `${rel} : aucun nouveau texte < 12 px${offenders.length ? ' (' + offenders.join(', ') + ')' : ''}`)
}

if (failures) { console.error(`${failures} échec(s)`); process.exit(1) }
console.log('fontsize-12px: OK')
