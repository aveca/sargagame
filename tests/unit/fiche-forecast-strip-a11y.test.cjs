#!/usr/bin/env node
'use strict'

/**
 * fiche-forecast-strip-a11y.test.cjs - SARG-FORECAST-STRIP-KEYBOARD-20261213-01
 *
 * DEFAUT : les deux rangées « 7 prochains jours » de la fiche plage étaient des
 * <div onClick> SANS role, tabIndex, aria-label ni clavier. Un utilisateur
 * clavier ou lecteur d'écran ne pouvait pas déclencher l'entrée paywall du strip
 * (openFc -> onPremium) : le seul chemin était le tap souris/tactile.
 *
 * CONTRAT : utilisateur gratuit -> la rangée est un bouton (role, tabIndex,
 * aria-label localisé, Entrée/Espace = même action openFc, tap inchangé).
 * Utilisateur premium -> rangée muette (aucun rôle, aucun tabIndex : pas de
 * faux bouton).
 *
 * Rendu REEL vérifié (esbuild + react-dom/server) du composant exporté
 * ChasseDetail. Mutation testée : retirer le spread fcRowA11y -> le rendu
 * n'expose plus role/tabindex et le test échoue ; restauré -> vert.
 */

const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..', '..')
const SRC = path.join(ROOT, 'src', 'ChasseHome.jsx')

const failures = []
function check(name, cond, detail) {
  if (!cond) {
    failures.push(`${name}${detail ? ' - ' + detail : ''}`)
    console.error(`  FAIL: ${name}${detail ? ' - ' + detail : ''}`)
  } else {
    console.log(`  ok: ${name}`)
  }
}

function freshSargData() {
  const now = new Date().toISOString()
  return { source: 'erddap-live', stale: false, erddapTimestamp: now, updatedAt: now }
}

const beachBase = { id: 'mq014', name: 'Grande Anse', status: 'clean', score: 72, commune: 'Sainte-Anne' }
const forecast7 = Array.from({ length: 7 }, (_, i) => ({
  status: i === 0 ? 'clean' : 'moderate',
  date: new Date(Date.now() + i * 864e5).toISOString().slice(0, 10),
  confidence: 70 - i * 5,
  type: i > 3 ? 'horizon' : 'forecast',
}))

async function main() {
  const source = fs.readFileSync(SRC, 'utf8')

  // S1. Garde statique : plus aucun div cliquable sans sémantique.
  check('S1 aucun <div className="lc-detail-fc-row" onClick={isPremium?undefined:openFc}>', !/lc-detail-fc-row" onClick=\{isPremium\?undefined:openFc\}/.test(source))
  check('S1 les DEUX rangées consomment fcRowA11y', (source.match(/className="lc-detail-fc-row" \{\.\.\.fcRowA11y\}/g) || []).length === 2)
  check('S1 clavier Entrée ET Espace câblés sur openFc', /onKeyDown:\(e\)=>\{ if\(e\.key==="Enter"\|\|e\.key===" "\)\{ e\.preventDefault\(\); openFc\(\) \} \}/.test(source))
  check('S1 premium = rangée muette (objet vide)', /const fcRowA11y = isPremium \? \{\} : \{/.test(source))
  check('S1 focus visible sur la rangée bouton', /\.lc-detail-fc-row\[role="button"\]:focus-visible\{outline:/.test(source))

  // S2. Rendu REEL du composant exporté.
  const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'))
  const React = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')

  const out = path.join(ROOT, 'node_modules', '.cache', `fiche-fc-strip-a11y-${process.pid}.cjs`)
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
  })

  try {
    const { ChasseDetail } = require(out)
    check('S2 ChasseDetail exporté et chargé', typeof ChasseDetail === 'function')

    const render = (beach, isPremium, lang = 'fr') => renderToStaticMarkup(React.createElement(ChasseDetail, {
      beach,
      lang,
      isPremium,
      sargData: freshSargData(),
      onClose() {},
      onPremium() {},
      pool: [],
      favorites: [],
    }))

    const rowTag = (html) => (html.match(/<div class="lc-detail-fc-row"[^>]*>/) || [''])[0]

    const freeWithFc = rowTag(render({ ...beachBase, forecast: forecast7 }, false))
    check('S2 gratuit + prévision : role="button"', /role="button"/.test(freeWithFc), freeWithFc)
    check('S2 gratuit + prévision : tabindex="0"', /tabindex="0"/.test(freeWithFc), freeWithFc)
    check('S2 gratuit + prévision : nom accessible localisé', /aria-label="Voir la prévision des 7 prochains jours"/.test(freeWithFc), freeWithFc)

    const freeFallback = rowTag(render({ ...beachBase }, false))
    check('S2 gratuit sans prévision (repli) : role="button"', /role="button"/.test(freeFallback), freeFallback)
    check('S2 gratuit sans prévision (repli) : tabindex="0"', /tabindex="0"/.test(freeFallback), freeFallback)

    const enRow = rowTag(render({ ...beachBase, forecast: forecast7 }, false, 'en'))
    check('S2 EN : nom accessible traduit', /aria-label="See the next 7 days forecast"/.test(enRow), enRow)

    const premiumRow = rowTag(render({ ...beachBase, forecast: forecast7 }, true))
    check('S2 premium : aucun rôle (pas de faux bouton)', premiumRow !== '' && !/role=/.test(premiumRow), premiumRow)
    check('S2 premium : aucun tabindex', !/tabindex=/.test(premiumRow), premiumRow)
  } finally {
    try { fs.rmSync(out, { force: true }) } catch (_) {}
  }

  if (failures.length) {
    console.error(`FICHE_FORECAST_STRIP_A11Y_TESTS FAIL (${failures.length})`)
    process.exitCode = 1
  } else {
    console.log('FICHE_FORECAST_STRIP_A11Y_TESTS PASS')
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
