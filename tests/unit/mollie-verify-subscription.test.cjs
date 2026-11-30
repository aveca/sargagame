// tests/unit/mollie-verify-subscription.test.cjs — BUG-2026-010
// Test source-level non-régression pour le handler verify_subscription de mollie.php.
// Pas de runtime PHP (PHP non exécuté en CI) — on audite le source en string.
// Lancement : node tests/unit/mollie-verify-subscription.test.cjs
//
// 2026-11-30 — ABONNEMENT B2C MENSUEL (b2c_monthly) : le handler interroge
// désormais DEUX formes d'accès B2C, dans l'ordre :
//   1. type=b2c_pass → pass one-time        → { active, kind:'pass', passEnd }
//   2. type=b2c_sub  → abonnement récurrent → { active, kind:'sub', plan, subscriptionId }
// Contrat verrouillé avec src/PremiumModal.jsx (doSubscribe) et
// src/Sargasses_PROD.jsx (?mollie_return=1 + ?premium_email=) : tout kind ≠
// 'pass' est traité comme un accès RÉCURRENT (sg_premium="1"), sans passEnd.

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const SRC = path.join(__dirname, '..', '..', 'public', 'api', 'mollie.php');
const src = fs.readFileSync(SRC, 'utf8');

let passed = 0;
function check(name, cond) {
  assert.ok(cond, name);
  passed++;
  console.log('  ✓ ' + name);
}

console.log('BUG-2026-010 — mollie.php verify_subscription handler audit\n');

// 1. Présence du handler
check('handler verify_subscription présent', /if\s*\(\s*\$action\s*===\s*['"]verify_subscription['"]\s*\)/.test(src));

// 2. Validation email (non-vide + présence @)
//    Pattern réel : if (!$email || !strpos($email, '@'))
check("email validé (non-vide + @)", /if\s*\(\s*!\s*\$email\s*\|\|\s*!\s*strpos\(\s*\$email\s*,\s*['"]@['"]\s*\)\s*\)/.test(src));

// 3. Utilise SUPABASE_URL getenv + fallback hardcodé
check('utilise SUPABASE_URL getenv', /getenv\(['"]SUPABASE_URL['"]\)/.test(src));
check('fallback SUPABASE_URL hardcodé', /getenv\(['"]SUPABASE_URL['"]\)\s*\?:\s*['"]https:\/\/rswdmjtdzrucqzzukfmd\.supabase\.co['"]/.test(src));
check('utilise SUPABASE_SERVICE_KEY getenv', /getenv\(['"]SUPABASE_SERVICE_KEY['"]\)/.test(src));

// 4. Requête sur payment_grants filtrée type=b2c_pass + expires_at>now()
//    (chaîne LITTÉRALE 'type' => 'eq.b2c_pass' : contrat du test d'origine,
//     le refactor en closure $fetchGrants() ne doit pas la casser)
check('filtre type=eq.b2c_pass', /['"]type['"]\s*=>\s*['"]eq\.b2c_pass['"]/.test(src));
check('filtre expires_at=gt.now()', /['"]expires_at['"]\s*=>\s*['"]gt\.now\(\)['"]/.test(src));
check('sélect colonnes pass,expires_at,payment_id', /select.*pass.*expires_at.*payment_id/.test(src));

// 4-bis. ABONNEMENT B2C MENSUEL : deuxième interrogation type=b2c_sub, lancée
//        UNIQUEMENT quand aucun pass one-time actif ne ressort (empty($rows)).
check('b2c_sub interrogé dans le cas empty($rows)', src.indexOf("if (empty($rows))") > -1);
check('filtre type=eq.b2c_sub', /['"]type['"]\s*=>\s*['"]eq\.b2c_sub['"]/.test(src));
check('sélect colonnes plan,expires_at,subscription_id,currency', /select.*plan.*expires_at.*subscription_id.*currency/.test(src));
check('b2c_sub interrogé APRÈS b2c_pass', src.indexOf("'eq.b2c_sub'") > src.indexOf("'eq.b2c_pass'"));
check('b2c_sub + b2c_pass partagent la closure de lecture (auth service_key unique)', /\$fetchGrants\s*=\s*static function/.test(src));

// 5. Shape de retour positif
check('retour actif: active=true + kind=pass', /['"]active['"]\s*=>\s*true,?\s*\n\s*['"]kind['"]\s*=>\s*['"]pass['"]/.test(src));
check('retour passEnd en ms (* 1000)', /\*\s*1000/.test(src));

// 5-bis. Shape de retour abonnement récurrent : active + kind='sub'.
//        PAS de passEnd — sinon le front poserait une date de fin à un accès
//        qui se renouvelle (et couperait l'abonnement en avance).
const subBlock = src.match(/echo json_encode\(\[\s*['"]active['"]\s*=>\s*true,\s*['"]kind['"]\s*=>\s*['"]sub['"][\s\S]*?\]\);/);
check("retour actif: active=true + kind='sub'", !!subBlock);
check("kind='sub' ne renvoie PAS la clé passEnd (accès récurrent)", !!subBlock && !/['"]passEnd['"]/.test(subBlock[0]));
check("kind='sub' porte plan + subscriptionId", !!subBlock && /['"]plan['"]/.test(subBlock[0]) && /['"]subscriptionId['"]/.test(subBlock[0]));

// 6. Shape de retour négatif (inchangée : ni pass actif ni abonnement actif)
check('retour inactif: reason=no_pass_grant', /['"]reason['"]\s*=>\s*['"]no_pass_grant['"]/.test(src));

// 7. Failure Supabase retourne lookup_failed (ne lève pas)
check('échec Supabase -> reason=lookup_failed', /['"]reason['"]\s*=>\s*['"]lookup_failed['"]/.test(src));
check("échec Supabase -> exit; (pas exit(1))", /['"]lookup_failed['"]\s*\]\s*\)\s*;\s*\n\s*exit;/.test(src));

// 8. Pas de fail-open : `active => true` n'existe QUE dans les 2 blocs de
//    réponse VALIDÉE du handler verify_subscription (pass + sub), jamais
//    ailleurs dans le fichier (autre handler, ou commentaire).
const handlerStart = src.indexOf("=== 'verify_subscription'");
const handlerEnd = src.indexOf("=== 'claim_referral_credit'");
const handler = handlerStart >= 0 && handlerEnd > handlerStart ? src.slice(handlerStart, handlerEnd) : '';
const allActive = (src.match(/['"]active['"]\s*=>\s*true/g) || []).length;
const inHandler = (handler.match(/['"]active['"]\s*=>\s*true/g) || []).length;
check('unique occurrence hors handler de active => true (pas de fail-open ailleurs)', allActive === inHandler);
check('deux occurrences dans le handler (pass + sub), chacune adossée à une row', inHandler === 2);

// 9. Sécurité headers
check('Authorization Bearer service_key', /Authorization:\s*Bearer\s*['"]?\s*\.\s*\$serviceKey/.test(src));
check('apikey header service_key', /apikey:\s*['"]?\s*\.\s*\$serviceKey/.test(src));

// 10. Ne casse pas les autres handlers existants
check('handler create_payment toujours présent', /action\s*===\s*['"]create_payment['"]/.test(src));
check('handler create_subscription toujours présent', /action\s*===\s*['"]create_subscription['"]/.test(src));
check('handler get_customer toujours présent', /action\s*===\s*['"]get_customer['"]/.test(src));
check('handler get_mandate toujours présent', /action\s*===\s*['"]get_mandate['"]/.test(src));
check('handler payment_status toujours présent', /action\s*===\s*['"]payment_status['"]/.test(src));
check('handler claim_referral_credit toujours présent', /action\s*===\s*['"]claim_referral_credit['"]/.test(src));
check('handler applepay_session toujours présent', /action\s*===\s*['"]applepay_session['"]/.test(src));

// 11. Pas de modification des autres fichiers du money path (audit local)
check('handler positionné AVANT claim_referral_credit', src.indexOf("=== 'verify_subscription'") < src.indexOf("=== 'claim_referral_credit'"));
check('handler positionné APRÈS payment_status', src.indexOf("=== 'payment_status'") < src.indexOf("=== 'verify_subscription'"));

// 12. Rate limiting hérité (sg_rate_limit('mol_' . $action, 20) couvre verify_subscription)
check('rate limiting global mol_* présent', /sg_rate_limit\(['"]mol_['"]\s*\.\s*\$action/.test(src));

// 13. Non-régression PII : le select b2c_sub reste volontairement minimal
//     (plan/expires_at/subscription_id/currency) — pas d'email, pas de customer_id.
const subSelect = src.match(/['"]select['"]\s*=>\s*['"]([^'"]*)['"],\s*\n\s*['"]type['"]\s*=>\s*['"]eq\.b2c_sub['"]/);
check('select b2c_sub minimal (ni email ni customer_id)', !!subSelect && !/email|customer_id/.test(subSelect[1]));

console.log(`\n✅ ${passed} asserts passés — handler verify_subscription conforme.`);
console.log('   BUG-2026-010 : déblocage cross-device pass Mollie one-time validé au niveau source.');
console.log('   2026-11-30 : abonnement B2C mensuel (b2c_sub) validé au niveau source (kind=sub, sans passEnd).');