#!/usr/bin/env node
'use strict'

/**
 * paystep-text-floor.test.cjs — verrou SARG-AUTO-GO-CONTINUOUS-20261216-01 (cycle 2).
 *
 * DÉFAUT MESURÉ (build prod local, Chromium headless 390x844, paywall ouvert puis
 * « Débloquer » sur le pass 30 jours, appels /api/ coupés) : 22 déclarations de
 * texte sous le plancher de lisibilité mobile de 14 px dans l'overlay « Étape
 * paiement ON-SITE » (badges VISA/Mastercard, récap pass, mention Mollie, texte de
 * consentement, mentions légales, ligne paiement unique…).
 *
 * CONTRAT :
 *  - aucune taille de police inline < 14 px dans l'overlay de paiement ;
 *  - l'overlay garde son câblage fonctionnel (bouton Payer → doSubscribe,
 *    case de consentement, montage du champ de paiement Mollie).
 *
 * Mutation testée : repasser le récap pass à 12.5px -> échec ; restauré -> vert.
 * Aucune logique checkout n'est modifiée par ce verrou (lecture de source seule).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/PremiumModalBody.jsx'), 'utf8').replace(/\r\n/g, '\n')

const start = src.indexOf('Étape paiement ON-SITE')
const end = src.indexOf('class PremiumRenderGuard')
assert.ok(start !== -1 && end > start, 'bloc « Étape paiement ON-SITE » localisé')
const overlay = src.slice(start, end)

const sizes = [...overlay.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]))
assert.ok(sizes.length >= 10, `déclarations de taille attendues dans l'overlay (trouvées : ${sizes.join(', ')})`)
for (const size of sizes) {
  assert.ok(size >= 14, `overlay de paiement : aucune taille sous 14 px (reçu ${size} px)`)
}

// Le câblage fonctionnel du paiement reste présent (on n'a touché que l'affichage).
assert.match(overlay, /onClick=\{\(\)=>doSubscribe\(\)\}/, 'bouton Payer toujours câblé sur doSubscribe')
assert.match(overlay, /<input type="checkbox"/, 'case de consentement toujours présente')
assert.match(overlay, /ref=\{payDivRef\}/, 'montage du champ de paiement Mollie toujours présent')
assert.match(overlay, /create_payment|pay_once|payment_status/, 'les appels checkout existants restent dans le périmètre payStep')

console.log('OK — Étape de paiement : textes ≥ 14 px, câblage checkout intact.')
