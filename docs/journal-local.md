# Journal local (agent local ↔ Muse)

Une entrée par front : date, front, PR, preuve live, KPI + date de lecture J+7.

## 2026-12-22

### Front : exclusion des paiements de test `test-mollie-*` des métriques de conversion
- Branche : `local/paywall-test-events-exclusion-20261222` (base origin/main @ 2ebc5cef8)
- Changement : `src/Sargasses_PROD.jsx` — `track()` sort si `params.session_id` commence par `test-mollie-` (convention e2e). Vrais IDs Mollie = `tr_*`, jamais exclus.
- Test : `tests/unit/test-payment-events-exclusion.test.cjs` (garde sur le bon champ, avant toute émission, vrai ID conservé, convention e2e verrouillée).
- PR : à compléter.
- Preuve live : à compléter.
- KPI : part des `sg_conversion` issus de paiements de test dans analytics_events → cible 0 % ; lecture J+7 le 2026-12-29.
