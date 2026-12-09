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

// 4. Unite monetaire : jamais de facteur 100.
check(createPayment.includes('value: Number(offer.amount).toFixed(2)'), 'create_payment : montant en euros formate');
check(!createPayment.includes('offer.amount / 100'), 'create_payment : aucun /100 sur un montant deja en euros');
check(createSub.includes('value: Number(plan.amount).toFixed(2)'), 'create_subscription : B2B_PLANS en euros');
check(!createSub.includes('plan.amount) / 100'), 'create_subscription : aucun /100 (0,79 EUR impossible)');

// 5. Contrat de retour : reference serveur associee au paiement en KV, URL avec ref.
check(createPayment.includes('const returnRef = crypto.randomUUID()'), 'create_payment : reference de retour cote serveur');
check(createPayment.includes('redirectUrl: `https://${host}/api/mollie-return?ref=${returnRef}`'), 'create_payment : URL de retour porte ref');
check(createPayment.includes('mol_return_${returnRef}') && createPayment.includes('expirationTtl'), 'create_payment : KV mol_return_<ref> ecrit avec expiration');
check(src.includes('kv(env).get(`mol_return_${ref}`)'), 'le handler de retour relit la reference depuis KV');

console.log(`MOLLIE_CHECKOUT_ROUTING_TESTS PASS (${n} assertions)`);
