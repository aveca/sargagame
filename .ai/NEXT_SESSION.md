# Suivi de mission — CA sargagame

Dernière mise à jour : 2026-12-17 (fin de session)

## Livré et vérifié EN LIGNE

**PR #1925 mergée dans `main`, déployée sur les 6 domaines** (SHA `8ee11d7b1`,
CI 5/5 verte, `cloudflare-production` success).

Le **retour de paiement muet** est réparé. Trois défauts prouvés sur le seul et
même chemin, tous corrigés :

| # | Défaut | Preuve | Correctif |
|---|--------|--------|-----------|
| 1 | message d'échec collé SANS CLÉ ni encodage à la fin de l'URL | `&status=canceledPaiement annulé` | l'URL ne porte plus que le CODE (`canceled\|expired\|failed\|unconfirmed`) |
| 2 | `_t()` appelé avec une signature inversée → texte EN dans une UI FR | grep du call site | libellé localisé produit par l'UI qui connaît la langue réelle |
| 3 | contrat mort : le commentaire affirmait que PremiumModal lisait `sg_payment_retry` | grep = 0 occurrence de `retry` dans PremiumModal.jsx | `retryCtx` en state, transmis à PremiumModal, bannière localisée FR/EN/ES |

Le client qui revient d'un paiement annulé / expiré / échoué / non confirmé voit
maintenant l'explication, avec la phrase honnête **« rien n'a été débité »** dans
les 4 cas. Son email est pré-rempli (depuis notre propre pending Mollie, jamais
depuis une source cliente non vérifiée).

Aucun prix touché, aucune garantie commerciale ajoutée (garantie = HumanGate,
volontairement PAS faite). Rollback : `?payretry=0`.

**Vérification live** (`verify-retry-live.mjs`, 39 chunks lus par domaine) :
6/6 marqueurs présents sur MQ, GP, RivieraMaya, Florida, PuntaCana, Tulum.

## Preuves d'exécution (pas d'affirmation à vide)

- Tests unitaires : **258/258** fichiers OK
- E2E : **15/15** — paywall-bypass-regression 11/11 (dont (c) étendu + (e) annulé +
  (f) rollback, nouveaux), mollie-payment-proof 2/2, paywall-e2e 2/2
- Mesure ajoutée : `sg_payment_retry_view`, synchronisé sur les **3 moitiés** du
  verrou anti-fabrication (SG_FUNNEL_EVENTS, FUNNEL_KEYS, allowlist du test
  paywall-stale-answer). C'est la mesure du correctif : combien de relances
  affichées, par statut et par pass.

## Défauts préexistants isolés (PAS des régressions de ce travail)

Prouvé par `git stash` (code vierge) puis reconstruction — les deux échouent
aussi SANS mes changements :

1. `funnel-payment` « carte → fiche » : le clic sur `.sg-maplabel` n'ouvre pas
   `.lc-detail/.sheet` en viewport mobile. Hors du périmètre paywall.
2. `mollie-payment-proof` : son `BASE` par défaut est `localhost:4175` alors que
   le serveur de test sert 4173 → 2/2 verts dès qu'on pose `PREVIEW_URL`.

## Ce qui reste ouvert (ordre convenu)

1. **Le premier vrai paiement.** Aucune conversion réussie n'existe dans tout
   l'historique analytique. Tant qu'il n'y en a pas une, le correctif ci-dessus
   n'est qu'une hypothèse de conversion. À confirmer : Mollie → webhook signature
   vérifiée → clé générée → email délivré → ligne D1 `completed, delivered=1`.
2. Relance email (1 envoi) pour `sg_checkout_abandoned` via le Resend déjà câblé.
3. Alertes sur `sg_payment_failed` / `sg_pay_onsite_error`
   (`src/lib/use-pay-gateway.js` lignes 141 / 279).
4. Câbler `/offres` (worker) + `/buy` (bot-wow) dans les homes/nav publics.
5. Soumettre les sitemaps GSC, ajouter `sargazotulum.com`.
6. `user-journey-audit.cjs` (#1846 tulum / #1866 cancun) encore rouge — dernière
   inconnue de l'ancien correctif #1, probablement contrat d'audit / fraîcheur.

## Rappels d'environnement (gains de temps)

- `dist` est gitignored → rebuild libre pour tester.
- Playwright : mettre `PREVIEW_URL=http://localhost:4173`, et préférer
  `--workers=2`. À 8 workers, des subsets différents échouent au hasard
  (contention, pas des défauts produit).
- PowerShell : pas de `head`/`&&`/`||`, utiliser `;`. node sur stderr renvoie
  exit 1 même quand les tests PASSENT — lire la ligne OK/PASS.
- `wrangler d1 execute --command` n'analyse pas le SQL multi-parenthèses sous
  Windows : `d1-query.mjs` en lecture, `--file` en écriture.
- `git stash pop` prend le stash le PLUS RÉCENT : quand on en empile plusieurs,
  vérifier `git stash list` après, sinon on récupère le mauvais.