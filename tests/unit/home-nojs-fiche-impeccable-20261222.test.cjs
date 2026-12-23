#!/usr/bin/env node
'use strict'
/**
 * Front 1 cycle 3 (2026-12-22) — défauts adjacents prouvés par le front fiches
 * (captures front2-plages-20261222/shots) :
 *  1. No-JS mobile : l'overlay first-paint fixe #sg-first masquait l'article
 *     fiche et chevauchait le hero verdict -> masqué par défaut, révélé par JS
 *     inline (pattern #sg-boot), ré-injection idempotente.
 *  2. Pill « Show distance » qui wrappait (Show/distance) -> nowrap + wrap
 *     propre de la ligne commune.
 *  3. Bouton fermer fiche 34px, anneau focus rogné au bord -> 44px, focus
 *     intérieur, en-tête dégagé.
 *  4. Bandeau cookies couvrant le sous-texte CTA fiche -> padding bas de la
 *     sheet += --sg-consent-h.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
const { injectFirstPaint } = require('../../scripts/lib/home-first.cjs')
const prod = fs.readFileSync(path.join(ROOT, 'src/Sargasses_PROD.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }

// 1. No-JS : masqué par défaut + révélation JS + idempotence.
const shell = '<div id="root"><div id="sg-boot">x</div></div>'
const once = injectFirstPaint(shell, { id: 'florida', name: 'Florida', currency: 'USD' }, '2026-12-21T12:00:00.000Z')
t(/id="sg-first" style="display:none;position:fixed/.test(once), 'no-JS : #sg-first masqué par défaut (article lisible)')
t(once.includes("getElementById('sg-first');if(b)b.style.display='block'"), 'JS : révélation inline immédiate')
const twice = injectFirstPaint(once, { id: 'florida', name: 'Florida', currency: 'USD' }, '2026-12-21T12:00:00.000Z')
t((twice.match(/id="sg-first"/g) || []).length === 1, 'ré-injection : un seul #sg-first')
t((twice.match(/getElementById\('sg-first'\)/g) || []).length === 1, 'ré-injection : un seul script de révélation')

// 2. Pill distance.
t(/whiteSpace:"nowrap",flexShrink:0,minHeight:32/.test(prod), 'pill distance : nowrap, jamais cassée en deux lignes')
t(/alignItems:"center",gap:5,flexWrap:"wrap",rowGap:4/.test(prod), 'ligne commune : wrap propre si serré')

// 3. Fermer 44px + focus intérieur.
t(prod.includes('className="bsc-close"') && /top:10,right:12,width:44,height:44/.test(prod), 'fermer fiche : cible 44x44')
t(prod.includes('.bsc-sheet .bsc-close:focus-visible{outline:3px solid #00786C;outline-offset:2px}'), 'focus fermer : anneau intérieur visible')
t(prod.includes('gap:10,paddingRight:52'), 'en-tête fiche dégagé du bouton fermer')

// 4. Cookies vs CTA fiche.
t(prod.includes('padding:"10px 16px calc(20px + var(--sg-consent-h,0px) + env(safe-area-inset-bottom))"'),
  'sheet : padding bas dégage la bannière cookies')

// 2026-12-23 restants accueil/fiche : cible preuve 39 px mesurés -> 48 px.
t(prod.includes('padding:"12px 16px",minHeight:48') && prod.includes('800 12.5px/1.35'),
  'lien preuve : cible 48 px, texte jamais rogné par le skin bouton')

console.log(n + ' checks')
