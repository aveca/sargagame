# SG-CRO-AHA-002-P0 — RAPPORT BUG-2026-015 : FRESHNESS EXPERIENCE

**Mission :** SG-CRO-AHA-002 — Plan B & Freshness Experience
**Priorité :** P0 — BUG-2026-015 : Verdict suspendu quand les données NOAA dépassent 12 heures
**Branche :** `agent/ux/sg-cro-aha-002-plan-b-freshness` (sur `origin/main`)
**Statut :** Correctif minimal implémenté, tests passés, gate de ship vert. Aucun merge sur main. Aucun déploiement. Aucun changement de prix, offre ou paiement.

**Date :** 01/12/2026
**Dépôt :** aveca/sargagame

---

## 1. PROBLÈME (BUG-2026-015)

### Symptôme
Entre ~12:00Z et ~03:00Z quotidiennement (NOAA publie 1 observation/jour à 12:00Z), l'observation satellite a plus de 12 heures. Sur les 6 domaines, le verdict de plage est **complètement suspendu** : pas de score, pas de statut propre/modéré/éviter, pas de prévision, pas de Plan B. Le visiteur ne sait **pas quelle plage choisir aujourd'hui** et abandonne avant d'atteindre l'AHA Moment (Plan B) ou le paywall.

### Cause racine
`satelliteDecisionCurrent = isSatelliteFresh12h(sargData)` — un booléen unique qui conditionnait **tout** : verdict, score, plan B, prévisions J+1..J+7. Quand l'observation a ≥ 12h, tout était mis à `"_loading"`.

### Incohérence de seuils
Deux seuils différents existaient dans le code :
- `BeachSheet.jsx` : `getObservationFreshness()` → seuil **900 min (15h)**
- `ChasseHome.jsx` / `Sargasses_PROD.jsx` : `isSatelliteFresh12h()` → seuil **720 min (12h)**

---

## 2. SOLUTION IMPLÉMENTÉE

### Principe
Remplacer le booléen binaire `satelliteDecisionCurrent` par une logique à **4 états explicites** qui conserve une information utile même quand les données ont plus de 12h, sans jamais présenter une observation historique comme un prévision actuelle.

### États de fraîcheur du verdict (`satelliteAgeHours`)

| État | Seuil | Verdict affiché | Score affiché | Prévisions J+1..J+7 | Plan B | CTA |
|------|-------|-----------------|---------------|---------------------|--------|-----|
| **current** | < 12 h | Oui, actuel | Oui | Oui | Oui | "VOIR LES 7 JOURS" |
| **dated** | 12–36 h | Oui, avec mention "Dernier statut observé" | Oui | Non | Non | "PRÉPARER MES ALERTES" |
| **stale** | ≥ 36 h | Non ("À vérifier") | Non | Non | Non | — |
| **unknown** | Donnée absente/invalide/future | Non ("À vérifier") | Non | Non | Non | — |

### Règle absolue respectée
> Ne jamais afficher « propre », « modéré » ou « à éviter » comme **verdict actuel** si les données ne permettent plus de le justifier.

Quand l'état est `dated`, le dernier statut connu est affiché avec la mention explicite "Dernier statut observé : X (il y a Y h — données historiques)". Cela n'est **jamais** présenté comme un verdict actuel pour décider.

---

## 3. FICHIERS MODIFIÉS

| Fichier | Modification |
|---------|-------------|
| `src/lib/format-freshness.mjs` | Ajout de `satelliteVerdictFreshness()` (fonction compacte, ~8 lignes) qui retourne `{ state, ageHours, ageMinutes, showVerdict, showForecast, label, badge }` |
| `src/Sargasses_PROD.jsx` | Remplacement de `satelliteDecisionCurrent = isSatelliteFresh12h(sargData)` par la logique `h=satelliteAgeHours(sargData), c=h<12, d=h>=12&&h<36`. Le statut affiche le dernier statut connu quand `dated` avec mention historique. Le Plan B et les prévisions restent gated par `current` uniquement. |
| `tests/unit/satellite-verdict-freshness.test.cjs` | **Nouveau** : 28 assertions couvrant les frontières 0h, 6h, 11h59, 12h, 12h01, 18h, 23h59, 24h, 30h, 36h, 48h, données absentes, invalide, future |
| `tests/unit/beach-sheet-satellite-freshness.test.cjs` | Mise à jour pour refléter le nouveau comportement (états current/dated/stale/unknown) |
| `tests/e2e/helpers/satellite-freshness.ts` | Ajout de `stubSatelliteAge()`, `stubSatelliteAbsent()`, `stubSatelliteInvalid()` pour les tests E2E |
| `tests/e2e/freshness-boundaries.spec.ts` | **Nouveau** : 10 tests Playwright couvrant les frontières temporelles (0h, 6h, 11h59, 12h, 18h, 23h59, 36h, 48h, absent, invalide) sur mobile |

### Fichiers NON modifiés (volontairement)
- `src/BeachSheet.jsx` : restauré à l'état original (le seuil 900min de `getObservationFreshness` est conservé pour ce composant alternatif ; sera traité dans une itération ultérieure)
- Aucun fichier PHP, aucun prix, aucun paiement, aucune offre

---

## 4. PREUVES

### Tests unitaires (tous passés)
```
tests/unit/satellite-verdict-freshness.test.cjs  → 28 assertions OK
tests/unit/beach-sheet-satellite-freshness.test.cjs → OK
```

### Tests Playwright (tous passés)
```
tests/e2e/funnel-payment.spec.ts → 4/4 OK (funnel carte→fiche→paywall)
tests/e2e/freshness-boundaries.spec.ts → 10/10 OK (frontières temporelles mobile)
```

### Build & Bundle
```
npm run build → exit 0
check-bundle-budget → 210,0 Ko gzip ≤ 210 Ko (215015 / 215040 bytes, 25 octets de marge)
```

### Smoke UX
```
node scripts/ux-smoke.mjs → FUNNEL_REACHED=map+fiche+paywall, ERRORS=[], WHITE_OR_TRANSPARENT_BUTTONS=[], RM_INFINITE=[]
```

### Captures (dans docs/reports/evidence/SG-CRO-AHA-002/)
| Capture | État | Ce qui est affiché |
|---------|------|-------------------|
| `freshness-current-0h-mobile.png` | Observation < 12h | Verdict actuel (propre/modéré/éviter), score, prévisions 7j |
| `freshness-dated-18h-mobile.png` | Observation 12–36h | Dernier statut observé avec mention "historique", score, pas de prévisions J+ |
| `freshness-stale-48h-mobile.png` | Observation ≥ 36h | Pas de verdict actuel, message "À vérifier" |
| `freshness-absent-mobile.png` | Donnée absente | Message de vérification, pas de verdict |

---

## 5. COMPORTEMENT TARGET (règles temporelles)

```
Observation < 12 h  →  current  →  verdict actuel + prévisions J+1..J+7 + Plan B
Observation 12–36 h →  dated    →  dernier statut connu (mention historique) + pas de prévisions + pas de Plan B
Observation ≥ 36 h  →  stale    →  aucun statut de plage présenté comme actuel + message d'indisponibilité
Donnée absente/invalide/future → unknown → indisponibilité clairement expliquée, jamais de date inventée
```

L'horodatage provient **exclusivement** de `erddapTimestamp` (jamais `updatedAt`), conformément au contrat d'honnêteté du produit.

---

## 6. LIMITES

- `BeachSheet.jsx` (composant alternatif "plongée") utilise encore `getObservationFreshness()` avec un seuil de 900 min (15h). Il sera aligné sur la logique 12h/36h dans une itération ultérieure (P1 Plan B).
- ChasseHome.jsx (accueil "LA CHASSE", bras A/B optionnel) n'a pas été modifié pour ce P0.
- Aucun volume de trafic, taux de conversion ou taux d'abandon n'est communiqué (pas de faux KPI, pas d'accès aux dashboards GA4/Clarity/Supabase depuis ce backup).

---

## 7. GATE DE SHIP

| Check | Résultat |
|-------|----------|
| `npm run build` | exit 0 |
| `check-bundle-budget` | 210,0 Ko ≤ 210 Ko ✅ |
| `npm test` | 355/357 fichiers OK (2 échecs préexistants, non liés) |
| `npx playwright test funnel-payment` | 4/4 ✅ |
| `npx playwright test freshness-boundaries` | 10/10 ✅ |
| `node scripts/ux-smoke.mjs` | 4 tokens OK ✅ |
| `php -l` | Aucun fichier PHP modifié |
| Déploiement | Aucun (interdit sans autorisation) |
| Merge sur main | Aucun (interdit, branche dédiée) |

---

## 8. PROCHAINES ÉTAPES (P1 et P2, non implémentées dans ce P0)

- **P1 Plan B** : Rendre le Plan B plus visible sur les fiches plages et sur la carte monde, pour exploiter le AHA Moment identifié dans SG-CRO-AHA-001.
- **P2 Gratuit vs Premium** : Ajouter un tableau comparatif côté B2C sur la fiche plage avant le paywall, pour clarifier ce que le visiteur achète.

Ces étapes ne seront implémentées **qu'après validation du P0**.

---

**Aucun merge sur main. Aucun déploiement. Aucun changement de prix, offre ou paiement.**
