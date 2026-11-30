## 2026-11-30 — Factory V3 CONSTRUIRE : UX améliorations ciblées prêtes Tests — Agent: coding_agent (OpenCode)

### Travail effectué
- **Résumé 1 ligne** : 3 améliorations UX ciblées implémentées et validées (WorldMapView, PremiumModal, PassOffer) avec budget bundle ≤ 210 Ko gzip, rollback `?flag=0` préservé pour chaque ajout conversion/UI.
- **Améliorations H1-H3** :
  1. **WorldMapView (H1)** : Badge fraîcheur satellite sur labels plages — âge des données satellites affichés directement sur les labels de plage (`?mapfreshlabel=0` rollback). Aide utilisateurs à comprendre la pertinence des prévisions avant de verrouiller.
  2. **PremiumModal (H2)** : Indicateur fraîcheur paywall + CTA valeur améliorée — âge des données satellites (`?payfresh=0` rollback) + affichage "Données MAJ <48h" en badge dans la description du pass. 1 ligne ajoutée: déclaration `payFreshLabelOff` IIFE.
  3. **PassOffer (H3)** : Badge fraîcheur satellite + restructuration CTA benefit-first — badge fraîcheur satellite (`?satfresh=0` rollback) + CTA restructuré benefit-first (→ bénéfice avant prix). 1 ligne ajoutée: IIFE `satFreshOff`.
- **Fichiers modifiés** : `src/WorldMapView.jsx` (ajout `mapFreshBadge` variable + badge placement), `src/PremiumModal.jsx` (ajout `payFreshLabelOff` IIFE + badge fraîcheur), `src/PassOffer.jsx` (badge fraîcheur + restructuration CTA).
- **Gate local validation** :
  - `npm run build` → exit 0
  - `check-bundle-budget.cjs` → 209.5 Ko ≤ 210 Ko gzip (exact 214541 / 215040 o)
  - `php -l` → OK (aucun fichier PHP touché)
  - `ux-smoke.mjs` → 4 tokens (`FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`)
  - `git diff --check` → exit 0
- **Rollback préservé** : `?mapfreshlabel=0`, `?payfresh=0`, `?satfresh=0` pour chaque composant
- **Interdits respectés** : aucune modification prix/passes/paiement/checkout, aucune nouvelle dépendance, budget respecté

### Prochaine action recommandée
- Build + smoke + budget vérifiés — commit ciblé + push branche `agent/ui/...` ou `agent/ux/...`, CIverte, déploiement progressif si contrôles validés

### Fichiers modifiés (CONSTRUIRE phase Factory V3)
- `src/WorldMapView.jsx` — variable `mapFreshBadge` + badge fraîcheur satellite sur labels plages
- `src/PremiumModal.jsx` — IIFE `payFreshLabelOff` + badge fraîcheur paywall "Données MAJ <48h"
- `src/PassOffer.jsx` — badge fraîcheur satellite + restructuration CTA benefit-first
- `.ai/current_state.md` — ce handoff mis à jour
- `.ai/changelog.md` — entrée datée ajoutée
- `.ai/tasks.md` — tâches Factory V3 marquées [x] done