# REV-PAI — Revue technique du parcours de paiement (Phase E, lecture seule)

Date : 2026-11-29 · mission SG-P1-002 · agent : Principal (Phase E).
Dépôt audité : `aveca/sargagame`, branche `docs/mission-sg-p1-002-phase-e`, base `origin/main 3848be9e5`.
Périmètre nommé dans la mission : **PAYWALL → PASS → PAIEMENT → CONFIRMATION → CODE D'ACCÈS → RETOUR CARTE → RETROUVER ACCÈS**.

**Mode : LECTURE SEULE STRICTE.** Aucune ligne de logique de paiement modifiée, aucun commit de code,
aucune branche de correctif. Les seules sondes réseau exécutées sont **non transactionnelles**
(actions inconnues, identifiants de paiement mal formés ou inexistants, lecture d'état).
Aucune création de paiement, aucun montant, aucun secret, aucune donnée personnelle exposée.

**Échelle de sévérité.** P0 = bloque l'achat ou fausse le prix débité · P1 = perte de conversion
majeure ou risque au point de paiement · P2 = friction modérée / écart d'attente / défaut latent ·
P3 = friction faible ou incohérence · P4 = préférence rédactionnelle.

---

## 1. QUI SERT VRAIMENT `/api/mollie.php` EN PRODUCTION — résultat déterminant

Le dépôt contient **deux implémentations complètes et indépendantes** du chemin de paiement :

| Couche | Fichiers | Rôle dans le repo |
|---|---|---|
| Worker Cloudflare | `workers/sg-payments/index.js` (3348 l.) | sert `/api/mollie*`, webhooks Mollie + Stripe, B2B, `/pro`, `/widget` |
| PHP (hébergement) | `public/api/mollie.php` (518 l.), `mollie-webhook.php` (355 l.), `mollie-lib.php` (731 l.), `mollie-config.example.php` | logique de création, de livraison, de révocation |

**Preuve que le Worker est la couche servie sur les 6 domaines** (3 faits convergents) :

1. En-têtes de la réponse live : `Server: cloudflare` + `CF-RAY: a62430eb0d17a680-MIA`
   (`curl -D - -X POST https://sargasses-martinique.com/api/mollie.php`).
2. Le corps de réponse pour une action inconnue est `{"error":"action_inconnue"}` — **minuscule**,
   ce qui correspond exactement à `workers/sg-payments/index.js` L1886. Le PHP du repo, lui,
   répondrait `{"error":"Action inconnue: __noop__"}` (`public/api/mollie.php` L507-508).
3. `Server`/`CF-RAY` absents de tout ce que le PHP pourrait produire, et le dossier `dist/api/`
   contient lui aussi une copie **plus ancienne** de `mollie.php` (397 l. contre 518) — donc même
   le PHP déployé n'est pas le PHP du repo.

**Conséquence (défaut E-01, P2 structurel).** Le PHP durci du repo est du **shadow code** sur les
six domaines : il est lu, testé (`tests/unit/mollie-fulfillment-review.test.cjs`), commenté, mais
**il n'est pas exécuté en production**. Deux sources de vérité pour l'argent coexistent, et la
dérive est déjà visible (E-03 ci-dessous : Tulum dans l'un, absent de l'autre). Un correctif
appliqué au mauvais fichier ne change rien en production et reste vert en CI.

**Action recommandée (propriétaire : CODING/RELEASE, hors périmètre lecture seule) :**
inscrire dans `docs/mission-registry/SG-P1-002.md` lequel des deux fichiers est le serveur de
paiement de référence, et faire pointer les tests d'argent sur cette couche. Tant que ce n'est
pas écrit, toute revue du parcours paiement doit être menée **sur le Worker**, pas sur le PHP.

---

## 2. Résultat des sondes réseau réelles (6 domaines)

| Domaine | `POST /api/mollie.php` action inconnue | `/api/mollie-health` | CORS (Origin flotte) |
|---|---|---|---|
| sargasses-martinique.com | 400 `action_inconnue` | `payfix-20261110-b2c`, routes 48 | origine renvoyée |
| sargasses-guadeloupe.com | 400 `action_inconnue` | idem | — |
| sargassummiami.com | 400 `action_inconnue` | idem | — |
| sargassumpuntacana.com | 400 `action_inconnue` | idem | — |
| sargassumcancun.com | 400 `action_inconnue` | idem | — |
| sargazotulum.com | 400 `action_inconnue` | idem | — |

Sondes ciblées (hors transaction) :

| Sonde | Requête | Réponse live | Lecture |
|---|---|---|---|
| Format d'identifiant | `payment_status` + `paymentId:"SG-PROBE-FORMAT"` | **400 `invalid_payment_id`** (3/3 reproductible) | le garde-fou de format est **en production** : l'endpoint ne sert pas d'oracle d'existence pour un identifiant arbitraire |
| Identifiant bien formé inconnu | `payment_status` + `paymentId:"tr_SgP1002ProbeInexistant"` | lecture seule Mollie, aucune création | pas de transaction |
| Webhook public | `GET /api/mollie-webhook` | 200 `{"ok":true}` | contrat public conforme |
| Tableau de bord | `GET /dashboard?token=…` | **404** | la route du repo (L909-914) **n'est pas déployée** → E-05 est du shadow code |
| Erreur transitoire | `POST /api/mollie.php` JSON | **une fois** HTTP 500 `error code: 1101` (exception Worker Cloudflare), puis 3/3 en 400 | non reproduit ; voir E-07 |

---

## 3. Ce qui est SOLIDE sur le chemin de l'argent (à ne pas casser)

Vérifié dans les **deux** implémentations, ligne à ligne :

1. **Le montant n'est jamais choisi par le client.** `public/api/mollie.php` L81-101 (allowlist
   `p30/trip7/season` → EUR+USD, tolérance 0,02) et `workers/sg-payments/index.js` L28-34 +
   L1736-1790 (allowlist de centimes dérivée du catalogue). Pass absent ou inconnu ⇒ refus
   fail-closed. C'est le correctif du P0 2026-11-10 (« SKU inconnu → montant libre accepté »).
2. **Prix affiché = prix débité.** Aucune surcharge USD de haute saison nulle part :
   `mollie.php` L112-115 supprime explicitement l'ancien +15 %. Un écart d'affichage ne peut donc
   pas être introduit par le serveur.
3. **`redirectUrl` et `webhookUrl` construits par le serveur**, sur un hôte de la flotte
   (`mollie.php` L156-162, worker L96-120 `requestHost`/`safeRedirectUrl`). Plus d'open redirect
   ni d'exfiltration de métadonnées vers un hôte tiers.
4. **La classe de livraison est écrite par le serveur** : clés `offer_kind/pass/plan/source/email`
   filtrées des métadonnées client (`mollie.php` L122-133), déduction par `offer_kind` **ou** par
   montant approuvé (`mollie-webhook.php` L189-235). Un pass B2C à 14,99 € ne peut plus être
   requalifié en 365 jours Pro.
5. **La redirection navigateur ne délivre rien.** L'état est **relu auprès de Mollie**
   (`mollie.php` L334-386) avant tout droit ; le webhook seul n'est pas le point unique de
   délivrance (un webhook perdu ≠ argent sans accès).
6. **Idempotence** : RPC `sg_upsert_payment_grant` (`ON CONFLICT (payment_id) DO NOTHING`) +
   marqueur posé **après** l'écriture (`mollie-webhook.php` L142-145).
7. **Révocation sur états terminaux négatifs** (`canceled/expired/failed/refunded`,
   `mollie-webhook.php` L155-170) — y compris abonnements B2B (L324-327).
8. **Signature de webhook vérifiée, fail-closed** : `hash_hmac` + `hash_equals`
   (`mollie-webhook.php` L121-127), 503 si le secret manque, 403 si signature invalide ;
   normalisation `sha256=` côté Worker (L363-392).
9. **Deux formats de webhook acceptés** (classique form-urlencoded + next-gen JSON) sans jamais
   croire le statut annoncé (`mollie-webhook.php` L52-100).
10. **`claim_referral_credit` crédite 0 jour** tant que le ledger n'existe pas
    (`mollie.php` L473-486) — le produit ne promet pas ce qu'il ne tient pas.

**Verdict chemin de l'argent : 0 P0, 0 P1 sur la création, la validation et la livraison.**
Aucune modification de prix, de règle de facturation ou de secret n'a été faite ou proposée ici.

---

## 4. DÉFAUTS CONFIRMÉS

| ID | Sév. | Zone | Défaut | Preuve | Portée |
|---|---|---|---|---|---|
| **V-05** | **P1** | `src/Sargasses_PROD.jsx` L11841-11865 | **Boucle de confirmation trop courte : 3 tentatives × 2 s ≈ 4 s.** Un paiement encore `pending` (virement, 3DS lent) OU une panne transitoire (500/1101 observé, réseau, Worker froid) fait atterrir un client **qui a payé** sur `/?payment_failed=1`. La branche échec (L11863-11864) **perd le `paymentId`** et ne transmet que `email`/`plan`. Le droit est pourtant déjà délivré par le webhook/L'API : l'utilisateur voit « Paiement échoué » alors qu'il a un accès valide → abandon, double paiement, perte de confiance | lecture du code + sonde live (1101 une fois) + `payment_status` renvoie `paid` seulement après règlement | **production** |
| E-03 | P2 | `public/api/mollie.php` L19, `create-checkout.php`, `paypal.php` | `sargazotulum.com` **absent** des allowlists CORS des 3 fichiers PHP, alors que `$fleet` du même fichier (`mollie.php` L159, L234) et `ALLOWED_ORIGINS` du Worker (L5-12) l'incluent. **Aucun impact aujourd'hui** : le front appelle `/api/mollie.php` en même origine (chemins relatifs L11843, L2226) donc aucun préflight. Régression latente du 6ᵉ domaine dès qu'un appel inter-origines apparaît | diff des trois allowlists | latente (PHP shadow) |
| E-04 | P2 | `public/api/mollie.php` L308-316 | `get_customer` par email **renvoie le premier client de la page sans vérifier que son email correspond**, car l'API Mollie ignore le filtre `email` — ce que le code du repo confesse lui-même en L251 (« filter client-side since Mollie API doesn't support email filter »). Énumération non authentifiée de fiches client. **Non joignable en production** : le Worker live n'a aucune action `get_customer` (actions réelles : `create_payment`, `create_subscription`, `payment_status`, `verify_subscription`, `auth_google`, `auth_email`, `auth_session`, `applepay_session`, `claim_referral_credit`) et le front ne l'appelle jamais (0 occurrence dans `src/`) | grep actions + grep `get_customer` = 0 | shadow code |
| E-05 | P2 | `workers/sg-payments/index.js` L909-914 | `/dashboard?token=` reflète le paramètre d'URL **dans un `<script>` inline sans échappement ni authentification** (`window.__DASHBOARD_TOKEN__="${token}"`) → XSS réfléchi et fuite de jeton. **Non déployé** : `GET /dashboard` répond **404** en live, la route est postérieure au worker livré (`payfix-20261110-b2c`) | sonde live 404 + lecture code | shadow code |
| E-01 | P2 | `workers/sg-payments/*` vs `public/api/mollie*` | Double implémentation du chemin de paiement ; **le PHP du repo n'est pas exécuté** sur les 6 domaines (preuves §1). Dérive déjà constatée (E-03) | §1 | structurel |
| E-06 | P3 | `public/api/mollie.php` L198-201 | Commentaire périmé : la réponse décrit le montant « après la surcharge USD de haute saison appliquée plus haut », alors que L112-115 **supprime** cette surcharge depuis le 2026-11-09. Commentaire contraire au code depuis 20 jours, sur le chemin de l'argent : un agent futur pourrait « rétablir » la surcharge et créer un écart affichage/débit | lecture | doc |
| E-07 | P3 | endpoint live | **Une** occurrence de `error code: 1101` (HTTP 500, exception Worker Cloudflare) sur `POST /api/mollie.php`, non reproductible (3/3 en 400 ensuite). Aucun secret exposé par la page d'erreur. Interagit avec V-05 : un transitoire sur le chemin de confirmation suffit | sonde | production |

### Non-défauts explicitement écartés (pour ne pas polluer le backlog)

- `sgVerifySub` (`Sargasses_PROD.jsx` L2224-2230) : chaque appel intercepte **individuellement**
  son erreur (`.catch(()=>({active:false}))`) → `Promise.all` ne rejette jamais, la panne d'un
  backend dégrade sans casser l'autre. Correct.
- La boucle de rejeu anti-double-checkout (`mollie.php` L164-173, 60 s) et le marqueur
  `sg_mollie_done_<id>` côté front (L11834-11835) empêchent le double grant/re-track.
- Le parcours « RETROUVER ACCÈS » (`?restore=1`, `?premium_email=`, `sgVerifySub` L11836-11839,
  L11998-12028) existe et couvre la perte de `localStorage` (iOS/PWA) — c'est la voie de
  récupération légitime à réutiliser pour V-05.

---

## 5. CORRECTIF SPÉCIFIÉ POUR V-05 (non appliqué — zone interdite)

`src/Sargasses_PROD.jsx` est **interdite à tous les agents** dans ce cycle (PRs #1473/#1478 en
cours sur ce fichier). Le correctif est donc spécifié, pas exécuté.

1. **Distinguer « pas encore payé » de « état inconnu ».** Une réponse HTTP 5xx, une exception
   réseau ou une absence de réponse JSON doivent être classées `inconnu`, pas `non payé`
   (`catch(_){paid=false}` en L11853 est la faute exacte).
2. **Allonger et étaler** : 5 à 6 tentatives, backoff croissant (1 s → 2 s → 4 s → 8 s → 15 s),
   soit ~30 s — l'ordre de grandeur d'un retour d'application bancaire (3DS) ou d'un virement.
3. **Avant de déclarer l'échec, tenter la récupération** : si `ctx.email` existe, appeler
   `sgVerifySub(ctx.email)` comme le fait déjà la branche L11837 ; si un grant est trouvé, poser
   `sg_premium`/`sg_premium_welcome` et rediriger vers la **confirmation**, pas vers l'échec.
4. **Conserver le `paymentId`** dans l'URL d'échec (`&pid=`) pour que l'écran d'échec puisse
   relancer une vérification au lieu de rouvrir le paywall à l'aveugle.
5. **Télémétrie** : compter `payment_status_unknown` séparément de `sg_payment_failed` — sans
   quoi ces faux échecs polluent la mesure du funnel de paiement.

**Contrat de test à ajouter** (rôle QA) : rejeu de `payment_status` avec trois réponses
successives en 500 puis `paid` ⇒ l'utilisateur doit finir sur la **confirmation**, jamais sur
`payment_failed`. Aucun test existant ne couvre cette boucle (`grep` : aucun test sur les
tentatives, `money-path-regression.spec.ts` ne teste que le chemin payé).

**Rollback** : le correctif est front-only, aucun impact prix/facturation ; drapeau de rollback
`?mollie_confirm=0` pour rétablir la boucle actuelle.

---

## 6. CE QUI RESTE OUVERT, HONNÊTEMENT

1. **Le verrou de déploiement reste la cause première, pas le code.** Aucun déploiement
   production n'a eu lieu : le violet et les correctifs mergés ne sont pas sortis sur les
   6 domaines. Les sondes ci-dessus mesurent le worker **actuellement servi**, qui est
   `payfix-20261110-b2c` — c'est-à-dire **antérieur** aux PRs #1542/#1543 et probablement
   antérieur à une partie du durcissement du repo.
2. **Aucun test de paiement en mode LIVE n'a été fait, conformément à la mission.** Le front
   expose `?mollie_test=1` (`Sargasses_PROD.jsx` L1780) mais il ne contrôle que le choix de clé
   **côté front** : le Worker décide côté serveur (`env.MOLLIE_API_KEY`). Sonder `create_payment`
   depuis ce poste aurait donc pu créer une transaction réelle — ce qui est explicitement
   interdit. La validation du mode LIVE reste à faire par le propriétaire, hors de cette revue.
3. **V-05 n'est pas corrigé** faute d'accès en écriture à `src/Sargasses_PROD.jsx`.

---

## 7. VERDICT PHASE E

**Chemin de l'argent (création, validation prix, livraison, révocation, idempotence) : SOLIDE,
0 P0.** Les 10 garanties du §3 tiennent dans les deux implémentations et les sondes confirment
que les garde-fous décisifs (format d'identifiant, allowlist de prix, action inconnue) sont bien
servis en production.

**Le défaut qui coûte de l'argent est côté expérience, pas côté caisse : V-05 (P1).** Un client
qui a payé peut se voir annoncer « Paiement échoué » après ~4 secondes. C'est le seul point du
parcours qui transforme un paiement réussi en abandon ou en double paiement.

**Deux dettes à traiter avant toute nouvelle évolution du paiement :** E-01 (déclarer quelle
couche sert l'argent, et y rattacher les tests) et E-03 (Tulum absent des allowlists PHP).

**Rappel :** aucune ligne de logique de paiement n'a été modifiée, aucun prix, aucune règle de
facturation, aucun secret, aucune donnée personnelle.