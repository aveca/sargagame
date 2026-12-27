// tests/unit/paywall-payment-promise-honesty.test.cjs - SARG-PAYWALL-PAYMENT-PROMISE-HONESTY-20261213-01
// Defaut MESURE en live (2026-12-13, cle restreinte) : le profil Mollie n'active QUE
// `creditcard` (GET /v2/methods), mais le paywall affichait les badges VISA/Mastercard/
// Apple Pay/Google Pay et des boutons wallet selon la seule capacite du device ; il
// affichait aussi « Rembourse sous 48h » alors que /remboursement dit l'inverse et que
// la garantie a ete retiree le 2026-06-29.
// Contrat : flag PAY_PROMISE_HONEST (defaut ON, rollback ?pwhonest=0 = affichage
// precedent exact) qui n'affiche que des promesses vraies. UI seulement : aucun prix,
// montant, moyen de paiement serveur, endpoint, webhook, grant, secret ni locale du
// Worker n'est touche.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../src/PremiumModalBody.jsx'), 'utf8');
let n = 0;
const check = (cond, msg) => { n++; assert.ok(cond, msg); };

// 1. Flag + rollback : defaut ON, seul ?pwhonest=0 desactive.
const flagIdx = src.indexOf('const PAY_PROMISE_HONEST=');
check(flagIdx > 0, 'flag PAY_PROMISE_HONEST defini');
const flagBlock = src.slice(flagIdx, flagIdx + 200);
check(/\[\?&\]pwhonest=0/.test(flagBlock), 'rollback ?pwhonest=0 lu depuis la query');
check(/return !\/\[\?&\]pwhonest=0/.test(flagBlock), 'defaut ON : seul pwhonest=0 desactive');

// 2. Wallets masques tant que Mollie ne les a pas reellement actives.
check(/const MOLLIE_WALLETS_ENABLED=false/.test(src),
  'wallets Mollie declares non actives (preuve GET /v2/methods = creditcard only)');
const walletIdx = src.indexOf('const w=wallet||{apple:false,google:false}');
check(walletIdx > 0, 'bloc wallets localise');
const walletBlock = src.slice(walletIdx, walletIdx + 900);
check(/if\(PAY_PROMISE_HONEST&&!MOLLIE_WALLETS_ENABLED\)return null/.test(walletBlock),
  'boutons wallet gates par le flag ET par l activation Mollie reelle');

// 3. Badges : moyens reels seulement ; Apple/Google Pay jamais inconditionnels.
check(/PAY_PROMISE_HONEST\?\["VISA","Mastercard","CB"\]/.test(src),
  'badges honnetes VISA/Mastercard/CB quand le flag est ON');
check(/:\s*\["VISA","Mastercard","Apple Pay","Google Pay"\]/.test(src),
  'anciens badges conserves pour le rollback exact');
const badgesIdx = src.indexOf('PAY_PROMISE_HONEST?["VISA","Mastercard","CB"]');
const badgesLineStart = src.lastIndexOf('\n', badgesIdx);
const badgesLineEnd = src.indexOf('\n', badgesIdx);
const badgesLine = src.slice(badgesLineStart, badgesLineEnd);
check(/PAY_PROMISE_HONEST\?/.test(badgesLine) && /\.map\(/.test(badgesLine),
  'Apple/Google Pay ne sont rendus que dans la branche de rollback');

// 4. « Rembourse sous 48h » seulement si le flag est OFF.
const refundIdx = src.indexOf('Pas satisfait ? Remboursé sous 48h');
check(refundIdx > 0, 'texte 48h localise');
const beforeRefund = src.slice(Math.max(0, refundIdx - 1200), refundIdx);
check(/!PAY_PROMISE_HONEST&&\(/.test(beforeRefund),
  '48h rendu uniquement si !PAY_PROMISE_HONEST');

// 5. Recapitulatif honnete juste avant Payer, lu depuis passCtxRef (aucun prix en dur).
const recapStart = src.indexOf('PAY_PROMISE_HONEST&&passCtxRef.current&&(');
check(recapStart > 0, 'recap honnete present');
const recapEnd = src.indexOf('</div>', recapStart);
const recapBlock = src.slice(recapStart, recapEnd);
check(/passCtxRef\.current\.days/.test(recapBlock), 'recap : jours lus depuis passCtxRef');
check(/fmtPassPrice\(passCtxRef\.current\.cents,passCtxRef\.current\.cur/.test(recapBlock),
  'recap : prix via fmtPassPrice (source de verite)');
check(/paiement unique · sans abonnement/.test(recapBlock), 'recap : paiement unique · sans abonnement');
check(!/\d+[.,]\d{2}\s*[€$]/.test(recapBlock), 'recap : aucun prix en dur');
const payBtnIdx = src.indexOf('<button onClick={()=>doSubscribe()}');
check(payBtnIdx > recapStart, 'recap place avant le bouton Payer');
check(payBtnIdx - recapEnd < 200, 'recap juste avant le bouton Payer');

// 6. Le flag gate bien les 4 surfaces (wallet, badges, 48h, recap).
check((src.match(/PAY_PROMISE_HONEST/g) || []).length >= 5,
  'flag applique aux 4 surfaces honnetes');

console.log(`PAYWALL_PAYMENT_PROMISE_HONESTY_TESTS PASS (${n} assertions)`);
