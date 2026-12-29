#!/usr/bin/env node
'use strict'

/**
 * offres-premium-tunnel-confiance-20261228.test.cjs
 *
 * Suite du P0 choix perdu (#2189 : href ?pass= whitelist + présélection).
 * Défauts restants mesurés sur le tunnel offres → premium → checkout :
 *   1. offre dupliquée : /offres/ répétait la grille par un grand CTA
 *      générique qui perdait le choix ;
 *   2. email avant aperçu : /premium/ ne montrait aucune observation
 *      datée avant le champ email ;
 *   3. aucun récap du pass choisi au-dessus de l'email ;
 *   4. logos/moyens de paiement absents sur /offres/ et /premium/ ;
 *   5. prix USD lisible « $8 .99 » (casse typographique possible) ;
 *   6. tuiles prévision gatées floutées : un vert flou se lisait
 *      « propre » sans rien prouver.
 * Aucun prix, aucun mécanisme checkout modifié.
 */

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..', '..')
const { buildOffersPage } = require(path.join(ROOT, 'scripts/lib/offers-page.cjs'))
const { buildPage } = require(path.join(ROOT, 'scripts/lib/premium-page.cjs'))
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const ISO = '2026-12-28T12:00:00Z'

const REGIONS = [
  { id: 'mq', name: 'Martinique', domain: 'sargasses-martinique.com', currency: 'EUR', primaryLang: 'fr' },
  { id: 'florida', name: 'Miami', domain: 'sargassummiami.com', currency: 'USD', primaryLang: 'en' },
  { id: 'tulum', name: 'Tulum', domain: 'sargazotulum.com', currency: 'USD', primaryLang: 'es' },
]

for (const region of REGIONS) {
  const offres = buildOffersPage(region, ISO)
  const premium = buildPage(region, { trackRecord: null, iso: ISO })

  // 1. Hrefs verrouillés + pas d'offre dupliquée.
  for (const pass of ['trip7', 'p30', 'season']) {
    assert.ok(offres.includes(`href="/premium/?pass=${pass}"`),
      `${region.id} : carte ${pass} transmet son choix`)
  }
  assert.ok(!/Voir les 3 passes|See all 3 passes|Ver los 3 pases/.test(offres),
    `${region.id} : plus de CTA générique dupliquant la grille`)
  assert.ok(!/\/api\/mollie-pay\?pass=(trip7|p30|season)/.test(offres),
    `${region.id} : aucune caisse directe B2C`)

  // 2. Aperçu daté AVANT l'email sur /premium/.
  const obsAt = premium.indexOf('datetime="2026-12-28T12:00:00Z"')
  const emailAt = premium.indexOf('id="email"')
  assert.ok(obsAt !== -1, `${region.id} : observation datée affichée sur /premium/`)
  assert.ok(emailAt !== -1 && obsAt < emailAt,
    `${region.id} : aperçu daté avant le champ email`)

  // 3. Récap du pass choisi, au-dessus de l'email, mis à jour à la sélection.
  const recapAt = premium.indexOf('id="passRecap"')
  assert.ok(recapAt !== -1 && recapAt < emailAt,
    `${region.id} : récap pass choisi avant l'email`)
  assert.ok(premium.includes('recapLabel') && premium.includes('recap.textContent = recapLabel(_o)'),
    `${region.id} : récap suit la sélection (présélection incluse)`)

  // 4. Moyens de paiement honnêtes (profil Mollie = carte : VISA/MC/CB,
  //    jamais Apple/Google Pay promis sans preuve d'activation).
  for (const [label, html] of [['offres', offres], ['premium', premium]]) {
    for (const m of ['VISA', 'Mastercard', 'CB']) {
      assert.ok(html.includes(`>${m}<`), `${region.id} /${label}/ : moyen ${m} affiché`)
    }
    assert.ok(!/>Apple Pay<|>Google Pay</.test(html),
      `${region.id} /${label}/ : aucun wallet promis sans preuve`)
  }

  // 5. Prix insécable, jamais « $8 .99 ».
  assert.ok(!/\$8 \.99|8 \.99/.test(offres + premium),
    `${region.id} : aucun prix cassé « $8 .99 »`)
  assert.ok(/white-space:nowrap/.test(premium) && /white-space:nowrap/.test(offres),
    `${region.id} : prix en nowrap (offres + premium)`)
}

// Récap serveur par défaut = pass mis en avant (30 jours), prix aligné.
const mq = buildPage(REGIONS[0], { trackRecord: null, iso: ISO })
assert.ok(mq.includes('Pass choisi : 30 jours — 14,99 €'),
  'mq : récap initial 30 jours / 14,99 € (le JS le réaligne sur ?pass=)')
const miami = buildPage(REGIONS[1], { trackRecord: null, iso: ISO })
assert.ok(miami.includes('Selected pass: 30 days — $16.99'),
  'miami : récap initial 30 days / $16.99')

// Copies statiques checked-in alignées (même tunnel, pas de perte de choix).
const pubOffres = read('public/offres/index.html')
for (const pass of ['trip7', 'p30', 'season']) {
  assert.ok(pubOffres.includes(`href="/premium/?pass=${pass}`),
    `public/offres : href ?pass=${pass}`)
}
const pubPremium = read('public/premium/index.html')
assert.ok(pubPremium.includes('id="passRecap"'), 'public/premium : récap présent')
assert.ok(pubPremium.includes("['trip7','p30','season'].indexOf(_passParam)"),
  'public/premium : présélection whitelist ?pass=')
assert.ok(!/carte en direct/.test(pubPremium),
  'public/premium : plus de promesse « en direct »')

// 6. Tuiles gatées : plus aucun blur de statut, tuile verrouillée neutre.
for (const file of ['src/BeachSheet.jsx', 'src/Sargasses_PROD.jsx']) {
  const src = read(file)
  assert.ok(!src.includes('blur(3px)'), `${file} : plus de tuile statut floutée`)
  assert.ok(src.includes('Jour verrouillé — pass'),
    `${file} : tuile verrouillée étiquetée`)
}

console.log('OK : tunnel offres→premium sans doublon, aperçu daté avant email, récap aligné')
console.log('OK : moyens de paiement honnêtes, prix insécable, tuiles gatées neutres lisibles')

// ── P0 confiance (2026-12-28 soir) ──────────────────────────────────────────
// Punta Cana : vente avec donnée datée visible avant email (pas de vente
// sur donnée retardée sans date), récap USD aligné.
const pc = buildPage(
  { id: 'puntacana', name: 'Punta Cana', domain: 'sargassumpuntacana.com', currency: 'USD', primaryLang: 'en' },
  { trackRecord: null, iso: ISO }
)
assert.ok(pc.indexOf('datetime="2026-12-28T12:00:00Z"') < pc.indexOf('id="email"'),
  'puntacana : date observation avant email')
assert.ok(pc.includes('Selected pass: 30 days — $16.99'), 'puntacana : récap USD aligné')
// Séquence confiance puis douleur : preuve (registre) avant le formulaire.
assert.ok(mq.indexOf('class="proof"') !== -1 && mq.indexOf('class="proof"') < mq.indexOf('id="payForm"'),
  'premium : preuve datée avant email/paiement')
// Preuve sociale fantôme : gate fraîcheur 7 jours + libellé leads email.
const vite = read('vite.config.js')
assert.ok(vite.includes('_ageDays <= 7'), 'vite : preuve sociale périmée (>7 j) non affichée')
for (const f of ['src/PremiumModal.jsx', 'src/Sargasses_PROD.jsx', 'src/PassOffer.jsx']) {
  const src = read(f)
  assert.ok(!src.includes('qui suivent leurs plages') && !src.includes('people track their beaches'),
    `${f} : plus de leads email présentés comme suiveurs`)
  assert.ok(src.includes('inscrits aux alertes par email'),
    `${f} : libellé honnête inscrits email`)
}
// Offres EN/ES : lien Offers présent dans le footer régions USD/ES.
const prod = read('src/Sargasses_PROD.jsx')
assert.ok(prod.includes('<a href="/offres/" style={ls}>{_t(lang,"Offres","Offers","Ofertas")}</a>'),
  'footer EN/ES : lien Offers/Ofertas présent')
console.log('OK : Punta Cana daté avant vente, preuve avant douleur, preuve sociale non fantôme, Offers EN/ES')
