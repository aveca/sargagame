#!/usr/bin/env node
'use strict'

/**
 * fiche-above-hero-layering.test.cjs
 *
 * DÉFAUT MESURÉ (2026-12-13, production sargasses-martinique.com + build local,
 * Playwright iPhone 12, viewport réel 390×664, lecture seule) :
 *   fiche plage ouverte depuis un pin → la fiche (.lc-detail, role="dialog"
 *   aria-modal="true", z-index 1200) était peinte SOUS le bandeau hero
 *   HomeHeroV2 (.hh-root, z-index 1425) resté monté.
 *   - elementFromPoint au centre du ✕ de la fiche = button.hh-close (le ✕ du hero)
 *   - le ✕ 44×44 de la fiche n'était atteignable par aucun tap
 *   - le haut de la fiche (verdict, nom, score) était masqué par le bandeau
 *
 * CAUSE : ordre d'empilement inversé. `.lc-detail` est un dialogue modal plein
 * écran mais son z-index (1200) était inférieur à celui du bandeau hero (1425).
 * Le prédicat de rendu du bandeau (Sargasses_PROD.jsx) ne teste pas l'état de
 * cette fiche (`comicBeach`).
 *
 * CONTRAT VERROUILLÉ ICI (ordre d'empilement) :
 *   hero (.hh-root) < fiche (.lc-detail) < célébration rang (.lc-levelup) < lecteur d'article
 * La célébration doit rester AU-DESSUS de la fiche (invariant d'origine 1250 > 1200).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

function zIndexOf(src, selector, file) {
  const start = src.indexOf(selector + '{')
  assert.ok(start >= 0, `${file} : règle ${selector} introuvable`)
  const rule = src.slice(start, src.indexOf('}', start))
  const m = rule.match(/z-index:\s*(\d+)/)
  assert.ok(m, `${file} : ${selector} ne déclare aucun z-index`)
  return { value: Number(m[1]), rule }
}

const chasse = read('src/ChasseHome.jsx')
const hero = read('src/HomeHeroV2.jsx')
const prod = read('src/Sargasses_PROD.jsx')

const heroZ = zIndexOf(hero, '.hh-root', 'src/HomeHeroV2.jsx').value
const ficheZ = zIndexOf(chasse, '.lc-detail', 'src/ChasseHome.jsx').value
const levelupZ = zIndexOf(chasse, '.lc-levelup', 'src/ChasseHome.jsx').value

const readerMatch = prod.match(/className="sg-sr-art"[^>]*?zIndex:(\d+)/)
assert.ok(readerMatch, 'src/Sargasses_PROD.jsx : lecteur d\'article .sg-sr-art avec zIndex introuvable')
const readerZ = Number(readerMatch[1])

// 1) La fiche est un dialogue modal : c'est ce qui exige d'être au-dessus.
const detailJsx = chasse.match(/<div className="lc-detail"[^>]*>/)
assert.ok(detailJsx, 'src/ChasseHome.jsx : élément .lc-detail introuvable')
assert.match(detailJsx[0], /role="dialog"/, 'la fiche doit rester un role="dialog"')
assert.match(detailJsx[0], /aria-modal="true"/, 'la fiche doit rester aria-modal')

// 2) Ordre d'empilement : le bandeau hero ne doit JAMAIS peindre au-dessus
//    de la fiche (défaut mesuré : 1425 > 1200).
assert.ok(
  ficheZ > heroZ,
  `la fiche (.lc-detail z-index ${ficheZ}) doit être AU-DESSUS du bandeau hero ` +
    `(.hh-root z-index ${heroZ}) : sinon le ✕ de la fiche est intercepté par hh-close ` +
    `et le haut de la fiche est masqué (mesuré 390×664, production)`
)

// 3) Invariant conservé : la célébration de rang reste au-dessus de la fiche.
assert.ok(
  levelupZ > ficheZ,
  `la célébration de rang (.lc-levelup z-index ${levelupZ}) doit rester AU-DESSUS ` +
    `de la fiche (.lc-detail z-index ${ficheZ})`
)

// 4) La fiche reste sous le lecteur d'article (surface plein écran prioritaire).
assert.ok(
  ficheZ < readerZ,
  `la fiche (.lc-detail z-index ${ficheZ}) doit rester SOUS le lecteur d'article ` +
    `(.sg-sr-art zIndex ${readerZ})`
)

console.log(
  `OK layering: hero ${heroZ} < fiche ${ficheZ} (dialog aria-modal) < levelup ${levelupZ} ; fiche < lecteur ${readerZ}`
)
