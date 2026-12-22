#!/usr/bin/env node
'use strict'

/**
 * qa-mobile-oi-btn-veille.test.cjs — QA mobile 390 px du 2026-12-21.
 *
 * Défauts prouvés en rendu Chromium 390×844 (HTML/assets live) :
 *  1. /premium/ (FR/EN/ES) : bouton « Payer » transparent, sans bordure —
 *     le reset `.oi button` (spécificité 0,1,1) écrasait `.oi-btn--primary`
 *     (0,1,0) ; seul le :hover (0,2,0) le peignait, donc invisible au tactile.
 *     Même cause pour les <a class="oi-btn"> de /offres/ : `.oi a` imposait
 *     la couleur accent sur fond action/or.
 *  2. /veille/ : email invalide + tap « Commencer » = aucun retour visible
 *     (form novalidate, handler en retour silencieux).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const css = fs.readFileSync(
  path.join(root, 'src', 'design-system', 'ocean-intelligence.css'),
  'utf8'
)
const veille = fs.readFileSync(
  path.join(root, 'public', 'veille', 'index.html'),
  'utf8'
)

// 1. Les resets scopés ne doivent jamais s'appliquer aux boutons du DS.
assert.ok(
  css.includes('.oi button:not(.oi-btn)'),
  'reset bouton scopé hors .oi-btn'
)
assert.ok(css.includes('.oi a:not(.oi-btn)'), 'reset lien scopé hors .oi-btn')
assert.ok(
  !/^\.oi button \{/m.test(css),
  'ancien reset .oi button (écrase .oi-btn--primary) absent'
)
assert.ok(
  !/^\.oi a \{/m.test(css),
  'ancien reset .oi a (écrase la couleur .oi-btn) absent'
)
// Les variantes gardent bien fond + couleur via tokens.
assert.ok(
  css.includes('.oi-btn--primary { background: var(--oi-action); color: var(--oi-on-action); }'),
  'oi-btn--primary peint via tokens'
)
assert.ok(
  css.includes('.oi-btn--gold { background: var(--oi-gold-bg); color: var(--oi-gold-ink);'),
  'oi-btn--gold peint via tokens'
)

// 2. /veille/ : erreur visible, annoncée, champ marqué et refocalisé.
assert.ok(veille.includes('id="em-error"'), 'message erreur veille présent')
assert.ok(veille.includes('role="alert"'), 'erreur veille annoncée (role=alert)')
assert.ok(
  veille.includes('aria-describedby="em-error"'),
  'champ email lié au message'
)
assert.ok(
  veille.includes('err.style.display="block"'),
  'erreur affichée sur email invalide (pas de retour silencieux)'
)
assert.ok(
  veille.includes('input.setAttribute("aria-invalid","true")'),
  'champ marqué aria-invalid'
)
assert.ok(
  !veille.includes('if(em.indexOf("@")<1||em.indexOf(".")<0) return;'),
  'ancien retour silencieux absent'
)

console.log('qa-mobile-oi-btn-veille: OK')
