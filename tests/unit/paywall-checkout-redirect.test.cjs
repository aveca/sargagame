// tests/unit/paywall-checkout-redirect.test.cjs - regression 2026-12-09
// Defaut MESURE en live sur sargasses-martinique.com : le serveur Mollie
// repondait 200 {checkoutUrl, orderId, amount, pass, days} (sans paymentId) et
// le client jetait « Paiement impossible. Reessaie. » AVANT la redirection :
// la caisse etait inatteignable. Contrat : une checkoutUrl est une reponse
// valide, et le navigateur est redirige vers elle.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../src/PremiumModalBody.jsx'), 'utf8');
let n = 0;
const check = (cond, msg) => { n++; assert.ok(cond, msg); };

// 1. La branche create_payment Mollie ne rejette plus une reponse sans paymentId
//    quand une checkoutUrl est presente.
const redirectIdx = src.indexOf('if(d.checkoutUrl)');
const beforeRedirect = src.slice(Math.max(0, redirectIdx - 4000), redirectIdx);
check(redirectIdx > 0, 'branche de redirection localisee');
check(/!d\.paymentId&&!d\.subscriptionId&&!d\.checkoutUrl/.test(beforeRedirect),
  'la validite de la reponse inclut checkoutUrl');
check(!/if\(!r\.ok\|\|d\.error\|\|\(!d\.paymentId&&!d\.subscriptionId\)\)\{/.test(beforeRedirect),
  'l ancienne condition sans checkoutUrl a disparu de la branche Mollie');

// 2. La redirection vers la caisse existe et utilise la checkoutUrl serveur.
check(/if\(d\.checkoutUrl\)\{/.test(src), 'branche de redirection presente');
check(/window\.location\.href=d\.checkoutUrl/.test(src), 'redirection vers d.checkoutUrl');

// 3. Aucun prix ni montant ecrit en dur dans ce chemin : la redirection ne
//    fabrique rien, elle suit le serveur.
check(!/checkoutUrl\s*=\s*["']https?:/.test(src), 'aucune checkoutUrl inventee cote client');

console.log(`PAYWALL_CHECKOUT_REDIRECT_TESTS PASS (${n} assertions)`);
