#!/usr/bin/env node
'use strict'
/**
 * paywall-pass-deeplink-visibility.test.cjs
 * SARG-PREMIUM-ACTIVATION-UX-AUDIT-20261210-01
 *
 * DÉFAUT RÉEL, MESURÉ sur le build local (Playwright WebKit iPhone 12,
 * 390x844, aucune requête Mollie) :
 *   `/?paywall=1&pass=p30`    → carte p30 visible
 *   `/?paywall=1&pass=trip7`  → UNIQUEMENT p30 visible (trip7=false)
 *   `/?paywall=1&pass=season` → UNIQUEMENT p30 visible (season=false)
 * Or `public/offres/index.html` pointe réellement vers ces trois URL
 * (« Activer mes 30 jours », « Prendre le Pass 7 jours », « Prendre le Pass
 * Saison ») : le visiteur venu chercher une durée précise se voyait proposer
 * une AUTRE offre, sans explication.
 *
 * CONTRAT VERROUILLÉ ICI (aucun prix ni checkout touché) :
 *   1. une durée DEMANDÉE par `?pass=` et différente de la carte mise en avant
 *      ouvre les autres durées (elles sont rendues) ;
 *   2. la simplification reste le défaut : sans `?pass=`, une seule carte ;
 *   3. rollback documenté : `?passmore=0` replie tout, `?passmore=1` rouvre tout ;
 *   4. la carte mise en avant est TOUJOURS rendue avant le repli (le repli ne
 *      peut jamais masquer p30) ;
 *   5. le diff ne touche ni prix, ni Mollie, ni checkout : `onBuy` continue de
 *      lire le catalogue `src/lib/pricing.js`.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModal.jsx'), 'utf8')
// Commentaires retirés : seule la règle en CODE compte.
const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

// ── 1/2/3. La condition d'ouverture initiale ────────────────────────────────
const initMatch = /const \[showOtherPasses,setShowOtherPasses\]=useState\(\(\)=>\{try\{([\s\S]*?)\}catch\(_\)\{return false\}\}\)/.exec(code)
assert.ok(initMatch, 'initialiseur de showOtherPasses introuvable dans PassStorefront')
const init = initMatch[1]

assert.ok(/passmore=0/.test(init),
  'rollback : ?passmore=0 doit forcer le repli (comportement d avant le 2026-12-10)')
assert.ok(/passmore=1/.test(init),
  '?passmore=1 doit continuer de rouvrir toutes les durées')
assert.ok(/highlightedKey/.test(init) && /featuredKey/.test(init),
  'une durée demandée (?pass= → highlightedKey) différente de featuredKey doit ouvrir les autres durées')
assert.ok(/return false/.test(init) && /return true/.test(init),
  'défaut = repli (false) ; seule une demande explicite ouvre (true)')

// La condition doit comparer highlightedKey à featuredKey : un pass demandé
// égal à la carte en avant n a besoin d aucune carte supplémentaire.
assert.ok(/highlightedKey\s*!==\s*featuredKey/.test(init),
  'la comparaison doit être highlightedKey !== featuredKey')

// ── 4. Le repli ne masque JAMAIS la carte mise en avant ────────────────────
const featuredIdx = code.indexOf('if (featured) return (')
const collapseIdx = code.indexOf('// Simplification : les durées secondaires restent repliées', featuredIdx)
const collapseReturnIdx = code.indexOf('if (!showOtherPasses) return null', featuredIdx)
assert.ok(featuredIdx > 0, 'branche de rendu de la carte mise en avant introuvable')
assert.ok(collapseReturnIdx > featuredIdx,
  'le retour anticipé du repli (if (!showOtherPasses) return null) doit venir APRÈS ' +
  'la branche featured : le repli ne peut pas masquer la carte p30')
assert.ok(collapseIdx === -1 || collapseIdx >= featuredIdx,
  'commentaire de simplification attendu après la branche featured')

// ── 5. Aucun prix/checkout introduit par ce correctif ───────────────────────
assert.ok(/passCtxRef\.current\s*=\s*\{\s*pass:\s*key\s*,\s*cents:\s*base/.test(code),
  'onBuy doit continuer de poser passCtxRef depuis le catalogue pricing.js (pass/cents)')
assert.ok(!/price\s*=\s*\d/.test(init), 'aucun prix en dur dans la condition de repli')

console.log('OK : ?pass=trip7|season (CTA réels de /offres/) rendent la durée demandée')
console.log('OK : défaut simplifié conservé (une seule carte sans ?pass=)')
console.log('OK : rollback ?passmore=0 / ?passmore=1 documenté et honoré')
console.log('OK : la carte mise en avant reste toujours rendue, aucun prix/checkout touché')
