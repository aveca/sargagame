<?php
// Mollie config — DO NOT COMMIT REAL VALUES.
// Template for deployment: scripts/write-mollie-config.cjs reads
// MOLLIE_API_KEY + MOLLIE_WEBHOOK_SECRET from GitHub Secrets and
// generates the real mollie-config.php (gitignored, blocked from HTTP via .htaccess).
return [
    'api_key'       => 'live_REPLACE_ME',   // test_ | live_ — SECRET, server only, never shipped to the browser
    'webhook_secret' => 'whsec_REPLACE_ME', // HMAC secret for webhook signature verification (Mollie dashboard → Webhooks → Secret)
    'profile_id'    => 'pfl_t8KCk4Cm2C',    // PUBLIC — injected into mollie.js on the front (Components on-site)
    'resend_key'    => '',                  // welcome email (optionnel, réutilise la clé Resend ; vide = pas d'email)
    // 'appsscript_url' => 'https://script.google.com/macros/s/DEPLOYMENT_ID/exec',

    // Supabase — payment_grants persistence (BUG-2026-010 cross-device pass recovery
    // + BUG-2026-011 webhook mirror). URL = public (Project Ref), service_key = SECRET
    // service_role (bypass RLS). Lu par mollie.php:verify_subscription + mollie-lib.php
    // mol_supabase_mirror(). Sans service_key, mirror skip silently + verify_subscription
    // retourne lookup_failed (fallback Stripe préserve l'UX).
    'supabase_url'         => 'https://rswdmjtdzrucqzzukfmd.supabase.co',  // PUBLIC — Project Ref
    'supabase_service_key' => '',                                           // SECRET service_role — vide = désactivé

    // Abonnements récurrents : montants définis par mol_b2b_plans() (B2B) et
    // mol_b2c_plans() (B2C) dans mollie-lib.php, et NON par ce fichier.
    // mollie.php create_subscription lit ces maps : un plan absent est rejeté
    // ("Plan mensuel inconnu" côté B2B, "Plan B2C inconnu ou devise non vendue"
    // côté B2C).
    //   • B2B  : pro_monthly 79.00 EUR / mois · brief_monthly 29.00 EUR / mois.
    //   • B2C  : b2c_monthly 9.99 EUR / mois · 9.99 USD / mois (ajouté
    //            2026-11-30), reconduction explicite côté client ("résiliable à
    //            tout moment"), AUCUN essai gratuit. Livraison = payment_grants
    //            (type b2c_sub, clé subscription_id) pour 30 j + 2 j de grâce.
    // Il n'existe AUCUN abonnement B2C à 4,99 €/mois ni à 49 €/an : ces montants
    // (legacy workers/sg-payments B2C_SUB_PLANS) n'ont JAMAIS été vendables.
    // (Les valeurs 'monthly' => 4.99 / 'annual' => 49.00 qui figuraient ici étaient
    //  inertes et fantômes : aucun plan correspondant n'a jamais été vendable.)
    //
    // Passes one-time (SANS abonnement) — DOCUMENTATION SEULE.
    // Les clés et montants ci-dessous sont ceux que le serveur accepte ; la source
    // AUTORITATIVE reste public/api/mollie.php ($passPrices) + public/api/create-checkout.php
    // ($ALLOWED_CENTS). La parité est verrouillée par tests/unit/price-parity.test.cjs.
    //   • 'season' (et NON 'saison') : c'est la clé serveur (workers/sargagame DAYS_TABLE).
    //   • 'p7' a été RETIRé : plus aucun code serveur ne l'accepte (les paiements
    //     historiques de juillet 2026 l'utilisaient — ils ne sont plus rejouables).
    //   • OFFRE VALIDÉE 2026-11-09 (miroir EXACT du serveur de paiement live
    //     workers/sg-payments) : trip7 = 7,99 € · p30 = 14,99 € · season = 24,99 €.
    //     En USD : trip7 = $8.99 · p30 = $16.99 · season = $27.99.
    //   • La surcharge USD de haute saison (+15 %) a été SUPPRIMÉE le 2026-11-09 :
    //     le serveur facture le montant affiché (plus de divergence aff./débit).
    //   • 'sos' a été RETIRÉ le 2026-11-09 : le parcours de paiement SOS (1 €)
    //     n'est plus proposé au client et le serveur REFUSE sa création. La
    //     livraison des paiements `sos` DÉJÀ encaissés reste possible (webhook
    //     + backfill contrôlé) — encaisser sans livrer serait un trou de
    //     confiance. Ne pas réintroduire 'sos' ici.
    'passes' => [
        'trip7' => ['cents' => 799,  'days' => 7,   'label' => 'Pass 7 jours (séjour)'],
        'season'=> ['cents' => 2499, 'days' => 210, 'label' => 'Pass saison'],
        'p30'   => ['cents' => 1499, 'days' => 30,  'label' => 'Pass 30 jours'],
    ],
];
