# Coordination — travail parallèle Muse

**Dépôt :** `aveca/sargagame` · **Contrat commun v1.0** · **2026-12-07**

## 1. Principe

Plusieurs agents simultanés sur des périmètres indépendants (ex. UX, SEO,
science des données, growth analytics, QA). Autant de missions parallèles
que de périmètres disjoints (fichiers disjoints, vérifiés par la branche) ;
une seule mission par agent ; une seule amélioration vérifiable par cycle et
par périmètre (sauf périmètres disjoints). GitHub est le bus : branches, PR,
fichiers `.ai/`, issues.

## 2. Règles du travail parallèle

- **Une branche isolée par mission** (`muse/<sujet>-<AAAAMMJJ>` ou
  `agent/<rôle>/<task-id>`). Jamais deux missions sur la même branche.
- **Worktree isolé si le runtime le permet** : un worktree par mission
  quand le clone partagé est sale ou occupé par une autre mission.
- **Ownership explicite des fichiers** : chaque mission déclare
  `files_owned` dans son en-tête (voir `mission-template.md`). Aucun agent
  ne modifie un fichier hors de son périmètre sans le déclarer et sans
  vérifier le verrou.
- **Locks exclusifs** : un scope `active` dont `expires` est dans le futur
  est pris (voir `locks.md`). Ne pas le reprendre.
- **Dépendances explicites** : une mission dépendante attend que la mission
  dont elle dépend soit `MERGED` ou `BLOCKED` avec décision.
- **Pas de modifications concurrentes sur les mêmes fichiers.** Si deux
  agents ont besoin du même fichier, le second attend ou travaille sur un
  autre périmètre.
- **Pas de merge automatique non autorisé** : merge/deploy uniquement selon
  l'autorisation permanente du 2026-12-07 18:01 -04 (tests + CI verts, avec
  rollback possible), jamais sur un HumanGate sans validation.
- **Revue indépendante avant livraison** : obligatoire seulement pour
  money-path, funnel/paiement, données scientifiques, et PR > ~300 lignes
  ou touchant `src/Sargasses_PROD.jsx` / `WorldMapView`. Pour le reste :
  CI verte + checklist d'auto-review dans la PR = suffisant ; QA
  indépendante asynchrone post-merge possible. Ne jamais bloquer un merge
  sur l'absence de QA quand la CI est verte et qu'aucun HumanGate n'est
  touché. La revue adverse est consultative, sauf money-path et honnêteté
  des données où elle prime.

## 3. Conflit de fichiers

1. Détecter : `git status`, `git fetch`, lecture de `agents/locks.md` et du
   registre de mission avant de toucher un fichier.
2. Si le fichier est verrouillé par un scope `active` non expiré : attendre
   ou changer de périmètre. Ne jamais forcer.
3. Si deux branches ont modifié le même fichier : résoudre par merge,
   jamais par rebase destructeur, jamais par force-push. Ne jamais éditer
   `.ai/tasks.md` / `agents/locks.md` à deux en même temps.
4. Le registre de mission est lui-même une zone de conflit connue : ne pas
   numéroter les entrées de journal (l'historique git + les commentaires
   PR font foi).

## 4. Arrêt de session et reprise de checkpoint

- Checkpoint = **git lui-même** : branche + dernier commit poussé +
  description de PR. Pas de champ `checkpoint` à tenir à jour à la main.
- À l'arrêt (interruption, crash, fin de session) : la mission reste
  `RUNNING` ; le verrou reste `active` jusqu'à son `expires`.
- À la reprise : lire `git log` de la branche et la PR, vérifier
  `git status` et le verrou, reprendre là où la mission s'est arrêtée.
  Ne jamais recommencer un travail déjà fait et prouvé.
- Verrou expiré + session morte : le repreneur peut reprendre le scope, en
  basculant l'ancienne ligne en `done`/`released` avec le motif, jamais en
  la supprimant silencieusement. Les backups de locks périmés ne sont jamais
  supprimés silencieusement (voir `scripts/autopilot/lib/lock.cjs` et
  `scripts/factory-v3/lib/lock.cjs`).

## 5. Échec d'un agent

- Publier `FAILED` ou `BLOCKED` avec la raison exacte, les preuves et le
  checkpoint. Ne jamais masquer l'erreur.
- Après 2 échecs de la même approche : changer de méthode. Après 3 échecs
  de la même opération : documenter le blocage (PR/issue) et passer à une
  tâche indépendante.
- Un échec ne libère pas le périmètre sans trace : le verrou passe en
  `done` avec le résultat `échec : <raison>`.

## 6. Absence de double exécution

- Clé d'idempotence : `mission_id + task_id`. Avant de lancer une mission,
  vérifier dans `agents/locks.md`, `.ai/tasks.md`, `docs/mission-registry/`
  et les PR ouvertes qu'aucune mission identique n'est déjà `active` ou
  `PR_OPEN`.
- L'import de missions (ex. `aveca/factory-control`) doit dédupliquer :
  l'absence de déduplication a déjà créé des doublons (#251/#252, #253/#254
  dans `factory-control`).
- Deux agents ne revendiquent jamais la même tâche : le claim est
  l'existence de la branche + PR draft (ou une ligne de verrou), pas un
  commit ni une déclaration.

## 7. Ce qui est mort — ne pas réutiliser comme système vivant

- Autopilote local : dernier run 2026-10-06, kill switch STOP 2026-10-15 ;
  1 233 runs sur 2026-10-05→06, puis silence. Ne pas le relancer sans
  décision explicite et preuve d'un cycle.
- Cloud-runner D1 : neutralisé 2026-10-15, workflow
  `factory-cloud-runner.yml` supprimé 2026-12-07.
- `agent-handoff.yml` : supprimé 2026-12-07 (boucle autonome morte ;
  la surveillance horaire Muse est la seule couverture réelle).
- Certification `status.json` : figée au 2026-10-08 (tout `NOT_PROVEN`).
- Les workflows planifiés produit (sentinel 10 min, copernicus 4×/j) sont
  des pipelines données/monitoring, pas de la Factory : ils tournent, mais
  ne consomment aucune file de missions et n'exécutent aucun agent de code.
  En pratique, leur cadence réelle est ~1×/5-9 h (audit surveillance
  2026-12-07) — la surveillance horaire Muse est la seule couverture réelle
  de disponibilité aujourd'hui.
