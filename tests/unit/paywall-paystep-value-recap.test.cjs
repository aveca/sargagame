// tests/unit/paywall-paystep-value-recap.test.cjs - SARG-CONV-CHECKOUT-20261215-01
// Contexte : etape de paiement Mollie = 0 champ, mais aussi 0 rappel de ce que le
// pass DEBLOQUE (le contenu du paywall est derriere l'overlay). Mesure Playwright
// 390x844 (aucun paiement) : seuls duree + prix etaient repetes.
// Contrat 2026-12-21 : flag PAY_VALUE_RECAP (defaut OFF, recap redondant
// masque ; ?payrecap=1 le reaffiche) qui affiche un rappel des promesses AUDITEES
// (TASK-P1-014) + la duree REELLE du pass. UI seulement : aucun prix, montant,
// moyen de paiement, endpoint, webhook, grant, secret ni logique de paiement
// touche. Aucune dependance ajoutee.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../src/PremiumModalBody.jsx'), 'utf8');
let n = 0;
const check = (cond, msg) => { n++; assert.ok(cond, msg); };

// 1. Flag : defaut OFF (recap redondant), seul ?payrecap=1 reaffiche.
const flagIdx = src.indexOf('const PAY_VALUE_RECAP=');
check(flagIdx > 0, 'flag PAY_VALUE_RECAP defini');
const flagBlock = src.slice(flagIdx, flagIdx + 200);
check(/\[\?&\]payrecap=1/.test(flagBlock), '?payrecap=1 lu depuis la query');
check(/return \/\[\?&\]payrecap=1/.test(flagBlock), 'defaut OFF : seul payrecap=1 reaffiche');
check(/catch\(_\)\{return false\}/.test(flagBlock), 'defaut OFF meme si query illisible');
// 1b. Note honnetete "prevision en pause" DECOUPLEE du flag : toujours affichee.
const pausedIdx = src.indexOf('data-testid="pay-forecast-paused"');
check(pausedIdx > 0, 'note pay-forecast-paused presente');
const pausedStart = src.lastIndexOf('{!PAY_CAPTURE_ONLY', pausedIdx);
check(pausedStart > 0 && !src.slice(pausedStart, pausedIdx).includes('PAY_VALUE_RECAP'),
  'note pause non gatee par PAY_VALUE_RECAP (honnetete datee preservee)');

// 2. Bloc present, garde par le flag ET par le chemin Mollie non-capture.
const recapIdx = src.indexOf('data-testid="pay-unlock-recap"');
check(recapIdx > 0, 'bloc pay-unlock-recap present');
const blockStart = src.lastIndexOf('{PAY_VALUE_RECAP&&', recapIdx);
check(blockStart > 0, 'bloc garde par PAY_VALUE_RECAP');
const blockEnd = src.indexOf('{/* SARG-PAYWALL-PAYMENT-PROMISE-HONESTY', blockStart);
const block = src.slice(blockStart, blockEnd);
check(/!PAY_CAPTURE_ONLY/.test(block), 'bloc absent du chemin capture (offre gratuite)');
check(/PAY_PROVIDER==="mollie"/.test(block), 'bloc limite au chemin Mollie');

// 3. Promesses auditrees uniquement + duree reelle, rien d'invente.
check(/Prévision 7 jours, plage par plage/.test(block), 'promesse auditee : prevision 7 jours');
check(/Alerte si ta plage bascule/.test(block), 'promesse auditee : alerte si la plage bascule');
check(/passCtxRef\.current\.days/.test(block), 'duree lue depuis passCtxRef (source de verite)');
check(!/\d+[.,]\d{2}\s*[€$]/.test(block), 'aucun prix en dur');
check(!/sans pub|historique|rembours|garantie/i.test(block), 'aucune promesse non auditee reintroduite');
check(!/<input|<select|<textarea/.test(block), 'aucun champ ajoute');
check(!/onClick|onChange|fetch\(|create_payment/.test(block), 'aucune action ni logique de paiement');

// 4. Place avant le bouton Payer, dans l'overlay de paiement, et le recap
//    honnete existant reste juste avant le bouton (non-regression honnetete).
const overlayIdx = src.indexOf('position:"fixed",inset:0,zIndex:1300');
check(overlayIdx > 0 && recapIdx > overlayIdx, 'bloc dans l overlay de paiement');
const payBtnIdx = src.indexOf('<button onClick={()=>doSubscribe()}');
check(payBtnIdx > recapIdx, 'bloc place avant le bouton Payer');
const honestIdx = src.indexOf('PAY_PROMISE_HONEST&&passCtxRef.current&&(');
check(honestIdx > recapIdx && honestIdx < payBtnIdx, 'recap honnete conserve entre le bloc et Payer');

console.log(`PAYWALL_PAYSTEP_VALUE_RECAP_TESTS PASS (${n} assertions)`);
