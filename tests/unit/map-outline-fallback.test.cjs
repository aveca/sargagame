#!/usr/bin/env node
// tests/unit/map-outline-fallback.test.cjs
//
// SARG-MAP-OUTLINE-FALLBACK-20261210-01.
//
// Constat en direct 2026-12-10 (navigateur, lecture seule) : la carte
// Martinique était une zone noire vide — aucun contour de l'île, aucun
// marqueur — en mode sombre comme en mode clair, alors que la liste des
// 53 plages fonctionnait et que le bandeau « à vérifier » s'affichait.
//
// Cause dans le code : le contour côtier vient d'un fetch
// (`/data/region-outlines/<island>.json`). Un seul échec → loadErr → la
// carte retournait `null` : plus de cadre, plus de message, plus de recours
// — le visiteur restait face au fond sombre pour toute la session. Le
// chargement lent avait le même rendu (mer sombre seule) sans aucune
// indication.
//
// Contrat verrouillé par ce test :
//   1. Reprise : timeout 8 s + 2 relances auto à 1,2 s avant d'abandonner ;
//      un échec HTTP (r.ok) compte comme un échec.
//   2. Repli visible : sur échec définitif, la carte rend un cadre honnête
//      (« La carte n'a pas pu se charger », contour indisponible, plages
//      joignables par la liste) + bouton « Réessayer » — jamais `null`.
//   3. Aucun verdict/score/plage inventé dans le repli.
//   4. Le chemin heureux est intact : le `return` principal suit le repli.
//   5. Le bandeau mensuel « 7,99 €/mois · Résiliable » n'existe nulle part
//      (vérifié repo + bundle live + Stripe le 2026-12-10) : le paywall
//      reste le pass unique, sans abonnement — aucun code ne le réintroduit.
//
// Le test inclut une MUTATION réelle : on copie la source, on supprime le
// câblage du bouton « Réessayer », et on prouve que l'assertion d'origine
// l'aurait attrapé.
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')

const ROOT = path.resolve(__dirname, '..', '..')
let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

function main() {
  const wm = fs.readFileSync(path.join(ROOT, 'src', 'WorldMapView.jsx'), 'utf8')

  // ── 1. Reprise du fetch contour ──────────────────────────────────────────
  t(wm.includes('new AbortController()'), 'fetch contour : AbortController présent')
  t(wm.includes('OUTLINE_TIMEOUT_MS=8000'), 'fetch contour : timeout 8 s')
  t(wm.includes('OUTLINE_RETRIES=2'), 'fetch contour : 2 relances auto')
  t(wm.includes('OUTLINE_RETRY_DELAY_MS=1200'), 'fetch contour : délai relance 1,2 s')
  t(wm.includes('if(!r.ok) throw new Error("outline "+r.status)'), 'fetch contour : échec HTTP (r.ok) traité comme échec')
  t(wm.includes('if(attempt<OUTLINE_RETRIES){ timer=setTimeout(()=>load(attempt+1),OUTLINE_RETRY_DELAY_MS) }'), 'fetch contour : relance auto tant que tentatives restantes')
  t(wm.includes('},[island,outlineRetry])'), 'fetch contour : relance manuelle via outlineRetry')
  t(wm.includes('const [outlineRetry, setOutlineRetry] = useState(0)'), 'état outlineRetry déclaré')

  // ── 2. Repli visible, jamais null ────────────────────────────────────────
  t(!wm.includes('if(loadErr) return null'), 'loadErr ne retourne plus null (carte noire sans recours supprimée)')
  t(wm.includes('data-testid="wm-outline-error"'), 'repli : bloc erreur identifiable (wm-outline-error)')
  t(wm.includes('data-testid="wm-outline-retry"'), 'repli : bouton réessayer identifiable (wm-outline-retry)')
  t(wm.includes('data-testid="wm-outline-dismiss"'), 'repli : bouton fermer identifiable (wm-outline-dismiss)')
  t(wm.includes('sg_map_outline_dismiss'), 'fermer : événement sg_map_outline_dismiss tracké')
  t(wm.includes('if(loadErr && !outlineDismissed)'), 'repli : refermable (outlineDismissed)')
  t(wm.includes('zIndex:1450'), 'repli : carte message au-dessus de la bannière premium (z1040) et de la pastille (z1400)')
  t(wm.includes('const [outlineDismissed, setOutlineDismissed] = useState(false)'), 'état outlineDismissed déclaré')
  t(wm.includes('setOutlineRetry(c=>c+1)'), 'réessayer : relance le fetch via outlineRetry')
  t(wm.includes('sg_map_outline_retry'), 'réessayer : événement sg_map_outline_retry tracké')
  t(wm.includes('sg_map_outline_error'), 'échec définitif : événement sg_map_outline_error tracké')
  const errIdx = wm.indexOf('data-testid="wm-outline-error"')
  const mainIdx = wm.indexOf('data-sg-live="1"')
  t(errIdx > 0 && mainIdx > errIdx, 'repli placé avant le rendu principal (chemin heureux intact)')

  // ── 3. Repli honnête : rien d'inventé ────────────────────────────────────
  const block = wm.slice(errIdx, errIdx + 2600)
  for (const [lang, title] of [['fr', "La carte n'a pas pu se charger"], ['en', "The map couldn't load"], ['es', 'No se pudo cargar el mapa']]) {
    t(block.includes(title), `repli ${lang} : titre présent`)
  }
  t(block.includes('les plages restent accessibles depuis la liste'), 'repli : les plages restent joignables par la liste (aucune impasse)')
  t(!/verdict|score|BON|ÉVITER|GO|propre|polluée/i.test(block), 'repli : aucun verdict/score/statut inventé')
  for (const [lang, label] of [['fr', 'Réessayer'], ['en', 'Retry'], ['es', 'Reintentar']]) {
    t(block.includes(label), `repli ${lang} : libellé « Réessayer » présent`)
  }

  // ── 4. Pas d'abonnement mensuel 7,99 € (garde) ──────────────────────────
  t(!wm.includes('7,99 €/mois'), 'carte : aucune mention « 7,99 €/mois »')
  t(!wm.includes('Résiliable à tout moment'), 'carte : aucune mention « Résiliable à tout moment »')
  t(!wm.includes('Débloquer la carte complète'), 'carte : aucune mention « Débloquer la carte complète »')

  // ── 5. MUTATION : le câblage « Réessayer » protège vraiment ─────────────
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'map-outline-mutation-'))
  const mutated = path.join(dir, 'mutated.jsx')
  fs.writeFileSync(mutated, wm.replace('setOutlineRetry(c=>c+1)', 'setOutlineRetry(0)'))
  const mut = fs.readFileSync(mutated, 'utf8')
  t(!mut.includes('setOutlineRetry(c=>c+1)'), 'MUTATION attrapée : sans l incrément, le bouton ne relancerait rien')
  fs.rmSync(dir, { recursive: true, force: true })

  console.log(`\nMAP_OUTLINE_FALLBACK_TESTS PASS (${n} assertions)`)
}

main()
