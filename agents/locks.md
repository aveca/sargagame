# Verrous

Un scope `active` dont `expires` est dans le futur est pris. Ne pas le reprendre. Résultat publié sur GitHub, pas dans un outil privé.

| id | scope | agent | branch | status | expires | result |
|---|---|---|---|---|---|---|
| 20261107-sg-payments-deploy | sg-payments deploy | y | — | done | 2026-11-07T16:04:00Z | Libéré. Migrations 002–008 appliquées (001 déjà présente). Worker version 382, déploiement `08f46a03-ccff-437f-9cdd-1bb4d9be9c39` à 100 %. Achat réel non validé. |
| 20261107-agent-state | agent-state | cursor-cloud | cursor/agent-state-launch-bbee | done | 2026-11-08T18:00:00Z | #1352 mergée `bbd527b8`. Mise à jour suivante : verrou deploy tenu par y. |
| 20261107-sg-payments-1323 | sg-payments-fulfillment | cursor-cloud | fix/p0-worker-email-mollie-safety-20261106 | done | 2026-11-08T18:00:00Z | #1323 squash `0da0d417`. Déploiement réservé à y. #1294 non fusionnée. |
| 20261107-redact-1287 | next-session-redaction | cursor-cloud | security/redact-next-session-live-mollie-20261105 | done | 2026-11-08T18:00:00Z | #1287 mergée `18cb16d7`. Valeur de clé non recopiée. |
| 20261107-paylink-urls | paylink-url-swap | cursor-cloud | cursor/paylink-url-swap-bbee | active | 2026-11-08T18:00:00Z | Brouillon #1353. URLs encore vides. Montants inchangés. |
| 20261107-sos-1328 | sos-return | cursor-cloud | fix/sos-mollie-return-pending-current-main-20261106 | done | 2026-11-08T18:00:00Z | #1328 mergée après `test-frontend` vert. #1136 non fusionnée. |
| 20261207-muse-integration-contract | .ai/muse/ contract | muse | muse/integration-contract-20261207 | done | 2026-12-08T18:00:00Z | QA indépendante PASS (3 corrections mineures appliquées). PR #1669 ouverte, commit distant 0489ea1b (commit local ac675ab, même contenu). Verrou libéré. |
| 20261207-previsions-landing | previsions-landing | muse-p0 | agent/coding/P0-previsions-landing-20261207c | done | 2026-12-08T12:00:00Z | PR #1673 mergée d51a522f 2026-12-07 23:12 UTC, déployée Pages 23:16:28Z, vérifiée en production (landing /previsions/ + rollback ?prev_az=0, navigateur réel 23:21–23:28 UTC). Preuve : run prod 47942053265, post-deploy-verify success. Cycle 1 clos. |
| 20261207-stale-verdict-display | previsions-stale-display | muse | agent/coding/SARG-CONTINUOUS-STALE-VERDICT-20261207-r2 | done | 2026-12-08T12:00:00Z | Libéré. PR #1682 mergée a2499339 (squash, CI 4/4 verte sur SHA exact 01be1942 : test-frontend, perf, lighthouse-report, GitGuardian). Déployée Pages 00:37:09Z (commit a2499339, success) ; version.json identique 6 domaines 00:38 UTC (b 85a354fe). PR #1680 fermée sans merge (supersédée après rebase). |
| 20261208-gate-datetime | scripts/lib/home-first.cjs (formatObservationHtml) + scripts/lib/offers-page.cjs + tests/unit/i18n-dates-offers.test.cjs + tests/unit/predeploy-satellite-freshness.test.cjs | opencode | agent/coding/SARG-GATE-DATETIME-20261208 | done | 2026-12-09T23:59:00Z | Gate predeploy débloqué (datetime machine-readable, preuve locale build+prepare-ftp+gate PASS) ; merge selon règle permanente si CI verte sur SHA exact. Verrou libéré. |
