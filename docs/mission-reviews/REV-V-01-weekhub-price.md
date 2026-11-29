# REV-V-01 — Carte « Ton Veilleur personnel » : le prix est annoncé AVANT le clic

| Champ | Valeur |
|---|---|
| Mission | SG-P1-002 (cycle FACTORY V3) |
| Constat d'origine | **V-01 (P2 CRO)** — seul constat CRO vivant du cycle, `docs/mission-reviews/REV-3-cro.md` |
| Branche | `feat/cro-weekhub-price-20261129` (worktree `C:\worktrees\sargagame-cro-v01-weekhub-price`) |
| Déploiement | **AUCUN** — livraison en PR, pas de merge (merge = auto-deploy ; verrou SG-P1-001 `NOT_PROVEN`) |
| Date | 2026-11-29 |

---

## 1. Le constat

Sur la carte « Ton Veilleur personnel » (`src/WeekHub.jsx`), le bouton d'activation
annonçait la valeur (« sois prévenu la veille… ») mais **aucun prix** : le montant
n'était découvert qu'après ouverture du paywall. Le clic engageait l'utilisateur
avant qu'il sache combien il allait payer — défaut de clarté d'offre (CRO), pas un
problème de paiement.

## 2. Pourquoi un harness de rendu (et pas une simple capture de prod)

La carte est **inatteignable en production** : l'unique entrée du hub (pastille
digest « Ta semaine » sur la carte-monde) est **abonnée-only**, tandis que la carte
premium elle-même est **non-abonné-only** — chemin mort depuis `b6211883b` (aucun
utilisateur gratuit ne peut ouvrir ce hub dans le produit livré). Aucune capture
« en conditions réelles » n'est donc possible, et surtout **aucune ne serait honnête**.

D'où : `tests/harness/weekhub-premium-harness.{html,jsx}` — monte le **vrai**
`src/WeekHub.jsx` (même chunk lazy, mêmes props que WorldMapView L2428-2436) avec
`isPremium=false` = exactement l'état qu'aurait un gratuit dans le hub.
Paramètres : `?lang=` `?island=` (dérive la devise) `?premium=1` `?whcta=0`.
`onPremium` = no-op journalisé : **aucun paiement initié**, aucune zone paiement touchée.

## 3. Le correctif (`src/WeekHub.jsx`)

- Ligne de prix **dans le bouton CTA** (`showWhCta`) → dans le **nom accessible**
  (lecteur d'écran inclus), sobre : `700 12px`, `#3a3548`, marge 7 px.
  `data-testid="wk-premium-price"` (verrou).
- Montant **dérivé à l'exécution** de `src/lib/pricing.js` (`passBaseCents`,
  `formatCents`) — source de vérité client, miroir du worker `sg-payments`, parité
  verrouillée par `tests/unit/price-parity.test.cjs`. **Aucun montant figé** : une
  évolution de grille ne peut pas rendre cette ligne fausse.
- Trip **trip7** (entrée de gamme) vendu dans les deux devises → « à partir de »
  est toujours un prix réellement débitable ; les 3 passes sont listées au paywall.
- Devise par `island` (mq/gp → EUR, régions US → USD), 3 langues (FR/EN/ES).
- `WeekHub` est **lazy** (`React.lazy`, WorldMapView L20) → l'import `pricing.js`
  reste hors du chunk eager (vérifié : `wk-premium-price` présent dans
  `dist/assets/WeekHub-DizWvvDu.js`, **0 occurrence** dans `WorldMapView-*.js`).

## 4. Preuves (toutes réelles, reproductibles)

### 4.1 Rendu avant/après — `node scripts/weekhub-audit-shots.mjs` (6 variantes)

| Variante | AVANT (exit 1) | APRÈS (exit 0) |
|---|---|---|
| mobile-fr-eur | `priceText=null`, `ctaContainsPrice=false`, `errors=[]` | `"À partir de 7,99 € · paiement unique, sans abonnement"`, visible, `ctaContainsPrice=true` |
| mobile-en-usd | idem | `"From $8.99 · one-time payment, no subscription"` |
| mobile-es-eur | idem | `"Desde 7,99 € · pago único, sin suscripción"` |
| desktop-fr-eur | idem | idem FR, boîte 451 px de large |
| mobile-premium-hidden | `ok=true` (aucun prix, aucune carte) | `ok=true`, captures **byte-identiques** (198601 o) |
| mobile-whcta-rollback | `ok=true` (aucun prix, aucune carte) | `ok=true`, captures **byte-identiques** (198601 o) |

`errors=[]` sur les 12 exécutions (console propre). Le bouton grandit de 119 → 159 px
sur mobile FR : la place du prix est réellement prise, pas masquée.
Artefacts : `…/Temp/opencode/weekhub-before/` et `…/weekhub-after/` (PNG + fullpage).

### 4.2 Gate de ship

| Épreuve | Résultat |
|---|---|
| `npm run build` | **exit 0** |
| Budget bundle | **215002 / 215040 o** gzip (≤ 210 Ko) — Δ **+35 o** vs référence `main` 214967 = renommage du hash du chunk lazy (`WeekHub-*.js` embarqué dans WorldMapView). WeekHub était déjà hors eager avant le correctif : **aucun coût de chemin critique ajouté par V-01** |
| Smoke funnel (`scripts/ux-smoke.mjs`) | `FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]` — exit 0 |
| `npx playwright test` (suite complète) | **exit 0** |
| `npm test` | **219/219 OK** |

### 4.3 Verrous ajoutés

- `tests/unit/weekhub-premium-price.test.cjs` — le prix est dérivé de
  `passBaseCents`/`formatCents` (aucun littéral monétaire), 3 langues, dans le CTA,
  couvert par `showWhCta` (donc par `?whcta=0`).
- `tests/e2e/weekhub-premium-price.spec.ts` — **verrou de non-exposition** : en
  gratuit sur la prod buildée, 0 pastille digest, 0 dialog, 0 `wk-premium-price`,
  `errors=[]`. Le test « prix annoncé » est `test.skip` **documenté** : il
  s'activera avec V-02 (ouverture de l'entrée hub aux gratuits) — pas de fausse
  preuve verte en attendant.

## 5. Rollback

`?whcta=0` — flag **existant** de la carte, couvre le bloc CTA entier **y compris la
ligne de prix** (la ligne est rendue DANS le bouton). Preuve : variante
`mobile-whcta-rollback` = identique avant/après. Aucun nouveau flag, aucun fichier
de FeatureFlag. Revert du commit si nécessaire.

## 6. Ce qui n'est PAS fait (périmètre tenu)

- **V-02 — hors périmètre V-01** : ouvrir l'entrée hub aux gratuits est une
  décision de **data-gating** (la carte vend la prévision J+1..J+6, réservée aux
  abonnés). C'est une mission produit/data séparée, à trancher avec preuve
  d'usage — pas un effet de bord d'un correctif CRO.
- Aucun merge, aucun déploiement (verrou SG-P1-001 `NOT_PROVEN` ; merge = deploy
  auto dans ce repo).
- Zones interdites intactes : `src/PremiumModal.jsx`, `workers/sg-payments/*`,
  `src/Sargasses_PROD.jsx`, `scripts/automation/*`, `.ai/*` — aucune ligne touchée.

## 7. Environnement partagé (transparence)

Poste multi-agents : les ports **5173** (dev) et **4173** (preview) sont tenus par
d'autres agents (`sargagame-base-check`, `factory/sargagame-main`). Premiers
artefacts obtenus par erreur contre **leur** build (fallback SPA, `504 Outdated
Optimize Dep` : le `node_modules` junctionné partage le cache `.vite`).
Mesures reprises sur des serveurs dédiés à la mission :

- dev **5199** avec **cache privé** (`vite.harness.config.mjs`, cache hors dépôt +
  exclusion des deps node-only `playwright*`) ;
- preview **4174**, vérifié servir **mon** dist (`index-LMSnEcZL.js` au rendez-vous) ;
- `playwright.config.ts` : `PREVIEW_URL` pilote désormais aussi le `webServer` —
  sinon `reuseExistingServer` réutilise le serveur d'un autre agent = tests contre
  le mauvais build = fausse preuve verte.

## 8. Fichiers

| Fichier | Rôle |
|---|---|
| `src/WeekHub.jsx` | correctif (prix dérivé, 3 langues, dans le CTA) |
| `tests/unit/weekhub-premium-price.test.cjs` | verrou source |
| `tests/e2e/weekhub-premium-price.spec.ts` | verrou non-exposition (+test skip documenté) |
| `tests/harness/weekhub-premium-harness.{html,jsx}` | rendu du vrai composant (dev-only, hors bundle) |
| `scripts/weekhub-audit-shots.mjs` | audit captures + assertions `getComputedStyle()` |
| `vite.harness.config.mjs` | config dev dédiée (cache privé) |
| `playwright.config.ts` | `PREVIEW_URL` pilote baseURL **et** webServer |
| ce fichier | preuve + traçabilité |