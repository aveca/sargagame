# PHASE 5B — Parcours de l'abonnement premium « Ton Veilleur personnel » (lecture seule)

| | |
|---|---|
| Mission | SG-P1-004 |
| Date | 2026-11-29 |
| Objet | Phase 3 (prix officiels, affichage transparent) + Phase 5 (audit Mollie lecture seule) — surface abonnement |
| Méthode | Lecture de code + lecture DOM sur les pages LIVE (aucune création de paiement) |
| Statut | **2 findings** — 1 P1 (parcours interrompu), 1 P2 (étiquetage provider) — aucun corrigé |
| Interdits respectés | aucun paiement exécuté (TEST ou LIVE), aucun prix modifié, aucun secret touché, aucun déploiement |

---

## 1. Déclencheur : une surface de vente vue en LIVE

La feuille de paywall servie sur `https://sargasses-martinique.com/` (lecture DOM après ouverture par
« Voir l'offre », capture écran conservée) affiche **deux familles de produits** :

**A. Les 3 passes (paiement unique)** — conforme à l'offre validée :

| Produit | Affiché LIVE | `src/lib/pricing.js` | `PASS_PRICES` worker | `STRIPE_LIVE_LINKS` |
|---|---|---|---|---|
| Pass 7 jours | 7,99 € | trip7 7,99 € / $8.99 | `{EUR: 7.99, USD: 8.99}` (L30) | `trip7_eur` 799 ¢ (L2114) |
| Pass 30 jours | 14,99 € | p30 14,99 € / $16.99 | `{EUR: 14.99, USD: 16.99}` (L29) | `p30_eur` 1499 ¢ (L2116) |
| Pass Saison | 24,99 € | season 24,99 € / $27.99 | `{EUR: 24.99, USD: 27.99}` (L31) | `season_eur` 2499 ¢ (L2118) |

→ Miroir exact sur 4 niveaux (affichage, module front, catalogue worker, liens de paiement).
**Aucun prix inventé, aucun prix figé hors module.**

**B. Un abonnement mensuel** — « ACTIVE TA RECO DU JOUR », 4,99 €/mois, « facturé aujourd'hui,
annule en 2 clics », e-mail obligatoire, bouton « Payer 4,99 € — activer maintenant », mentions
« 🔒 Mollie · Paiement unique · Accès immédiat · Sans engagement » et « Paiement sécurisé par Mollie —
Après « Payer », tu seras redirigé vers la page Mollie ».

Cette surface est le produit premium historique (cf. `src/Sargasses_PROD.jsx` L1492-1494 :
« Ton veilleur sargasses : brief matin, alertes plages favorites, reco du jour », 4,99 €/mois).

---

## 2. Autorité de prix : conforme

Le montant n'est **pas** choisi par le client. Le front n'envoie que la clé de plan :

- `src/PremiumModal.jsx` L2234 / L2395 / L2491 : `{action:"create_subscription", plan, email, cur, source, …}`
  — **aucun montant** dans la charge utile (le montant n'existe que dans `_pc.cents` des passes, L2233).
- `workers/sg-payments/index.js` L55-58 : `B2C_SUB_PLANS = { monthly: {pass:"monthly", amount:4.99, currency:"EUR", interval:"1 month"}, annual: {pass:"annual", amount:49, …} }`
- `workers/sg-payments/index.js` L28-34 : `PASS_PRICES.monthly = {EUR: 4.99, USD: 4.99}`, `annual = {EUR: 49, USD: 49}`

→ L'abonnement 4,99 €/mois **a une autorité de prix serveur**. Il n'est ni inventé, ni pilotable
par le client. Le risque de falsification de montant est couvert par le même verrou que les passes.

---

## 3. Finding F-P5-04 (P1) — aucun lien de paiement pour `monthly` / `annual` → 503

### Chaîne d'appel réelle

`workers/sg-payments/index.js` intercepte le chemin `/api/mollie.php` des 6 domaines (L874,
`ALLOWED_HOSTS` L13-20) — c'est ce worker, et non le PHP, qui sert la route en production.

`create_subscription` (L1780-1790) :

```
planKey = normalizePlanKey(rawPlan)          // L1782 — PLAN_ALIASES[raw] || raw (L152-155)
b2c     = B2C_SUB_PLANS[planKey]             // L1783 — monthly 4,99 € / annual 49 €  ✅ trouvé
plan    = b2c || b2b                         // L1786
stripePlan = await stripeLinkCheckout(env, { pass: planKey, currency: plan.currency, … })  // L1787
if (!stripePlan) return 503 payment_unavailable / no_mollie_fallback   // L1788
```

`stripeLinkCheckout` (L2148-2159) :

```
spec = stripeSpec(opts.pass, opts.currency)  // L2149
if (!spec) return null                       // L2150
… return { checkoutUrl, provider:"stripe_link", … }   // L2158
```

`stripeSpec` (L2125-2130) :

```
if (STRIPE_LIVE_LINKS[raw]) return …
key = raw + "_" + (currency === "USD" ? "usd" : "eur")
return STRIPE_LIVE_LINKS[key] || null
```

### Le catalogue

`STRIPE_LIVE_LINKS` (L2113-2124) contient **exactement 10 entrées** :

| Clé | Montant | Présent |
|---|---|---|
| `trip7_eur` / `trip7_usd` | 799 ¢ / 899 ¢ | oui |
| `p30_eur` / `p30_usd` | 1499 ¢ / 1699 ¢ | oui |
| `season_eur` / `season_usd` | 2499 ¢ / 2799 ¢ | oui |
| `pro_monthly_eur` / `_usd` | 7900 ¢ / 8900 ¢ | oui |
| `pro_annual_eur` / `_usd` | 69000 ¢ / 79000 ¢ | oui |
| **`monthly`** (4,99 €) | 499 ¢ | **NON** |
| **`annual`** (49 €) | 4900 ¢ | **NON** |
| **`brief_monthly`** (29 €) | 2900 ¢ | **NON** |

### Conséquence

`stripeSpec("monthly","EUR")` → `STRIPE_LIVE_LINKS["monthly"]` absent, puis
`STRIPE_LIVE_LINKS["monthly_EUR"]` absent → `null` → **HTTP 503
`{"error":"payment_unavailable","reason":"no_mollie_fallback"}`**.

Le même défaut s'applique aux **deux points d'entrée** du produit :

- `create_subscription` (abonnement) → 503 ci-dessus ;
- `create_payment` avec `pass:"monthly"` → `hasOwnProperty(PASS_PRICES,"monthly")` est vrai (L1743),
  l'offre est résolue (L1747), puis `stripeLinkCheckout({pass:"monthly"})` (L1774) → même `null`
  → 503 (L1775-1778).

Et le secours Mollie n'existe pas dans ce chemin : `reason:"no_mollie_fallback"` (L1776) décrit
l'**absence** de repli, pas son exécution. Les seuls appels Mollie de création du worker sont
ailleurs : session ApplePay (L1878, sans débit), abonnement de suivi **après** un paiement Mollie
déjà encaissé et gardé contre les doublons (L2670-2700), et le commerce partenaire (L3358).

### Caractère du défaut

**Échec fermé (fail-closed).** Aucun montant n'est encaissé, aucun débit n'est émis, aucune donnée
client n'est exposée. L'utilisateur qui clique « Payer 4,99 € » reçoit une erreur de parcours :
**perte de revenu, pas risque financier**. C'est pourquoi le classement est **P1** (parcours
carte → achat interrompu) et non P0 (aucune atteinte à l'argent ou à la sécurité).

---

## 4. Finding F-P3-05 (P2) — le provider annoncé n'est pas le provider du code

| Surface | Affiché au client | Code |
|---|---|---|
| Feuille abonnement | « 🔒 Mollie », « Paiement sécurisé par Mollie », « tu seras redirigé vers la page Mollie » | `stripeLinkCheckout` renvoie `provider:"stripe_link"` et une URL `buy.stripe.com/…` (L2152-2158) |
| Feuille passes | « Mollie · Paiement unique » | idem — `create_payment` L1774 passe par `stripeLinkCheckout` |

Le nom de la route (`/api/mollie.php`) et le libellé UI ne reflètent plus le provider réellement
renvoyé par le worker. Réserve : je n'ai **aucun** accès de déploiement permettant de lire la
réponse LIVE réelle de ce chemin (cf. §5) — l'écart est **prouvé sur le code du dépôt**, pas mesuré en LIVE.

---

## 5. Caveat de provenance — ce qui est prouvé, ce qui ne l'est pas

| | Dépôt (`workers/sg-payments/index.js`) | Live documentée (`workers/sg-payments/PROVENANCE.md`) |
|---|---|---|
| Taille | 200 884 octets | 137 457 octets |
| SHA-256 | `355c9cf0505f923e182de1bdeca843cbe233605ddf5d8cd6cbb2566b920f9c88` | `C478F18890E0BDF6A8F9FCF2C85741379BCDE1E36AF07560ADE65104AB8CFA1A` |

→ **Pas d'identité binaire** entre la source du dépôt et le script déployé. Le dépôt a été
resynchronisé sur le live (2026-11-09) puis durci par la mission P0 (PROVENANCE §8.2).

PROVENANCE L56-60 affirme : « Aucune route, aucun binding, aucun secret, aucun prix, aucun plan,
aucun montant, aucune donnée scientifique et **aucune logique de création de paiement n'ont été
modifiés** ». Si cette affirmation est exacte, le 503 s'applique aussi en LIVE — mais elle
**n'est pas vérifiable depuis le dépôt**.

**Conclusion honnête :**

- **Prouvé sur la source du dépôt** : `monthly`, `annual` et `brief_monthly` n'ont aucun lien de
  paiement et renvoient 503 ; les 3 passes sont complètes et alignées sur 4 niveaux.
- **Non prouvé sur LIVE** : l'effet réel en production. Le confirmer exige (a) la lecture du script
  déployé via l'API Cloudflare, ou (b) l'exécution d'un scénario de création en environnement TEST —
  **aucune des deux n'est dans mon périmètre autorisé**. Aucun appel n'a été émis.

---

## 6. Preuves négatives (ce qui n'a pas été fait)

- Aucun POST vers `/api/mollie.php` : **aucune** création de paiement ni d'abonnement, TEST ou LIVE.
- Aucun clic sur « Payer 4,99 € », aucun e-mail saisi, aucune redirection vers un PSP.
- Aucun webhook rejoué ni forgé ; aucun paiement de TEST réexécuté.
- Aucun prix, plan, montant, secret, binding ou route modifié.
- Seules interactions LIVE : navigation en lecture (6 domaines) et clics non monétaires
  (« Refuser » sur la bannière cookies, « Voir l'offre » = ouverture de la feuille déjà servie au client).
- Conformité de la Phase 5 établie **par lecture de code et de DOM**, comme les phases précédentes.

---

## 7. Recommandations — décision propriétaire, aucune action de l'agent

1. **Rétablir un point d'entrée pour le produit premium** (4,99 €/mois), au choix :
   ajouter `monthly_eur` / `annual_eur` (et `brief_monthly_eur`) à `STRIPE_LIVE_LINKS`, **ou**
   rétablir un vrai repli Mollie dans `create_subscription`, **ou** retirer la surface premium du
   parcours client. Les trois options modifient l'offre ou le parcours commercial :
   **décision propriétaire, hors de mon périmètre.**
2. **Aligner l'étiquetage provider** affiché sur le provider réellement renvoyé (transparence,
   Phase 3) — la zone paiement est occupée par des PRs tiers (`src/PremiumModal.jsx`) : PR dédiée.
3. **Lever la contradiction de message** : la feuille annonce « Pas d'abonnement, rien qui se
   renouvelle » (passes) puis vend un abonnement mensuel récurrent dans la même vue.
4. **Étendre le test de parité** (`tests/unit/price-parity.test.cjs`) à `STRIPE_LIVE_LINKS`
   (10 entrées) vs `B2C_SUB_PLANS` + `B2B_PLANS` : aujourd'hui aucun test ne détecte qu'un plan
   vendu n'a pas de lien de paiement. Proposition de test à écrire, pas écrite.