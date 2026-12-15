# Muse — couche d'intelligence et de coordination partagée

**Dépôt :** `aveca/sargagame` · **Version du contrat :** 1.0 · **Date :** 2026-12-07
**Mission d'origine :** `MUSE-REPO-INTEGRATION-20261207`
**Statut :** actif, mergé dans `main` (PR #1669, commit `81efc30a`, 2026-12-07).

## Ce que ce dossier est — et n'est pas

`.ai/muse/` est le **contrat commun** qui permet à Muse AI d'être une couche
d'intelligence et de coordination réutilisable entre `aveca/sargagame` et
`aveca/bot-wow`. Il ne duplique pas les systèmes existants : il les pointe et
les unifie. L'état vivant reste là où il est déjà :

| Sujet | Source de vérité | Ne pas dupliquer |
|---|---|---|
| Mémoire narrative, handoffs | `.ai/current_state.md`, `.ai/changelog.md` | — |
| Backlog priorisé | `.ai/tasks.md` | — |
| Verrous exclusifs | `agents/locks.md` (voir `locks.md`) | — |
| Registre de mission complet | `docs/mission-registry/` | — |
| Preuves de livraison | `docs/delivery-ledger/ledger.json` | — |
| Doctrine d'exécution | `AGENTS.md` + `CLAUDE.md` | — |
| Rôles et prompts | `.ai/roles/`, `.ai/prompts/` | — |
| Format de handoff | `.ai/handoff-template.md` | — |

## Architecture réelle (vérifiée 2026-12-07, ne pas inventer autre chose)

- **Muse = intelligence et planification.** Elle lit les deux dépôts (GitHub
  MCP), délègue à des sous-agents spécialisés, surveille par crons
  (1 h / 4 h / quotidien / hebdomadaire), et tient sa mémoire
  (`MEMORY.md`, `memory/`). Il n'existe **aucune API ni SDK Muse-agent** :
  Factory V3 et OpenCode **ne peuvent pas appeler Muse**. Il n'y a **aucun
  webhook entrant** : un push/PR/CI ne réveille pas Muse, il est vu au
  prochain cron ou par une lecture explicite. Il n'y a **aucun verrou natif**
  Muse : les verrous sont cette convention de dépôt.
- **GitHub = bus partagé et mémoire persistante.** Branches, PR, issues,
  fichiers `.ai/` : c'est par là que Muse, Factory V3 et OpenCode se parlent.
- **Factory V3 = orchestration et dispatch — code réutilisable, runner mort.**
  Audit du 2026-12-07 (`~/workspace/audit-factory-v3-opencode-2026-12-07.md`) :
  le runtime vivait sur un PC Windows local, arrêté depuis le 2026-10-15,
  source non reproductible (issue #7 sur `aveca/factory-v3`). Réutilisables :
  le code `scripts/factory-v3/` (file durable, locks, heartbeat, opt-ins
  cumulés `publish → pr → ci → merge → deploy`), le code
  `scripts/autopilot/` (orchestrateur, routeur, watchdog, locks) et le
  protocole d'issues de `aveca/factory-control`. Ne pas réactiver
  l'autopilote local ni le cloud-runner (neutralisé 2026-10-15) sans une
  décision explicite et une preuve d'un cycle complet.
- **OpenCode = exécution technique**, via relais humain aujourd'hui (sessions
  manuelles, ex. PR #1621/#1623/#1627 du 2026-12-03). Aucune session
  persistante / checkpoint prouvé dans ce dépôt.
- **Agents = exécution spécialisée** (rôles dans `.ai/roles/`).
- **QA = vérification indépendante** — obligatoire seulement pour
  money-path, funnel/paiement, données scientifiques, PR > ~300 lignes ou
  touchant `src/Sargasses_PROD.jsx` / `WorldMapView` ; sinon CI + checklist
  dans la PR (voir `coordination.md`).

## Règle d'autorité (tranchée par Yacov, 2026-12-07 18:01 -04)

**Autorisation permanente : tout sauf argent et secrets.** Sont autorisés en
permanence : lire les comptes/outils connectés, créer des branches, modifier
le code, lancer les tests, ouvrir des PR, **merger et déployer quand les
tests et la CI sont verts, avec rollback possible**, corriger pages / contenu /
SEO, gérer les automatisations réversibles.

**HumanGate — jamais autorisés en permanence, validation à chaque fois :**
argent réel (paiements, remboursements, dépenses, publicité payante), prix et
offres, secrets et accès sensibles, suppression de données ou de ressources,
envois massifs, DNS et changements Cloudflare en production.

Cette autorisation **remplace** l'interdiction de merge/deploy qui figurait
dans les consignes initiales de la mission. Elle tranche, côté utilisateur,
la contradiction historique du dépôt sur l'auto-merge (AGENTS.md L52/L387/
L469 et CLAUDE.md L50 disent « jamais demander la permission », alors que
`.ai/current_state.md` L26 et le protocole ChatGPT↔OpenCode en fin de
AGENTS.md exigent une autorisation explicite, et que la pratique de décembre
2026 est « validation fondatrice requise »). **Règle du 2026-12-07 18:38 :
cette règle de merge vaut pour toutes les modifications des sites, sans
redemander.** AGENTS.md et CLAUDE.md sont alignés sur cette formulation par
la PR d'accélération des règles du 2026-12-07 ; en cas de conflit résiduel
entre ce contrat et AGENTS.md / CLAUDE.md sur le merge/deploy, **cette
autorisation du 2026-12-07 18:01 -04 prime pour le travail de Muse**, et le
conflit doit être signalé, jamais masqué.

**« CI verte » = `test-frontend` + `perf` verts sur le SHA exact, et rien
d'autre.** GitGuardian, `lighthouse-report` (report-only) et les revues
Devin/Codex sont informatifs uniquement, jamais des gates de merge.

## Fichiers du contrat

| Fichier | Contenu |
|---|---|
| `README.md` | Ce fichier : architecture, autorité, carte des systèmes |
| `agent-contract.md` | Contrat d'agent : rôles, règles de session, statuts, gates, preuves |
| `mission-template.md` | Template de mission (champs obligatoires + bloc machine + rapport) |
| `coordination.md` | Travail parallèle, propriété des fichiers, conflits, QA, reprise |
| `locks.md` | Registre des verrous : pointeur vers `agents/locks.md` + procédure |

## Spécificités métier Sargagame (ce dépôt uniquement)

Vérité scientifique, ERDDAP, fraîcheur SLA 900 min, UX, Premium, SEO
régional, conversion B2B. Offres : Pass voyageur 14,99 € / 30 jours, Pro
79 €/mois ou 690 €/an (ne pas modifier prix/offres — HumanGate). Ne jamais
présenter une prévision comme une observation réelle. Ne jamais inventer de
données : le moat est l'honnêteté. Barbados est reporté. Le contrat d'agent
est identique entre les deux dépôts ; seules les instructions métier diffèrent
(voir le `.ai/muse/` de `aveca/bot-wow` pour Planner/Studio).

## Lecture obligatoire avant toute mission Muse sur ce dépôt

1. Ce contrat (`.ai/muse/README.md` + `agent-contract.md`)
2. Tête de `NEXT_SESSION.md` + `git log --oneline -10`
3. `AGENTS.md` + `CLAUDE.md` (doctrine, interdictions produit), par grep
   ciblé si pertinent — jamais en entier
4. `agents/locks.md` (verrous sensibles) et `docs/mission-registry/`
   (missions majeures), par grep ciblé si pertinent
5. `.ai/current_state.md` et `.ai/tasks.md`, par grep ciblé si pertinent —
   jamais en entier (`current_state.md` fait 3 946 lignes)
