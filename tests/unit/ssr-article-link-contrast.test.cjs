#!/usr/bin/env node
'use strict'

/**
 * ssr-article-link-contrast.test.cjs — les liens des articles SSR (noscript)
 * générés par vite.config.js doivent être lisibles sur fond blanc.
 *
 * DÉFAUT MESURÉ (2026-12-16, sonde contraste DOM 390x844 sur /plages/ et
 * /conditions/, fonds solides) :
 *   - liens de navigation des articles : #E8A800 sur blanc = 2,09:1 (11 liens)
 *   - libellé « Autres zones » : #999 sur blanc = 2,85:1
 * → bien sous le seuil AA 4,5:1, alors que ces articles sont le contenu
 * indexé/crawlé des hubs.
 *
 * Correctif : #8A6A00 (5,07:1) et #6B6B6B (5,3:1).
 * Le test recalcule les ratios depuis les templates réels de vite.config.js
 * (mutation-testé : remettre #E8A800 échoue).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
// SARG-PE2027-D7-MQ-01 : le hub /plages/ (article SSR) est rendu par
// scripts/lib/oi-plages-hub.cjs. La branche historique (GP + autres régions)
// garde ses couleurs inline : elles doivent rester scannées, comme avant.
// La branche Ocean Intelligence (MQ) n'a AUCUNE couleur inline : sa lisibilité
// est verrouillée sur les tokens réels par tests/unit/oi-plages-hub.test.cjs.
const sources = [
  fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'scripts', 'lib', 'oi-plages-hub.cjs'), 'utf8'),
]

const hex = (h) => {
  h = h.slice(1)
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
const lum = (rgb) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
}
const contrast = (a, b) => {
  const l1 = lum(hex(a)), l2 = lum(hex(b))
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

const articles = sources.flatMap((src) => [...src.matchAll(/<article[\s\S]*?<\/article>/g)].map((m) => m[0]))
assert.ok(articles.length >= 20, 'articles SSR attendus dans vite.config.js (trouvés : ' + articles.length + ')')

let checked = 0
const offenders = []
for (const article of articles) {
  // zones de texte interactif : tags <a …> et blocs <nav>…</nav>
  const zones = [...article.matchAll(/<a\b[^>]*>/g)].map((m) => m[0])
  for (const m of article.matchAll(/<nav[\s\S]*?<\/nav>/g)) zones.push(m[0])
  for (const zone of zones) {
    for (const cm of zone.matchAll(/color:(#[0-9a-fA-F]{3,6})/g)) {
      const c = cm[1]
      checked++
      const cr = contrast(c, '#ffffff')
      if (cr < 4.5) offenders.push(`${c} sur blanc = ${cr.toFixed(2)}:1 dans ${zone.slice(0, 70).replace(/\s+/g, ' ')}`)
    }
  }
}
assert.ok(checked >= 30, 'couleurs de liens attendues (trouvées : ' + checked + ')')
assert.deepEqual(offenders, [], 'liens SSR sous AA 4,5:1 : ' + offenders.slice(0, 5).join(' ; '))

console.log(`OK : ${checked} couleurs de liens/navigation des articles SSR >= 4,5:1 sur blanc`)
