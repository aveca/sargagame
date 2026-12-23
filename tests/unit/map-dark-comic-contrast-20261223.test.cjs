#!/usr/bin/env node
'use strict'
// Garde contraste mode sombre x skin comic (mesure Playwright 390x844, 2026-12-23) :
// le skin .theme-comic gardait ses fonds papier/or mais --sg-ink passait en
// clair sous html.theme-dark -> « DATE » 1,13:1, « MQ » 1,32:1, « GP »/« Auj »/
// « +1j » 1,10:1 (illisible). Le correctif force l'encre comic sur ces pastilles.
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..', '..')
const themes = fs.readFileSync(path.join(ROOT, 'src', 'Themes.css'), 'utf8')

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

let failures = 0
const check = (ok, label) => {
  if (ok) console.log(`  ok   ${label}`)
  else { failures += 1; console.error(`  FAIL ${label}`) }
}

console.log('Mode sombre x comic - contraste des pastilles carte')

const block = themes.slice(themes.indexOf('theme-dark x comic'))
check(block.length > 0, 'bloc theme-dark x comic present')
check(/html\.theme-dark \.theme-comic \.sg-freshpill\{[^}]*background:#fdf6e3!important/.test(block),
  'pastille de fraicheur : fond papier force')
check(/html\.theme-dark \.theme-comic \.sg-freshpill \*,\s*html\.theme-dark \.theme-comic \.sg-mapisl,\s*html\.theme-dark \.theme-comic \.sg-dayscrub button\{color:#0d0b14!important\}/.test(block.replace(/\r?\n/g, '\n')),
  'encre comic forcee (fraicheur, iles, scrub jours)')

// Les paires rendues apres correctif doivent passer AA ; les anciennes echouent.
const INK = '#0d0b14', PAPER = '#fdf6e3', GOLD = '#ffc72c', DARK_INK = '#e6edf3'
/* Paires réellement rendues après correctif : la pastille de fraîcheur est
   repassée en papier (plus de fond sombre), les îles/scrub sont papier/or. */
for (const [fg, bg, label] of [[INK, PAPER, 'encre/papier'], [INK, GOLD, 'encre/or']]) {
  check(ratio(fg, bg) >= 4.5, `${label} = ${ratio(fg, bg).toFixed(2)}:1 >= 4.5`)
}
check(ratio(DARK_INK, PAPER) < 4.5, `ancienne paire mesuree sous AA (${ratio(DARK_INK, PAPER).toFixed(2)}:1)`)

console.log(failures ? `DARK COMIC : ${failures} ECHEC(S)` : 'DARK COMIC : OK')
process.exit(failures ? 1 : 0)
