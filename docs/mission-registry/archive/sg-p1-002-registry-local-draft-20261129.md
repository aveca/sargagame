> ⚠️ **ARCHIVE — SUPERSÉDÉ (sync 2026-11-29).** Brouillon local du registre SG-P1-002 produit par la session OpenCode sur la branche `agent/ux/sg-p1-002-reviews` (commit `0ef7791751b548cc54a5411fa319cffda74dcaff`). La version canonique et **clôturée** est `docs/mission-registry/SG-P1-002.md` (PR #1544 mergée, `origin/main a635ef04`). Ce brouillon décrit un état intermédiaire (revues non démarrées) qui n'est plus vrai. Voir `docs/mission-registry/SYNC-20261129.md`.

# REGISTRE DE MISSION SG-P1-002 — LIVE UX / DESIGN / PAYMENT JOURNEY / DEPLOYMENT READINESS

## 1. IDENTITÉ
- **Mission ID** : SG-P1-002
- **Agent responsable** : OpenCode (coding_agent / ux-ux review)
- **Dépôt** : `aveca/sargagame` — `C:\worktrees\sargagame-revenue`
- **Date de création** : 2026-11-29
- **Dépendance** : SG-P1-001 validée (4 preuves : CI #41772920966, Cloudflare run #46061957726 SHA e2b03c9, 6 domaines HTTP 200, SLA 1935 > 900 min classifié SOURCE_DELAYED)
- **Verrou de production** : LEVÉ (SG-P1-001 validée)

## 2. ÉTAT INITIAL VÉRIFIÉ (avant toute action)
| Élément | Valeur | Source |
|---------|--------|--------|
| Branche courante | `revenue/b2c-monthly-499-20261104` | `git branch --show-current` |
| main HEAD | `8d2e69ecc60e834d707438d1d9acb137138562fc` | current_state.md |
| Dernier commit local | `e2b03c9` (ERDDAP grid inspection + 900min SLA) | git log |
| Fichiers non suivis | `DELIVERY_REPORT_SG-P1-001.md` | git status |
| Budget bundle | 210.0 Ko / 210 Ko — marge NULLE | current_state.md §Fait mesuré |
| Bundle post-refonte | ~169 Ko gzip (index), chunks WorldMapView + react-vendor | CLAUDE.md |
| ERDDAP fraîcheur | STALE (2026-10-27T12:00:00Z, 11 072 min) — source NOAA, pas de contournement | current_state.md §Problèmes restants |
| Tâches P2 en cours (coding_agent) | TASK-P2-001, TASK-P2-002, TASK-P2-003 (in_progress) | tasks.md |
| TASK-P0-001 (webhook Mollie) | in_progress, pas encore déployé | tasks.md |

## 3. AGENTS ET TÂCHES CONCERNÉES (synchronisation)
| Agent | Tâche | Branche | État | Dernier commit |
|-------|-------|---------|------|----------------|
| coding_agent | TASK-P2-001 Split PremiumModal.jsx | — | in_progress | — |
| coding_agent | TASK-P2-002 B2B recurring exposé front | — | in_progress | — |
| coding_agent | TASK-P2-003 Pages succès/erreur paiement | — | in_progress | — |
| OpenCode (ceci) | SG-P1-002 Revues UX/UI + parcours + live tests | à créer | démarré | — |

**Règle** : ne jamais lancer deux agents sur la même zone sans coordination. Les tâches P2 en cours de coding_agent ne sont pas touchées par SG-P1-002 (reviews + recommandations uniquement).

## 4. PHASES ET PROGRESSION
| Phase | Contenu | État | Blocage |
|-------|---------|------|---------|
| A — Revues UX/UI (5 reviews × ≥3 cycles AUDIT→CORRECTION→REVIEW→TEST) | Design, Mobile, CRO, Accessibilité, Critique indépendant | Démarré | — |
| B — Parcours utilisateur complet (13 écrans) | Landing → Carte → Région → Plage → Verdict → Valeur → Paywall → Pass → Paiement → Confirmation → Code d'accès → Retour carte → Récupérer accès | Non démarré | — |
| C — Live tests (6 domaines) | DNS, HTTPS, cert, redirections, chargement, assets, JS, API, console, erreurs réseau, responsive, cohérence design, disponibilité | Non démarré | — |
| D — Carte et expérience | Chargement, géolocalisation consentement, régions, plages, marqueurs, légendes, couleurs risque, météo/sargasses, transitions carte→fiche→verdict→offre | Non démarré | — |
| E — Paiement et continuité | Cohérence prix front/backend, id produit, session checkout, redirection, retour, webhooks, idempotence, confirmation serveur, droits, code d'accès, retrouver accès, doubles clics, paiements abandonnés | Non démarré | Mode TEST uniquement, pas de transaction réelle |
| F — Performance et SEO | Core Web Vitals, LCP, INP, CLS, poids JS, sitemap, robots, métadonnées, données structurées, maillage interne | Non démarré | Budget gzip 0 Ko disponible |
| G — Corrections et GitHub | Branche dédiée, CI, PR ciblée, rollback documenté | Non démarré | — |

## 5. CONTRAINTES
- **Prix, règles de facturation, secrets, paramètres financiers** : ne pas modifier sans autorisation explicite (Phase E, tests en mode TEST uniquement)
- **dist/** : jamais modifier (build généré)
- **Apps Script** : aucune nouvelle action (clasp push = bloquant fondateur)
- **Budget gzip** : 0 Ko disponible — toute addition de JS eager casse le CI
- **ERDDAP** : source unique, jamais remplacée, pas de donnée inventée
- **Déploiement** : merge sur main → auto-deploy FTP, après Gate de ship (build + smoke + bundle + PHP lint)
- **Merge** : auto si CI vert (mandat fondateur), pas de demande de permission

## 6. DERNIER COMMIT ET TESTS
- Dernier commit : `e2b03c9` (feat: add ERDDAP grid inspection and 900min SLA classification)
- Tests à exécuter : `npm run build`, `check-bundle-budget.cjs`, `ux-smoke.mjs`, `php -l` sur `.php` touchés, `npm test`

## 7. PROCHAINE ACTION
Review 1 (Design) en cours — fichiers lus : Sargasses_PROD.jsx (L100-599), PremiumModal.jsx (L200-799), WorldMapView.jsx (L1-100, L300-499), ChasseHome.jsx (L1-100), Themes.css (L1-195), sg-ux-2026.css (L1-349), app-runtime.css (L1-150), PassOffer.jsx (L1-150), index.html (L1-120). Continuer lecture + lancer Reviews 2-5 (Mobile UX, CRO, Accessibilité, Critique indépendant).

## 8. FICHIERS LUS (Review 1 Design) — état au 2026-11-29
| Fichier | Lignes lues | Observations clés |
|---------|------------|-------------------|
| Sargasses_PROD.jsx | 100-599 | Tokens C + SOCLE DESIGN golden-hour (inkD, orCTA, gradClean/Mod/Avoid), Mollie/Stripe/PayPal helpers, MOL_FIELD/MOL_LABEL, _scTopCard canvas share |
| PremiumModal.jsx | 200-799 | B2B modal séquence, TIERS Brief/Pro/Territoire, saveYr calcul exact depuis prix régionaux, inputStyle, séquence offre |
| WorldMapView.jsx | 1-100, 300-499 | SVG carte monde golden-hour, region-aware, rectCache, weekhub, digestBtnRef, STATUS_C |
| ChasseHome.jsx | 1-100 | Accueil arène TCG, isolation CSS .lc-, localStorage sg_chasse, reduced-motion |
| Themes.css | 1-195 | Multi-thèmes, tokens, CTA premium golden-hour, .sg-theme-fab |
| sg-ux-2026.css | 1-349 | Design system UX, glassmorphism, CTA, micro-interactions, ripple |
| app-runtime.css | 1-150 | Runtime CSS, 100dvh, #root fixed, sg-standalone |
| PassOffer.jsx | 1-150 | Offre pass premium, SEG_URL analytics, PASS p30 1499c/1199c |
| index.html | 1-120 | CSP, viewport, fonts, meta |

## 9. ÉTAT DE LIVRAISON (pour continuation agentic)
- Branche : agent/ux/sg-p1-002-reviews (sur commit e2b03c9)
- Fichiers non suivis : .ai/sg-p1-002-registry.md, DELIVERY_REPORT_SG-P1-001.md
- Review 1 (Design) : en cours (lecture partielle)
- Reviews 2-5 : non démarrées
- Phases B-G : non démarrées
- Coordination : TASK-P2-001/002/003 en cours (coding_agent) — ne pas toucher aux mêmes zones
