#!/usr/bin/env node
'use strict'

/**
 * premium-modal-fallback.test.cjs — contrat de source du fallback d'erreur
 * du composant lazy `PremiumModal` (chemin commercial / paywall).
 *
 * CONTEXTE (SARG-LAZY-FALLBACK-AUDIT-20261209-C3)
 * PremiumModal est chargé en LAZY sous `<ErrBound><Suspense fallback={null}>`
 * (Sargasses_PROD.jsx:14911, fichier réservé — non modifiable ici).
 * Quand ErrBound intercepte une erreur il rend `fallback={null}` :
 * état d'erreur invisible, non localisé, non récupérable.
 *
 * Le correctif vit ENTIÈREMENT dans src/PremiumModalBody.jsx : un garde
 * d'erreur interne (`PremiumRenderGuard`, boundary de classe) intercepte
 * les erreurs de rendu du paywall AVANT qu'elles n'atteignent ErrBound,
 * et rend une UI d'erreur visible (role="alert"), accessible
 * (aria-labelledby / aria-describedby), localisée (FR/EN/ES via _t) et
 * récupérable (bouton « réessayer » borné à 1 tentative = pas de retry
 * infini, plus un bouton « rafraîchir la page »).
 *
 * CE TEST est un CONTRAT DE SOURCE : le composant React n'est pas rendu
 * (le repo n'a pas de runner DOM unitaire). Il vérifie que le fichier
 * source contient bien les garde-fous du fallback.
 */

const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

let failures = 0
let checks = 0
function t(ok, label) {
  checks++
  if (ok) console.log('  ok  ' + label)
  else {
    failures++
    console.error('  FAIL ' + label)
  }
}

async function main() {
  const modal = read('src/PremiumModal.jsx')

  console.log('\nA. Garde d\'erreur interne (intercepte avant ErrBound/fallback={null})')
  {
    t(/class PremiumRenderGuard extends Component/.test(modal),
      'A : classe PremiumRenderGuard (boundary d\'erreur) présente')
    t(/static getDerivedStateFromError/.test(modal),
      'A : getDerivedStateFromError présent (capture erreur de rendu)')
    t(/PremiumRenderGuard/.test(modal) && /PremiumModalBody/.test(modal),
      'A : le corps a été renommé PremiumModalBody et est gardé par le boundary')
    t(/<PremiumRenderGuard[^>]*>[\s\S]*<PremiumModalBody/.test(modal),
      'A : PremiumModalBody est rendu à l\'intérieur de PremiumRenderGuard')
  }

  console.log('\nB. UI d\'erreur visible et accessible')
  {
    t(/function PremiumRenderError/.test(modal),
      'B : fonction PremiumRenderError (UI d\'erreur) présente')
    t(/role="alert"/.test(modal), 'B : le message d\'erreur a role="alert" (lecteurs d\'écran)')
    t(/aria-labelledby/.test(modal) && /aria-describedby/.test(modal),
      'B : libellé (aria-labelledby) + description (aria-describedby) associés')
  }

  console.log('\nC. Localisation FR / EN / ES du message d\'erreur')
  {
    t(/Une erreur est survenue dans le paywall premium\./.test(modal),
      'C : message FR présent')
    t(/An error occurred in the premium paywall\./.test(modal),
      'C : message EN présent')
    t(/Ha ocurrido un error en el muro de pago premium\./.test(modal),
      'C : message ES présent')
    t(/L'affichage du paywall a échoué\./.test(modal),
      'C : description FR présente')
    t(/The paywall failed to display\./.test(modal),
      'C : description EN présente')
    t(/La visualización del muro de pago ha fallado\./.test(modal),
      'C : description ES présente')
  }

  console.log('\nD. Récupération après échec, sans retry infini')
  {
    t(/Réessayer/.test(modal) && /Retry/.test(modal) && /Reintentar/.test(modal),
      'D : bouton « réessayer » présent (FR/EN/ES)')
    t(/Rafraîchir la page/.test(modal) && /Refresh page/.test(modal) && /Actualizar página/.test(modal),
      'D : bouton « rafraîchir la page » présent (FR/EN/ES)')
    t(/maxRetries=1/.test(modal) || /maxRetries \{1\}/.test(modal) || /maxRetries=1/.test(modal),
      'D : retry borné à 1 tentative (pas de retry infini)')
    t(/retries<maxRetries/.test(modal),
      'D : le bouton réessayer est conditionné à retries<maxRetries')
    t(/location\.reload\(\)/.test(modal),
      'D : récupération par rechargement de page quand le retry est épuisé')
  }

  console.log('\nE. Export inchangé (le lazy import de Sargasses_PROD continue de fonctionner)')
  {
    t(/export default PremiumModal/.test(modal), 'E : export default PremiumModal conservé')
    t(/export\s*\{\s*B2BModal\s*\}/.test(modal), 'E : export {B2BModal} conservé')
    t(/fallback\s*=\s*\{null\}/.test(modal),
      'E : fallback={null} interne présent dans PremiumModal.jsx (garde-fou interne)')
  }

  console.log(`\nPREMIUM_MODAL_FALLBACK_TESTS ${failures === 0 ? 'PASS' : 'FAIL'} (${checks - failures}/${checks} assertions)`)
  process.exit(failures ? 1 : 0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
