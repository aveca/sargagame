# NEXT_SESSION — sargagame

---

> **🎯 2026-12-30 — MACHINE À VENTES DÉPLOYÉE ✅**
>
> **Worker sg-payments déployé en production** (branche `feat/sales-mvp`, commit `9fead6400`) :
> - Version ID : `375d6dd4-23f2-4bd5-aa95-58ed42cad130`
> - URL : `https://sg-payments.m4ngo.workers.dev`
> - Routes actives sur les 6 domaines : `/api/mollie-webhook`, `/api/stripe-webhook`, `/api/mollie-pay`, `/api/mollie-return`, `/api/stripe-status`, `/api/stripe-track` (toutes HTTP 200 vérifiées)
> - `mollie-health` : `{"ok":true,"routes":48}`
>
> **Assets de vente créés** (dossier `sales/`) :
> - `sales/pages/` : 6 pages de vente statiques (7j 7,99€ / 30j 14,99€ / Saison 24,99€ + CTA Premium/Pro) — à déployer sur chaque domaine
> - `sales/emails/` : templates confirmation-pass.html, confirmation-pro.html (sans envoi réel sans clés)
> - `sales/webhooks/` : handlers Stripe + Mollie (structure, clés via env uniquement)
> - `sales/sales-orchestrator.cjs` : rapport lecture seule des canaux
> - `scripts/deploy-sales.mjs` : script unifié (`--check` / `--prepare` / `--deploy`)
> - `STRATEGIE_VENTES.md` + `SALES_CROSS_PROJECT.md` : stratégie et synergie BOT-WOW × Sargagame
>
> **Garde-fous respectés** : aucun secret en dur (wrangler secrets/dashboard), SLA 900 min et stale 2160 min inchangés, aucun schtasks, déploiement manuel après validation.
>
> **Prochaines actions** :
> 1. Déployer les 6 pages `sales/pages/sales-<domaine>.html` sur chaque domaine (copie statique / FTP / hébergement domaine)
> 2. Tester un vrai paiement Mollie (mode test → live) sur un domaine, vérifier `/merci/` et l'email de confirmation
> 3. Merger `feat/sales-mvp` sur `main` après validation humaine
> 4. Déployer BOT-WOW (buy.html déjà en production avec Stripe Payment Links Planner 9€ / Studio 29€)

---


> **🎯 2026-12-18 — ALERTE ÉCHECS DE PAIEMENT (traçés, jamais lus → email fondateur) ✅**
>
> **Les 14 échecs de paiement du 2026-12-09 (HTTP 400 Mollie) étaient écrits dans `analytics_events` et lus par PERSONNE.** Livré : `scripts/automation/payment-failure-watch.cjs` + étape dans `daily-copernicus.yml` (4 runs/jour, fenêtre 12 h, `--send` en planifié, DRY-RUN sur dispatch) + verrou `tests/unit/payment-failure-watch.test.cjs` (80 assertions).
> - **Lecture seule** : SELECT PostgREST sur `analytics_events` (fenêtre `--hours`, limite de lignes). Aucune clé de caisse dans l'étape (`MOLLIE_API_KEY` / `STRIPE_SECRET_KEY` absents) → le script ne peut ni débiter, ni créer un paiement, ni révoquer un accès. Aucun prix, aucun secret, aucune donnée de prod versionnée.
> - **RGPD by design** : dédup par empreinte SHA-256 (16 hex) de l'`id` d'événement (état = empreintes + horodatages seulement) ; liste blanche de champs (`plan`, `provider`, `method`, `http_status`, `reason`) — `sid` / `hostname` / `source` / `message` / `email` jetés avant tout rendu, `reason` assaini (email et longs numéros masqués).
> - **1er run = ligne de base** (grâce d'installation) : les échecs déjà dans la fenêtre sont comptés, pas envoyés. **Échec bruyant** sans clé Supabase (exit 1) ; l'état n'avance qu'après un envoi SMTP réussi.
> - **Preuves** : 9 mutations appliquées au script ET au workflow, toutes détectées par le test ; suite 394/397 (les 3 échecs sont les préexistants, reproduits sur `origin/main` vierge) ; GitGuardian OK.
> - **Prochaine action** : au premier run planifié, confirmer l'arrivée de l'email fondateur (`[Sargasses] Paiement : …`) et l'écriture de `data/payment-failure-watch-seen.json` (gitignoré). Vérifier aussi qu'aucun doublon ne part au run suivant.

---

> **🎯 2026-12-18 — RELANCE CHECKOUT REMISE EN MARCHE (0 destinataire → 20) ✅**
>
> **Mission « Confiance + relance au checkout » — 2 défauts prouvés par reproduction, réparés, vérifiés en dry-run live.**
> - **PR #1929** (branche `agent/growth/cart-recovery-subscriber-scope`, commit `a2ec173b4`) : CI 5/5 verte sur le SHA, mergée auto sur `main` (`23be67fef`). 3 fichiers : `scripts/automation/recover-abandoned-cart.cjs`, `.github/workflows/sales-lifecycle-emails.yml`, `tests/unit/cart-recovery-subscriber-scope.test.cjs`.
> - **Défaut 1 — `ReferenceError: paidH is not defined`** : `paidH` (emails AYANT payé) était déclaré dans le `try` du bloc Mollie puis lu dans le bloc SUBSCRIBERS → la relance email-only entière était perdue en silence dès que Mollie échouait. Portée remontée hors du `try` ; fail-open inchangé.
> - **Défaut 2 — 0 destinataire en CI** : `data/subscribers.json` est gitignoré (RGPD) et AUCUN workflow ne le remplissait → les 3 sources de relance ne trouvaient personne (log du run du 2026-12-17, mode SEND : `Leads à relancer : 0`). Step `fetch-subscribers.cjs` ajouté AVANT la relance (secret `GOOGLE_SERVICE_ACCOUNT_JSON` déjà au dépôt, `continue-on-error`).
> - **Preuve live (run `50193286979`, dispatch manuel `job=checkout send=false` → DRY-RUN, 0 email envoyé)** : `Saved 375 unique subscribers (658 total rows)` puis `Subscribers email-only abandonnés : 19` + `Mollie paniers abandonnés : 1` → **`Leads à relancer : 20 { abandoned: 20 }`**.
> - **Gate** : suite unitaire 393/396 OK ; les 3 échecs (`home-faq-schema-not-inherited`, `reliability-page-capture-email-contract`, `sitemap-gp-canonical`) **reproduits sur `origin/main` vierge via `git stash`** → préexistants (`dist/` + encodage `sg_email`), hors périmètre.
> - **Prochaine action** : surveiller le PREMIER envoi réel au run planifié (cron `30 14 * * *`, `--send` automatique) → `data/cart-recovery-sent.json` qui se remplit + 1re ligne de conversion dans Supabase/D1. Aucun prix, chemin argent, `dist/`, secret ou PII touché.
>
---

> **🎯 2026-12-16 — DÉPLOIEMENT GUADELOUPE (GP) TERMINÉ ✅**
>
> **Mission SG-P1-001 — Fix CI/CD matrix + redéploiement GP** : workflow `cloudflare-production.yml` corrigé.
> - Cause racine : job `verify-fleet` n'avait ni `strategy.matrix` (donc `matrix.region` indéfini) ni `resolve-regions` dans ses `needs` → `fromJson(needs.resolve-regions.outputs.regionsJson)` recevait une chaîne vide → `Newtonsoft.Json.JsonReaderException` → job rouge.
> - Fix : supprimé l'`if: contains(fromJson(needs.resolve-regions.outputs.regionsJson), matrix.region)` de l'étape verify-fleet (job-level `if` gère déjà le gating production/deploy).
> - PR #1896 (branche `agent/coding/SARG-FIX-PRODUCTION-MATRIX`, commit `d6d0fde7a`) : CI 5/5 verte, mergeée sur `main`.
> - `workflow_dispatch region=gp` → run #49730643836 : **TOUS LES JOBS VERTS** dont `verify-fleet`, `deploy (gp)`, `deploy-pages (gp)`, `post-deploy-verify`, `certification-gate`.
> - Contrôle live : `https://sargasses-guadeloupe.com/` → HTTP 200 ; `version.json` → `v221`, `worker: "gp"`.
> - Les 5 autres régions (mq, florida, puntacana, rivieramaya, tulum) : builds skippés, aucun deploy, non touchées (conforme contrainte issue #1889).
> - Aucun prix, checkout, paiement, secret, PII, donnée de prod modifié. Aucune nouvelle dépendance.
>
> **Prochaine action recommandée** : lancer le cycle gamification (Carnet du Veilleur, holdout `?gamif=0`, mesure J7/J30).
>
---

> **🎯 2026-12-02 — ÉTAT COURANT (reprendre ICI avant tout le reste)**
>
> **Handoff complet et détaillé : `.ai/current_state.md`** (entrée en tête datée du 2026-12-02) + `.ai/bugs.md` + `.ai/changelog.md` + `.ai/tasks.md` (TASK-P1-014 SUITE 6). Cette section n'est qu'un pointeur ; ne pas coder sans lire les 4 fichiers.
>
> **Livré depuis la dernière lecture (commit `2e176f605`)** : **BUG-2026-019 = CORRIGÉ, voie 1 « câbler »** (décision fondateur « câble tout ce qui n'est pas câblé ») — l'alerte premium « ta plage bascule » était vendue au paywall et **jamais envoyée** : le seul déclenchement automatique en prod (`--morning-brief`, cron 11h57 UTC) faisait `return` AVANT `detectChanges`. `sendFavoriteChangeAlerts` est maintenant appelée APRÈS le brief (garde-fou fraîcheur 900 min conservé → Florida hors SLA = 0 envoi ; try par région ; ciblage `fav_<id>` OR **ET** `sg_premium=1` inchangé) ; dédup factorisée en helpers partagés ; workflow `morning-brief.yml` persiste la trace via `actions/cache` (aucun commit git — un push sur `main` aurait déclenché un déploiement prod complet chaque matin). Verrou neuf `tests/unit/bug-2026-019-premium-favorite-alert.test.cjs` (run 1 = 6 changements + 6 pushes ciblés tentés ; run 2 même jour = 0 renvoi ; brief quotidien préservé). Gate vert : 226/226 tests, build exit 0, 208,1/210 Ko, smoke 4 tokens. **Recette terrain restante** : constater ≥ 1 push segmenté `sg_premium` sur `notifications-sent.json` au premier run planifié lors d'une bascule réelle.
>
> **Aussi livré (commit `eb27c790a`)** : **TASK-P1-001 = purge des A/B morts RÉELLEMENT faite** — il ne restait que 2 tirages gelés (`pw_proof`, `pw_calm`, retirés avec défauts identiques au gelé, `catch()` aligné), 1 entrée freeze `null` dangereuse (`pw_pass_seq` supprimée) et 2 événements fantômes (allowlist nettoyée). Rollbacks `?pwproof=1/0` et `?pwcalm=1/0` conservés. Verrou neuf `tests/unit/ab-purge-tirages-morts.test.cjs`. **Écart assumé à arbitrer** : entrées freeze `"pw_beat": "beat"` / `"pw_freshness": "control"` gardées en filet anti-régression (les retirer = risque de bras perdu, gain nul).
>
> **Nouveau bug trouvé au passage — BUG-2026-021 (P2)** : **HomeHeroV2 est déployé mais ÉTEINT en production depuis sa naissance** — `home_hero_v2` n'a AUCUNE entrée dans `AB_FREEZE_MAP`, donc `abVariant` retourne `variants[0]` = `"control"` en toutes circonstances ⇒ le hero ne s'affiche jamais hors `?homeherov2=1`, et les 3 événements `sg_home_hero_*` ne sont jamais émis. Cause racine git : `854ee87dc` (naissance, « 10% rollout », poids `[.9,.1]`) **sans entrée freeze** ⇒ mort-né ; `650acf59d` passe les poids à `[0,1]` (intention 100 % hero) ⇒ résultat réel 100 % control. Le commentaire `Sargasses_PROD.jsx:11626` dit encore « 10 % ». Arbitrage (1 ligne, change le premier écran de 100 % des visiteurs) : entrée `"hero"` (exécute `[0,1]`) / `null` (test actif) / poids `[.9,.1]` + `null` (mesure réelle) — + réaligner le commentaire.
>
> **Prochaine action = arbitrages fondateur (bloquants, money-path)** :
> 1. **BUG-2026-020 (P2 LATENT, révisé le 2026-12-02 — AUCUNE porte naturelle en prod)** — recensement exhaustif des émissions des 8 sources hot (`grep` sur `src/`) : 4 sources sans aucun site d'émission (`forecast_lock`/`forecast_cta`/`forecast_scrub`/`beach_dive_footer`), `forecast_beat` intercepté par le paywall gate du 2026-11-27 (`Sargasses_PROD.jsx:3397`, CTA du gate = source non hot `forecast_gate`), `list_forecast_lock` mort (`BottomNav` non rendu, `view` figé à `"map" l.11625`), `rel_hot_cta`/`urgency_banner` cantonnés à la fiche de repli ErrBound (`BeachSheet` :4832-5564, rendu uniquement si `BeachSheetComic` plante ; la fiche vivante n'émet que `beach_sheet` non hot, et `?beachdive=0` n'est plus lu nulle part). Parcours navigateur réel (`?fcup=1&pwhot=1` → Plage des Salines) : fiche vivante SANS badge ni bandeau chaud. L'incohérence action/promesse du CTA (`:2910` `startCheckout("monthly","hot_intent")` vs `:2917` « Pass dès 7,99 € · paiement unique, sans abonnement ») reste un **défaut DORMANT** : 0 parcours nominal ne l'affiche. Options simplifiées : (b') corriger la copie incohérente du panneau dormant, (a') purger le code mort (sources + `BeachListView`/`BottomNav`) au prochain sprint. Recommandation agent : (b') puis (a'). Recâbler/éteindre = sans objet (aucune porte vivante).
> 2. **BUG-2026-021 (P2)** — activer le hero V2 (entrée freeze) ou abandonner le rollout, cf. ci-dessus.
> 3. **Écart TASK-P1-001** — confirmer ou ordonner le retrait des 2 entrées filet (`pw_beat`, `pw_freshness`).
>
> **BUG-2026-019 (P0) = RÉSOLU, plus d'arbitrage nécessaire** — voie 1 appliquée et verrouillée (commit `2e176f605`). Reste la recette terrain ci-dessus (non simulable en local : aucun envoi OneSignal réel n'a été déclenché).
>
> **Statut PR** : #1579 (`agent/ux/task-p1-014-compare-honesty`) — **CI 4/4 VERTE revérifiée explicitement sur `695f9b768`** (`test-frontend` + `perf` + `lighthouse-report` + `GitGuardian Security Checks`, toutes `success`), `mergeable=MERGEABLE`. Le travail de la mission est livré : comparatif Gratuit/Premium honnête (rollback `?premiumcompare=0`), a11y glyphes (`A11Y_ARIA_PROOF=PASS`), viewports réels (`VIEWPORT_PROOF=PASS` 320/390/1280), budget 208,1 ≤ 210 Ko, smoke 4 tokens. **Le head a depuis avancé** (`2e176f605` = correctif BUG-2026-019 + verrou) : revérifier CI 4/4 sur ce SHA, puis merger.
>
> **Aucun prix touché, aucun code money-path modifié** : les bugs ci-dessus sont des constats d'audit documentés, pas des corrections ; la purge TASK-P1-001 ne touches que du code A/B (0 money-path, 0 prix).

---

> **🎯 2026-07-30 — PAYMENT FLOW FIX + UI IMPROVEMENTS** (historique conservé)

### 2026-07-30 — Mollie payment flow fixes and checkout UI improvements

#### Bugs fixed
1. **mollie.php `payment_status` action** — Added `terminal` field to response for canceled/expired/failed statuses. Previously only `paid`/`settled` was handled; other statuses fell through silently.
2. **PremiumModal.jsx doSubscribe error classification** — Added user-friendly error messages for common Mollie API errors: Unauthorized (API key issues), price tampering, double checkout, and generic failures. Previously raw error strings were shown to users.
3. **PremiumModal.jsx walletRedirect error classification** — Same error classification applied to wallet redirect path (Apple Pay fallback, Google Pay).
4. **PremiumModal.jsx terminal status handling** — Added proper handling for Mollie terminal statuses (canceled, expired, failed) in both doSubscribe non-3DS path and walletRedirect path. Users now see specific messages like "Paiement annulé" instead of generic "Paiement impossible".
5. **Sargasses_PROD.jsx mollie_return handler** — Added terminal status detection in the payment polling loop. If Mollie reports a terminal failure status (canceled/expired/failed) during polling, the flow immediately redirects to `?payment_failed=1` instead of waiting for all 3 retry attempts.
6. **PremiumModal.jsx redirecting UI** — Added visual "redirecting to Mollie" overlay with spinner and "Ne ferme pas cette page" message when `payRedirecting` state is true.

#### UI improvements
- **Better error messages**: Mollie API errors are now classified and shown as user-friendly French/English/Spanish messages instead of raw technical strings
- **Redirecting feedback**: Visual indicator when user is being redirected to Mollie hosted checkout
- **Terminal status handling**: Users see specific messages for canceled/expired/failed payments instead of generic errors
- **Consistent error classification**: Same error taxonomy applied to doSubscribe, walletRedirect, and applePay paths

#### Files modified
- `public/api/mollie.php` — Added `terminal` field to payment_status response
- `src/PremiumModal.jsx` — Error classification, terminal status handling, redirecting UI
- `src/Sargasses_PROD.jsx` — Terminal status detection in mollie_return handler

#### Tests
- `npm run build` ✅
- `node scripts/check-bundle-budget.cjs` ✅ (202.6 Ko gzip ≤ 210 Ko)
- `php -l public/api/mollie.php` ✅
- `php -l public/api/mollie-lib.php` ✅
- `php -l public/api/mollie-webhook.php` ✅
- `php -l public/api/create-checkout.php` ✅
- `node scripts/ux-smoke.mjs` ✅ (FUNNEL_REACHED=map+fiche+paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[])
- `node scripts/run-tests.cjs` ✅ (38+38+16+14 regions/orientation pass, 0 fail)

#### Remaining issues
- **webhook_secret not configured**: `mollie-config.php` has `webhook_secret` commented out → webhook signature verification is fail-open. Needs to be set in the server config via `mollie-config.php` on the FTP deploy.
- **Mollie credential exposure**: a LIVE-key value was previously copied into this note. The literal has been removed from the current file; `mollie-config.php` is excluded by `.gitignore`, but that does not erase prior Git history. Treat the credential as compromised until an approved rotation/revocation is confirmed.
- **PremiumModal.jsx complexity**: The file is now ~3353 lines with many A/B test variants. Consider splitting into smaller modules for long-term maintainability.
- **No dedicated payment success/cancel/error pages**: The app uses query parameters and generic error handling. Dedicated pages would improve the UX.
- **Playwright E2E testing**: Could not run Playwright tests locally (preview server not persistent in this environment). Should be run in CI or locally with `npx playwright test`.
- **Florida region test warning**: `[regions] ⚠️ florida.json ignorée (invalide, non-core)` — appears to be a stale warning from a previous data format; all 20 Florida beaches currently have correct `island: "florida"`.

#### 2026-07-31 — Payment flow error classification bug fix

#### Bugs fixed
1. **PremiumModal.jsx `doSubscribe` error fallback (line 1709)** — `msg` was undefined in the `doSubscribe` try-block scope (it only exists in the `catch(e)` block). The `else` branch for unknown Mollie API errors unconditionally fell through to the generic "Paiement impossible" French message instead of showing the actual server error. Fixed by replacing `msg` with `errMsg` so the real server error is shown as fallback. This affects users who see a non-matching Mollie API error — they now get the actual error string instead of a misleading generic message.

#### Previous session history

### Previous ROOT CAUSES (documented in prior sessions)
- mollie.php PHP fatal from `$payment->id` before creation
- retryCtx crash in B2BModal
- Mollie PHP SDK not installed on server
- Server config array vs constants mismatch
- getCheckoutUrl property vs method
- Wallet payment fixes (cur field, paymentMethod, subscriptionId)
- `msg` undefined in doSubscribe error fallback (2026-07-31)

### Deploy status
- Martinique ✅ fast deploy — build v218
- Guadeloupe ✅ fast deploy — build v218
- Florida / Punta Cana / Riviera Maya — FTP fallback (slow, incomplete)
- Barbados — no FTP credentials configured

### 2026-12-31 — P0 money-path (gate humain en attente)
PR `fix/p0-grant-without-email-stale-clock` (non mergée, Worker NON déployé) :
grant B2C créé dès le webhook même sans email (rattaché ensuite, plus de
`paid_no_grant`), horloge du pass compensée/prolongée pendant les pannes
satellite ≥36 h, catalogue backfill aligné prod + historique borné 2026-11-09.
Tests verts : mollie-postpay-email (67), backfill-failclosed (46),
durable-fulfillment (59), offer-resolution (107), price-parity, adapters (52),
customer-space (63), paid-webhook-e2e (95).
**Décision attendue du fondateur** : (1) relire/merger la PR, (2) déployer
sg-payments via workflow_dispatch `deploy-sg-payments` (--keep-vars, rollback
documenté), (3) exécuter le runbook premier paiement réel LIVE (`.ai/runbooks/
b2c-first-real-payment-verification.md`) pour passer la certification de
NOT_PROVEN à prouvé. Aucun prix modifié par cette PR.