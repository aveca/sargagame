// tests/unit/mollie-checkout-routing.test.cjs - P0 money path
// La caisse Sargagame est MOLLIE (MOLLIE_MIGRATION.md). Le compte Stripe est
// bloque depuis le 24/06 et partage avec BOT-WOW : AUCUN checkout Sargagame ne
// doit produire une URL buy.stripe.com. Ce verrou echoue si un handler de
// checkout du worker sg-payments renvoie un Payment Link Stripe.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../workers/sg-payments/index.js'), 'utf8');
let n = 0;
const check = (cond, msg) => { n++; assert.ok(cond, msg); };

function block(startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  if (a < 0) return '';
  const b = src.indexOf(endMarker, a + startMarker.length);
  return b > a ? src.slice(a, b) : '';
}

const createPayment = block('if (action === "create_payment")', 'if (action === "create_subscription")');
const createSub = block('if (action === "create_subscription")', 'if (action === "payment_status")');
check(createPayment.length > 0, 'bloc create_payment localise');
check(createSub.length > 0, 'bloc create_subscription localise');

for (const [name, blk] of [['create_payment', createPayment], ['create_subscription', createSub]]) {
  check(!/stripeLinkCheckout/.test(blk), `${name} : ne renvoie plus de Payment Link Stripe`);
  check(!/buy\.stripe\.com/.test(blk), `${name} : aucune URL buy.stripe.com`);
  check(/mollieReq\("POST", "v2\/payments"/.test(blk), `${name} : cree un paiement Mollie`);
  check(/_links/.test(blk) && /checkout/.test(blk), `${name} : renvoie la checkoutUrl Mollie`);
  check(/provider: "mollie"/.test(blk), `${name} : provider mollie declare`);
}

// Le webhook Mollie existant doit pouvoir activer le Premium : il lit email/pass/plan
// dans metadata et appelle fulfillPaidPayment sur un paiement paye.
check(/metadata\?\.email/.test(src) && /metadata\?\.pass/.test(src), 'webhook Mollie lit metadata.email/pass');
check(/fulfillPaidPayment\(env, payment/.test(src), 'webhook Mollie appelle fulfillPaidPayment');

console.log(`MOLLIE_CHECKOUT_ROUTING_TESTS PASS (${n} assertions)`);
