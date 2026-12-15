#!/usr/bin/env node
'use strict'

/**
 * veilleur-single-h1.test.cjs — /veilleur/ doit rendre UN SEUL <h1>.
 *
 * DÉFAUT MESURÉ (2026-12-16, build local, grep du HTML généré) :
 * `dist/veilleur/index.html` retournait `h1=2` : le <h1 class="sr-only">
 * descriptif (non vide) ET le titre visuel du héros `<h1 id="headline">`,
 * VIDE dans le HTML servi (rempli seulement par JS).
 *
 * Correctif : le titre visuel devient `<p class="anton hero-title">` (même
 * style via la classe partagée `.hero-title`) ; le <h1> sr-only descriptif
 * reste l'unique heading de niveau 1, toujours non vide.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(root, 'public', 'veilleur', 'index.html'), 'utf8')

// ── 1. Un seul <h1> (hors commentaires HTML) ────────────────────────────────
const markup = src.replace(/<!--[\s\S]*?-->/g, '')
const h1Tags = markup.match(/<h1[\s>]/g) || []
assert.strictEqual(h1Tags.length, 1,
  'la page /veilleur/ ne doit rendre qu un seul <h1> (il y en avait deux)')

// ── 2. Le <h1> unique est non vide et descriptif ───────────────────────────
const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(markup)
assert.ok(h1Match, 'le <h1> unique doit être fermé')
assert.ok(h1Match[1].replace(/<[^>]+>/g, '').trim().length > 0, 'le <h1> ne doit jamais être vide')
assert.ok(/Le Veilleur/.test(h1Match[1]), 'le <h1> doit rester le titre descriptif « Le Veilleur… »')
assert.ok(/class="sr-only"/.test(h1Match[0]), 'le <h1> descriptif reste sr-only (aucun changement visuel)')

// ── 3. Le titre visuel garde son texte localisé, en <p> ────────────────────
assert.ok(/<p class="anton hero-title" id="headline"><\/p>/.test(src),
  'le titre visuel doit rester présent, en <p id="headline">')
assert.ok(/setText\('headline',t\.headline\)/.test(src), 'le titre visuel reste localisé par JS (id headline)')
for (const lang of ['fr', 'en', 'es']) {
  const block = new RegExp(lang + ":\\{[\\s\\S]*?headline:\"([^\"]+)\"").exec(src)
  assert.ok(block && block[1].trim(), 'la langue ' + lang + ' doit fournir un headline non vide')
}

// ── 4. Style partagé : zéro changement visuel ─────────────────────────────
assert.ok(/\.hero \.hero-title\{font-size:clamp\(34px,10\.5vw,72px\);line-height:\.92;color:#fff;margin:0 0 14px;/.test(src),
  'la classe .hero-title doit porter le style du titre (taille, couleur, marges conservées)')
assert.ok(/text-shadow:0 3px 26px rgba\(0,0,0,\.55\);max-width:13ch\}/.test(src),
  'l ombre et la largeur max du titre doivent être conservées')
assert.ok(!/\.hero h1\{/.test(src), 'ancienne règle `.hero h1{...}` supprimée (remplacée par .hero-title)')

console.log('OK Test 1: un seul <h1> dans le markup de /veilleur/ (il y en avait deux)')
console.log('OK Test 2: le <h1> unique est non vide, descriptif et sr-only')
console.log('OK Test 3: le titre visuel reste localisé FR/EN/ES, en <p>')
console.log('OK Test 4: style partagé via .hero-title, zéro changement visuel')
