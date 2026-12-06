<?php
// Stripe config — DO NOT COMMIT REAL VALUES.
// Copy to stripe-config.php and fill in live keys. The real file is gitignored
// and blocked from HTTP via public/api/.htaccess (`Require all denied`).
// Deploy manually via FTP to both martinique-ftp/api/ and guadeloupe-ftp/api/.
return [
    'sk'         => 'sk_live_REPLACE_ME',
    'resend_key' => 're_REPLACE_ME',
    // Signing secret du webhook Stripe (dashboard → Developers → Webhooks →
    // endpoint /api/stripe-webhook.php). Si un stripe-config.php est DEJA
    // deploye, ajouter simplement cette ligne dedans :
    'webhook_secret' => 'whsec_REPLACE_ME',
    // Optionnel (tests/staging) : override de l'URL Apps Script du forward
    // webhook. Defaut = deployment canonique (voir stripe-webhook.php).
    // 'appsscript_url' => 'https://script.google.com/macros/s/DEPLOYMENT_ID/exec',
    'prices' => [
        'monthly' => 'price_REPLACE_ME',
        'annual'  => 'price_REPLACE_ME',
        'season'  => 'price_REPLACE_ME',
    ],
    // Parrainage (MQ/GP) : id du coupon Stripe applique au FILLEUL (1er mois
    // offert). A creer dans le dashboard : percent_off:100, duration:once, EUR.
    // Le PARRAIN est credite via customer balance (-499c), pas de coupon.
    'referral_coupon' => 'REFERRAL_FIRST_MONTH',
    // ── Checkout redirect directe (action:checkout) ──────────────────────────
    // sg_checkout_enabled=true active la création de Stripe Checkout Sessions
    // en mode subscription avec redirect immédiat vers buy.stripe.com.
    // DÉSACTIVÉ PAR DÉFAUT (vide/absent) → l'endpoint renvoie 403.
    // MODE TEST UNIQUEMENT : utiliser sk_test_* + whsec de test dans ce fichier
    // (local, gitignore). Aucune clé LIVE ne doit être utilisée pour activer ce
    // flag sans autorisation explicite du fondateur.
    // 'sg_checkout_enabled' => true,
];
