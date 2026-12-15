#!/usr/bin/env node
'use strict'

/**
 * whatsnew-journal-deeplink-a11y.test.cjs - SARG-WHATSNEW-DEEPLINK-A11Y-20261213-01
 *
 * DEFAUT : les entrees cliquables du journal « Nouveautes » (deep links internes)
 * etaient des <div onClick> SANS role, tabIndex ni clavier. Un utilisateur clavier
 * ne pouvait pas ouvrir l'entree : le seul chemin vers la page etait le tap
 * souris/tactile. Aucun autre chemin n'existe dans cet écran.
 *
 * CONTRAT : une entree navigable est un <a href> natif (focusable, Entree, menu
 * contextuel, ouverture dans un nouvel onglet) ; une entree non cliquable n'a
 * AUCUN href (pas de faux lien). Le rendu REEL est verifie (esbuild +
 * react-dom/server) avec le monolithe remplace par un stub minimal.
 *
 * Mutation testee : repasser le <a href> en <div onClick> -> le rendu n'expose
 * plus href, le test echoue ; restaure -> vert.
 */

const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..', '..')
const SRC = path.join(ROOT, 'src', 'WhatsNewJournal.jsx')

const failures = []
function check(name, cond, detail) {
  if (!cond) {
    failures.push(`${name}${detail ? ' - ' + detail : ''}`)
    console.error(`  FAIL: ${name}${detail ? ' - ' + detail : ''}`)
  } else {
    console.log(`  ok: ${name}`)
  }
}

async function main() {
  const source = fs.readFileSync(SRC, 'utf8')

  // S1. Garde statique : la rangee n'est plus un div cliquable sans semantique.
  check('S1 la rangee n\'est plus un <div onClick>', !/<div key=\{i\} onClick=\{clickable/.test(source))
  check('S1 la rangee est un <a href> conditionnel', /<a key=\{i\} href=\{clickable\?it\.href:undefined\}/.test(source))
  check('S1 le clic preserve le tracking existant (go)', /onClick=\{clickable\?\(e\)=>\{e\.preventDefault\(\);go\(it\.href\)\}:undefined\}/.test(source))

  // S2. Rendu REEL du composant : le monolithe est stubbe (pas de bundle eager).
  const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'))
  const React = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')

  const out = path.join(ROOT, 'node_modules', '.cache', `whatsnew-a11y-${process.pid}.cjs`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  await esbuild.build({
    entryPoints: [SRC],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    loader: { '.jsx': 'jsx' },
    external: ['react'],
    outfile: out,
    logLevel: 'error',
    plugins: [{
      name: 'stub-monolith',
      setup(build) {
        build.onResolve({ filter: /Sargasses_PROD\.jsx$/ }, args => ({ path: args.path, namespace: 'stub' }))
        build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: [
            'export function _t(lang, a, b, c){',
            '  if (typeof a === "string") return lang === "es" ? (c ?? a) : lang === "en" ? (b ?? a) : a',
            '  if (a && typeof a === "object") return a[lang] || a.fr || ""',
            '  return ""',
            '}',
            'export function track(){}',
            'export function s(){}',
            'export function Veilleur(){ return null }',
          ].join('\n'),
          loader: 'js',
        }))
      },
    }],
  })

  try {
    const WhatsNewJournal = require(out).default
    check('S2 le module WhatsNewJournal se charge apres bundling', typeof WhatsNewJournal === 'function')

    const items = [
      { fr: 'Nouvelle plage suivie', href: '/plages/plage-des-salines/' },
      { fr: 'Entree sans lien' },
    ]
    const render = (allowDeepLinks) => renderToStaticMarkup(React.createElement(WhatsNewJournal, {
      lang: 'fr',
      items,
      allowDeepLinks,
      releaseV: 'v-test',
      releaseDate: '2026-12-13',
      isPremium: true,
      onClose() {},
      onExplore() {},
      onPremium() {},
    }))

    const withLinks = render(true)
    check('S2 deep link rendu : href NATIF sur l\'entree cliquable', /<a[^>]*href="\/plages\/plage-des-salines\/"[^>]*>/.test(withLinks))
    check('S2 le texte de l\'entree est le nom accessible du lien', withLinks.includes('Nouvelle plage suivie'))
    check('S2 une seule entree porte un href (pas de faux lien)', (withLinks.match(/href="/g) || []).length === 1)

    const withoutLinks = render(false)
    check('S2 allowDeepLinks=false : AUCUN href rendu', !/href="/.test(withoutLinks))
    check('S2 allowDeepLinks=false : le texte reste visible', withoutLinks.includes('Nouvelle plage suivie'))
  } finally {
    try { fs.rmSync(out, { force: true }) } catch (_) {}
  }

  if (failures.length) {
    console.error(`WHATS_NEW_DEEPLINK_A11Y_TESTS FAIL (${failures.length})`)
    process.exitCode = 1
  } else {
    console.log('WHATS_NEW_DEEPLINK_A11Y_TESTS PASS')
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
