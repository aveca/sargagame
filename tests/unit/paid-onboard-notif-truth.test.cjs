#!/usr/bin/env node
'use strict'
/**
 * paid-onboard-notif-truth.test.cjs — SARG-PAID-ONBOARD-NOTIF-TRUTH-20261210
 *
 * DEFAUT REEL (fallback ?poste=0, aucun paiement requis) :
 *   PaidOnboarding enchainait sur l'etape suivante des le TAP sur « Activer les
 *   alertes », sans relire Notification.permission. Un refus (ou un prompt
 *   jamais abouti) laissait croire que tout etait regle : aucun message, aucun
 *   moyen de reessayer, et l'etat `notifAsked` n'etait meme jamais relu.
 *   Measure reelle (Playwright local, permission simulee) avant correctif :
 *   permission denied/default + tap -> « ÉTAPE 3/4 » devient « ÉTAPE 4/4 ».
 *
 * PREUVES (aucune permission reelle demandee, aucune notification envoyee) :
 *   S1. Gardes statiques : le tap n'avance plus le wizard, la permission reelle
 *       pilote l'affichage, refus = branche honnete, « Réessayer » conserve.
 *   S2. Rendu REEL (esbuild + react-dom/server) de l'etape alertes :
 *       - permission accordee  -> badge « alertes activées », pas de bouton d'activation ;
 *       - permission refusee   -> message honnete, AUCUN badge, AUCUN bouton inutile ;
 *       - permission par defaut -> bouton d'activation, AUCUN badge ;
 *       - demande non aboutie  -> bouton « Réessayer », AUCUN badge.
 *   S3. Non-regression : le composant complet rend toujours l'etape 1/4.
 */
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..', '..')
const SRC = process.env.PAID_ONBOARD_SRC ? path.resolve(process.env.PAID_ONBOARD_SRC) : path.join(ROOT, 'src', 'PaidOnboarding.jsx')

const failures = []
function check(name, cond, detail) {
  if (!cond) {
    failures.push(`${name}${detail ? ' — ' + detail : ''}`)
    console.error(`  FAIL: ${name}${detail ? ' — ' + detail : ''}`)
  } else {
    console.log(`  ok: ${name}`)
  }
}

async function main() {
  const source = fs.readFileSync(SRC, 'utf8')

  // ── S1. Gardes statiques : l'intention ne remplace plus la permission ──────
  check('S1 le tap n avance plus le wizard', !/setNotifAsked\(true\)[\s\S]{0,160}?next\(\)/.test(source))
  check('S1 l onClick d activation ne pose plus notifAsked puis next', !/onClick=\{\(\) => \{ setNotifAsked\(true\)/.test(source))
  check('S1 la permission réelle (granted) pilote l affichage', /perm === "granted"/.test(source))
  check('S1 un refus a une branche honnête dédiée', /perm === "denied"/.test(source))
  check('S1 le bouton Réessayer existe', /Réessayer/.test(source))
  check('S1 la permission est relue après la demande native', /setTimeout\(\(\) => setPerm\(readPerm\(\)\), 1600\)/.test(source))

  // ── S2/S3. Rendu réel du composant avec chaque permission ─────────────────
  const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'))
  const React = require(path.join(ROOT, 'node_modules', 'react'))
  const { renderToStaticMarkup } = require(path.join(ROOT, 'node_modules', 'react-dom', 'server'))

  const out = path.join(ROOT, 'node_modules', '.cache', `paid-onboard-notif-${process.pid}.cjs`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  esbuild.buildSync({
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
    const mod = require(out)
    const AlertsStep = mod.AlertsStep
    const PaidOnboarding = mod.default
    check('S2 AlertsStep est exporté et chargeable', typeof AlertsStep === 'function')

    const renderAlerts = (props) => typeof AlertsStep === 'function' ? renderToStaticMarkup(React.createElement(AlertsStep, { lang: 'fr', ...props })) : ''
    const has = (markup, s) => markup.includes(s)

    const granted = renderAlerts({ perm: 'granted' })
    check('S2 permission accordée : badge de succès affiché', has(granted, 'alertes activées'))
    check('S2 permission accordée : aucun bouton d activation inutile', !has(granted, 'Activer les alertes'))
    check('S2 permission accordée : sortie explicite (Continuer)', has(granted, 'Continuer'))

    const denied = renderAlerts({ perm: 'denied' })
    check('S2 permission refusée : AUCUN faux succès', !has(denied, 'alertes activées'))
    check('S2 permission refusée : message honnête affiché', has(denied, 'Notifications bloquées'))
    check('S2 permission refusée : pas de bouton qui ne ferait rien', !has(denied, 'Activer les alertes') && !has(denied, 'Réessayer'))
    check('S2 permission refusée : sortie conservée', has(denied, 'Plus tard'))

    const dflt = renderAlerts({ perm: 'default' })
    check('S2 permission non demandée : aucun succès inventé', !has(dflt, 'alertes activées'))
    check('S2 permission non demandée : bouton d activation présent', has(dflt, 'Activer les alertes'))
    check('S2 permission non demandée : pas de « Réessayer » prématuré', !has(dflt, 'Réessayer'))

    const asked = renderAlerts({ perm: 'default', asked: true })
    check('S2 demande non aboutie : « Réessayer » conservé', has(asked, 'Réessayer'))
    check('S2 demande non aboutie : aucun succès inventé', !has(asked, 'alertes activées'))

    // ── S3. Non-régression : le parcours complet rend toujours son étape 1 ──
    const renderPage = () => renderToStaticMarkup(React.createElement(PaidOnboarding, { lang: 'fr', allBeaches: [], favorites: [] }))
    global.Notification = { permission: 'default' }
    check('S3 composant complet : étape 1/4 rendue', has(renderPage(), 'Étape 1/4'))
    delete global.Notification
    check('S3 composant complet : rend sans API Notification', has(renderPage(), 'Étape 1/4'))
  } finally {
    try { fs.rmSync(out, { force: true }) } catch (_) {}
  }

  if (failures.length) {
    console.error(`\nPAID_ONBOARD_NOTIF_TRUTH: ${failures.length} echec(s)`)
    process.exit(1)
  }
  console.log('\nPAID_ONBOARD_NOTIF_TRUTH_TESTS PASS')
}

main().catch((e) => { console.error(e); process.exit(1) })
