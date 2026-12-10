#!/usr/bin/env node
'use strict'

/**
 * unreachable-view-renders.test.cjs — verrou budget eager (SARG-BUNDLE-EAGER-20261210).
 *
 * Contexte : la BottomNav (Carte/Liste/Learn/Premium) a été retirée par décision
 * fondateur. Depuis, `view` ne peut plus valoir que sa valeur initiale "map" :
 * plus aucun `setView("list")` ni `setView("learn")` n'existe. Or les rendus
 * `{view==="list"&&<BeachListView .../>}` et `{view==="learn"&&<LearnView .../>}`
 * référençaient encore ces composants → Rollup les embarquait dans l'entry
 * EAGER (mesuré : −5,5 Ko gzip une fois les deux rendus morts retirés,
 * 211,1 → 205,6 Ko).
 *
 * Ce test VERROUILLE la classe de régression (pas un composant précis) :
 *   1. toute valeur comparée à `view` doit être assignable quelque part
 *      (valeur initiale du useState ou littéral de setView(...)) ;
 *   2. les composants orphelins LearnView/BeachListView restent non rendus
 *      (une seule occurrence = la déclaration). Pour en réactiver un :
 *      rebrancher un rendu ET un moyen réel d'atteindre la vue, puis mettre à
 *      jour ce verrou sciemment.
 *
 * Aucun changement de comportement utilisateur n'est couvert : les deux rendus
 * retirés étaient INATTEIGNABLES (aucun setView vers leurs valeurs).
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const prod = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')

function stripComments(src) {
  // Retire les commentaires // et /* */ pour ne tester que le code NU.
  let out = '', i = 0
  while (i < src.length) {
    if (src[i] === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') i++
    } else if (src[i] === '/' && src[i + 1] === '*') {
      i += 2
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++
      i += 2
    } else {
      out += src[i]
      i++
    }
  }
  return out
}

const code = stripComments(prod)

// 1. Valeurs assignables de `view` = valeur initiale + littéraux de setView(...).
const init = code.match(/\[\s*view\s*,\s*setView\s*\]\s*=\s*useState\(\s*"([^"]+)"/)
assert.ok(init, 'déclaration useState de view introuvable : le verrou ne peut plus analyser le fichier')
const assigned = new Set([init[1]])
for (const m of code.matchAll(/setView\(\s*"([^"]+)"/g)) assigned.add(m[1])

// 2. Toute valeur COMPARÉE à view doit être assignable (sinon rendu inatteignable).
const compared = new Set()
for (const m of code.matchAll(/view\s*===?\s*"([^"]+)"/g)) compared.add(m[1])
for (const v of compared) {
  assert.ok(
    assigned.has(v),
    `vue "${v}" comparée mais jamais assignée (setView("${v}") absent) : ` +
    `rendu inatteignable = poids eager mort. Rebrancher un moyen d'atteindre la vue, ou retirer le rendu.`,
  )
}

// 3. Composants orphelins : une seule occurrence = la déclaration (non rendus).
for (const name of ['LearnView', 'BeachListView']) {
  const refs = (code.match(new RegExp('\\b' + name + '\\b', 'g')) || []).length
  assert.equal(
    refs, 1,
    `${name} est de nouveau référencé (${refs} occurrences) : vérifier qu'une vue réelle le rend, ` +
    `mesurer le budget eager (scripts/check-bundle-budget.cjs), puis mettre à jour ce verrou sciemment.`,
  )
}

console.log('✓ unreachable-view-renders : aucune comparaison de view vers une valeur non assignable, LearnView/BeachListView non rendus')
