# Template de mission Muse

**Dépôt :** `aveca/sargagame` · **Contrat commun v1.0** · **2026-12-07**
Une mission = un seul résultat principal vérifiable, un seul périmètre, une
seule branche. Copier ce template pour chaque nouvelle mission (fichier
`docs/mission-registry/<MISSION_ID>.md` pour les missions majeures, ou
section dans la PR pour les missions mineures).

## En-tête (5 champs obligatoires)

| Champ | Valeur |
|---|---|
| `mission_id` | `<MISSION-ID-AAAAMMJJ>` (unique, ex. `SG-FRESHNESS-SLA-20261207`) |
| `objective` | Une phrase : résultat vérifiable attendu |
| `human_gate` | `aucun` ou la liste des HumanGate concernés + qui valide |
| `rollback` | Commande/procédure exacte de retour en arrière |
| `files_owned` | Liste explicite des fichiers/répertoires que la mission peut modifier — obligatoire seulement si > 3 fichiers ou fichier sensible |

Tout le reste est optionnel ou auto-déduit : `branch` et `base_sha` se lisent
sur la PR / dans git, `tests` = commandes dans la PR, `priority` /
`acceptance_criteria` / `dependencies` / `next_action` ne sont requis que
pour les missions majeures (fichier `docs/mission-registry/<MISSION_ID>.md`).
Pour les missions mineures, une section dans la PR suffit — c'est la voie par
défaut, pas l'exception.

## Vivacité (pas de bloc machine, pas de heartbeat)

Il n'y a ni bloc JSON `AUTOPILOT_TASK` ni heartbeat : le runner Factory V3
est mort depuis 2026-10-15. La vivacité d'une mission se lit sur GitHub :
dernier commit, PR ouverte, dernier run CI. Une mission sans commit ni
commentaire depuis 7 jours est considérée abandonnée ; son verrou peut être
repris (voir `locks.md`).

## Journal (optionnel)

L'historique git + les commentaires PR font foi. Ne pas numéroter d'entrées :
la numérotation manuelle est une source de conflits, pas une preuve.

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
HUMAN_GATE: <aucun ou liste>
NEXT_ACTION: <prochaine action>
```

## Règles

- Un agent = une tâche à la fois ; autant de missions parallèles que de
  périmètres disjoints (fichiers disjoints, vérifiés par la branche).
  Une mission = une branche.
- Le verrou est acquis **avant** le travail (voir `locks.md`), libéré
  **après** la publication des preuves (statut `done` + résultat).
- `human_gate` non vide = la mission s'arrête au gate, publie `BLOCKED`
  avec la raison exacte, et passe à une tâche indépendante.
- Après 2 échecs de la même approche : changer de méthode. Après 3 échecs
  de la même opération : documenter le blocage (PR/issue) et passer à une
  tâche indépendante. Ne jamais masquer une erreur.
- Le rapport seul n'est jamais une preuve : le vérificateur contrôle le
  diff réel, les commits et la CI sur GitHub.
