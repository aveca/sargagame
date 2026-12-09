# Runbook opérateur — Réarmement Factory V3 (bridge 4187, tâches planifiées, dispatch contrôlé)

> Court, factuel, **machine locale uniquement**. Aucune étape ne doit être
> exécutée depuis GitHub. État mesuré le 2026-12-07 par un agent OpenCode
> local en lecture seule (processus, logs, planificateur, réponses réseau) —
> à re-vérifier avant d'agir, l'état peut avoir changé.

## 1. État mesuré (2026-12-07, à re-confirmer)

| Composant | État observé |
|---|---|
| Superviseur `C:\factory\worktrees\factory-consolidation\autopilot\src\continuous-loop.js` | **Vivant** (PID node, `--interval 60`, cycle #5004 dans `C:\factory\logs\continuous-loop.log`) |
| Bridge HTTP OpenCode `127.0.0.1:4187` | **Arrêté** (`ECONNREFUSED` dans le log du loop : `poll dispatch states: connect ECONNREFUSED 127.0.0.1:4187`) |
| Dispatch Factory → OpenCode | Bloqué : 0 dispatché/cycle (doublons <7 j refusés, worktrees verrouillés par jobs, bridge absent) |
| Tâches planifiées `FactoryV3-*` + `SargaFactory` | **Désactivé** (sauf `FactoryV3-Watchdog`, en cours) |
| Modèle local Ollama | OK (`127.0.0.1:11434`, `qwen2.5-coder:7b` présent) |
| Lock dépôt (`scripts/autopilot/lib/lock.cjs`) | Libre au moment de la mesure |
| Intégrations dépôts | PR #1666/#1667/#1668 ouvertes, CI verte, **non mergées** (HUMAN_GATE fondateur) |

## 2. Diagnostiquer le bridge :4187

```powershell
# Le port écoute ?
Get-NetTCPConnection -LocalPort 4187 -State Listen -ErrorAction SilentlyContinue
# Réponse HTTP ?
try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 http://127.0.0.1:4187/).StatusCode } catch { $_.Exception.Message }
# Que dit le superviseur ?
Get-Content C:\factory\logs\continuous-loop.log -Tail 30
```

Le loop attend le bridge existant (`BRIDGE_HTTP_URL = http://127.0.0.1:4187`
dans `continuous-loop.js`) : **réutiliser l'instance existante, ne pas créer
un second service**. Retrouver sa commande de démarrage dans son répertoire
d'origine (processus parent / historique des tâches), pas inventer un lanceur.

## 3. Réarmer (opérateur, dans l'ordre)

1. **Bridge d'abord** : démarrer l'instance existante ; vérifier `4187`
   en écoute + une réponse HTTP (même une 404 propre prouve que le serveur répond).
2. **Tâches ensuite, une à la fois** : lister
   `schtasks /query /fo TABLE | findstr Factory` ; réactiver
   `FactoryV3-Supervisor` / `FactoryV3-Dispatcher` **seulement** si le bridge
   répond. Ne jamais lancer un second dispatcher si un premier détient le lock
   (le runner refuse : code de sortie 3, `REFUSÉ second runner`).
3. **Superviseur** : vérifier le processus `continuous-loop.js` et que le log
   avance (timestamps frais, cycles qui montent).
4. **Dispatch d'une seule tâche de test** : une mission bornée, un seul
   fichier, envoi unique. Observer : `mission-state.json` du worktree cible
   (`imported → started → heartbeat`), la publication sur l'issue source,
   puis le résultat GitHub (branche/PR). Une seule tâche à la fois pendant
   la validation.
5. **Locks & doublons** : relancer la même tâche doit être refusé ou dédupliqué
   (log `doublon detecte`) ; le second runner doit sortir en code 3.
   `node -e "console.log(require('./scripts/autopilot/lib/lock.cjs').status())"`
   depuis le dépôt sargagame doit montrer au plus un détenteur vivant.

## 4. Rollback

- Désactiver les tâches réactivées (`schtasks /change /tn <nom> /disable`) ;
- Arrêter le processus bridge relancé ;
- Aucun état du dépôt n'est touché par ces actions (les checkpoints restent
  dans `.ai/current_state.md` + l'état Factory local).

## 5. Intégration Muse → Factory (préparation — aucune API inventée)

Aujourd'hui, le bus est **GitHub** et il suffit :

1. **Claude (stratégie)** ouvre une issue `[AUTOPILOT]` sur `aveca/sargagame`
   avec un bloc `AUTOPILOT_TASK` : `task_id` stable, dépôt, branche de base,
   périmètre fichiers, critères d'acceptation + tests attendus, `humanGate`
   explicite si applicable.
2. **Factory** importe l'issue (côté `C:\factory`, hors dépôt) et publie son
   cycle de vie sur l'issue (`imported → started → heartbeat → completed|blocked|failed`).
3. **OpenCode** exécute dans un worktree dédié, pousse une branche, ouvre une PR.
4. **Claude** contrôle les preuves sur GitHub : diff, CI sur le SHA exact,
   tests réels. Aucune fusion sans les gates du dépôt.
5. **Reprise** : `node scripts/agent-handoff.cjs --resume` (dépôt) donne le
   checkpoint lecture seule ; les items HUMAN_GATE ne sont jamais dispatchés.

Tant qu'un test réel bout-en-bout (issue → dispatch → PR) n'a pas été observé
avec le bridge relevé, **ne pas annoncer d'intégration automatique**.
Le test de dispatch unique du §3.4 est le premier pas de cette preuve.

## 6. Limites connues (ne pas maquiller)

- Le bridge `:4187` et les tâches planifiées relèvent de la machine : un agent
  GitHub distant ne peut ni les diagnostiquer en direct ni les réarmer.
- En attendant leur réarmement, la continuité réelle = checkpoints committés
  (`.ai/current_state.md`) + `--resume` à chaque session OpenCode.
- Aucune fusion/déploiement ne doit passer par ce runbook : les gates humains
  et le verrou de certification du dépôt restent souverains.
