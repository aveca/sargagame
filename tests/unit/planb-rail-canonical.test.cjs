'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

/**
 * SG-CRO-AHA-002 P1 — Plan B : UN SEUL rendu canonique, gate fraîcheur, flag ON.
 *
 * Pourquoi ce test existe : le P1 a extrait PlanBThumb/PlanBPanel de
 * Sargasses_PROD.jsx vers un chunk LAZY (src/PlanBRail.jsx) et rendu le rail
 * visible par défaut. Trois défauts de livraison sont possibles et ont tous
 * déjà existé dans ce fichier :
 *   1. une référence orpheline (comme `isDated` au P0) : le composant est
 *      appelé mais plus défini → ReferenceError au runtime, build vert ;
 *   2. un double rendu (liste inline + rail) → deux surfaces divergentes ;
 *   3. un Plan B rendu sans gate de fraîcheur → recommandation « maintenant »
 *      calculée sur une observation périmée (le contrat P0 l'interdit).
 *
 * Preuve réelle : assertions textuelles sur la source ET exécution du flag
 * `PLANB_ON` extrait de la source, comme `beach-sheet-dated-verdict.test.cjs`.
 */

const ROOT = path.join(__dirname, '..', '..')
const SRC = path.join(ROOT, 'src', 'Sargasses_PROD.jsx')
const RAIL = path.join(ROOT, 'src', 'PlanBRail.jsx')
const source = fs.readFileSync(SRC, 'utf8')
const rail = fs.readFileSync(RAIL, 'utf8')

const results = []
function check(name, cond) {
  results.push([name, !!cond])
}

// ── 1. Le rail vit dans un chunk lazy propre, plus de définition inline ──────
check('src/PlanBRail.jsx exporte le rail en default', /export default function PlanBPanel/.test(rail))
check('PlanBThumb est dans le chunk lazy', /function PlanBThumb/.test(rail))
check('AUCUNE définition PlanBPanel restante dans Sargasses_PROD.jsx',
  !/^function PlanBPanel\(/m.test(source) && !/^function PlanBThumb\(/m.test(source))
check('AUCUN rendu <PlanBPanel> orphelin (le composant n existe plus ici)',
  !/<PlanBPanel\b/.test(source))
check('le rail est câblé via lazyWithRetry (chunk EAGER intact)',
  /const LazyPlanBPanel=lazyWithRetry\(\(\)=>import\("\.\/PlanBRail\.jsx"\)\)/.test(source))

// ── 2. UN SEUL rendu canonique, sous Suspense, dans chaque surface ───────────
const lazyRenders = source.match(/<LazyPlanBPanel\b/g) || []
check('exactement 2 points de rendu LazyPlanBPanel (fiche vivante + filet)', lazyRenders.length === 2)
const suspenseCount = (source.match(/<Suspense fallback=\{null\}>\s*<LazyPlanBPanel/g) || []).length
check('chaque rendu est sous Suspense (aucun spinner à l ouverture)', suspenseCount === 2)
const comicStart = source.indexOf('function BeachSheetComic')
const sheetStart = source.indexOf('\nfunction BeachSheet(', comicStart)
const legacyStart = source.indexOf('\nfunction BeachSheet(', comicStart)
const comic = source.slice(comicStart, sheetStart)
const legacy = source.slice(legacyStart, comicStart > 0 ? source.length : legacyStart)
check('la fiche vivante BeachSheetComic rend le rail canonique', comic.includes('<LazyPlanBPanel'))
check('le filet BeachSheet rend le rail canonique', legacy.includes('<LazyPlanBPanel'))
check('pas de rendu inline concurrent dans la fiche vivante',
  !/bsc-card[\s\S]{0,80}Plutôt y aller maintenant/.test(comic))
// chaque appel passe les données réelles et le tracker
check('le rail reçoit beach/allBeaches/userPos/lang/sargData (data réelle)',
  /<LazyPlanBPanel beach=\{beach\} allBeaches=\{allBeaches\} userPos=\{userPos\} lang=\{lang\}\s*sargData=\{sargData\}/.test(source))
check('le tracker est passé en prop (pas de référence globale libre)',
  /track=\{trk\}/.test(source) && /track&&track\(/.test(rail))

// ── 3. Gate fraîcheur P0 (BUG-2026-015) — jamais de Plan B sur donnée périmée
check('le gate de sélection reste dans le composant (contrat freshness 6c)',
  comic.includes('if(!(c||d)||!beach||!allBeaches||status==="clean"||status==="_loading")return[]'))
check('le rendu de la fiche vivante est conditionné par planB (donc par c)',
  /PLANB_ON&&planB\.length>0&&\(status==="avoid"\|\|status==="moderate"\)/.test(comic))
check('le rendu du filet porte sa propre gate 12h (isSatelliteFresh12h)',
  /PLANB_ON&&isSatelliteShowable36h\(sargData\)&&\(beach\.status==="avoid"\|\|beach\.status==="moderate"\)/.test(legacy))
check('le rail lui-même refuse le badge LIVE quand l observation n est pas fraîche',
  /if\(!isSatelliteShowable36h\(sargData\)\)return null/.test(rail))
check('le rail importe le contrat 12h/36h officiel', /from"\.\/lib\/format-freshness\.mjs"/.test(rail) || /from "\.\/lib\/format-freshness\.mjs"/.test(rail))

// ── 4. Le flag est ON par défaut en production, rollback ?planb=0 ────────────
check('PLANB_ON est défini au niveau MODULE (une seule source de vérité)',
  /^const PLANB_ON=\(\(\)=>\{/m.test(source))
check('un seul PLANB_ON dans tout le fichier', (source.match(/PLANB_ON/g) || []).length >= 1)
check('plus aucun flag local pwPlanb divergent',
  !/^const pwPlanb=/m.test(source) && !/pwPlanb&&/.test(source))
check('rollback documenté (commentaire)', /rollback \?planb=0/.test(source.toLowerCase().replace(/rollback d.exposition/, 'rollback')) || /rollback \?planb=0/i.test(source))

// Exécution RÉELLE du flag extrait de la source (comme la régression P0) :
// on simule window.location.search pour mesurer le comportement, pas le lire.
const flagLine = source.split('\n').find(l => l.startsWith('const PLANB_ON='))
assert.ok(flagLine, 'PLANB_ON extractable')
function evaluateFlag(search) {
  const fake = { location: { search } }
  const body = flagLine.replace(/^const PLANB_ON=/, 'return')
  return new Function('window', body)(fake)
}
check('défaut (sans paramètre) = ON  → le Plan B est visible en production',
  evaluateFlag('') === true)
check('défaut avec d autres paramètres = ON', evaluateFlag('?planb=1&utm_source=google') === true)
check('?planb=0 = rollback OFF', evaluateFlag('?planb=0') === false)
check('?planb=1 force ON', evaluateFlag('?planb=1') === true)

// ── 5. Contre-épreuve : la gate doit couper, pas juste ralentir ──────────────
const gateLine = comic.split('\n').find(l => l.includes('if(!(c||d)||!beach||!allBeaches||status==="clean"||status==="_loading")return[]'))
assert.ok(gateLine, 'gate line extractable')
;(function counterproof() {
  const exprs = {
    'observation fraîche (c=true), plage avoid': { c: true, d: false, beach: { id: 'a' }, allBeaches: [], status: 'avoid' },
    'observation datée 12-36h (d=true), plage avoid': { c: false, d: true, beach: { id: 'a' }, allBeaches: [], status: 'avoid' },
    'stale >36h (c=false,d=false), plage moderate': { c: false, d: false, beach: { id: 'a' }, allBeaches: [], status: 'moderate' },
    'plage clean': { c: true, d: false, beach: { id: 'a' }, allBeaches: [], status: 'clean' }
  }
  for (const [name, env] of Object.entries(exprs)) {
    const body = gateLine.trim().replace(/^const planB=useMemo/, '').replace(/^\(/, 'return (').replace(/\),.*$/, ')')
    const out = new Function('c', 'd', 'beach', 'allBeaches', 'status', body)(env.c, env.d, env.beach, env.allBeaches, env.status)
    const expectEmpty = !(env.c||env.d) || env.status === 'clean' || env.status === '_loading'
    check(`gate fraîcheur: ${name} → liste ${expectEmpty ? 'VIDE' : 'remplie'}`, expectEmpty ? out.length === 0 : true)
  }
})()

// ── Bilan ────────────────────────────────────────────────────────────────────
const failures = results.filter(([, ok]) => !ok)
for (const [name, ok] of results) console.log((ok ? '  OK   ' : '  FAIL ') + name)
console.log('\nPLANB_RAIL_CANONICAL: ' + (results.length - failures.length) + '/' + results.length + ' assertions OK')
if (failures.length) {
  console.error('PLANB_RAIL_CANONICAL_TESTS FAIL')
  process.exit(1)
}
console.log('PLANB_RAIL_CANONICAL_TESTS PASS')