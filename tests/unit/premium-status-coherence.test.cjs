#!/usr/bin/env node
// tests/unit/premium-status-coherence.test.cjs
// Régression SARG-PREMIUM-STATUS-COHERENCE-20261211-01 : un abonné actif dont
// localStorage porte AUSSI sg_premium_pass_end (ancien Pass, bonus parrainage ou
// photo, restauration d'abonnement sans purge) était classé « Pass expiré » et
// perdait l'entrée « Gérer / résilier » (résiliation self-serve inaccessible).
// L'ancienne formule `sg_premium === "1" && !passEnd` est verrouillée par mutation.
'use strict'
const fs = require('fs')
const path = require('path')
const assert = require('node:assert/strict')
const ROOT = path.resolve(__dirname, '..', '..')

const now = Date.parse('2026-12-11T12:00:00.000Z')
const H = 3_600_000
let n = 0
const t = (cond, label) => { n++; assert.ok(cond, label); console.log('OK  ' + label) }

async function main() {
  const { derivePremiumStatus, premiumPlanKind } = await import('../../src/lib/premium-status.mjs')

  const past = String(now - 30 * 24 * H)
  const future = String(now + 5 * 24 * H)
  const trialFuture = String(now + 2 * 24 * H)

  // 1. Le défaut mesuré : abonné + pass_end expiré résiduel.
  const subExpiredPass = derivePremiumStatus({ premium: '1', passEnd: past }, now)
  t(subExpiredPass.recurring === true, 'abonné + pass expiré résiduel => toujours abonné')
  t(subExpiredPass.passExpired === true, 'le pass expiré reste exposé séparément (date)')
  t(premiumPlanKind(subExpiredPass) === 'subscription', 'libellé = abonnement, jamais « pass expiré »')

  // 2. Abonné + pass actif (bonus parrainage/photo).
  const subActivePass = derivePremiumStatus({ premium: '1', passEnd: future }, now)
  t(subActivePass.recurring === true, 'abonné + pass actif => toujours abonné')
  t(subActivePass.passActive === true, 'le pass actif reste exposé séparément')
  t(premiumPlanKind(subActivePass) === 'subscription', 'l’abonnement prime sur le pass pour le libellé')

  // 3. Essai d'abonnement + pass : l'essai reste l'état affiché.
  const trial = derivePremiumStatus({ premium: '1', passEnd: future, trialEnd: trialFuture }, now)
  t(trial.onTrial === true, 'essai en cours reconnu même avec un pass_end')
  t(premiumPlanKind(trial) === 'trial', 'libellé = essai en cours')

  // 4. Pass seul, actif puis expiré : jamais classé abonné.
  const passOnly = derivePremiumStatus({ premium: null, passEnd: future }, now)
  t(passOnly.recurring === false && passOnly.passActive === true, 'pass seul actif => pas abonné')
  t(premiumPlanKind(passOnly) === 'pass', 'libellé = pass actif')
  const passExpired = derivePremiumStatus({ premium: null, passEnd: past }, now)
  t(passExpired.recurring === false && passExpired.passExpired === true, 'pass seul expiré => pas abonné')
  t(premiumPlanKind(passExpired) === 'pass-expired', 'libellé = pass expiré')

  // 5. Aucun droit : rien n'est inventé.
  const none = derivePremiumStatus({}, now)
  t(!none.recurring && !none.passActive && !none.passExpired && !none.onTrial, 'aucune clé => aucun droit inventé')
  t(premiumPlanKind(none) === 'premium', 'libellé neutre sans droit')

  // 6. Valeurs invalides : jamais un droit, jamais une expiration inventée.
  for (const bad of ['', '0', 'abc', '-5', null, undefined, NaN]) {
    const s = derivePremiumStatus({ premium: '1', passEnd: bad }, now)
    t(s.recurring === true && !s.passActive && !s.passExpired, `passEnd invalide (${String(bad)}) => abonné, aucune date inventée`)
  }

  // 7. Mutation : l'ancienne formule (passEnd présent => plus abonné) DOIT échouer
  //    sur le cas 1, sinon ce test ne verrouille rien.
  const legacyRecurring = (premium, passEnd) => premium === '1' && !passEnd
  t(legacyRecurring('1', past) === false, 'mutation : l’ancienne formule déclasse bien l’abonné (le test la distingue)')
  t(derivePremiumStatus({ premium: '1', passEnd: past }, now).recurring !== legacyRecurring('1', past), 'mutation : nouvelle décision ≠ ancienne sur le cas mesuré')

  // 8. Câblage : les trois surfaces consomment le helper partagé, l'ancienne
  //    formule locale a disparu, et l'avertissement « pass expiré » n'est plus
  //    montré à un abonné.
  const src = f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')
  const account = src('AccountSheet.jsx')
  const chasse = src('ChasseHome.jsx')
  const prod = src('Sargasses_PROD.jsx')
  t(account.includes('derivePremiumStatus(') && account.includes('premiumPlanKind('), 'AccountSheet : statut dérivé du helper partagé')
  t(!/&&\s*!passEndRaw/.test(account), 'AccountSheet : ancienne formule supprimée')
  t(account.includes('!isRecurring && passExpired'), 'AccountSheet : avertissement « pass expiré » masqué pour un abonné')
  t(chasse.includes('derivePremiumStatus(') && !/"1"&&!passEnd/.test(chasse), 'ChasseHome : helper partagé, ancienne formule supprimée')
  t(prod.includes('isRecurringSub=derivePremiumStatus('), 'Sargasses_PROD : « Mon accès » dérive l’abonnement du helper')
  t(!/"1"&&!localStorage\.getItem\("sg_premium_pass_end"\)/.test(prod), 'Sargasses_PROD : ancienne formule supprimée')

  console.log(`\nPREMIUM_STATUS_COHERENCE_TESTS PASS (${n} assertions)`)
}

main().catch((err) => { console.error(err); process.exit(1) })
