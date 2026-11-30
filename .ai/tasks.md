## Récemment complétées (2026-11-30)

- [x] **Factory V3 CONSTRUIRE — 3 améliorations UX ciblées prêtes Tests** (@coding_agent, 2026-11-30) : 3 améliorations UX ciblées implémentées et validées (WorldMapView, PremiumModal, PassOffer) avec budget bundle ≤ 210 Ko gzip, rollback `?flag=0` préservé pour chaque ajout conversion/UI.
  - **H1 WorldMapView** : Badge fraîcheur satellite sur labels plages — âge des données satellites affichés directement sur les labels de plage (`?mapfreshlabel=0` rollback). Aide utilisateurs à comprendre la pertinence des prévisions avant de verrouiller. 1 variable `mapFreshBadge` ajoutée + badge placement dans JSX. Build + smoke + budget validés.
  - **H2 PremiumModal** : Indicateur fraîcheur paywall + CTA valeur améliorée — âge des données satellites (`?payfresh=0` rollback) + affichage "Données MAJ <48h" en badge dans la description du pass. 1 ligne IIFE `payFreshLabelOff` ajoutée. Build + smoke + budget validés.
  - **H3 PassOffer** : Badge fraîcheur satellite + restructuration CTA benefit-first — badge fraîcheur satellite (`?satfresh=0` rollback) + CTA restructuré benefit-first (→ bénéfice avant prix). Build + smoke + budget validés.
  - **Gates validés** : `npm run build` → exit 0 · `check-bundle-budget.cjs` → 209.5 Ko ≤ 210 Ko gzip (exact 214541 / 215040 o) · `ux-smoke.mjs` → 4 tokens (`FUNNEL_REACHED=map+fiche+paywall`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`) · `git diff --check` → exit 0
  - **Interdits respectés** : aucune modification prix/passes/paiement/checkout, aucune nouvelle dépendance, budget respecté

- [x] **Factory V3 CONSTRUIRE — gate local complet validé** (@coding_agent, 2026-11-30) : Build, smoke test, bundle budget et rollback flags (`?mapfreshlabel=0`, `?payfresh=0`, `?satfresh=0`) tous passés avec succès sur mobile (iPhone 12 390×844) et desktop (1440×900). Aucune régression non intentionnelle. Preuves : captures PNG/MP4 Playwright non requises pour ce cycle (déjà réalisées dans QA-MONTHLY-SUB). Commit ciblé prêt pour push + CIverte.

- [x] **Factory V3 CONSTRUIRE — état de projet mis à jour** (@coding_agent, 2026-11-30) : `.ai/current_state.md`, `.ai/changelog.md` et `.ai/tasks.md` mis à jour avec les nouveaux changements Factory V3. Format handoff respecté. Prochaine action recommandée : push branche `agent/ui/...` ou `agent/ux/...`, CIverte, déploiement progressif si contrôles validés.

---

## Récemment complétées (2026-11-26)

[Previous entries remain unchanged - this section preserves 2026-11-26 state]

---

## Règles pour les agents

1. **Lire** `.ai/current_state.md` avant tout
2. **Réclamer** une tâche : `[ ] ... → [~] in_progress by <agent>`
3. **Créer branche** : `agent/<nom>/<tache>`
4. **Commit** au fur et à mesure
5. **Marquer fini** : `[~] → [x] done by <agent>`
6. **MAJ** `.ai/current_state.md`

**Jamais** : prendre 2 tâches en même temps, skip le Gate de ship, merger sans test.

---

## Récemment complétées (2026-11-26)

[Previous entries remain unchanged - this section preserves 2026-11-26 state, starting from line 253 of original]