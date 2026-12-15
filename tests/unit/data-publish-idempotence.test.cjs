#!/usr/bin/env node
// tests/unit/data-publish-idempotence.test.cjs — régression publication données.
//
// HISTORIQUE (conservé) : sessions 13/10/2026, daily-copernicus échouait à
// « Commit + push des données » et Data Freshness échouait en fin de run ALORS
// QUE le push avait réussi (dispatch 403 sans actions:write ; courses entre runs
// concurrents sur la même branche).
//
// RÉVISÉ le 2026-12-14 (mission #1777) : `main` est PROTÉGÉE (4 checks requis),
// un `git push origin HEAD:main` est donc refusé par GitHub
// (`GH006: 4 of 4 required status checks are expected`). La course entre runs
// est éliminée par construction : chaque run pousse une branche de données
// UNIQUE puis passe par une PR protégée. Ce test verrouille :
//   1. Aucun push direct sur `main` dans les blocs de publication Copernicus.
//   2. La branche de données est unique par run et le push est explicite.
//   3. La PR protégée est le seul chemin de publication, et le déploiement
//      n'est déclenché qu'après un merge vérifié.
//   4. Les gardes historiques restantes (rien à commit, échec explicite si le
//      push échoue) et la boucle de l'état email (encore poussée sur main,
//      hors périmètre satellite) ne sont pas supprimées par erreur.
'use strict'
const fs = require('fs')
const path = require('path')
const assert = require('node:assert/strict')
const ROOT = path.resolve(__dirname, '..', '..')

let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

const dr = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'data-refresh.yml'), 'utf8')
const dc = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'daily-copernicus.yml'), 'utf8')

// 1-3. Contrat de publication : branche de données → PR → merge → deploy.
for (const [name, src] of [['data-refresh', dr], ['daily-copernicus', dc]]) {
  const start = src.indexOf('id: publish')
  const end = src.indexOf('id: publish_pr')
  t(start > 0 && end > start, `${name} : bloc publication → PR présent`)
  const block = src.slice(start, end)
  t(!/HEAD:main/.test(block), `${name} : aucun push direct sur main`)
  t(/data\/copernicus-\$\{GITHUB_RUN_ID\}/.test(block), `${name} : branche de données unique par run`)
  t(/git push -u origin "HEAD:\$BRANCH"/.test(block), `${name} : push de la branche de données explicite`)
  t(/git diff --cached --quiet/.test(block), `${name} : garde « rien à commit » conservée`)
  t(/git push vers la branche de données a échoué après 3 tentatives/.test(block),
    `${name} : échec explicite si le push de la branche échoue`)
  t(/run: node scripts\/automation\/publish-data-pr\.cjs/.test(src),
    `${name} : publication par la PR protégée`)
  t(/if: steps\.publish_pr\.outcome == 'success' && steps\.publish_pr\.outputs\.merged == 'true'/.test(src),
    `${name} : déploiement conditionné au merge vérifié`)
  // Un fetch en échec (continue-on-error) ne doit jamais être mergé comme donnée.
  if (name === 'data-refresh') {
    t(/if: steps\.src\.outputs\.source != 'none' && steps\.verify\.outcome == 'success' && steps\.erddap\.outcome == 'success'/.test(src),
      `${name} : publication refusée si le fetch ERDDAP a échoué`)
  } else {
    t(/\(steps\.erddap\.outcome == 'success' \|\| steps\.verify\.outcome == 'failure'\)/.test(src),
      `${name} : merge refusé si le fetch a échoué (sauf marqueur stale en gate-failure)`)
  }
}

// 2b. L'ancien dispatch `gh workflow run cloudflare-production` reste interdit
// (403 garanti) : le dispatch passe par trigger-production-deploy.cjs.
t(!/gh workflow run\s+cloudflare-production(\.yml)?/.test(dr),
  'data-refresh : aucun dispatch shell cloudflare-production')
t(!/gh workflow run\s+cloudflare-production(\.yml)?/.test(dc),
  'daily-copernicus : aucun dispatch shell cloudflare-production')

// 2c. Idempotence de l'état email (hors périmètre satellite) préservée : sa
// boucle rebase/push existante n'est pas supprimée par ce changement.
t(/État email déjà publié par une exécution concurrente/.test(dc),
  'daily-copernicus (email state) : garde idempotence conservée')
t(/git rebase -X theirs/.test(dc),
  'daily-copernicus (email state) : boucle rebase conservée')

// 3b. L'alerte de publication bloquée reste présente.
t(/Alerte/.test(dr), 'data-refresh : étape d alerte conservée')
t(/Alerte/.test(dc), 'daily-copernicus : étape d alerte conservée')

console.log(`\nDATA_PUBLISH_IDEMPOTENCE_TESTS PASS (${n} assertions)`)
