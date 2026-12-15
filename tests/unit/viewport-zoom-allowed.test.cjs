#!/usr/bin/env node
'use strict'

/**
 * viewport-zoom-allowed.test.cjs — aucune page publique ne doit bloquer le zoom.
 *
 * DÉFAUT MESURÉ (2026-12-16, grep de public/) : deux pages déclaraient
 * `user-scalable=no` dans leur meta viewport :
 *   - public/jeu/index.html  (jeu SargaCatch)
 *   - public/neptunes_fury.html
 * → WCAG 2.2 SC 1.4.4 (Resize text) : l'utilisateur ne peut pas agrandir le
 * texte sur mobile. Le jeu a déjà `touch-action:manipulation` sur sa scène,
 * donc retirer le blocage ne réintroduit pas le double-tap zoom.
 *
 * Le test scanne TOUTES les pages HTML publiques : il échoue si une page
 * réintroduit user-scalable=no ou maximum-scale=1 (mutation-testé).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const publicDir = path.join(root, 'public')

const pages = []
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name)
    if (e.isDirectory()) walk(f)
    else if (e.name.endsWith('.html')) pages.push(f)
  }
}
walk(publicDir)
assert.ok(pages.length > 50, 'pages HTML publiques attendues (trouvées : ' + pages.length + ')')

const offenders = []
for (const file of pages) {
  const src = fs.readFileSync(file, 'utf8')
  const meta = /<meta[^>]+name="viewport"[^>]*>/i.exec(src)
  if (!meta) continue
  if (/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?!\d)/.test(meta[0])) {
    offenders.push(path.relative(root, file).replace(/\\/g, '/') + ' → ' + meta[0].trim())
  }
}
assert.deepEqual(offenders, [],
  'le zoom mobile doit rester possible (WCAG 1.4.4) : ' + offenders.join(' ; '))

// Les deux pages corrigées doivent garder leur viewport (pas de suppression sauvage).
for (const rel of ['public/jeu/index.html', 'public/neptunes_fury.html']) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8')
  assert.match(src, /<meta[^>]+name="viewport"[^>]+width=device-width/, rel + ' doit conserver un viewport width=device-width')
}

console.log('OK : aucune page publique ne bloque le zoom (user-scalable=no / maximum-scale=1), ' + pages.length + ' pages scannées')
