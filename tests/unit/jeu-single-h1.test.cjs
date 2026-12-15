#!/usr/bin/env node
'use strict'

/**
 * jeu-single-h1.test.cjs — /jeu/ doit rendre UN SEUL <h1>, jamais vide.
 *
 * DÉFAUT MESURÉ (2026-12-16, build local, grep du HTML généré) :
 * `dist/jeu/index.html` retournait `h1=2`, deux fois un titre VIDE
 * (`<h1 id="startTitle"></h1>` + `<h1 id="endTitle"></h1>`).
 *
 * Cause : les deux panneaux mutuellement exclusifs (début / fin de partie)
 * portaient chacun leur <h1>, rempli seulement par JS après chargement.
 * Le HTML servi, crawlé et lu sans JS n'avait donc AUCUN titre de niveau 1
 * non vide, et deux headings de niveau 1 concurrents.
 *
 * Correctif : classe partagée `.panel-title`. Le panneau de début garde
 * `<h1 id="startTitle">` et porte un libellé statique de marque (jamais vide,
 * neutre en langue, remplacé par le titre localisé au chargement) ; le
 * panneau de fin devient `<h2 id="endTitle">` — rendu identique.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(root, 'public', 'jeu', 'index.html'), 'utf8')

// ── 1. Un seul <h1> dans le markup (hors commentaires HTML) ─────────────────
const markup = src.replace(/<!--[\s\S]*?-->/g, '')
const h1Tags = markup.match(/<h1[\s>]/g) || []
assert.strictEqual(h1Tags.length, 1,
  'la page /jeu/ ne doit rendre qu un seul <h1> (il y en avait deux)')

// ── 2. Le <h1> unique n'est JAMAIS vide dans le HTML servi ──────────────────
const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(markup)
assert.ok(h1Match, 'le <h1> unique doit être fermé')
const h1Text = h1Match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
assert.ok(h1Text.length > 0, 'le <h1> ne doit jamais être vide dans le HTML servi (no-JS compris)')
assert.ok(/id="startTitle"/.test(h1Match[0]), 'le <h1> unique doit être le titre du panneau de début (id startTitle)')

// ── 3. Le panneau de fin garde son titre, en <h2> (rendu identique) ─────────
assert.ok(/<h2 id="endTitle" class="panel-title"><\/h2>/.test(src),
  'le titre du panneau de fin doit rester présent, en <h2 id="endTitle">')
assert.ok(/<h1 id="startTitle" class="panel-title">/.test(src),
  'le titre du panneau de début doit rester <h1 id="startTitle">')
// Les deux panneaux et leur exclusivité sont conservés
assert.ok(/<div class="panel" id="startPanel">/.test(src), 'le panneau de début doit être conservé')
assert.ok(/<div class="panel" id="endPanel">/.test(src), 'le panneau de fin doit être conservé')
assert.ok(/#endPanel,#flash\{ display:none; \}/.test(src), 'le panneau de fin doit rester masqué par défaut')

// ── 4. Style partagé : zéro changement visuel ───────────────────────────────
assert.ok(/\.panel \.panel-title\{ font-family:'Anton',sans-serif; font-weight:400; font-size:clamp\(40px,11vw,64px\); line-height:\.95; text-transform:uppercase; margin:\.67em 0 10px; \}/.test(src),
  'la classe .panel-title doit porter le style du titre (taille, graisse, marges du h1 conservées)')
assert.ok(/\.panel \.panel-title \.g\{ color:var\(--gold\); \}/.test(src),
  'la classe .panel-title .g doit conserver la couleur or du fragment')
assert.ok(!/\.panel h1\{/.test(src), 'ancienne règle `.panel h1{...}` supprimée (remplacée par .panel-title)')
assert.ok(!/\.panel h1 \.g\{/.test(src), 'ancienne règle `.panel h1 .g{...}` supprimée (remplacée par .panel-title .g)')

// ── 5. Le <h1> reste localisé : chaque langue a son titre ───────────────────
for (const lang of ['fr', 'en', 'es']) {
  const block = new RegExp(lang + ":\\{title1:'([^']+)',title2:'([^']+)'").exec(src)
  assert.ok(block && block[1].trim() && block[2].trim(),
    'la langue ' + lang + ' doit fournir un titre non vide (title1/title2) pour le <h1>')
}

console.log('OK Test 1: un seul <h1> dans le markup de /jeu/ (il y en avait deux)')
console.log('OK Test 2: le <h1> unique n\'est jamais vide dans le HTML servi')
console.log('OK Test 3: le panneau de fin garde son titre en <h2>, panneaux et exclusivité conservés')
console.log('OK Test 4: style partagé via .panel-title, zéro changement visuel')
console.log('OK Test 5: titre localisé FR/EN/ES conservé')
