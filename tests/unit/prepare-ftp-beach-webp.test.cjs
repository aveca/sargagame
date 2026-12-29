// Garde #2221 : le packaging régional doit conserver les variantes WebP
// 480w/800w/1280w des plages de la région (avant : regex .jpg seule,
// toutes les variantes -NNNw.webp étaient supprimées → 404 live).
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'prepare-ftp.cjs'), 'utf-8')
const m = src.match(/f\.match\((\/\^gplace-.+\$\/)\)/)
assert(m, 'regex gplace introuvable dans prepare-ftp.cjs')
const re = eval(m[1])

const own = new Set(['rm006', 'pc008', 'fl001', 'tu001'])
const keep = [
  'gplace-rm006.jpg', 'gplace-rm006-480w.webp', 'gplace-rm006-800w.webp', 'gplace-rm006-1280w.webp',
  'gplace-pc008-480w.webp', 'gplace-pc008-1280w.webp',
  'gplace-fl001-800w.webp', 'gplace-tu001-1280w.webp',
]
for (const f of keep) {
  const mm = f.match(re)
  assert(mm && own.has(mm[1]), `doit être conservé: ${f}`)
}
const drop = ['gplace-mq001-1280w.webp', 'gplace-gp002-480w.webp', 'autre-1280w.webp', 'gplace-rm006-1280w.png']
for (const f of drop) {
  const mm = f.match(re)
  assert(!mm || !own.has(mm[1]), `doit être purgé: ${f}`)
}
console.log('prepare-ftp beach webp packaging OK')
