#!/usr/bin/env node
'use strict'
// Garde de non-régression — CSS des pages /pro/* sur les domaines USD.
//
// Défaut mesuré en prod le 2026-12-21 (Chromium mobile 390, console +
// réseau, 57 pages / 7 domaines) : sur sargassumpuntacana.com,
// sargassummiami.com, sargassumcancun.com et sargazotulum.com, /pro/
// charge /a-propos/colors_and_type.css → 404 text/html, erreur console
// « Refused to apply style … MIME type ('text/html') ». MQ/GP : 200
// text/css. Cause : prepare-ftp.cjs purge le dossier 'a-propos' (page
// confiance 100 % FR, à raison) des régions USD, mais 30 pages
// public/pro/* et /research/ lient leurs tokens à ce chemin. Correctif :
// livrer le seul fichier CSS sur USD, jamais la page FR.
//
// Mutation : retirer la copie du CSS, ou cesser de purger 'a-propos',
// fait échouer ce fichier.
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..', '..')

let failures = 0
function check(ok, label) {
  if (ok) console.log('  OK ' + label)
  else { failures++; console.error('  X ' + label) }
}

// --- 1. Le besoin est réel : des pages livrées sur USD lient ce CSS ---------
function htmlFiles(dir) {
  let out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out = out.concat(htmlFiles(full))
    else if (e.name.endsWith('.html')) out.push(full)
  }
  return out
}
const proPages = htmlFiles(path.join(ROOT, 'public', 'pro'))
const linking = proPages.filter((f) =>
  fs.readFileSync(f, 'utf8').includes('/a-propos/colors_and_type.css'))
check(linking.length >= 20,
  `${linking.length} pages public/pro/* lient /a-propos/colors_and_type.css`)
check(fs.existsSync(path.join(ROOT, 'public', 'a-propos', 'colors_and_type.css')),
  'public/a-propos/colors_and_type.css existe (source du packaging)')

// --- 2. Packaging USD : page FR purgée, CSS seul livré -----------------------
const pf = fs.readFileSync(path.join(ROOT, 'scripts', 'prepare-ftp.cjs'), 'utf8')
const start = pf.indexOf('function prepareNewRegion')
const end = pf.indexOf('\nfunction ', start + 10)
const block = start === -1 ? '' : pf.slice(start, end === -1 ? undefined : end)
check(start !== -1, 'prepareNewRegion localisé')
check(/'a-propos'/.test(block),
  "le dossier 'a-propos' (page FR) reste purgé des domaines USD")
check(block.includes("path.join(dist, 'a-propos', 'colors_and_type.css')"),
  'prepareNewRegion copie colors_and_type.css depuis dist/ pour les USD')
check(block.includes("path.join(cssDestDir, 'colors_and_type.css')"),
  'la copie vise out/a-propos/colors_and_type.css (le chemin lié par /pro/*)')
check(!/a-propos',\s*'index\.html'/.test(block),
  "aucune copie de a-propos/index.html vers les USD (page FR non livrée)")

console.log(failures
  ? `\n${failures} échec(s)`
  : '\nPASS: /pro/* USD reçoit ses tokens CSS, page /a-propos/ FR toujours purgée')
process.exitCode = failures ? 1 : 0
