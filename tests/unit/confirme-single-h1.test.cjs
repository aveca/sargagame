#!/usr/bin/env node
'use strict'

/**
 * confirme-single-h1.test.cjs — /confirme/ doit rendre UN SEUL <h1>.
 *
 * DÉFAUT MESURÉ (2026-12-16, build local, grep du HTML généré) :
 * `dist/confirme/index.html` retournait `h1=2` : « Cette plage » (écran de
 * saisie, #ask) et « Merci ! » (écran de confirmation, #done, masqué par
 * défaut puis affiché après envoi).
 *
 * Correctif : classe partagée `.cf-h1` ; l'écran de saisie garde le <h1>,
 * l'écran de confirmation passe en <h2> — rendu identique, un seul heading
 * de niveau 1 par document.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const src = fs.readFileSync(path.join(root, 'public', 'confirme', 'index.html'), 'utf8')

// ── 1. Un seul <h1> dans le markup (hors commentaires HTML) ─────────────────
const markup = src.replace(/<!--[\s\S]*?-->/g, '')
const h1Tags = markup.match(/<h1[\s>]/g) || []
assert.strictEqual(h1Tags.length, 1,
  'la page /confirme/ ne doit rendre qu un seul <h1> (il y en avait deux)')

// ── 2. Le <h1> unique n'est pas vide et reste l'écran de saisie ─────────────
const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(markup)
assert.ok(h1Match, 'le <h1> unique doit être fermé')
assert.ok(h1Match[1].replace(/<[^>]+>/g, '').trim().length > 0, 'le <h1> ne doit pas être vide')
assert.ok(/id="title"/.test(h1Match[0]), 'le <h1> unique doit être le titre de l écran de saisie (id title)')

// ── 3. L'écran de confirmation garde son titre, en <h2> ────────────────────
assert.ok(/<h2 id="thanks" class="cf-h1">Merci !<\/h2>/.test(src),
  'le titre de confirmation doit rester présent, en <h2 id="thanks">')
assert.ok(/<h1 id="title" class="cf-h1">Cette plage<\/h1>/.test(src),
  'le titre de saisie doit rester <h1 id="title">')
assert.ok(/<div id="ask">/.test(src) && /<div id="done" class="done">/.test(src),
  'les deux écrans doivent être conservés')
assert.ok(/\.done\{display:none\}/.test(src), 'l écran de confirmation doit rester masqué par défaut')

// ── 4. Style partagé : zéro changement visuel ──────────────────────────────
assert.ok(/\.cf-h1\{font-family:'Anton',system-ui,sans-serif;font-weight:400;letter-spacing:\.01em;/.test(src),
  'la classe .cf-h1 doit porter le style du titre (police, graisse, tracking conservés)')
assert.ok(/font-size:clamp\(26px,7vw,40px\);line-height:1\.02;margin:0 0 6px;/.test(src),
  'la taille responsive et les marges du h1 doivent être conservées')
assert.ok(!/^\s*h1\{/m.test(src), 'ancienne règle `h1{...}` supprimée (remplacée par .cf-h1)')

// ── 5. Les titres restent localisés (le JS remplit par id, aucune balise en dur)
assert.ok(/setTxt\('thanks',t\.thanks\)/.test(src), 'le titre de confirmation reste localisé par JS (id thanks)')
assert.ok(/setTxt\('title', name \|\| \(t\.you\)\)/.test(src), 'le titre de saisie reste localisé par JS (id title)')

console.log('OK Test 1: un seul <h1> dans le markup de /confirme/ (il y en avait deux)')
console.log('OK Test 2: le <h1> unique est non vide et reste l écran de saisie')
console.log('OK Test 3: l écran de confirmation garde son titre en <h2>')
console.log('OK Test 4: style partagé via .cf-h1, zéro changement visuel')
console.log('OK Test 5: titres localisés par id conservés')
