#!/usr/bin/env node
'use strict'

/**
 * pay-error-retry-touch-targets.test.cjs - cible tactile des boutons de
 * récupération d'erreur du paywall (chemin commercial).
 *
 * CONTEXTE (SARG-TOUCH-RETRY-PAYERROR-20261210)
 * Sur erreur de paiement, la seule action de récupération offerte au
 * visiteur est « Réessayer le paiement sécurisé » (relance de la page).
 * Le même écran d'erreur expose « Réessayer » (borne 1 tentative) et
 * « Rafraîchir la page » dans PremiumRenderError. Ces boutons avaient
 * un padding vertical de 7 à 11px + fontSize 11.5-12.5 => 31-39px de
 * haut sur mobile, sous la convention 44px déjà appliquée ailleurs
 * dans PremiumModal.jsx (minHeight:44 à 7+ endroits) et sous la
 * recommandation tactile (WCAG 2.5.5, Apple HIG 44pt).
 *
 * CE TEST est un CONTRAT DE SOURCE : le repo n'a pas de runner DOM
 * unitaire. Il vérifie, bouton par bouton, que la cible tactile est
 * >= 44px (minHeight numérique), que l'action de récupération existe
 * toujours (onClick) et que le style visuel (padding/fontSize) n'a pas
 * été réécrit au passage.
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

/** Segment du dernier <button ouvert avant `label` (gère les => dans onClick). */
function buttonBefore(source, label) {
  const i = source.indexOf(label)
  if (i === -1) return null
  const j = source.lastIndexOf('<button', i)
  if (j === -1) return null
  return source.slice(j, i)
}

function minHeight(segment) {
  const m = /minHeight\s*:\s*(\d+)/.exec(segment || '')
  return m ? Number(m[1]) : 0
}

function checkButton(source, label, name, expectPadding) {
  const seg = buttonBefore(source, label)
  t(!!seg, name + ' : bouton trouvé')
  if (!seg) return
  t(/onClick=/.test(seg), name + ' : action de récupération conservée (onClick)')
  t(minHeight(seg) >= 44, name + ' : cible tactile >= 44px (minHeight=' + minHeight(seg) + ')')
  t(seg.includes('padding:"' + expectPadding + '"'),
    name + ' : style visuel inchangé (padding ' + expectPadding + ')')
}

function main() {
  const modal = read('src/PremiumModalBody.jsx')
  const payErrorModal = read('src/components/PayErrorModal.jsx')

  console.log('\nA. PremiumModal - erreur de paiement (action unique de récupération)')
  checkButton(modal, '"↻ Réessayer le paiement sécurisé"', 'A.retry-paiement', '11px 14px')

  console.log('\nB. PremiumModal - fallback de rendu (retry borné + refresh)')
  checkButton(modal, '"Réessayer","Retry"', 'B.retry-rendu', '9px 13px')
  checkButton(modal, '"Rafraîchir la page"', 'B.refresh-page', '7px 11px')

  console.log('\nC. PayErrorModal - composant présentationnel (même UI)')
  checkButton(payErrorModal, '"↻ Réessayer le paiement sécurisé"', 'C.retry-paiement', '11px 14px')

  console.log('\nD. Aucun bouton « Réessayer »/« Rafraîchir » du paywall sous 44px')
  {
    const all = [
      ['PremiumModal', modal],
      ['PayErrorModal', payErrorModal],
    ]
    let undersized = 0
    let seen = 0
    for (const [file, source] of all) {
      const re = /<button\b/g
      let m
      while ((m = re.exec(source))) {
        const j = m.index
        const i = source.indexOf('</button>', j)
        if (i === -1) continue
        const seg = source.slice(j, i)
        if (!/Réessayer|Rafraîchir/.test(seg)) continue
        seen++
        if (minHeight(seg) < 44) {
          undersized++
          console.error('    ' + file + ' : bouton sous 44px -> ' + seg.slice(0, 90))
        }
      }
    }
    t(seen >= 4, 'D : les 4 boutons de récupération sont bien scannés (vus=' + seen + ')')
    t(undersized === 0, 'D : aucun bouton de récupération sous 44px (' + undersized + ' fautif(s))')
  }

  console.log(`\nPAY_ERROR_RETRY_TOUCH_TESTS ${failures === 0 ? 'PASS' : 'FAIL'} (${checks - failures}/${checks} assertions)`)
  process.exit(failures ? 1 : 0)
}

main()
