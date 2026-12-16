# SARG-PE2027-D7-GP-01 — Hub /plages/ Guadeloupe sous Ocean Intelligence

> Phase D, cycle D7 · deuxième région · issue source aveca/sargagame#1889 · `humanGate: true`
> (gate de déploiement régional) · `moneyPath: false` · base `origin/main` =
> `0e5d8af1276d505fa2bbd3dc05bd3e675bbb9906`.

## 0. Claim et coordination

| Élément | Valeur prouvée |
|---|---|
| Branche | `agent/coding/SARG-PE2027-D7-GP-01` (créée depuis `origin/main`) |
| Worktree | isolé, hors du worktree d'un autre agent (ses modifications locales n'ont pas été touchées) |
| PR ouverte D7-GP | aucune avant claim (`gh pr list`) |
| Verrou actif D7-GP | aucun (`agents/locks.md` : toutes les entrées `done`) |
| Stashes | intacts — aucune opération `git stash` n'a été laissée sur la pile partagée |
| Preuve MQ LIVE | `sargasses-martinique.com/version.json` → HTTP 200, `v221`, worker `mq` ; run #49696394603 `success` sur `0e5d8af12` |

## 1. Préalable A — isolation GP prouvée (builds comparés fichier par fichier)

Méthode : les **6 builds régionaux** (`VITE_REGION=<id> npm run build && node scripts/prepare-ftp.cjs`)
sont exécutés sur `origin/main` puis sur la branche, et chaque arborescence est hachée
(sha256 fichier par fichier). Normalisation documentée et mesurée des seuls dérivés
d'horodatage de build : `/version.json?t=<base36>`, âge relatif « il y a N h »,
`dataAgeMinutes`/`updatedAt`/`generatedAt`, hash de build `b` (stamp-sw-hash inclut
`vite.config.js`), ligne `Build:` de `BUILD.txt`. Deux builds successifs du même état
sont **0-différents** sous cette normalisation (contrôle de déterminisme exécuté).

### Artefacts déployés (dossier FTP préparé de chaque région)

| Région | Dossier préparé | Fichiers | Fichiers différents après migration |
|---|---|---|---|
| Martinique | `martinique-ftp/` | 1 315 | **0** |
| Guadeloupe | `guadeloupe-ftp/` | 1 354 | **1 : `plages/index.html`** |
| Florida | `florida-ftp/` | 773 | **0** |
| Punta Cana | `puntacana-ftp/` | 759 | **0** |
| Riviera Maya | `rivieramaya-ftp/` | 778 | **0** |
| Tulum | `tulum-ftp/` | 647 | **0** |

### Sorties brutes `dist/` par build régional

| Build | Fichiers | Fichiers différents |
|---|---|---|
| mq | 1 508 | **1 : `_gp/plages/index.html`** (miroir GP, jamais déployé sur MQ) |
| gp | 1 508 | **1 : `_gp/plages/index.html`** |
| florida / puntacana / rivieramaya / tulum | 1 277 / 1 263 / 1 280 / 1 161 | **0** |

Conclusion : le seul artefact qui change est le hub GP (`_gp/plages/index.html`
→ stampé sur `guadeloupe-ftp/plages/index.html`). MQ et les quatre autres domaines
sont **byte-identiques** après normalisation.

## 2. Surface migrée

`_gp/plages/` (hub régional Guadeloupe, 83 plages, 23 communes) uniquement, via
`scripts/lib/oi-plages-hub.cjs` (`OI_MIGRATED_REGIONS = {mq, gp}`) et le point
d'entrée `vite.config.js` (boucle `/plages/`). Composition en primitives `.oi`
existantes : `.oi-page`, `.oi-h1`, `.oi-lead`, `.oi-card`, `.oi-h3`,
`.oi-pill--ok/warn/bad/neutral`, `.oi-btn--ghost`. Thème **Dark** (identité régionale).
Aucun token `--oi-*` redéfini, aucune couleur brute, aucun nouveau fichier d'asset.

## 3. Contenu scientifique identique (comptage nœuds/liens avant → après)

Comparé sur le hub GP réellement construit, avant/après migration :

| Mesure | Avant | Après |
|---|---|---|
| Nœuds de texte | 196 | 196 |
| Liens `href` | 85 | 85 |
| Entrées de plage `<li>` | 83 | 83 |
| `h1` / `h2` | 1 / 23 | 1 / 23 |
| Pastilles de statut | 83 | 83 |

Les listes ordonnées de textes et de liens sont **identiques** (seul le stamp de build
`/version.json?t=…` diffère, normalisé). Statuts, dates, observations, confiance,
prévisions et fraîcheur ne sont pas touchés : la migration ne fait que remplacer le
gabarit de rendu.

## 4. Préalable B — mécanisme de déploiement régional : **BLOQUÉ**

Analyse des workflows de production (aucune modification faite, interdit par #1889) :

| Fichier | Constat |
|---|---|
| `.github/workflows/cloudflare-production.yml` | `push` sur `main` → `build` (matrice 6 régions), `deploy` Workers (matrice 6 domaines), `deploy-pages` (matrice 6 projets), puis `verify-fleet` qui exige `--regions mq,gp,florida,puntacana,rivieramaya,tulum`. `workflow_dispatch` n'a **aucun input** : impossible de cibler GP seul. |
| `.github/workflows/pages-code-only-release.yml` | Voie **manuelle** (`workflow_dispatch`, inputs `confirm_production` + `before_sha` seulement) ; son `deploy-pages` est aussi une matrice des 6 régions. |
| Autre voie | aucune : un déploiement régional isolé ne pourrait passer que par un déploiement manuel FTP/`wrangler` (exclu par #1889). |

**Conséquence** : un merge sur `main` déclenche nécessairement une release des six
domaines. Même si les cinq autres artefacts sont prouvés byte-identiques (section 1),
le mécanisme de release n'est pas « réellement ciblé GP ». Conformément au gate de
l'issue, la PR est donc livrée **sans merge**. Le mécanisme requis (hors périmètre,
configuration de production → humanGate ops) : ajouter au workflow canonique un
input/matrice validé permettant de ne déployer qu'une région (avec garde-fous
d'isolation et `verify-fleet` adapté), ou une voie de release régionale dédiée et
vérifiée.

## 5. Tests et mesures

| Contrôle | Résultat |
|---|---|
| `tests/unit/oi-plages-hub.test.cjs` | PASS — 22 contrastes AA (sombre + clair), MQ scellée par sha256, 6 régions |
| Mutations (5) | **5/5 tuées** : extension du set, retrait GP, mot de statut, token redéfini, contraste dégradé |
| `npm test` (conditions CI, sans dossier FTP) | **393/393 fichiers OK** |
| `npm run build` | PASS |
| Budget eager gzip (`check-bundle-budget.cjs`) | **205,7 Ko** ≤ 210 Ko mission (garde-fou 1024 Ko) |
| `ux-smoke` | `FUNNEL_REACHED=map+fiche+paywall` · `ERRORS=[]` · `WHITE_OR_TRANSPARENT_BUTTONS=[]` · `RM_INFINITE=[]` · `RAW_CSS_TEXT=[]` |
| Contrastes MESURÉS (Chromium, Dark) | h1 17,11 · lead 11,87 · lien plage 14,10 · commune 14,10 · nav 17,11 · pastille neutre 8,32 |
| Contrastes MESURÉS (Light) | h1 15,04 · lead 7,11 · lien 15,99 · commune 15,99 · nav 15,04 · pastille 6,87 |
| Clavier | liens du hub atteints par Tab, `:focus-visible` vrai, anneau 3 px `#3BD9C5` (10,67:1) |
| Responsive 390×844 / 768×1024 / 1440×900 | débordement horizontal = 0 aux trois |
| Captures réelles | `docs/reports/assets/oi-d7-gp/` (390, 768, 1440, + 390 Light) |

Note honnête : les pastilles mesurées au navigateur sont `neutral` (« À vérifier ») car
aucun statut live n'était validé sur l'observation au moment du build ; les paires
`ok/warn/bad` sont verrouillées au niveau des tokens par le test unitaire.

## 6. États

- **CODE** : fait (branche + commit).
- **COMMIT / PUSH / PR** : faits ; CI sur le SHA exact de la PR (voir PR).
- **MERGE** : **non fait** (préalable B non démontré).
- **DEPLOY** : non fait.
- **LIVE** : non revendiqué.

## 7. Risques et rollback

| Risque | Parade |
|---|---|
| Fuite du rendu OI sur une autre région | Set `OI_MIGRATED_REGIONS` verrouillé par test + preuve build 6 régions (0 fichier hors GP) |
| Contenu scientifique altéré | Comptage nœuds/liens/textes avant/après identique |
| MQ LIVE modifiée | `martinique-ftp` 0 fichier différent + hash sha256 de la sortie OI MQ dans le test |
| Contraste insuffisant | 22 paires AA au niveau tokens + mesures navigateur sombre/clair |

**Rollback** : `git revert <sha du commit de migration GP>` puis PR standard. Aucun
déploiement manuel, aucune modification de données.

**Prochaine étape** : arbitrage ops sur le mécanisme de release régional ciblé
(humanGate) ; une fois celui-ci démontré, cette PR pourra être mergée telle quelle.
