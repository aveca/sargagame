# Décision B2C et livraison « Pass » — 2026-11-27

> Document de mission. **Aucun paiement réel, aucun remboursement, aucun déploiement**
> n'a été effectué. Tout ce qui est décrit ici est en **mode test** vérifié
> localement, sur branche dédiée, jamais sur `main`.

## 1. Décision commerciale (tranchée par l'utilisateur)

- **Orientation B2C Stripe** sur les sites Sargasses (visiteurs / voyageurs), en
  complément de l'existant.
- **L'offre d'entrée à 49 € n'est pas conservée.** Le 49 € reste un
  **« Diagnostic approfondi » distinct**, activable **uniquement quand le livrable
  PDF sera opérationnel** (condition non remplie à ce jour).
- **Nouvelle grille proposée** (non validée par des ventes — hypothèses commerciales) :

  | Offre | Prix TTC | Durée | Nature |
  |---|---|---|---|
  | Pass Voyageur | 14,90 € | 7 jours | achat ponctuel |
  | Pass Séjour | 19,90 € | 30 jours | achat ponctuel |
  | Diagnostic approfondi | 49,00 € | livrable PDF | **gelé** tant que le PDF n'est pas opérationnel |

- **Aucun abonnement, aucun renouvellement** : achat ponctuel, expiration
  automatique (bornes J+7 / J+30 vérifiées à la seconde près dans les tests).

## 2. Parcours validé par l'utilisateur

Google → page plage → limitation Premium visible → page commerciale (`/pass/`)
→ CTA « Débloquer mes prévisions » → Stripe (mode test) → webhook → activation →
retour à la plage consultée.

**Décision de parcours : paiement AVANT email.** Aucun formulaire email sur la
landing : c'est le checkout qui collecte l'email (source unique, pas de doublon ni
d'email invalide stocké).

## 3. Mesure prioritaire

**Revenu net encaissé par visiteur qualifié** (conversion et remboursements en
métriques complémentaires, pas en KPI principal).

## 4. Stripe à côté de Mollie, pas à la place

- Le premium B2C en production passe aujourd'hui par **Mollie**
  (`/premium/` → `/api/mollie.php`) : **à préserver**, rien ne le perturbe.
- Stripe **s'ajoute** (worker `sg-payments`, `grantB2C` fail-closed) **sans basculer
  `PAY_PROVIDER`** (défaut `mollie` dans `src/Sargasses_PROD.jsx`).
- L'arbitrage Mollie vs Stripe pour les nouveaux Pass **reste ouvert** : c'est une
  décision utilisateur, rien n'a été basculé.

## 5. Livraison technique (branche `feat/cro-responsive-20261127`, jamais `main`)

| Livrable | Rôle |
|---|---|
| `public/pass/` | landing des deux Pass : kill switch, mode test, comparatif, FAQ « aucun abonnement » |
| `public/merci-pass/` | confirmation après paiement + « Retrouver mon accès » (remplace le `prompt()` de `/merci/`) |
| `public/api/pass-offers.json` | catalogue public : `mode: "test"`, `paywall_enabled: false` (kill switch), 1490 / 1990, `stripe_price_id` = placeholders `price_TEST_*` |
| `tests/pass-stripe/mock-server.cjs` | simulateur Stripe (refuse de démarrer si `mode != "test"`) |
| `tests/pass-stripe/run-tests.cjs` | suite de non-régression : **49/49 OK** |

Sécurités en place : **kill switch** (offre fermée ⇒ aucun prix, aucun CTA, ni
comparatif), **fail-closed** (sections tarifées masquées dans le HTML), **aucune
clé** dans les fichiers, **aucune URL de paiement live en dur**.

## 6. Vérifications visuelles effectuées (navigateur, simulateur)

- Landing : titres, prix, taglines rendus correctement, bandeau « MODE TEST » visible.
- Parcours complet : CTA → checkout → carte `4242…` → « Accès confirmé » avec
  l'email du paiement → « Retrouver mon accès » (retrouvé) → retour
  « Retour à la plage consultée » (`/plages/anse-mitan/?restore=1`).
- Cas d'échec : carte refusée ⇒ message clair, **aucun accès ouvert**.
- Kill switch : page « Offre en préparation », **zéro prix affiché** (comparatif
  masqué aussi).
- Mobile (iframé 380 px) : colonne unique, cibles tactiles 52 px.

## 7. Avant toute mise en production (bloquants)

1. Créer les vrais `price_TEST_*` dans Stripe, puis les prix réels ; endpoint
   webhook + `STRIPE_WEBHOOK_SECRET` ; `success_url` → `/merci-pass/`.
2. Migrations Supabase 001/002 (runbook aujourd'hui bloquant).
3. Redéployer le Worker BOT-WOW (non redéployé depuis le 27/10) — hors périmètre
   Sargasses, à traiter séparément.
4. Ouvrir le kill switch (`paywall_enabled: true`) **en dernier**, après les 3
   points ci-dessus.
5. Trancher l'arbitrage Mollie vs Stripe pour les nouveaux Pass.

## 8. Points ouverts à soumettre à l'utilisateur

- (a) Rendre le superviseur Factory V3 persistant + nettoyer les tâches
  orphelines/doublons.
- (b) Arbitrage Mollie vs Stripe pour les nouveaux Pass (et passage en prix réels).
- (c) Appliquer les correctifs de la boucle infinie `/merci/` et du bug
  `buyLabel` présent dans la copie locale `public/premium/index.html`.
- Fermeture du serveur d'appoint BOT-WOW `:8099` (PID 37152) — en attente d'accord.