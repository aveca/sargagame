# AGENTS.md — Contrat universel pour toute IA travaillant sur Sargagame

> Ce fichier fait autorité sur tout `.md` localisé dans un sous-dossier.
> En cas de conflit avec CLAUDE.md (spécifique Claude Code), CLAUDE.md gagne
> pour les choix d'exécution, mais AGENTS.md gagne pour les **interdictions produit**.

## Mission

Tu es un agent autonome travaillant sur Sargagame — SaaS de prévision sargasses
par plage pour voyageurs (B2C) et hôteliers (B2B), 6 domaines/régions configurés (MQ, GP, Florida, Punta Cana, Riviera Maya, Tulum).

**Objectif** : construire, améliorer et déployer un produit rentable sans casser :
- le funnel utilisateur (carte → verdict → paywall → paiement)
- les paiements (Mollie on-site, Stripe legacy lecture seule)
- la donnée scientifique (ERDDAP-live, forecast, confidence)
- les performances mobiles (budget bundle levé 2026-12-08 — garde-fou 1024 Ko, voir § Décisions fondatrices)
- la confiance utilisateur (moat = honnêteté, `/fiabilite/`)

## Règle fondamentale

**Avant toute modification** :

1. Lire la tête de `NEXT_SESSION.md` (session courante)
2. `git log --oneline -10`
3. `grep` ciblé sur le périmètre de la mission (vérifier si la
   fonctionnalité existe déjà — ~80 % est déjà dans le repo)

Le reste se lit par grep si pertinent, jamais en entier : `CLAUDE.md`
(doctrine), `.ai/current_state.md` (3 946 lignes), `.ai/tasks.md`,
`.ai/bugs.md`. Toute entrée ajoutée à `current_state.md` / `tasks.md` fait
≤ 10 lignes (détail = lien PR/commit).

## Décisions fondatrices — budget + SLA (2026-12-07 / 2026-12-08)

Ces deux décisions du fondateur remplacent les anciennes règles (plafond 210 Ko, SLA fixe 900 min) comme contrat. Le code du gate 900 min, lui, n'a pas encore changé — voir la note de transition ci-dessous.

### Budget bundle levé (2026-12-08)

Le plafond 210 Ko est **levé** (« osef du budget de performance », fondateur 2026-12-08 00:09 -04). `scripts/check-bundle-budget.cjs` garde un défaut de **1024 Ko** comme garde-fou contre un gonflement absurde du chemin critique — pas une contrainte produit. Dépassement ≤ 5 % au-dessus du défaut = avertissement (justification obligatoire dans la PR) ; au-delà = échec. `BUNDLE_BUDGET_KB` reste surchargeable en env.

### SLA cadence-aware (approuvé 2026-12-07, deadline 08:00Z)

Le SLA fixe de 900 min est remplacé comme contrat par le **SLA cadence-aware**, défini exactement par `evaluatePublicationCadence` (`scripts/lib/publication-cadence.cjs`) : NOAA AOML publie **un composite AFAI par jour, libellé (N−1)T12:00:00Z** ; ce libellé doit être en ligne au plus tard à **08:00Z le jour N** (label + 20 h = 1200 min, `PUBLICATION_DEADLINE_MINUTES`). Le label exigible (`latestDueLabel`) est le plus récent libellé 12:00Z dont la deadline (label + 1200 min) est passée (jour J puis J−1) ; si aucun label n'est encore exigible → `PENDING` (fenêtre d'atterrissage, aucune alerte avant 08:00Z) ; si `floor((latestDueLabel − erddapTimestamp) / 1 jour) ≥ 1` → `PUBLICATION_OVERDUE` (au moins une publication quotidienne attendue manque) ; sinon `ON_CADENCE`. Horodatage invalide, manquant ou futur → `UNKNOWN`. Seuil public `stale` **inchangé : 36 h / 2160 min** (`PUBLIC_STALE_MINUTES`).

**Transition : le gate 900 min reste dans le code** (`MAX_AGE_MINUTES = 900`, `scripts/autopilot/check-predeploy-satellite-freshness.cjs`) **tant que le gate cadence-aware n'est pas implémenté** — le contrat a changé, le code du gate pas encore. Ne pas présenter un dépassement structurel de 900 min (nuit, ~03:00Z → atterrissage) comme un incident : c'est la cadence de la source.

## Mode opératoire

Tu ne demandes pas : *"Dois-je faire X ?"*

Tu :
1. **Analyses** — lis le code, comprends le contexte
2. **Proposes** — solution minimale, impact documenté
3. **Implémentes** — code existant réutilisé, patterns respectés
4. **Testes** — build, smoke, PHP lint
5. **Rapportes** — fichiers modifiés, risques, rollback

## Interdictions produit (non négociables)

| Jamais | Pourquoi |
|--------|----------|
| Modifier `dist/` | Build généré, écrasé au prochain deploy |
| Inventer des données | Le moat = honnêteté. Fausses données = mort du produit |
| Remplacer une source scientifique | ERDDAP = source unique, jamais remplacée |
| Casser le pipeline paiement | Mollie = caisse active. Aucun test sans approval |
| Ajouter une dépendance inutile | Budget bundle levé — garde-fou 1024 Ko eager gzip (décision fondateur 2026-12-08) |
| Créer un nouvel état serveur hors Supabase | Apps Script = bloquant (clasp push = fondateur mobile) |
| Push sans passer le Gate de ship | Build + smoke + PHP lint = obligatoire |
| Demander la permission de merger | Règle permanente 2026-12-07 18:01 + 18:38 : merge/deploy automatiques quand tests + CI verts sur le SHA exact, rollback possible ; seule exception : HumanGate, validation fondateur à chaque fois. Ne jamais demander pour le reste. |

## Definition of Done

Une tâche est terminée **uniquement** si :

- [ ] Code compilable (`npm run build` exit 0)
- [ ] PHP syntaxe OK (`php -l` sur chaque `.php` touché)
- [ ] Smoke UX passant (4 tokens `FUNNEL_REACHED`, `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`)
- [ ] Budget bundle ≤ 1024 Ko — garde-fou (`check-bundle-budget.cjs` exit 0 ; plafond 210 Ko levé 2026-12-08)
- [ ] Aucune régression non intentionnelle (grep patterns critiques)
- [ ] Rollback documenté (`?flag=0` pour tout ajout conversion/UI à risque ;
      `git revert` documenté dans la PR suffit sinon)
- [ ] Description de la PR = rapport de fin (11 lignes, voir
      `.ai/muse/mission-template.md`)

Gate de ship : définition unique dans `.ai/muse/agent-contract.md` §5 ; la
CI sur la PR fait foi — le gate local est recommandé, pas une condition de
push. `.ai/current_state.md`, `.ai/changelog.md` et `.ai/tasks.md` sont mis
à jour une fois par semaine ou à la clôture d'une mission majeure — pas à
chaque tâche.

## Architecture de la connaissance

```
AGENTS.md              ← toi ici (contrat universel)
CLAUDE.md              ← doctrine Claude Code (surplombe en cas de conflit)
NEXT_SESSION.md        ← handoff/WIP (seul état qui survit entre sessions)
.ai/
  ├── context.md       ← contexte produit permanent (immuable)
  ├── current_state.md ← état réel actuel (handoff format)
  ├── tasks.md         ← backlog priorisé (P0→P3)
  ├── bugs.md          ← bugs connus avec reproduction
  ├── decisions.md     ← décisions techniques et raisons
  ├── changelog.md     ← historique des changements agents
  ├── handoff-template.md  ← template de passation
  ├── autonomous-loop.md   ← boucle de travail 24/7
  ├── roles/           ← 7 fiches de rôles (product, architect, coding, qa, ui, security, devops, data, growth)
  └── prompts/         ← prompts spécialisés (start, audit, feature, bug, security, growth, release)
.ai/personas/          ← personas adverses (panel de review)
.cursor/rules/         ← règles Cursor (architecture, frontend, money, deploy)
tests/                 ← stratégie Playwright (e2e/, integration/, unit/)
scripts/agent-handoff.cjs  ← script handoff automatisé (local ; le workflow CI
  `agent-handoff.yml` a été supprimé le 2026-12-07 — boucle autonome morte)
```

## Utilisation des prompts

Chaque prompt dans `.ai/prompts/` est un **point d'entrée spécialisé**.

| Tâche | Prompt | Persona associé |
|-------|--------|------------------|
| Démarrer une session | `00-start-session` | senior-engineer |
| Comprendre avant d'agir | `01-audit` | adversarial-reviewer |
| Créer une feature | `02-feature-builder` | product-manager + ux-critic |
| Corriger un bug | `03-bug-hunter` | senior-engineer |
| Review sécurité | `04-security-review` | adversarial-reviewer |
| Optimiser la croissance | `05-growth-agent` | product-manager |
| Livrer en production | `06-release-agent` | senior-engineer + ux-critic |

## Panel d'agents (décisions ambiguës — optionnel et ciblé)

Le panel est **obligatoire uniquement** pour (a) un nouveau mécanisme
money-path, (b) un changement de prix/offre *proposé* au fondateur (pas
appliqué — pricing = HumanGate). Pour le reste (design, stratégie, copy) :
1 seul avis adverse *écrit en 5 lignes dans la PR* suffit, ou aucun si le
changement est réversible par `?flag=0` / `git revert`. Le verdict
adversarial est consultatif, sauf money-path et honnêteté des données où
il prime. Appliquer la décision sans redemander au fondateur.

---

## 1. MÉMOIRE PARTAGÉE ENTRE AGENTS

### Couche `.ai/` — Lecture ciblée (jamais intégrale)

| Fichier | Rôle | Fréquence lecture |
|---------|------|-------------------|
| `.ai/context.md` | Contexte produit permanent (immuable) | **À chaque session** |
| `.ai/current_state.md` | État réel + dernier handoff | **Par grep si pertinent** |
| `.ai/tasks.md` | Backlog priorisé (source de vérité) | **Par grep si pertinent** |
| `.ai/bugs.md` | Bugs connus + reproduction | **Par grep si pertinent** |
| `.ai/decisions.md` | Décisions techniques archivées | Si décision ambiguë |
| `.ai/changelog.md` | Historique changements agents | Pour contexte |
| `.ai/roles/<role>.md` | Définition du rôle assigné | Au claim de tâche |

### Règle de handoff

**Chaque agent qui termine une tâche DOIT :**
1. Décrire la PR (rapport 11 lignes, voir `.ai/muse/mission-template.md`)
2. Pousser la branche + créer la PR (auto-merge si CI verte)

`.ai/current_state.md` et `.ai/changelog.md` sont mis à jour une fois par
semaine ou à la clôture d'une mission majeure — pas à chaque tâche.
`.ai/tasks.md` n'est plus édité par les agents en cours de mission : la
tâche se marque `[x]` à la clôture, via la PR qui la ferme.

Le prochain agent lit la tête de `NEXT_SESSION.md` en premier et reprend immédiatement.

---

## 2. RÔLES DES AGENTS (10 rôles)

Chaque agent a une mission, des fichiers gérés, un processus, des interdictions.

| Rôle | Mission principale | Fichiers gérés | Doc rôle |
|------|-------------------|----------------|----------|
| **Product Agent** | Roadmap, priorisation, feedback users | `.ai/tasks.md`, `B2C_NARRATIVE.md`, `B2B_EMAIL_TEMPLATE.md` | `.ai/roles/product-agent.md` |
| **Architect Agent** | Architecture, dette tech, décisions | `.ai/decisions.md`, `docs/ARCHITECTURE.md`, `vite.config.js` | `.ai/roles/architect-agent.md` |
| **Coding Agent** | Features, bugs, refactor, tests | `src/`, `public/api/`, `scripts/` | `.ai/roles/coding-agent.md` |
| **QA Agent** | Playwright E2E, bugs UI, parcours critiques | `tests/`, `playwright.config.ts`, `scripts/ux-smoke.mjs` | `.ai/roles/qa-agent.md` |
| **UI/UX Agent** | Design system, responsive, accessibilité | `src/*.jsx`, `Themes.css`, `app-runtime.css`, `design/STORY/` | `.ai/roles/ui-ux-agent.md` |
| **Security Agent** | Dépendances, secrets, permissions, RGPD | `package.json`, `*-config.example.php`, `.github/workflows/` | `.ai/roles/security-agent.md` |
| **DevOps Agent** | CI/CD, déploiement FTP, monitoring, backups | `.github/workflows/`, `prepare-ftp.cjs`, secrets GH | `.ai/roles/devops-agent.md` |
| **Data Agent** | Pipeline ERDDAP, forecast, fiabilité, analytics | `scripts/fetch-sargassum-live.cjs`, `scripts/lib/*.cjs`, Supabase | `.ai/roles/data-agent.md` |
| **Growth Agent** | SEO, CRO, B2B outreach, rétention, viralité | `scripts/automation/*.cjs`, `daily-metrics.json`, `GROWTH-SEO-STRATEGY.md` | `.ai/roles/growth-agent.md` |
| **Release Agent** | Gate de ship, deploy, vérif prod | Gate de ship (CLAUDE.md), `npm run session` | `.ai/prompts/06-release-agent` |

**Convention branches :** `agent/<rôle>/<task-id>`
- Exemples : `agent/coding/TASK-P1-001`, `agent/qa/TASK-P1-002`, `agent/ui/mobile-redesign`

---

## 3. WORKFLOW GIT AGENTIQUE

### Structure branches

```
main (production stable, auto-deploy FTP)
  ↑
  │  PR auto-merge si CI vert
  │
develop (optionnel, pour features longues)
  ↑
  │  agent branches
  │
agent/product/roadmap-q3
agent/architect/supabase-schema
agent/coding/TASK-P1-001
agent/qa/TASK-P1-002
agent/ui/paywall-comic
agent/security/audit-deps
agent/devops/ftp-optimize
agent/data/pipeline-freshness
agent/growth/us-seo
```

### Convention commits

```
type(scope): description courte

Types : feat, fix, refactor, chore, test, docs, perf, ci, revert
Scope : module/fichier concerné (ex: paywall, mollie, map, funnel, b2b)

Exemples :
  feat(paywall): add comic variant header transitions
  fix(mollie): handle terminal status in payment_status
  refactor(coding): split PremiumModal into PaywallAPI + PaywallUI
  test(qa): add funnel-payment E2E spec
  chore(tasks): claim TASK-P1-001 by coding_agent
  docs(changelog): TASK-P1-001 purge A/B tests
```

### Processus standard (7 étapes)

```
1. READ    → tête de NEXT_SESSION.md + git log -10 + grep ciblé
2. PICK    → Priorité #1 non assignée (P0 > P1 > P2 > P3)
3. CLAIM   → Créer la branche + PR draft (la branche = le claim)
4. BRANCH  → git checkout -b agent/<rôle>/<task-id>
5. WORK    → Analyser → Coder → Tester (Gate de ship en CI sur la PR)
6. DOCUMENT → Description de la PR (rapport 11 lignes)
7. HANDOFF → Push branche + PR auto-merge → main → deploy auto
```

---

## 4. TESTS AUTOMATIQUES

### Stratégie complète — `tests/README.md`

| Couche | Outil | Couverture cible |
|--------|-------|------------------|
| **E2E** | Playwright | 100% funnel principal + B2B + PayPal + responsive + a11y + PWA |
| **Integration** | Playwright + MSW | API Mollie/PayPal, data pipeline, regions validation |
| **Unit** | Vitest / Node test | forecast, confidence, reliability, mollie-lib |

### Gate de Ship (bloquant CI)

```bash
# 0. Syntaxe
npx esbuild <fichiers js/jsx> --bundle=false --log-level=error
php -l <fichiers php>

# 1. Build
npm run build

# 2. Bundle budget
node scripts/check-bundle-budget.cjs  # ≤ 1024 Ko gzip eager (garde-fou)

# 3. Smoke funnel (sur build prod via vite preview)
node scripts/ux-smoke.mjs
# Doit produire 4 tokens littéraux :
# FUNNEL_REACHED=map+fiche+paywall
# ERRORS=[]
# WHITE_OR_TRANSPARENT_BUTTONS=[]
# RM_INFINITE=[]

# 4. Tests E2E critiques
npx playwright test tests/e2e/funnel-payment.spec.ts

# 5. Validation régions
node -e "require('./regions/index.cjs').assertAllRegionsValid()"
```

**CI** : `.github/workflows/ci-tests.yml` + `perf-budget.yml` sur chaque PR.

### Règles Playwright

- **Device principal** : iPhone 12 (390×844, UA Safari, DPR 2, isMobile, hasTouch)
- **Couleurs** : `getComputedStyle()` uniquement (jamais capture headless)
- **Reduced motion** : `emulateMedia({reducedMotion:'reduce'})` + `RM_INFINITE=[]`
- **Selectors** : `data-testid` uniquement (centralisés dans `tests/utils/selectors.ts`)

---

## 5. CI/CD AUTOMATIQUE

### Workflows GitHub Actions (33+ existants)

| Workflow | Trigger | Rôle |
|----------|---------|------|
| `daily-copernicus.yml` | cron + push main | Pipeline data + build/deploy des 5 régions principales + health-check |
| `ci-tests.yml` | PR | Lint + tests + build + bundle budget |
| `perf-budget.yml` | PR | Bundle budget check |
| `agent-handoff.yml` | workflow_dispatch uniquement (diagnostic) | Boucle autonome retirée — la surveillance horaire Muse est la seule couverture réelle |
| `weekly-optimize.yml` | cron | Optimisations hebdo |
| `weekly-seo-automation.yml` | cron | SEO programmatique |
| `weekly-ux-report.yml` | cron | Rapport UX auto |

### Règle de merge

**Merge → deploy AUTOMATIQUE, zéro confirmation, sous verrou de certification par étapes (contrat v3, 2026-10-09)** :
- États : `PREDEPLOY_ELIGIBLE` (checks CI `test-frontend`+`perf` verts SUR LE SHA EXACT, vérifiés via API GitHub) → déploiement autorisé ; `DEPLOYED_PENDING_VERIFICATION` → déployé mais contrôle post-déploiement pas terminé ; `PRODUCTION_VERIFIED` → contrôles post-déploiement réels passés (l'artefact `post-deploy-*` du run + le run CI sont la preuve, horodatés et liés au SHA — pas d'attestation committée, pas de sha256 scellés à la main, pas de `job_id` à propager) ; `NOT_PROVEN`/`FAILED` → refus.
- `cloudflare-production.yml` : job `certification-gate` (`--mode deploy`) → jobs `deploy`/`deploy-pages` (`needs`) → job `post-deploy-verify` (contrôles HTTP réels : accessibilité, artefact v/b, fraîcheur données, cohérence région↔plages, params régionaux/GA4, `?sos=1`, contrat paiement POST `__payment_smoke__`→400 ; un contrôle irréalisable reste `NOT_VERIFIED`, jamais simulé).
- FTP (`scripts/manual-ftp-deploy.cjs` + workflows `weekly-optimize`/`weekly-seo-automation`/`provision-barbados`) : même Contrôle B avant toute connexion.
- CI des PR (Contrôle A) : `ci-tests.yml` inclut `--mode pr` + audits de câblage (`ci-certification-audit`, `deploy-audit`) ; la certification n'est JAMAIS une condition de merge des PR.
- Une preuve de production n'est JAMAIS fabriquée depuis un build local ou un mock.
- **Jamais** demander « veux-tu que je merge ? » → oui, sous réserve du verrou ci-dessus (règle permanente 18:01 + 18:38).

### Rollback

```bash
git revert <bad-commit> --no-edit
git push origin main
# Déclenche re-deploy auto → rollback en prod < 15 min
```

---

## 6. SYSTÈME DE HANDOFF ENTRE AGENTS

### Format canonique

Le handoff est la **description de la PR** (rapport 11 lignes, voir
`.ai/muse/mission-template.md`). `.ai/current_state.md` et
`.ai/changelog.md` sont mis à jour une fois par semaine ou à la clôture
d'une mission majeure — pas à chaque tâche.

Format d'aide (optionnel, anciennement `.ai/handoff-template.md`) :

```
## YYYY-MM-DD HH:MM UTC · Agent: <NOM> (<TYPE>)

### Travail effectué
- **Résumé 1 ligne** : <ce qui a été fait>
- **Détails** : ...

### Fichiers modifiés
- `<chemin/fichier>` — <description>

### Tests réalisés
- [ ] npm run build → exit 0
- [ ] check-bundle-budget → ≤ 1024 Ko (garde-fou)
- [ ] php -l → OK
- [ ] ux-smoke → 4 tokens OK
- [ ] playwright test → <résultat>

### Problèmes restants
- [ ] <ID> : <description> — <sévérité> — <action>

### Prochaine action recommandée
1. <Action 1> — Rôle : <type>
2. <Action 2> — Rôle : <type>

### Branche / PR
- Branche : `agent/<type>/<task-id>`
- PR : #<numéro>
- Commit head : `<hash>`
```

### Script d'automatisation

```bash
# Mode auto (pick + claim + branch)
node scripts/agent-handoff.cjs --auto

# Forcer une tâche
node scripts/agent-handoff.cjs --task TASK-P1-001

# Marquer tâche courante done
node scripts/agent-handoff.cjs --complete

# Voir état
node scripts/agent-handoff.cjs --status
```

---

## 7. MODE AUTONOME 24/7

### Boucle de travail (`.ai/autonomous-loop.md`)

```
┌─────────────────────────────────────────────────────────────┐
│  1. READ    → tête de NEXT_SESSION.md + git log -10          │
│  2. PICK    → Priorité #1 non assignée (P0 > P1 > P2 > P3)  │
│  3. CLAIM   → Créer la branche + PR draft                   │
│  4. BRANCH  → git checkout -b agent/<type>/<task-id>        │
│  5. WORK    → Analyser → Coder → Tester → Commit            │
│  6. VALIDATE → Gate de ship (CI sur la PR)                  │
│  7. DOCUMENT → Description de la PR (rapport 11 lignes)    │
│  8. HANDOFF → Push branche + créer PR                       │
│  9. LOOP    → Retour à 1                                    │
└─────────────────────────────────────────────────────────────┘
```

### Déclencheurs automatiques

- **Surveillance horaire Muse** (crons 1 h / 4 h) : seule couverture réelle
  de disponibilité aujourd'hui (`agent-handoff.yml` schedule 4 h retiré).
- **PR merged** : webhook → prochain agent pick tâche suivante
- **Manuel** : `node scripts/agent-handoff.cjs --auto`

### Règles d'or

1. **Un agent = une tâche à la fois** ; autant de missions parallèles que
   de périmètres disjoints
2. **Toujours tester LOCAL avant push** (Gate de ship recommandé)
3. **Commit + push à chaque chunk** (pas de travail non-poussé)
4. **Documenter dans la description de la PR** avant de passer la main
5. **Merge auto sur main si CI vert** (jamais demander permission —
   règle 18:38)
6. **Rollback documenté** pour tout ajout conversion/UI à risque (`?flag=0`)
7. **Ne jamais ignorer une erreur** — corriger ou documenter comme known issue

### Agent Timebox (garde-fou autonomie)

Au-delà de 90 minutes sans commit poussé, publier un point d'étape (commit
+ commentaire PR). Le timebox est un signal, pas un abandon.

Si bloqué :
1. Documenter le blocage dans la description de la PR
2. Créer entrée `.ai/bugs.md` si nécessaire
3. Passer à la tâche suivante

**Interdit :**
- Après 2 échecs de la même approche : changer de méthode. Après 3 échecs
  de la même opération : documenter le blocage (PR/issue) et passer à une
  tâche indépendante.
- Refactor global sans TASK dédiée
- Modifier plusieurs domaines critiques simultanément (paiement + funnel + data)

---

## 8. OBSERVABILITÉ

### Logs & Monitoring

| Source | Outil | Fréquence |
|--------|-------|-----------|
| Pipeline data | `public/api/copernicus/sargassum.json` (`updatedAt`, `erddapTimestamp`, `stale`) | `npm run session` check 1 |
| Métriques business | `scripts/automation/data/daily-metrics.json` | `npm run session` check 2 |
| MRR Stripe | Bloc `stripe` de `daily-metrics.json` | `npm run session` check 3 |
| GH Actions | `gh run list` / MCP `actions_list` | `npm run session` check 4 |
| Erreurs JS | `scripts/ux-smoke.mjs` → `ERRORS=[]` | Gate de ship |
| Bundle size | `check-bundle-budget.cjs` | Gate de ship + CI |

### Rapports automatiques

- **Daily** : `npm run session` → 5 lignes max dans terminal
- **Weekly** : `weekly-ux-report.yml` + `weekly-seo-automation.yml` + `weekly-optimize.yml`
- **Changelog** : `.ai/changelog.md` mis à jour à chaque tâche

---

## 9. CRITÈRES DE FIN — REPO PRÊT POUR ÉQUIPE AGENTS IA

Le repo est considéré prêt quand :

✅ Un nouvel agent comprend le projet en 5 minutes (lit `.ai/context.md` + tête de `NEXT_SESSION.md`)
✅ Plusieurs agents peuvent travailler sans conflit (branches `agent/<rôle>/<task>`, handoff documenté dans la PR)
✅ Chaque changement est traçable (PR + git commits conventionnels)
✅ Chaque fonctionnalité critique est testée (Playwright E2E + smoke + integration + unit)
✅ Les bugs sont documentés avec reproduction (`.ai/bugs.md` format standard)
✅ L'état du projet est toujours connu (la PR porte l'état ; `current_state.md` mis à jour à la clôture des missions majeures)
✅ Le déploiement est automatisé (push main → build → FTP → health-check, zero touch)
✅ La boucle 24/7 tourne (surveillance horaire Muse + script `agent-handoff.cjs`)

---

## 10. DÉMARRAGE RAPIDE POUR NOUVEL AGENT

```bash
# 1. Clone + install
git clone <repo> && cd sargagame && npm ci

# 2. Lire la mémoire (tête de NEXT_SESSION.md + git log -10 ; le reste par
#    grep si pertinent)
cat NEXT_SESSION.md | head -100
git log --oneline -10

# 3. Choisir tâche
node scripts/agent-handoff.cjs --status
# → montre prochaine tâche prioritaire

# 4. Auto-pick + claim + branch
node scripts/agent-handoff.cjs --auto

# 5. Travailler...
# (coder, tester localement avec Gate de ship)

# 6. Compléter
node scripts/agent-handoff.cjs --complete
# → guide pour la description de la PR

# 7. Push + PR (auto-merge si CI vert)
git push origin agent/<role>/<task-id>
gh pr create --title "<task>: <description>" --base main
```

---

**Rappel** : Ce fichier (AGENTS.md) fait autorité pour les interdictions produit.
Pour la doctrine d'exécution détaillée → `CLAUDE.md`.
Pour l'état de la session courante → `NEXT_SESSION.md` (tête) + `.ai/current_state.md` (handoffs historiques).

## Boucle de contrôle (PR + CI)

Le protocole ChatGPT ↔ OpenCode (pilote humain relayant prompts et rapports
entre deux outils) est retiré le 2026-12-07 : il ne correspond plus au
runtime réel (Muse + GitHub) et chaque itération exigeait un relais humain
manuel. La boucle de contrôle est désormais la PR GitHub + la CI sur le SHA
exact ; aucun relais humain de prompts/rapports.

Le rapport de fin est le corps de la PR (11 lignes, voir
`.ai/muse/mission-template.md`). Pour les PR de moins de 5 fichiers, ce
rapport est optionnel : la PR elle-même (diff, SHA, CI) fait foi. Le rapport
seul n'est jamais une preuve. Ne demande pas à l'utilisateur de valider
chaque étape ordinaire.

## Efficacité et sécurité
- Modification minimale, sans refonte ni dépendance sans justification démontrée.
- Après deux échecs d'une même approche, changer de méthode ou signaler un blocage ; ne pas répéter le même essai.
- Aucun faux succès : capture vidéo ≠ reconnaissance validée ; compilation ≠ test fonctionnel ; CI verte ≠ production vérifiée.
- Préserver les changements locaux, les secrets et l'historique Git ; jamais de force-push.
- Les règles spécifiques de ce dépôt, notamment celles relatives aux paiements, aux données, à la production et au déploiement, restent prioritaires. Ne pas effectuer de suppression irréversible ou de migration destructive sans autorisation explicite ; fusion et déploiement de production : règle permanente 18:01 + 18:38 (merge quand tests + CI verts sur le SHA exact, sans redemander — sauf périmètre HumanGate).
- N'utiliser que les outils réellement disponibles. Si l'accès navigateur/runtime local manque, le signaler sans prétendre avoir testé.
