#!/usr/bin/env node
'use strict'

/**
 * ab-purge-tirages-morts.test.cjs — verrou TASK-P1-001 (2026-12-02).
 *
 * « Purger les A/B tests morts » : pw_beat, pw_calm, pw_proof, pw_social,
 * pw_fresh, pw_pass_seq — tous promus en défaut.
 *
 * Constat d'origine (recensement avant édition) :
 *   - `pw_social`, `pw_fresh`, `pw_beat` étaient DÉJÀ des champs constants
 *     (?pwsocial=0 / ?pwfresh=0 / ?pwbeat=0 = rollback, pas de tirage) ;
 *   - `pw_pass_seq` était DÉJÀ retiré du code le 2026-11-27 (verrou
 *     tests/unit/dormant-paywall-defects.test.cjs) ;
 *   - il ne restait que DEUX tirages vivants mais GELÉS par AB_FREEZE_MAP
 *     (2026-08-04) : `abVariant("pw_proof", …)` → toujours "control" →
 *     pwProof=false, et `abVariant("pw_calm", …)` → toujours "calm" →
 *     pwCalm=true. Un tirage gelé ne peut retourner QUE sa valeur figée :
 *     le coût (appel + tableau de poids) était pur gaspillage.
 *
 * Ce que ce test VERROUILLE (contre-régression) :
 *   1. plus aucun `abVariant("pw_proof")` / `abVariant("pw_calm")` dans
 *      PremiumModal — réintroduire un tirage pour un test gelé = code mort ;
 *   2. les DÉFAUTS restent identiques au comportement gelé d'avant :
 *      pwProof=false (bras record = ?pwproof=1 en QA seulement),
 *      pwCalm=true (valeur promue) — y compris dans le catch() ;
 *   3. les ROLLBACKS URL survivent : ?pwproof=1/0, ?pwcalm=1/0 (doctrine
 *      AGENTS.md « rollback documenté ») ;
 *   4. AB_FREEZE_MAP ne contient PLUS `"pw_pass_seq": null` — `null`
 *      signifiait « test ACTIF » : l'entrée aurait fait tourner un futur
 *      tirage 50/50 EN PRODUCTION sans que personne ne le sache (exactement
 *      la classe de bug du défaut dormant n°1). Sans entrée, un futur tirage
 *      retombe sur variants[0] = control = défaut SÛR ;
 *   5. SG_FUNNEL_EVENTS ne contient plus `sg_pass_proof_open` /
 *      `sg_pass_seq_back` — événements JAMAIS émis (câblage mort depuis
 *      toujours) = bruit de mesure, pas un funnel mesuré.
 *
 * Ce test NE verrouille PAS (volontairement, documenté) : les entrées freeze
 * `"pw_beat": "beat"` et `"pw_freshness": "control"` sont gardées en FILET
 * anti-régression — sans elles, un futur tirage abVariant redéfauterait sur
 * variants[0] (bras PERDU pour pw_beat). Les retirer était explicitement
 * écarté : gain nul, risque silencieux réel.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '../..')
const modal = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModalBody.jsx'), 'utf8')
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

const modalCode = stripComments(modal)
const prodCode = stripComments(prod)

// 1. Aucun tirage A/B réintroduit pour les deux tests gelés.
for (const id of ['pw_proof', 'pw_calm']) {
  assert.ok(
    !modalCode.includes(`abVariant("${id}"`),
    `tirage abVariant("${id}") de retour : le test est gelé, le tirage est du code mort`,
  )
}

// 2. Défauts identiques au gelé d'avant (le catch aussi).
const proofLine = modalCode.split('\n').find(l => l.includes('const pwProof='))
assert.ok(proofLine && /return false\}catch\(_\)\{return false\}/.test(proofLine),
  'pwProof doit défauter à false (bras "control" gelé), y compris dans le catch')
const calmLine = modalCode.split('\n').find(l => l.includes('const pwCalm='))
assert.ok(calmLine && /return true\}catch\(_\)\{return true\}/.test(calmLine),
  'pwCalm doit défauter à true (valeur promue "calm"), y compris dans le catch')

// 3. Rollbacks URL conservés (doctrine AGENTS.md).
for (const flag of ['pwproof=1', 'pwproof=0', 'pwcalm=1', 'pwcalm=0']) {
  assert.ok(modalCode.includes(flag), `rollback/override ${flag} disparu : à conserver`)
}

// 4. Plus d'entrée "active" (null) pour un test sans tirage (code NU : les
// commentaires de retrait qui MENTIONNENT l'entrée sont sains, cf. dormant).
assert.ok(
  !prodCode.includes('"pw_pass_seq": null'),
  'AB_FREEZE_MAP contient encore "pw_pass_seq": null (null = test ACTIF) : ' +
  'un futur tirage tournerait 50/50 en production sans le savoir',
)

// 5. Allowlist de mesure : plus d'événements fantômes.
for (const ev of ['sg_pass_proof_open', 'sg_pass_seq_back']) {
  assert.ok(
    !prodCode.includes(`"${ev}"`),
    `SG_FUNNEL_EVENTS contient encore "${ev}" : événement jamais émis = bruit de mesure`,
  )
}

// Filet documenté : les deux entrées freeze restantes sont assumées.
assert.ok(prodCode.includes('"pw_beat": "beat"'), 'filet pw_beat retiré par erreur : à garder (anti-régression de bras)')
assert.ok(prodCode.includes('"pw_freshness": "control"'), 'filet pw_freshness retiré par erreur : à garder')

console.log('✓ ab-purge-tirages-morts : 2 tirages gelés retirés, défauts identiques, rollbacks intacts, allowlist nettoyée')