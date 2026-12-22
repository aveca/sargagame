#!/usr/bin/env node
'use strict'
/**
 * Front 1 home 2026-12-22 — première impression impeccable (captures avant
 * 6 domaines, mobile 390 + desktop 1280x800) :
 *  1. Mobile : le bénéfice+prix (.hh-hint) était display:none -> CTA générique
 *     sans valeur avant le clic. Il doit rester visible (place gagnée en
 *     compactant chip+âge de la synthèse sur une ligne).
 *  2. État périmé : CTA déjà nommé bénéfice+prix -> hint masqué (pas de doublon).
 *  3. « Offres » : cible >= 44 px et tappable sur mobile (pointer-events).
 *  4. Desktop : primaire + secondaire même rangée (secondaire dans le bandeau).
 *  5. Focus clavier visible sur les 4 actions du hero.
 *  6. Puce datée : fond neutre conservé, pastille = couleur du statut mesuré.
 * Prix/offres/checkout inchangés : les chaînes ctaSub sont verrouillées telles quelles.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const hero = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src/HomeHeroV2.jsx'), 'utf8')
let n = 0
const t = (c, label) => { n++; assert.ok(c, label); console.log('OK  ' + label) }

// 1. Hint visible mobile : absent de la liste display:none mobile, taille lisible.
const mobileNone = hero.match(/\.hh-hero-frame,\s*\.hh-fresh,[\s\S]*?\{display:none!important\}/)
t(!!mobileNone, 'liste display:none mobile présente (cadre/fresh/rails…)')
t(!/\.hh-hero-frame,\s*\.hh-hint,/.test(hero), 'mobile : .hh-hint n’est plus masqué (bénéfice+prix visibles)')
t(/\.hh-hint\{text-align:center;font-size:12\.5px;font-weight:700/.test(hero), 'hint 12,5px gras (lisible, contraste renforcé)')
t(hero.includes('ctaSub: "Alerte la veille · Prévision 7 j · dès 7,99 € (7 j)"'), 'FR ctaSub inchangé (prix non touché)')
t(hero.includes('ctaSub: "Alert the day before · 7-day forecast · from $8.99 (7 d)"'), 'EN ctaSub inchangé')
t(hero.includes('ctaSub: "Alerta la víspera · Pronóstico 7 d · desde $8.99 (7 d)"'), 'ES ctaSub inchangé')

// 2. Pas de doublon en état périmé.
t(hero.includes('.hh-root.hh-stale-on .hh-hint{display:none}'), 'périmé : hint masqué, CTA nommé porte bénéfice+prix')

// 3. Offres 44px + tappable mobile.
t(/className="hh-offres" style=\{\{color:INK,[\s\S]*?minHeight:"44px"/.test(hero), 'Offres : cible tactile >= 44px')
t(hero.includes('.hh-root button,.hh-root a{pointer-events:auto}'), 'mobile : liens du bandeau tappables (Offres n’est plus mort)')

// 4. Desktop rangée CTA.
t(/@media \(min-width:641px\)\{\.hh-root \.hh-acts\{display:grid;grid-template-columns:minmax\(0,1fr\) auto/.test(hero),
  'desktop : primaire + secondaire alignés dans le bandeau 58svh')
t(/\.hh-root\{[^}]*max-height:min\(58svh,560px\)/.test(hero), 'bandeau toujours borné 58svh (BUG-2026-021)')

// 5. Focus visible.
for (const sel of ['.hh-go:focus-visible', '.hh-ghost:focus-visible', '.hh-close:focus-visible', '.hh-offres:focus-visible']) {
  t(hero.includes(sel), `focus visible ${sel}`)
}

// 6. Puce datée honnête + pastille statut mesuré.
t(/\.hh-now-chip\.aged\{background:#E7E3D8!important/.test(hero), 'puce datée : fond neutre conservé')
t(hero.includes('{!best.current && <span className="hh-now-dot"'), 'pastille statut uniquement en état daté')
t(/\.hh-now-chip\{font-size:11\.5px/.test(hero) && /\.hh-now-age\{font-size:12px\}/.test(hero),
  'mobile : chip+âge compacts sur une ligne (place pour le bénéfice)')

t(/@media \(max-width: 640px\)[\s\S]*?\.hh-ghost\{display:none!important\}/.test(hero),
  'mobile : secondaire doublon de la croix retiré (rien de coupé dans le bandeau)')
t(hero.includes('className="hh-ghost"'), 'desktop : secondaire toujours rendu')

console.log(n + ' checks')
