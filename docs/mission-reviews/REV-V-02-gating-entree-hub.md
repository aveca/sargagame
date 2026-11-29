# REV-V-02 — Ouvrir l'entrée du hub aux gratuits en bornant la donnée

- **Mission** : FACTORY V3 — boucle autonome design/CRO (registre `docs/mission-registry/SG-P1-002.md`)
- **Worktree** : `C:\worktrees\sargagame-cro-v01-weekhub-price` — branche `feat/cro-weekhub-price-20261129`
- **Base** : `5a07517cf` (livraison V-01, PR #1550 ouverte, CI verte, `mergeable=CLEAN`, **non mergée**)
- **Date** : 2026-11-29
- **Analyse** : `docs/mission-reviews/V-02-gating-entree-hub.md`
- **Verdict** : livrable — gate de ship vert, preuves ci-dessous. PAS de merge (autorisation requise).

---

## 1. Le constat livré

Avant V-02, le hub « Ma semaine » (« Ton Veilleur personnel ») n'avait **qu'une seule entrée** : la
pastille digest de la carte, et elle était abonnée-only —
`WorldMapView.jsx` (état d'avant, pré-V-02) : `if(mapDecideOff||!mapPremium||!beachList.length) return null`.

Conséquence en production : pour un gratuit, le hub était **inatteignable**. C'est le même chemin mort
que celui corrigé par V-01 pour le prix (REV-V-01) — même cause, second effet.

Deuxième moitié du constat : les jours `J+2..J+5` d'un gratuit ne sont **pas mesurés**. Le JSON public
(`/api/...` J0/J1) fait 2 jours ; le serveur refuse `J+2..J+6` aux non-abonnés (403 `forecast.php`,
verrouillé par `tests/unit/worker-private-guard.test.cjs`). Les valeurs rabattées côté client
(confiance ×0,78, plancher 8) sont des **reports** — pas des mesures.

Donc : un hub inatteignable **et** une donnée qui, si on l'ouvrait naïvement, se ferait passer pour
mesurée. D'où le livrable.

---

## 2. Verdicts du panel SG-P1-002

| Persona | Verdict | Obtenu | Comment |
|---|---|---|---|
| PM produit | **OUVRIR EN SIMPLIFIÉ** | Oui | Gardés : C1 C2 C3 C4 C6. C5 fondu dans la borne « donnée mesurée ». C7 = dette P2. |
| Adversarial (sécurité/fail-closed) | **OUVRIR AVEC GARDE-FOUS** | **Synthèse locale** | 2 tentatives de sous-agent ont échoué en HTTP 429. Verdict **synthétisé par l'agent principal** à partir des preuves fichier:ligne, pas d'un persona distinct. Documenté comme tel — voir §7. |
| UX critic | *prêté* | **Non obtenu** (429) | Position reconstruite depuis les preuves : jours cadenassés **non** « cassés », motif cadenas **neutre déjà existant** dans la grammaire visuelle, libellé premium sobre. Pas de verdict UX inventé. |
| Panel complet (CRO) | **OK après vérification** | Oui | 5 profils — le seul échec CVSS=9.1 (P1 = exposition, C3) a débouché sur G1. |

**Verdict retenu = OUVRIR AVEC GARDE-FOUS** (position dominante du panel).

### C1 interprétée STRICTEMENT pour un gratuit

Aucune claim de persistance, côté hub, qui repose sur les jours reportés. Concrètement, ont été
retirés/naïvement-bornés pour un gratuit : la « tendance » du hero, la bascule `J+2..J+5`, l'échelle de
barre au-delà de la borne, et la stabilité-côte. Les compteurs honnêtes (`N = effRel+1`) sont calculés
depuis la source de vérité, pas depuis le résumé marketing.

---

## 3. Les trois garde-fous retenus

### G1 — la porte teste `isPremium` AVANT la donnée

`WeekHub.jsx` L212 : `const effRel = isPremium ? REL : 1` (et `WorldMapView.jsx` L1279 :
`const REL=mapPremium?3:1`).

Le fetch premium (`fcFull`) n'entre donc **jamais** dans la décision : un abonné dont le fetch timeout
garde `J+3` **actionnable** — l'ouverture n'a rien enlevé aux abonnés. Prouvé par le témoin premium de
l'audit (§6, J+4 > REL=3 → plages actionnables, 0 panneau verrouillé).

### G2 — un flag unique pour les DEUX côtés

`?weekhub=0` couvre entrée carte **et** hub. Côté carte, `weekhubOff` est déclaré en `WorldMapView.jsx`
**L342**, c'est-à-dire **avant** le mémo digest L1250–L1281 → pas de zone morte temporelle (TDZ), le
rollback fonctionne côté carte. Côté hub, le composant n'est jamais monté si la carte ne l'ouvre pas.

### G6 — C7 tranché côté copy du hub, JAMAIS le SEO

Le SEO reste intact. La borne est une phrase honnête dans le hub (`WeekHub.jsx` L472, branche
`isPremium?`… : sinon) :

- FR : « Mesuré au satellite à J0 et J+1 · J+2 et au-delà avec Le Veilleur. »
- EN : « Satellite-measured at D0 and D+1 · D+2 and beyond with the Watcher. »
- ES : « Medido por satélite en D0 y D+1 · D+2 en adelante con el Vigía. »

---

## 4. Le code livré

### Carte — `src/WorldMapView.jsx` (EAGER, chunk budgété)

| Ligne | Avant | Après |
|---|---|---|
| L1251 | `if(mapDecideOff||!mapPremium||!beachList.length) return null` | `if(mapDecideOff||weekhubOff||!beachList.length) return null` |
| L1253 | agrégat sur `[0..5]` | `const D=mapPremium?[0,1,2,3,4,5]:[0,1]` |
| L1279 | `REL=3` | `const REL=mapPremium?3:1` |
| L2201–2204 | `role="button"` + `onClick` séparés | ouverture unifiée `openHub()` (clic + clavier), `role`, `tabIndex`, `aria-haspopup`/`aria-expanded` neutralisés si `weekhubOff` |

L'agrégat du digest reste **publiable** : il est calculé depuis J0/J+1 uniquement.

### Hub — `src/WeekHub.jsx` (LAZY)

| Ligne | Rôle |
|---|---|
| L212 | `effRel = isPremium ? REL : 1` — borne unique de toute la donnée |
| L232–237 | hero borné : `confirmed`/`trend`/`N:effRel+1`/`bestIsHorizon` dérivés de la borne, jamais du résumé |
| L251 | `activeLocked = !isPremium && activeDay>effRel` |
| L260–264 | `avoidList` filtré (`isPremium || b.firstHit<=effRel`) + `actionable`/`alt` recalculés |
| L472 | en-tête honnête G6 |
| L521 | `data-testid="wk-day-locked"` — panneau verrou, fond neutre, pointillé, **aucun nom de plage** |
| L561 | aria verrouillée : `« … · prévision verrouillée · Le Veilleur »` |
| L559–579 | ruban : jours verrouillés hachurés/pointillés, chiffre → `—`, **pastille de confiance retirée du DOM** |
| L639 | `data-testid="wk-premium-price"` — prix annoncé V-01, dérivé de `src/lib/pricing.js` |

### Fidélité du rendu (harness)

`tests/harness/weekhub-premium-harness.jsx` rend le **vrai** `WeekHub.jsx` (même chunk lazy, mêmes
props que `WorldMapView.jsx` L2436-2446), avec `?lang=` `?island=` `?premium=1` `?whcta=0`. Les jours
`J+2..J+5` y sont **volontairement renseignés** — comme en production, ce sont des reports qui
existent : c'est exactement ce que le cadenas doit neutraliser. Donnée vide = épreuve qui ne prouve
rien.

---

## 5. Gate de ship — résultats réels

| Étape | Commande | Résultat |
|---|---|---|
| Build | `npm run build` | exit 0 |
| Budget | `node scripts/check-bundle-budget.cjs` | **210.0 Ko gzip / 215017 o** (limite 215040 o, marge **23 o**) — exit 0 |
| Tests unitaires | `npm test` | **220/220 fichiers OK** — exit 0 |
| Smoke UX | `node scripts/ux-smoke.mjs` (PREVIEW 4174) | 4 tokens : `FUNNEL_REACHED=map+fiche+paywa`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]` |
| e2e mission | `npx playwright test tests/e2e/weekhub-premium-price.spec.ts` | **1 passed + 2 skipped** (motivé, §8) |
| e2e régression critique | `npx playwright test tests/e2e/funnel-payment.spec.ts` | **4 passed** |

Note d'honnêteté sur la marge : elle est passée de 36 o (constat d'analyse) à **23 o** après build
complet, parce que le hash des assets a bougé. Le budget tient toujours, mais la marge est mince —
c'est la raison d'être de G2 (repli documenté ci-dessous, pas exécuté).

---

## 6. Preuves avant / après (harness, styles calculés)

`scripts/weekhub-audit-shots.mjs` — 7 variantes, `getComputedStyle()` uniquement (loi du repo : jamais
une couleur lue dans une capture). Sortie sous `%TEMP%\opencode\v02-weekhub-before\` et `…-after\`.

L'état « avant » a été obtenu **pour de vrai** : `git stash push -- src/WorldMapView.jsx
src/WeekHub.jsx` (V-02 est non committé à ce moment), rendu, puis `git stash pop`.

| Variante | Avant V-02 | Après V-02 |
|---|---|---|
| mobile-free-fr-eur | **ko** — 0 jour cadenassé | **ok** — 4 jours cadenassés, cellule `—`, prix « À partir de 7,99 € · paiement unique, sans abonnement », en-tête honnête |
| mobile-free-en-usd | **ko** — 0 cadenassé | **ok** — idem EN/USD « From $8.99 » |
| mobile-free-es-eur | **ko** — 0 cadenassé | **ok** — idem ES/EUR « Desde 7,99 € » |
| desktop-free-fr-eur | **ko** — 0 cadenassé | **ok** — idem desktop 1440×900 |
| mobile-premium-temoin | ok | **ok** — 0 cadenassé, `J+4` cliquable → `button.wk-item` > 0, 0 `wk-day-locked` |
| desktop-premium-temoin | ok | **ok** — idem desktop |
| mobile-whcta-rollback | **ko** | **ok** — `?whcta=0` → aucun prix (retour à l'état neutre) |

Parcours gratuit vérifié de bout en bout : clic sur un jour cadenassé (`J+4`) →
`[data-testid="wk-day-locked"]` visible, libellé premium sobre présent, **0 `button.wk-item`**
(aucune plage nommée) ; retour sur `J+1` mesuré → plus de panneau verrouillé, contenu actionnable.
Console vide sur les 7 variantes.

**Lecture** : l'ouverture n'a pas « cassé » les jours verrouillés — elle les a **révélés comme
verrouillés**, et n'a rien coûté aux abonnés (témoin).

---

## 7. Preuve exécutable : verrou source + contrôle négatif

`tests/unit/weekhub-gating.test.cjs` — **nouveau**, découvert automatiquement par
`scripts/run-tests.cjs` (ramasse tout `*.test.cjs` du dépôt) → pris par `npm test` sans câblage.
**VERT**, `exit=0`.

Contrôle négatif réel : 4 régressions injectées **une par une** dans la source, chacune devait faire
rougir le verrou. **Les 4 l'ont fait échouer avec le bon message** (script
`%TEMP%\opencode\v02-negctl.cjs`, aucune source du dépôt touchée après coup) :

| # | Régression injectée | Résultat |
|---|---|---|
| R1 | réintroduction du gate premium (`!mapPremium`) dans le digest | **ROUGE** |
| R2 | agrégat non borné (`D=[0..5]` pour un gratuit) | **ROUGE** |
| R3 | jour verrouillé qui fuit (`{(locked||!w.known)?"—":w.clean}` → `{w.clean}`) | **ROUGE** |
| R4 | `effRel` appliquée à la donnée au lieu de l'affichage (casse G1) | **ROUGE** |

C'est la **preuve exécutable** de V-02 : un verrou qui passe mais qui ne rouvir pas sur les 4 seuls
vrais moyens de le casser ne prouverait rien.

---

## 8. Ce qui n'est PAS prouvé — limites honnêtes

1. **Le spec e2e en production se déclare NON EXÉCUTABLE ce jour-là.** Constat de livraison :
   `public/api/copernicus/sargassum.json` a `erddapTimestamp = 23 h`
   (`updatedAt 2026-11-29T07:40:50.481Z`, `stale=false`, `source=erddap-live`). Le seuil 12 h de
   `worldMapFreshness` rend donc `wmDecisionAvailable=false` → pastille `wm-stale-offer` visible,
   **verdicts et prévisions suspendus pour tout le monde, abonnés compris**. Le spec détecte cet état
   et fait `test.skip` **motivé** au lieu de verdir sur du vide : 2 skips + 1 pass (le rollback
   `?weekhub=0`, qui ne dépend pas du satellite). Ce n'est pas un échec déguisé — c'est une preuve
   manquante, affichée comme telle.
2. **Panel incomplet** : adversarial synthétisé en local après 2×429, UX critic non obtenu. Les deux
   verdicts retenus sont étiquetés comme tels partout dans ce dossier.
3. **Marge budget 23 o** : tient, mais étroite. Repli documenté si dépassement futur : déporter le
   calcul de borne dans `WeekHub` (chunk lazy) via une prop — non exécuté, inutile aujourd'hui.
4. **Défaut préexistant du dépôt constaté pendant le gate** (hors périmètre de correction) :
   `tests/unit/prepare-ftp-region.test.cjs` renomme `dist/` en
   `.dist-prepare-ftp-region-backup-<pid>` puis le supprime. En isolation il restaure bien (vérifié,
   `dist/MARKER.txt` présent après exécution) ; lancé dans la suite complète, deux sauvegardes
   orphelines (`.dist-prepare-ftp-region-backup-15484`, `-31160`) sont restées et `dist/` a disparu —
   verrou Windows sur un dossier de build volumineux. Conséquence : une exécution de `npm test` sans
   build préalable fait échouer `tests/sitemap-guard-beach-pages.test.cjs` (« dist/ absent ») alors
   que rien n'est cassé. **Ordre correct : `npm run build` PUIS `npm test`** — c'est l'ordre utilisé
   ici (220/220). Résidus nettoyés dans ce worktree avant build. Non corrigé : hors périmètre V-02.

---

## 9. Protections et interdits — vérification explicite

- **Aucun déploiement** : aucune commande de déploiement exécutée. Verrou production SG-P1-001 reste
  `NOT_PROVEN`.
- **Aucun paiement initié** : l'audit pilote `onPremium` du harness = no-op journalisé
  (`HARNESS_PREMIUM_CALLED source=…`). Le spec e2e ne déclenche rien. `workers/sg-payments/*` et
  `src/PremiumModal.jsx` **non touchés** (vérifié par `git status` : absents du diff).
- **Aucune donnée scientifique modifiée** : les valeurs affichées viennent de `beachList` public et de
  `src/lib/pricing.js`. Aucun statut fabriqué (les jours inconnus du harness restent `null`).
- **Aucun A/B gelé touché** : `scripts/automation/*` et `.ai/*` hors périmètre.
- **Travail d'un autre agent non écrasé** : les 4 fichiers non committés de `C:\home\user\sargagame`
  n'ont pas été touchés.
- **Rollback documenté** : `?weekhub=0` (les DEUX côtés — entrée carte et hub, preuve e2e passée) et
  `?whcta=0` (carte premium entière, prix compris — preuve audit).

---

## 10. Livraison

- **Branche** : `feat/cro-weekhub-price-20261129` (worktree `sargagame-cro-v01-weekhub-price`)
- **Commit** : voir `git log -1` au moment de la poussée
- **Push** : oui, branche de mission uniquement
- **PR** : dédiée V-02 (distincte de la PR #1550 de V-01), **ouvert sans merge**

### Journal (registre `docs/mission-registry/SG-P1-002.md`)

Entrée **#31** : le livrable, la preuve, la limite (#8), le retour arrière.

---

## 11. Rollback

```bash
git revert <sha du commit V-02>      # ou
git checkout 5a07517cf -- src/WorldMapView.jsx src/WeekHub.jsx
```

Et en production, sans redéploiement : `?weekhub=0` sur l'app (les deux côtés), `?whcta=0` pour la
carte premium seule.