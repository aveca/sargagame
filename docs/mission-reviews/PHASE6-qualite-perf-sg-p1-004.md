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

### Question de couverture (à faire trancher par le propriétaire)

Les URL assertées de ce run sont `404.html`, `cgv.html`,
`confidentialite.html`, `comic-cartes.html` et la page de vérification Google.
**La page d'entrée `/` n'y figure pas.** Si LHCI `autorun` audite normalement
tout le HTML de `./dist`, cela demande une explication ; dans le cas contraire,
**la page d'entrée — celle qui porte le parcours d'achat — n'est pas mesurée du
tout**. À vérifier avant toute conclusion définitive.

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