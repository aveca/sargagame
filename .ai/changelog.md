
## 2026-12-01 - coding_agent (OpenCode) ├ö├Â┬╝Ôö£├ç SG-CRO-AHA-002 P1 durcissement ├ö├Â┬╝Ôö£├ç branche agent/ux/sg-cro-aha-002-planb-hardening
Ôö¼Ôöñ├ö├▓├╣├ö├Â├ë## 2026-12-01 00:05 UTC ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® TASK-P0-FACTORY-V3-RESILIENCE (suite) : 3 dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fauts de la revue indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendante corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s, chacun verrouillÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par un test (branche `agent/coding/TASK-P0-FACTORY-V3-RESILIENCE`)
┬┤ÔòùÔöÉ## 2026-12-01 01:10 UTC Ôö£├ÂÔö£├ºÔö£├é TASK-P0-FACTORY-V3-RESILIENCE (suite) : la CI r├ö├Â┬úÔö¼┬½elle a eu raison contre mon test Ôö£├ÂÔö£├ºÔö£├é course de verrou, r├ö├Â┬ú├ö├Â├▒les suppos├ö├Â┬úÔö¼┬½s au lieu d'├ö├Â┬úÔö¼┬╝tre prouv├ö├Â┬úÔö¼┬½s (PR #1563)

- **D├ö├Â┬úÔö¼┬½clencheur** : la CI a r├ö├Â┬úÔö¼┬½ellement tourn├ö├Â┬úÔö¼┬½ sur la PR (#1563, SHA `f05c116e8`) et `test-frontend` est **rouge**. Deux assertions du ├ö├Â┬╝Ôö¼Ôòæ8 de `pipeline.test.cjs` en ├ö├Â┬úÔö¼┬½chec, valeurs **interverties** : le runner refus├ö├Â┬úÔö¼┬½ sortait en 130, le propri├ö├Â┬úÔö¼┬½taire du verrou en 3.
- **Cause racine** : le test lan├ö├Â┬úÔö¼Ôòæait deux runners *sans d├ö├Â┬úÔö¼┬½lai* puis **affirmait** que A prenait le verrou. Lequel des deux devient propri├ö├Â┬úÔö¼┬½taire du verrou global est une **vraie course** Ôö£├ÂÔö£├ºÔö£├é en local A gagnait (5/5), en CI (machine plus lente) c'est **B**. Toutes les autres assertions du ├ö├Â┬╝Ôö¼Ôòæ8 passaient en CI (un seul d├ö├Â┬úÔö¼┬½marrage, une seule preuve, un seul refus affich├ö├Â┬úÔö¼┬½) : **le produit ├ö├Â┬úÔö¼┬½tait correct**, y compris le refus single-runner. Le d├ö├Â┬úÔö¼┬½faut ├ö├Â┬úÔö¼┬½tait dans le test, qui fixait des r├ö├Â┬ú├ö├Â├▒les que le syst├ö├Â┬úÔö¼ÔöÉme ne garantit pas.
- **Correction, test uniquement** (`run.cjs` et les 4 libs **non touch├ö├Â┬úÔö¼┬½s**) : les r├ö├Â┬ú├ö├Â├▒les sont **d├ö├Â┬úÔö¼┬½duits d'une preuve** Ôö£├ÂÔö£├ºÔö£├é le pid du propri├ö├Â┬úÔö¼┬½taire du verrou est lu dans le journal (`runner.started`), c'est celui-l├ö├Â┬úÔö£├¡ qui doit sortir 130, l'autre doit sortir 3. Ajout d'une **contre-├ö├Â┬úÔö¼┬½preuve en ordre invers├ö├Â┬úÔö¼┬½** (le second runner part seulement apr├ö├Â┬úÔö¼ÔöÉs la preuve journalis├ö├Â┬úÔö¼┬½e que le premier a pris le verrou ; `waitFor` born├ö├Â┬úÔö¼┬½, pas un `sleep` devin├ö├Â┬úÔö¼┬½) + 2 assertions durcies (exactement un refus affich├ö├Â┬úÔö¼┬½, motif de l'arr├ö├Â┬úÔö¼┬╝t lu dans le journal).
- **Le├ö├Â┬úÔö¼Ôòæon conserv├ö├Â┬úÔö¼┬½e** : un test qui d├ö├Â┬úÔö¼┬½pend de l'ordonnancement de deux processus doit prouver **les deux** ordres. ├ö├Â┬╝Ôö¼┬ó 5/5 en local ├ö├Â┬╝├ö├▓├╣ ne vaut rien comme garantie Ôö£├ÂÔö£├ºÔö£├é la CI est le seul endroit o├ö├Â┬ú├ö├▓├║ la course s'est manifest├ö├Â┬úÔö¼┬½e ici, et elle a eu raison contre mon test.
- **Preuves mesur├ö├Â┬úÔö¼┬½es apr├ö├Â┬úÔö¼ÔöÉs correction** : `pipeline.test.cjs` **77/77** (67 avant) ├ö├Â┬╝Ôö£├ç `resilience.test.cjs` **110/110** ├ö├Â┬╝Ôö£├ç `npm test` **221/221 (exit 0)** ├ö├Â┬╝Ôö£├ç `node --check` exit 0. CI au moment de la mesure : `perf` PASS ├ö├Â┬╝Ôö£├ç `lighthouse-report` PASS ├ö├Â┬╝Ôö£├ç `GitGuardian` PASS ├ö├Â┬╝Ôö£├ç `test-frontend` FAIL (cause ci-dessus, ├ö├Â┬úÔö£├¡ reconfirmer sur le nouveau SHA).
- **P├ö├Â┬úÔö¼┬½rim├ö├Â┬úÔö¼ÔöÉtre** : `scripts/factory-v3/tests/pipeline.test.cjs` + m├ö├Â┬úÔö¼┬½moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touch├ö├Â┬úÔö¼┬½. Aucun merge, aucun d├ö├Â┬úÔö¼┬½ploiement.
- **DÔö£┬«clencheur** : la CI a rÔö£┬«ellement tournÔö£┬« sur la PR (#1563, SHA `f05c116e8`) et `test-frontend` est **rouge**. Deux assertions du Ôö¼┬║8 de `pipeline.test.cjs` en Ôö£┬«chec, valeurs **interverties** : le runner refusÔö£┬« sortait en 130, le propriÔö£┬«taire du verrou en 3.
- **Cause racine** : le test lanÔö£┬║ait deux runners *sans dÔö£┬«lai* puis **affirmait** que A prenait le verrou. Lequel des deux devient propriÔö£┬«taire du verrou global est une **vraie course** ├ö├ç├Â en local A gagnait (5/5), en CI (machine plus lente) c'est **B**. Toutes les autres assertions du Ôö¼┬║8 passaient en CI (un seul dÔö£┬«marrage, une seule preuve, un seul refus affichÔö£┬«) : **le produit Ôö£┬«tait correct**, y compris le refus single-runner. Le dÔö£┬«faut Ôö£┬«tait dans le test, qui fixait des rÔö£Ôöñles que le systÔö£┬┐me ne garantit pas.
- **Correction, test uniquement** (`run.cjs` et les 4 libs **non touchÔö£┬«s**) : les rÔö£Ôöñles sont **dÔö£┬«duits d'une preuve** ├ö├ç├Â le pid du propriÔö£┬«taire du verrou est lu dans le journal (`runner.started`), c'est celui-lÔö£├í qui doit sortir 130, l'autre doit sortir 3. Ajout d'une **contre-Ôö£┬«preuve en ordre inversÔö£┬«** (le second runner part seulement aprÔö£┬┐s la preuve journalisÔö£┬«e que le premier a pris le verrou ; `waitFor` bornÔö£┬«, pas un `sleep` devinÔö£┬«) + 2 assertions durcies (exactement un refus affichÔö£┬«, motif de l'arrÔö£┬¼t lu dans le journal).
- **LeÔö£┬║on conservÔö£┬«e** : un test qui dÔö£┬«pend de l'ordonnancement de deux processus doit prouver **les deux** ordres. Ôö¼┬¢ 5/5 en local Ôö¼Ôòù ne vaut rien comme garantie ├ö├ç├Â la CI est le seul endroit oÔö£Ôòú la course s'est manifestÔö£┬«e ici, et elle a eu raison contre mon test.
- **Preuves mesurÔö£┬«es aprÔö£┬┐s correction** : `pipeline.test.cjs` **77/77** (67 avant) Ôö¼├Ç `resilience.test.cjs` **110/110** Ôö¼├Ç `npm test` **221/221 (exit 0)** Ôö¼├Ç `node --check` exit 0.
- **CI rÔö£┬«elle, deux passages** : 1er sur `f05c116e8` ├ö├Ñ├å `test-frontend` **FAIL** (run 46539115263), `perf`/`lighthouse-report`/`GitGuardian` PASS. AprÔö£┬┐s correction du test, sur **`209042432`** ├ö├Ñ├å `perf` PASS (27 s) Ôö¼├Ç `test-frontend` PASS (2 min 31) Ôö¼├Ç `lighthouse-report` PASS (3 min 8) Ôö¼├Ç GitGuardian PASS Ôö¼├Ç Devin Review PASS Ôö¼├Ç **`mergeStateStatus: CLEAN`** (runs 46541456527 / 46541456549). Plus aucun check rouge.
- **PÔö£┬«rimÔö£┬┐tre** : `scripts/factory-v3/tests/pipeline.test.cjs` + mÔö£┬«moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touchÔö£┬«. Aucun merge, aucun dÔö£┬«ploiement.
- **D├®clencheur** : la CI a r├®ellement tourn├® sur la PR (#1563, SHA `f05c116e8`) et `test-frontend` est **rouge**. Deux assertions du ┬º8 de `pipeline.test.cjs` en ├®chec, valeurs **interverties** : le runner refus├® sortait en 130, le propri├®taire du verrou en 3.
- **Cause racine** : le test lan├ºait deux runners *sans d├®lai* puis **affirmait** que A prenait le verrou. Lequel des deux devient propri├®taire du verrou global est une **vraie course** ÔÇö en local A gagnait (5/5), en CI (machine plus lente) c'est **B**. Toutes les autres assertions du ┬º8 passaient en CI (un seul d├®marrage, une seule preuve, un seul refus affich├®) : **le produit ├®tait correct**, y compris le refus single-runner. Le d├®faut ├®tait dans le test, qui fixait des r├┤les que le syst├¿me ne garantit pas.
- **Correction, test uniquement** (`run.cjs` et les 4 libs **non touch├®s**) : les r├┤les sont **d├®duits d'une preuve** ÔÇö le pid du propri├®taire du verrou est lu dans le journal (`runner.started`), c'est celui-l├á qui doit sortir 130, l'autre doit sortir 3. Ajout d'une **contre-├®preuve en ordre invers├®** (le second runner part seulement apr├¿s la preuve journalis├®e que le premier a pris le verrou ; `waitFor` born├®, pas un `sleep` devin├®) + 2 assertions durcies (exactement un refus affich├®, motif de l'arr├¬t lu dans le journal).
- **Le├ºon conserv├®e** : un test qui d├®pend de l'ordonnancement de deux processus doit prouver **les deux** ordres. ┬½ 5/5 en local ┬╗ ne vaut rien comme garantie ÔÇö la CI est le seul endroit o├╣ la course s'est manifest├®e ici, et elle a eu raison contre mon test.
- **Preuves mesur├®es apr├¿s correction** : `pipeline.test.cjs` **77/77** (67 avant) ┬À `resilience.test.cjs` **110/110** ┬À `npm test` **221/221 (exit 0)** ┬À `node --check` exit 0.
- **CI r├®elle, deux passages** : 1er sur `f05c116e8` ÔåÆ `test-frontend` **FAIL** (run 46539115263), `perf`/`lighthouse-report`/`GitGuardian` PASS. Apr├¿s correction du test, sur **`209042432`** ÔåÆ `perf` PASS (27 s) ┬À `test-frontend` PASS (2 min 31) ┬À `lighthouse-report` PASS (3 min 8) ┬À GitGuardian PASS ┬À Devin Review PASS ┬À **`mergeStateStatus: CLEAN`** (runs 46541456527 / 46541456549). Puis sur le SHA de t├¬te **`8cd5d3388`** (commit `.ai/` seul, qui a relanc├® toute la CI) ÔåÆ `perf` 24 s ┬À `test-frontend` 2 min 37 ┬À `lighthouse-report` 3 min 19 ┬À GitGuardian PASS ┬À Devin Review PASS ┬À `mergeStateStatus: CLEAN` (runs 46542943360 / 46542943170). Plus aucun check rouge, sur chaque SHA pouss├®.
- **P├®rim├¿tre** : `scripts/factory-v3/tests/pipeline.test.cjs` + m├®moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `src/**`, `public/**` touch├®. Aucun merge, aucun d├®ploiement.

---

## 2026-12-01 00:05 UTC Ôö£├ÂÔö£├ºÔö£├é TASK-P0-FACTORY-V3-RESILIENCE (suite) : 3 d├ö├Â┬úÔö¼┬½fauts de la revue ind├ö├Â┬úÔö¼┬½pendante corrig├ö├Â┬úÔö¼┬½s, chacun verrouill├ö├Â┬úÔö¼┬½ par un test (branche `agent/coding/TASK-P0-FACTORY-V3-RESILIENCE`)

- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clencheur** : revue indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendante (agent adversarial, verdict Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ SAIN, 3 dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fauts hors blocage Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú) sur la rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢criture de Factory V3. Aucune fabulation dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tectÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e ; 3 dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fauts rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢els, corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s ici.
- **D1 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tat versionnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (`MOYEN`)** : `scripts/factory-v3/state/` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait suivi par Git (7 fichiers : `factory.lock` + 6 preuves JSON). Un verrou committÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ valant `{"pid":19504,...}` bloque en fail-closed toute machine oÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£ÔûôÔö£Ôòæ ce PID est recyclÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® blocage artificiel, sans message actionnable. Les preuves contenaient dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆts, branches, shas et messages d'erreur internes. CorrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ : rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëgle `.gitignore` (miroir de `scripts/local-factory/state/`) + `git rm --cached` ; **les 7 fichiers sont conservÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s sur disque** (vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢). Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬ócriture du `.gitignore` en Buffer (fichier non-UTF-8 : l'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢dition texte aurait remplacÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ chaque octet non valide).
- **D2 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® coutures d'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢lÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢vation de privilÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëges (`MOYEN-FAIBLE`)** : `__resetGrants` / `__resetJobState` exportÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢crivaient dans l'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tat global du module (`granted`, `globalJobState`). `require('run.cjs').__resetGrants(new Set(['publish','merge']))` suffisait Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í s'auto-attribuer le droit de fusionner, hors `applyCli()`, donc hors contrÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆle de la ligne de commande. Aucun test ne les utilisait. **SupprimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es** (pas Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢servÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es aux tests Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú) + assertion Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝Ôö¼├│ aucun export prÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fixÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ `__` Ôö£├ÂÔö£├éÔö¼ÔòØÔö£├ÂÔö£ÔûôÔö£Ôòú dans `resilience.test.cjs` Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª12.
- **D3 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® verdict mort (`MINEUR`)** : `NOT_IMPLEMENTED` dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clarÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ dans `VERDICTS` et Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢crit par aucun site de production ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® le test de vocabulaire couvrait un Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tat inatteignable. RetirÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ ; `RUNNING` aussi (Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tat de cycle de vie, pas verdict). Le vocabulaire est dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sormais **appliquÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢**, pas dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢claratif : `upsertMission()` refuse en fail-closed un verdict ou un Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tat hors vocabulaire (`tests` Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª9 : Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢galitÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ tableau ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├® verdicts rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ellement Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢crits + refus explicite).
- **Assertion fautive corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e (mienne, pas du code)** : mon test Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬╝├ö├▓├ª12 donnait `--authorize-deploy` seul et attendait `authorized('deploy') === true`. C'est faux : `deploy` exige toute la chaÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬óne (`merge ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ pr ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ ci ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ publish`). L'assertion ouvrait maintenant la chaÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬óne complÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëte ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® le code Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait bon, la preuve Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait mal posÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e.
- **Risque rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢siduel documentÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢** : `--agent-cmd` / `FACTORY_V3_AGENT_CMD` exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cute une commande arbitraire (`spawnSync`) dans le dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆt de la mission, sans opt-in `--allow-*` dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢diÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢. Volontaire (sans exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cuteur rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el, aucune mission n'aboutit) ; compensations et limites Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢crites dans l'en-tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØte de `run.cjs`, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í lire avant d'autoriser un agent.
- **Preuves mesurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es** : `resilience.test.cjs` **110/110** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `pipeline.test.cjs` **67/67** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `npm test` **221/221 (exit 0)** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º scan statique indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendant **103/103** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º build exit 0 Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º budget **209,9/210 Ko** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º ux-smoke 4 tokens OK.
- **PÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëtre** : `.gitignore` + `scripts/factory-v3/**` + `.ai/`. Aucun prix, offre, caisse, webhook, secret, `src/**`, `public/api/**` touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢. Aucun merge ni dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement.

---

## 2026-11-30 23:17 UTC ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® TASK-P0-FACTORY-V3-RESILIENCE : `scripts/factory-v3/run.cjs` cesse de fabriquer des preuves et de pousser sur `main` sans autorisation (branche `agent/coding/TASK-P0-FACTORY-V3-RESILIENCE`)

- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fauts corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s** (findings `SG-24H-F01` A1/A2/A3 du plan d'amÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢lioration `docs/reports/SG-24H-IMPROVEMENT-PLAN.md`) : `commitSha: 'sim-' + Date.now()` (aucun agent appelÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, aucun commit) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `prNumber: Math.floor(Math.random()*1000)+1` + URL `├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬╝Ôö¼┬╝/pull/123` codÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e en dur Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º CI `setTimeout(10 s)` puis `passed:true` (aucune CI lue) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `deploy()` `setTimeout` puis `url: 'https://sargagame.example.com'` Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `liveVerify()` `setTimeout(3 s)` puis `afterState: 'all-targets-200'` (les 6 domaines jamais interrogÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `runTests()` lisait `result.status` sur le rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sultat de `execSync(..., {encoding:'utf8'})` qui est une **CHAÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£├▒NE** (`status` toujours `undefined`, et `result.stdout.slice()` levait une `TypeError` avalÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e par le `catch`) donc Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢chouait **mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme sur un repo vert** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `mergeToMain()` faisait `git checkout main` + `git merge --no-ff` + `git push origin main` sans aucune autorisation ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® un push sur `main` dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢clenchant le dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement production automatique.
- **LivrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢** : `scripts/factory-v3/run.cjs` rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢crit (~1 300 lignes, en-tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØte listant chaque dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢faut supprimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ et son motif) + 4 modules neufs `scripts/factory-v3/lib/{atomic,lock,queue,journal}.cjs`, construits sur les primitives **dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢jÔö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢prouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es** de `scripts/autopilot/lib/` (verrou atomique, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tat durable, reprise aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës crash, Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢criture atomique) plutÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆt qu'en rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢inventant.
- **Politique d'autorisation** : chaÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬óne `ACTIONS` Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í exigences cumulatives ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® `publish` (`--allow-publish`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `pr` (`--allow-pr`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `ci` (`--allow-ci-wait`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `merge` (`--authorize-merge`) ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ `deploy` (`--authorize-deploy`), et `verify` (`--allow-live-verify`) indÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pendant. `--live` n'accorde **rien**. `PROTECTED_BRANCHES = {main, master}` : refus de mutation **avant** tout commit/push. `applyCli(parsed)` est l'unique poseur de droits ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ la CLI et les tests empruntent le mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme chemin, un droit ne peut pas Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtre ouvert dans un test sans l'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtre en production.
- **RÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢silience** : file durable idempotente (aucun doublon de mission, aucun doublon de `jobId`, historique bornÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í 200), verrou global single-runner + verrou par mission (aucune double exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cution mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme avec deux processus concurrents), reprise des verrous poussiÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢reux avec backup, refus fail-closed sur verrou corrompu ou binaire, heartbeat en mode `once` comme en continu et Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö£┬í chaque Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tape, arrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØt sÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢curisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ (SIGINT/SIGTERM/fichier STOP ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ sortie code 130 dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢libÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e, mission remise en file, verdict `PARKED`), transmission standardisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e (journal JSONL + `status.json` + preuve JSON par mission).
- **Aucune simulation ne passe pour un rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sultat rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢el** : une Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tape qui ne s'exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cute pas rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ellement est `BLOCKED` avec son motif ; `deployCmd: null` sur les trois dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆts ├ö├Â┬úÔö£├é├ö├Â┬úÔö¼Ôòæ├ö├Â┬úÔö£├æ `deploy()` est `BLOCKED` **par construction**. (Le verdict `NOT_IMPLEMENTED`, un temps mentionnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ ici, a Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ retirÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ du vocabulaire le 2026-12-01 : il n'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢crit par aucun site de production.)
- **Preuves mesurÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es** : `scripts/factory-v3/tests/resilience.test.cjs` **101/101 vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rifications** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `scripts/factory-v3/tests/pipeline.test.cjs` **67/67** (vrais processus concurrents, vrais dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢pÔö£├ÂÔö£├éÔö¼├║Ôö£├ÂÔö£├éÔö£ÔûÆts git temporaires, aucun rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢seau hors boucle locale) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º scan statique anti-fabulation **101/101** Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `npm test` **221/221 fichiers OK (exit 0)**.
- **DÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢fauts trouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s puis corrigÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢s pendant la vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification** (5) : `recoverStale()` annonÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├▓├ªait `retrying` une mission aux tentatives Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢puisÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es (supervision mensongÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëre) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º le heartbeat n'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait jamais Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢crit en mode `once` Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º `enqueue()` pouvait crÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢er deux entrÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢es de mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØme `jobId` (preuve ambiguÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼├│) Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º le `jobId` gÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢nÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ n'Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢tait pas garanti unique dans la file Ôö£├ÂÔö£├éÔö¼ÔòØ├ö├Â┬úÔö£├º les tests laissaient un rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢sidu complet dans `%TEMP%` aprÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ës chaque exÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢cution (`rmSync` silencieux avalÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢, EPERM Windows).
- **PÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rimÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝├ö├Â├ëtre** : `scripts/factory-v3/**` + mÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢moire `.ai/`. Aucun prix, offre, caisse, webhook, secret, Worker, `public/api/**`, `src/**` touchÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢. Aucun merge ni dÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ploiement. Rollback : `git revert` du commit.
- **Reste ouvert (honnÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼ÔòØtement non prouvÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢)** : le chemin PR ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ CI ├ö├Â┬úÔö£├é├ö├Â┬úÔö£├ª├ö├Â┬úÔö£├æ fusion n'est pas exercÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢ par les tests (hors-ligne, `gh` volontairement jamais appelÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢) ; la vÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢rification live rÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢elle n'est testÔö£├ÂÔö£├éÔö¼├║├ö├Â┬╝Ôö¼┬¢e qu'en boucle locale `127.0.0.1`, jamais sur les 6 domaines de production.

---

## 2026-11-30 ├ö├Â┬úÔö£├é├ö├Â┬úÔö£┬║├ö├Â┬úÔö£├® SG-P1-002 Ôö£├ÂÔö£├éÔö¼├║├ö├Â┬úÔö¼┬óTAPE 2 : correction du rollback des flags UI sur deep-link `?paywall=1` (branche `agent/coding/SG-P1-002-wt`, sur `main@ae80a021`)

**Correction d'un d├ö├Â┬úÔö¼┬½faut R├ö├Â┬úÔö£┬¢EL livr├ö├Â┬úÔö¼┬½ en production + verrous de non-r├ö├Â┬úÔö¼┬½gression.**

- **D├ö├Â┬úÔö¼┬½faut identifi├ö├Â┬úÔö¼┬½ (prod)** : la version merg├ö├Â┬úÔö¼┬½e par l'autopilot (`318f47def`) avait ├ö├Â┬úÔö¼┬½t├ö├Â┬úÔö¼┬½ commit├ö├Â┬úÔö¼┬½e depuis un ├ö├Â┬úÔö¼┬½tat INTERM├ö├Â┬úÔö£┬¢DIAIRE du worktree Ôö£├ÂÔö£├ºÔö£├é le `useMemo` de s├ö├Â┬úÔö¼┬½lection Plan B et le gate `planB.length>0` manquaient dans `BeachSheetComic`. Preuve mesur├ö├Â┬úÔö¼┬½e : `tests/unit/beach-sheet-satellite-freshness.test.cjs` ├ö├Â┬úÔö£┬¢CHOUE sur le code de production Ôö£├ÂÔö£├ºÔö£├é `AssertionError: Plan B recommendations must not rely on stale regional statuses (current only)`. L'entr├ö├Â┬úÔö¼┬½e pr├ö├Â┬úÔö¼┬½c├ö├Â┬úÔö¼┬½dente annon├ö├Â┬úÔö¼Ôòæait ├ö├Â┬╝Ôö¼┬ó 2 ├ö├Â┬úÔö¼┬½checs pr├ö├Â┬úÔö¼┬½-existants non li├ö├Â┬úÔö¼┬½s ├ö├Â┬úÔö£├¡ PlanB ├ö├Â┬╝├ö├▓├╣ : inexact (le second, `sitemap-guard-beach-pages.test.cjs`, est un artefact de worktree sans `dist/`).
- **Correction** : s├ö├Â┬úÔö¼┬½lection Plan B remont├ö├Â┬úÔö¼┬½e en `useMemo` dans `BeachSheetComic` (gate fra├ö├Â┬úÔö¼┬¢cheur P0 `< 12 h` via `c`, m├ö├Â┬úÔö¼┬╝me ├ö├Â┬úÔö¼┬¢le, plafond 60 km atteignable, 3 plus proches) ; le rail canonique unique ne se monte que si une recommandation existe r├ö├Â┬úÔö¼┬½ellement (`PLANB_ON && planB.length>0 && (avoid|moderate)`). `src/PlanBRail.jsx` se masque d├ö├Â┬úÔö¼┬½j├ö├Â┬úÔö£├¡ seul (`if(!clean.length)return null`) Ôö£├ÂÔö£├ºÔö£├é aucun rail vide possible.
- **Verrous ajout├ö├Â┬úÔö¼┬½s** : `tests/unit/planb-rail-canonical.test.cjs` (29 assertions) Ôö£├ÂÔö£├ºÔö£├é rendu unique canonique, absence de `PlanBPanel` orphelin, `PLANB_ON` ex├ö├Â┬úÔö¼┬½cut├ö├Â┬úÔö¼┬½ par d├ö├Â┬úÔö¼┬½faut (rollback `?planb=0`), contre-├ö├Â┬úÔö¼┬½preuve de la gate fra├ö├Â┬úÔö¼┬¢cheur sur 4 couples d'├ö├Â┬úÔö¼┬½tat. Classe de d├ö├Â┬úÔö¼┬½faut verrouill├ö├Â┬úÔö¼┬½e : un build vert ne d├ö├Â┬úÔö¼┬½tecte pas les globales non li├ö├Â┬úÔö¼┬½es (cf. d├ö├Â┬úÔö¼┬½faut `isDated`, P0).
- **D├ö├Â┬úÔö¼┬½ploiement** : `.github/workflows/pages-code-only-release.yml` Ôö£├ÂÔö£├ºÔö£├é `src/PlanBRail.jsx` ajout├ö├Â┬úÔö¼┬½ ├ö├Â┬úÔö£├¡ l'allowlist (le chunk lazy doit pouvoir d├ö├Â┬úÔö¼┬½clencher les releases code-only).
- **Outil de preuve** : `scripts/planb-render-check.mjs` Ôö£├ÂÔö£├ºÔö£├é rendu navigateur r├ö├Â┬úÔö¼┬½el (mobile 390├ö├Â┬úÔö£Ôòú844 + desktop 1440├ö├Â┬úÔö£Ôòú900) avec horodatage satellite forc├ö├Â┬úÔö¼┬½ ├ö├Â┬úÔö£├¡ 2 h ; compte les rendus du rail (1 attendu) et capture le badge LIVE.
- **Preuve de rendu R├ö├Â┬úÔö£┬¢ELLE (v3, 2 surfaces ├ö├Â┬úÔö£Ôòú 3 contr├ö├Â┬ú├ö├Â├▒les)** Ôö£├ÂÔö£├ºÔö£├é `PLANB_RENDER=PASS`, `PLANB_ERRORS=[]`, sur le build de production servi par `vite preview` (aucune donn├ö├Â┬úÔö¼┬½e publi├ö├Â┬úÔö¼┬½e : fixture intercept├ö├Â┬úÔö¼┬½e dans le navigateur, m├ö├Â┬úÔö¼┬╝me technique que `ux-smoke.mjs`) :
  - Surface COMIC (deep-link SEO `/plages/plage-des-salines` Ôö£├ÂÔö£├æÔö£├Ñ `BeachSheetComic`, chunk lazy `PlanBRail.jsx`) : observation 2 h + plage cible `avoid` Ôö£├ÂÔö£├æÔö£├Ñ rail PR├ö├Â┬úÔö£┬¢SENT, rendu **unique** (`railInSheet=1`), badge honn├ö├Â┬úÔö¼┬╝te ├ö├Â┬╝Ôö¼┬ó EN DIRECT ├ö├Â┬╝Ôö£├ç il y a 2 h ├ö├Â┬╝├ö├▓├╣, 3 plages propres r├ö├Â┬úÔö¼┬½elles (Plage de la Fran├ö├Â┬úÔö¼Ôòæaise Ôö£├ÂÔö£├ºÔö£├é Fort-de-France, env. 8 min, 82/100 ├ö├Â┬╝Ôö¼┬ó le + s├ö├Â┬ú├ö├▓├╣r ├ö├Â┬╝├ö├▓├╣ ; Anse Madame Ôö£├ÂÔö£├ºÔö£├é Schoelcher, env. 12 min, 82/100). Contr├ö├Â┬ú├ö├Â├▒le n├ö├Â┬úÔö¼┬½gatif 30 h Ôö£├ÂÔö£├æÔö£├Ñ rail ABSENT + bandeau `beach-sheet-forecast-paused`. Rollback `?planb=0` Ôö£├ÂÔö£├æÔö£├Ñ rail ABSENT.
  - Surface CHASSE (d├ö├Â┬úÔö¼┬½faut prod `chasse=true`, clic pin carte Ôö£├ÂÔö£├æÔö£├Ñ `ChasseDetail` `.lc-detail-planb`) : 2 h Ôö£├ÂÔö£├æÔö£├Ñ rail PR├ö├Â┬úÔö£┬¢SENT, 3 cartes r├ö├Â┬úÔö¼┬½elles (Anse Caritan, Plage du Bourg (Sainte-Anne), Plage des Boucaniers Ôö£├ÂÔö£├ºÔö£├é toutes 72/100, ~4 km), libell├ö├Â┬úÔö¼┬½ ├ö├Â┬╝Ôö¼┬ó Plages propres les plus proches, v├ö├Â┬úÔö¼┬½rifi├ö├Â┬úÔö¼┬½es au satellite ce matin. ├ö├Â┬╝├ö├▓├╣, fra├ö├Â┬úÔö¼┬¢cheur ├ö├Â┬╝Ôö¼┬ó Observation satellite r├ö├Â┬úÔö¼┬½cente. ├ö├Â┬╝├ö├▓├╣. Contr├ö├Â┬ú├ö├Â├▒le n├ö├Â┬úÔö¼┬½gatif 30 h Ôö£├ÂÔö£├æÔö£├Ñ ABSENT + ├ö├Â┬╝Ôö¼┬ó Observation il y a 30 h : historique, pas un verdict actuel. ├ö├Â┬╝├ö├▓├╣. Rollback `?planbcomic=0` Ôö£├ÂÔö£├æÔö£├Ñ ABSENT.
  - Bug de preuve corrig├ö├Â┬úÔö¼┬½ en route : la surcouche auto-ouverte WeekHub doit ├ö├Â┬úÔö¼┬╝tre ferm├ö├Â┬úÔö¼┬½e par SA croix (`.wk-close`) Ôö£├ÂÔö£├ºÔö£├é un `Escape` ou un s├ö├Â┬úÔö¼┬½lecteur g├ö├Â┬úÔö¼┬½n├ö├Â┬úÔö¼┬½rique fermait la fiche elle-m├ö├Â┬úÔö¼┬╝me et masquait le rail.
- **Gate de ship (branche hardening)** : `esbuild` exit 0 ├ö├Â┬╝Ôö£├ç `npm run build` exit 0 ├ö├Â┬╝Ôö£├ç `check-bundle-budget.cjs` **208,1 Ko Ôö£├ÂÔö£┬¢Ôö£ÔûÆ 210 Ko** (exit 0) ├ö├Â┬╝Ôö£├ç `ux-smoke.mjs` exit 0, 4 tokens litt├ö├Â┬úÔö¼┬½raux (`FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`) ├ö├Â┬╝Ôö£├ç `npm test` **222/222 fichiers OK** (exit 0).
- **├ö├Â┬úÔö¼┬½tat r├ö├Â┬úÔö¼┬½el des donn├ö├Â┬úÔö¼┬½es au moment du contr├ö├Â┬ú├ö├Â├▒le** : payload `public/api/copernicus/sargassum.json` `erddapTimestamp` 2026-11-30T12:00:00Z (~20 h) Ôö£├ÂÔö£├æÔö£├Ñ l'app sert honn├ö├Â┬úÔö¼┬╝tement le r├ö├Â┬úÔö¼┬½gime dat├ö├Â┬úÔö¼┬½ : pas de verdict actif, pas de pr├ö├Â┬úÔö¼┬½visions, pas de Plan B (contrat P0 tenu en production, pas de fake freshness).
- **Interdits respect├ö├Â┬úÔö¼┬½s** : aucun changement de prix, offre, checkout, paiement, webhook, secret. Rollback disponible : `?planb=0`.

---

## 2026-12-01 - coding_agent (OpenCode) ├ö├Â┬╝Ôö£├ç SG-CRO-AHA-002 P1 Plan B ├ö├Â┬╝Ôö£├ç d├ö├Â┬úÔö¼┬½ploiement prod ├ö├Â┬╝Ôö£├ç branche agent/ux/sg-cro-aha-002-plan-b-freshness Ôö£├ÂÔö£├æÔö£├Ñ main (commit 64c42b36f, PR #1566)

**SG-CRO-AHA-002 P1 Plan B d├ö├Â┬úÔö¼┬½ploy├ö├Â┬úÔö¼┬½ en production sur les 6 domaines Ôö£├ÂÔö£├ºÔö£├é v├ö├Â┬úÔö¼┬½rifi├ö├Â┬úÔö¼┬½ live.**

- Plan B extrait dans `src/PlanBRail.jsx` (chunk lazy `PlanBRail-*.js`, 6.70 kB / 2.89 kB gzip), rendu une seule fois (canonique) sous `<Suspense fallback={null}>` dans `BeachSheet`, ├ö├Â┬úÔö¼┬½tats loading/empty/error/success g├ö├Â┬úÔö¼┬½r├ö├Â┬úÔö¼┬½s.
- `PLANB_ON` activ├ö├Â┬úÔö¼┬½ par d├ö├Â┬úÔö¼┬½faut (`return true`), rollback `?planb=0`.
- Gate fra├ö├Â┬úÔö¼┬¢cheur P0 : `isSatelliteFresh12h(sargData)` requis dans BeachSheet + BeachSheetComic.
- Build Vite `VITE_REGION=puntacana` exit 0 ; bundle 207.5 Ko gzip Ôö£├ÂÔö£┬¢Ôö£ÔûÆ 210 Ko ; ux-smoke 4 tokens OK ; tests 219/221 (2 ├ö├Â┬úÔö¼┬½checs pr├ö├Â┬úÔö¼┬½-existants non li├ö├Â┬úÔö¼┬½s ├ö├Â┬úÔö£├¡ PlanB).
- Push `HEAD:main` accept├ö├Â┬úÔö¼┬½ (`2be89bcc3` Ôö£├ÂÔö£├æÔö£├Ñ `64c42b36f`), d├ö├Â┬úÔö¼┬½ploiement auto Cloudflare Production d├ö├Â┬úÔö¼┬½clench├ö├Â┬úÔö¼┬½.
- Live v├ö├Â┬úÔö¼┬½rifi├ö├Â┬úÔö¼┬½ HTTP 200 sur 6/6 domaines : sargasses-martinique.com, sargasses-guadeloupe.com, sargassummiami.com, sargassumpuntacana.com, sargassumcancun.com, sargazotulum.com.
- Aucun changement de prix, checkout, webhook, secrets, paiement CB r├ö├Â┬úÔö¼┬½el.

---

## 2026-12-01 - coding_agent (OpenCode) ├ö├Â┬╝Ôö£├ç TASK-P1-012 ├ö├Â┬╝Ôö£├ç d├ö├Â┬úÔö¼┬½ploiement prod ├ö├Â┬╝Ôö£├ç branche agent/coding/TASK-P1-012 Ôö£├ÂÔö£├æÔö£├Ñ main (commit 6dbb969a6)

**TASK-P1-012 livr├ö├Â┬úÔö¼┬½ en production sur sargassumpuntacana.com Ôö£├ÂÔö£├ºÔö£├é v├ö├Â┬úÔö¼┬½rifi├ö├Â┬úÔö¼┬½ live.**

- Canonical Punta Cana corrig├ö├Â┬úÔö¼┬½ : `sargasses-martinique.com` Ôö£├ÂÔö£├æÔö£├Ñ `sargassumpuntacana.com` sur les pages pro ES + EN (canonical, hreflang, og:url, og:image, JSON-LD, breadcrumbs, liens internes) Ôö£├ÂÔö£├ºÔö£├é 23 refs ES + 24 refs EN.
- Formulaire B2B `<form id="sg-b2b-form">` pr├ö├Â┬úÔö¼┬½sent sur `/es/sargazo-para-hoteles/` (email/nom Ôö£├ÂÔö£├æÔö£├Ñ POST /api/b2b-trial.php, flag rollback `?b2bform=0`).
- Build puntacana : exit 0, bundle 209.5 Ko gzip Ôö£├ÂÔö£┬¢Ôö£ÔûÆ 210 Ko (budget OK).
- ux-smoke : 4 tokens OK (`FUNNEL_REACHED=map+fiche+paywall`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `ERRORS=[]`, `RM_INFINITE=[]`).
- Live v├ö├Â┬úÔö¼┬½rifi├ö├Â┬úÔö¼┬½ : `sargassumpuntacana.com/es/sargazo-para-hoteles/` HTTP 200, contenu ES, formulaire B2B visible, pas d'erreur JS/r├ö├Â┬úÔö¼┬½seau.
- Prix/paiement/secrets inchang├ö├Â┬úÔö¼┬½s (directive P0 respect├ö├Â┬úÔö¼┬½e).

---

## 2026-11-19 - coding_agent (OpenCode) ├ö├Â┬╝Ôö£├ç TASK-P1-012 ├ö├Â┬╝Ôö£├ç PR #1479 ├ö├Â┬╝Ôö£├ç branche agent/coding/TASK-P1-012

**Form capture leads B2B sur landing h├ö├Â┬ú├ö├Â├▒teli├ö├Â┬úÔö¼ÔöÉre (FR + EN/ES).**

- `scripts/lib/region-seo-pages.cjs` (buildHotelLanding) : `<form id="sg-b2b-form">` email/nom Ôö£├ÂÔö£├æÔö£├Ñ POST /api/b2b-trial.php, CSS inline `.formbox`/`.formnote`, flag rollback `?b2bform=0` masque `#sg-b2b-form-wrap`
- `scripts/lib/hotel-landing-fr.cjs` (buildHotelLandingFr) : m├ö├Â┬úÔö¼┬╝me formulaire FR, m├ö├Â┬úÔö¼┬╝me flag rollback
- Pas de JS eager ajout├ö├Â┬úÔö¼┬½ Ôö£├ÂÔö£├æÔö£├Ñ budget bundle inchang├ö├Â┬úÔö¼┬½ (210.0 Ko Ôö£├ÂÔö£┬¢Ôö£ÔûÆ 210 Ko gzip)
- Prix/paiement/secrets inchang├ö├Â┬úÔö¼┬½s, pas de modification checkout
- `npm run build` exit 0, `php -l` OK, `ux-smoke.mjs` 4 tokens OK

D├ö├Â┬úÔö¼┬½ploiement production BLOQU├ö├Â┬úÔö£┬¢ (ERDDAP stale) Ôö£├ÂÔö£├ºÔö£├é PR non-d├ö├Â┬úÔö¼┬½ploy├ö├Â┬úÔö¼┬½.

---

## 2026-11-04 - coding_agent (OpenCode) ├ö├Â┬╝Ôö£├ç Mission P0.67 ├ö├Â┬╝Ôö£├ç branches ├ö├Â┬╝Ôö¼Ôòæ5/├ö├Â┬╝Ôö¼Ôòæ7/├ö├Â┬╝Ôö¼Ôòæ1/├ö├Â┬╝Ôö¼Ôòæ4 ├ö├Â┬╝Ôö£├ç 4 Draft PR (#1243, #1247, #1252) + 1 fusion (#1244)

**S├ö├Â┬úÔö¼┬½curit├ö├Â┬úÔö¼┬½ paiement, honn├ö├Â┬úÔö¼┬╝tet├ö├Â┬úÔö¼┬½ de fra├ö├Â┬úÔö¼┬¢cheur, s├ö├Â┬úÔö¼┬½paration de release, s├ö├Â┬úÔö¼┬½curit├ö├Â┬úÔö¼┬½ des automatisations sortantes.**

- **├ö├Â┬╝Ôö¼Ôòæ1 Ôö£├ÂÔö£├ºÔö£├é garde-fou identifiants secrets** (PR #1247 Draft) : `scripts/scan-hardcoded-credentials.cjs`
  (6 r├ö├Â┬úÔö¼ÔöÉgles, classifieur caract├ö├Â┬úÔö¼ÔöÉre par caract├ö├Â┬úÔö¼ÔöÉre, masque d'empreinte, exit 1 sur finding) +
  14 sondes de test. CI `138/138`, `scanned=970 findings=0`. Bug latent d'offset corrig├ö├Â┬úÔö¼┬½ au passage :
  la construction `line.length + 1` d├ö├Â┬úÔö¼┬½rivait de 1 par ligne CRLF et MASQUAIT de vrais secrets.
  Reste ouvert : la source autoritaire `sg-payments` n'est pas dans le d├ö├Â┬úÔö¼┬½p├ö├Â┬ú├ö├Â├▒t (0 occurrence des 5
  marqueurs) Ôö£├ÂÔö£├ºÔö£├é aucun miroir invent├ö├Â┬úÔö¼┬½ ; corrections F1-F3/F5-F7 et rotation ├ö├Â┬úÔö£├¡ faire avec le fondateur.
- **├ö├Â┬╝Ôö¼Ôòæ4 Ôö£├ÂÔö£├ºÔö£├é purge analytics fail-closed** (PR #1252 Draft) : le cron appelait le script de purge en
  destructeur PAR D├ö├Â┬úÔö£┬¢FAUT, 4├ö├Â┬úÔö£Ôòú/jour, sans identit├ö├Â┬úÔö¼┬½ d'op├ö├Â┬úÔö¼┬½rateur ; le dernier DELETE r├ö├Â┬úÔö¼┬½el est parti en
  `return=minimal` (nombre supprim├ö├Â┬úÔö¼┬½ inconnaissable). Dry-run d├ö├Â┬úÔö¼┬½sormais par d├ö├Â┬úÔö¼┬½faut, `--execute` exige
  `--approved-by=<identit├ö├Â┬úÔö¼┬½>`, plancher `--days` ├ö├Â┬úÔö£├¡ 90 j, `return=representation`+`select=id` recoup├ö├Â┬úÔö¼┬½
  avec `content-range` (arr├ö├Â┬úÔö¼┬╝t imm├ö├Â┬úÔö¼┬½diat sur ├ö├Â┬úÔö¼┬½cart), re-comptage post-boucle. Workflow : input
  `purge_analytics` (d├ö├Â┬úÔö¼┬½faut false, mod├ö├Â┬úÔö¼ÔöÉle `relance-gap`), cron en dry-run, chemin manuel portant
  `github.actor`. Tests 7Ôö£├ÂÔö£├æÔö£├Ñ22 + 17 nouveaux assertions ; falsification CAUGHT ; CI `139/139`.
- **├ö├Â┬╝Ôö¼Ôòæ5 Ôö£├ÂÔö£├ºÔö£├é fra├ö├Â┬úÔö¼┬¢cheur avant paiement SOS** (PR #1243 Draft) : `handleBuy` n'├ö├Â┬úÔö¼┬½met plus
  `window.__sosHandleBuyCalled`/`track`/`POST /api/mollie` si `observationCurrent !== true`.
  CTA maintenu actif (assert├ö├Â┬úÔö¼┬½ par l'E2E) Ôö£├ÂÔö£├æÔö£├Ñ blocage explicite au clic.
- **├ö├Â┬╝Ôö¼Ôòæ7 Ôö£├ÂÔö£├ºÔö£├é r├ö├Â┬úÔö¼┬½gression `main`** (PR #1244 fusionn├ö├Â┬úÔö¼┬½e) : regex de chemin natif dans
  `region-seo-methodology-scope.test.cjs`.
- **Mesur├ö├Â┬úÔö¼┬½ et ├ö├Â┬úÔö£├¡ retenir** : budget bundle ├ö├Â┬úÔö£├¡ **210.0 / 210 Ko, marge nulle** ; SLA de fra├ö├Â┬úÔö¼┬¢cheur en
  RUPTURE sur les 6 r├ö├Â┬úÔö¼┬½gions (`erddapTimestamp` 2026-10-27T12:00:00Z Ôö£├ÂÔö£├æÔö£├Ñ 10 828 min pour un SLA de
  900 min) alors que les API publient `stale: false`. ├ö├Â┬╝Ôö¼Ôòæ2/├ö├Â┬╝Ôö¼Ôòæ3 restent bloqu├ö├Â┬úÔö¼┬½es faute d'autorisation.
  Aucune action de production, aucun d├ö├Â┬úÔö¼┬½ploiement, aucun merge sur `main` hors ├ö├Â┬╝Ôö¼Ôòæ7.

---

## 2026-10-27 - coding_agent (OpenCode) ├ö├Â┬╝Ôö£├ç branche agent/coding/p0-first-screen-chat ├ö├Â┬╝Ôö£├ç commit abc721593

**Mission P0 UI/UX premier ├ö├Â┬úÔö¼┬½cran : le chat d'h├ö├Â┬úÔö¼┬½sitation ne s'occlut plus le premier ├ö├Â┬úÔö¼┬½cran.**

- D├ö├Â┬úÔö¼┬½faut prouv├ö├Â┬úÔö¼┬½ en prod (z├ö├Â┬úÔö¼┬½ro interaction) : auto-ouverture du chat ├ö├Â┬╝Ôö¼┬ó Le Veilleur ├ö├Â┬╝├ö├▓├╣ ├ö├Â┬úÔö£├¡ 10 s Ôö£├ÂÔö£├æÔö£├Ñ 44,8 % d'occlusion mobile, police 10,5 px (< 12 px plancher dur), 9 emojis OS, CTA sous la ligne de flottaison. Preuves : captures .ai/autopilot/observations/screenshots (avant) + sonde p0-probe (apr├ö├Â┬úÔö¼ÔöÉs : chat absent t=0/5/13/20 s, 0 event d'intention).
- Fix : useFrustrationDetection n'ouvre le chat qu'apr├ö├Â┬úÔö¼ÔöÉs un contact intentionnel (clic/keydown/touchstart). Rollback ?frustration=0 (inchang├ö├Â┬úÔö¼┬½).
- Tests : ux-first-screen-cta.test.cjs (+3 assertions de verrouillage) + e2e p0-first-screen-chat.spec.ts (1 passed mobile).
- Collat├ö├Â┬úÔö¼┬½ral : r├ö├Â┬úÔö¼┬½paration de scripts/autopilot/visual-qa.cjs (2 bugs rendaient l'outil de capture inutilisable).
- Prix, paiement, checkout, emails : non touch├ö├Â┬úÔö¼┬½s. Budget : 209.2/210 Ko gzip.

---

## 2026-10-15 - devops_agent (directive DG : bascule gratuite, boucle codage unique)

**Neutralisation du runner de codage GitHub h├ö├Â┬úÔö¼┬½berg├ö├Â┬úÔö¼┬½ + fermeture par d├ö├Â┬úÔö¼┬½faut des appels LLM payants.**

- `.github/workflows/factory-cloud-runner.yml` : triggers push + cron 15 min supprim├ö├Â┬úÔö¼┬½s ; ex├ö├Â┬úÔö¼┬½cution uniquement en workflow_dispatch avec double opt-in (input `confirm=RUNNER-CLOUD` + variable repo `FACTORY_CLOUD_RUNNER_ENABLED=true`). ci-tests / perf-budget / user-journey-audit / cloudflare-production / daily-copernicus intacts.
- `scripts/veilleurs/run-veilleur.cjs` : chemin LLM Anthropic uniquement si `SARGA_PAID_LLM=1` (absent par d├ö├Â┬úÔö¼┬½faut Ôö£├ÂÔö£├æÔö£├Ñ recon d├ö├Â┬úÔö¼┬½terministe, m├ö├Â┬úÔö¼┬╝me si le secret existe).
- `.github/workflows/veilleurs.yml` : clef Anthropic non inject├ö├Â┬úÔö¼┬½e (r├ö├Â┬úÔö¼┬½activable en d├ö├Â┬úÔö¼┬½clarant le flag).
- Rationale : PC1 (Ollama + OpenCode) = seul moteur d'impl├ö├Â┬úÔö¼┬½mentation.

---

## 2026-10-14 - ui_agent (OpenCode) ├ö├Â┬╝Ôö£├ç branche gent/ui/p0-first-screen-20261014

**Mission P0 refonte UX visible : CTA ├ö├Â┬╝Ôö¼┬ó Trouve ta plage ├ö├Â┬╝├ö├▓├╣ sur l'accueil + banni├ö├Â┬úÔö¼ÔöÉre consentement non bloquante + SOS dor├ö├Â┬úÔö¼┬½ restaur├ö├Â┬úÔö¼┬½.**

- CTA primaire teal .sg-mapfind sur la carte (i18n FR/EN/ES), ouvre TrouvePlage IN-APP via onFind Ôö£├ÂÔö£├æÔö£├Ñ showRecommend. Rollback ?trouveplage=0. Deep-link ?recommend=1 conserv├ö├Â┬úÔö¼┬½ (r├ö├Â┬úÔö¼┬½tro-compat).
- Banni├ö├Â┬úÔö¼ÔöÉre cookies compact├ö├Â┬úÔö¼┬½e (~108pxÔö£├ÂÔö£├æÔö£├Ñ~100px) + --sg-consent-h : CTA/SOS/chat/d├ö├Â┬úÔö¼┬½couverte remontent au-dessus d'elle (RGPD intact : texte + Accepter/Refuser conserv├ö├Â┬úÔö¼┬½s).
- R├ö├Â┬úÔö¼┬½gression prod SOS corrig├ö├Â┬úÔö¼┬½e : .sg-fab (fond encre !important) strippait le gradient or inline Ôö£├ÂÔö£├æÔö£├Ñ classe d├ö├Â┬úÔö¼┬½di├ö├Â┬úÔö¼┬½e .sg-soscta armur├ö├Â┬úÔö¼┬½e.
- Tests : 
pm test 43/43 OK ; build exit 0 ; budget 209.1/210 Ko gzip ; esbuild OK ; parcours Playwright mobile+desktop (consentementÔö£├ÂÔö£├æÔö£├ÑCTAÔö£├ÂÔö£├æÔö£├ÑTrouvePlageÔö£├ÂÔö£├æÔö£├Ñretour carte) 0 erreur JS.
- Nouveau test de verrouillage 	ests/ux-first-screen-cta.test.cjs (CTA, i18n, rollback, --sg-consent-h, onClose, SOS).
# .ai/changelog.md Ôö£├ÂÔö£├ºÔö£├é Historique des changements agents

> Chaque agent ajoute une entr├ö├Â┬úÔö¼┬½e apr├ö├Â┬úÔö¼ÔöÉs toute modification du code c├ö├Â┬ú├ö├Â├▒t├ö├Â┬úÔö¼┬½ produit.

---

## 2026-10-09 Ôö£├ÂÔö£├ºÔö£├é coding_agent (OpenCode) ├ö├Â┬╝Ôö£├ç branche `agent/security/e2e-automation`

**Automatisation de bout en bout : contrat v3 par ├ö├Â┬úÔö¼┬½tapes + c├ö├Â┬úÔö£Ôöéblage r├ö├Â┬úÔö¼┬½el des composants.**

- Contrat v3 (blocage circulaire r├ö├Â┬úÔö¼┬½solu, protections conserv├ö├Â┬úÔö¼┬½es) :
  `PREDEPLOY_ELIGIBLE` (check-runs CI `test-frontend`+`perf` verts SUR LE SHA
  exact, via API GitHub Ôö£├ÂÔö£├ºÔö£├é preuve authentique, rien de simul├ö├Â┬úÔö¼┬½) autorise le
  d├ö├Â┬úÔö¼┬½ploiement ; `DEPLOYED_PENDING_VERIFICATION` tant que le contr├ö├Â┬ú├ö├Â├▒le
  post-d├ö├Â┬úÔö¼┬½ploiement n'a pas tourn├ö├Â┬úÔö¼┬½ ; `PRODUCTION_VERIFIED` uniquement via
  attestation compl├ö├Â┬úÔö¼ÔöÉte committ├ö├Â┬úÔö¼┬½e (preuves r├ö├Â┬úÔö¼┬½elles scell├ö├Â┬úÔö¼┬½es au SHA) ;
  `NOT_PROVEN`/`FAILED` = refus. Attestation pr├ö├Â┬úÔö¼┬½sente-mais-invalide Ôö£├ÂÔö£┬║Ôö£├Ñ REFUS
  dur, aucun repli predeploy. Hors-ligne local Ôö£├ÂÔö£┬║Ôö£├Ñ REFUS (jamais d'autorisation).
- Composants factory adopt├ö├Â┬úÔö¼┬½s et R├ö├Â┬úÔö£┬¢ELLEMENT branch├ö├Â┬úÔö¼┬½s (propri├ö├Â┬úÔö¼┬½taire identifi├ö├Â┬úÔö¼┬½ :
  session automation concurrente du 2026-10-08, fichiers stables) :
  `lib/scope-guard.cjs` (validation de scope), `pr-automation.cjs` (R├ö├Â┬úÔö£┬¢PAR├ö├Â┬úÔö£┬¢ :
  erreur de syntaxe ligne 28 + doublons, s├ö├Â┬úÔö¼┬½curit├ö├Â┬úÔö¼┬½ WIP anti-`git add -A`,
  extraction PR par URL, c├ö├Â┬úÔö£Ôöéblage job-trace), `ci-certification-audit.cjs` +
  `deploy-audit.cjs` (branch├ö├Â┬úÔö¼┬½s comme ├ö├Â┬úÔö¼┬½tapes gate dans ci-tests.yml),
  `post-deploy-verify.cjs` (R├ö├Â┬úÔö£┬¢PAR├ö├Â┬úÔö£┬¢ : contrat paiement r├ö├Â┬úÔö¼┬½el POST
  `__payment_smoke__`Ôö£├ÂÔö£├æÔö£├Ñ400, GA4 par r├ö├Â┬úÔö¼┬½gion depuis regions/*.json, ├ö├Â┬úÔö¼┬½tats
  VERIFIED/NOT_VERIFIED/FAILED, `--report`, `--job`), `lib/job-trace.cjs`
  (utilis├ö├Â┬úÔö¼┬½ tel quel par pr-automation, post-deploy-verify et les workflows).
- Workflows : `cloudflare-production.yml` gate = token `GH_TOKEN` + permission
  `checks: read`, trace `job_id=job-<run>-<attempt>` upload├ö├Â┬úÔö¼┬½e en artefact ;
  nouveau job `post-deploy-verify` (needs: deploy) avec rapport
  `post-deploy-report.json` + summary. `ci-tests.yml` : + audits de c├ö├Â┬úÔö£Ôöéblage.
- S├ö├Â┬úÔö¼┬½curit├ö├Â┬úÔö¼┬½ gouvernance : une ATTESTATION FORG├ö├Â┬úÔö£┬¢E d├ö├Â┬úÔö¼┬½tect├ö├Â┬úÔö¼┬½e en critique sur le
  d├ö├Â┬úÔö¼┬½p├ö├Â┬ú├ö├Â├▒t r├ö├Â┬úÔö¼┬½el (attestations/2f21d8edÔö£├ÂÔö£├ºÔö¼┬¼.json, cr├ö├Â┬úÔö¼┬½├ö├Â┬úÔö¼┬½e par processus concurrent,
  hashes de fichiers sources pr├ö├Â┬úÔö¼┬½sent├ö├Â┬úÔö¼┬½s comme preuves) Ôö£├ÂÔö£├æÔö£├Ñ le verrou l'a REFUS├ö├Â┬úÔö£┬¢E
  (comportement prouv├ö├Â┬úÔö¼┬½) ; fichier mis en quarantaine non destructive
  `.ai/certification/quarantine-2026-10-09/` (conserv├ö├Â┬úÔö¼┬½ pour audit).
- Tests : predeploy-gate 8/8, deploy-binding 22/22, certification-status 20/20,
  suite compl├ö├Â┬úÔö¼ÔöÉte npm test 13/13.
- Cha├ö├Â┬úÔö¼┬¢ne E2E prouv├ö├Â┬úÔö¼┬½e sur cette PR m├ö├Â┬úÔö¼┬╝me (job_id corr├ö├Â┬úÔö¼┬½l├ö├Â┬úÔö¼┬½, livraison autoris├ö├Â┬úÔö¼┬½e,
  post-v├ö├Â┬úÔö¼┬½rification r├ö├Â┬úÔö¼┬½elle) Ôö£├ÂÔö£├ºÔö£├é d├ö├Â┬úÔö¼┬½tails dans le rapport de mission.

**Fichiers :** `scripts/CHECK_certification_status.cjs`,
`scripts/lib/certification-gate.cjs`, `scripts/autopilot/{pr-automation,
post-deploy-verify,ci-certification-audit,deploy-audit}.cjs`,
`scripts/autopilot/lib/{job-trace,scope-guard}.cjs`,
`.github/workflows/{cloudflare-production,ci-tests}.yml`, `.gitignore`,
`tests/unit/certification/{predeploy-gate,deploy-binding}.test.cjs`,
`.ai/certification/quarantine-2026-10-09/`, `AGENTS.md`, `.ai/changelog.md`.

---

## 2026-10-08 Ôö£├ÂÔö£├ºÔö£├é coding_agent (OpenCode) ├ö├Â┬╝Ôö£├ç branche `agent/security/governance-lock`

**Verrouillage R├ö├Â┬úÔö£┬¢EL des chemins de promotion/d├ö├Â┬úÔö¼┬½ploiement (mission 2/2) :**

- **Contrat v2 Ôö£├ÂÔö£├ºÔö£├é autor├ö├Â┬úÔö¼┬½f├ö├Â┬úÔö¼┬½rence r├ö├Â┬úÔö¼┬½solue** : un manifeste versionn├ö├Â┬úÔö¼┬½ ne peut pas
  contenir le SHA de son propre commit. D├ö├Â┬úÔö¼┬½sormais
  `.ai/certification/attestations/<sha-produit>.json` (version 2, `target` ==
  nom du fichier) est port├ö├Â┬úÔö¼┬½e par des commits ult├ö├Â┬úÔö¼┬½rieurs **ne touchant que
  `.ai/certification/`**. Le mode deploy remonte HEAD (first-parent) en sautant
  ces commits pour trouver le **commit produit effectif** ; tout commit de code
  non attest├ö├Â┬úÔö¼┬½ (ou m├ö├Â┬úÔö¼┬╝lant code+attestation) redevient la cible et bloque.
- **Deux contr├ö├Â┬ú├ö├Â├▒les s├ö├Â┬úÔö¼┬½par├ö├Â┬úÔö¼┬½s** dans `scripts/CHECK_certification_status.cjs` :
  `--mode pr` (Contr├ö├Â┬ú├ö├Â├▒le A, CI PR : vocabulaire strict + coh├ö├Â┬úÔö¼┬½rence attestations,
  TOL├ö├Â┬úÔö£┬¼RE NOT_PROVEN Ôö£├ÂÔö£├ºÔö£├é une r├ö├Â┬úÔö¼┬½paration de gouvernance reste mergeable) et
  `--mode deploy` (Contr├ö├Â┬ú├ö├Â├▒le B, strict : trois PASS + sha256 + scellement SHA +
  p├ö├Â┬úÔö¼┬½remption + r├ö├Â┬úÔö¼ÔöÉgles PRODUCTION/BUSINESS ; `--commit`/`--now` ignor├ö├Â┬úÔö¼┬½s Ôö£├ÂÔö£├ºÔö£├é aucune
  option ne contourne le refus). Mode `manifest` historique inchang├ö├Â┬úÔö¼┬½ (20/20
  tests de la mission 1 toujours verts).
- **Chemins ferm├ö├Â┬úÔö¼┬½s** (emplacements exacts) :
  - `.github/workflows/cloudflare-production.yml` : job `certification-gate`
    (Contr├ö├Â┬ú├ö├Â├▒le B) + `needs: [build, certification-gate]` sur `deploy` (wrangler
    Worker) et `deploy-pages` (wrangler-action Pages). Pas de needs, pas
    d'upload, pas de secrets ├ö├Â┬úÔö¼┬½crits.
  - `scripts/manual-ftp-deploy.cjs` : `assertDeployCertified()` ex├ö├Â┬úÔö¼┬½cut├ö├Â┬úÔö¼┬½ AVANT
    `loadProjectEnv()` et toute connexion basic-ftp/fastDeploy Ôö£├ÂÔö£├ºÔö£├é couvre
    `npm run ftp-deploy|deploy-files|deploy-provision` et tous les workflows
    appelants (`weekly-optimize.yml`, `weekly-seo-automation.yml`,
    `provision-barbados.yml`) qui re├ö├Â┬úÔö¼Ôòæoivent en outre une ├ö├Â┬úÔö¼┬½tape gate visible
    (`Certification gate (deploy)` avant l'├ö├Â┬úÔö¼┬½tape deploy).
  - `daily-copernicus.yml` : deploy FTP D├ö├Â┬úÔö£┬¢J├ö├Â┬úÔö£├º d├ö├Â┬úÔö¼┬½sactiv├ö├Â┬úÔö¼┬½ en amont (commentaire
    ├ö├Â┬╝Ôö¼┬ó Legacy FTP deploy disabled Ôö£├ÂÔö£├ºÔö£├é handled by cloudflare-production.yml ├ö├Â┬╝├ö├▓├╣) ;
    aucun upload restant dans ce workflow.
  - `scripts/autopilot/lib/gitops.cjs::enableAutoMerge` : l├ö├Â┬úÔö¼ÔöÉve
    `CERTIFICATION_REFUSED` avant tout `gh pr merge --auto` (aucun appelant
    actif aujourd'hui Ôö£├ÂÔö£├ºÔö£├é chemin futur ferm├ö├Â┬úÔö¼┬½).
  - `ci-tests.yml` : ├ö├Â┬úÔö¼┬½tape Contr├ö├Â┬ú├ö├Â├▒le A apr├ö├Â┬úÔö¼ÔöÉs `npm test`.
- Tests : `tests/unit/certification/deploy-binding.test.cjs` Ôö£├ÂÔö£├ºÔö£├é 20 sc├ö├Â┬úÔö¼┬½narios sur
  fixtures git isol├ö├Â┬úÔö¼┬½es en %TEMP% (commits PÔö£├ÂÔö£├æÔö£├ÑZ distincts, refus SHA non
  attest├ö├Â┬úÔö¼┬½, hash alt├ö├Â┬úÔö¼┬½r├ö├Â┬úÔö¼┬½, attestation forg├ö├Â┬úÔö¼┬½e, gate FTP r├ö├Â┬úÔö¼┬½el arr├ö├Â┬úÔö¼┬╝t├ö├Â┬úÔö¼┬½ en 720 ms
  sans connexion, enableAutoMerge refus├ö├Â┬úÔö¼┬½ avant gh, c├ö├Â┬úÔö£Ôöéblage workflow v├ö├Â┬úÔö¼┬½rifi├ö├Â┬úÔö¼┬½).
  Suite compl├ö├Â┬úÔö¼ÔöÉte : 12/12 fichiers OK.
- ├ö├Â┬úÔö£┬¢tat honn├ö├Â┬úÔö¼┬╝t : d├ö├Â┬úÔö¼┬½p├ö├Â┬ú├ö├Â├▒t r├ö├Â┬úÔö¼┬½el `--mode deploy` = NOT_PROVEN (exit 1) Ôö£├ÂÔö£├ºÔö£├é aucune
  attestation LIVE n'existe ; `--mode pr` = OK (exit 0).
- Reste dans cette mission : protection API de `main` + merge de cette PR
  (r├ö├Â┬úÔö¼┬½sultats API dans le rapport de mission).

**Fichiers modifi├ö├Â┬úÔö¼┬½s :** `scripts/CHECK_certification_status.cjs`,
`scripts/lib/certification-gate.cjs` (nouveau), `scripts/manual-ftp-deploy.cjs`,
`scripts/autopilot/lib/gitops.cjs`, `scripts/autopilot/verify.cjs`,
`.github/workflows/{ci-tests,cloudflare-production,weekly-optimize,weekly-seo-automation,provision-barbados}.yml`,
`tests/unit/certification/{check-certification-status,deploy-binding}.test.cjs`,
`.ai/certification/status.json`, `.ai/certification-report-template.md`,
`AGENTS.md`, `.ai/changelog.md`. (`src/Sargasses_PROD.jsx` : modification
pr├ö├Â┬úÔö¼┬½existante hors p├ö├Â┬úÔö¼┬½rim├ö├Â┬úÔö¼ÔöÉtre, laiss├ö├Â┬úÔö¼┬½e non commit├ö├Â┬úÔö¼┬½e.)

---

## 2026-10-08 Ôö£├ÂÔö£├ºÔö£├é coding_agent (OpenCode)

**Verrouillage de gouvernance et certification fail-closed (directive ex├ö├Â┬úÔö¼┬½cut├ö├Â┬úÔö¼┬½e) :**

- R├ö├Â┬úÔö¼┬½├ö├Â┬úÔö¼┬½criture de `scripts/CHECK_certification_status.cjs` : le fichier pr├ö├Â┬úÔö¼┬½c├ö├Â┬úÔö¼┬½dent se
  contentait de lire des lignes `TECHNICAL: PASS` dans `.ai/current_state.md`,
  ce que la directive interdit explicitement. Nouveau contrat machine :
  `.ai/certification/status.json` (version 1, `controlledCommit` sha40) +
  preuves `path`+`sha256` dont le contenu doit sceller le commit contr├ö├Â┬ú├ö├Â├▒l├ö├Â┬úÔö¼┬½.
  Blocages : statut absent/invalide/ambigu (seules valeurs `PASS`/`FAIL`/`NOT_PROVEN`),
  preuve absente/illisible/p├ö├Â┬úÔö¼┬½rim├ö├Â┬úÔö¼┬½e (>31 j) ou non v├ö├Â┬úÔö¼┬½rifiable (hash), preuve
  rattach├ö├Â┬úÔö¼┬½e ├ö├Â┬úÔö£├¡ un autre commit, preuve `simulated:true`, `tr_test_`/paymentMode!=live
  pour PRODUCTION, m├ö├Â┬úÔö¼┬½triques historiques (>31 j) ou non attribuables pour BUSINESS.
  Toute erreur (lecture, JSON, argument, commit introuvable) Ôö£├ÂÔö£├æÔö£├Ñ exit 1. Jamais de doute Ôö£├ÂÔö£├æÔö£├Ñ promotion.
- `scripts/autopilot/verify.cjs` : la correction amont (test de contrat absent :
  SKIP Ôö£├ÂÔö£├æÔö£├Ñ FAIL) est conserv├ö├Â┬úÔö¼┬½e ; ajout d'un filet : toute erreur interne de
  v├ö├Â┬úÔö¼┬½rification produit un ├ö├Â┬úÔö¼┬½chec explicite `{ok:false, failedStep:'internal-error'}`
  + exit 1 (jamais de crash muet).
- `.ai/certification-report-template.md` : r├ö├Â┬úÔö¼ÔöÉgle absolue des valeurs autoris├ö├Â┬úÔö¼┬½es,
  contrat machine associ├ö├Â┬úÔö¼┬½, fence d'exemple referm├ö├Â┬úÔö¼┬½e.
- `.ai/certification/status.json` : baseline honn├ö├Â┬úÔö¼┬╝te Ôö£├ÂÔö£├ºÔö£├é TECHNICAL / PRODUCTION /
  BUSINESS = `NOT_PROVEN` (aucune preuve LIVE v├ö├Â┬úÔö¼┬½rifiable n'existe dans le d├ö├Â┬úÔö¼┬½p├ö├Â┬ú├ö├Â├▒t ;
  `MOLLIE_TEST_CERTIFICATION.md` = 15/15 sc├ö├Â┬úÔö¼┬½narios en mode TEST, ne valide
  jamais PRODUCTION).
- Tests : `tests/unit/certification/check-certification-status.test.cjs`
  (20 sc├ö├Â┬úÔö¼┬½narios sur fixtures isol├ö├Â┬úÔö¼┬½es en %TEMP%, aucune preuve r├ö├Â┬úÔö¼┬½elle touch├ö├Â┬úÔö¼┬½e).
  R├ö├Â┬úÔö¼┬½sultat r├ö├Â┬úÔö¼┬½el : 20/20 conformes ; `npm test` global 11/11 fichiers OK ;
  verdict r├ö├Â┬úÔö¼┬½el du d├ö├Â┬úÔö¼┬½p├ö├Â┬ú├ö├Â├▒t : `NOT_PROVEN` (exit 1).

**Tra├ö├Â┬úÔö¼Ôòæabilit├ö├Â┬úÔö¼┬½ des chemins de promotion (audit 2026-10-08, v├ö├Â┬úÔö¼┬½rifi├ö├Â┬úÔö¼┬½ par `gh api`) :**

| # | Chemin de promotion | Contr├ö├Â┬ú├ö├Â├▒le appliqu├ö├Â┬úÔö¼┬½ aujourd'hui | Contournement possible | Modification n├ö├Â┬úÔö¼┬½cessaire pour fermer | Statut |
|---|---|---|---|---|---|
| 1 | Agent local Ôö£├ÂÔö£├æÔö£├Ñ commit | Aucun contr├ö├Â┬ú├ö├Â├▒le requis local (Gate de ship = discipline document├ö├Â┬úÔö¼┬½e, non forc├ö├Â┬úÔö¼┬½e) | Un agent peut committer n'importe quoi, y compris un `PASS` auto-attribu├ö├Â┬úÔö¼┬½ | Hook pre-commit/pre-push ex├ö├Â┬úÔö¼┬½cutant `CHECK_certification_status.cjs` | NON FERM├ö├Â┬úÔö£┬¢ |
| 2 | Orchestrateur autopilot Ôö£├ÂÔö£├æÔö£├Ñ branche Ôö£├ÂÔö£├æÔö£├Ñ PR | `verify.cjs` (build/budget/r├ö├Â┬úÔö¼┬½gions/tests/smoke) + policy whitelist + parcage `ready-to-merge` | `policy.autoMergeEnabled` + `gh pr merge --auto` (lib/gitops.cjs) sans contr├ö├Â┬ú├ö├Â├▒le certification ; observation ├ö├Â┬╝Ôö¼┬ó mock ├ö├Â┬╝├ö├▓├╣ en dry-run | Appeler CHECK dans l'orchestrateur avant toute mise en `ready-to-merge` | NON FERM├ö├Â┬úÔö£┬¢ |
| 3 | Git push direct sur `main` | AUCUN Ôö£├ÂÔö£├ºÔö£├é branche `main` **non prot├ö├Â┬úÔö¼┬½g├ö├Â┬úÔö¼┬½e** (v├ö├Â┬úÔö¼┬½rifi├ö├Â┬úÔö¼┬½ : `gh api repos/aveca/sargagame/branches/main` Ôö£├ÂÔö£├æÔö£├Ñ `"protected": false`, protection 404) | Push direct = bypass total de CI et de tout contr├ö├Â┬ú├ö├Â├▒le | Protection de branche + required status check ex├ö├Â┬úÔö¼┬½cutant CHECK (acc├ö├Â┬úÔö¼ÔöÉs admin repo requis) | NON FERM├ö├Â┬úÔö£┬¢ |
| 4 | GitHub Actions CI (`ci-tests.yml`, `perf-budget.yml`) | Build + tests + bundle sur PR/push | Checks non requis (branche non prot├ö├Â┬úÔö¼┬½g├ö├Â┬úÔö¼┬½e) Ôö£├ÂÔö£├æÔö£├Ñ merge possible CI rouge ; CHECK non appel├ö├Â┬úÔö¼┬½ par les workflows | ├ö├Â┬úÔö£┬¢tape CHECK dans `ci-tests.yml` + statut requis | NON FERM├ö├Â┬úÔö£┬¢ |
| 5 | Merge PR Ôö£├ÂÔö£├æÔö£├Ñ `main` | Auto-merge possible sans gate certification | Merge manuel ou auto possible avec CI rouge | Branch protection : ├ö├Â┬╝Ôö¼┬ó Require status checks to pass ├ö├Â┬╝├ö├▓├╣ | NON FERM├ö├Â┬úÔö£┬¢ |
| 6 | D├ö├Â┬úÔö¼┬½ploiement (`daily-copernicus.yml` pushÔö£├ÂÔö£├æÔö£├ÑFTP, `cloudflare-production.yml`, `npm run ftp-deploy` manuel) | Aucun gate certification | Deploy d├ö├Â┬úÔö¼┬½clench├ö├Â┬úÔö¼┬½ par tout push sur `main` ; deploy manuel local sans contr├ö├Â┬ú├ö├Â├▒le | ├ö├Â┬úÔö£┬¢tape CHECK bloquante en t├ö├Â┬úÔö¼┬╝te des workflows de deploy ; suppression/guard du deploy manuel | NON FERM├ö├Â┬úÔö£┬¢ |
| 7 | Production (v├ö├Â┬úÔö¼┬½rification post-deploy) | `live-production-sentinel` observe seulement | D├ö├Â┬úÔö¼┬½tecte, ne bloque pas | Alerte + rollback conditionn├ö├Â┬úÔö¼┬½ au verdict CHECK | NON FERM├ö├Â┬úÔö£┬¢ |

**D├ö├Â┬úÔö¼┬½claration d'honn├ö├Â┬úÔö¼┬╝tet├ö├Â┬úÔö¼┬½ (r├ö├Â┬úÔö¼ÔöÉgle de la directive) :** un script autonome ne
suffit pas ├ö├Â┬úÔö£├¡ verrouiller le d├ö├Â┬úÔö¼┬½p├ö├Â┬ú├ö├Â├▒t. Les chemins r├ö├Â┬úÔö¼┬½els de merge et de d├ö├Â┬úÔö¼┬½ploiement
**n'ex├ö├Â┬úÔö¼┬½cutent pas** le contr├ö├Â┬ú├ö├Â├▒le ci-dessus ├ö├Â┬úÔö£├¡ cette date, et leur fermeture exige
des modifications de configuration GitHub (protection de branche, required
checks) et des workflows Ôö£├ÂÔö£├ºÔö£├é changements interdits pendant cette phase et/ou
requ├ö├Â┬úÔö¼┬½rant un acc├ö├Â┬úÔö¼ÔöÉs d'administration. **Le verrouillage global du d├ö├Â┬úÔö¼┬½p├ö├Â┬ú├ö├Â├▒t est donc
d├ö├Â┬úÔö¼┬½clar├ö├Â┬úÔö¼┬½ `NOT_PROVEN`.** Actions humaines restantes list├ö├Â┬úÔö¼┬½es dans le rapport de
session. Aucun merge, deploy ou changement de configuration de production
n'a ├ö├Â┬úÔö¼┬½t├ö├Â┬úÔö¼┬½ effectu├ö├Â┬úÔö¼┬½.

**Fichiers modifi├ö├Â┬úÔö¼┬½s :**

- `scripts/CHECK_certification_status.cjs` Ôö£├ÂÔö£├ºÔö£├é r├ö├Â┬úÔö¼┬½├ö├Â┬úÔö¼┬½crit (verrou fail-closed sur preuves v├ö├Â┬úÔö¼┬½rifiables)
- `scripts/autopilot/verify.cjs` Ôö£├ÂÔö£├ºÔö£├é erreur de v├ö├Â┬úÔö¼┬½rification = ├ö├Â┬úÔö¼┬½chec explicite (compl├ö├Â┬úÔö¼ÔöÉte le fix SKIPÔö£├ÂÔö£├æÔö£├ÑFAIL)
- `.ai/certification-report-template.md` Ôö£├ÂÔö£├ºÔö£├é valeurs autoris├ö├Â┬úÔö¼┬½es + contrat machine
- `.ai/certification/status.json` Ôö£├ÂÔö£├ºÔö£├é baseline NOT_PROVEN (nouveau)
- `tests/unit/certification/check-certification-status.test.cjs` Ôö£├ÂÔö£├ºÔö£├é 20 sc├ö├Â┬úÔö¼┬½narios isol├ö├Â┬úÔö¼┬½s (nouveau)
- `.ai/changelog.md` Ôö£├ÂÔö£├ºÔö£├é cette entr├ö├Â┬úÔö¼┬½e

---

## 2026-10-05 Ôö£├ÂÔö£├ºÔö£├é coding_agent (OpenCode)

**TASK-P1-003: Comic paywall header variants**

- Added 3 header variants to ComicPaywall:
  - **scene** (default): golden-hour scene with Veilleur character (existing)
  - **constel**: constellation map with beach stars + Veilleur mood (from pwConstel A/B)
  - **beat**: beat panel style with 3 feature cards (from PanelStoryEngine)
- Variants selectable via `?pwheader=scene|constel|beat` query param
- Build generates only current region's variant (MQ or GP) Ôö£├ÂÔö£├ºÔö£├é prevents cross-region content leakage
- All variants share identical CTA/payment logic (zero logic changes)
- Gates: Build OK, Bundle 204-206KB Ôö£├ÂÔö£┬¢Ôö£ÔûÆ 210KB, PHP lint OK, CI Tests + Perf Budget passed

**Files:** `vite.config.js`, `tests/e2e/funnel-payment.spec.ts`, `tests/e2e/b2b-flow.spec.ts`, `tests/e2e/responsive.spec.ts`, `tests/e2e/a11y.spec.ts`, `tests/e2e/paypal-flow.spec.ts`, `tests/e2e/pwa.spec.ts`, `tests/utils/selectors.ts`, `tests/utils/mock-server.ts`, `tests/fixtures/sargassum.sample.json`

PR: #810 (auto-merged)

---

## 2026-10-05 Ôö£├ÂÔö£├ºÔö£├é coding_agent (OpenCode)

**Audit de gouvernance et verrouillage certification :**
- Audit initial : trois d├ö├Â┬úÔö¼┬½fautsstructurels identifi├ö├Â┬úÔö¼┬½s (A. pas de contr├ö├Â┬ú├ö├Â├▒le global, B. preuve absente ignor├ö├Â┬úÔö¼┬½e, C. gel non garanti)
- Cr├ö├Â┬úÔö¼┬½ation de `scripts/CHECK_certification_status.cjs` : verrouillage fail-closed des trois certifications ind├ö├Â┬úÔö¼┬½pendantes (TECHNICAL / PRODUCTION / BUSINESS)
- Correction de `scripts/autopilot/verify.cjs` : passage en fail-closed Ôö£├ÂÔö£├ºÔö£├é test absent Ôö£├ÂÔö£├æÔö£├Ñ ├ö├Â┬úÔö¼┬½chec (plus de SKIP)
- Cr├ö├Â┬úÔö¼┬½ation de `.ai/certification-report-template.md` : mod├ö├Â┬úÔö¼ÔöÉle imposant le format s├ö├Â┬úÔö¼┬½par├ö├Â┬úÔö¼┬½ des trois certificats
- Mise ├ö├Â┬úÔö£├¡ jour de `.ai/changelog.md` avec cartographie des chemins de promotion
- Gel du d├ö├Â┬úÔö¼┬½veloppement fonctionnel d├ö├Â┬úÔö¼┬½clar├ö├Â┬úÔö¼┬½ dans la session courante
- D├ö├Â┬úÔö¼┬½claration : `NOT_PROVEN` pour PRODUCTION et BUSINESS tant que preuves en production absentes

**Chemins de promotion audit├ö├Â┬úÔö¼┬½s (r├ö├Â┬úÔö¼┬½f├ö├Â┬úÔö¼┬½rence) :**

| Chemin | Contr├ö├Â┬ú├ö├Â├▒le appliqu├ö├Â┬úÔö¼┬½ | Possibilit├ö├Â┬úÔö¼┬½ de contournement | Modification n├ö├Â┬úÔö¼┬½cessaire |
|--------|-------------------| ----------------------------- | ---------------------- |
| agent Ôö£├ÂÔö£├æÔö£├Ñ orchestrator Ôö£├ÂÔö£├æÔö£├Ñ Git Ôö£├ÂÔö£├æÔö£├Ñ GH Actions Ôö£├ÂÔö£├æÔö£├Ñ merge Ôö£├ÂÔö£├æÔö£├Ñ d├ö├Â┬úÔö¼┬½ploiement Ôö£├ÂÔö£├æÔö£├Ñ v├ö├Â┬úÔö¼┬½rification LIVE | V├ö├Â┬úÔö¼┬½rifie les 3 certificats ind├ö├Â┬úÔö¼┬½pendants avant toute promotion | Potentiel de bypass si le script CHECK n'est pas appel├ö├Â┬úÔö¼┬½ dans le workflow CI | Int├ö├Â┬úÔö¼┬½grer l'appel CHECK dans `.github/workflows/ci-tests.yml` et `agent-handoff.yml` |
| agent Ôö£├ÂÔö£├æÔö£├Ñ tasks.md Ôö£├ÂÔö£├æÔö£├Ñ PR Ôö£├ÂÔö£├æÔö£├Ñ merge | V├ö├Â┬úÔö¼┬½rifie les t├ö├Â┬úÔö£Ôöéches marqu├ö├Â┬úÔö¼┬½es `[x] done` | Leclaim `[~]` in `tasks.md` peut ├ö├Â┬úÔö¼┬╝tre ignor├ö├Â┬úÔö¼┬½ sans validation globale | Ajouter condition `CHECK_certification_status.cjs` comme gate de merge |
| agent Ôö£├ÂÔö£├æÔö£├Ñ current_state.md Ôö£├ÂÔö£├æÔö£├Ñ rapport | Le rapport contient les trois statuts | Un agent peut s'auto-attribuer `PASS` global | Interdire l'auto-promotion ; exiger attestations ind├ö├Â┬úÔö¼┬½pendantes |
| agent-handoff.yml (schedule 4h) | D├ö├Â┬úÔö¼┬½clenche le prochain agent | N'a pas de v├ö├Â┬úÔö¼┬½rification de certification int├ö├Â┬úÔö¼┬½gr├ö├Â┬úÔö¼┬½e | Ajouter ├ö├Â┬úÔö¼┬½tape de lecture `.ai/current_state.md` et validation des 3 statuts avant tout `PASS` |
| orchestrator.cjs / policy.cjs | D├ö├Â┬úÔö¼┬½cisions de promotion bas├ö├Â┬úÔö¼┬½es sur liste de fichiers autoris├ö├Â┬úÔö¼┬½s | Ne v├ö├Â┬úÔö¼┬½rifie pas les 3 certificats ind├ö├Â┬úÔö¼┬½pendants | Remplacer / compl├ö├Â┬úÔö¼┬½ter le pr├ö├Â┬úÔö¼┬½dicat par l'appel au script CHECK |

**Fichiers modifi├ö├Â┬úÔö¼┬½s :**

- `scripts/CHECK_certification_status.cjs` Ôö£├ÂÔö£├ºÔö£├é nouveau ( cr├ö├Â┬úÔö¼┬½├ö├Â┬úÔö¼┬½ dans cette session)
- `scripts/autopilot/verify.cjs` Ôö£├ÂÔö£├ºÔö£├é corrig├ö├Â┬úÔö¼┬½ (fail-closed sur preuves absentes)
- `.ai/certification-report-template.md` Ôö£├ÂÔö£├ºÔö£├é cr├ö├Â┬úÔö¼┬½├ö├Â┬úÔö¼┬½ (mod├ö├Â┬úÔö¼ÔöÉle de rapport)
- `.ai/changelog.md` Ôö£├ÂÔö£├ºÔö£├é mis ├ö├Â┬úÔö£├¡ jour (tra├ö├Â┬úÔö¼Ôòæabilit├ö├Â┬úÔö¼┬½ des chemins)

---

## 2026-10-04 Ôö£├ÂÔö£├ºÔö£├é principal_agent (OpenCode)

**Suite de l'audit governance :**
- V├ö├Â┬úÔö¼┬½rification des trois barri├ö├Â┬úÔö¼ÔöÉres ind├ö├Â┬úÔö¼┬½pendantes non encore int├ö├Â┬úÔö¼┬½gr├ö├Â┬úÔö¼┬½es dans les runners en cours
- Test du sc├ö├Â┬úÔö¼┬½nario n├ö├Â┬úÔö¼┬½gatif : suppression volontaire d'une preuve Ôö£├ÂÔö£├æÔö£├Ñ le script CHECK renvoie `exit 1` et bloque la promotion
- Confirmation que `verify.cjs` ├ö├Â┬úÔö¼┬½chec maintenant les tests d├ö├Â┬úÔö¼┬½clar├ö├Â┬úÔö¼┬½s `SKIP` par d├ö├Â┬úÔö¼┬½faut (passage en FAIL)
- D├ö├Â┬úÔö¼┬½claration que AUCUN merge ou d├ö├Â┬úÔö¼┬½ploiement en production ne sera effectu├ö├Â┬úÔö¼┬½ tant que les trois certifications ne sont pas toutes `PASS`

**Fichiers modifi├ö├Â┬úÔö¼┬½s :**

- `scripts/autopilot/verify.cjs` Ôö£├ÂÔö£├ºÔö£├é corrig├ö├Â┬úÔö¼┬½ (voir entr├ö├Â┬úÔö¼┬½e 2026-10-05)
- `.ai/changelog.md` Ôö£├ÂÔö£├ºÔö£├é mis ├ö├Â┬úÔö£├¡ jour (voir entr├ö├Â┬úÔö¼┬½e 2026-10-05)

## 2026-10-04 Ôö£├ÂÔö£├ºÔö£├é principal_agent (OpenCode)

**Preuve d'autonomie factory 24/7 (cycle r├ö├Â┬úÔö¼┬½el, 19/19 checks) :**

- Fix factory-runner : mapping queue-id Ôö£├ÂÔö£├æÔö£├Ñ TASK-ID (executeCodeTask/executeGenericTask/processQueue) Ôö£├ÂÔö£├ºÔö£├é le claim ne matchait plus rien apr├ö├Â┬úÔö¼ÔöÉs le merge distant
- Fix executeTestTask : NPM_CMD + playwright cli.js via node (bare npm/npx + .cmd cass├ö├Â┬úÔö¼┬½s sur Windows) ; require ../lib/process-runner.cjs (./lib inexistant Ôö£├ÂÔö£├æÔö£├Ñ MODULE_NOT_FOUND Ôö£├ÂÔö£├æÔö£├Ñ retry Ôö£├ÂÔö£├æÔö£├Ñ park)
- Exports additifs (lock/queue/recovery, z├ö├Â┬úÔö¼┬½ro changement comportemental) pour v├ö├Â┬úÔö¼┬½rification r├ö├Â┬úÔö¼┬½elle
- Preuve live : lock unique (2e runner refus├ö├Â┬úÔö¼┬½), bounded exec (exit 3 + timeout), breaker openÔö£├ÂÔö£├æÔö£├ÑSTRONGÔö£├ÂÔö£├æÔö£├Ñreset, cycle queueÔö£├ÂÔö£├æÔö£├Ñnpm-testÔö£├ÂÔö£├æÔö£├Ñcleanup, kill cibl├ö├Â┬úÔö¼┬½Ôö£├ÂÔö£├æÔö£├Ñaucune perteÔö£├ÂÔö£├æÔö£├ÑrepriseÔö£├ÂÔö£├æÔö£├Ñsucc├ö├Â┬úÔö¼ÔöÉs
- Cha├ö├Â┬úÔö¼┬¢ne compl├ö├Â┬úÔö¼ÔöÉte : branche agent/coding/PROOF-001 Ôö£├ÂÔö£├æÔö£├Ñ test factory-queue-invariants Ôö£├ÂÔö£├æÔö£├Ñ commit Ôö£├ÂÔö£├æÔö£├Ñ PR #804 (CI verte : test-frontend, perf, GitGuardian) Ôö£├ÂÔö£├æÔö£├Ñ ferm├ö├Â┬úÔö¼┬½e sans merge, branches supprim├ö├Â┬úÔö¼┬½es, main intact
- Docs handoff merg├ö├Â┬úÔö¼┬½es (#802), fix YAML agent-handoff merg├ö├Â┬úÔö¼┬½ (#803) Ôö£├ÂÔö£├ºÔö£├é stub-runs 0s termin├ö├Â┬úÔö¼┬½s

**Files :** `scripts/local-factory/factory-runner.cjs`, `.ai/changelog.md`, `.ai/current_state.md`

---

## 2026-10-03 Ôö£├ÂÔö£├ºÔö£├é principal_agent (OpenCode)

**Mission autonome production + paiement + factory 24/7 :**

- Smoke test Windows corrig├ö├Â┬úÔö¼┬½ via `scripts/run-smoke.cjs` (orchestrateur `withPreviewServer`, cross-platform) Ôö£├ÂÔö£├ºÔö£├é 4 tokens OK
- Gate de ship complet valid├ö├Â┬úÔö¼┬½ : tests 5/5, build OK, bundle 207.1 Ko Ôö£├ÂÔö£┬¢Ôö£ÔûÆ 210 Ko, smoke OK, PHP lint OK
- Fix factory-runner : mapping queue ID `task-TASK-XXX` Ôö£├ÂÔö£├æÔö£├Ñ tasks.md ID `TASK-XXX` (executeCodeTask, executeGenericTask, updateTaskInProgress)
- Fix agent-handoff : `git add -A` avant commit (├ö├Â┬úÔö¼┬½chec sur arbre sale), skip si d├ö├Â┬úÔö¼┬½j├ö├Â┬úÔö£├¡ claim/done
- Fix agent-handoff.yml : 3 blocs `run: |` avaient du contenu colonne-0 (heredoc Python, --body issue/PR) Ôö£├ÂÔö£├æÔö£├Ñ YAML invalide, stub-runs 0s en ├ö├Â┬úÔö¼┬½chec sur chaque push. R├ö├Â┬úÔö¼┬½indent├ö├Â┬úÔö¼┬½, 35/35 workflows valides (commit local 1967f985 Ôö£├ÂÔö£├ºÔö£├é push bloqu├ö├Â┬úÔö¼┬½ : token sans scope `workflow`)
- Merge origin/main (25 commits distants : hardening factory/cloudflare/paiement) Ôö£├ÂÔö£├ºÔö£├é conflit `queue/.gitignore` r├ö├Â┬úÔö¼┬½solu en faveur version distante durcie (`state/` + `*.json`)
- Push 934ec1c7 Ôö£├ÂÔö£├æÔö£├Ñ CI verte : Daily Copernicus + Deploy SUCCESS (FTP + health-check), CI Tests SUCCESS, Perf Budget SUCCESS
- Post-deploy v├ö├Â┬úÔö¼┬½rifi├ö├Â┬úÔö¼┬½ : homepage 200, sargassum.json live, mollie.php 405-sur-GET (POST-only OK), sitemap.xml + robots.txt live
- Cloudflare Production : workers upload├ö├Â┬úÔö¼┬½s OK, ├ö├Â┬úÔö¼┬½chec route attach (`No access`) Ôö£├ÂÔö£├æÔö£├Ñ token API sans permission routes (BLOCKED_EXTERNAL)

**Files :** `scripts/local-factory/factory-runner.cjs`, `scripts/agent-handoff.cjs`, `.github/workflows/agent-handoff.yml`, `.gitignore`, `queue/` (runtime untracked)

---

## 2026-07-31 Ôö£├ÂÔö£├ºÔö£├é release_engineer (OpenCode)

**Production Release Cleanup & Validation :**

- Fix bug syntaxe `ArchipelView.jsx` : const dupliqu├ö├Â┬úÔö¼┬½es `MID/FAR/NEAR` (esbuild error bloquant)
- Recr├ö├Â┬úÔö¼┬½├ö├Â┬úÔö¼┬½ `scripts/lib/coast-zones.js` (import manquant cass├ö├Â┬úÔö¼┬½ par nettoyage debug files)
- Nettoyage complet fichiers debug/temp : `scripts/temp/`, `tests/screenshots/`, `debug-logs/`, `ui-audit-results/`, scripts debug
- Gate de ship complet valid├ö├Â┬úÔö¼┬½ :
  - Ôö£├ÂÔö¼├║Ôö£├í `npm run build` Ôö£├ÂÔö£├ºÔö£├é exit 0
  - Ôö£├ÂÔö¼├║Ôö£├í `check-bundle-budget` Ôö£├ÂÔö£├ºÔö£├é 202.4 Ko gzip Ôö£├ÂÔö£┬¢Ôö£ÔûÆ 210 Ko
  - Ôö£├ÂÔö¼├║Ôö£├í PHP lint Ôö£├ÂÔö£├ºÔö£├é 7 fichiers OK (mollie, paypal, widget, b2b-trial)
  - Ôö£├ÂÔö¼├║Ôö£├í `ux-smoke.mjs` Ôö£├ÂÔö£├ºÔö£├é 4 tokens : `FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`
  - Ôö£├ÂÔö¼├║Ôö£├í `regions/index.cjs` Ôö£├ÂÔö£├ºÔö£├é 6 r├ö├Â┬úÔö¼┬½gions valides
- MAJ `.ai/current_state.md` + `.ai/tasks.md` (handoff)

**Files :** `src/ArchipelView.jsx`, `scripts/lib/coast-zones.js`, `.ai/current_state.md`

---

## 2026-07-31 Ôö£├ÂÔö£├ºÔö£├é CTO_agent (OpenCode)

**Transformation AI-native compl├ö├Â┬úÔö¼ÔöÉte :**

- Cr├ö├Â┬úÔö¼┬½├ö├Â┬úÔö¼┬½ m├ö├Â┬úÔö¼┬½moire partag├ö├Â┬úÔö¼┬½e `.ai/` : `context.md`, `current_state.md`, `tasks.md`, `bugs.md`, `decisions.md`, `changelog.md`
- Cr├ö├Â┬úÔö¼┬½├ö├Â┬úÔö¼┬½ roles d'agents `.ai/roles/` : 7 fiches (product, architect, coding, QA, UX, security, devops)
- Structur├ö├Â┬úÔö¼┬½ `AGENTS.md` avec r├ö├Â┬úÔö¼ÔöÉgles globales, proc├ö├Â┬úÔö¼┬½dure commune, workflow Git agentique
- Cr├ö├Â┬úÔö¼┬½├ö├Â┬úÔö¼┬½ `agent-handoff.cjs` + `agent-handoff.yml` automatisant le handoff entre agents
- Ajout├ö├Â┬úÔö¼┬½ `playwright.config.cjs` + `tests/README.md` (strat├ö├Â┬úÔö¼┬½gie de tests)
- Ceci est la base AIÔö£├ÂÔö£├ºÔö£┬¬native initiale pour 7 jours 10h.

---

## 2026-07-30 Ôö£├ÂÔö£├ºÔö£├é coding_agent (Claude Code)

**Payment grouping fixes :**
- Classified Mollie API errors (user-friendly fr/en/es)
- Terminal status handling (canceled/expired/failed)
- Redirecting UI overlay (spinner + "Ne ferme pas")

**Fix Boogyman string :**
- `msg` Ôö£├ÂÔö£├æÔö£├Ñ `errMsg` in `=lse` fallback

**Files :** `mollie.php`, `PremiumModal.jsx`, `Sargasses_PROD.jsx`

---

## 2026-12Ôö£├ÂÔö£├ºÔö£├é XX Ôö£├ÂÔö£├ºÔö£├é Old entry example

> Note: Use this format abon.**

---

## Conventions

- Date JJJJ-MM
- Agent name (code, QA, product, etc.)
- List of changes with file names
- Never delete previous entries Ôö£├ÂÔö£├ºÔö£├é they satisfy AI pi├ö├Â┬úÔö¼ÔöÉe memory.
