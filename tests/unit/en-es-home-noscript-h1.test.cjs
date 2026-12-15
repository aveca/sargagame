#!/usr/bin/env node
'use strict'

/**
 * en-es-home-noscript-h1.test.cjs — les accueils /en/ et /es/ doivent être
 * servis avec UN <h1> non vide, localisé, DANS #root.
 *
 * DÉFAUT MESURÉ (2026-12-16, build local, grep du HTML généré) :
 * `dist/en/index.html` et `dist/es/index.html` retournaient `h1=0`.
 * Cause : ces shells dérivent de la home FR dont le <noscript><h1>…</h1> a été
 * retiré (htmlSubpage) ; rien ne le remplaçait dans la langue de la page.
 *
 * Correctif : `injectNoscriptHeading` (scripts/lib/ssr-noscript-h1.cjs) réinjecte
 * un <noscript><h1>…</h1><p>…</p></noscript> localisé DANS #root (React le
 * remplace au montage ; jamais hors #root, où l'app remonterait le bloc comme
 * contenu visible). Une page éditoriale garde son propre <h1> (pas de doublon).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const { injectNoscriptHeading } = require(path.join(root, 'scripts', 'lib', 'ssr-noscript-h1.cjs'))
const viteCfg = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8')

const SHELL = '<html><body><div id="root">\n      <div id="sg-boot"><p>skeleton</p></div>\n    </div><script src="/assets/index.js"></script></body></html>'

// ── 1. Un seul <h1>, non vide, localisé, DANS #root ─────────────────────────
for (const [lang, h1, p] of [
  ['en', 'Sargassum observations in Martinique', 'Latest published satellite observations for Martinique beaches.'],
  ['es', 'Sargazo Martinica en tiempo real', 'Mapa de sargazo en tiempo real en Martinica.'],
  ['fr', 'Sargasses en Martinique', 'Observations satellite par plage.'],
]) {
  const out = injectNoscriptHeading(SHELL, h1, p)
  const tags = out.match(/<h1[\s>]/g) || []
  assert.strictEqual(tags.length, 1, `[${lang}] exactement un <h1> injecté`)
  const m = /<h1>([\s\S]*?)<\/h1>/.exec(out)
  assert.ok(m && m[1].trim() === h1, `[${lang}] le <h1> porte exactement le titre localisé fourni`)
  assert.ok(out.includes(`<p>${p}</p>`), `[${lang}] le paragraphe localisé est conservé`)
  const rootIdx = out.indexOf('<div id="root">')
  const h1Idx = out.indexOf('<h1>')
  const bootIdx = out.indexOf('<div id="sg-boot">')
  assert.ok(rootIdx >= 0 && h1Idx > rootIdx, `[${lang}] le <h1> doit être DANS #root (jamais hors root)`)
  assert.ok(h1Idx < bootIdx, `[${lang}] le <h1> précède le boot skeleton`)
}

// ── 2. Jamais deux <h1> : réinjection idempotente ───────────────────────────
const once = injectNoscriptHeading(SHELL, 'Sargassum observations in Martinique', 'desc')
const twice = injectNoscriptHeading(once, 'Sargassum observations in Martinique', 'desc')
assert.strictEqual((twice.match(/<h1[\s>]/g) || []).length, 1, 'une seconde injection ne doit jamais créer un second <h1>')

// ── 3. Jamais de <h1> vide : refus explicite ────────────────────────────────
for (const empty of ['', '   ', null, undefined]) {
  assert.throws(() => injectNoscriptHeading(SHELL, empty, 'desc'),
    /h1 requis/, 'un h1 vide doit être refusé (' + JSON.stringify(empty) + ')')
}

// ── 4. Pas de #root : aucune injection hors root ────────────────────────────
const noRoot = '<html><body><div id="app"></div></body></html>'
assert.strictEqual(injectNoscriptHeading(noRoot, 'Titre', 'desc'), noRoot,
  'sans #root, rien ne doit être injecté (aucun h1 hors root)')

// ── 5. Câblage réel dans le générateur (vite.config.js) ─────────────────────
// Les 4 surfaces EN/ES générées : accueil EN, sous-pages EN (hors éditorial),
// accueil ES, sous-pages ES.
const calls = viteCfg.match(/injectNoscriptHeading\(/g) || []
assert.strictEqual(calls.length, 4, 'les 4 surfaces EN/ES doivent câbler injectNoscriptHeading, reçu ' + calls.length)
assert.ok(/injectNoscriptHeading\(enIndex, 'Sargassum observations in Martinique'/.test(viteCfg),
  'l accueil /en/ doit recevoir son h1 EN localisé')
assert.ok(/injectNoscriptHeading\(esIndex, 'Sargazo Martinica en tiempo real'/.test(viteCfg),
  'l accueil /es/ doit recevoir son h1 ES localisé')
assert.ok(/if \(!editorialContent\[ep\.path\]\) epOut = _require\('\.\/scripts\/lib\/ssr-noscript-h1\.cjs'\)\.injectNoscriptHeading\(epOut, ep\.title/.test(viteCfg),
  'les sous-pages EN sans éditorial doivent recevoir un h1 ; les pages éditoriales gardent le leur (pas de doublon)')
assert.ok(/injectNoscriptHeading\(epHtml\.replace[\s\S]{0,200}esJsonLd\), ep\.title/.test(viteCfg),
  'les sous-pages ES doivent recevoir leur h1 localisé')

console.log('OK Test 1: un seul <h1> non vide, localisé, DANS #root (EN/ES/FR)')
console.log('OK Test 2: réinjection idempotente (jamais deux <h1>)')
console.log('OK Test 3: un <h1> vide est refusé')
console.log('OK Test 4: aucune injection hors #root')
console.log('OK Test 5: les 4 surfaces EN/ES sont câblées, éditorial exclu')
