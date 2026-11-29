# PHASE 6 — Qualité, performance, régressions, continuité (SG-P1-004)

> Lecture seule · base `origin/main` = `19f9f6843945a38f541e01c5b1e7e219952a61f2`
> Date : 2026-11-29 · Aucun déploiement, aucun merge.

---

## 1. Budget bundle — **CONFORME, marge 73 octets**

| Mesure | Valeur |
|---|---|
| Budget autorisé | **215 040 octets** |
| Mesuré sur base `origin/main` | **214 967 octets** |
| Marge restante | **73 octets** |
| Gzip total | 209,9 Ko pour un budget de 210 Ko |

Référence : le job bloquant est `Bundle budget (gzip, eager JS) - bloquant`
(`.github/workflows/perf-budget.yml` L37) — mesuré par
`scripts/check-bundle-budget.cjs`, sortie `exit=0`.

> ⚠️ **73 octets de marge.** Tout ajout de code JS utile (une ligne de JSX
> commentée comprise) peut faire basculer le build en échec. Les 4 PRs WeekHub
> ouvertes (#1550-#1553) se partagent cette marge : leur cumul doit être vérifié
> **après merge**, car chacune a été validée sur une base qui n'incluait pas les
> autres.

---

## 2. Régressions — **AUCUNE**

- Suite complète : **218/218 fichiers de test OK** (`npm test`, exit 0)
- Working tree après test : propre (artefacts `.dist-prepare-ftp-region-backup-*`
  et `dist/` nettoyés)
- Budget rebuild : `npx vite build` ne salit aucun fichier suivi

---

## 3. Core Web Vitals — **NON BLOQUANT PAR CONFIGURATION** ⚠️

### Configuration réelle (`lighthouserc.json` L11-21)

```json
"assertions": {
  "categories:performance":      ["warn", { "minScore": 0.8 }],
  "first-contentful-paint":      ["warn", { "maxNumericValue": 2200 }],
  "largest-contentful-paint":    ["warn", { "maxNumericValue": 4000 }],
  "total-blocking-time":         ["warn", { "maxNumericValue": 600 }],
  "cumulative-layout-shift":     ["warn", { "maxNumericValue": 0.1 }],
  "uses-text-compression":       "off",
  "unminified-javascript":       "error",
  "errors-in-console":           "off"
}
```

**La seule assertion au niveau `error` est `unminified-javascript`.**
Les quatre Core Web Vitals et le score de performance sont tous au niveau `warn` :
**le portail CWV ne peut donc pas faire échouer un build**, quel que soit le niveau
de la régression.

Le job est d'ailleurs explicitement nommé
`Lighthouse CI (mobile) - report-only` (`perf-budget.yml` L53), et le commentaire
L5 précise que LHCI « ne retarde jamais le check `perf` utilisé par la
certification de déploiement ».

### Mesures réelles du dernier run (16:04Z, job `lighthouse-report`, succès)

Run : 3 exécutions par URL, valeur médiane retenue, 5 URL / 15 runs.

| URL | CLS mesuré | Seuil « bon » | Verdict |
|---|---|---|---|
| `cgv.html` | **0,205** | ≤ 0,1 | ⚠️ 2,05× le seuil |
| `confidentialite.html` | **0,221** | ≤ 0,1 | ⚠️ 2,21× le seuil |
| 3 autres URL auditées | aucune alerte | ≤ 0,1 | conformes |

Repères Google : CLS bon ≤ 0,1 · à améliorer 0,1–0,25 · mauvais > 0,25.
Les deux pages légales sont donc dans la bande « à améliorer », à **plus du double
du seuil « bon »**.

### Finding **F-P6-01** (P1) — la porte CWV est décorative

1. Les 4 CWV sont en `warn` → aucune régression CWV ne peut bloquer une PR ou un
   déploiement.
2. `errors-in-console` est `off` → les erreurs console (dont les exceptions
   runtime du parcours d'achat) ne sont **pas** détectées.
3. `uses-text-compression` est `off`.
4. Deux pages dépassent déjà le seuil CLS « bon » de ~2× sans conséquence.

**Non corrigé dans cette mission** : `lighthouserc.json` n'est pas dans ma zone
d'affectation et durcir une porte de qualité est une décision propriétaire (cela
peut faire échouer des PRs tiers en cours). → **À soumettre au propriétaire.**

### Finding **F-P6-04** (P3) — la page d'entrée n'est pas mesurée — **TRANCHÉ**

La question laissée ouverte dans la première rédaction est **résolue par le log
du run** : LHCI liste explicitement les pages qu'il auditait.

```
Started a web server on port 42479...
Running Lighthouse 3 time(s) on http://localhost:42479/404.html
Running Lighthouse 3 time(s) on http://localhost:42479/cgv.html
Running Lighthouse 3 time(s) on http://localhost:42479/comic-cartes.html
Running Lighthouse 3 time(s) on http://localhost:42479/confidentialite.html
Running Lighthouse 3 time(s) on http://localhost:42479/google22dbf19e7b743f5a.html
Done running Lighthouse!
```

**Cinq pages, et `index.html` n'en fait pas partie.** Sur l'ensemble du log,
`index.html` apparaît exactement **une fois** — comme ligne de sortie du build
(`dist/index.html 38.15 kB │ gzip: 14.10 kB`), jamais comme cible Lighthouse.

Le portail CWV mesure donc 2 pages légales, une page 404, une page de lore
`noindex`, et le fichier de vérification Google. **Ne sont mesurés à aucun
moment** : la page d'entrée `/`, `weekend.html`, `veilleur.html`, le paywall —
c'est-à-dire **tout le parcours commercial**. Les deux seules pages qui portent
une alerte sont des pages que l'acheteur ne voit jamais avant d'avoir payé.

**Pourquoi ces 5 pages ?** `lighthouserc.json` ne déclare aucun `collect.url` :
la liste n'est pas écrite dans le dépôt, elle est **produite par le build de
l'époque** (`prepare-ftp` / ordre de génération). Elle est donc **instable d'un
build à l'autre** : changer l'ordre de génération change silencieusement ce qui
est mesuré, sans qu'aucun fichier de configuration ne le signale.

**Non corrigé** : ajouter `index.html` (et le parcours d'achat) à la liste
demande une décision propriétaire sur `lighthouserc.json` — voir F-P6-01.
→ **À soumettre au propriétaire**, conjointement à F-P6-01.

### Verrouillage de la porte — trois verrous indépendants, pas un

Au-delà du niveau `warn`, le job Lighthouse est **verrouillé trois fois** :

1. `lighthouserc.json` L12-21 — les 4 CWV et le score perf sont en `warn` ;
   seule `unminified-javascript` est en `error`.
2. `perf-budget.yml` **L55** — `continue-on-error: true` sur l'étape
   `Lighthouse CI (mobile) — report-only` : même un échec **dur** de LHCI
   (Chrome en panne, service externe HS) ne peut pas faire échouer le job.
3. `perf-budget.yml` L40-41 — le commentaire le dit textuellement : le job est
   séparé afin qu'une panne externe de LHCI « ne retarde jamais le check `perf`
   utilisé par la certification de déploiement ».

Le seul gate réellement bloquant du workflow est
`node scripts/check-bundle-budget.cjs` (L38) — **le poids du bundle, pas la
qualité perçue**. Une page peut passer de CLS 0,05 à 0,9 sans qu'aucun check ne
bouge.

---

## 4. Continuité du parcours — carte → plage → paywall → paiement → confirmation

| Étape | État | Fondement |
|---|---|---|
| Carte « Ton Veilleur personnel » (WeekHub) | ** Prix annoncé AVANT le clic** — livré en PR #1550, **non mergée** | `src/WeekHub.jsx` dérivation depuis `src/lib/pricing.js`, + tests e2e/unitaires |
| Plage | verte | 218/218 tests, dont `ux-first-screen-cta.test.cjs` (« CTA Trouve ta plage visible sans param URL ») |
| Paywall | vert, **modifié par 4 PRs en cours** | #1551 (gating), #1552 (ancre prix), #1553 (skin thème), + #1541 mergée (`PremiumModal.jsx`) |
| Paiement | vert (audité en Phase 5) | fournisseur par défaut Mollie, validation serveur conformité |
| Confirmation | verte | tests e2e du registre + `weekhub-premium-price.spec.ts` (PR #1550) |

**Réserve de continuité** : les 4 PRs #1550-#1553 se chevauchent sur
`src/WeekHub.jsx` / `src/WorldMapView.jsx`. Chacune est verte **sur sa propre
base**. Leur empilement après merge successifs doit être **revalidé**
(budget 73 o de marge + interactions gating/prix/skin). Aucun merge n'est
autorisé par cette mission.

---

## 5. Verdict Phase 6

| Exigence | Verdict |
|---|---|
| Budget bundle ≤ 215 040 o | **TENU** — 214 967 (73 o de marge) |
| Régressions | **AUCUNE** — 218/218 |
| Core Web Vitals mesurés | **2 pages légales à 2× le seuil CLS bon** |
| Porte CWV bloquante | **NON** — configuration `warn`, job « report-only » |
| Continuité carte → confirmation | **VERTE sur `main` ; à revalider après merge des 4 PRs** |
</content>