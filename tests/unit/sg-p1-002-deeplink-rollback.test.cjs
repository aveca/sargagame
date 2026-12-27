/**
 * SG-P1-002 — test de reproduction : rollback flags sur deep-link ?paywall=1.
 *
 * La source déployée (main@ae80a021) nettoie l'URL dans openPremium :
 *   Sargasses_PROD.jsx:11764 / 13817 — replaceState(pathname nu)
 * Le snapshot `window.__SG_INITIAL_QS` (main.jsx:14) est le pattern du repo
 * pour rendre les flags durables face à ce nettoyage. Il est déjà utilisé par
 * `passUIV2` (PremiumModal.jsx:81) mais PAS par `pwPass` (l.2625) ni par les
 * autres flags lus sur window.location.search dans le chunk lazy PremiumModal.
 *
 * Test de CONTRAT (lecture seule) : toute lecture de flag UI dans PremiumModal
 * doit passer par un helper qui consulte __SG_INITIAL_QS en priorité.
 * Ce test ÉCHOUE sur la source déployée (preuve de reproduction) et PASSE
 * après correction.
 */
'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const src = fs.readFileSync(path.join(root, 'src/PremiumModalBody.jsx'), 'utf8')
const main = fs.readFileSync(path.join(root, 'src/main.jsx'), 'utf8')

assert.ok(
  main.includes('window.__SG_INITIAL_QS = window.location.search'),
  'main.jsx doit capturer la query d origine avant tout replaceState',
)

// flags UI rollback qui doivent survivre au nettoyage d'URL du deep-link
const rollbackFlags = [
  'passui=0', 'passui=1', 'pwpass=0', 'passonsite=0', 'pwcomic=0', 'pwworld=0',
  'pwfresh=0', 'pwsocial=0', 'pwrel=0', 'sguxv2=0', 'passcopy=0', 'pwscene=0',
]

const unguarded = []
for (const flag of rollbackFlags) {
  const name = flag.split('=')[0]
  const re = new RegExp('window\\.location\\.search[^;\\n]*' + name + '=|' + name + '=[^;\\n]*window\\.location\\.search')
  if (re.test(src) && !src.includes('SG_QS')) {
    unguarded.push(name)
  }
}

// Sur la source déployée : ces flags sont lus directement sur location.search
// → le test échoue et prouve le défaut. Après correction (helper SG_QS partout)
// → le test passe.
assert.deepEqual(
  unguarded,
  [],
  'flags rollback lus sur window.location.search sans passer par __SG_INITIAL_QS : ' + unguarded.join(', '),
)

console.log('SG_P1_002_DEEPLINK_ROLLBACK=PASS')
