<?php
/**
 * Mollie on-site checkout + subscriptions (B2B mensuel + annuel)
 * Config (secrets) dans mollie-config.php (gitignored) — template : mollie-config.example.php
 */

require_once __DIR__ . '/mollie-lib.php';
require_once __DIR__ . '/_ratelimit.php';
// BUG-2026-011 : $cfg must be assigned (require_once alone drops the return value).
// Use require (not require_once) so the anonymous return array is captured.
// Subsequent calls to require_once mollie-config.php elsewhere (e.g. mollie-lib.php:136
// uses plain require) will re-execute harmlessly and return the same array.
$cfg = require __DIR__ . '/mollie-config.php';
if (!is_array($cfg)) $cfg = [];  // garde-fou si mollie-config.php absent/corrompu

header('Content-Type: application/json; charset=utf-8');
// CORS whitelist — SYNC avec create-checkout.php / paypal.php
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowed = ['https://sargasses-martinique.com','https://sargasses-guadeloupe.com','https://sargassumpuntacana.com','https://sargassummiami.com','https://sargassumcancun.com'];
if (in_array($origin, $allowed, true)) header("Access-Control-Allow-Origin: $origin");
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); echo json_encode(['error'=>'POST only']); exit; }

$raw = file_get_contents('php://input');
$data = json_decode($raw, true) ?? [];

$action = $data['action'] ?? '';

// Rate limiting anti-abus (fail-open, même infra que create-checkout.php)
sg_rate_limit('mol_' . $action, 20);

try {
    $mollie = getMollieClient();

    if ($action === 'create_payment') {
        // One-off payment (B2C pass, B2B annual)
        $pass = $data['pass'] ?? null;
        $email = $data['email'] ?? '';
        $source = $data['source'] ?? 'unknown';
        $description = $pass ? "Sargasses Pass $pass" : 'Sargasses';
        $paymentMethod = $data['method'] ?? ($data['paymentMethod'] ?? null);
        $cardToken = $data['cardToken'] ?? null;

        // ── Construction du montant : le front envoie cents (int), pas amount ──
        $cents = $data['cents'] ?? null;
        $amountObj = $data['amount'] ?? null;
        if ($cents !== null) {
            // Frontend normal : {pass:"p30", cents:1499, ...}
            $cents = (int)$cents;
            if ($cents <= 0) throw new Exception('cents invalide');
            $currency = strtoupper($data['cur'] ?? 'EUR');
            if (!in_array($currency, ['EUR', 'USD'], true)) $currency = 'EUR';
            $amountVal = $cents / 100;
            $amount = ['value' => number_format($amountVal, 2, '.', ''), 'currency' => $currency];
        } elseif ($amountObj && isset($amountObj['value']) && isset($amountObj['currency'])) {
            // Legacy / Mollie API direct : {amount:{value:"14.99", currency:"EUR"}}
            $amount = $amountObj;
            $currency = $amount['currency'];
            $amountVal = (float)$amount['value'];
        } else {
            throw new Exception('cents ou amount {value,currency} requis');
        }

        // ── Validation prix côté serveur (anti-tampering) ─────────────────────
        // Allowlist complète : pass -> {EUR: montant, USD: montant|null}
        // USD null = montant variable par région → fallback plausibilité
        //
        // ⚠️ 2026-11-09 — Le pass `sos` (1 €, rapport 24 h) a été RETIRÉ du
        // parcours client : il n'est PLUS dans l'allowlist de CRÉATION. Un
        // `create_payment` avec pass=sos est donc refusé (« Prix invalide »).
        // Sa LIVRAISON (paiements déjà encaissés) reste gérée par le webhook et
        // par le backfill contrôlé — encaisser sans livrer serait un trou de
        // confiance. Tout pass inconnu est refusé (fail-closed).
        //
        // OFFRE VALIDÉE 2026-11-09 (miroir EXACT de workers/sg-payments, qui
        // est le serveur de paiement EN PRODUCTION) :
        //   trip7 = 7,99 € / $8.99 · p30 = 14,99 € / $16.99 · season = 24,99 € / $27.99
        $passPrices = [
            'p30'    => ['EUR' => 14.99, 'USD' => 16.99],
            'trip7'  => ['EUR' => 7.99,  'USD' => 8.99],
            'season' => ['EUR' => 24.99, 'USD' => 27.99],
        ];
        $priceValid = false;
        if ($pass && isset($passPrices[$pass])) {
            $expected = $passPrices[$pass][$currency] ?? null;
            if ($expected !== null) {
                $priceValid = (abs($amountVal - $expected) < 0.02);
            }
        }
        // ⚠️ P0 money path 2026-11-10 — un `pass` ABSENT ou INCONNU est
        // désormais REFUSÉ (fail-closed). AVANT, la branche « Subscription
        // (B2B monthly) » acceptait TOUT montant entre 0 € et 300 € : de
        // l'argent était encaissé sans aucun service livrable. Les abonnements
        // B2B passent par `create_subscription` (action dédiée, plan validé).
        if (!$priceValid) {
            error_log("[mollie.php] price tamper: pass=$pass amount=$amountVal currency=$currency");
            throw new Exception('Prix invalide');
        }

        // ── Email obligatoire ────────────────────────────────────────────────
        // Sans email, le grant durable ne peut être rattaché à personne :
        // argent payé sans accès livré (trou de confiance).
        $email = strtolower(trim((string)($data['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            error_log("[mollie.php] invalid email on create_payment");
            throw new Exception('Email invalide');
        }

        // ⚠️ 2026-11-09 — PLUS de surcharge USD de haute saison (+15 %).
        // Le worker live (sg-payments) facture le montant affiché : appliquer
        // un surcoût ici créerait une divergence affichage/débit (16,99 $ affiché
        // mais 19,54 $ débité). Le montant validé ci-dessus EST le montant débité.

        // ── Metadata : la CLASSIFICATION est écrite par le serveur ────────────
        // `offer_kind` détermine la classe de livraison côté webhook. Le client
        // ne peut plus l'usurper (ni `offer_kind`, ni `source`, ni `plan`, ni
        // `pass`, ni `email`) : AVANT, `source:"b2b_annual"` suffisait à
        // obtenir 365 JOURS d'accès Pro pour un pass B2C à 14,99 €.
        $reservedMeta = ['offer_kind', 'pass', 'plan', 'source', 'email', 'customerId', 'interval', 'return_ref', 'mode'];
        $rawMeta = $data['metadata'] ?? [];
        if (!is_array($rawMeta)) $rawMeta = [];
        $metadata = [];
        foreach ($rawMeta as $mk => $mv) {
            if (in_array($mk, $reservedMeta, true)) continue;
            $metadata[$mk] = $mv;
        }
        $metadata['source'] = substr((string)$source, 0, 40);
        $metadata['offer_kind'] = 'b2c_pass';
        $metadata['pass'] = $pass;
        $metadata['email'] = $email;
        $metadata['lang'] = $data['lang'] ?? 'fr';
        if (!empty($data['referredBy'])) $metadata['referredBy'] = $data['referredBy'];
        if (!empty($data['myReferralCode'])) $metadata['myReferralCode'] = $data['myReferralCode'];

        // ── Redirect 3DS : retour sur la page principale avec ?mollie_return=1 ──
        // On n'inclut pas le paymentId ici car il est généré par Mollie
        // (payment->id n'existe pas encore). Le handler utilise le sessionStorage
        // ou localStorage (sg_email) pour retrouver le contexte. Sur iOS Safari
        // où sessionStorage est effacé, le fallback email vérifie via sgVerifySub.
        //
        // ⚠️ P0 money path 2026-11-10 — `redirectUrl` / `webhookUrl` étaient
        // 100 % client : open redirect après paiement + exfiltration des
        // métadonnées vers un hôte arbitraire. Les deux URL sont désormais
        // construites par le serveur, sur un domaine de la flotte (#1406).
        //
        // RÉSOLUTION DU CONFLIT #1406 + #1411 :
        //   - on garde la construction SERVEUR de #1406 (le client ne peut plus
        //     imposer un hôte de redirection ni un webhook vers un tiers) ;
        //   - on garde la correction de chemin de #1411 : le dossier `public/`
        //     est la RACINE du site déployé, donc le webhook public est
        //     `/api/mollie-webhook.php` (et NON `/public/api/...`, qui
        //     répond 404 — vérifié en production le 2026-11-12).
        $scheme = 'https';
        $host = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
        $host = explode(':', $host)[0];
        $fleet = ['sargasses-martinique.com', 'sargasses-guadeloupe.com', 'sargassumpuntacana.com', 'sargassummiami.com', 'sargassumcancun.com', 'sargazotulum.com'];
        if (!in_array($host, $fleet, true)) $host = 'sargasses-martinique.com';
        $redirectUrl = "$scheme://$host/?mollie_return=1";
        $webhookUrl = "$scheme://$host/api/mollie-webhook.php";

        // ── Protection double checkout (idempotence 60s par email+pass) ───────
        if ($pass && $email) {
            $idemKey = 'mol_checkout_' . md5($email . '|' . $pass);
            $existing = get_transient($idemKey);
            if ($existing) {
                error_log("[mollie.php] double checkout blocked: email=$email pass=$pass");
                throw new Exception('Paiement déjà en cours. Attends 60 secondes.');
            }
            set_transient($idemKey, '1', 60);
        }

        $paymentData = [
            'amount' => $amount,
            'description' => $description,
            'redirectUrl' => $redirectUrl,
            'webhookUrl' => $webhookUrl,
            'metadata' => $metadata,
            'locale' => $data['locale'] ?? 'fr_FR',
        ];
        if (!empty($data['applePayPaymentToken'])) {
            $paymentData['applePayPaymentToken'] = $data['applePayPaymentToken'];
        }
        if (!empty($cardToken)) {
            $paymentData['cardToken'] = $cardToken;
        }
        if ($paymentMethod) {
            $paymentData['method'] = $paymentMethod;
        }

        $payment = $mollie->payments->create($paymentData);

        echo json_encode([
            'checkoutUrl' => $payment->getCheckoutUrl(),
            'paymentId' => $payment->id,
            // Montant EFFECTIVEMENT débité (après la surcharge USD de haute saison
            // appliquée plus haut). Champ ADDITIF : permet au front de vérifier
            // que le prix affiché = prix débité et de tracer un écart éventuel
            // (sg_price_mismatch) au lieu de le laisser invisible.
            'amount' => ['value' => $amount['value'], 'currency' => $amount['currency']],
        ]);
        exit;
    }

    if ($action === 'create_subscription') {
        // Hosted checkout for recurring subscriptions (B2B mensuel + B2C mensuel)
        $planKey = $data['plan'] ?? '';          // 'pro_monthly' | 'brief_monthly' | 'b2c_monthly'
        $hosted = $data['hosted'] ?? true;       // hosted checkout page (default true)
        // ⚠️ P0 2026-11-30 — B2C MENSUEL : même endpoint, catalogue distinct.
        // `b2c_monthly` résout ses montants dans mol_b2c_plans() (jamais dans
        // le corps client) et son retour va sur le SITE (/?mollie_return=1),
        // pas sur /pro/espace/. Le client ne choisit ni la classe de
        // livraison (`offer_kind`), ni le plan, ni la source.
        $isB2cSubscription = ($planKey === 'b2c_monthly');
        $subCurrency = 'EUR';
        if ($isB2cSubscription) {
            $rawCur = strtoupper(trim((string)($data['cur'] ?? $data['currency'] ?? 'EUR')));
            if ($rawCur !== 'EUR' && $rawCur !== 'USD') $rawCur = 'EUR';
            $subCurrency = $rawCur;
        }
        // RÉSOLUTION DU CONFLIT #1406 + #1411 : les URL de retour et de webhook
        // de l'abonnement sont construites par le SERVEUR plus bas (allowlist
        // flotte, anti open-redirect). On écarte donc la variante #1411 qui
        // laissait le client fournir `redirectUrl` / `webhookUrl`.
        $paymentMethod = $data['method'] ?? ($data['paymentMethod'] ?? null); // optional: 'applepay', 'googlepay', etc.
        // ⚠️ P0 money path 2026-11-10 — `offer_kind` est écrit par le serveur
        // (à partir du catalogue de plans) ; le client ne peut plus choisir la
        // classe de livraison d'un abonnement.
        $reservedMeta = ['offer_kind', 'pass', 'plan', 'source', 'email', 'customerId', 'interval', 'return_ref', 'mode'];
        $rawMeta = $data['metadata'] ?? [];
        if (!is_array($rawMeta)) $rawMeta = [];
        $metadata = [];
        foreach ($rawMeta as $mk => $mv) {
            if (in_array($mk, $reservedMeta, true)) continue;
            $metadata[$mk] = $mv;
        }
        $metadata['source']     = $isB2cSubscription ? 'b2c_monthly' : 'b2b_monthly';
        $metadata['offer_kind'] = $isB2cSubscription ? 'b2c_monthly' : 'b2b_monthly';
        $metadata['plan'] = $planKey;
        if ($isB2cSubscription) {
            $metadata['currency'] = $subCurrency;
            $metadata['mode'] = 'b2c_monthly';
        }
        // URL de retour et webhook : construits par le serveur (jamais client).
        $scheme = 'https';
        $host = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
        $host = explode(':', $host)[0];
        $fleet = ['sargasses-martinique.com', 'sargasses-guadeloupe.com', 'sargassumpuntacana.com', 'sargassummiami.com', 'sargassumcancun.com', 'sargazotulum.com'];
        if (!in_array($host, $fleet, true)) $host = 'sargasses-martinique.com';
        // B2C : retour SITE (le paywall, `?mollie_return=1`), JAMAIS /pro/espace/.
        $redirectUrl = $isB2cSubscription
            ? "$scheme://$host/?mollie_return=1"
            : "$scheme://$host/pro/espace/";
        // Chemin réel du webhook public : `/api/mollie-webhook.php`
        // (`public/` est la racine du site déployé — voir #1411).
        $webhookUrl = "$scheme://$host/api/mollie-webhook.php";

        if ($isB2cSubscription) {
            $plans = mol_b2c_plans();
            $planAmount = mol_b2c_plan_amount($planKey, $subCurrency);
            if ($planAmount === null) {
                throw new Exception("Plan B2C inconnu ou devise non vendue: $planKey/$subCurrency");
            }
            $plan = [
                'amount' => $planAmount,
                'currency' => $subCurrency,
                'interval' => mol_b2c_plan_interval($planKey),
                'description' => mol_b2c_plan_description($planKey, $subCurrency),
            ];
        } else {
            $plans = mol_b2b_plans();
            if (!isset($plans[$planKey])) {
                throw new Exception("Plan mensuel inconnu: $planKey. Disponibles: " . implode(', ', array_keys($plans)));
            }
            $plan = $plans[$planKey];
        }

        $customer = null;
        if (!empty($data['customerId'])) {
            $customer = $mollie->customers->get($data['customerId']);
        } elseif (!empty($data['email'])) {
            // Try to get existing customer by email (filter client-side since Mollie API doesn't support email filter)
            $customers = $mollie->customers->page(['limit' => 50]);
            foreach ($customers as $c) {
                if (($c->email ?? '') === $data['email']) { $customer = $c; break; }
            }
            if (!$customer) {
                $customer = $mollie->customers->create([
                    'email' => $data['email'],
                    'name' => $data['name'] ?? '',
                    'metadata' => ['source' => $isB2cSubscription ? 'b2c_monthly_signup' : 'b2b_monthly_signup'],
                ]);
            }
        } else {
            throw new Exception('customerId ou email requis pour create_subscription');
        }

        $subscriptionData = [
            'amount' => ['value' => number_format($plan['amount'], 2, '.', ''), 'currency' => $plan['currency']],
            'description' => $plan['description'],
            'webhookUrl' => $webhookUrl,
            'metadata' => $metadata,
            'mandateId' => $data['mandateId'] ?? null,
            'interval' => $plan['interval'] ?? '1 month',
        ];
        // Note: redirectUrl not supported for customer subscriptions endpoint

        if ($paymentMethod) {
            $subscriptionData['method'] = $paymentMethod;
        }

        $subscription = $mollie->customer_subscriptions->create($customer->id, $subscriptionData);

        $response = [
            'subscriptionId' => $subscription->id,
            'customerId' => $customer->id,
            'status' => $subscription->status,
            'plan' => $planKey,
            'currency' => $plan['currency'],
            'amount' => ['value' => number_format($plan['amount'], 2, '.', ''), 'currency' => $plan['currency']],
        ];

        if ($hosted && isset($subscription->_links->checkout)) {
            $response['checkoutUrl'] = $subscription->_links->checkout->href;
        }

        echo json_encode($response);
        exit;
    }

    if ($action === 'get_customer') {
        // Retrieve customer by email or ID
        $email = $data['email'] ?? null;
        $customerId = $data['customerId'] ?? null;

        if ($customerId) {
            $customer = $mollie->customers->get($customerId);
            echo json_encode(['customer' => $customer]);
            exit;
        }

        if ($email) {
            $customers = $mollie->customers->page(['email' => $email, 'limit' => 1]);
            foreach ($customers as $c) {
                echo json_encode(['customer' => $c]);
                exit;
            }
            echo json_encode(['customer' => null]);
            exit;
        }

        throw new Exception('email ou customerId requis');
    }

    if ($action === 'get_mandate') {
        $customerId = $data['customerId'] ?? null;
        $mandateId = $data['mandateId'] ?? null;

        if (!$customerId || !$mandateId) {
            throw new Exception('customerId et mandateId requis');
        }

        $mandate = $mollie->customer_mandates->get($customerId, $mandateId);
        echo json_encode(['mandate' => $mandate]);
        exit;
    }

    if ($action === 'payment_status') {
        $paymentId = trim((string)($data['paymentId'] ?? ''));
        if (!$paymentId) throw new Exception('paymentId requis');
        // Format d'identifiant Mollie : évite d'utiliser l'endpoint comme
        // oracle de son existence pour un identifiant arbitraire.
        if (!preg_match('/^tr_[A-Za-z0-9]+$/', $paymentId)) throw new Exception('paymentId invalide');
        $payment = $mollie->payments->get($paymentId);
        $status = $payment->status ?? 'unknown';
        // Terminal statuses (canceled, expired, failed) indicate final failure
        $terminal = in_array($status, ['canceled', 'expired', 'failed'], true);
        // Seul "paid" = payé. "pending" = en attente (virement, 3DS non terminé).
        // "settled" = payé + viré (plus tardif, couvert par paid).
        $paid = in_array($status, ['paid', 'settled'], true);
        $out = ['paid' => $paid, 'status' => $status, 'paymentId' => $paymentId, 'terminal' => $terminal];

        // ── Confirmation serveur + attribution des droits (P0 2026-11-09) ─────
        // La redirection navigateur ne vaut RIEN : l'état ci-dessus est relu
        // auprès de l'API Mollie. Le droit n'est délivré que si le montant, la
        // devise et le propriétaire correspondent, et l'écriture est
        // idempotente (RPC sg_upsert_payment_grant) → un rejeu ne double pas.
        // C'est la même règle que le Worker sg-payments (cohérence des anciens
        // callbacks) : le webhook seul ne doit pas être le point unique de
        // délivrance, sinon un webhook perdu = argent encaissé sans accès.
        if ($paid) {
            $rawMeta = $payment->metadata ?? [];
            if (is_object($rawMeta)) $rawMeta = (array)$rawMeta;
            if (!is_array($rawMeta)) $rawMeta = [];
            $pass = (string)($rawMeta['pass'] ?? '');
            $email = (string)($rawMeta['email'] ?? '');
            $requestedEmail = strtolower(trim((string)($data['email'] ?? '')));
            if ($requestedEmail !== '' && $email !== '' && strtolower(trim($email)) !== $requestedEmail) {
                // Le paiement appartient à une autre adresse : on ne délivre rien.
                http_response_code(403);
                echo json_encode(['error' => 'payment_owner_mismatch', 'paid' => false, 'status' => $status]);
                exit;
            }
            $check = mol_validate_pass_amount($payment);
            $aliases = mol_legacy_pass_aliases();
            $canonical = $aliases[$pass] ?? $pass;
            if ($check['ok'] && $canonical !== '' && in_array($canonical, ['p30', 'trip7', 'season', 'sos'], true)) {
                $grant = mol_b2c_pass_grant($paymentId, $canonical, $email, $rawMeta);
                $out['granted'] = !empty($grant['granted']);
                $out['pass'] = $canonical;
                if (!empty($grant['expires_at'])) $out['passEnd'] = ((int)$grant['expires_at']) * 1000;
                if (empty($grant['mirror_ok'])) $out['grantPending'] = true;
            } else {
                $out['granted'] = false;
                $out['reason'] = $check['ok'] ? 'no_eligible_pass' : ($check['error'] ?? 'invalid');
            }
        }
        echo json_encode($out);
        exit;
    }

    if ($action === 'verify_subscription') {
        // BUG-2026-010 : déblocage cross-device des passes Mollie one-time.
        // Source de vérité = Supabase payment_grants (mirror posé par le webhook).
        // Le front (sgVerifySub) appelle mollie.php + create-checkout.php en parallèle ;
        // sans ce handler, un pass Mollie one-time payé sur un appareil ne pouvait pas
        // être restauré sur un nouvel appareil via ?premium_email=… (path canoniaque).
        // Shape de retour aligné sur Stripe/PayPal : {active, kind, passEnd, status}
        // ou {active:false, reason}. Ne lève jamais (préserve fallback Stripe côté front).
        $email = trim($data['email'] ?? '');
        if (!$email || !strpos($email, '@')) {
            http_response_code(400);
            echo json_encode(['error' => 'Missing email']);
            exit;
        }
        // Same fallback as mollie-lib.php webhook mirror.
// Supabase URL is public; service key remains secret.
        $supabaseUrl = ($cfg['supabase_url'] ?? '') ?: getenv('SUPABASE_URL') ?: 'https://rswdmjtdzrucqzzukfmd.supabase.co';
        $serviceKey  = ($cfg['supabase_service_key'] ?? '') ?: getenv('SUPABASE_SERVICE_KEY') ?: '';
        if (!$supabaseUrl || !$serviceKey) {
            // Supabase non configuré — échec propre, fallback Stripe côté front.
            error_log('[mollie.php] verify_subscription: SUPABASE_URL/SERVICE_KEY absents');
            echo json_encode(['active' => false, 'reason' => 'lookup_failed']);
            exit;
        }
        // Deux formes d'accès B2C Mollie, interrogées dans l'ordre :
        //   1. type=b2c_pass → pass one-time (durée fixe, kind 'pass')
        //   2. type=b2c_sub  → abonnement mensuel récurrent (kind 'sub')
        // Le front traite kind='pass' via passEnd (temps limité) et tout autre
        // kind comme accès RÉCURRENT (sg_premium="1"), cf. ?premium_email=.
        $fetchGrants = static function (array $qs) use ($supabaseUrl, $serviceKey): array {
            $url = rtrim($supabaseUrl, '/') . '/rest/v1/payment_grants?' . http_build_query($qs);
            $ch = curl_init();
            curl_setopt_array($ch, [
                CURLOPT_URL            => $url,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_HTTPHEADER     => [
                    'apikey: ' . $serviceKey,
                    'Authorization: Bearer ' . $serviceKey,
                    'Accept: application/json',
                ],
                CURLOPT_TIMEOUT        => 10,
            ]);
            $resp = curl_exec($ch);
            $err  = curl_errno($ch);
            $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            if ($err || $code >= 400) {
                error_log("[mollie.php] verify_subscription: Supabase err=$err code=$code");
                echo json_encode(['active' => false, 'reason' => 'lookup_failed']);
                exit;
            }
            $rows = json_decode((string)$resp, true);
            return is_array($rows) ? $rows : [];
        };
        // Select le grant le plus récent pour cet email, type=b2c_pass, non expiré.
        // select=pass,expires_at,payment_id — ne remonte pas PII inutile (customer_id).
        $rows = $fetchGrants([
            'select' => 'pass,expires_at,payment_id',
            'type'   => 'eq.b2c_pass',
            'email'  => 'eq.' . $email,
            'expires_at' => 'gt.now()',
            'order'  => 'expires_at.desc',
            'limit'  => '1',
        ]);
        if (empty($rows)) {
            // 2) Pas de pass actif → abonnement mensuel récurrent (b2c_sub).
            $rows = $fetchGrants([
                'select' => 'plan,expires_at,subscription_id,currency',
                'type'   => 'eq.b2c_sub',
                'email'  => 'eq.' . $email,
                'expires_at' => 'gt.now()',
                'order'  => 'expires_at.desc',
                'limit'  => '1',
            ]);
            if (!empty($rows)) {
                $subRow = $rows[0];
                $subIso = $subRow['expires_at'] ?? null;
                $subEnd = $subIso ? strtotime($subIso) : false;
                if ($subEnd !== false && $subEnd > time()) {
                    echo json_encode([
                        'active'        => true,
                        'kind'          => 'sub',
                        'plan'          => $subRow['plan'] ?? 'b2c_monthly',
                        'currency'      => $subRow['currency'] ?? null,
                        'subscriptionId' => $subRow['subscription_id'] ?? null,
                        // passEnd n'est PAS renvoyé : un abonnement n'est pas
                        // time-boxé côté front (accès récurrent, pas une date
                        // de fin à poser en localStorage).
                        'status'  => 'paid',
                    ]);
                    exit;
                }
            }
            echo json_encode(['active' => false, 'reason' => 'no_pass_grant']);
            exit;
        }
        $row = $rows[0];
        $expiresAtIso = $row['expires_at'] ?? null;
        if (!$expiresAtIso) {
            echo json_encode(['active' => false, 'reason' => 'no_pass_grant']);
            exit;
        }
        $passEnd = strtotime($expiresAtIso);
        if ($passEnd === false || $passEnd <= time()) {
            // Double-garde : Supabase a déjà filtré expires_at>now() mais on revérifie
            // au cas où l'horloge PHP soit skewée.
            echo json_encode(['active' => false, 'reason' => 'no_pass_grant']);
            exit;
        }
        // passEnd en ms (epoch) — aligné sur le format lu par le front
        // (sg_premium_pass_end = Date.now()+days*86400000).
        echo json_encode([
            'active'  => true,
            'kind'    => 'pass',
            'pass'    => $row['pass'] ?? null,
            'passEnd' => $passEnd * 1000,
            'status'  => 'paid',
        ]);
        exit;
    }

    if ($action === 'claim_referral_credit') {
        // 🔒 Verrouillé 2026-07-31 : aucun ledger referrals en place (TASK-P0-002).
        // Crédite 0 jour tant que le ledger réel n'est pas implémenté.
        // Format réponse préservé pour compatibilité front (days=0 → toast ignoré).
        $code = $data['code'] ?? '';
        if (!preg_match('/^REF-[A-Z0-9]{6}$/', $code)) {
            throw new Exception('Code de parrainage invalide');
        }

        $days = 0;

        echo json_encode(['days' => $days, 'code' => $code, 'enabled' => false]);
        exit;
    }

    if ($action === 'applepay_session') {
        $validationUrl = $data['validationUrl'] ?? '';
        if (!$validationUrl) throw new Exception('validationUrl requis');
        // Mollie exige que validationURL provienne d'Apple (apple.com domain).
        // Whitelist stricte pour éviter qu'un client forge une URL et fasse valider
        // un domaine arbitraire par Mollie via notre backend (anti-abus).
        if (!preg_match('#^https://(apple|cdn-apple|guzzoni).*\.apple\.com/#i', $validationUrl)) {
            error_log("[mollie.php] applepay_session rejected validationUrl=$validationUrl");
            throw new Exception('validationUrl doit provenir d\'apple.com');
        }
        $domain = $data['domain'] ?? ($_SERVER['HTTP_HOST'] ?? '');
        $session = $mollie->applePay->sessions->create([
            'validationUrl' => $validationUrl,
            'domain' => $domain,
        ]);
        echo json_encode($session);
        exit;
    }

    http_response_code(400);
    echo json_encode(['error' => "Action inconnue: $action"]);
} catch (Throwable $e) {
    $msg = $e->getMessage();
    // Un refus de PRIX ou un identifiant de paiement mal formé est une erreur
    // CLIENT (400), pas une panne serveur (500) : un 500 ferait croire à un
    // incident et déclencherait des reprises. Même sémantique que
    // workers/sargagame (400 « Prix invalide ») et workers/sg-payments.
    http_response_code(($msg === 'Prix invalide' || $msg === 'paymentId invalide') ? 400 : 500);
    error_log('[mollie.php] ' . $msg);
    echo json_encode(['error' => $msg]);
}
