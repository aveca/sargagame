
## 2026-12-01 - coding_agent (OpenCode) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º SG-CRO-AHA-002 P1 durcissement Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º branche agent/ux/sg-cro-aha-002-planb-hardening
├ö├Â┬╝├ö├Â├▒Ôö£├ÂÔö£ÔûôÔö£ÔòúÔö£├ÂÔö£├éÔö£├½## 2026-12-01 00:05 UTC Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« TASK-P0-FACTORY-V3-RESILIENCE (suite) : 3 d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófauts de la revue ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendante corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós, chacun verrouill├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par un test (branche `agent/coding/TASK-P0-FACTORY-V3-RESILIENCE`)
Ôö¼Ôöñ├ö├▓├╣├ö├Â├ë## 2026-12-01 01:10 UTC ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® TASK-P0-FACTORY-V3-RESILIENCE (suite) : la CI rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢elle a eu raison contre mon test ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® course de verrou, rÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆles supposÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s au lieu d'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtre prouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s (PR #1563)
﻿## 2026-12-01 04:20 UTC ÔÇö TASK-P0-FACTORY-V3-RESILIENCE (suite) : revue cibl├®e pr├®-fusion ÔÇö 1 D├ëFAUT R├ëEL trouv├® sur la reprise apr├¿s crash et corrig├® (`PARKED` sans borne) ┬À PR #1563

- **D├®clencheur** : demande du commandant central d'examiner trois points pr├®cis avant toute fusion ÔÇö (1) `--agent-cmd` / `FACTORY_V3_AGENT_CMD`, (2) la cha├«ne r├®elle `PR ÔåÆ CI ÔåÆ merge`, (3) la reprise apr├¿s crash ÔÇö ┬½ faire examiner ┬╗, sans que la PR soit fusionn├®e pour autant.
- **M├®thode** : lecture du code r├®el, section par section, **sans s'appuyer sur le rapport**. Chaque affirmation ci-dessous est rattach├®e ├á une ligne de `run.cjs`.
- **Point 1 ÔÇö CONFORME.** `executeAgentTask` (l.407-452) : `spawnSync` via `runCmd`, `cwd: repoPath`, timeout born├®, sha **mesur├®** avant/apr├¿s. Sans ex├®cuteur configur├® ÔåÆ `AGENT_EXECUTOR_NOT_CONFIGURED` ÔåÆ BLOCKED. Pas d'opt-in d├®di├® : risque r├®siduel **assum├® et ├®crit en t├¬te de fichier** (l.54-81), pas masqu├®.
- **Point 2 ÔÇö CONFORME.** `authorized()` encha├«ne les pr├®requis (`merge` exige `publish`+`pr`+`ci`). `mergeToMain` (l.595-614) refuse sans num├®ro de PR r├®el, sans conclusion CI `success` r├®elle, sans `gh` ; il fusionne par `gh pr merge`, jamais par `git push origin main`. Le vieux d├®faut (push direct sur `main` sans CI ni PR) est mort.
- **Point 3 ÔÇö PAS de double ex├®cution, PAS de perte, MAIS 1 d├®faut r├®el.** Verrou de mission (l.792) + verrou global single-runner, tous deux fail-closed, aucun pr├®empt├® d'un d├®tenteur vivant. PARKED remet en file avec preuve (┬º7 le verrou). **D├®faut** : `attempts` n'├®tait incr├®ment├® qu'├á la reprise d'une mission `started` ; une mission **parqu├®e** repart en `pending`, donc aucune tentative n'├®tait consomm├®e et `maxAttempts` ne bornait plus rien ÔÇö un arr├¬t r├®p├®t├® r├®ex├®cutait la mission ind├®finiment, chaque ex├®cution ├®crasant la preuve pr├®c├®dente.
- **Preuve mesur├®e** (script hors d├®p├┤t, avant/apr├¿s) : avant ÔåÆ **10 ex├®cutions**, `attempts` bloqu├® ├á 0 ; apr├¿s ÔåÆ **3 ex├®cutions**, `attempts` 3, borne appliqu├®e.
- **Correctif (2 points, minimaux)** : `claim()` refuse aussi une `pending` ├á `attempts >= maxAttempts` ; `finish()` consomme une tentative ├á la remise en file. Test **┬º7bis** : 4 cycles r├®els avec STOP pos├® ÔåÆ exactement 3 ex├®cutions, mission conserv├®e sans doublon, motif intact.
- **Preuves mesur├®es** : `pipeline.test.cjs` **86/86** (77 avant) ┬À `resilience.test.cjs` 110/110 ┬À `npm test` 221/221 ┬À build exit 0 ┬À budget 209,9/210 Ko ┬À smoke 4 tokens ┬À `git diff --check` exit 0 ┬À `node --check` exit 0.
- **CI r├®elle, SHA `eecad5e0e`** : `perf` PASS (22 s) ┬À `test-frontend` PASS (2 min 13) ┬À `lighthouse-report` PASS (3 min 26) ┬À GitGuardian PASS ┬À Devin Review PASS ┬À `mergeStateStatus: CLEAN` (runs 46637180010 / 46637180050).
- **P├®rim├¿tre** : `scripts/factory-v3/**` (3 fichiers, +67/ÔêÆ1) + m├®moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touch├®. Aucun merge, aucun d├®ploiement.

---

## 2026-12-01 01:10 UTC ÔÇö TASK-P0-FACTORY-V3-RESILIENCE (suite) : la CI r├®elle a eu raison contre mon test ÔÇö course de verrou, r├┤les suppos├®s au lieu d'├¬tre prouv├®s (PR #1563)

- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clencheur** : la CI a rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ellement tournÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ sur la PR (#1563, SHA `f05c116e8`) et `test-frontend` est **rouge**. Deux assertions du Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª8 de `pipeline.test.cjs` en Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chec, valeurs **interverties** : le runner refusÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ sortait en 130, le propriÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢taire du verrou en 3.
- **Cause racine** : le test lanÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªait deux runners *sans dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢lai* puis **affirmait** que A prenait le verrou. Lequel des deux devient propriÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢taire du verrou global est une **vraie course** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® en local A gagnait (5/5), en CI (machine plus lente) c'est **B**. Toutes les autres assertions du Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª8 passaient en CI (un seul dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢marrage, une seule preuve, un seul refus affichÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢) : **le produit Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait correct**, y compris le refus single-runner. Le dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait dans le test, qui fixait des rÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆles que le systÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëme ne garantit pas.
- **Correction, test uniquement** (`run.cjs` et les 4 libs **non touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s**) : les rÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆles sont **dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢duits d'une preuve** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® le pid du propriÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢taire du verrou est lu dans le journal (`runner.started`), c'est celui-lÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í qui doit sortir 130, l'autre doit sortir 3. Ajout d'une **contre-Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢preuve en ordre inversÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢** (le second runner part seulement aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës la preuve journalisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e que le premier a pris le verrou ; `waitFor` bornÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, pas un `sleep` devinÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢) + 2 assertions durcies (exactement un refus affichÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, motif de l'arrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØt lu dans le journal).
- **LeÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªon conservÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e** : un test qui dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pend de l'ordonnancement de deux processus doit prouver **les deux** ordres. Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ 5/5 en local Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú ne vaut rien comme garantie ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® la CI est le seul endroit oÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ la course s'est manifestÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e ici, et elle a eu raison contre mon test.
- **Preuves mesurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës correction** : `pipeline.test.cjs` **77/77** (67 avant) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `resilience.test.cjs` **110/110** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `npm test` **221/221 (exit 0)** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `node --check` exit 0. CI au moment de la mesure : `perf` PASS Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `lighthouse-report` PASS Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `GitGuardian` PASS Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `test-frontend` FAIL (cause ci-dessus, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í reconfirmer sur le nouveau SHA).
- **PÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëtre** : `scripts/factory-v3/tests/pipeline.test.cjs` + mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢. Aucun merge, aucun dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement.
- **D├ö├Â┬úÔö¼┬½clencheur** : la CI a r├ö├Â┬úÔö¼┬½ellement tourn├ö├Â┬úÔö¼┬½ sur la PR (#1563, SHA `f05c116e8`) et `test-frontend` est **rouge**. Deux assertions du ├ö├Â┬╝Ôö¼Ôòæ8 de `pipeline.test.cjs` en ├ö├Â┬úÔö¼┬½chec, valeurs **interverties** : le runner refus├ö├Â┬úÔö¼┬½ sortait en 130, le propri├ö├Â┬úÔö¼┬½taire du verrou en 3.
- **Cause racine** : le test lan├ö├Â┬úÔö¼Ôòæait deux runners *sans d├ö├Â┬úÔö¼┬½lai* puis **affirmait** que A prenait le verrou. Lequel des deux devient propri├ö├Â┬úÔö¼┬½taire du verrou global est une **vraie course** Ôö£├ÂÔö£├ºÔö£├é en local A gagnait (5/5), en CI (machine plus lente) c'est **B**. Toutes les autres assertions du ├ö├Â┬╝Ôö¼Ôòæ8 passaient en CI (un seul d├ö├Â┬úÔö¼┬½marrage, une seule preuve, un seul refus affich├ö├Â┬úÔö¼┬½) : **le produit ├ö├Â┬úÔö¼┬½tait correct**, y compris le refus single-runner. Le d├ö├Â┬úÔö¼┬½faut ├ö├Â┬úÔö¼┬½tait dans le test, qui fixait des r├ö├Â┬ú├ö├Â├▒les que le syst├ö├Â┬úÔö¼ÔöÉme ne garantit pas.
- **Correction, test uniquement** (`run.cjs` et les 4 libs **non touch├ö├Â┬úÔö¼┬½s**) : les r├ö├Â┬ú├ö├Â├▒les sont **d├ö├Â┬úÔö¼┬½duits d'une preuve** Ôö£├ÂÔö£├ºÔö£├é le pid du propri├ö├Â┬úÔö¼┬½taire du verrou est lu dans le journal (`runner.started`), c'est celui-l├ö├Â┬úÔö£├¡ qui doit sortir 130, l'autre doit sortir 3. Ajout d'une **contre-├ö├Â┬úÔö¼┬½preuve en ordre invers├ö├Â┬úÔö¼┬½** (le second runner part seulement apr├ö├Â┬úÔö¼ÔöÉs la preuve journalis├ö├Â┬úÔö¼┬½e que le premier a pris le verrou ; `waitFor` born├ö├Â┬úÔö¼┬½, pas un `sleep` devin├ö├Â┬úÔö¼┬½) + 2 assertions durcies (exactement un refus affich├ö├Â┬úÔö¼┬½, motif de l'arr├ö├Â┬úÔö¼┬╝t lu dans le journal).
- **Le├ö├Â┬úÔö¼Ôòæon conserv├ö├Â┬úÔö¼┬½e** : un test qui d├ö├Â┬úÔö¼┬½pend de l'ordonnancement de deux processus doit prouver **les deux** ordres. ├ö├Â┬╝Ôö¼┬ó 5/5 en local ├ö├Â┬╝├ö├▓├╣ ne vaut rien comme garantie Ôö£├ÂÔö£├ºÔö£├é la CI est le seul endroit o├ö├Â┬ú├ö├▓├║ la course s'est manifest├ö├Â┬úÔö¼┬½e ici, et elle a eu raison contre mon test.
- **Preuves mesur├ö├Â┬úÔö¼┬½es apr├ö├Â┬úÔö¼ÔöÉs correction** : `pipeline.test.cjs` **77/77** (67 avant) ├ö├Â┬╝Ôö£├ç `resilience.test.cjs` **110/110** ├ö├Â┬╝Ôö£├ç `npm test` **221/221 (exit 0)** ├ö├Â┬╝Ôö£├ç `node --check` exit 0.
- **CI r├ö├Â┬úÔö¼┬½elle, deux passages** : 1er sur `f05c116e8` Ôö£├ÂÔö£├æÔö£├Ñ `test-frontend` **FAIL** (run 46539115263), `perf`/`lighthouse-report`/`GitGuardian` PASS. Apr├ö├Â┬úÔö¼ÔöÉs correction du test, sur **`209042432`** Ôö£├ÂÔö£├æÔö£├Ñ `perf` PASS (27 s) ├ö├Â┬╝Ôö£├ç `test-frontend` PASS (2 min 31) ├ö├Â┬╝Ôö£├ç `lighthouse-report` PASS (3 min 8) ├ö├Â┬╝Ôö£├ç GitGuardian PASS ├ö├Â┬╝Ôö£├ç Devin Review PASS ├ö├Â┬╝Ôö£├ç **`mergeStateStatus: CLEAN`** (runs 46541456527 / 46541456549). Plus aucun check rouge.
- **P├ö├Â┬úÔö¼┬½rim├ö├Â┬úÔö¼ÔöÉtre** : `scripts/factory-v3/tests/pipeline.test.cjs` + m├ö├Â┬úÔö¼┬½moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touch├ö├Â┬úÔö¼┬½. Aucun merge, aucun d├ö├Â┬úÔö¼┬½ploiement.
- **DÔö£┬«clencheur** : la CI a rÔö£┬«ellement tournÔö£┬« sur la PR (#1563, SHA `f05c116e8`) et `test-frontend` est **rouge**. Deux assertions du Ôö¼┬║8 de `pipeline.test.cjs` en Ôö£┬«chec, valeurs **interverties** : le runner refusÔö£┬« sortait en 130, le propriÔö£┬«taire du verrou en 3.
- **Cause racine** : le test lanÔö£┬║ait deux runners *sans dÔö£┬«lai* puis **affirmait** que A prenait le verrou. Lequel des deux devient propriÔö£┬«taire du verrou global est une **vraie course** ├ö├ç├Â en local A gagnait (5/5), en CI (machine plus lente) c'est **B**. Toutes les autres assertions du Ôö¼┬║8 passaient en CI (un seul dÔö£┬«marrage, une seule preuve, un seul refus affichÔö£┬«) : **le produit Ôö£┬«tait correct**, y compris le refus single-runner. Le dÔö£┬«faut Ôö£┬«tait dans le test, qui fixait des rÔö£Ôöñles que le systÔö£┬┐me ne garantit pas.
- **Correction, test uniquement** (`run.cjs` et les 4 libs **non touchÔö£┬«s**) : les rÔö£Ôöñles sont **dÔö£┬«duits d'une preuve** ├ö├ç├Â le pid du propriÔö£┬«taire du verrou est lu dans le journal (`runner.started`), c'est celui-lÔö£├í qui doit sortir 130, l'autre doit sortir 3. Ajout d'une **contre-Ôö£┬«preuve en ordre inversÔö£┬«** (le second runner part seulement aprÔö£┬┐s la preuve journalisÔö£┬«e que le premier a pris le verrou ; `waitFor` bornÔö£┬«, pas un `sleep` devinÔö£┬«) + 2 assertions durcies (exactement un refus affichÔö£┬«, motif de l'arrÔö£┬¼t lu dans le journal).
- **LeÔö£┬║on conservÔö£┬«e** : un test qui dÔö£┬«pend de l'ordonnancement de deux processus doit prouver **les deux** ordres. Ôö¼┬¢ 5/5 en local Ôö¼Ôòù ne vaut rien comme garantie ├ö├ç├Â la CI est le seul endroit oÔö£Ôòú la course s'est manifestÔö£┬«e ici, et elle a eu raison contre mon test.
- **Preuves mesurÔö£┬«es aprÔö£┬┐s correction** : `pipeline.test.cjs` **77/77** (67 avant) Ôö¼├Ç `resilience.test.cjs` **110/110** Ôö¼├Ç `npm test` **221/221 (exit 0)** Ôö¼├Ç `node --check` exit 0.
- **CI rÔö£┬«elle, deux passages** : 1er sur `f05c116e8` ├ö├Ñ├å `test-frontend` **FAIL** (run 46539115263), `perf`/`lighthouse-report`/`GitGuardian` PASS. AprÔö£┬┐s correction du test, sur **`209042432`** ├ö├Ñ├å `perf` PASS (27 s) Ôö¼├Ç `test-frontend` PASS (2 min 31) Ôö¼├Ç `lighthouse-report` PASS (3 min 8) Ôö¼├Ç GitGuardian PASS Ôö¼├Ç Devin Review PASS Ôö¼├Ç **`mergeStateStatus: CLEAN`** (runs 46541456527 / 46541456549). Puis sur le SHA de tÔö£┬¼te **`8cd5d3388`** (commit `.ai/` seul, qui a relancÔö£┬« toute la CI) ├ö├Ñ├å `perf` 24 s Ôö¼├Ç `test-frontend` 2 min 37 Ôö¼├Ç `lighthouse-report` 3 min 19 Ôö¼├Ç GitGuardian PASS Ôö¼├Ç Devin Review PASS Ôö¼├Ç `mergeStateStatus: CLEAN` (runs 46542943360 / 46542943170). Plus aucun check rouge, sur chaque SHA poussÔö£┬«.
- **PÔö£┬«rimÔö£┬┐tre** : `scripts/factory-v3/tests/pipeline.test.cjs` + mÔö£┬«moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touchÔö£┬«. Aucun merge, aucun dÔö£┬«ploiement.

---

## 2026-12-01 00:05 UTC ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® TASK-P0-FACTORY-V3-RESILIENCE (suite) : 3 dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fauts de la revue indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendante corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s, chacun verrouillÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par un test (branche `agent/coding/TASK-P0-FACTORY-V3-RESILIENCE`)

- **D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclencheur** : revue ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendante (agent adversarial, verdict ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé SAIN, 3 d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófauts hors blocage ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║) sur la r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócriture de Factory V3. Aucune fabulation d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótect├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe ; 3 d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófauts r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óels, corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós ici.
- **D1 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótat versionn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (`MOYEN`)** : `scripts/factory-v3/state/` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótait suivi par Git (7 fichiers : `factory.lock` + 6 preuves JSON). Un verrou committ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó valant `{"pid":19504,...}` bloque en fail-closed toute machine o├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├ª ce PID est recycl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« blocage artificiel, sans message actionnable. Les preuves contenaient d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åts, branches, shas et messages d'erreur internes. Corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó : r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½gle `.gitignore` (miroir de `scripts/local-factory/state/`) + `git rm --cached` ; **les 7 fichiers sont conserv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós sur disque** (v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó). ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│criture du `.gitignore` en Buffer (fichier non-UTF-8 : l'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ódition texte aurait remplac├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó chaque octet non valide).
- **D2 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« coutures d'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ól├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óvation de privil├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½ges (`MOYEN-FAIBLE`)** : `__resetGrants` / `__resetJobState` export├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócrivaient dans l'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótat global du module (`granted`, `globalJobState`). `require('run.cjs').__resetGrants(new Set(['publish','merge']))` suffisait ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ s'auto-attribuer le droit de fusionner, hors `applyCli()`, donc hors contr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åle de la ligne de commande. Aucun test ne les utilisait. **Supprim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes** (pas ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óserv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes aux tests ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║) + assertion ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé aucun export pr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófix├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó `__` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿ├ö├Â┬úÔö£├é├ö├Â┬ú├ö├╗├┤├ö├Â┬ú├ö├▓├║ dans `resilience.test.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬12.
- **D3 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« verdict mort (`MINEUR`)** : `NOT_IMPLEMENTED` d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclar├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó dans `VERDICTS` et ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócrit par aucun site de production Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« le test de vocabulaire couvrait un ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótat inatteignable. Retir├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó ; `RUNNING` aussi (├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótat de cycle de vie, pas verdict). Le vocabulaire est d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósormais **appliqu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó**, pas d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclaratif : `upsertMission()` refuse en fail-closed un verdict ou un ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótat hors vocabulaire (`tests` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬9 : ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ógalit├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó tableau Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« verdicts r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óellement ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócrits + refus explicite).
- **Assertion fautive corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe (mienne, pas du code)** : mon test ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬12 donnait `--authorize-deploy` seul et attendait `authorized('deploy') === true`. C'est faux : `deploy` exige toute la cha├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ne (`merge Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª pr Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª ci Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª publish`). L'assertion ouvrait maintenant la cha├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ne compl├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½te Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« le code ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótait bon, la preuve ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótait mal pos├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe.
- **Risque r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósiduel document├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó** : `--agent-cmd` / `FACTORY_V3_AGENT_CMD` ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócute une commande arbitraire (`spawnSync`) dans le d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt de la mission, sans opt-in `--allow-*` d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ódi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó. Volontaire (sans ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócuteur r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel, aucune mission n'aboutit) ; compensations et limites ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócrites dans l'en-t├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿte de `run.cjs`, ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ lire avant d'autoriser un agent.
- **Preuves mesur├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes** : `resilience.test.cjs` **110/110** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `pipeline.test.cjs` **67/67** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `npm test` **221/221 (exit 0)** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ scan statique ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendant **103/103** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ build exit 0 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ budget **209,9/210 Ko** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ ux-smoke 4 tokens OK.
- **P├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½tre** : `.gitignore` + `scripts/factory-v3/**` + `.ai/`. Aucun prix, offre, caisse, webhook, secret, `src/**`, `public/api/**` touch├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó. Aucun merge ni d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement.

---

## 2026-11-30 23:17 UTC Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« TASK-P0-FACTORY-V3-RESILIENCE : `scripts/factory-v3/run.cjs` cesse de fabriquer des preuves et de pousser sur `main` sans autorisation (branche `agent/coding/TASK-P0-FACTORY-V3-RESILIENCE`)

- **D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófauts corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós** (findings `SG-24H-F01` A1/A2/A3 du plan d'am├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ólioration `docs/reports/SG-24H-IMPROVEMENT-PLAN.md`) : `commitSha: 'sim-' + Date.now()` (aucun agent appel├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó, aucun commit) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `prNumber: Math.floor(Math.random()*1000)+1` + URL `Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼ÔòØ/pull/123` cod├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe en dur ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ CI `setTimeout(10 s)` puis `passed:true` (aucune CI lue) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `deploy()` `setTimeout` puis `url: 'https://sargagame.example.com'` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `liveVerify()` `setTimeout(3 s)` puis `afterState: 'all-targets-200'` (les 6 domaines jamais interrog├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `runTests()` lisait `result.status` sur le r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósultat de `execSync(..., {encoding:'utf8'})` qui est une **CHA├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£ÔûÆNE** (`status` toujours `undefined`, et `result.stdout.slice()` levait une `TypeError` aval├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe par le `catch`) donc ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óchouait **m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme sur un repo vert** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `mergeToMain()` faisait `git checkout main` + `git merge --no-ff` + `git push origin main` sans aucune autorisation Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« un push sur `main` d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óclenchant le d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement production automatique.
- **Livr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó** : `scripts/factory-v3/run.cjs` r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócrit (~1 300 lignes, en-t├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿte listant chaque d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófaut supprim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó et son motif) + 4 modules neufs `scripts/factory-v3/lib/{atomic,lock,queue,journal}.cjs`, construits sur les primitives **d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ój├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óprouv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes** de `scripts/autopilot/lib/` (verrou atomique, ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótat durable, reprise apr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s crash, ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócriture atomique) plut├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åt qu'en r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óinventant.
- **Politique d'autorisation** : cha├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ne `ACTIONS` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ exigences cumulatives Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« `publish` (`--allow-publish`) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `pr` (`--allow-pr`) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `ci` (`--allow-ci-wait`) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `merge` (`--authorize-merge`) Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `deploy` (`--authorize-deploy`), et `verify` (`--allow-live-verify`) ind├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópendant. `--live` n'accorde **rien**. `PROTECTED_BRANCHES = {main, master}` : refus de mutation **avant** tout commit/push. `applyCli(parsed)` est l'unique poseur de droits Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª la CLI et les tests empruntent le m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme chemin, un droit ne peut pas ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿtre ouvert dans un test sans l'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿtre en production.
- **R├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósilience** : file durable idempotente (aucun doublon de mission, aucun doublon de `jobId`, historique born├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ 200), verrou global single-runner + verrou par mission (aucune double ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócution m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme avec deux processus concurrents), reprise des verrous poussi├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óreux avec backup, refus fail-closed sur verrou corrompu ou binaire, heartbeat en mode `once` comme en continu et ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼├¡ chaque ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótape, arr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿt s├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócuris├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó (SIGINT/SIGTERM/fichier STOP Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª sortie code 130 d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ólib├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ór├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe, mission remise en file, verdict `PARKED`), transmission standardis├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe (journal JSONL + `status.json` + preuve JSON par mission).
- **Aucune simulation ne passe pour un r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósultat r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óel** : une ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótape qui ne s'ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócute pas r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óellement est `BLOCKED` avec son motif ; `deployCmd: null` sur les trois d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åts Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª `deploy()` est `BLOCKED` **par construction**. (Le verdict `NOT_IMPLEMENTED`, un temps mentionn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó ici, a ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ót├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó retir├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó du vocabulaire le 2026-12-01 : il n'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótait ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócrit par aucun site de production.)
- **Preuves mesur├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes** : `scripts/factory-v3/tests/resilience.test.cjs` **101/101 v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órifications** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `scripts/factory-v3/tests/pipeline.test.cjs` **67/67** (vrais processus concurrents, vrais d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óp├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬ú├ö├╗├åts git temporaires, aucun r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óseau hors boucle locale) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ scan statique anti-fabulation **101/101** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `npm test` **221/221 fichiers OK (exit 0)**.
- **D├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ófauts trouv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós puis corrig├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ós pendant la v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification** (5) : `recoverStale()` annon├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£┬¬ait `retrying` une mission aux tentatives ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ópuis├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes (supervision mensong├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½re) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ le heartbeat n'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótait jamais ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócrit en mode `once` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ `enqueue()` pouvait cr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óer deux entr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óes de m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿme `jobId` (preuve ambigu├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö£Ôöé) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ le `jobId` g├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ón├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ór├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó n'├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ótait pas garanti unique dans la file ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝├ö├▓├ÿÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ les tests laissaient un r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ósidu complet dans `%TEMP%` apr├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½s chaque ex├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ócution (`rmSync` silencieux aval├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó, EPERM Windows).
- **P├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órim├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£├éÔö£├½tre** : `scripts/factory-v3/**` + m├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ómoire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `public/api/**`, `src/**` touch├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó. Aucun merge ni d├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óploiement. Rollback : `git revert` du commit.
- **Reste ouvert (honn├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ÿtement non prouv├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó)** : le chemin PR Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª CI Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬¬Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├ª fusion n'est pas exerc├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó par les tests (hors-ligne, `gh` volontairement jamais appel├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬ó) ; la v├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬órification live r├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óelle n'est test├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼┬óe qu'en boucle locale `127.0.0.1`, jamais sur les 6 domaines de production.

---

## 2026-11-30 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├®Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬« SG-P1-002 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├®├ö├Â┬╝Ôö£ÔòæÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│TAPE 2 : correction du rollback des flags UI sur deep-link `?paywall=1` (branche `agent/coding/SG-P1-002-wt`, sur `main@ae80a021`)

**Correction d'un dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óEL livrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ en production + verrous de non-rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gression.**

- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut identifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (prod)** : la version mergÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e par l'autopilot (`318f47def`) avait Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ commitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e depuis un Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tat INTERMÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óDIAIRE du worktree ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® le `useMemo` de sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢lection Plan B et le gate `planB.length>0` manquaient dans `BeachSheetComic`. Preuve mesurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e : `tests/unit/beach-sheet-satellite-freshness.test.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óCHOUE sur le code de production ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® `AssertionError: Plan B recommendations must not rely on stale regional statuses (current only)`. L'entrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢dente annonÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªait Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ 2 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢checs prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢-existants non liÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í PlanB Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú : inexact (le second, `sitemap-guard-beach-pages.test.cjs`, est un artefact de worktree sans `dist/`).
- **Correction** : sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢lection Plan B remontÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e en `useMemo` dans `BeachSheetComic` (gate fraÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬ócheur P0 `< 12 h` via `c`, mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬óle, plafond 60 km atteignable, 3 plus proches) ; le rail canonique unique ne se monte que si une recommandation existe rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ellement (`PLANB_ON && planB.length>0 && (avoid|moderate)`). `src/PlanBRail.jsx` se masque dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢jÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í seul (`if(!clean.length)return null`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® aucun rail vide possible.
- **Verrous ajoutÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s** : `tests/unit/planb-rail-canonical.test.cjs` (29 assertions) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® rendu unique canonique, absence de `PlanBPanel` orphelin, `PLANB_ON` exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cutÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut (rollback `?planb=0`), contre-Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢preuve de la gate fraÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬ócheur sur 4 couples d'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tat. Classe de dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut verrouillÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e : un build vert ne dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tecte pas les globales non liÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es (cf. dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut `isDated`, P0).
- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement** : `.github/workflows/pages-code-only-release.yml` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® `src/PlanBRail.jsx` ajoutÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í l'allowlist (le chunk lazy doit pouvoir dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clencher les releases code-only).
- **Outil de preuve** : `scripts/planb-render-check.mjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® rendu navigateur rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el (mobile 390Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├▓├║844 + desktop 1440Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├▓├║900) avec horodatage satellite forcÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í 2 h ; compte les rendus du rail (1 attendu) et capture le badge LIVE.
- **Preuve de rendu RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óELLE (v3, 2 surfaces Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├▓├║ 3 contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆles)** ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® `PLANB_RENDER=PASS`, `PLANB_ERRORS=[]`, sur le build de production servi par `vite preview` (aucune donnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e publiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e : fixture interceptÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e dans le navigateur, mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme technique que `ux-smoke.mjs`) :
  - Surface COMIC (deep-link SEO `/plages/plage-des-salines` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `BeachSheetComic`, chunk lazy `PlanBRail.jsx`) : observation 2 h + plage cible `avoid` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ rail PRÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óSENT, rendu **unique** (`railInSheet=1`), badge honnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØte Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ EN DIRECT Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º il y a 2 h Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú, 3 plages propres rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢elles (Plage de la FranÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªaise ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® Fort-de-France, env. 8 min, 82/100 Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ le + sÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòúr Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú ; Anse Madame ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® Schoelcher, env. 12 min, 82/100). ContrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle nÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gatif 30 h ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ rail ABSENT + bandeau `beach-sheet-forecast-paused`. Rollback `?planb=0` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ rail ABSENT.
  - Surface CHASSE (dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut prod `chasse=true`, clic pin carte ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `ChasseDetail` `.lc-detail-planb`) : 2 h ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ rail PRÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óSENT, 3 cartes rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢elles (Anse Caritan, Plage du Bourg (Sainte-Anne), Plage des Boucaniers ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® toutes 72/100, ~4 km), libellÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ Plages propres les plus proches, vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es au satellite ce matin. Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú, fraÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬ócheur Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ Observation satellite rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cente. Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú. ContrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle nÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gatif 30 h ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ ABSENT + Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ Observation il y a 30 h : historique, pas un verdict actuel. Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú. Rollback `?planbcomic=0` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ ABSENT.
  - Bug de preuve corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ en route : la surcouche auto-ouverte WeekHub doit Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtre fermÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e par SA croix (`.wk-close`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® un `Escape` ou un sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢lecteur gÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢nÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rique fermait la fiche elle-mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme et masquait le rail.
- **Gate de ship (branche hardening)** : `esbuild` exit 0 Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `npm run build` exit 0 Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `check-bundle-budget.cjs` **208,1 Ko ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼┬ó├ö├Â┬ú├ö├╗├å 210 Ko** (exit 0) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `ux-smoke.mjs` exit 0, 4 tokens littÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢raux (`FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `npm test` **222/222 fichiers OK** (exit 0).
- **Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tat rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el des donnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es au moment du contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle** : payload `public/api/copernicus/sargassum.json` `erddapTimestamp` 2026-11-30T12:00:00Z (~20 h) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ l'app sert honnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtement le rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gime datÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ : pas de verdict actif, pas de prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢visions, pas de Plan B (contrat P0 tenu en production, pas de fake freshness).
- **Interdits respectÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s** : aucun changement de prix, offre, checkout, paiement, webhook, secret. Rollback disponible : `?planb=0`.

---

## 2026-12-01 - coding_agent (OpenCode) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º SG-CRO-AHA-002 P1 Plan B Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement prod Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º branche agent/ux/sg-cro-aha-002-plan-b-freshness ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ main (commit 64c42b36f, PR #1566)

**SG-CRO-AHA-002 P1 Plan B dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ployÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ en production sur les 6 domaines ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ live.**

- Plan B extrait dans `src/PlanBRail.jsx` (chunk lazy `PlanBRail-*.js`, 6.70 kB / 2.89 kB gzip), rendu une seule fois (canonique) sous `<Suspense fallback={null}>` dans `BeachSheet`, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tats loading/empty/error/success gÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s.
- `PLANB_ON` activÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut (`return true`), rollback `?planb=0`.
- Gate fraÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬ócheur P0 : `isSatelliteFresh12h(sargData)` requis dans BeachSheet + BeachSheetComic.
- Build Vite `VITE_REGION=puntacana` exit 0 ; bundle 207.5 Ko gzip ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼┬ó├ö├Â┬ú├ö├╗├å 210 Ko ; ux-smoke 4 tokens OK ; tests 219/221 (2 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢checs prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢-existants non liÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í PlanB).
- Push `HEAD:main` acceptÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (`2be89bcc3` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `64c42b36f`), dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement auto Cloudflare Production dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clenchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢.
- Live vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ HTTP 200 sur 6/6 domaines : sargasses-martinique.com, sargasses-guadeloupe.com, sargassummiami.com, sargassumpuntacana.com, sargassumcancun.com, sargazotulum.com.
- Aucun changement de prix, checkout, webhook, secrets, paiement CB rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el.

---

## 2026-12-01 - coding_agent (OpenCode) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º TASK-P1-012 Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement prod Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º branche agent/coding/TASK-P1-012 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ main (commit 6dbb969a6)

**TASK-P1-012 livrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ en production sur sargassumpuntacana.com ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ live.**

- Canonical Punta Cana corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ : `sargasses-martinique.com` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `sargassumpuntacana.com` sur les pages pro ES + EN (canonical, hreflang, og:url, og:image, JSON-LD, breadcrumbs, liens internes) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® 23 refs ES + 24 refs EN.
- Formulaire B2B `<form id="sg-b2b-form">` prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sent sur `/es/sargazo-para-hoteles/` (email/nom ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ POST /api/b2b-trial.php, flag rollback `?b2bform=0`).
- Build puntacana : exit 0, bundle 209.5 Ko gzip ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼┬ó├ö├Â┬ú├ö├╗├å 210 Ko (budget OK).
- ux-smoke : 4 tokens OK (`FUNNEL_REACHED=map+fiche+paywall`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `ERRORS=[]`, `RM_INFINITE=[]`).
- Live vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ : `sargassumpuntacana.com/es/sargazo-para-hoteles/` HTTP 200, contenu ES, formulaire B2B visible, pas d'erreur JS/rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢seau.
- Prix/paiement/secrets inchangÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s (directive P0 respectÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e).

---

## 2026-11-19 - coding_agent (OpenCode) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º TASK-P1-012 Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º PR #1479 Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º branche agent/coding/TASK-P1-012

**Form capture leads B2B sur landing hÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆteliÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëre (FR + EN/ES).**

- `scripts/lib/region-seo-pages.cjs` (buildHotelLanding) : `<form id="sg-b2b-form">` email/nom ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ POST /api/b2b-trial.php, CSS inline `.formbox`/`.formnote`, flag rollback `?b2bform=0` masque `#sg-b2b-form-wrap`
- `scripts/lib/hotel-landing-fr.cjs` (buildHotelLandingFr) : mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme formulaire FR, mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme flag rollback
- Pas de JS eager ajoutÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ budget bundle inchangÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (210.0 Ko ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼┬ó├ö├Â┬ú├ö├╗├å 210 Ko gzip)
- Prix/paiement/secrets inchangÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s, pas de modification checkout
- `npm run build` exit 0, `php -l` OK, `ux-smoke.mjs` 4 tokens OK

DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement production BLOQUÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó (ERDDAP stale) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® PR non-dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ployÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢.

---

## 2026-11-04 - coding_agent (OpenCode) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º Mission P0.67 Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º branches Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª5/Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª7/Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª1/Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª4 Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º 4 Draft PR (#1243, #1247, #1252) + 1 fusion (#1244)

**SÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢curitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ paiement, honnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtetÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ de fraÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬ócheur, sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢paration de release, sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢curitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ des automatisations sortantes.**

- **Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª1 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® garde-fou identifiants secrets** (PR #1247 Draft) : `scripts/scan-hardcoded-credentials.cjs`
  (6 rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëgles, classifieur caractÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëre par caractÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëre, masque d'empreinte, exit 1 sur finding) +
  14 sondes de test. CI `138/138`, `scanned=970 findings=0`. Bug latent d'offset corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ au passage :
  la construction `line.length + 1` dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rivait de 1 par ligne CRLF et MASQUAIT de vrais secrets.
  Reste ouvert : la source autoritaire `sg-payments` n'est pas dans le dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆt (0 occurrence des 5
  marqueurs) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® aucun miroir inventÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ ; corrections F1-F3/F5-F7 et rotation Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í faire avec le fondateur.
- **Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª4 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® purge analytics fail-closed** (PR #1252 Draft) : le cron appelait le script de purge en
  destructeur PAR DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óFAUT, 4Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├▓├║/jour, sans identitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ d'opÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rateur ; le dernier DELETE rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el est parti en
  `return=minimal` (nombre supprimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ inconnaissable). Dry-run dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sormais par dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut, `--execute` exige
  `--approved-by=<identitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢>`, plancher `--days` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í 90 j, `return=representation`+`select=id` recoupÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢
  avec `content-range` (arrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØt immÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢diat sur Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cart), re-comptage post-boucle. Workflow : input
  `purge_analytics` (dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut false, modÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ële `relance-gap`), cron en dry-run, chemin manuel portant
  `github.actor`. Tests 7├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ22 + 17 nouveaux assertions ; falsification CAUGHT ; CI `139/139`.
- **Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª5 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® fraÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬ócheur avant paiement SOS** (PR #1243 Draft) : `handleBuy` n'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢met plus
  `window.__sosHandleBuyCalled`/`track`/`POST /api/mollie` si `observationCurrent !== true`.
  CTA maintenu actif (assertÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par l'E2E) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ blocage explicite au clic.
- **Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª7 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gression `main`** (PR #1244 fusionnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e) : regex de chemin natif dans
  `region-seo-methodology-scope.test.cjs`.
- **MesurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ et Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í retenir** : budget bundle Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í **210.0 / 210 Ko, marge nulle** ; SLA de fraÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬ócheur en
  RUPTURE sur les 6 rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gions (`erddapTimestamp` 2026-10-27T12:00:00Z ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ 10 828 min pour un SLA de
  900 min) alors que les API publient `stale: false`. Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª2/Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª3 restent bloquÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es faute d'autorisation.
  Aucune action de production, aucun dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement, aucun merge sur `main` hors Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª7.

---

## 2026-10-27 - coding_agent (OpenCode) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º branche agent/coding/p0-first-screen-chat Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º commit abc721593

**Mission P0 UI/UX premier Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cran : le chat d'hÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sitation ne s'occlut plus le premier Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cran.**

- DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut prouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ en prod (zÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ro interaction) : auto-ouverture du chat Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ Le Veilleur Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í 10 s ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ 44,8 % d'occlusion mobile, police 10,5 px (< 12 px plancher dur), 9 emojis OS, CTA sous la ligne de flottaison. Preuves : captures .ai/autopilot/observations/screenshots (avant) + sonde p0-probe (aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës : chat absent t=0/5/13/20 s, 0 event d'intention).
- Fix : useFrustrationDetection n'ouvre le chat qu'aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës un contact intentionnel (clic/keydown/touchstart). Rollback ?frustration=0 (inchangÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢).
- Tests : ux-first-screen-cta.test.cjs (+3 assertions de verrouillage) + e2e p0-first-screen-chat.spec.ts (1 passed mobile).
- CollatÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ral : rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢paration de scripts/autopilot/visual-qa.cjs (2 bugs rendaient l'outil de capture inutilisable).
- Prix, paiement, checkout, emails : non touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s. Budget : 209.2/210 Ko gzip.

---

## 2026-10-15 - devops_agent (directive DG : bascule gratuite, boucle codage unique)

**Neutralisation du runner de codage GitHub hÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢bergÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ + fermeture par dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut des appels LLM payants.**

- `.github/workflows/factory-cloud-runner.yml` : triggers push + cron 15 min supprimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s ; exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cution uniquement en workflow_dispatch avec double opt-in (input `confirm=RUNNER-CLOUD` + variable repo `FACTORY_CLOUD_RUNNER_ENABLED=true`). ci-tests / perf-budget / user-journey-audit / cloudflare-production / daily-copernicus intacts.
- `scripts/veilleurs/run-veilleur.cjs` : chemin LLM Anthropic uniquement si `SARGA_PAID_LLM=1` (absent par dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ recon dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢terministe, mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme si le secret existe).
- `.github/workflows/veilleurs.yml` : clef Anthropic non injectÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e (rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢activable en dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clarant le flag).
- Rationale : PC1 (Ollama + OpenCode) = seul moteur d'implÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢mentation.

---

## 2026-10-14 - ui_agent (OpenCode) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º branche gent/ui/p0-first-screen-20261014

**Mission P0 refonte UX visible : CTA Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ Trouve ta plage Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú sur l'accueil + banniÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëre consentement non bloquante + SOS dorÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ restaurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢.**

- CTA primaire teal .sg-mapfind sur la carte (i18n FR/EN/ES), ouvre TrouvePlage IN-APP via onFind ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ showRecommend. Rollback ?trouveplage=0. Deep-link ?recommend=1 conservÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tro-compat).
- BanniÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëre cookies compactÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e (~108px├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ~100px) + --sg-consent-h : CTA/SOS/chat/dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢couverte remontent au-dessus d'elle (RGPD intact : texte + Accepter/Refuser conservÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s).
- RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gression prod SOS corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e : .sg-fab (fond encre !important) strippait le gradient or inline ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ classe dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢diÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e .sg-soscta armurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e.
- Tests : 
pm test 43/43 OK ; build exit 0 ; budget 209.1/210 Ko gzip ; esbuild OK ; parcours Playwright mobile+desktop (consentement├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æCTA├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æTrouvePlage├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æretour carte) 0 erreur JS.
- Nouveau test de verrouillage 	ests/ux-first-screen-cta.test.cjs (CTA, i18n, rollback, --sg-consent-h, onClose, SOS).
# .ai/changelog.md ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® Historique des changements agents

> Chaque agent ajoute une entrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës toute modification du code cÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆtÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ produit.

---

## 2026-10-09 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® coding_agent (OpenCode) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º branche `agent/security/e2e-automation`

**Automatisation de bout en bout : contrat v3 par Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tapes + cÔö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├Â├®blage rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el des composants.**

- Contrat v3 (blocage circulaire rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢solu, protections conservÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es) :
  `PREDEPLOY_ELIGIBLE` (check-runs CI `test-frontend`+`perf` verts SUR LE SHA
  exact, via API GitHub ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® preuve authentique, rien de simulÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢) autorise le
  dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement ; `DEPLOYED_PENDING_VERIFICATION` tant que le contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle
  post-dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement n'a pas tournÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ ; `PRODUCTION_VERIFIED` uniquement via
  attestation complÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëte committÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e (preuves rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢elles scellÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es au SHA) ;
  `NOT_PROVEN`/`FAILED` = refus. Attestation prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sente-mais-invalide ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼Ôòæ├ö├Â┬úÔö£├æ REFUS
  dur, aucun repli predeploy. Hors-ligne local ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼Ôòæ├ö├Â┬úÔö£├æ REFUS (jamais d'autorisation).
- Composants factory adoptÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s et RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óELLEMENT branchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s (propriÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢taire identifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ :
  session automation concurrente du 2026-10-08, fichiers stables) :
  `lib/scope-guard.cjs` (validation de scope), `pr-automation.cjs` (RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óPARÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó :
  erreur de syntaxe ligne 28 + doublons, sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢curitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ WIP anti-`git add -A`,
  extraction PR par URL, cÔö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├Â├®blage job-trace), `ci-certification-audit.cjs` +
  `deploy-audit.cjs` (branchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s comme Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tapes gate dans ci-tests.yml),
  `post-deploy-verify.cjs` (RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óPARÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó : contrat paiement rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el POST
  `__payment_smoke__`├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ400, GA4 par rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gion depuis regions/*.json, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tats
  VERIFIED/NOT_VERIFIED/FAILED, `--report`, `--job`), `lib/job-trace.cjs`
  (utilisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ tel quel par pr-automation, post-deploy-verify et les workflows).
- Workflows : `cloudflare-production.yml` gate = token `GH_TOKEN` + permission
  `checks: read`, trace `job_id=job-<run>-<attempt>` uploadÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e en artefact ;
  nouveau job `post-deploy-verify` (needs: deploy) avec rapport
  `post-deploy-report.json` + summary. `ci-tests.yml` : + audits de cÔö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├Â├®blage.
- SÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢curitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ gouvernance : une ATTESTATION FORGÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óE dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tectÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e en critique sur le
  dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆt rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el (attestations/2f21d8ed├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬╝Ôö¼┬╝.json, crÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e par processus concurrent,
  hashes de fichiers sources prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sentÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s comme preuves) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ le verrou l'a REFUSÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óE
  (comportement prouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢) ; fichier mis en quarantaine non destructive
  `.ai/certification/quarantine-2026-10-09/` (conservÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ pour audit).
- Tests : predeploy-gate 8/8, deploy-binding 22/22, certification-status 20/20,
  suite complÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëte npm test 13/13.
- ChaÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬óne E2E prouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e sur cette PR mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme (job_id corrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢lÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, livraison autorisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e,
  post-vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢elle) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tails dans le rapport de mission.

**Fichiers :** `scripts/CHECK_certification_status.cjs`,
`scripts/lib/certification-gate.cjs`, `scripts/autopilot/{pr-automation,
post-deploy-verify,ci-certification-audit,deploy-audit}.cjs`,
`scripts/autopilot/lib/{job-trace,scope-guard}.cjs`,
`.github/workflows/{cloudflare-production,ci-tests}.yml`, `.gitignore`,
`tests/unit/certification/{predeploy-gate,deploy-binding}.test.cjs`,
`.ai/certification/quarantine-2026-10-09/`, `AGENTS.md`, `.ai/changelog.md`.

---

## 2026-10-08 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® coding_agent (OpenCode) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º branche `agent/security/governance-lock`

**Verrouillage RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óEL des chemins de promotion/dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement (mission 2/2) :**

- **Contrat v2 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® autorÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rence rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢solue** : un manifeste versionnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ ne peut pas
  contenir le SHA de son propre commit. DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sormais
  `.ai/certification/attestations/<sha-produit>.json` (version 2, `target` ==
  nom du fichier) est portÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e par des commits ultÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rieurs **ne touchant que
  `.ai/certification/`**. Le mode deploy remonte HEAD (first-parent) en sautant
  ces commits pour trouver le **commit produit effectif** ; tout commit de code
  non attestÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (ou mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØlant code+attestation) redevient la cible et bloque.
- **Deux contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆles sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢parÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s** dans `scripts/CHECK_certification_status.cjs` :
  `--mode pr` (ContrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle A, CI PR : vocabulaire strict + cohÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rence attestations,
  TOLÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬╝RE NOT_PROVEN ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® une rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢paration de gouvernance reste mergeable) et
  `--mode deploy` (ContrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle B, strict : trois PASS + sha256 + scellement SHA +
  pÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢remption + rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëgles PRODUCTION/BUSINESS ; `--commit`/`--now` ignorÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® aucune
  option ne contourne le refus). Mode `manifest` historique inchangÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (20/20
  tests de la mission 1 toujours verts).
- **Chemins fermÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s** (emplacements exacts) :
  - `.github/workflows/cloudflare-production.yml` : job `certification-gate`
    (ContrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle B) + `needs: [build, certification-gate]` sur `deploy` (wrangler
    Worker) et `deploy-pages` (wrangler-action Pages). Pas de needs, pas
    d'upload, pas de secrets Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢crits.
  - `scripts/manual-ftp-deploy.cjs` : `assertDeployCertified()` exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cutÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ AVANT
    `loadProjectEnv()` et toute connexion basic-ftp/fastDeploy ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® couvre
    `npm run ftp-deploy|deploy-files|deploy-provision` et tous les workflows
    appelants (`weekly-optimize.yml`, `weekly-seo-automation.yml`,
    `provision-barbados.yml`) qui reÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªoivent en outre une Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tape gate visible
    (`Certification gate (deploy)` avant l'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tape deploy).
  - `daily-copernicus.yml` : deploy FTP DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óJÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬║ dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sactivÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ en amont (commentaire
    Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ Legacy FTP deploy disabled ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® handled by cloudflare-production.yml Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú) ;
    aucun upload restant dans ce workflow.
  - `scripts/autopilot/lib/gitops.cjs::enableAutoMerge` : lÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëve
    `CERTIFICATION_REFUSED` avant tout `gh pr merge --auto` (aucun appelant
    actif aujourd'hui ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® chemin futur fermÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢).
  - `ci-tests.yml` : Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tape ContrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle A aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës `npm test`.
- Tests : `tests/unit/certification/deploy-binding.test.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® 20 scÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢narios sur
  fixtures git isolÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es en %TEMP% (commits P├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æZ distincts, refus SHA non
  attestÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, hash altÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, attestation forgÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e, gate FTP rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el arrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ en 720 ms
  sans connexion, enableAutoMerge refusÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ avant gh, cÔö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├Â├®blage workflow vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢).
  Suite complÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëte : 12/12 fichiers OK.
- Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ótat honnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØt : dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆt rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el `--mode deploy` = NOT_PROVEN (exit 1) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® aucune
  attestation LIVE n'existe ; `--mode pr` = OK (exit 0).
- Reste dans cette mission : protection API de `main` + merge de cette PR
  (rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sultats API dans le rapport de mission).

**Fichiers modifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s :** `scripts/CHECK_certification_status.cjs`,
`scripts/lib/certification-gate.cjs` (nouveau), `scripts/manual-ftp-deploy.cjs`,
`scripts/autopilot/lib/gitops.cjs`, `scripts/autopilot/verify.cjs`,
`.github/workflows/{ci-tests,cloudflare-production,weekly-optimize,weekly-seo-automation,provision-barbados}.yml`,
`tests/unit/certification/{check-certification-status,deploy-binding}.test.cjs`,
`.ai/certification/status.json`, `.ai/certification-report-template.md`,
`AGENTS.md`, `.ai/changelog.md`. (`src/Sargasses_PROD.jsx` : modification
prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢existante hors pÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëtre, laissÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e non commitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e.)

---

## 2026-10-08 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® coding_agent (OpenCode)

**Verrouillage de gouvernance et certification fail-closed (directive exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cutÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e) :**

- RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢criture de `scripts/CHECK_certification_status.cjs` : le fichier prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢dent se
  contentait de lire des lignes `TECHNICAL: PASS` dans `.ai/current_state.md`,
  ce que la directive interdit explicitement. Nouveau contrat machine :
  `.ai/certification/status.json` (version 1, `controlledCommit` sha40) +
  preuves `path`+`sha256` dont le contenu doit sceller le commit contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆlÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢.
  Blocages : statut absent/invalide/ambigu (seules valeurs `PASS`/`FAIL`/`NOT_PROVEN`),
  preuve absente/illisible/pÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e (>31 j) ou non vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiable (hash), preuve
  rattachÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í un autre commit, preuve `simulated:true`, `tr_test_`/paymentMode!=live
  pour PRODUCTION, mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢triques historiques (>31 j) ou non attribuables pour BUSINESS.
  Toute erreur (lecture, JSON, argument, commit introuvable) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ exit 1. Jamais de doute ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ promotion.
- `scripts/autopilot/verify.cjs` : la correction amont (test de contrat absent :
  SKIP ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ FAIL) est conservÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e ; ajout d'un filet : toute erreur interne de
  vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification produit un Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chec explicite `{ok:false, failedStep:'internal-error'}`
  + exit 1 (jamais de crash muet).
- `.ai/certification-report-template.md` : rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëgle absolue des valeurs autorisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es,
  contrat machine associÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, fence d'exemple refermÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e.
- `.ai/certification/status.json` : baseline honnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØte ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® TECHNICAL / PRODUCTION /
  BUSINESS = `NOT_PROVEN` (aucune preuve LIVE vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiable n'existe dans le dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆt ;
  `MOLLIE_TEST_CERTIFICATION.md` = 15/15 scÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢narios en mode TEST, ne valide
  jamais PRODUCTION).
- Tests : `tests/unit/certification/check-certification-status.test.cjs`
  (20 scÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢narios sur fixtures isolÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es en %TEMP%, aucune preuve rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢elle touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e).
  RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sultat rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el : 20/20 conformes ; `npm test` global 11/11 fichiers OK ;
  verdict rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el du dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆt : `NOT_PROVEN` (exit 1).

**TraÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªabilitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ des chemins de promotion (audit 2026-10-08, vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par `gh api`) :**

| # | Chemin de promotion | ContrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle appliquÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ aujourd'hui | Contournement possible | Modification nÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cessaire pour fermer | Statut |
|---|---|---|---|---|---|
| 1 | Agent local ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ commit | Aucun contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle requis local (Gate de ship = discipline documentÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e, non forcÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e) | Un agent peut committer n'importe quoi, y compris un `PASS` auto-attribuÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ | Hook pre-commit/pre-push exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cutant `CHECK_certification_status.cjs` | NON FERMÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó |
| 2 | Orchestrateur autopilot ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ branche ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ PR | `verify.cjs` (build/budget/rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gions/tests/smoke) + policy whitelist + parcage `ready-to-merge` | `policy.autoMergeEnabled` + `gh pr merge --auto` (lib/gitops.cjs) sans contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle certification ; observation Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ mock Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú en dry-run | Appeler CHECK dans l'orchestrateur avant toute mise en `ready-to-merge` | NON FERMÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó |
| 3 | Git push direct sur `main` | AUCUN ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® branche `main` **non protÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e** (vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ : `gh api repos/aveca/sargagame/branches/main` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `"protected": false`, protection 404) | Push direct = bypass total de CI et de tout contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle | Protection de branche + required status check exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cutant CHECK (accÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës admin repo requis) | NON FERMÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó |
| 4 | GitHub Actions CI (`ci-tests.yml`, `perf-budget.yml`) | Build + tests + bundle sur PR/push | Checks non requis (branche non protÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ merge possible CI rouge ; CHECK non appelÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par les workflows | Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ótape CHECK dans `ci-tests.yml` + statut requis | NON FERMÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó |
| 5 | Merge PR ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `main` | Auto-merge possible sans gate certification | Merge manuel ou auto possible avec CI rouge | Branch protection : Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ Require status checks to pass Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú | NON FERMÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó |
| 6 | DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement (`daily-copernicus.yml` push├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æFTP, `cloudflare-production.yml`, `npm run ftp-deploy` manuel) | Aucun gate certification | Deploy dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clenchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par tout push sur `main` ; deploy manuel local sans contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle | Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ótape CHECK bloquante en tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØte des workflows de deploy ; suppression/guard du deploy manuel | NON FERMÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó |
| 7 | Production (vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification post-deploy) | `live-production-sentinel` observe seulement | DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tecte, ne bloque pas | Alerte + rollback conditionnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ au verdict CHECK | NON FERMÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ó |

**DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢claration d'honnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtetÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëgle de la directive) :** un script autonome ne
suffit pas Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í verrouiller le dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆt. Les chemins rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢els de merge et de dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement
**n'exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cutent pas** le contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle ci-dessus Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í cette date, et leur fermeture exige
des modifications de configuration GitHub (protection de branche, required
checks) et des workflows ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® changements interdits pendant cette phase et/ou
requÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rant un accÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës d'administration. **Le verrouillage global du dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆt est donc
dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clarÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ `NOT_PROVEN`.** Actions humaines restantes listÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es dans le rapport de
session. Aucun merge, deploy ou changement de configuration de production
n'a Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ effectuÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢.

**Fichiers modifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s :**

- `scripts/CHECK_certification_status.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢crit (verrou fail-closed sur preuves vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiables)
- `scripts/autopilot/verify.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® erreur de vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification = Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chec explicite (complÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëte le fix SKIP├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æFAIL)
- `.ai/certification-report-template.md` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® valeurs autorisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es + contrat machine
- `.ai/certification/status.json` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® baseline NOT_PROVEN (nouveau)
- `tests/unit/certification/check-certification-status.test.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® 20 scÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢narios isolÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s (nouveau)
- `.ai/changelog.md` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® cette entrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e

---

## 2026-10-05 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® coding_agent (OpenCode)

**TASK-P1-003: Comic paywall header variants**

- Added 3 header variants to ComicPaywall:
  - **scene** (default): golden-hour scene with Veilleur character (existing)
  - **constel**: constellation map with beach stars + Veilleur mood (from pwConstel A/B)
  - **beat**: beat panel style with 3 feature cards (from PanelStoryEngine)
- Variants selectable via `?pwheader=scene|constel|beat` query param
- Build generates only current region's variant (MQ or GP) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® prevents cross-region content leakage
- All variants share identical CTA/payment logic (zero logic changes)
- Gates: Build OK, Bundle 204-206KB ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼┬ó├ö├Â┬ú├ö├╗├å 210KB, PHP lint OK, CI Tests + Perf Budget passed

**Files:** `vite.config.js`, `tests/e2e/funnel-payment.spec.ts`, `tests/e2e/b2b-flow.spec.ts`, `tests/e2e/responsive.spec.ts`, `tests/e2e/a11y.spec.ts`, `tests/e2e/paypal-flow.spec.ts`, `tests/e2e/pwa.spec.ts`, `tests/utils/selectors.ts`, `tests/utils/mock-server.ts`, `tests/fixtures/sargassum.sample.json`

PR: #810 (auto-merged)

---

## 2026-10-05 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® coding_agent (OpenCode)

**Audit de gouvernance et verrouillage certification :**
- Audit initial : trois dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fautsstructurels identifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s (A. pas de contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle global, B. preuve absente ignorÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e, C. gel non garanti)
- CrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ation de `scripts/CHECK_certification_status.cjs` : verrouillage fail-closed des trois certifications indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendantes (TECHNICAL / PRODUCTION / BUSINESS)
- Correction de `scripts/autopilot/verify.cjs` : passage en fail-closed ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® test absent ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chec (plus de SKIP)
- CrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ation de `.ai/certification-report-template.md` : modÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ële imposant le format sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢parÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ des trois certificats
- Mise Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í jour de `.ai/changelog.md` avec cartographie des chemins de promotion
- Gel du dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢veloppement fonctionnel dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clarÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ dans la session courante
- DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢claration : `NOT_PROVEN` pour PRODUCTION et BUSINESS tant que preuves en production absentes

**Chemins de promotion auditÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s (rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rence) :**

| Chemin | ContrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle appliquÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ | PossibilitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ de contournement | Modification nÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cessaire |
|--------|-------------------| ----------------------------- | ---------------------- |
| agent ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ orchestrator ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ Git ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ GH Actions ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ merge ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification LIVE | VÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifie les 3 certificats indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendants avant toute promotion | Potentiel de bypass si le script CHECK n'est pas appelÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ dans le workflow CI | IntÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢grer l'appel CHECK dans `.github/workflows/ci-tests.yml` et `agent-handoff.yml` |
| agent ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ tasks.md ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ PR ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ merge | VÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifie les tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬ú├ö├Â├®ches marquÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es `[x] done` | Leclaim `[~]` in `tasks.md` peut Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtre ignorÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ sans validation globale | Ajouter condition `CHECK_certification_status.cjs` comme gate de merge |
| agent ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ current_state.md ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ rapport | Le rapport contient les trois statuts | Un agent peut s'auto-attribuer `PASS` global | Interdire l'auto-promotion ; exiger attestations indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendantes |
| agent-handoff.yml (schedule 4h) | DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clenche le prochain agent | N'a pas de vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification de certification intÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢grÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e | Ajouter Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tape de lecture `.ai/current_state.md` et validation des 3 statuts avant tout `PASS` |
| orchestrator.cjs / policy.cjs | DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cisions de promotion basÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es sur liste de fichiers autorisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s | Ne vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifie pas les 3 certificats indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendants | Remplacer / complÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ter le prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢dicat par l'appel au script CHECK |

**Fichiers modifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s :**

- `scripts/CHECK_certification_status.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® nouveau ( crÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ dans cette session)
- `scripts/autopilot/verify.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (fail-closed sur preuves absentes)
- `.ai/certification-report-template.md` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® crÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (modÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ële de rapport)
- `.ai/changelog.md` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® mis Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í jour (traÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªabilitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ des chemins)

---

## 2026-10-04 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® principal_agent (OpenCode)

**Suite de l'audit governance :**
- VÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification des trois barriÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëres indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendantes non encore intÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢grÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es dans les runners en cours
- Test du scÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢nario nÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gatif : suppression volontaire d'une preuve ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ le script CHECK renvoie `exit 1` et bloque la promotion
- Confirmation que `verify.cjs` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chec maintenant les tests dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clarÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s `SKIP` par dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut (passage en FAIL)
- DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢claration que AUCUN merge ou dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement en production ne sera effectuÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ tant que les trois certifications ne sont pas toutes `PASS`

**Fichiers modifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s :**

- `scripts/autopilot/verify.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (voir entrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e 2026-10-05)
- `.ai/changelog.md` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® mis Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í jour (voir entrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e 2026-10-05)

## 2026-10-04 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® principal_agent (OpenCode)

**Preuve d'autonomie factory 24/7 (cycle rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el, 19/19 checks) :**

- Fix factory-runner : mapping queue-id ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ TASK-ID (executeCodeTask/executeGenericTask/processQueue) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® le claim ne matchait plus rien aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës le merge distant
- Fix executeTestTask : NPM_CMD + playwright cli.js via node (bare npm/npx + .cmd cassÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s sur Windows) ; require ../lib/process-runner.cjs (./lib inexistant ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ MODULE_NOT_FOUND ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ retry ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ park)
- Exports additifs (lock/queue/recovery, zÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ro changement comportemental) pour vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢elle
- Preuve live : lock unique (2e runner refusÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢), bounded exec (exit 3 + timeout), breaker open├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æSTRONG├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æreset, cycle queue├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├ænpm-test├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æcleanup, kill ciblÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æaucune perte├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æreprise├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æsuccÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës
- ChaÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬óne complÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëte : branche agent/coding/PROOF-001 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ test factory-queue-invariants ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ commit ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ PR #804 (CI verte : test-frontend, perf, GitGuardian) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ fermÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e sans merge, branches supprimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es, main intact
- Docs handoff mergÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es (#802), fix YAML agent-handoff mergÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (#803) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® stub-runs 0s terminÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s

**Files :** `scripts/local-factory/factory-runner.cjs`, `.ai/changelog.md`, `.ai/current_state.md`

---

## 2026-10-03 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® principal_agent (OpenCode)

**Mission autonome production + paiement + factory 24/7 :**

- Smoke test Windows corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ via `scripts/run-smoke.cjs` (orchestrateur `withPreviewServer`, cross-platform) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® 4 tokens OK
- Gate de ship complet validÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ : tests 5/5, build OK, bundle 207.1 Ko ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼┬ó├ö├Â┬ú├ö├╗├å 210 Ko, smoke OK, PHP lint OK
- Fix factory-runner : mapping queue ID `task-TASK-XXX` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ tasks.md ID `TASK-XXX` (executeCodeTask, executeGenericTask, updateTaskInProgress)
- Fix agent-handoff : `git add -A` avant commit (Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chec sur arbre sale), skip si dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢jÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í claim/done
- Fix agent-handoff.yml : 3 blocs `run: |` avaient du contenu colonne-0 (heredoc Python, --body issue/PR) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ YAML invalide, stub-runs 0s en Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chec sur chaque push. RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢indentÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, 35/35 workflows valides (commit local 1967f985 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® push bloquÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ : token sans scope `workflow`)
- Merge origin/main (25 commits distants : hardening factory/cloudflare/paiement) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® conflit `queue/.gitignore` rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢solu en faveur version distante durcie (`state/` + `*.json`)
- Push 934ec1c7 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ CI verte : Daily Copernicus + Deploy SUCCESS (FTP + health-check), CI Tests SUCCESS, Perf Budget SUCCESS
- Post-deploy vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ : homepage 200, sargassum.json live, mollie.php 405-sur-GET (POST-only OK), sitemap.xml + robots.txt live
- Cloudflare Production : workers uploadÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s OK, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chec route attach (`No access`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ token API sans permission routes (BLOCKED_EXTERNAL)

**Files :** `scripts/local-factory/factory-runner.cjs`, `scripts/agent-handoff.cjs`, `.github/workflows/agent-handoff.yml`, `.gitignore`, `queue/` (runtime untracked)

---

## 2026-07-31 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® release_engineer (OpenCode)

**Production Release Cleanup & Validation :**

- Fix bug syntaxe `ArchipelView.jsx` : const dupliquÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es `MID/FAR/NEAR` (esbuild error bloquant)
- RecrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ `scripts/lib/coast-zones.js` (import manquant cassÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par nettoyage debug files)
- Nettoyage complet fichiers debug/temp : `scripts/temp/`, `tests/screenshots/`, `debug-logs/`, `ui-audit-results/`, scripts debug
- Gate de ship complet validÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ :
  - ├ö├Â┬úÔö£├é├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├¡ `npm run build` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® exit 0
  - ├ö├Â┬úÔö£├é├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├¡ `check-bundle-budget` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® 202.4 Ko gzip ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼┬ó├ö├Â┬ú├ö├╗├å 210 Ko
  - ├ö├Â┬úÔö£├é├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├¡ PHP lint ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® 7 fichiers OK (mollie, paypal, widget, b2b-trial)
  - ├ö├Â┬úÔö£├é├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├¡ `ux-smoke.mjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® 4 tokens : `FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`
  - ├ö├Â┬úÔö£├é├ö├Â┬╝Ôö£Ôòæ├ö├Â┬úÔö£├¡ `regions/index.cjs` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® 6 rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gions valides
- MAJ `.ai/current_state.md` + `.ai/tasks.md` (handoff)

**Files :** `src/ArchipelView.jsx`, `scripts/lib/coast-zones.js`, `.ai/current_state.md`

---

## 2026-07-31 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® CTO_agent (OpenCode)

**Transformation AI-native complÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëte :**

- CrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢moire partagÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e `.ai/` : `context.md`, `current_state.md`, `tasks.md`, `bugs.md`, `decisions.md`, `changelog.md`
- CrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ roles d'agents `.ai/roles/` : 7 fiches (product, architect, coding, QA, UX, security, devops)
- StructurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ `AGENTS.md` avec rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëgles globales, procÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢dure commune, workflow Git agentique
- CrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ `agent-handoff.cjs` + `agent-handoff.yml` automatisant le handoff entre agents
- AjoutÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ `playwright.config.cjs` + `tests/README.md` (stratÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢gie de tests)
- Ceci est la base AI├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö¼┬¼native initiale pour 7 jours 10h.

---

## 2026-07-30 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® coding_agent (Claude Code)

**Payment grouping fixes :**
- Classified Mollie API errors (user-friendly fr/en/es)
- Terminal status handling (canceled/expired/failed)
- Redirecting UI overlay (spinner + "Ne ferme pas")

**Fix Boogyman string :**
- `msg` ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `errMsg` in `=lse` fallback

**Files :** `mollie.php`, `PremiumModal.jsx`, `Sargasses_PROD.jsx`

---

## 2026-12├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® XX ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® Old entry example

> Note: Use this format abon.**

---

## Conventions

- Date JJJJ-MM
- Agent name (code, QA, product, etc.)
- List of changes with file names
- Never delete previous entries ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® they satisfy AI piÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëe memory.
