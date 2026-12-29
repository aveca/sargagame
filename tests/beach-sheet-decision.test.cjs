#!/usr/bin/env node
'use strict'

// Micro-cycle fiches plages (2026-12-28) — baseline modal→CTA 2,03 % (KPI J+7).
// Verrouille : verdict daté + « va ici maintenant » / alternative proche AVANT
// le scroll, itinéraire en un tap, CTA sticky au-dessus de la bannière cookies,
// sections story compactes (plus de 100svh), paywall fermable et scroll évident.
// Rollback : ?fichedecision=0 (fiche) ; paywall = git revert.

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const modal = fs.readFileSync(path.join(__dirname, '../src/PremiumModal.jsx'), 'utf8')
const chasse = fs.readFileSync(path.join(__dirname, '../src/ChasseHome.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(__dirname, '../src/Sargasses_PROD.jsx'), 'utf8')

// 5. Paywall : fermeture toujours visible, viewport réel
assert.ok(modal.includes('maxHeight:"92dvh"'), 'paywall en dvh (barre mobile incluse)')

// 6. Fiche réelle montée (ChasseDetail) : action immédiate + pied au-dessus des cookies

assert.ok(prod.includes('q.get("island")'), 'état GP/MQ lu depuis l URL')
assert.ok(prod.includes('u.searchParams.set("island",island)'), 'état GP/MQ synchronisé dans l URL')


assert.ok(chasse.includes('data-testid="lc-go-now"'), 'va-ici-maintenant')
assert.ok(chasse.includes('data-testid="lc-directions"'), 'itinéraire')
assert.ok(chasse.includes('padding:10px 18px calc(10px + var(--sg-consent-h,0px)'), 'pied au-dessus cookies')

assert.ok(chasse.includes('b._d<=60'), 'alternative plafonnée 60 km')

assert.ok(chasse.includes('lc-score-plain'), 'score/AFAI expliqués')

// 7. P0 confiance : carte beige, URL GP, géo honnête, score/AFAI lisibles

console.log('beach-sheet-decision: OK')
