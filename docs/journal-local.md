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
- PR : #2066 (ouverte ; mergée par SargaLocal-Cycle30 dès CI verte sur le SHA exact).
- KPI : heartbeat `%LOCALAPPDATA%\SargaAutomation\state\heartbeat.json` (runs cumulés) ; lecture J+7 le 2026-12-29.
