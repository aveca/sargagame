// Garde perf — assets JS/CSS hashés en cache immutable (Cloudflare Pages).
// Défaut mesuré 2026-12-22 sur les 6 domaines : /assets/<nom>-<hash>.js|css
// servis `Cache-Control: public, max-age=0, must-revalidate`. Le .htaccess
// Apache prévoyait déjà immutable 1 an, mais Cloudflare Pages l'ignore et
// public/_headers n'avait aucune règle /assets. Coût : précache SW de
// 44 assets (~678 Kio) revalidé/re-téléchargé à chaque install/bump de
// version, et revalidation de ~233 Kio JS/CSS eager à chaque visite sans SW.
// Le correctif vit dans public/_headers ; ce test empêche sa régression et
// verrouille le périmètre : JAMAIS /assets/* (les /assets/og/*.png ne sont
// pas hashés), jamais de cache long sur HTML/sw.js/version.json.
'use strict'
const fs = require('fs')
const path = require('path')
const ROOT = path.resolve(__dirname, '..', '..')
let fail = 0
function check(c, l) { if (c) console.log('OK  ' + l); else { console.error('FAIL ' + l); fail++ } }

// Simulateur _headers Cloudflare Pages (même sémantique que
// widget-framing-embeddable.test.cjs, + splat en milieu de pattern
// type /assets/*.js : `*` matche goulûment tous les caractères).
function parseHeaders(raw) {
  const rules = []
  let cur = null
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue
    if (/^\s/.test(line)) {
      const t = line.trim()
      if (t.startsWith('! ')) { cur.headers.push(['DETACH', t.slice(2)]) }
      else { const i = line.indexOf(':'); if (i < 0) continue; cur.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]) }
    } else { cur = { pattern: line.trim(), headers: [] }; rules.push(cur) }
  }
  return rules
}
function isMatch(pattern, url) {
  if (pattern.includes('*')) {
    const rx = new RegExp('^' + pattern.split('*').map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$')
    return rx.test(url)
  }
  if (pattern.startsWith('/')) return url === pattern || url.startsWith(pattern + '/') || url.startsWith(pattern + '?')
  return url === pattern || url.startsWith(pattern)
}
function simulateHeaders(rules, url) {
  const headers = {}
  for (const r of rules) {
    if (!isMatch(r.pattern, url)) continue
    for (const [name, val] of r.headers) {
      if (name === 'DETACH') { delete headers[val] }
      else { headers[name] = headers[name] ? headers[name] + ', ' + val : val }
    }
  }
  return headers
}
const RULES = parseHeaders(fs.readFileSync(path.join(ROOT, 'public', '_headers'), 'utf8'))
const IMMUTABLE = 'public, max-age=31536000, immutable'

// 1. JS/CSS hashés : immutable 1 an, exactement (pas de concaténation).
for (const u of ['/assets/index-HczGXcma.js', '/assets/WorldMapView-Df4axtGI.js', '/assets/index-B-FC4x3k.css', '/fonts/anton-1Ptgg87LROyAm3Kz-C8.woff2', '/fonts/bricolagegrotesque-abc123.woff2']) {
  check(simulateHeaders(RULES, u)['Cache-Control'] === IMMUTABLE, `_headers : ${u} immutable 1 an`)
}
// 2. Non hashés / frais : aucun cache long.
for (const u of ['/assets/og/og-anse-a-l-ane.png', '/index.html', '/', '/fonts/fonts.css']) {
  const cc = simulateHeaders(RULES, u)['Cache-Control'] || ''
  check(!/immutable|max-age=31536000/.test(cc), `_headers : ${u} sans cache long (cc="${cc}")`)
}
// 3. sw.js et version.json restent no-store (fraîcheur du bundle).
for (const u of ['/sw.js', '/version.json']) {
  check(/no-store/.test(simulateHeaders(RULES, u)['Cache-Control'] || ''), `_headers : ${u} no-store conservé`)
}
// 4. Anti-clickjacking global intact, widget toujours encadrable.
check(simulateHeaders(RULES, '/assets/index-HczGXcma.js')['X-Frame-Options'] === 'DENY', '_headers : DENY conservé sur les assets')
check(!simulateHeaders(RULES, '/widget/embed/')['X-Frame-Options'], '_headers : widget toujours sans DENY')
// 5. Headers sécurité globaux (mesurés absents en live 2026-12-28 sur les
// 6 domaines : ni Referrer-Policy ni Permissions-Policy ; nosniff seulement
// via Cloudflare, pas dans le fichier source).
for (const u of ['/', '/assets/index-HczGXcma.js']) {
  const hd = simulateHeaders(RULES, u)
  check(hd['X-Content-Type-Options'] === 'nosniff', `_headers : ${u} nosniff`)
  check(hd['Referrer-Policy'] === 'strict-origin-when-cross-origin', `_headers : ${u} referrer-policy`)
  check(hd['Permissions-Policy'] === 'camera=(), microphone=(), geolocation=(self)', `_headers : ${u} permissions-policy (géoloc self, caméra/micro coupés)`)
  check(hd['Content-Security-Policy'] === "frame-ancestors 'none'", `_headers : ${u} CSP frame-ancestors inchangée`)
}
check(!simulateHeaders(RULES, '/widget/embed/')['Content-Security-Policy'], '_headers : widget toujours sans CSP frame-ancestors')

if (fail) { console.error(`${fail} échec(s)`); process.exit(1) }
console.log('headers-immutable-assets : OK')
