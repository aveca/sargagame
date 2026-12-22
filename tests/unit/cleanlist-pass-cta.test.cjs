// Garde Front 5 conversion (2026-12-21) : CTA bénéfice pass sur CleanList.
// Baseline : surface « plages propres » sans aucun CTA pass = 0 ouverture
// modale source clean_list par construction ; modal→CTA global 0,54 %
// (953 sessions/24 h, 134 ouvertures, ~1 CTA, 0 checkout). KPI J+7 :
// sg_premium_modal_open source=clean_list > 0 et modal→CTA vs 0,54 %.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const cl = fs.readFileSync(path.join(root, 'src/CleanList.jsx'), 'utf8');
const prod = fs.readFileSync(path.join(root, 'src/Sargasses_PROD.jsx'), 'utf8');

// Bénéfice concret déjà audité (prévision 7 j + alerte bascule), FR/EN/ES,
// prix d'appel passé par le parent — jamais un prix inventé dans CleanList.
assert.match(cl, /Prévision 7 jours \+ alerte si ta plage bascule — dès "\+PRICE/);
assert.match(cl, /7-day forecast \+ alert if your beach flips — from "\+PRICE/);
assert.match(cl, /Pronóstico 7 días \+ alerta si tu playa cambia — desde "\+PRICE/);
assert.match(cl, /var PRICE=opts\.priceLabel/);
// Câblage parent : source mesurable + devise réelle PAY_CUR + pas de CTA
// pour un détenteur de pass.
assert.match(prod, /onPremium=\{src=>openPremium\(src\|\|"clean_list"\)\} isPremium=\{isPremium\}/);
assert.match(prod, /priceLabel=\{PAY_CUR==="usd"\?"\$8\.99":"7,99 €"\}/);
assert.match(cl, /if\(planb&&H\.onPremium&&!HAS_PASS\)/);
assert.match(cl, /track\("sg_clean_list_pass_cta",\{count:CLEAN\.length\}\);H\.onPremium\("clean_list"\)/);
// Cible tactile pleine largeur sous le rail, réutilisée entre renders.
assert.match(cl, /\.pb-pass\{[^}]*width:100%;min-height:52px/);
assert.match(cl, /passBtn\.id="clPass"/);
assert.match(cl, /planb\.appendChild\(passBtn\)/);
// Honnêteté : aucune promesse nouvelle (ni direct, ni verdict garanti).
assert.doesNotMatch(cl, /en direct|garanti|650\+/);
console.log('cleanlist-pass-cta OK');
