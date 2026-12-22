/* Garde chunk périmé (issues #2007/#2008/#2009) : src/main.jsx doit écouter
   vite:preloadError et recharger une seule fois (anti-boucle sessionStorage),
   pour qu'un onglet sur l'ancien bundle récupère le déploiement courant
   au lieu d'un hero/carte en 404. */
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'main.jsx'), 'utf8')

assert.ok(src.includes("addEventListener('vite:preloadError'"), 'handler vite:preloadError absent')
assert.ok(src.includes('sg-chunk-reloaded'), 'garde anti-boucle sessionStorage absente')
assert.ok(src.includes('window.location.reload()'), 'rechargement absent')
assert.ok(src.indexOf('vite:preloadError') < src.indexOf('createRoot'), 'handler doit être installé avant le rendu')

console.log('chunk-reload: OK')
