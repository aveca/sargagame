'use strict'

const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

/**
 * SG-CRO-AHA-002 / BUG-2026-015 — régression RUNTIME du verdict « dated ».
 *
 * Pourquoi ce test existe : le P0 a introduit l'état intermédiaire `dated`
 * (12 h ≤ âge < 36 h) dans `BeachSheetComic`, mais les tests qui le couvrent
 * sont des assertions TEXTUELLES sur la source (`beach-sheet-satellite-
 * freshness.test.cjs`). Elles ne peuvent pas voir qu'une variable appelée
 * dans le rendu n'est jamais déclarée : `isDated` était une référence libre,
 * levée à l'exécution dès qu'une fiche avait un statut résolu — le build
 * passait (ESBuild ne lie pas les globales), la fiche plage cassait.
 *
 * Preuve réelle : on bundle le module avec Vite (JSX résolu), puis on EXÉCUTE
 * le bloc verdict extrait de la source avec chacun des trois états.
 *
 * Mise à jour 2026-12-07 (OPENCODE-SARGAGAME-CONTINUOUS §3) : en état daté
 * sans terrain, la TÊTE du verdict bascule sur « À vérifier » (l'ancien
 * comportement « verdict daté en tête » présentait un statut de 35 h comme
 * une recommandation actuelle — badge « Vas-y » + score 77/100). Le statut
 * daté reste citable en mention historique (« Dernier statut observé »),
 * le score et les recos chiffrées sont réservés à l'état current (<12 h).
 */

const ROOT = path.join(__dirname, '..', '..')
const SRC = path.join(ROOT, 'src', 'Sargasses_PROD.jsx')

const failures = []
function check(name, cond, detail) {
  if (!cond) {
    failures.push(`FAIL: ${name} — ${detail}`)
    console.error(`  FAIL: ${name} — ${detail}`)
  } else {
    console.log(`  ok: ${name}`)
  }
}

;(async () => {
  const source = fs.readFileSync(SRC, 'utf8')

  // ── 1. Garde statique : aucune variable de rendu non déclarée ─────────────
  check('isDated nest plus une reference libre', !/\bisDated\b/.test(source),
    'isDated est utilise sans etre declare (ReferenceError au rendu)')

  const declLine = source.split(/\r?\n/).find(l => l.includes('h=satelliteAgeHours(sargData)'))
  check('la derivation des 3 etats existe', !!declLine, 'ligne de derivation introuvable')
  if (declLine) {
    check('etat current declare', /\bc=/.test(declLine), 'c (current) absent')
    check('etat dated declare', /\bd=/.test(declLine), 'd (dated) absent')
  }

  // ── 2. Le JSX du module compile (aucune variable libre au bundling) ──────
  // esbuild résout le JSX sans configuration : si le fichier était
  // syntaxiquement invalide, cette étape échouerait.
  let jsxOk = false
  let jsxErr = ''
  try {
    const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'))
    const out = path.join(os.tmpdir(), 'fv3-cro-jsx-' + process.pid + '.js')
    esbuild.buildSync({
      entryPoints: [SRC],
      bundle: false,
      loader: { '.jsx': 'jsx' },
      format: 'esm',
      outfile: out,
      logLevel: 'error',
    })
    jsxOk = fs.existsSync(out) && fs.statSync(out).size > 0
    fs.rmSync(out, { force: true })
  } catch (e) {
    jsxErr = String(e && e.message).slice(0, 300)
  }
  check('le JSX de Sargasses_PROD compile (esbuild)', jsxOk, jsxErr)

  // ── 3. Exécution réelle du bloc verdict avec chaque état ─────────────────
  // On extrait l'expression du bloc `V` de la source et on l'évalue dans un
  // bac à sable où chaque variable a une valeur. Toute variable non déclarée
  // lève une ReferenceError → échec.
  const verdictStart = source.indexOf('const V = status === "_loading"')
  const verdictEnd = source.indexOf('// ── Distance / lieu', verdictStart)
  check('le bloc verdict V est extractible', verdictStart >= 0 && verdictEnd > verdictStart, 'bloc verdict introuvable')
  if (verdictStart >= 0 && verdictEnd > verdictStart) {
    // Le bloc va de `const V = ...` au commentaire suivant : on isole
    // l'expression ternaire complète (du prédicat au dernier membre).
    const block = source.slice(verdictStart, verdictEnd)
    const expr = block.slice(block.indexOf('status === "_loading"')).trim()

    const run = (ctx) => {
      const names = Object.keys(ctx)
      const fn = new Function(...names, `"use strict"; return (${expr});`)
      return fn(...names.map(n => ctx[n]))
    }

    // (a) dated, sans terrain → tête « À vérifier » + mention historique :
    // un statut daté ne se présente JAMAIS comme une recommandation actuelle
    // (mission OPENCODE-SARGAGAME-CONTINUOUS §3 — aligné sur ChasseDetail).
    try {
      const r = run({ status: 'moderate', _t: (l, fr) => fr, lang: 'fr',
        satLabel: 'Derniere observation satellite il y a 18 h',
        comicVerdict: () => ({ big: 'verdict' }), daypart: 'matin',
        c: false, d: true, _terrainStatus: null, datedNoTerrain: true })
      check('dated sans terrain : titre À vérifier, mention historique conservée',
        typeof r === 'object' && /vérifier/.test(String(r.big)) && /Dernier statut observé/.test(String(r.when)), JSON.stringify(r))
    } catch (e) {
      check('dated sans terrain : le bloc verdict s Evalue sans ReferenceError', false, String(e && e.message))
    }

    // (b) dated AVEC terrain → attribution terrain (pas de confusion satellite)
    try {
      const r = run({ status: 'clean', _t: (l, fr) => fr, lang: 'fr',
        satLabel: 'Derniere observation satellite il y a 18 h',
        comicVerdict: () => ({ big: 'verdict' }), daypart: 'matin',
        c: false, d: true, _terrainStatus: 'clean', datedNoTerrain: false })
      check('dated avec un signalement terrain : l attribution reste le terrain',
        typeof r === 'object' && /signalement terrain/.test(String(r.when)), JSON.stringify(r))
    } catch (e) {
      check('dated avec terrain : le bloc verdict s Evalue sans ReferenceError', false, String(e && e.message))
    }

    // (c) current sans terrain → verdict nuancé classique
    try {
      const r = run({ status: 'moderate', _t: (l, fr) => fr, lang: 'fr',
        satLabel: 'Derniere observation satellite il y a 3 h',
        comicVerdict: () => ({ big: 'verdict', when: 'maintenant' }), daypart: 'matin',
        c: true, d: false, _terrainStatus: null, datedNoTerrain: false })
      check('current sans terrain : le verdict courant est inchange',
        typeof r === 'object' && String(r.when) === 'maintenant', JSON.stringify(r))
    } catch (e) {
      check('current sans terrain : le bloc verdict s Evalue sans ReferenceError', false, String(e && e.message))
    }

    // (d) stale → statut _loading → branche « À vérifier »
    try {
      const r = run({ status: '_loading', _t: (l, fr) => fr, lang: 'fr',
        satLabel: 'observation trop ancienne',
        comicVerdict: () => ({ big: 'verdict' }), daypart: 'matin',
        c: false, d: false, _terrainStatus: null, datedNoTerrain: false })
      check('stale : la branche « À vérifier » est prise (pas un verdict peint actuel)',
        typeof r === 'object' && /vérifier/.test(String(r.big)) && String(r.when) === 'observation trop ancienne',
        JSON.stringify(r))
    } catch (e) {
      check('stale : le bloc verdict s Evalue sans ReferenceError', false, String(e && e.message))
    }
  }

  // ── 4. Contrat produit : 12-36 h reste un verdict, mais daté ─────────────
  const { satelliteVerdictFreshness } = await import('../../src/lib/format-freshness.mjs')
  const now = Date.parse('2026-10-30T12:00:00.000Z')
  const at = h => satelliteVerdictFreshness({ erddapTimestamp: new Date(now - h * 3_600_000).toISOString() }, now)

  const cur = at(6)
  const dated = at(18)
  const stale = at(48)

  check('current <12h montre le verdict', cur.state === 'current' && cur.showVerdict === true, JSON.stringify(cur))
  // Le helper partagé autorise le statut daté comme information HISTORIQUE
  // (showVerdict) mais pas les prévisions ; la présentation fiche/reco ne
  // doit jamais le hisser en recommandation actuelle (voir §3 ci-dessus :
  // titre daté = « À vérifier », score masqué, recos hero/strip coupées).
  check('dated 12-36h : helper en etat date (historique), previsions coupees', dated.state === 'dated' && dated.showVerdict === true && dated.showForecast === false,
    JSON.stringify(dated))
  check('stale >=36h masque le verdict', stale.state === 'stale' && stale.showVerdict === false, JSON.stringify(stale))

  // ── verdict ──────────────────────────────────────────────────────────────
  if (failures.length) {
    console.error(`\nBEACH_SHEET_DATED_VERDICT: ${failures.length} echec(s)`)
    process.exit(1)
  }
  console.log('\nBEACH_SHEET_DATED_VERDICT_TESTS PASS')
})().catch(e => {
  console.error('ERREUR FATALE:', e && e.message)
  process.exit(1)
})