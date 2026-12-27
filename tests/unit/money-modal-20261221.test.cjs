// tests/unit/money-modal-20261221.test.cjs - front argent 2026-12-21
// Frictions prouvees (390 px, baseline modal->CTA 0,54 %) :
// 1. les 3 durees non visibles d'un coup -> panneau 92vh, espacements
//    resserres, CTA secondaires courts (prix conserve, aria inchangee) ;
// 2. ancre hero "des 7,99 EUR" vs CTA visible 14,99 EUR (30 j recommande)
//    -> l'ancre nomme sa duree "(7 j)" en FR/EN/ES, aucun prix change ;
// 3. recap redondant a l'etape paiement -> masque par defaut (?payrecap=1),
//    note honnetete "prevision en pause" decouplee et toujours affichee.
// Aucun prix/offre/checkout/mecanisme Mollie touche.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (rel) => fs.readFileSync(path.join(__dirname, rel), 'utf8');
const modal = read('../../src/PremiumModalBody.jsx');
const storefront = read('../../src/PassStorefront.jsx');
const hero = read('../../src/HomeHeroV2.jsx');
let n = 0;
const check = (cond, msg) => { n++; assert.ok(cond, msg); };

// 1. Modale compacte 390 px
check(modal.includes('maxHeight:"92vh"'), 'panneau 92vh : 3 durees visibles');
check(!modal.includes('maxHeight:"85vh"'), 'ancien plafond 85vh retire');
check(storefront.includes('flexDirection: "column", gap: 7'), 'espacement passes resserre');
check(storefront.includes('`Débloquer — ${price} →`'), 'CTA secondaire court FR, prix derive conserve');
check(storefront.includes('`Unlock — ${price} →`'), 'CTA secondaire court EN');
check(storefront.includes('`Débloquer ${days} jours — ${price} →`'), 'CTA recommande nomme duree + prix (inchange)');
check(storefront.includes('aria-label={aria}'), 'aria-label distinct par pass conserve');

// 2. Ancre hero alignee sur sa duree, prix inchanges
for (const s of ['dès 7,99 € (7 j)', 'from $8.99 (7 d)', 'desde $8.99 (7 d)'])
  check(hero.includes(s), `ancre hero datee par duree : ${s}`);
check(hero.includes('prices: "7,99 € (7 j) · 14,99 € (30 j) · 24,99 € (saison)"'),
  'grille prix hero inchangee');
check(!/dès 7,99 €"/.test(hero), 'plus d ancre 7,99 sans duree');

// 3. Recap paiement masque par defaut, honnetete preservee
check(/const PAY_VALUE_RECAP=\(\(\)=>\{try\{return \/\[\?&\]payrecap=1/.test(modal),
  'recap OFF par defaut, ?payrecap=1 reaffiche');
const pausedIdx = modal.indexOf('data-testid="pay-forecast-paused"');
const pausedStart = modal.lastIndexOf('{!PAY_CAPTURE_ONLY', pausedIdx);
check(pausedIdx > 0 && pausedStart > 0 && !modal.slice(pausedStart, pausedIdx).includes('PAY_VALUE_RECAP'),
  'note prevision en pause toujours affichee (decouplee)');

// 4. Mecanisme intact : onBuy -> payStep, aucun montant en dur ajoute
check(storefront.includes('passCtxRef.current = { pass: key, cents: base, eff, days, cur }'),
  'onBuy inchange (passCtxRef derive de pricing.js)');
check(modal.includes('setPayStep(true)'), 'transition checkout inchangee');

console.log(`MONEY_MODAL_20261221 PASS (${n} assertions)`);
