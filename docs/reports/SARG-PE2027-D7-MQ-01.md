# SARG-PE2027-D7-MQ-01 — Hub /plages/ Martinique sous Ocean Intelligence

> Phase D, cycle D7 · première migration régionale · issue source aveca/sargagame#1885 ·
> canal de contrôle aveca/factory-control#270 · `humanGate: false` · `moneyPath: false`

## 1. Réconciliation des identifiants (ÉTAPE 0)

| Élément | Valeur prouvée |
|---|---|
| task_id / mission_id (pont) | `SARG-PE2027-D7-MQ-01` |
| mission_id (Factory Control) | `47f205b2-1f6d-40b2-abc4-6ed376e66e19` |
| job_id | `sarg-pe2027-d7-mq-01` |
| runner | `factory-runner` (pid 9728 au claim du 2026-12-16T00:17Z) |
| file d'attente | `sargagame-tmp/queue/ctrl-sarg-pe2027-d7-mq-01.json` (status `new`) |
| branche existante D7 | **aucune** (`git for-each-ref` avant claim) |
| PR existante D7-MQ | **aucune** (aucune PR ouverte ne référence D7-MQ/1885/270) |
| worktree existant D7 | **aucun** |
| verrou actif D7 | **aucun** (`agents/locks.md` : toutes les entrées `done`) |
| Branche D7 réelle | `agent/coding/SARG-PE2027-D7-MQ-01` |
| Worktree D7 | `.../worktree/07c2ee/d7-mq-20261216` (depuis `origin/main`) |
| SHA de départ | `537681b105f47fbd352c58c64a6c3021ad0bd101` (= base_sha de l'issue) |

Le message `FACTORY_RESULT` annonçait « branche isolée + PR » : **aucune trace dans le dépôt**
au moment de la reprise (ni branche, ni PR, ni worktree, ni verrou). Le `task_id: inconnu` et le
statut `REVIEW-REQUIRED` du pont concernent l'évaluation de livraison, pas un worker en cours.
Un seul D7 a donc été créé, avec la branche dédiée ci-dessus.

## 2. Isolation prouvée (ÉTAPE 1)

Point d'entrée : boucle `/plages/` de `vite.config.js` (GP puis MQ dans le même build ; le miroir
GP est ensuite stampé sur `guadeloupe-ftp/` par `prepare-ftp.cjs`). La migration est donc
**gatée `isMQ`** au point d'entrée, et le gabarit historique des 5 autres régions est conservé
à l'octet près (`scripts/lib/oi-plages-hub.cjs`, branche `isMQ=false`).

Preuve par build (avant/après la modification, SHA du même `origin/main`), sur les 1508 fichiers
de `dist/` avec normalisation documentée des seuls horodatages de build
(`/version.json?t=…`, `dataAgeMinutes`, stamp `b`) :

| Build | Résultat |
|---|---|
| Martinique + Guadeloupe (défaut) | **1 seul fichier différent : `plages/index.html` (MQ)** |
| `_gp/plages/index.html` (hub GP) | **identique** |
| Floride / Punta Cana / Riviera Maya / Tulum (`VITE_REGION`) | **0 page HTML différente** (seuls `sw.js`, `version.json`, `api/copernicus/sargassum.json` changent : stamps de build) |

## 3. Surface migrée (ÉTAPE 2)

`/plages/` Martinique uniquement (hub des 53 plages, en JS comme sans JS : le shell remonte
l'article `<noscript>` dans `#root` via `SSR_EDITORIAL_ARTICLE`). Composition en primitives
`.oi` existantes : `.oi-page`, `.oi-h1`, `.oi-lead`, `.oi-card`, `.oi-h3`, `.oi-pill--ok/warn/bad/neutral`,
`.oi-btn--ghost`. Thème **Dark** (identité régionale ; Light = surfaces commerciales).

Aucun contenu scientifique modifié : 129 nœuds de texte identiques, 55 liens identiques,
mêmes statuts et mêmes mots (Propre / Modéré / À éviter / À vérifier), même résumé, même
horodatage d'observation, même nombre de plages. Aucune date, observation, confiance,
prévision, fraîcheur ni qualification scientifique touchée. Aucun token `--oi-*` redéfini,
aucune couleur brute, aucun nouveau fichier d'asset (la feuille OI est déjà dans le bundle).
Zéro prix, zéro checkout, zéro fournisseur de paiement.

## 4. Tests et CI

| Contrôle | Résultat |
|---|---|
| `tests/unit/oi-plages-hub.test.cjs` (6 régions) | PASS — 22 contrastes AA sombre + clair, 4 mutations tuées |
| `npm test` (suite complète) | 393/393 fichiers OK (en local, voir CI sur le SHA exact) |
| `npm run build` | PASS |
| Budget eager gzip (`check-bundle-budget.cjs`) | **205,7 Ko** ≤ plafond mission 210 Ko · garde-fou 1024 Ko |
| `ux-smoke` (4 tokens) | `FUNNEL_REACHED=map+fiche+paywall` · `ERRORS=[]` · `WHITE_OR_TRANSPARENT_BUTTONS=[]` · `RM_INFINITE=[]` (+ `RAW_CSS_TEXT=[]`) |
| Captures réelles Chromium 390×844 / 768×1024 / 1440×900 | `docs/reports/assets/oi-d7-mq/` (7 PNG : avant/après, + variante Light) |
| Contrastes MESURÉS au navigateur (Dark) | h1 17,11 · lead 11,87 · lien plage 14,10 · pastille neutre 8,32 · nav 17,11 |
| Contrastes MESURÉS au navigateur (Light) | h1 15,04 · lead 7,11 · lien 15,99 · pastille 6,87 · nav 15,04 |
| Clavier | liens du hub atteints par Tab, `:focus-visible` vrai, anneau 3 px `#3BD9C5` (10,67:1) |
| Responsive | aucun débordement horizontal à 390 / 768 / 1440 |

## 5. Risques et rollback

| Risque | Parade |
|---|---|
| Fuite du rendu OI sur une autre région | Gate `isMQ` + verrou unitaire 6 régions + preuve par build ci-dessus |
| Contenu scientifique altéré par la migration | Extraction texte/liens comparée à l'identique (verrou) |
| Contraste insuffisant | 22 paires AA recalculées sur les tokens réels (sombre et clair) + mesure navigateur |
| Croissance CSS eager | +1 654 o bruts (786 o gzip) de CSS de page MQ, JS inchangé |

**Rollback** : `git revert <sha>` du commit de migration (aucun déploiement manuel déclenché).
Statuts : CODE → COMMIT → PUSH → PR → CI (SHA exact) → MERGE et DEPLOY sont séparés ;
LIVE n'est prouvé que par les contrôles post-déploiement.
