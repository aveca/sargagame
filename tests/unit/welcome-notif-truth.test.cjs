#!/usr/bin/env node
'use strict'
/**
 * welcome-notif-truth.test.cjs — SARG-WELCOME-NOTIF-TRUTH-20261210-01
 *
 * DEFAUT REEL (espace client / activation, aucun paiement requis) :
 *   WelcomePoste (accueil post-achat) affichait le badge « alertes activées »
 *   des le TAP sur « Activer les alertes », sans jamais relire la permission
 *   reelle du navigateur. Si l'utilisateur refusait le prompt natif (ou le
 *   fermait sans repondre), l'ecran affirmait quand meme un succes et le
 *   bouton disparaissait : impossible de reessayer. Faux succes + cul-de-sac.
 *
 * PREUVES (aucune permission reelle demandee, aucune notification envoyee) :
 *   S1. Garde statique : le badge n'est plus pilote par `notifAsked` (l'intention)
 *       et le bouton n'est plus masque par le tap.
 *   S2. Rendu REEL du composant (esbuild + react-dom/server, localStorage vide) :
 *       - permission accordee  -> badge « alertes activées », message de succes, pas de bouton ;
 *       - permission refusee   -> message honnete « Notifications bloquées », AUCUN badge ;
 *       - permission par defaut -> bouton d activation, AUCUN badge.
 */
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..', '..')
const SRC = path.join(ROOT, 'src', 'WelcomePoste.jsx')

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

  // ── S1. Garde statique : l'intention ne pilote plus le succes ─────────────
  check('S1 le badge « alertes activées » ne dépend plus du simple tap', !/notifAsked\s*&&\s*okBadge/.test(source))
  check('S1 le bouton ne disparaît plus sur un tap non abouti', !/\{!notifAsked && <button/.test(source))
  check('S1 la permission réelle (alertsGranted) pilote l affichage', /alertsGranted/.test(source))
  check('S1 un refus a une branche honnête dédiée', /perm === "denied"/.test(source))

  // ── S2. Rendu réel du composant avec chaque permission ────────────────────
  const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'))
  const React = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')

  const out = path.join(ROOT, 'node_modules', '.cache', `welcome-notif-${process.pid}.cjs`)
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
    const WelcomePoste = require(out).default
    check('S2 le module WelcomePoste se charge après bundling', typeof WelcomePoste === 'function')

    const render = (permission) => {
      global.Notification = { permission }
      return renderToStaticMarkup(React.createElement(WelcomePoste, { lang: 'fr', allBeaches: [], favorites: [] }))
    }

    const granted = render('granted')
    check('S2 permission accordée : badge de succès affiché', granted.includes('alertes activées'))
    check('S2 permission accordée : aucun bouton inutile', !granted.includes('Activer les alertes'))

    const denied = render('denied')
    check('S2 permission refusée : AUCUN faux succès', !denied.includes('alertes activées'))
    check('S2 permission refusée : message honnête affiché', denied.includes('Notifications bloquées'))
    check('S2 permission refusée : pas de bouton qui ne ferait rien', !denied.includes('Activer les alertes'))

    const dflt = render('default')
    check('S2 permission non demandée : aucun succès inventé', !dflt.includes('alertes activées'))
    check('S2 permission non demandée : bouton d activation présent', dflt.includes('Activer les alertes'))

    delete global.Notification
  } finally {
    try { fs.rmSync(out, { force: true }) } catch (_) {}
  }

  if (failures.length) {
    console.error(`\nWELCOME_NOTIF_TRUTH: ${failures.length} echec(s)`)
    process.exit(1)
  }
  console.log('\nWELCOME_NOTIF_TRUTH_TESTS PASS')
}

main().catch((e) => { console.error(e); process.exit(1) })
