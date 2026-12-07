# Verrous — registre canonique et procédure

**Dépôt :** `aveca/sargagame` · **Contrat commun v1.0** · **2026-12-07**

## Registre canonique : `agents/locks.md`

**Ne pas dupliquer le registre.** `.ai/muse/locks.md` (ce fichier) est la
procédure ; le registre lui-même est `agents/locks.md`, au format table
Markdown :

```
| id | scope | agent | branch | status | expires | result |
```

Règle : une branche ouverte + PR ouverte = le scope est pris. Une PR
mergée/fermée = libéré. Le résultat est publié sur GitHub, pas dans un
outil privé.

`agents/locks.md` n'est plus le registre de tous les scopes : il est
réservé aux **scopes sensibles** (déploiement `sg-payments`, money-path).
Pour le reste, la branche + PR ouverte fait foi — ne pas ajouter de ligne.

Ce format est le meilleur existant du dépôt (simple, lisible, avec résultat
publié). Les locks machine (`scripts/autopilot/lib/lock.cjs` :
PID + token, stale après 2 h, backup `.stale-<ts>.json` ; et
`scripts/factory-v3/lib/lock.cjs` : verrou global single-runner + verrou par
mission) sont des implémentations ; ce registre est la couche lisible par
l'humain et par Muse.

## Procédure d'acquisition

1. Vérifier qu'aucune branche + PR ouverte ne couvre déjà les fichiers de
   la mission (la branche + PR ouverte = le scope est pris).
2. Pour les scopes sensibles uniquement : ajouter une ligne `active` dans
   `agents/locks.md` avec : `id` (`AAAAMMJJ-<sujet>`), `scope` (fichiers),
   `agent`, `branch`, `expires` (ISO-8601, 24 h par défaut), `result`
   (mission en cours). La commiter avec le premier commit de la mission
   (ou avant, si la mission est longue).

## Procédure de libération

1. Publier les preuves (PR, rapport, registre de mission).
2. Une PR mergée/fermée = libéré. Pour les lignes sensibles de
   `agents/locks.md` : basculer la ligne en `done` (ou `released`) avec le
   résultat : PR / SHA / statut, ou `échec : <raison>`.
3. Ne jamais supprimer une ligne. Un verrou expiré non basculé est une
   dette de registre : le repreneur le bascule avec le motif, il ne
   l'efface pas.

## Verrou expiré

Un scope `active` dont `expires` est passé est **automatiquement considéré
`done` (libre)** : le repreneur peut reprendre le scope sans basculer la
ligne d'abord ; la bascule peut se faire ensuite. Un agent qui ne lit que
la table voit un scope `active` périmé — il ne doit pas attendre : vérifier
que la mission est réellement arrêtée (branche, PR, dernière activité),
puis reprendre.

## Cas particuliers

- **Conflit de registre** : deux agents écrivent la même table → résoudre
  par merge, jamais par force-push ; preuve de non-perte exigée.
- **Mission longue** : prolonger `expires` par une nouvelle entrée datée,
  jamais en effaçant l'ancienne.
- **HumanGate** : un verrou ne contourne jamais un HumanGate. Une mission
  bloquée par un gate reste `BLOCKED`, son verrou est libéré avec le motif.
