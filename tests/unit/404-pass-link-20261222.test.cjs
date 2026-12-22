'use strict'

// Garde 2026-12-22 : la 404 propose le pass 7 jours (durée + prix) vers
// /offres/ dans les 3 langues, prix FR en euros, EN/ES en dollars.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { localize404 } = require('../../scripts/lib/localize-404.cjs')

const root = path.resolve(__dirname, '..', '..')
const html = fs.readFileSync(path.join(root, 'public', '404.html'), 'utf8')

const cases = [
  ['fr', 'martinique', 'Martinique', 'Pass 7 jours — 7,99 €'],
  ['en', 'florida', 'Miami', '7-day pass — $8.99'],
  ['es', 'tulum', 'Tulum', 'Pase 7 días — $8.99'],
]
for (const [lang, id, title, label] of cases) {
  const out = localize404(html, { primaryLang: lang, id }, title)
  assert.ok(out.includes(label), `${lang}: libellé pass absent`)
  assert.ok(out.includes('/offres/?utm_source=404'), `${lang}: lien offres absent`)
  if (lang !== 'fr') assert.ok(!out.includes('7,99'), `${lang}: prix euro résiduel`)
}
console.log('404-pass-link-20261222: 3/3 langues OK')
