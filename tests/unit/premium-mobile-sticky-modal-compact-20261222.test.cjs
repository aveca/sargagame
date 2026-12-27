#!/usr/bin/env node
'use strict'

/**
 * premium-mobile-sticky-modal-compact-20261222.test.cjs
 *
 * DÉFAUTS PROUVÉS LIVE 2026-12-22 (revue interface, mobile 390×844) :
 *   1. /premium/ : le sticky « Payer 14,99 € — accès 30 jours » est visible
 *      dès l'arrivée, AVANT les cartes (1er bouton pass y=867, pli 844),
 *      alors que le hero annonce « dès 7,99 € » — effet appât.
 *   2. Modale : le CTA Saison (210 j) est coupé/sous le pli (Miami
 *      y=804-852 ; MQ hors 1er écran) — les 3 passes ne tiennent pas
 *      sans scroll.
 *   3. Modale (étape paiement) : le lien CGV/Terms mesure 17 px (< 44).
 *
 * CONTRAT (présentation mobile seulement, aucun prix/checkout/Mollie) :
 * barre de paiement masquée jusqu'à ce que les cartes soient vues (puis
 * révélée définitivement, fail-open sans IntersectionObserver), modale
 * compactée ≤ 767 px (badge sur une ligne, espacements resserrés, texte
 * ≥ 14 px, CTA ≥ 44 px), lien CGV ≥ 44 px.
 * Baseline KPI : modal→CTA 0,54 % ; lecture J+7 le 2026-12-29.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { buildPage } = require('../../scripts/lib/premium-page.cjs')

const ROOT = path.resolve(__dirname, '..', '..')
const loadRegion = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'regions', id + '.json'), 'utf8'))

for (const id of ['mq', 'florida', 'tulum']) {
  const region = loadRegion(id)
  const premium = buildPage(region, { trackRecord: null })
  // 1. Sticky masqué avant les cartes, révélé quand elles sont vues.
  assert.match(premium, /#payForm\.paybar-wait\{transform:translateY\(calc\(100% \+ 24px\)\);visibility:hidden\}/,
    id + ' : sticky hors écran avant les cartes (mobile)')
  assert.match(premium, /form\.classList\.add\('paybar-wait'\)/, id + ' : classe posée par le script')
  assert.match(premium, /IntersectionObserver/, id + ' : révélation à la vue des cartes')
  assert.match(premium, /io\.observe\(host\)/, id + ' : observation de #offers')
  assert.match(premium, /rootMargin: '0px 0px -300px 0px'/, id + ' : révélation seulement cartes au-dessus de la barre')
  assert.match(premium, /r\.top < window\.innerHeight - 300/, id + ' : seuil cartes vues (pas le haut de section)')
  assert.match(premium, /if \(!form \|\| !window\.matchMedia/, id + ' : desktop inchangé')
  assert.match(premium, /if \(!\('IntersectionObserver' in window\)\) return;/,
    id + ' : fail-open sans IntersectionObserver (caisse jamais inatteignable)')
  // Prix et libellé Payer inchangés (présélection 30 j conservée).
  assert.ok(/14[.,]99|16\.99/.test(premium), id + ' : prix 30 j inchangé')
}

const modal = fs.readFileSync(path.join(ROOT, 'src', 'PassStorefront.jsx'), 'utf8')
const modalBody = fs.readFileSync(path.join(ROOT, 'src', 'PremiumModalBody.jsx'), 'utf8')
// 2. Modale compactée mobile : les 3 CTA dans le 1er écran 390×844.
assert.match(modal, /@media \(max-width:767px\)\{[\s\S]*?\.sg-modal-panel\{padding:12px 16px 14px!important\}/,
  'modale : panneau resserré mobile')
assert.match(modal, /\.sg-pass-badge\{white-space:nowrap/, 'modale : badge recommandation sur une ligne')
assert.match(modal, /\.sg-pass-featured\{padding:9px 11px 10px!important\}/, 'modale : carte mise en avant compacte')
assert.match(modal, /\.sg-pass-secondary\{padding:7px 10px!important\}/, 'modale : cartes secondaires compactes')
assert.match(modal, /\.sg-pass-cta\{padding:11px 12px!important;font-size:15px!important\}/, 'modale : CTA compact')
assert.ok(modal.includes('className="sg-pass-cta"'), 'modale : CTA porte la classe compacte')
assert.ok(modal.includes('minHeight: 44'), 'modale : cibles CTA >= 44 px conservées')
// 3. CGV >= 44 px.
assert.match(modalBody, /_legalHref\("terms",lang\)[\s\S]{0,220}?minHeight:44/,
  'modale : lien CGV/Terms >= 44 px')

console.log('premium-mobile-sticky-modal-compact-20261222: OK')
