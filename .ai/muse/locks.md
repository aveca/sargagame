# Verrous — registre canonique et procédure

**Dépôt :** `aveca/sargagame` · **Contrat commun v1.0** · **2026-12-07**

## Registre canonique : `agents/locks.md`

**Ne pas dupliquer le registre.** `.ai/muse/locks.md` (ce fichier) est la
procédure ; le registre lui-même est `agents/locks.md`, au format table
Markdown :

```
| id | scope | agent | branch | status | expires | result |
```

Règle : un scope `active` dont `expires` est dans le futur est pris. Ne pas
le reprendre. Le résultat est publié sur GitHub, pas dans un outil privé.

Ce format est le meilleur existant du dépôt (simple, lisible, avec résultat
publié). Les locks machine (`scripts/autopilot/lib/lock.cjs` :
PID + token, stale après 2 h, backup `.stale-<ts>.json` ; et
`scripts/factory-v3/lib/lock.cjs` : verrou global single-runner + verrou par
mission) sont des implémentations ; ce registre est la couche lisible par
l'humain et par Muse.

## Procédure d'acquisition

1. Lire `agents/locks.md` et vérifier qu'aucun scope `active` non expiré ne
   couvre les fichiers de la mission.
2. Vérifier aussi `.ai/tasks.md`, `docs/mission-registry/` et les PR
   ouvertes (une mission sans ligne de verrou peut exister).
3. Ajouter une ligne `active` avec : `id` (`AAAAMMJJ-<sujet>`), `scope`
   (fichiers), `agent`, `branch`, `expires` (ISO-8601, 24 h par défaut),
   `result` (mission en cours).
4. Commiter la ligne avec le premier commit de la mission (ou avant, si la
   mission est longue).

## Procédure de libération

1. Publier les preuves (PR, rapport, registre de mission).
2. Basculer la ligne en `done` (ou `released`) avec le résultat :
   PR / SHA / statut, ou `échec : <raison>`.
3. Ne jamais supprimer une ligne. Un verrou expiré non basculé est une
   dette de registre : le repreneur le bascule avec le motif, il ne
   l'efface pas.

## Verrou expiré

Un scope `active` dont `expires` est passé est libre en pratique, mais le
statut affiché trompe : un agent qui ne lit que la table voit un scope
`active`. Règle : avant de reprendre un scope expiré, vérifier que la
mission est réellement arrêtée (branche, PR, dernière activité), puis
basculer l'ancienne ligne en `done` avec le motif de reprise.

## Cas particuliers

- **Conflit de registre** : deux agents écrivent la même table → résoudre
  par merge, jamais par force-push ; preuve de non-perte exigée.
- **Mission longue** : prolonger `expires` par une nouvelle entrée datée,
  jamais en effaçant l'ancienne.
- **HumanGate** : un verrou ne contourne jamais un HumanGate. Une mission
  bloquée par un gate reste `BLOCKED`, son verrou est libéré avec le motif.
