#!/usr/bin/env node
'use strict'

/**
 * veilleur-vintage-mascot.test.cjs — verrou de la mascotte « Veilleur vintage ».
 *
 * Contrat verrouillé (les validateurs sont mutation-testés en fin de fichier :
 * le test prouve qu'il ÉCHOUE sur une régression réelle) :
 *  1. PRÉSENCE : SVG complet, racine identifiée, un seul exemplaire de chaque
 *     plan (corps, œil, antenne, panneaux gauche/droit), ordre des plans.
 *  2. DIMENSIONS : width=height=size demandé, viewBox 120, taille invalide
 *     repliée ; les width/height internes ne sont que de la géométrie <rect>.
 *  3. TOKENS : toute peinture (fill/stroke) est var(--oi-*), url(#vv*) ou
 *     none ; zéro couleur brute (#hex, rgb, hsl) ; chaque motif référencé
 *     est défini.
 *  4. AUCUNE IMAGE EXTERNE : pas de <image>, pas de href, pas d'URL réseau.
 *  5. HUMEURS : chaque humeur peint son token ; alias/valeurs inconnues
 *     repliés honnêtement.
 *  6. INTÉGRATION : ChasseHome monte <VeilleurVintage> sur la barre haute,
 *     rollback ?mascotvintage=0 (le Veilleur 2D reste le chemin de repli).
 *  7. ANIMATION « GIF » : keyframes en PALIERS (steps(1)) uniquement, frames
 *     discrètes (flottement/clignement/regard/signal), neutralisées par
 *     prefers-reduced-motion ; aucun token --oi-* redéfini hors du design
 *     system partagé ; sélecteurs scopés .vv.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const ROOT = path.resolve(__dirname, '..', '..')
const MOD_PATH = path.join(ROOT, 'src', 'lib', 'veilleur-vintage.mjs')
const JSX_PATH = path.join(ROOT, 'src', 'VeilleurVintage.jsx')
const CSS_PATH = path.join(ROOT, 'src', 'VeilleurVintage.css')
const CHASSE_PATH = path.join(ROOT, 'src', 'ChasseHome.jsx')

// ── validateurs réutilisables (mutés plus bas pour prouver qu'ils mordent) ────
const PAINT = /(?:^|\s)(fill|stroke)="([^"]*)"/g
const TOKEN = /^var\(--oi-[a-z0-9-]+\)$/

function assertTokenPaints(svg) {
  for (const m of svg.matchAll(PAINT)) {
    const value = m[2]
    const ok = TOKEN.test(value) || value === 'none' || /^url\(#vv[A-Za-z]+\)$/.test(value)
    assert.ok(ok, `peinture hors tokens : ${m[1]}="${value}"`)
  }
}

function assertNoRawColor(svg) {
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(svg), 'couleur hexadécimale brute interdite (tokens .oi uniquement)')
  assert.ok(!/\brgba?\(/i.test(svg), 'rgb()/rgba() brut interdit (tokens .oi uniquement)')
  assert.ok(!/\bhsla?\(/i.test(svg), 'hsl()/hsla() brut interdit (tokens .oi uniquement)')
}

function assertNoExternalImage(svg) {
  assert.ok(!/<image\b/i.test(svg), '<image> interdit : la mascotte est du SVG pur')
  assert.ok(!/\bhref\s*=/i.test(svg), 'href interdit : aucune ressource externe')
  assert.ok(!/url\(\s*['"]?(?:https?:)?\/\//i.test(svg), 'URL réseau interdite dans url()')
  assert.ok(!/\.(png|jpe?g|webp|gif|svg)\b/i.test(svg), 'référence à un fichier image externe interdite')
}

function assertRootDimensions(svg, size) {
  const root = /^<svg\b[^>]*>/.exec(svg)
  assert.ok(root, 'racine <svg> attendue')
  const tag = root[0]
  assert.ok(new RegExp(`(?:^|\\s)width="${size}"`).test(tag), `width="${size}" attendu sur la racine`)
  assert.ok(new RegExp(`(?:^|\\s)height="${size}"`).test(tag), `height="${size}" attendu sur la racine`)
  assert.ok(/(?:^|\s)viewBox="0 0 120 120"/.test(tag), 'viewBox 120 attendu sur la racine')
  assert.equal((svg.match(/<svg\b/g) || []).length, 1, 'un seul élément <svg>')
  const inner = svg.slice(tag.length)
  for (const t of inner.match(/<[a-z]+[^>]*>/g) || []) {
    if (/\swidth="/.test(t) || /\sheight="/.test(t)) assert.ok(/^<(rect|pattern)\b/.test(t), `dimension inattendue hors géométrie : ${t.slice(0, 48)}`)
  }
}

/** Une animation « GIF » est en PALIERS : chaque keyframe utilisée doit
    s'appliquer avec steps(1), jamais d'interpolation fluide. */
function assertSteppedAnimation(css) {
  const animations = [...css.matchAll(/animation:\s*([^;]+);/g)].map((m) => m[1]).filter((v) => !/^none\b/.test(v))
  assert.ok(animations.length >= 4, `au moins 4 animations attendues (reçu ${animations.length})`)
  for (const a of animations) {
    assert.ok(/steps\(1/.test(a), `animation non discrète (pas de steps(1)) : ${a}`)
    assert.ok(!/\binfinite\b/.test(a) === false, `animation en boucle attendue : ${a}`)
  }
  for (const k of css.matchAll(/@keyframes\s+([A-Za-z-]+)/g)) {
    const block = css.slice(css.indexOf(k[0]))
    const stops = block.match(/\d+%(?:,\s*\d+%)*\s*\{/g) || []
    assert.ok(stops.length >= 2, `@keyframes ${k[1]} doit avoir des frames explicites`)
  }
}

// ── exécution ────────────────────────────────────────────────────────────────
;(async () => {
  const { veilleurVintageSvg, normalizeMood, VV_MOODS } = await import(pathToFileURL(MOD_PATH).href)
  assert.equal(typeof veilleurVintageSvg, 'function', 'veilleurVintageSvg doit être exporté')

  // 1. PRÉSENCE ──────────────────────────────────────────────────────────────
  const svg = veilleurVintageSvg({ mood: 'serein', size: 72 })
  assert.ok(svg.startsWith('<svg '), 'le rendu commence par <svg')
  assert.ok(svg.trimEnd().endsWith('</svg>'), 'le rendu est un SVG fermé')
  assert.ok(/data-mascot="veilleur-vintage"/.test(svg), 'racine identifiable data-mascot="veilleur-vintage"')
  assert.ok(/class="vv"/.test(svg), 'classe racine .vv (animations scopées)')
  assert.ok(/aria-hidden="true"/.test(svg), 'décoratif par défaut (le texte porte le sens)')
  for (const part of ['body', 'eye', 'antenna', 'wing-left', 'wing-right']) {
    const n = (svg.match(new RegExp(`data-vv-part="${part}"`, 'g')) || []).length
    assert.equal(n, 1, `plan « ${part} » attendu exactement une fois (reçu ${n})`)
  }
  assert.ok(svg.indexOf('data-vv-part="wing-left"') < svg.indexOf('data-vv-part="body"'), 'les panneaux doivent être derrière le corps')
  assert.ok(svg.indexOf('data-vv-part="body"') < svg.indexOf('data-vv-part="eye"'), 'l\'œil doit être devant le corps')

  // 2. DIMENSIONS ───────────────────────────────────────────────────────────
  for (const size of [12, 26, 44, 52, 72, 88, 120]) assertRootDimensions(veilleurVintageSvg({ size }), size)
  assertRootDimensions(veilleurVintageSvg({ size: 0 }), 72)
  assertRootDimensions(veilleurVintageSvg({ size: 'abc' }), 72)
  assertRootDimensions(veilleurVintageSvg({ size: 5000 }), 512)
  assertRootDimensions(veilleurVintageSvg({}), 72)

  // 3. TOKENS ───────────────────────────────────────────────────────────────
  for (const mood of Object.keys(VV_MOODS)) {
    const out = veilleurVintageSvg({ mood, size: 72 })
    assertTokenPaints(out)
    assertNoRawColor(out)
    for (const m of out.matchAll(/url\(#([A-Za-z0-9-]+)\)/g)) {
      assert.ok(out.includes(`id="${m[1]}"`), `motif référencé mais non défini : #${m[1]}`)
    }
  }

  // 4. AUCUNE IMAGE EXTERNE ─────────────────────────────────────────────────
  assertNoExternalImage(svg)

  // 5. HUMEURS ─────────────────────────────────────────────────────────────
  const expected = { serein: 'ok', scan: 'gold', vigilant: 'warn', alerte: 'bad' }
  for (const [mood, tok] of Object.entries(expected)) {
    assert.equal(VV_MOODS[mood], tok, `token attendu pour ${mood}`)
    const out = veilleurVintageSvg({ mood })
    assert.ok(out.includes(`data-mood="${mood}"`), `data-mood=${mood}`)
    assert.ok(out.includes(`fill="var(--oi-${tok})"`), `l'iris de ${mood} doit peindre var(--oi-${tok})`)
  }
  assert.equal(normalizeMood('calm'), 'serein', 'alias historique calm → serein')
  assert.equal(normalizeMood('alert'), 'alerte', 'alias historique alert → alerte')
  assert.equal(normalizeMood('inconnue'), 'serein', 'humeur inconnue repliée sur serein')
  assert.equal(normalizeMood(undefined), 'serein', 'humeur absente repliée sur serein')

  // 6. INTÉGRATION (surface : barre haute de ChasseHome, accueil par défaut) ──
  const chasse = fs.readFileSync(CHASSE_PATH, 'utf8')
  assert.ok(/import\s+VeilleurVintage\s+from\s+["']\.\/VeilleurVintage\.jsx["']/.test(chasse), 'ChasseHome importe VeilleurVintage')
  assert.ok(/function\s+mascotVintageOn\s*\(/.test(chasse), 'flag mascotVintageOn défini')
  assert.ok(/mascotvintage=0/.test(chasse), 'rollback ?mascotvintage=0 présent')
  assert.ok(/<VeilleurVintage[^>]*mood=\{mood\}[^>]*size=\{52\}/.test(chasse), 'la mascotte vintage remplace la 2D dans la barre haute (52 px)')
  assert.ok(/<Veilleur\s+mood=\{mood\}\s+size=\{52\}\/>/.test(chasse), 'le Veilleur 2D reste le chemin de repli')
  assert.ok(/mascotVintageOn\(\)\s*\?/.test(chasse), 'le rendu est conditionné par le flag')

  // 7. ANIMATION « GIF », MOUVEMENT & PORTÉE ────────────────────────────────
  const css = fs.readFileSync(CSS_PATH, 'utf8')
  assertSteppedAnimation(css)
  assert.ok(/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(css), 'bloc reduced-motion requis')
  const rmBlock = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
  for (const cls of ['.vv-float', '.vv-blink', '.vv-look', '.vv-sig']) assert.ok(rmBlock.includes(cls), `${cls} neutralisé sous reduced-motion`)
  assert.ok(/animation:\s*none/.test(rmBlock), 'reduced-motion doit couper les animations')
  assert.ok(!/--oi-[a-z0-9-]+\s*:/.test(css), 'aucun token --oi-* redéfini hors du design system partagé')
  for (const line of css.split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('@') || t.startsWith('}') || t.startsWith('/*') || !t.includes('{')) continue
    const sel = t.slice(0, t.indexOf('{')).trim()
    if (/^[\d.%,\s]+$/.test(sel)) continue // étape de @keyframes
    assert.ok(sel.startsWith('.vv'), `sélecteur non scopé sous .vv : ${sel}`)
  }
  const jsx = fs.readFileSync(JSX_PATH, 'utf8')
  assert.ok(/veilleurVintageSvg\(\{\s*mood,\s*size\s*\}\)/.test(jsx), 'l\'enveloppe React consomme la fonction pure testée ici')
  assert.ok(!/<image\b|\bhref\s*=|https?:\/\//i.test(jsx.replace(/\/\*[\s\S]*?\*\//g, '')), 'aucune ressource externe dans le composant')

  // ── MUTATION-TEST : les validateurs mordent vraiment ─────────────────────
  const mustThrow = (fn, why) => assert.throws(fn, undefined, `mutation non détectée : ${why}`)
  mustThrow(() => assertTokenPaints(svg.replace('var(--oi-ok)', '#22C55E')), 'peinture brute')
  mustThrow(() => assertNoRawColor(svg.replace('var(--oi-gold)', '#ffc72c')), 'couleur brute')
  mustThrow(() => assertNoRawColor(svg.replace('var(--oi-gold)', 'rgba(255,199,44,.8)')), 'rgba brut')
  mustThrow(() => assertNoExternalImage(svg.replace('</svg>', '<image href="https://cdn.example/v.png"/></svg>')), 'image externe')
  mustThrow(() => assertNoExternalImage(veilleurVintageSvg({}).replace('</svg>', '<use href="/assets/x.svg#a"/></svg>')), 'href externe')
  mustThrow(() => assertRootDimensions(svg.replace('width="72"', 'width="0"'), 72), 'largeur nulle')
  mustThrow(() => assertRootDimensions(svg.replace('height="72"', 'height="96"'), 72), 'hauteur incohérente')
  mustThrow(() => assertSteppedAnimation(css.replace('steps(1, end)', 'ease')), 'interpolation fluide')

  console.log('OK — mascotte Veilleur vintage (SVG pur, tokens .oi, 4 humeurs, frames en paliers, rollback mascotvintage, reduced-motion, validateurs mutation-testés)')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
