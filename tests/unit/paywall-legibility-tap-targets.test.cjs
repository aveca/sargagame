#!/usr/bin/env node
'use strict'
// Gardien de lisibilité et de cibles tactiles du paywall PassStorefront V2
// (2026-12-09). Mesure réelle du modal LIVE avant correction :
//   · badges « Notre recommandation » 9 px et « Le moins cher par jour » 8,5 px ;
//   · libellés €/jour et réassurance 11 px ;
//   · liens secondaires (méthode, Pro, « j'ai déjà un pass ») hauts de 16–20 px
//     → intouchables au doigt sur mobile alors qu'ils mènent à la conversion
//     ou à la récupération d'un pass déjà payé.
// Ces invariants protègent le chemin de l'argent sans toucher à sa logique.
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModal.jsx'), 'utf8')
const storefront = modal.slice(modal.indexOf('const PassStorefront'), modal.indexOf('const _relHref'))

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

console.log('PassStorefront V2 — lisibilité & cibles tactiles')

// ── 1. Aucun texte sous 12 px (hors badges capitales, plancher 11 px) ──────
check(storefront.length > 500, 'PassStorefront block is locatable')
const explicitSizes = [...storefront.matchAll(/fontSize:\s*([\d.]+)/g)].map(m => parseFloat(m[1]))
check(explicitSizes.length > 0, 'explicit font sizes are locatable')
check(explicitSizes.every(n => n >= 12), 'no explicit font size below 12px (was 10.5–11.5px)')
const shorthandSizes = [...storefront.matchAll(/font:\s*"[^"]*?(\d+(?:\.\d+)?)px/g)].map(m => parseFloat(m[1]))
check(shorthandSizes.length > 0, 'font shorthand sizes are locatable')
check(shorthandSizes.every(n => n >= 11), 'no font shorthand below 11px (badges floor; was 8.5–9px)')

// ── 2. Liens secondaires = cibles tactiles ≥ 44 px ─────────────────────────
// CTA des cartes + lien méthode + lien Pro + « j'ai déjà un pass ».
const tallTargets = (storefront.match(/minHeight:\s*44/g) || []).length
check(tallTargets >= 4, `secondary links and CTAs are >= 44px tall (found ${tallTargets}, need 4)`)

// ── 3. Réassurance lisible (14 px depuis la variante A, opacité 72 %) ──────
check(/fontSize:\s*14,\s*fontWeight:\s*700,\s*lineHeight:\s*1\.5,\s*color:\s*"rgba\(234,247,244,\.72\)"/.test(storefront),
  'trust row is 14px at 72% opacity (variant A floor)')

console.log('\nPAYWALL_LEGIBILITY_TESTS', failures === 0 ? 'PASS' : 'FAIL')
process.exit(failures ? 1 : 0)
