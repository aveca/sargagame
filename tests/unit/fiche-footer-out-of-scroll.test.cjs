#!/usr/bin/env node
'use strict'

/**
 * fiche-footer-out-of-scroll.test.cjs - SARG-FICHE-FOOTER-OVERLAY-20261213-01
 *
 * DEFAUT MESURE (390x664, build local, fiche plage ouverte) : le pied
 * d'actions `.lc-detail-actions` etait `position:sticky;bottom:0` AU-DESSUS du
 * contenu scrollable. A l'ouverture, 121/121 points d'echantillonnage du CTA
 * principal (`lc-v2-early-cta`) tombaient sur le pied (ou le bandeau cookies) :
 * le CTA etait 100 % recouvert et un tap n'ouvrait PAS le paywall.
 *
 * CONTRAT : `.lc-detail` est une colonne flex non scrollable ; tout le contenu
 * defile dans `.lc-detail-scroll` ; le pied d'actions est un FRERE en bas,
 * jamais superpose au contenu. Le ref de swipe reste sur le scroller (garde
 * scrollTop de useSwipeClose).
 *
 * Rendu REEL verifie (esbuild + react-dom/server) du composant exporte
 * ChasseDetail + invariants CSS statiques. Mutation testee : remettre le pied
 * dans le corps scrollable -> le test echoue ; restaure -> vert.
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

async function main() {
  const source = fs.readFileSync(SRC, 'utf8')

  // S1. Invariants CSS : le scroller unique, le pied hors du flux de scroll.
  check('S1 .lc-detail est une colonne flex non scrollable',
    /\.lc-detail\{position:fixed;inset:0;z-index:1430;overflow:hidden;display:flex;flex-direction:column;/.test(source))
  check('S1 .lc-detail-scroll est la zone scrollable',
    /\.lc-detail-scroll\{flex:1 1 0;min-height:0;overflow-y:auto;overflow-x:hidden;/.test(source))
  check('S1 le pied n\'est plus sticky',
    /\.lc-detail > \.lc-detail-actions\{flex:none;position:static;z-index:auto;margin:auto 0 0 0\}/.test(source))

  // S2. Rendu REEL du composant exporte.
  const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'))
  const React = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')

  const out = path.join(ROOT, 'node_modules', '.cache', `fiche-footer-scroll-${process.pid}.cjs`)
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
    check('S2 ChasseDetail exporte et charge', typeof ChasseDetail === 'function')

    const html = renderToStaticMarkup(React.createElement(ChasseDetail, {
      beach: beachBase,
      lang: 'fr',
      isPremium: false,
      sargData: freshSargData(),
      onClose() {},
      onPremium() {},
      pool: [],
      favorites: [],
    }))

    const scrollIdx = html.indexOf('<div class="lc-detail-scroll"')
    const bodyIdx = html.indexOf('lc-detail-body')
    const actionsIdx = html.indexOf('lc-detail-actions')
    check('S2 zone scrollable rendue', scrollIdx !== -1, `scrollIdx=${scrollIdx}`)
    check('S2 corps de fiche DANS la zone scrollable', scrollIdx !== -1 && bodyIdx > scrollIdx, `bodyIdx=${bodyIdx}`)
    check('S2 pied d\'actions rendu', actionsIdx !== -1, `actionsIdx=${actionsIdx}`)

    if (scrollIdx !== -1 && actionsIdx !== -1) {
      // Equilibre des <div> entre l'ouverture du scroller et celle du pied :
      // le slice se termine sur le debut du tag du pied (son propre <div) ->
      // equilibre attendu = opens === closes + 1, sinon le scroller est encore
      // ouvert a l'entree du pied (pied imbrique dans la zone scrollable).
      const slice = html.slice(scrollIdx, actionsIdx)
      const opens = (slice.match(/<div/g) || []).length
      const closes = (slice.match(/<\/div>/g) || []).length
      check('S2 le pied est HORS de la zone scrollable (scroller ferme avant lui)',
        opens === closes + 1 && opens > 0, `opens=${opens} closes=${closes}`)
    }
  } finally {
    try { fs.rmSync(out, { force: true }) } catch (_) {}
  }

  if (failures.length) {
    console.error(`FICHE_FOOTER_OUT_OF_SCROLL_TESTS FAIL (${failures.length})`)
    process.exitCode = 1
  } else {
    console.log('FICHE_FOOTER_OUT_OF_SCROLL_TESTS PASS')
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
