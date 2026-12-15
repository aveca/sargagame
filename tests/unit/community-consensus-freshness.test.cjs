#!/usr/bin/env node
// tests/unit/community-consensus-freshness.test.cjs — régression mission SARG-8H (H1)
// "escalade communautaire périmée". Défaut mesuré en production le 2026-12-06 sur
// https://sargasses-martinique.com/plages/plage-des-salines/ : la pastille de la fiche
// SPA affichait « Sargasses modérées » alors que la mesure satellite du jour disait
// `clean` (afai 0,05). Cause : `app-reports.json` figé au 2026-06-21 (dernier signalement
// 2026-06-10, soit 178 jours) conservait ses poids pondérés à vie, et les deux sites
// d'escalade (rendu critique + overlay différé) ne regardaient que `total`.
// Le même payload exposait pourtant `recent24h` et `prev24_48h` à 0 partout.
//
// Ce test verrouille le contrat du nouveau module src/lib/community-consensus.mjs ET son
// câblage dans src/Sargasses_PROD.jsx :
//  1. signal FRAIS (recent24h>0) + total>=2 + consensus pire → escalade conservée ;
//  2. signal frais mais consensus MEILLEUR que le satellite → pas d'adoucissement ;
//  3. snapshot FIGÉ (total>=2, bacins de fraîcheur à 0) → null (satellite pur) ;
//  4. bacins absents du payload → null (fail-closed) ;
//  5. réponse malformée (null / tableau / nombre) → null ;
//  6. poids négatifs / NaN / chaînes → neutralisés ;
//  7. les DEUX sites d'escalade de Sargasses_PROD.jsx appellent bien le garde ;
//  8. le badge « Consensus » du sheet exige aussi une preuve de fraîcheur ;
//  9. les bacs de fraîcheur sont conservés dans les merges (sinon le garde est inopérant).
'use strict'
const fs = require('fs')
const path = require('path')
const assert = require('node:assert/strict')
const ROOT = path.resolve(__dirname, '..', '..')

let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

// Payload EXACT du snapshot gelé en prod (les-salines / mq001, relevé 2026-12-06).
const FROZEN_SALINES = {
  clean: 0.33, moderate: 1.78, avoid: 0.21, total: 2.32,
  rawTotal: 25, latest: '2026-06-10T22:59:32.767Z',
  recent24h: { clean: 0, moderate: 0, avoid: 0 },
  prev24_48h: { clean: 0, moderate: 0, avoid: 0 },
  trend: 'stable',
}

async function main() {
  const { communityFreshConsensus, communityRecentCount, COMMUNITY_FRESH_WINDOW_HOURS } =
    await import('../../src/lib/community-consensus.mjs')

  // ── 1. Escalade conservée sur signal réellement frais ─────────────────────────
  const freshMod = { clean: 0, moderate: 2, avoid: 0, total: 2, recent24h: { clean: 0, moderate: 2, avoid: 0 } }
  t(communityFreshConsensus(freshMod) === 'moderate', 'signal <24h + total>=2 => escalade "moderate" conservée')
  const freshAvoid = { clean: 0, moderate: 0, avoid: 2, total: 2, prev24_48h: { clean: 0, moderate: 0, avoid: 2 } }
  t(communityFreshConsensus(freshAvoid) === 'avoid', 'signal 24-48h + total>=2 => escalade "avoid" conservée')
  const freshClean = { clean: 2, moderate: 0, avoid: 0, total: 2, recent24h: { clean: 2, moderate: 0, avoid: 0 } }
  t(communityFreshConsensus(freshClean) === 'clean', 'signal frais propre => "clean" (l\'appelant décide d\'adoucir ou non)')

  // ── 2. Pas de seuil dégradé, pas de consensus sous 2 ────────────────────────
  t(communityFreshConsensus({ clean: 0, moderate: 1, avoid: 0, total: 1, recent24h: { moderate: 1 } }) === null,
    'total<2 => aucun consensus (seuil historique inchangé)')
  t(COMMUNITY_FRESH_WINDOW_HOURS === 48, 'fenêtre de fraîcheur = 48h (fenêtre terrain tenue par le fondateur)')

  // ── 3. LE DÉFAUT PROD : snapshot figé ne doit JAMAIS escalader ──────────────
  t(communityFreshConsensus(FROZEN_SALINES) === null,
    'snapshot figé (178 jours, bacins à 0) => null, statut satellite pur = correction du défaut prod')
  t(communityRecentCount(FROZEN_SALINES) === 0, 'bacins du snapshot gelé = 0 signalement récent')

  // ── 4. Bacins absents => fail-closed ─────────────────────────────────────────
  t(communityFreshConsensus({ clean: 0, moderate: 3, avoid: 0, total: 3 }) === null,
    'payload sans recent24h/prev24_48h => null (aucune preuve de date => pas d\'escalade)')
  t(communityFreshConsensus({ clean: 0, moderate: 3, avoid: 0, total: 3, recent24h: {} }) === null,
    'bacins vides => null')

  // ── 5. Réponses malformées => fail-closed ───────────────────────────────────
  for (const bad of [null, undefined, 42, 'x', [1, 2]]) {
    t(communityFreshConsensus(bad) === null, 'entrée malformée (' + String(bad) + ') => null')
  }
  t(communityRecentCount(null) === 0 && communityRecentCount('x') === 0, 'communityRecentCount : entrées invalides => 0')

  // ── 6. Poids hostiles neutralisés (fail-closed sur les nombres) ─────────────
  const hostile = { clean: -5, moderate: '2', avoid: NaN, total: '3', recent24h: { clean: -1, moderate: 2 } }
  t(communityRecentCount(hostile) === 2, 'poids négatifs/NaN/chaînes : seuls les nombres positifs comptent')
  t(communityFreshConsensus({ clean: 0, moderate: 5, avoid: 0, total: 5, recent24h: { clean: -9 } }) === null,
    'bacins hostiles (poids négatifs) => 0 récent => null')

  // ── 7. Les sites d'escalade de l'app appellent bien le garde ────────────────
  const src = fs.readFileSync(path.join(ROOT, 'src', 'Sargasses_PROD.jsx'), 'utf8')
  t(src.includes('from "./lib/community-consensus.mjs"'),
    'Sargasses_PROD.jsx importe le module de fraîcheur du consensus')
  const escalations = src.match(/communityFreshConsensus\(/g) || []
  t(escalations.length >= 2,
    `les ${escalations.length} sites d'escalade (rendu critique + overlay différé) passent par le garde`)
  const oldRule = /const consensus=r\.avoid>=r\.moderate&&r\.avoid>=r\.clean/.test(src)
  t(!oldRule, 'aucune décision de consensus restée sans garde de fraîcheur (règle brute supprimée)')

  // ── 8. Le classement (hero + bandeau du jour) exige aussi une preuve de fraîcheur ─
  t(/if\(cReports&&cReports\.total>=3&&communityRecentCount\(cReports\)>0\)/.test(src),
    'rankBeaches ne pénalise une plage que sur un signal <48h (classement propre lui aussi)')

  // ── 9. Le badge « Consensus » du sheet exige aussi une preuve de fraîcheur ──
  const sheetRule = /const consensus=\(total>=3&&communityRecentCount\(counts\)>0\)/.test(src)
  t(sheetRule, 'le badge Consensus du sheet n\'apparaît que sur un signal <48h')

  // ── 10. Les merges conservent les bacs (sinon le garde serait inopérant) ────
  const critical = src.indexOf('_merge(appReports);_merge(fbReports)')
  const criticalBlock = critical > 0 ? src.slice(src.lastIndexOf('const _merge=src=>', critical), critical) : ''
  t(/recent24h/.test(criticalBlock) && /prev24_48h/.test(criticalBlock),
    'le merge du rendu critique conserve recent24h et prev24_48h')
  const deferredStart = src.indexOf('const merged={}')
  const deferredBlock = deferredStart > 0 ? src.slice(deferredStart, deferredStart + 1200) : ''
  t(/recent24h/.test(deferredBlock) && /prev24_48h/.test(deferredBlock),
    'le merge différé (overlay communautaire) conserve recent24h et prev24_48h')

  // Le rendu critique doit rester le seul décideur du statut (anti-flash) : le garde
  // s'applique aux deux chemins, jamais l'inverse.
  t(/if\(!consensus\)continue\s+\/\/ signal périmé/.test(src),
    'rendu critique : signal périmé => on SAUTE la plage (statut satellite intact)')
}

main().then(() => {
  console.log(`\nPASS: community consensus n'escalade que sur un signalement <48h (${n} assertions)`)
  process.exit(0)
}).catch(e => { console.error('FAIL', e); process.exit(1) })