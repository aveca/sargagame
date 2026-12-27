#!/usr/bin/env node
'use strict'

/**
 * paywall-mobile-text-floor.test.cjs
 * SARG-HOME-FIRSTSCREEN-OVERHAUL-20261216-01.
 *
 * DÉFAUT MESURÉ (Chromium 390x844, build local, paywall ouvert) : deux libellés
 * de l'écran d'offre restaient à 11 px, sous le plancher mobile de 14 px :
 *   - « Notre recommandation » (badge or de la carte mise en avant) ;
 *   - « Le moins cher par jour » (badge du pass au meilleur taux).
 *
 * CE QUE CE TEST VERROUILLE : chaque libellé est précédé d'une déclaration
 * `font:` dont la taille est >= 14 px. Mutation : remettre 11px => échec.
 * Aucun prix, aucune offre, aucun chemin de paiement n'est lu ni modifié.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(ROOT, 'src', 'PassStorefront.jsx'), 'utf8')

for (const copy of ['Notre recommandation', 'Le moins cher par jour']) {
  // lastIndexOf : la copie peut aussi apparaître en commentaire plus haut.
  const at = src.lastIndexOf(copy)
  assert.ok(at > 0, `libellé « ${copy} » introuvable dans PremiumModal`)
  const before = src.slice(Math.max(0, at - 500), at)
  const decls = [...before.matchAll(/font:\s*"(\d+)\s+(\d+(?:\.\d+)?)px/g)]
  const last = decls[decls.length - 1]
  assert.ok(last, `aucune déclaration font: …px avant « ${copy} »`)
  const px = Number(last[2])
  assert.ok(px >= 14, `« ${copy} » rendu à ${px}px < plancher mobile 14px`)
}

console.log('PASS paywall mobile text floor (2 libellés >= 14px)')
