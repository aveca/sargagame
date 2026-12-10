# Vérification du premier paiement B2C réel (owner runbook)

Mission : `SARG-B2C-CUSTOMER-SPACE-20261210-01` · Directive propriétaire du 2026-12-10.
**Aucune transaction réelle n'est faite par l'agent.** Ce document prépare la procédure que
le PROPRIÉTAIRE exécute lui-même, avec sa carte, puis rembourse depuis Mollie.

## Garde-fous

- Montant testé : **pass trip7 = 7,99 EUR** (catalogue serveur, aucun prix modifié).
- Ne jamais coller de numéro de carte, de clé API ou de secret dans le chat.
- Aucune migration Supabase n'est nécessaire : le grant est écrit par le webhook via
  la RPC `sg_upsert_payment_grant` déjà appliquée en production.
- L'agent conclut UNIQUEMENT sur les preuves fournies par le propriétaire (id Mollie,
  captures/texte de l'état du compte). Un mock ne vaut jamais un encaissement.

## Préconditions

1. La PR de cette mission est **déployée** en production (sinon la page de retour ne
   contient pas encore les correctifs d'expiration ni l'email de livraison).
2. Le mode Mollie est LIVE : `GET https://<domaine>/api/mollie-mode` → `api_mode` live
   (déjà vérifié sur les 6 domaines, à revérifier si le déploiement a changé).
3. Le propriétaire connaît l'adresse email utilisée pour le paiement (elle reçoit l'accès).

## Procédure (propriétaire)

### 1. Payer

- Ouvrir `https://sargasses-martinique.com/api/mollie-pay?plan=trip7&cur=EUR`
  (ou le paywall de l'app → pass 7 jours).
- Saisir l'email de paiement, payer **7,99 EUR** par carte.
- **Relever l'identifiant Mollie `tr_...`** (page de retour Mollie ou dashboard).

### 2. Contrôles attendus juste après le paiement

| # | Contrôle | Attendu |
|---|----------|---------|
| C1 | Page de retour | « Paiement confirmé » + phrase d'email envoyé (ou « déjà envoyé ») |
| C2 | Boîte email | Objet « Sargasses - ton accès est actif », UN email, lien « Ouvrir mon accès » |
| C3 | Clic du lien sur un AUTRE appareil/navigateur | Premium actif, prévisions débloquées |
| C4 | « Mon accès » | « Pass actif » + « Actif jusqu'au <date> » = jour du paiement + 7 jours |
| C5 | Rejouer la page de retour / recharger | La date d'expiration NE bouge PAS |
| C6 | Idempotence | Aucun second email, aucune seconde ligne de grant |

### 3. Preuves serveur à copier (sans secret)

Remplacer `tr_...` par l'id réel et `<email>` par l'email de paiement.

```
curl -s -X POST https://sargasses-martinique.com/api/mollie.php ^
  -H "Content-Type: application/json" ^
  -d "{\"action\":\"payment_status\",\"paymentId\":\"tr_...\",\"email\":\"<email>\"}"
```
Attendu : `"paid":true`, `"granted":true`, `"pass":"trip7"`, `"passEnd":<E>`.
**Relancer une 2e fois : `passEnd` doit être IDENTIQUE (E).**

```
curl -s -X POST https://sargasses-martinique.com/api/mollie.php ^
  -H "Content-Type: application/json" ^
  -d "{\"action\":\"verify_subscription\",\"email\":\"<email>\"}"
```
Attendu : `"active":true`, `"kind":"pass"`, `"passEnd":<E>` (même E).

### 4. Remboursement (propriétaire, dashboard Mollie)

- Rembourser intégralement le paiement `tr_...`.
- Après le webhook de remboursement :
  - `verify_subscription` → `"active":false` ;
  - « Mon accès » → accès introuvable (ou pass expiré) ;
  - le grant du paiement est expiré, le jeton KV supprimé.

## Preuves à renvoyer à l'agent

1. Confirmation Mollie : id `tr_...`, montant **7,99 EUR**, statut **paid**.
2. Capture/texte de « Mon accès » après paiement : Premium actif + date d'expiration.
3. Sortie des deux `curl` ci-dessus (E identique au 1er et 2e appel).
4. Après remboursement : `verify_subscription` → `active:false` + confirmation Mollie.
5. Toute anomalie (email absent, date fausse, second grant) : la signaler, ne pas
   bricoler un grant manuel.

## Ce que l'agent conclut

- **CODE/CI** : prouvé par la PR et les tests mockés.
- **REVENUE** : seulement quand le propriétaire fournit les preuves 1–4 ci-dessus.
- En cas d'échec d'un contrôle, l'agent ouvre un correctif ciblé ; il ne déclare jamais
  l'encaissement réel vérifié sans ces preuves.
