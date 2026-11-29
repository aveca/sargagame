# PHASE 5 — Audit Mollie / parcours paiement (SG-P1-004)

> **Lecture seule stricte.** Aucun paiement exécuté, aucun code de paiement
> modifié, aucun secret touché, aucune transaction réelle ou simulée.
> Date : 2026-11-29 · Périmètre : `public/api/*` (Mollie, Stripe, webhooks) +
> `workers/sg-payments/*` + le pont client `src/PremiumModal.jsx`.

---

## 0. Cartographie réelle du parcours (fait d'audit, pas hypothèse)

Le système comporte **deux serveurs de paiement distincts** et **trois providers**
commutables :

| Chemin | Fichier | Provider | Montant |
|---|---|---|---|
| A (défaut production) | `public/api/mollie.php` | **Mollie** | `cents` client **+ validation pass↔prix serveur** |
| B (override explicite) | `public/api/create-checkout.php` | Stripe | `cents` client **+ allowlist par devise** |
| C | `public/api/paypal.php` | PayPal | abonnements |

Le provider est choisi par un **flag réversible** (`src/Sargasses_PROD.jsx` L1775) :

```js
export const PAY_PROVIDER = (() => { try {
  const q = window.location.search;
  if (/[?&]pay=stripe/.test(q)) return "stripe";
  if (/[?&]pay=mollie/.test(q))  return "mollie";
  if (/[?&]pay=paypal/.test(q))  return "paypal";
} catch (_) {} return "mollie" })()   // ← DÉFAUT PRODUCTION = MOLLIE
```

**Conséquence directe sur la sévérité des findings** : le chemin livré par défaut
aux utilisateurs est le chemin Mollie, celui qui valide le plus strictement.

---

## 1. Surfaces auditées — verdicts

| # | Surface exigée | État | Preuve (fichier:ligne) |
|---|---|---|---|
| 1 | Création checkout | **CONFORME** | `mollie.php` L38-65 : `cents` ou `amount` obligatoire, devise bornée à EUR/USD, `sos` retiré de l'allowlist de création (L71-74) |
| 2 | Validation serveur | **CONFORME** | `mollie.php` L86-100 : table pass→{EUR,USD}, `abs($amountVal - $expected) < 0.02`, rejet 400 + log `price tamper` · `create-checkout.php` L545-553 : `$ALLOWED_CENTS` par devise (anti-tampering croisé : un `2499` USD ou un `899` EUR forgé est rejeté) |
| 3 | Webhooks | **CONFORME** | `mollie-webhook.php` L8-14, L58-92 : **deux formats** acceptés (legacy `id=tr_…` + Next-gen JSON `eventId`/`type`), signature vérifiée **dans les deux cas** |
| 4 | Signature / authenticité | **CONFORME** | `mollie-webhook.php` L114-125 : `webhook_secret` manquant ⇒ **503 fail-closed** ; `hash_hmac('sha256', $raw, $secret)` comparé par **`hash_equals`** (timing-safe) après normalisation du préfixe `sha256=` ; miroir exact côté worker `workers/sg-payments/index.js` L363-381 |
| 5 | Idempotence | **CONFORME** | `mollie-webhook.php` L27-28, L142 : écriture du grant via RPC `public.sg_upsert_payment_grant` en `ON CONFLICT (payment_id) DO NOTHING` ; l'`eventId` sert d'identifiant d'idempotence (L14) |
| 6 | Gestion des erreurs | **CONFORME** | fail-closed sur secret (503) et signature (403) ; `mirror_failed` + `{"retry":true}` signale au émetteur de rejouer (L244, L259, L294) ; mapping HTTP 400 pour « Prix invalide » / 500 sinon (L514-515) |
| 7 | Attribution des accès | **CONFORME (avec réserve F-01)** | `mol_b2c_pass_grant` (`mollie-lib.php` L658-700) + `mol_b2b_grant_once` (L341-374), journalisés, avec miroir Supabase |
| 8 | Annulation | **CONFORME** | `mollie-webhook.php` L157-161 : états terminaux négatifs `canceled` / `expired` / `failed` ⇒ `mol_b2c_pass_revoke` + log |
| 9 | Remboursement | **CONFORME** | `mollie-webhook.php` L165-168 (`payment.refunded` ⇒ révocation) ; worker L313-320 : `REVOKING_EVENTS = {payment.refunded, refund.refunded, chargeback.received}` |
| 10 | Journalisation | **CONFORME** | `error_log` sur signature invalide (L123), price tamper (L99), grant (L374, L700), révocation (L159, L166, L741), renouvellement d'abonnement (L315) — identifiants de paiement présents, **aucun secret loggé** |
| 11 | Protection des secrets | **CONFORME** | `mollie-config.php` / `stripe-config.php` / `paypal-config.php` : **absents du disque et non versionnés** ; déployés par FTP, jamais dans git (`.gitignore` L35-38) ; seule occurrence plausible en git = `sk_live_REPLACE` dans le **template d'exemple** ; GitGuardian vert sur les PRs |
| 12 | Anti-abus | **CONFORME (assumé documenté)** | rate-limiting par IP et par action, `create-checkout.php` L30-45 (`setup` 20, `pay_once` 15, `portal` 20…), `mollie.php` L33 — **fail-open assumé et réversible** (`SG_RL_KILL`) |

---

## 2. Findings

### F-01 — P1 (architecture) : l'entitlement premium est appliqué **côté client**

L'accès premium effectif est `localStorage["sg_premium_pass_end"]`, écrit par le
client après paiement :

- écriture : `src/PremiumModal.jsx` L2203, L2281, L2323, L2431, L2505, L2610, L3539
- lecture (porte réelle) : `src/AccountSheet.jsx` L45-46, `src/ChasseHome.jsx` L1153-1154

Aucun endpoint de **données premium** n'a été identifié dans `public/api`
(aucun fichier `premium|pass|grant|forecast|satellite|entitle`). Le grant serveur
(RPC Supabase) est documenté dans le code comme une **sauvegarde de récupération
multi-appareils** (`mollie-webhook.php` L252 « backup du localStorage frontend »,
BUG-2026-010), **pas comme une porte de contrôle**.

**Portée honnête** : un utilisateur équipé des devtools peut écrire la clé et
déverrouiller l'affichage premium sans payer. C'est un choix d'architecture
(contenu servi en statique, gate client), pas un défaut d'implémentation du
paiement — le paiement, lui, est correctement validé et journalisé côté serveur.

**Non corrigeable dans cette mission** : zone paiement occupée par des PRs tiers
(`#1475/#1476/#1477`, `#1480/#1481/#1490`), et aucune modification de logique de
paiement ou d'attribution de droits n'est autorisée sans validation du propriétaire.
→ **À soumettre au propriétaire**, pas à patcher en autonomie.

### F-02 — P2 (durcissement) : le chemin Stripe ne lie pas le montant au produit

`create-checkout.php` L533-553 (action `pay_once`) valide `$cents` contre une
**allowlist par devise**, mais **ne vérifie pas** que `$cents` correspond au
`$pass` demandé — contrairement à `mollie.php` L86-100 qui, lui, le fait.

Un `pay_once` avec `pass=season` + `cents=799` serait accepté (799 est dans
l'allowlist EUR) et facturerait 7,99 € sur un produit à 24,99 €.

**Exposition LIVE faible** : le provider par défaut est `mollie`
(`Sargasses_PROD.jsx` L1775) ; Stripe n'est atteignable que par l'override explicite
`?pay=stripe`. Le pont est d'ailleurs documenté comme **réversible** (L1769).

→ Asymétrie à fermer pour aligner le chemin Stripe sur le chemin Mollie. **P2**,
à traiter par PR dédiée sur la zone paiement, avec revue indépendante.

### F-03 — P3 (observation) : rate-limiting fail-open

Documenté comme assumé et réversible (`SG_RL_KILL` /
`rate_limit_enabled=false` dans la config). En cas d'indisponibilité du stockage
de limitation, le trafic passe. À connaître, pas à modifier ici.

---

## 3. Ce qui n'a **PAS** été fait (preuves négatives)

- **Aucun paiement exécuté** — ni LIVE, ni TEST. Aucune requête vers l'API Mollie,
  Stripe ou PayPal n'a été émise depuis cette mission.
- **Aucun webhook rejoué ou forgé** — la vérification de signature a été établie
  **par lecture de code**, pas par test d'attaque.
- **Aucun scénario de paiement réexécuté** : la conformité « 15/15 scénarios en
  mode TEST » provient de `MOLLIE_TEST_CERTIFICATION.md` (état existant du dépôt),
  PAS d'une nouvelle exécution de cette mission.

---

## 4. Report sur les statuts séparés (Phase 4)

| Statut | Établi par cette phase ? | Fondement |
|---|---|---|
| `TECHNICAL_PASS` | — (hors périmètre Phase 5) | checks CI verts sur `origin/main`, mesuré en Phase 1/6 |
| `TEST_PAYMENT_PASS` | **Partiel — conformité de code seulement** | les 11 surfaces ci-dessus sont conformes **à la lecture** ; aucun scénario TEST réexécuté ici |
| `LIVE_PAYMENT_NOT_TESTED` | **TENU** | aucun paiement LIVE exécuté ni confirmé ; aucune preuve LIVE existante |
| `PRODUCTION_CERTIFICATION_BLOCKED` | **TENU** | certifier PRODUCTION exigerait une preuve LIVE (`paymentMode === 'live'`) qui ne peut pas être fabriquée sans transaction réelle |

**Verdict Phase 5** : le parcours de paiement est **sain sur le plan de la
validation, de l'authentification, de l'idempotence, de la révocation et de la
protection des secrets**. Deux réserves ouvertes, toutes deux **hors de ma zone
d'action autorisée** : F-01 (gate client, P1, décision propriétaire) et F-02
(asymétrie Stripe/Mollie, P2, PR dédiée).