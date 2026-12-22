#!/usr/bin/env node
/**
 * Garde IndexNow — la cle soumise doit etre servie a la racine de chaque domaine.
 *
 * Constat 2026-12-21 : Bing 403 sur guadeloupe/miami/cancun, 200 sur
 * martinique/puntacana/tulum, alors que le fichier cle repondait 200 partout
 * (cache negatif Bing sur l'ancienne cle, Yandex 202 OK). Rotation de cle +
 * cette garde : KEY du script, fichier public/<KEY>.txt et contenu doivent
 * rester alignes, et prepare-ftp ne doit jamais skipper le fichier cle
 * (sinon les regions USD renvoient le SPA HTML et Bing rejette).
 * Auto-executant : exit 0 = OK, exit 1 = echec.
 */
'use strict'
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..')
let failed = 0
const check = (label, ok) => { console.log(`${ok ? 'OK ' : 'KO '} ${label}`); if (!ok) failed++ }

const script = fs.readFileSync(path.join(ROOT, 'scripts/automation/submit-indexnow.cjs'), 'utf-8')
const m = script.match(/const KEY = '([0-9a-f]{32})'/)
check('KEY 32 hex dans submit-indexnow.cjs', !!m)
const KEY = m && m[1]
if (KEY) {
  const keyPath = path.join(ROOT, 'public', `${KEY}.txt`)
  check(`public/${KEY}.txt existe`, fs.existsSync(keyPath))
  if (fs.existsSync(keyPath)) {
    check('contenu du fichier cle == KEY', fs.readFileSync(keyPath, 'utf-8').trim() === KEY)
  }
  const prepare = fs.readFileSync(path.join(ROOT, 'scripts/prepare-ftp.cjs'), 'utf-8')
  check('prepare-ftp ne skippe pas le fichier cle', !prepare.includes(`'${KEY}.txt'`))
  const { getAllRegions } = require(path.join(ROOT, 'regions/index.cjs'))
  const domains = getAllRegions().map(r => r.domain)
  // 6 domaines live (barbados.json existe mais n'est pas live : pas de compte exact).
  const LIVE = ['sargasses-martinique.com', 'sargasses-guadeloupe.com',
    'sargassumpuntacana.com', 'sargassummiami.com', 'sargassumcancun.com', 'sargazotulum.com']
  check(`6 domaines live presents (${LIVE.join(', ')})`, LIVE.every(d => domains.includes(d)))
}
console.log(failed ? `${failed} echec(s)` : 'indexnow-key: tout est aligne')
process.exit(failed ? 1 : 0)
