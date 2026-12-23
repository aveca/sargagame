#!/usr/bin/env node
'use strict'

/**
 * fiche-dive-oi-contrast.test.cjs — verrou D3 (SARG-PE2027-D3-FICHE-20261216-01).
 *
 * DÉFAUTS MESURÉS au pixel (Chromium 390x844, fiche /plages/<slug>/ ouverte) :
 *   « À VÉRIFIER »            1,93:1   « il y a 34 h (périmée) »  1,8:1
 *   mention                   1:1     étoiles de preuve sociale 1,56:1
 *   « PLAGE DU MARIN » (date)  1,26:1  flèche retour / langues   1,26-1,9:1
 *   « Voir la preuve »        RECOUVERT (pointer-events:none, autre élément au point)
 *   6 à 9 cibles tactiles < 44 px par étage (retour 79x32, fraîcheur 136x29, FR/EN/ES 37x31,
 *   pastille de statut 229x34, liens de zones 28 px, fil d'Ariane 13 px).
 *
 * CAUSES RACINES verrouillées ici :
 *  1. texte de statut/date/âge sur fond translucide (rgba(8,18,16,.42-.5)) au-dessus
 *     de la scène claire → contraste réel effondré ; le correctif est un fond de
 *     verre sombre OPAQUE à ≥ .9 d'alpha ;
 *  2. copie posée à même l'illustration sans voile propre → blanc sur blanc ;
 *  3. le skin global .theme-comic button/[role=button]{…!important} repeignait les
 *     contrôles de la plongée en carte crème (texte clair sur blanc) ;
 *  4. cibles tactiles sans min-height 44 px ;
 *  5. le CTA de preuve était sous un frère du calque de copie (pointer-events / z).
 *
 * CONTRAT : la fiche consomme les tokens .oi du design system (mêmes noms ; les
 * valeurs du thème sombre sont ancrées localement car la plongée est une surface
 * sombre verrouillée, jamais le thème clair de la page), toutes les paires
 * critiques ≥ 4,5:1 (≥ 3:1 pour le texte large), les cibles ≥ 44 px, et le CTA
 * de preuve reste cliquable.
 *
 * MUTATION-TESTÉ : le même vérificateur tourne sur des copies mutées de la CSS
 * (fond translucide, voile retiré, cible réduite, pointer-events fautif) et
 * DOIT échouer pour chacune.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const { FICHE_DIVE_CSS, FICHE_DIVE_MARKUP } = require(path.join(ROOT, 'scripts/lib/fiche-dive-assets.cjs'))
const DS_CSS = fs.readFileSync(path.join(ROOT, 'src/design-system/ocean-intelligence.css'), 'utf8')

// ── WCAG 2.x ────────────────────────────────────────────────────────────────
const hexToRgb = (h) => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(h).trim())
  if (!m) return null
  const s = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1]
  const n = parseInt(s, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const parseColor = (v) => {
  if (!v) return null
  const s = String(v).trim()
  if (s.startsWith('#')) return hexToRgb(s)
  const m = /^rgba?\(([^)]+)\)$/.exec(s)
  if (!m) return null
  const p = m[1].split(',').map(x => parseFloat(x.trim()))
  return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]
}
const luminance = (rgb) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
}
const contrast = (a, b) => {
  const l1 = luminance(a), l2 = luminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}
const alpha = (c) => (c[3] == null ? 1 : c[3])
const over = (fg, bg) => [0, 1, 2].map(i => fg[i] * alpha(fg) + bg[i] * (1 - alpha(fg)))
const WHITE = [255, 255, 255]
// Premier stop opaque d'un dégradé de voile = le contraste garanti au premier pixel de texte.
const scrimFloor = (gradient) => {
  const stops = [...String(gradient).matchAll(/rgba?\([^)]*\)/g)].map(m => parseColor(m[0])).filter(Boolean)
  return stops.find(s => alpha(s) > 0) || null
}

// ── CSS minimal : règles + tokens ───────────────────────────────────────────
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '')
const parseRules = (css) => {
  const rules = []
  const text = stripComments(css)
  let i = 0
  while (i < text.length) {
    const open = text.indexOf('{', i)
    if (open === -1) break
    const prelude = text.slice(i, open).trim()
    let depth = 1, j = open + 1
    while (j < text.length && depth > 0) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++ }
    const body = text.slice(open + 1, j - 1)
    if (!/^@/.test(prelude)) rules.push({ selectors: prelude.split(',').map(s => s.trim()), body })
    i = j
  }
  return rules
}
const tokenBlock = (css, selector) => {
  const rules = parseRules(css)
  const r = rules.find(r => r.selectors.length === 1 && r.selectors[0] === selector)
  assert.ok(r, 'bloc de tokens introuvable : ' + selector)
  const tokens = {}
  for (const decl of r.body.split(';')) {
    const k = decl.indexOf(':')
    if (k === -1) continue
    const name = decl.slice(0, k).trim()
    if (name.startsWith('--')) tokens[name] = decl.slice(k + 1).trim()
  }
  return tokens
}
const D1_DARK = tokenBlock(DS_CSS, ':root')
const D1_LIGHT = tokenBlock(DS_CSS, ':root[data-oi-theme="light"]')
const FICHE = tokenBlock(FICHE_DIVE_CSS, ':root')
const FICHE_RULES = parseRules(FICHE_DIVE_CSS)
const TOKENS = { ...D1_DARK, ...FICHE }

const resolve = (value, tokens, depth = 0) => {
  if (depth > 8) return value
  return String(value).replace(/var\((--[\w-]+)(?:,\s*([^)]*))?\)/g, (m, name, fb) => {
    if (tokens[name] != null) return resolve(tokens[name], tokens, depth + 1)
    if (fb != null) return fb
    return m
  })
}
// La CSS embarquée est scopée `#sg-fiche-dive …` : on lit les deux formes.
const bodies = (selector) => FICHE_RULES
  .filter(r => r.selectors.includes(selector) || r.selectors.includes('#sg-fiche-dive ' + selector))
  .map(r => r.body).join(';')
const decls = (selector) => {
  const out = {}, important = {}
  for (const decl of bodies(selector).split(';')) {
    const k = decl.indexOf(':')
    if (k === -1) continue
    const name = decl.slice(0, k).trim()
    let val = decl.slice(k + 1).trim()
    if (!name) continue
    const isImportant = /!important$/.test(val)
    if (isImportant) val = val.replace(/!important$/, '').trim()
    if (important[name] && !isImportant) continue // une déclaration !important gagne
    out[name] = val
    important[name] = isImportant
  }
  return out
}
const colorOf = (selector, prop = 'color') => {
  const v = decls(selector)[prop]
  return v ? parseColor(resolve(v, TOKENS)) : null
}
// Couleur héritée : remonte la chaîne de sélecteurs (.cta .s → .cta) comme le ferait
// la cascade réelle quand l'élément ne déclare pas sa propre couleur.
const inheritedColorOf = (selector) => {
  const parts = selector.split(/\s+/)
  for (let k = parts.length; k >= 1; k--) {
    const c = colorOf(parts.slice(0, k).join(' '))
    if (c) return c
  }
  return null
}

// ── Le contrat, en une fonction pure : mutation-testable ────────────────────
const CRITICAL_PAIRS = [
  // [label, sélecteur texte, sélecteur fond, seuil]
  ['fraîcheur (âge, teal)', '.freshpill .t', '.freshpill', 4.5],
  ['fraîcheur (âge, mono)', '.statuspill .pf', '.statuspill', 4.5],
  ['eyebrow (11 px)', '.eyebrow', '.beatcopy::before', 4.5],
  ['eyebrow date (11 px)', '.eyebrow .dt', '.beatcopy::before', 4.5],
  ['verdict verbe (grand)', '.verdictverbal', '.beatcopy::before', 3],
  ['verdict mot-clé (grand)', '.verdictverbal .hl', '.beatcopy::before', 3],
  ['titre de beat (grand)', 'h2.head', '.beatcopy::before', 3],
  ['sous-titre 14 px', '.sub', '.beatcopy::before', 4.5],
  ['score chiffre', '.scoreblob .num b', '.scoreblob', 4.5],
  ['score libellé', '.scoreblob .num span', '.scoreblob', 4.5],
  ['chip facteur bon', '.chip.good', '.chip', 4.5],
  ['chip facteur alerte', '.chip.bad', '.chip', 4.5],
  ['étoiles preuve sociale', '.social .stars', '.social', 4.5],
  ['preuve sociale (titre)', '.social b', '.social', 4.5],
  ['preuve sociale (texte)', '.social span', '.social', 4.5],
  ['H2S texte', '.h2sbadge .lvltxt', '.h2sbadge', 4.5],
  ['H2S description', '.h2sdisc', '.beatcopy::before', 4.5],
  ['régime (titre)', '.regimebox .rtxt b', '.regimebox', 4.5],
  ['régime (texte)', '.regimebox .rtxt span', '.regimebox', 4.5],
  ['régime (%)', '.regimering .rn b', '.regimebox', 4.5],
  ['régime libellé', '.regimering .rn span', '.regimebox', 4.5],
  ['prévision jour', '.fcday .fcl', '.beatcopy::before', 4.5],
  ['plan B nom', '.pbcard .pn', '.pbcard', 4.5],
  ['plan B score', '.pbcard .pf', '.pbcard', 4.5],
  ['crédit pied de page', '.foot-credit', '.beatcopy::before', 4.5],
  ['réassurance', '.reassure', '.beatcopy::before', 4.5],
  ['fil d’Ariane', '.breadcrumb', '.beatcopy::before', 4.5],
  ['lien de zone', '.zonelinks a', '.zonelinks a', 4.5],
  ['CTA (t)', '.cta .t', '.cta', 4.5],
  ['CTA (s)', '.cta .s', '.cta', 4.5],
  ['langue active', '.langs button[aria-pressed="true"]', '.langs button[aria-pressed="true"]', 4.5],
]

// États rendus par le moteur (fixtures déterministes ; le TEXTE est déjà verrouillé
// par tests/unit/fiche-dive-observation-freshness.test.cjs, on verrouille ici la
// lisibilité de leur couleur sur la pastille de verre sombre).
const STATE_FIXTURES = [
  ['frais · propre', '--oi-ok'],
  ['frais · modéré', '--oi-warn'],
  ['frais · à éviter', '--oi-bad'],
  ['daté (12-36 h)', '--oi-warn'],
  ['périmé (>=36 h)', '--oi-warn'],
  ['suspendu', '--oi-warn'],
  ['indisponible', '--oi-bad'],
  ['inconnu', '--oi-warn'],
  ['H₂S · faible', '--oi-gold'],
]

// Cibles tactiles : [sélecteur, dimensions exigées]
const TARGETS = [
  ['.backbtn', ['min-height']],
  ['.freshpill', ['min-height']],
  ['.langs button', ['min-height', 'min-width']],
  ['.statuspill', ['min-height']],
  ['.zonelinks a', ['min-height']],
  ['.breadcrumb a', ['min-height']],
]
const TARGET_MIN = 44

// Le skin de thème SPA ne doit jamais repeindre ces contrôles de la plongée.
const SKIN_RESET = ['.backbtn', '.freshpill', '.langs button', '.statuspill', '.scoreblob', '.regimebox', '.social']

function runChecks(css) {
  const rules = parseRules(css)
  const localTokens = {}
  const rootRule = rules.find(r => r.selectors.length === 1 && r.selectors[0] === ':root')
  if (rootRule) for (const d of rootRule.body.split(';')) {
    const k = d.indexOf(':'); if (k === -1) continue
    const name = d.slice(0, k).trim(); if (name.startsWith('--')) localTokens[name] = d.slice(k + 1).trim()
  }
  const tok = { ...D1_DARK, ...localTokens }
  const rb = (sel) => rules
    .filter(r => r.selectors.includes(sel) || r.selectors.includes('#sg-fiche-dive ' + sel))
    .map(r => r.body).join(';')
  const rd = (sel) => {
    const o = {}, imp = {}
    for (const d of rb(sel).split(';')) {
      const k = d.indexOf(':')
      if (k === -1) continue
      const n = d.slice(0, k).trim()
      if (!n) continue
      let val = d.slice(k + 1).trim()
      const isImp = /!important$/.test(val)
      if (isImp) val = val.replace(/!important$/, '').trim()
      if (imp[n] && !isImp) continue
      o[n] = val
      imp[n] = isImp
    }
    return o
  }
  const rc = (sel, prop = 'color') => { const v = rd(sel)[prop]; return v ? parseColor(resolve(v, tok)) : null }
  const out = []
  const check = (ok, label) => out.push({ ok, label })

  // 1. Ancrage D1 : les tokens du thème sombre consommés par la fiche ne dérivent pas.
  const norm = (v) => String(v == null ? '' : v).replace(/\s+/g, '')
  for (const name of ['--oi-ink', '--oi-ink-2', '--oi-ink-3', '--oi-accent', '--oi-gold', '--oi-gold-deep', '--oi-ok', '--oi-warn', '--oi-bad', '--oi-dated', '--oi-glass', '--oi-surface', '--oi-line', '--oi-line-strong', '--oi-gold-ink']) {
    check(norm(localTokens[name]) === norm(D1_DARK[name]), `token ${name} ancré sur la valeur sombre D1 (${localTokens[name]} vs ${D1_DARK[name]})`)
  }
  // 2. Toute la géométrie passe par le token partagé (48 px dans les 2 thèmes, refonte zéro 2026-12-23).
  const targetLight = D1_LIGHT['--oi-target'] || D1_DARK['--oi-target'] // partagé : déclaré une fois
  check(resolve(D1_DARK['--oi-target'], D1_DARK) === '48px' && resolve(targetLight, D1_LIGHT) === '48px', '--oi-target = 48px sombre ET clair')

  // 3. Contrastes des paires critiques.
  const alpha = (c) => (c[3] == null ? 1 : c[3])
  for (const [label, fgSel, bgSel, need] of CRITICAL_PAIRS) {
    let fg = rc(fgSel) || inheritedColorOf(fgSel)
    const op = parseFloat(rd(fgSel).opacity || '1')
    if (fg && op < 1) fg = [fg[0], fg[1], fg[2], alpha(fg) * op]
    let bg = rc(bgSel, 'background')
    if (bgSel === '.beatcopy::before') {
      // plancher garanti = premier stop opaque du voile (haut de la copie), PAS le max :
      // c'est le contraste réel au premier pixel de texte qui doit tenir.
      const floor = scrimFloor(rd('.beatcopy::before').background || '')
      bg = floor ? over(floor, WHITE) : null // pire cas : scène blanche
    } else if (bgSel === '.cta') {
      // dégradé or : tester le stop le plus clair (le pire pour le texte encre)
      const grad = rd('.cta').background || ''
      const stops = [...grad.matchAll(/(#[0-9a-f]{3,6}|rgba?\([^)]*\)|var\(--[\w-]+\))/gi)].map(m => parseColor(resolve(m[0], tok))).filter(Boolean)
      bg = stops.sort((a, b) => luminance(b) - luminance(a))[0] || null
    } else if (bg && bg.length === 4 && bg[3] < 1) {
      bg = over(bg, WHITE) // pire cas : scène blanche sous le verre
    }
    if (!fg || !bg) { check(false, `${label} : couleurs résolues`); continue }
    if (alpha(fg) < 1) fg = over(fg, bg)
    const cr = contrast(fg, bg)
    check(cr >= need, `${label} : ${cr.toFixed(2)}:1 >= ${need}:1`)
  }

  // 4. Verre suffisamment opaque : jamais de texte sur un fond translucide.
  for (const sel of ['.freshpill', '.statuspill', '.chip', '.social', '.h2sbadge', '.regimebox', '.pbcard', '.scoreblob']) {
    const bg = rc(sel, 'background')
    check(bg && bg.length === 4 && bg[3] >= 0.9, `${sel} : fond de verre opaque (alpha ${bg ? bg[3] : 'absent'} >= .9)`)
  }
  // 5. Voile de lisibilité sous la copie.
  {
    const floor = scrimFloor(rd('.beatcopy::before').background || '')
    const a = floor ? alpha(floor) : 0
    check(a >= 0.85, `voile de copie : alpha au premier pixel de texte ${a} >= .85`)
    const beforePE = rd('.beatcopy::before')['pointer-events']
    check(beforePE === 'none', 'voile de copie : pointer-events none (ne vole aucun tap)')
  }
  // 6. États du moteur lisibles sur la pastille.
  {
    const glass = over(parseColor(resolve(tok['--oi-glass'], tok)), WHITE)
    for (const [label, token] of STATE_FIXTURES) {
      const c = parseColor(resolve(tok[token], tok))
      check(!!c && contrast(c, glass) >= 4.5, `état ${label} : ${c ? contrast(c, glass).toFixed(2) : '?'}:1 >= 4.5`)
    }
  }
  // 7. Cibles tactiles >= 44 px.
  for (const [sel, props] of TARGETS) {
    const d = rd(sel)
    for (const prop of props) {
      const v = d[prop] || ''
      const num = parseFloat(resolve(v.replace(/var\(--oi-target[^)]*\)/, 'var(--oi-target)'), tok).replace(/[^\d.]/g, ''))
      check(/--oi-target/.test(v) && num >= TARGET_MIN, `${sel} ${prop} >= ${TARGET_MIN} px (reçu ${v || 'absent'})`)
    }
  }
  // 8. Empilement : le calque de copie est au-dessus de la scène/du voile ;
  //    seuls des éléments non cliquables (ou le chrome ancré en haut) le surplombent.
  {
    const z = (sel) => parseInt((rd(sel)['z-index'] || '0'), 10)
    const zCopy = z('.copylayer'), zVeil = z('.veil')
    check(zCopy > zVeil, `copie z${zCopy} > voile z${zVeil}`)
    check(rd('.copylayer')['pointer-events'] === 'none', 'calque de copie : pointer-events none (seul l’étage actif capte)')
    check(rd('.beatcopy.on')['pointer-events'] === 'auto', 'beatcopy actif : pointer-events auto')
    check(rd('.scrollhint')['pointer-events'] === 'none', 'scrollhint : pointer-events none')
    check(rd('.touchhint')['pointer-events'] === 'none', 'touchhint : pointer-events none')
    const chrome = rd('.chrome')
    check(chrome.top === '0' && !chrome.bottom, 'chrome ancré en haut uniquement (jamais sur la copie)')
    check(/<button[^>]*id="ctaArrive"/.test(FICHE_DIVE_MARKUP), 'CTA de preuve = vrai <button id="ctaArrive">')
  }
  // 9. Le skin de thème SPA est neutralisé sur les contrôles de la plongée.
  {
    const resetRules = rules.filter(r => /!important/.test(r.body) && /background/.test(r.body))
    for (const sel of SKIN_RESET) {
      const hit = resetRules.some(r => r.selectors.some(s => s === '#sg-fiche-dive ' + sel || s.split(',').map(x => x.trim()).includes('#sg-fiche-dive ' + sel)))
      // en CSS non scopé (proto) les sélecteurs sont nus : accepte les deux formes
      const hitBare = resetRules.some(r => r.selectors.includes(sel))
      check(hit || hitBare, `skin de thème neutralisé : ${sel}`)
    }
  }
  return out
}

// ── 1. La fiche réelle passe le contrat ─────────────────────────────────────
const results = runChecks(FICHE_DIVE_CSS)
let failures = 0
for (const r of results) {
  if (r.ok) console.log('  OK ' + r.label)
  else { failures++; console.error('  X ' + r.label) }
}
assert.equal(failures, 0, `${failures} violation(s) du contrat de contraste / cibles / empilement`)

// ── 2. Mutation-test : chaque régression réintroduite DOIT échouer ──────────
const MUTATIONS = [
  ['fond translucide (ancien verre)', /background:var\(--oi-glass\)!important/g, 'background:rgba(8,18,16,.5)!important'],
  ['voile de copie affaibli', 'rgba(6,19,27,.86) 96px', 'rgba(6,19,27,.2) 96px'],
  ['cible réduite à 32 px', 'min-height:var(--oi-target,44px)', 'min-height:32px'],
  ['scrollhint cliquable', /(\.scrollhint\{[^}]*?)pointer-events:none/, '$1pointer-events:auto'],
  ['verre clair (thème clair fuité)', '--oi-glass:rgba(6,19,27,.92)', '--oi-glass:rgba(250,248,241,.92)'],
]
for (const [label, find, repl] of MUTATIONS) {
  const mutated = FICHE_DIVE_CSS.replace(find, repl)
  assert.notEqual(mutated, FICHE_DIVE_CSS, `mutation « ${label} » non appliquée (motif introuvable)`)
  const res = runChecks(mutated)
  const caught = res.filter(r => !r.ok)
  assert.ok(caught.length > 0, `mutation « ${label} » NON détectée`)
  console.log(`  OK mutation « ${label} » détectée (${caught.length} échec(s), ex. ${caught[0].label})`)
}

console.log('\nFICHE_DIVE_OI_CONTRAST_TESTS PASS')
