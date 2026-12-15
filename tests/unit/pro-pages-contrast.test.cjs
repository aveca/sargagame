#!/usr/bin/env node
'use strict'
// Gardien de contraste des pages /pro/ statiques (SARG-PRO-PAGES-CONTRAST).
//
// Mesuré au navigateur (Chromium, build local, 390x844 et 1280x800) AVANT
// correction (cycle 45) :
//   · .sec-eyebrow  #009E8E sur crème #FDFCF7   → 3,25:1  (244 occurrences, 30 pages)
//   · a.vert .go    #E8A800 sur blanc #FFFFFF   → 2,09:1
//   · liens/étiquettes teal #009E8E sur clair  → 3,25-3,34:1
//   · .eyebrow      #3fd07f sur le hero          → 3,5-4,3:1 (arrêt clair du dégradé)
//   · .proof .sec-eyebrow #3fd07f               → 4,44:1
//   · verdict de démo #22C55E sur aquarelle dorée → 1,4-4,0:1
// Après correction : variantes texte assombries sur fond clair, éclaircies sur
// fond sombre, pastille sombre pour l'eyebrow du hero /pro/espace/.
// Seuil WCAG AA : 4,5:1 texte normal, 3:1 grand texte (≥24px ou gras ≥18,66px).
//
// Ce test verrouille le CONTRASTE CALCULÉ, pas une couleur littérale :
// remettre un accent brut en texte sur fond clair échoue ici.
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')
const PRO = path.join(ROOT, 'public', 'pro')
const TOKENS_FILE = path.join(ROOT, 'public', 'a-propos', 'colors_and_type.css')

let failures = 0
let checks = 0
function check(ok, label) {
  checks++
  if (!ok) { failures++; console.error('  X ' + label) }
}

// ── WCAG 2.x relative luminance / contrast ratio ─────────────────────────────
const hexToRgb = h => {
  const m = /^#([0-9a-f]{6})$/i.exec((h || '').trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const luminance = rgb => {
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
}
const contrast = (a, b) => {
  const l1 = luminance(a), l2 = luminance(b)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}
const hex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('')

// ── Tokens (bloc :root clair uniquement, le thème sombre est après) ──────────
const tokensSrc = fs.readFileSync(TOKENS_FILE, 'utf8').split('html.theme-dark')[0]
const GLOBAL_TOKENS = {}
for (const m of tokensSrc.matchAll(/(--sg-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) GLOBAL_TOKENS[m[1]] = m[2].trim()

const resolveWith = (value, local) => {
  if (!value) return null
  let v = value.trim()
  for (let i = 0; i < 4; i++) {
    const varM = /^var\((--sg-[a-z0-9-]+)(?:,\s*([^)]+))?\)$/i.exec(v)
    if (!varM) break
    v = (local[varM[1]] || GLOBAL_TOKENS[varM[1]] || varM[2] || '').trim()
  }
  const h = hexToRgb(v)
  if (h) return h
  const rgbM = /^rgba?\(([^)]+)\)$/i.exec(v)
  if (rgbM) {
    const p = rgbM[1].split(',').map(Number)
    if (p.length === 4 && p[3] < 1) return null // translucide : non vérifié ici
    return [p[0], p[1], p[2]]
  }
  return null
}

// ── Surfaces ────────────────────────────────────────────────────────────────
const CREAM = resolveWith('var(--sg-bg)', {}) || hexToRgb('#FDFCF7')
const WHITE = hexToRgb('#FFFFFF')
const CARD_DARK = hexToRgb('#0B2230')     // fond sombre des sections proof/cal
const HERO_WORST = hexToRgb('#155A5A')    // arrêt le plus clair du dégradé hero

// ── Règles suivies : sélecteur exact → surface de référence ──────────────────
// Texte sur fond CLAIR (crème de page ou carte blanche) : seuil 4,5:1.
const LIGHT_RULES = {
  '.sec-eyebrow': CREAM,
  '.rel .rk': WHITE,
  '.rl .k': WHITE,
  '.body-p a.inl': CREAM,
  '.prose a.inline': CREAM,
  '.customlink': WHITE,
  'a.vert .go': WHITE,
  '.kick': CREAM,
  '.credit': WHITE,
  '.credit a': WHITE,
  '.form-ok': CREAM,
  '.form-ok a': CREAM,
  '.col.good h3': CREAM,
  '.col.bad h3': CREAM,
  '.plan li::before': WHITE,
  '.col.good li::before': WHITE,
}
// Texte sur fond SOMBRE (hero / proof / calendrier) : seuil 4,5:1 contre
// l'arrêt le plus clair du fond, pour ne jamais dépendre de la position.
const DARK_RULES = ['.eyebrow', '.proof .sec-eyebrow', '.cal .sec-eyebrow', '.liveband .sec-eyebrow', '.gauge .regime', '.gauge .big', '.proofline b']

// Accents bruts : jamais en couleur de TEXTE sur fond clair.
const RAW_ACCENTS = new Set(['var(--sg-teal)', 'var(--sg-gold)', 'var(--sg-gold-l)', 'var(--sg-clean)', 'var(--sg-clean-l)', '#3fd07f', '#22C55E', '#16A34A', '#FFC72C', '#E8A800', '#009E8E'])
const DARK_CONTEXT = /\.hero|\.proof|\.cal\b|\.calbar|\.band|\.night|\.dark|\.liveband|\.demo-frame|\.gauge|header|footer|\.token-row/

// ── Pages ──────────────────────────────────────────────────────────────────
const pages = []
const walk = d => {
  for (const e of fs.readdirSync(d)) {
    const p = path.join(d, e)
    if (fs.statSync(p).isDirectory()) walk(p)
    else if (e === 'index.html') pages.push(p)
  }
}
walk(PRO)
check(pages.length >= 30, `au moins 30 pages /pro/ trouvées (${pages.length})`)

const parseRules = css => {
  const rules = []
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, ' ')
    rules.push({ selector, decls: m[2] })
  }
  return rules
}
const declValue = (decls, prop) => {
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i').exec(decls)
  return m ? m[1].trim() : null
}

for (const page of pages) {
  const rel = path.relative(ROOT, page).replace(/\\/g, '/')
  const src = fs.readFileSync(page, 'utf8')
  const styles = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n')
  const local = {}
  for (const m of styles.matchAll(/(--sg-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) local[m[1]] = m[2].trim()

  for (const { selector, decls } of parseRules(styles)) {
    if (/:hover|:focus|:active|:visited|\[aria/.test(selector)) continue
    const colorVal = declValue(decls, 'color')
    if (!colorVal) continue
    const parts = selector.split(',').map(s => s.trim())

    // 1. Paires suivies, surface explicite.
    for (const part of parts) {
      if (LIGHT_RULES[part]) {
        const fg = resolveWith(colorVal, local)
        check(!!fg, `${rel} ${part} : couleur résolue (${colorVal})`)
        if (fg) {
          const ratio = contrast(fg, LIGHT_RULES[part])
          check(ratio >= 4.5, `${rel} ${part} : ${colorVal} sur ${hex(LIGHT_RULES[part])} = ${ratio.toFixed(2)}:1 >= 4,5:1`)
        }
      }
      if (DARK_RULES.includes(part)) {
        const fg = resolveWith(colorVal, local)
        check(!!fg, `${rel} ${part} : couleur résolue (${colorVal})`)
        if (fg) {
          const ratio = contrast(fg, HERO_WORST)
          check(ratio >= 4.5, `${rel} ${part} : ${colorVal} sur pire fond sombre ${hex(HERO_WORST)} = ${ratio.toFixed(2)}:1 >= 4,5:1`)
        }
      }
    }

    // 2. Balayage générique : accent brut en texte hors contexte sombre.
    if (RAW_ACCENTS.has(colorVal.replace(/\s+/g, '')) && !DARK_CONTEXT.test(selector)) {
      const hasBg = /(?:^|;)\s*background(?:-color)?\s*:/i.test(decls)
      // grand texte (≥24px, ou gras ≥18,66px) : AA n'exige que 3:1
      const fsM = /font-size\s*:\s*([0-9.]+)px/i.exec(decls)
      const fwM = /font-weight\s*:\s*(\d+)/i.exec(decls)
      const large = fsM && (+fsM[1] >= 24 || (fwM && +fwM[1] >= 700 && +fsM[1] >= 18.66))
      const fg = resolveWith(colorVal, local)
      const largeOk = large && fg && contrast(fg, CREAM) >= 3
      check(hasBg || largeOk, `${rel} ${selector} : accent brut ${colorVal} en texte sur fond clair (utiliser une variante assombrie)`)
    }

    // 3. Texte + fond pleins dans la même règle : le couple doit passer.
    const bgVal = declValue(decls, 'background') || declValue(decls, 'background-color')
    if (bgVal && !/gradient\(/i.test(bgVal)) {
      const fg = resolveWith(colorVal, local)
      const bg = resolveWith(bgVal, local)
      if (fg && bg) {
        const fsM = /font-size\s*:\s*([0-9.]+)px/i.exec(decls)
        const fwM = /font-weight\s*:\s*(\d+)/i.exec(decls)
        const large = fsM && (+fsM[1] >= 24 || (fwM && +fwM[1] >= 700 && +fsM[1] >= 18.66))
        const need = large ? 3 : 4.5
        const ratio = contrast(fg, bg)
        check(ratio >= need, `${rel} ${selector} : texte ${colorVal} sur fond ${bgVal} = ${ratio.toFixed(2)}:1 >= ${need}:1`)
      }
    }
  }

  // 4. Styles inline : pas d'accent brut en couleur de texte.
  //    (le contenu des <script> est du code affiché, pas du CSS appliqué)
  const markup = src.replace(/<script[\s\S]*?<\/script>/gi, '')
  for (const m of markup.matchAll(/style="([^"]*)"/g)) {
    const colorM = /(?:^|;)\s*color\s*:\s*([^;"]+)/i.exec(m[1])
    if (!colorM) continue
    const v = colorM[1].trim().replace(/\s+/g, '')
    check(!RAW_ACCENTS.has(v), `${rel} : style inline color:${colorM[1].trim()} (accent brut)`)
  }
}

// ── Sanity : le gardien sait détecter l'ancien défaut ───────────────────────
const TEAL = hexToRgb('#009E8E')
const GOLD = hexToRgb('#E8A800')
check(contrast(TEAL, CREAM) < 4.5, `sanity : #009E8E sur crème échoue (${contrast(TEAL, CREAM).toFixed(2)}:1)`)
check(contrast(GOLD, WHITE) < 4.5, `sanity : #E8A800 sur blanc échoue (${contrast(GOLD, WHITE).toFixed(2)}:1)`)
check(contrast(hexToRgb('#007A6E'), CREAM) >= 4.5, `#007A6E sur crème passe (${contrast(hexToRgb('#007A6E'), CREAM).toFixed(2)}:1)`)
check(contrast(hexToRgb('#8F6500'), WHITE) >= 4.5, `#8F6500 sur blanc passe (${contrast(hexToRgb('#8F6500'), WHITE).toFixed(2)}:1)`)

console.log(`\nPRO_PAGES_CONTRAST_TESTS ${failures === 0 ? 'PASS' : 'FAIL'} (${checks} vérifications)`)
process.exit(failures ? 1 : 0)
