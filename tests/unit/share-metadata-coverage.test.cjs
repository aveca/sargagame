'use strict'
/* Garde-fou métadonnées de partage (2026-12-18) : toute page statique
   publique avec og:image doit porter twitter:card/title/description/image
   + og:image:alt + og:locale. Baseline avant correctif : 46/50 sans
   twitter:card, 47/50 sans og:image:alt ni og:locale.
   Exceptions explicites : 4 fichiers tenus par les PR ouvertes #1636/#1637
   (pro/index, pro/pricing x3) — à retirer de cette liste quand elles ferment. */
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const HELD = new Set([
  'public/pro/index.html',
  'public/pro/pricing/index.html',
  'public/pro/en/pricing/index.html',
  'public/pro/es/pricing/index.html',
])
const REQUIRED = ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'og:image:alt', 'og:locale']
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])
}
let checked = 0, failures = 0
for (const file of walk(path.join(root, 'public')).filter(f => f.endsWith('.html'))) {
  const rel = path.relative(root, file)
  const html = fs.readFileSync(file, 'utf8')
  if (!html.includes('og:image"') && !html.includes("og:image'")) continue
  if (HELD.has(rel)) continue
  checked++
  for (const tag of REQUIRED) {
    if (!html.includes(tag)) { console.log(`FAIL ${rel} sans ${tag}`); failures++ }
  }
}
console.log(`pages og:image vérifiées (hors tenues #1636/#1637): ${checked}`)
if (checked < 40) { console.log('FAIL périmètre anormalement petit'); failures++ }
if (failures) { console.log(`SHARE_METADATA: ${failures} échec(s)`); process.exit(1) }
console.log('SHARE_METADATA_COVERAGE PASS')
