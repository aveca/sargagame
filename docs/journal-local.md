# Journal local (agent local ↔ Muse)

Une entrée par front : date, front, PR, preuve live, KPI + date de lecture J+7.

## 2026-12-22

### Front : exclusion des paiements de test `test-mollie-*` des métriques de conversion
- Branche : `local/paywall-test-events-exclusion-20261222`
- Changement : `src/Sargasses_PROD.jsx` — `track()` sort si `params.session_id` commence par `test-mollie-` (convention e2e). Vrais IDs Mollie = `tr_*`, jamais exclus.
- Test : `tests/unit/test-payment-events-exclusion.test.cjs`.
- PR : #2065 — **mergée 2026-12-22T18:55:56Z**, merge commit `26d062575`, 5 checks verts sur le SHA exact.
- Preuve live : déploiement du SHA `26d062575` **success** (run 51142198303) ; garde `test-mollie-` **présente dans le bundle servi** `assets/index-BMh1joL8.js` (535 Ko) de sargasses-martinique.com.
- KPI : part des `sg_conversion` issus de paiements de test → cible 0 % ; lecture J+7 le 2026-12-29.

### Front : inspection réelle du parcours paywall (captures, jusqu'avant paiement)
- Outillage livré : `scripts/local-automation/capture-paywall.cjs`, `diagnose-paywall.cjs`, `journey-paywall.cjs` (Playwright, lecture seule).
- Constat : desktop et mobile 390 px rendent la modale (`sg-v2-paywall-panel`) sans défaut visible ; CTA 30 jours → écran d'activation Mollie propre ; « 650+ » sourcé (`__COMMUNITY__`, leads réels). Aucun changement fabriqué : pas de défaut prouvé = pas de correctif.
- Captures : `%LOCALAPPDATA%\SargaAutomation\captures\avant-*`.

### Front : automatisation continue locale Windows (5 tâches planifiées)
- Branche : `local/windows-continuous-tasks-20261222`
- Changement : `scripts/local-automation/` (lib état/verrou + 5 scripts + installeur) ; tâches `SargaLocal-Cycle30`, `-HealthHourly`, `-PublishHourly`, `-Guard10`, `-KPI08`.
- Preuve d'exécution (Get-ScheduledTaskInfo, 2026-12-22 14:58 locale) : Cycle30=0, HealthHourly=0, PublishHourly=0, Guard10=0, KPI08=1 (NOT_VERIFIED : identifiants Supabase absents de l'environnement local — aucun chiffre inventé).
- PR : #2066 — **mergée 2026-12-22T19:11:09Z**, merge commit `ea3e80eb5` (5 checks verts sur le SHA exact).
- KPI : heartbeat `%LOCALAPPDATA%\SargaAutomation\state\heartbeat.json` (runs cumulés) ; lecture J+7 le 2026-12-29.

### Front : accès lecture prouvés + mesure fraîche du tunnel + enquête Apple Pay (lecture seule)
- Accès prouvés par une lecture réelle (aucun secret affiché) : **Supabase** (`analytics_events` en agrégats, `payment_grants` = 3) ; **Cloudflare** (7 zones `active` : les 6 domaines sargasses + bot-wow.com) ; **Stripe LIVE** BOT-WOW `acct_1UZwjERnrMmUAHDt` : **0 charge** (`has_more=false`, aucune PII).
- Tunnel 7 j (nombre d'événements) : `sg_session_start` 9 421 · `sg_premium_modal_open` 1 605 · `sg_pass_cta` 34 · `sg_checkout_started` 11 · `sg_pay_onsite_open` 5 · `sg_pay_onsite_error` 0 · `sg_payment_failed` 0 · `sg_conversion` **0**.
- Par source (ouvertures → clics CTA) : **`map_stale_offer` 1 091 → 6 (0,55 %)** [déjà le front « cycle fuite stale » de Muse, ne pas doubler] ; `home_hero_v2` 45 → 21 (46,7 %) ; `deeplink` 217 → 3 ; `value_moment_verdict` 161 → **0** ; `alertes_landing` 23 → 0 ; `deeplink_landing_pass` 21 → 0 ; `banner_persistent` 7 → 2 ; `beach_sheet` 7 → 0.
- Apple Pay (lecture seule, aucun déploiement) : `.well-known/apple-developer-merchantid-domain-association` répond **200 en HTTPS public sur les 6 domaines** ; contenu hex-JSON `{"pspId":"D9C7F701…","version":1,"createdOn":2024-05-08,"signature":…}` avec le pspId Mollie. Procédure Mollie officielle : fichier public sur le domaine + Apple Pay activé sur le profil du site dans le dashboard Mollie. **Correctif fichier proposé : aucun** (déjà conforme) ; action restante = dashboard Mollie (Yacov). Risque/rollback : sans objet tant qu'aucun déploiement.
- KPI J+7 (2026-12-29) : `map_stale_offer` modal→CTA (baseline 0,55 %), `value_moment_verdict` (0 %), `home_hero_v2` (46,7 %), `sg_conversion` (0).

### Front : isolement du déploiement du Worker paiement `sg-payments` (P0)
- Branche : `local/isolate-sg-payments-deploy-20261222` ; base `origin/main` @ `7248c0305`.
- Cause racine : job `deploy-sg-payments` dans `cloudflare-production.yml` (sans détection de changement) ; le run `51190519906` l'a exécuté sur un simple merge front (#2090).
- Correctif : job retiré du parcours front ; workflow isolé `.github/workflows/sg-payments.yml` (push `workers/sg-payments/**` → dry-run seulement ; déploiement réel = dispatch + confirmation + `vars.CLOUDFLARE_DEPLOY_ENABLED`) ; contrat `tests/unit/sg-payments-deploy-isolation.test.cjs`.
- Tests locaux : 12/12 verts (nouveau contrat + 11 contrats existants du workflow).
- PR : #2093 — **MERGÉE 2026-12-23T05:18:04Z** (`20ac91b96`) après validation fondateur ; `SargaLocal-Cycle30` réactivée et `SargaSession-Autonome` reprise (1 h).
- Preuve live : run de production `51254886683` (SHA `20ac91b96`) → **0 occurrence `sg-payments`** (contre 1 job exécuté dans `51190519906`).
- Rollback : `git revert` du commit de merge ; le parcours front reprend tel quel (aucune donnée ni secret touché).

### Front : retrait de la réécriture des secrets paiement à chaque livraison front
- Branche : `local/no-secret-rewrite-20261223` ; base `origin/main` (post-#2093).
- Décision fondateur 2026-12-23 : les secrets paiement vivent au dashboard Cloudflare.
- Changement : `cloudflare-production.yml` — étape `Configure Worker secrets` retirée (`wrangler secret put` ×3) et `MOLLIE_API_KEY` / `SUPABASE_SERVICE_KEY` retirés de l'environnement du job `deploy`. `MOLLIE_WEBHOOK_SECRET` conservé : requis par `scripts/write-mollie-config.cjs` (config PHP, pas un secret Worker).
- Tests : `tests/unit/no-worker-secret-rewrite.test.cjs` (nouveau) + garde-fou `autopilot-bridge-paths-ignore` inversé (l'étape ne doit plus exister) ; 13/13 contrats workflow verts.
- PR : **#2114 — MERGÉE 2026-12-23T05:25:25Z** (`c8fdd9cd4`) ; aucun déploiement paiement, aucune valeur de secret affichée.
- Preuve live : run de production `51256052566` (SHA `c8fdd9cd4`) → **0 occurrence « Configure Worker secrets »** et 0 `sg-payments`.
- KPI : aucun secret réécrit sur les 6 Workers régionaux à J+7 (lecture 30 déc).

### Front : parcours d'achat unique sur /offres/ vers /premium/
- Branche : `local/offres-single-path-20261223` ; décision fondateur « unifie » 2026-12-23.
- Changement : cartes B2C de `scripts/lib/offers-page.cjs` et `public/offres/index.html` → `/premium/` (récap + email + Mollie) ; prix affichés et CTA Pro inchangés.
- Tests : 16 contrats `buildOffersPage` + `price-parity` verts ; non-déclenchement du lien caisse direct verrouillé.
- PR : **#2116 — MERGÉE 2026-12-23T05:36:31Z** (`2fd02a40`) ; déploiement production success.
- Vérif live navigateur réel : `scripts/local-automation/verify-offres-6domains.cjs` → **12/12 PASS** (6 domaines × desktop 1280 + mobile 390 : /offres/ → /premium/, email + bouton Mollie, arrêt AVANT paiement).
- KPI J+7 (2026-12-30) : clics CTA /offres/ → /premium/ et `sg_checkout_started` source `premium_page` ; baseline `sg_pass_cta` 34/7 j.

### Audit playbook conversion (2026-12-23) + données fraîches value-moment
- `/premium/` (chemin unique depuis #2116), navigateur réel mobile 390 + desktop : après sélection d'un pass, le point de décision affiche « Payer 7,99 € — accès 7 jours », champ email de livraison, « Paiement sécurisé Mollie » → conforme playbook (récap exact, une fois, livraison). Aucun défaut prouvé → aucun changement fabriqué.
- `value_moment_verdict` (7 j) : 240 ouvertures, variante A/B `ab_pw_value_moment` = 1 uniquement ; clics `sg_pass_cta` par variante (toutes sources) : variante 0 = 39, variante 1 = 4. Échantillon petit et attribution par variante non propre → expérience possiblement pilotée par Muse, NE PAS tuer sans leurs données. À relire J+7.
- Journal clobbéré plusieurs fois par des merges de branches anciennes : les entrées ci-dessus sont rétablies ; préférer des PR journal immédiates.
