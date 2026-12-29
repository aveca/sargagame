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

const sheet = fs.readFileSync(path.join(__dirname, '../src/BeachSheet.jsx'), 'utf8')
const modal = fs.readFileSync(path.join(__dirname, '../src/PremiumModal.jsx'), 'utf8')
const chasse = fs.readFileSync(path.join(__dirname, '../src/ChasseHome.jsx'), 'utf8')
const prod = fs.readFileSync(path.join(__dirname, '../src/Sargasses_PROD.jsx'), 'utf8')

// 1. Action immédiate avant le scroll, alternative proche en premier
assert.ok(sheet.includes('data-testid="beach-go-now"'), 'bloc action immédiate présent')
assert.ok(sheet.includes('data-testid="beach-alt-first"'), 'alternative proche mise avant')
assert.ok(sheet.includes('"Va ici maintenant","Go here now","Ve aquí ahora"'), 'copie FR/EN/ES va-ici')
assert.ok(sheet.includes('data-testid="beach-directions"'), 'itinéraire en un tap')
assert.ok(sheet.includes('google.com/maps/dir/?api=1&destination='), 'lien itinéraire réel (coordonnées plage)')
assert.ok(sheet.includes('sg_beach_directions'), 'tracking itinéraire')
assert.ok(sheet.indexOf('beach-go-now') < sheet.indexOf('STORY SECTIONS'), 'action avant les sections story')

// 2. Verdict daté (date + heure d'observation, jamais inventées)
assert.ok(sheet.includes('obsDateLabel'), 'date/heure observation affichées')
assert.ok(sheet.includes('erddapTimestamp'), 'daté depuis la source satellite')

// 3. CTA sticky au-dessus des cookies + rollback
assert.ok(sheet.includes('data-testid="beach-sticky-cta"'), 'CTA sticky fiche')
assert.ok((sheet.match(/var\(--sg-consent-h,0px\)/g) || []).length >= 2, 'CTA remontent au-dessus de la bannière cookies')
assert.ok(sheet.includes('fichedecision=0'), 'rollback ?fichedecision=0')

// 4. Plus d'écrans story de 100svh qui enterrent la décision
assert.equal(sheet.includes('minHeight:"100svh"'), false, 'sections story compactes')

// 5. Paywall : fermeture toujours visible, viewport réel, scroll évident
assert.ok(modal.includes('maxHeight:"92dvh"'), 'paywall en dvh (barre mobile incluse)')
assert.ok(modal.includes('data-testid="paywall-scroll-hint"'), 'signal de scroll paywall')
assert.ok(modal.includes('position:"fixed",top:"calc(14px + env(safe-area-inset-top))"'), 'fermeture paywall fixe, joignable après scroll')
assert.ok(modal.includes('overscrollBehavior:"contain"'), 'scroll paywall contenu')

// 6. Fiche réelle montée (ChasseDetail) : action immédiate + pied au-dessus des cookies
assert.ok(chasse.includes('data-testid="lc-go-now"'), 'va-ici-maintenant sur la fiche réelle')
assert.ok(chasse.includes('data-testid="lc-alt-first"'), 'alternative proche en tête sur la fiche réelle')
assert.ok(chasse.includes('data-testid="lc-directions"'), 'itinéraire sur la fiche réelle')
assert.ok(chasse.includes('padding:10px 18px calc(10px + var(--sg-consent-h,0px)'), 'pied d actions au-dessus de la bannière cookies')
assert.ok(chasse.indexOf('lc-go-now') < chasse.indexOf('lc-v2-early-cta'), 'action immédiate avant le CTA premium')

// 7. P0 confiance : carte beige, URL GP, géo honnête, score/AFAI lisibles
assert.ok(prod.includes('maprestore=0'), 'restauration carte après paywall/fiche (rollback)')
assert.ok((prod.match(/setShowArchipel\(true\)/g) || []).length >= 3, 'carte remontée à la fermeture paywall et fiche')
assert.ok(prod.includes('q.get("island")'), 'état GP/MQ lu depuis l URL')
assert.ok(prod.includes('u.searchParams.set("island",island)'), 'état GP/MQ synchronisé dans l URL')
assert.ok(chasse.includes('b._d<=60'), 'alternative plafonnée à 60 km')
assert.equal(chasse.includes('slice(0,3).sort((a,b)=>(b.score||0)-(a.score||0))'), false, 'plus de re-tri par score : la plus proche en tête')
assert.ok(chasse.includes('data-testid="lc-score-plain"'), 'score /100 expliqué en langage clair')
assert.ok(chasse.includes('indice AFAI'), 'AFAI traduit dans Pourquoi ce verdict')

console.log('beach-sheet-decision: OK')
