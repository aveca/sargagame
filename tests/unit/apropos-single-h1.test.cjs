#!/usr/bin/env node
'use strict'

/**
 * apropos-single-h1.test.cjs — /a-propos/ doit rendre UN SEUL <h1>.
 *
 * DÉFAUT MESURÉ (2026-12-16, build local, grep du HTML généré) :
 * `dist/a-propos/index.html` retournait `h1=2`, deux fois le même texte
 * « Pourquoi nous faire confiance ? ».
 *
 * Cause : la page porte DEUX variants de héros A/B — `.control-only`
 * (fallback) et `.v2` (actif via `html.az-on`) — et chacun rendait son
 * propre `<h1>`. Le variant inactif est masqué par CSS, donc un seul est
 * VISIBLE, mais DEUX restent dans le HTML servi, crawlé et indexé :
 * anti-pattern SEO + structure de titres ambiguë.
 *
 * Correctif : le style du titre est extrait dans une classe partagée
 * `.ap-h1`. Le variant contrôle (toujours dans le DOM, visible sans JS)
 * reste `<h1 class="ap-h1">` ; le variant V2 devient `<div class="ap-h1">`
 * — rendu identique, un seul heading de niveau 1.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(root, 'public', 'a-propos', 'index.html'), 'utf8')

// ── 1. Un seul <h1> dans le markup (hors commentaires HTML) ─────────────────
const markup = src.replace(/<!--[\s\S]*?-->/g, '')
const h1Tags = markup.match(/<h1[\s>]/g) || []
assert.strictEqual(h1Tags.length, 1,
  'la page /a-propos/ ne doit rendre qu un seul <h1> (il y en avait deux)')

// ── 2. Le <h1> unique n'est jamais vide et porte le titre de la page ────────
const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(markup)
assert.ok(h1Match, 'le <h1> unique doit être fermé')
const h1Text = h1Match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
assert.ok(h1Text.length > 0, 'le <h1> ne doit jamais être vide')
assert.ok(/Pourquoi nous faire confiance \?/.test(h1Text),
  'le <h1> doit conserver le titre FR de la page, reçu ' + JSON.stringify(h1Text))

// ── 3. Les deux variants A/B existent toujours (aucun contenu supprimé) ─────
assert.ok(/<div class="hero control-only">/.test(src), 'le variant fallback .control-only doit être conservé')
assert.ok(/<div class="hero v2">/.test(src), 'le variant .v2 doit être conservé')
assert.ok(/html\.az-on \.control-only \{ display: none !important; \}/.test(src), 'A/B : masquage .control-only conservé')
assert.ok(/html\.az-on \.v2 \{ display: block !important; \}/.test(src), 'A/B : affichage .v2 conservé')
// Le variant V2 porte encore le titre, mais en <div class="ap-h1"> (rendu identique via .ap-h1)
assert.ok(/<div class="ap-h1" style="position:relative;z-index:2">Pourquoi nous faire <br><em>confiance<\/em> \?<\/div>/.test(src),
  'le variant V2 doit conserver le même texte de titre, en <div class="ap-h1">')
// Le variant contrôle reste le <h1>
assert.ok(/<h1 class="ap-h1">Pourquoi nous faire <em>confiance<\/em> \?<\/h1>/.test(src),
  'le variant contrôle doit rester <h1 class="ap-h1">')

// ── 4. Le style est partagé : zéro changement visuel ────────────────────────
assert.ok(/\.hero \.ap-h1\{position:relative;font-family:var\(--sg-font-display\);font-weight:900;font-size:40px;line-height:\.98;letter-spacing:-\.025em;margin:0 0 18px;color:var\(--sg-ink\);text-transform:uppercase\}/.test(src),
  'la classe .ap-h1 doit porter le style du titre (taille et graisse conservées)')
assert.ok(/\.hero \.ap-h1 em\{font-style:normal;color:var\(--sg-gold\);font-family:var\(--sg-font-display\);position:relative\}/.test(src),
  'la classe .ap-h1 em doit conserver la couleur or du fragment')
assert.ok(/\.hero \.ap-h1 em::after\{[^}]*background:var\(--sg-gold-bg-l\)/.test(src),
  'le surlignage or du fragment doit être conservé')
// Le variant V2 garde sa couleur blanche, désormais via la classe partagée
assert.ok(/html\.az-on \.hero\.v2 \.ap-h1 \{ color: #fff; \}/.test(src),
  'la couleur blanche du titre V2 doit cibler .ap-h1 (pas h1)')
// Les anciennes règles ciblant la balise h1 ne doivent plus exister
assert.ok(!/^\s*\.hero h1\{/m.test(src), 'ancienne règle `.hero h1{...}` supprimée (remplacée par .ap-h1)')
assert.ok(!/^\s*\.hero h1 em\{/m.test(src), 'ancienne règle `.hero h1 em{...}` supprimée (remplacée par .ap-h1 em)')

console.log('OK Test 1: un seul <h1> dans le markup de /a-propos/ (il y en avait deux)')
console.log('OK Test 2: le <h1> unique est non vide et porte le titre FR de la page')
console.log('OK Test 3: les deux variants A/B et leurs textes sont conservés')
console.log('OK Test 4: style partagé via .ap-h1, zéro changement visuel, A/B intacte')
