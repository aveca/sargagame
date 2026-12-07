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
| 20261207-previsions-landing | previsions-landing | muse-p0 | agent/coding/P0-previsions-landing-20261207c | done | 2026-12-08T12:00:00Z | PR de remplacement de #1672 (rebase sur main 81efc30a après merge #1669), CI à vérifier — merge après CI verte sur le SHA exact. Rollback ?prev_az=0. |
| 20261207-previsions-verdict | src/Sargasses_PROD.jsx (BeachSheetComic/HeroReco/DailyRecoStrip fresh gates) + tests/unit/beach-sheet-satellite-freshness.test.cjs | opencode | agent/coding/SARG-PREVISIONS-VERDICT-20261207 | done | 2026-12-08T23:59:00Z | PR #1677 : CI+Perf SUCCESS sur f44b764cd (runs 47947783398/47947788589), merge selon règle permanente 2026-12-07 (SHA exact vert, rollback revert). Verrou libéré au merge. |
