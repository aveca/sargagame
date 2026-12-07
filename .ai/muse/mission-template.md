# Template de mission Muse

**Dépôt :** `aveca/sargagame` · **Contrat commun v1.0** · **2026-12-07**
Une mission = un seul résultat principal vérifiable, un seul périmètre, une
seule branche. Copier ce template pour chaque nouvelle mission (fichier
`docs/mission-registry/<MISSION_ID>.md` pour les missions majeures, ou
section dans la PR pour les missions mineures).

## En-tête (champs obligatoires)

| Champ | Valeur |
|---|---|
| `mission_id` | `<MISSION-ID-AAAAMMJJ>` (unique, ex. `SG-FRESHNESS-SLA-20261207`) |
| `task_id` | `<TASK-ID>` (ex. `TASK-P1-001`, ou `MUSE-<sujet>-<AAAAMMJJ>`) |
| `repository` | `aveca/sargagame` |
| `issue` | `#<numéro>` ou `aucune` (avec URL) |
| `agent` | `<rôle>` (ex. `coding-agent`, `qa-agent`, `muse`) |
| `objective` | Une phrase : résultat vérifiable attendu |
| `priority` | `P0` / `P1` / `P2` / `P3` (P0 = bloque une vente) |
| `branch` | `muse/<sujet>-<AAAAMMJJ>` ou `agent/<rôle>/<task-id>` |
| `base_sha` | SHA exact de départ (ex. `15156cd…`) |
| `files_owned` | Liste explicite des fichiers/répertoires que la mission peut modifier |
| `dependencies` | Missions/PRs dont dépend celle-ci (avec statut) |
| `acceptance_criteria` | Critères mesurables, avec commandes de vérification |
| `tests` | Tests à exécuter (commandes exactes) |
| `human_gate` | `aucun` ou la liste des HumanGate concernés + qui valide |
| `rollback` | Commande/procédure exacte de retour en arrière |
| `checkpoint` | Où reprendre si la session s'arrête (branche + dernier commit + état) |
| `next_action` | Prochaine action recommandée (avec rôle suggéré) |

## Bloc machine (format existant, réutilisé)

Pour les missions issues de GitHub `[AUTOPILOT]`, le bloc JSON
`AUTOPILOT_TASK` dans le corps de l'issue reste le contrat machine
(`scripts/autopilot/multi-repo-bridge.cjs`, extraction par marqueur,
validation, sinon issue ignorée). Il contient les mêmes champs que
l'en-tête ci-dessus, en JSON. Cycle de vie publié sur l'issue :
`imported → started → heartbeat → completed` / `blocked` / `failed` /
`retrying`.

## Journal (obligatoire, pendant la mission)

Numéroter chaque entrée (`#1, #2, …`) : date, agent, action, preuve
(commande + code de sortie), état. Ne pas écraser les entrées des autres
agents. Voir `docs/mission-registry/SG-P1-002.md` §3 comme modèle.

## Rapport de fin obligatoire

```text
MISSION: <nom court>
REPOSITORY: <owner/repo>
BRANCH: <branche>
COMMIT: <SHA complet ou aucun>
PUSH: oui/non
MODIFICATIONS: <résumé + fichiers essentiels>
TESTS: <commandes exactes + résultats réels>
CI: <URL + statut, ou non déclenchée>
TESTS LOCAUX RÉELS: <faits + résultats>
NON VÉRIFIÉ: <limites, ou aucun>
BLOCAGE: oui/non — <raison>
```

Format consolidé (mission P0, à utiliser pour le rapport au propriétaire) :

```text
MISSION_ID / PROBLEM_FOUND / ROOT_CAUSE / IMPROVEMENT_IMPLEMENTED /
FILES_CHANGED / TESTS / BEFORE_AFTER / PR_AND_SHA / CI / LIVE_STATUS /
HUMAN_GATE / NEXT_ACTION
```

## Règles

- Un agent = une tâche à la fois. Une mission = une branche.
- Le verrou est acquis **avant** le travail (voir `locks.md`), libéré
  **après** la publication des preuves (statut `done` + résultat).
- `human_gate` non vide = la mission s'arrête au gate, publie `BLOCKED`
  avec la raison exacte, et passe à une tâche indépendante.
- Après 3 échecs sur la même opération : quarantaine, documenter, passer
  ailleurs. Ne jamais masquer une erreur.
- Le rapport seul n'est jamais une preuve : le vérificateur contrôle le
  diff réel, les commits et la CI sur GitHub.
