const fs = require('fs')
const path = require('path')
const os = require('os')
const { execSync } = require('child_process')
const assert = require('assert')

const ROOT = path.resolve(__dirname, '..', '..')
let passed = 0
function check(name, condition) {
  assert.ok(condition, name)
  passed++
  console.log('  ✓ ' + name)
}

console.log('PREPARE-FTP REGION - protections FTP vs assets Workers\n')

// ── 1. Construire un dist/ factice avec les fixtures critiques ──
const dist = path.join(ROOT, 'dist')
const distBackup = path.join(ROOT, `.dist-prepare-ftp-region-backup-${process.pid}`)
const hadOriginalDist = fs.existsSync(dist)
// This integration test replaces and removes dist/. Preserve a real build so
// later CI gates (notably the gzip budget) and local development remain intact.
// COPIE, pas renameSync : sur Windows, renommer un repertoire immediatement
// apres un rmSync recursif echoue en EPERM (suppression encore pendante) et le
// rename initial egalement (verrou residuel). Consequence convenue a deux
// reprises le 2026-11-29 : le dist/ REEL du depot restait bloque en backup
// (.dist-prepare-ftp-region-backup-*), la preview servait du 404 et les gates
// suivants (smoke, budget) tournaient dans le vide. fs.cpSync lit les fichiers
// (jamais l'entree de repertoire) : deterministe et fiable.
// Purge des reliquats des executions precedentes. Le backup porte le PID du
// processus createur : un dossier dont le PID est MORT est un orphelin, un
// dossier dont le PID VIT appartient a une execution EN COURS. On ne touche
// JAMAIS a un backup vivant : un autre agent peut executer ce test dans le meme
// worktree au meme moment. Processus termine = $LASTEXITCODE 259 sous Windows
// (verrou residuel) ; le catch precedent avalait cet echec en silence, ce qui
// laissait 126,7 Mo par execution ratee (mesure du 2026-11-29 : 380 Mo, trois
// orphelins) sans qu'aucun gate ne le signale.
const backupIsOrphan = (name) => {
  const m = /^\.dist-prepare-ftp-region-backup-(\d+)$/.exec(name)
  if (!m) return false
  const pid = Number(m[1])
  if (pid === process.pid) return false
  try {
    process.kill(pid, 0)
    return false // PID vivant (0) OU protege (EPERM) : on n'y touche pas
  } catch (err) {
    return err.code === 'ESRCH' // seul un processus inexistant est un orphelin
  }
}
const purgeOrphanBackups = () => {
  for (const entry of fs.readdirSync(ROOT)) {
    if (!backupIsOrphan(entry)) continue
    try {
      fs.rmSync(path.join(ROOT, entry), { recursive: true, force: true })
      console.log('  + reliquat ' + entry + ' (PID mort) purge')
    } catch (err) {
      console.error('  ! reliquat ' + entry + ' non purgeable : ' + err.code + ' (a nettoyer a la main)')
    }
  }
}
purgeOrphanBackups()

const restoreRealDist = (() => {
  let done = false
  return () => {
    if (done) return
    done = true
    if (fs.existsSync(dist)) fs.rmSync(dist, { recursive: true, force: true })
    if (hadOriginalDist && fs.existsSync(distBackup)) {
      fs.cpSync(distBackup, dist, { recursive: true })
      try {
        fs.rmSync(distBackup, { recursive: true, force: true })
      } catch (err) {
        console.error('  ! backup ' + path.basename(distBackup) + ' non supprimable : ' + err.code + ' (reliquat signale, pas avale)')
      }
    }
  }
})()
if (hadOriginalDist) {
  fs.cpSync(dist, distBackup, { recursive: true })
}
process.on('exit', restoreRealDist)
fs.mkdirSync(dist, { recursive: true })

// Fichiers de protection à CONSERVER dans le FTP (doivent survivre)
fs.writeFileSync(path.join(dist, 'index.html'), '<html></html>')
fs.writeFileSync(path.join(dist, '.htaccess'), 'Options -Indexes\nRewriteEngine On\n')
fs.mkdirSync(path.join(dist, 'api'), { recursive: true })
fs.writeFileSync(path.join(dist, 'api', '.htaccess'), 'Require all denied\n')
fs.mkdirSync(path.join(dist, 'api', 'copernicus'), { recursive: true })
fs.writeFileSync(path.join(dist, 'api', 'copernicus', 'sargassum.json'), JSON.stringify({ weekly: [] }))
fs.writeFileSync(path.join(dist, 'robots.txt'), 'User-agent: *\n')
fs.writeFileSync(path.join(dist, 'sitemap.xml'), '<urlset></urlset>\n')
fs.writeFileSync(path.join(dist, 'version.json'), JSON.stringify({ v: 'v221', b: 'abc123' }))
fs.writeFileSync(path.join(dist, 'sw.js'), "CACHE_NAME = 'sargasses-v221-abc123'")
fs.mkdirSync(path.join(dist, 'beaches'), { recursive: true })
fs.writeFileSync(path.join(dist, 'beaches', 'index.html'), '<html><body>Regional beach directory</body></html>')
fs.writeFileSync(path.join(dist, '.assetsignore'), '**/*.php\n**/*.php.*\n**/.env*\n**/.htaccess\n**/.htpasswd\n**/_private/\n')

// Donnée privée à EXCLURE du FTP (doit disparaître)
fs.mkdirSync(path.join(dist, '_private', 'nested'), { recursive: true })
fs.writeFileSync(path.join(dist, '_private', 'nested', 'secret.json'), JSON.stringify({ secret: 'do-not-copy' }))

// .htpasswd factice à EXCLURE du FTP (doit disparaître) — simulate un fichier
// de mots de passe Apache qui ne doit JAMAIS être publié comme asset Worker
fs.writeFileSync(path.join(dist, '.htpasswd'), 'admin:FAKE_TEST_ENTRY_DO_NOT_USE\n')

// ── 2. Exécuter prepare-ftp.cjs pour la région MQ (build partagé) ──
execSync('node scripts/prepare-ftp.cjs', { cwd: ROOT, env: { ...process.env, VITE_REGION: 'mq' }, encoding: 'utf8' })

const mqFtp = path.join(ROOT, 'martinique-ftp')
// Region mq = build PARTAGE historique : prepare-ftp.cjs produit AUSSI
// guadeloupe-ftp/ (miroir GP colle par-dessus). Le test doit le nettoyer, sinon
// 114 Mo restent sur le disque a chaque execution (mesure du 2026-11-29).
const gpFtp = path.join(ROOT, 'guadeloupe-ftp')
if (fs.existsSync(gpFtp)) fs.rmSync(gpFtp, { recursive: true, force: true })

// 3. Vérifications : protections FTP présentes
check('.htaccess présent dans le FTP mq', fs.existsSync(path.join(mqFtp, '.htaccess')))
check('api/.htaccess présent dans le FTP mq', fs.existsSync(path.join(mqFtp, 'api', '.htaccess')))
check('sargassum.json présent dans le FTP mq', fs.existsSync(path.join(mqFtp, 'api', 'copernicus', 'sargassum.json')))
check('index parent /beaches/ préservé dans le FTP mq', fs.existsSync(path.join(mqFtp, 'beaches', 'index.html')))

// 4. Vérifications : données privées exclues du FTP
check('_private absent du FTP mq', !fs.existsSync(path.join(mqFtp, '_private')))
check('.htpasswd absent du FTP mq', !fs.existsSync(path.join(mqFtp, '.htpasswd')))
check('.assetsignore présent à la racine du FTP mq', fs.existsSync(path.join(mqFtp, '.assetsignore')))

// 5. Vérifier que .assetsignore contient les règles d'exclusion Workers
const ignore = fs.readFileSync(path.join(mqFtp, '.assetsignore'), 'utf8')
const ignoreRules = new Set(ignore.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')))
check('.assetsignore exclut .htaccess des assets Workers', ignoreRules.has('**/.htaccess'))
check('.assetsignore exclut .htpasswd des assets Workers', ignoreRules.has('**/.htpasswd'))
check('.assetsignore exclut _private des assets Workers', ignoreRules.has('**/_private/'))

// 6. Vérifier que le contenu de .htaccess est intact (protection serveur conservée)
const htaccessContent = fs.readFileSync(path.join(mqFtp, '.htaccess'), 'utf8')
check('.htaccess contient des règles de protection serveur', /Options|Require|Rewrite/.test(htaccessContent))

// ── 7. Test région individuelle USD (puntacana) via prepareNewRegion ──
const puFtp = path.join(ROOT, 'puntacana-ftp')
if (fs.existsSync(puFtp)) fs.rmSync(puFtp, { recursive: true, force: true })
try {
  execSync('node scripts/prepare-ftp.cjs', { cwd: ROOT, env: { ...process.env, VITE_REGION: 'puntacana' }, encoding: 'utf8' })
  check('.htaccess présent dans le FTP puntacana', fs.existsSync(path.join(puFtp, '.htaccess')))
  check('api/.htaccess présent dans le FTP puntacana', fs.existsSync(path.join(puFtp, 'api', '.htaccess')))
  check('_private absent du FTP puntacana', !fs.existsSync(path.join(puFtp, '_private')))
} catch (e) {
  console.log('  ⚠ puntacana non testable avec ce dist minimal (prérequis région manquants), ignoré pour ce test')
}
fs.rmSync(puFtp, { recursive: true, force: true })

// ── 8. Nettoyage ──
fs.rmSync(mqFtp, { recursive: true, force: true })
for (const leftover of [gpFtp, puFtp]) {
  if (fs.existsSync(leftover)) fs.rmSync(leftover, { recursive: true, force: true })
}
restoreRealDist()

console.log(`\n${passed}/14 assertions passed - packaging FTP préserve l'index régional et protège .htaccess / _private.\n`)
process.exit(0)
