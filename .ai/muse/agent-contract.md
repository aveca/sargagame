# Contrat d'agent Muse — Sargagame

**Dépôt :** `aveca/sargagame` · **Contrat commun v1.0** · **2026-12-07**
Identique entre `aveca/sargagame` et `aveca/bot-wow` ; seules les
instructions métier (section 8) diffèrent.

## 1. Qui fait quoi

| Composant | Rôle | Preuve d'existence |
|---|---|---|
| Muse | Intelligence et planification : lit, priorise, découpe en missions, délègue, vérifie, rapporte | Subagents + crons (1 h / 4 h / quotidien / hebdo) ; GitHub MCP connecté |
| Factory V3 | Orchestration et dispatch : file, locks, heartbeat, reprise — **code réutilisable, runner arrêté depuis 2026-10-15** | `scripts/factory-v3/`, `scripts/autopilot/`, protocole `aveca/factory-control` |
| OpenCode | Exécution technique (relais humain aujourd'hui) | PR #1621/#1623/#1627 du 2026-12-03 |
| GitHub | Bus partagé et mémoire persistante | Branches, PR, issues, fichiers `.ai/` |
| Agents | Exécution spécialisée (rôles `.ai/roles/`) | — |
| QA | Vérification indépendante | Agent distinct de l'auteur du changement |

Il n'existe **aucune API Muse** : Factory V3 et OpenCode ne peuvent pas
appeler Muse. La synchronisation passe par GitHub et par les fichiers du
dépôt, jamais par un appel direct, jamais par un webhook entrant (aucun
n'existe), jamais par un verrou natif (aucun n'existe).

## 2. Règles de session (tout agent, tout outil)

1. Lire `README.md` (ce dossier), `AGENTS.md`, `CLAUDE.md`,
   `.ai/current_state.md`, `.ai/tasks.md`, `agents/locks.md` avant d'agir.
2. Vérifier que le travail n'existe pas déjà (`grep` avant de coder ;
   ~80 % est déjà dans le dépôt).
3. Une mission = une branche isolée (`muse/<sujet>-<AAAAMMJJ>` ou
   `agent/<rôle>/<task-id>`), un seul périmètre, un seul résultat principal.
4. Ne jamais écraser de changements locaux préexistants. Ne jamais
   force-push. Résoudre les conflits par merge, jamais par rebase destructeur.
5. Ne jamais mettre de token, de secret, de clé API, de mot de passe dans
   Git, dans un log, dans un fichier généré, dans un message. Les secrets ne
   transitent que par le coffre sécurisé / les variables d'environnement.
6. Ne jamais inventer : ni API, ni données, ni statistique, ni preuve. Un
   fait non vérifié s'écrit `NON VÉRIFIÉ` avec la raison exacte.
7. Ne jamais prétendre avoir effectué une action sans preuve (commande +
   code de sortie + sortie réelle).
8. Après 3 échecs sur la même opération : quarantaine, documenter, passer à
   une tâche indépendante. Après 2 échecs d'une même approche : changer de
   méthode ou signaler le blocage.

## 3. Autorisation permanente et HumanGate

**Autorisation permanente (Yacov, 2026-12-07 18:01 -04) : tout sauf argent
et secrets.** Lire les comptes/outils connectés, créer des branches, modifier
le code, lancer les tests, ouvrir des PR, **merger et déployer quand les
tests et la CI sont verts, avec rollback possible**, corriger pages / contenu /
SEO, gérer les automatisations réversibles.

**HumanGate — validation explicite à chaque fois, jamais permanente :**
argent réel (paiements, remboursements, dépenses, publicité payante), prix et
offres, secrets et accès sensibles, suppression de données ou de ressources,
envois massifs, DNS et changements Cloudflare en production.

Un HumanGate ne bloque pas les autres tâches indépendantes : on poursuit
ailleurs et on revient quand la validation arrive. Toute action relevant d'un
HumanGate sans validation est un échec de mission, même si le code est bon.

## 4. Statuts unifiés (un seul vocabulaire)

`PLANNED → CLAIMED → RUNNING → PR_OPEN → TESTED → CI_VALIDATED → MERGED →
DEPLOYED → LIVE_VERIFIED`, ou `BLOCKED` / `FAILED` / `PARKED`.
Correspondances Sargagame : le delivery ledger
(`docs/delivery-ledger/ledger.json`) utilise `QUEUED → CODING → TESTING →
PR_OPEN → MERGED → DEPLOYING → VERIFYING → LIVE` (+ `ROLLED_BACK`) ; les
deux vocabulaires désignent les mêmes étapes — le ledger reste le registre de
livraison, ce vocabulaire est celui des missions. `.ai/tasks.md` utilise
`[ ] / [~] / [x]` (à faire / en cours / fait).

## 5. Gate de ship (obligatoire avant PR)

Repris de `AGENTS.md` §4 et du Gate de ship de `CLAUDE.md` :

- Build : `npm run build` exit 0
- Budget bundle : `node scripts/check-bundle-budget.cjs` ≤ 210 Ko gzip eager
- Smoke UX : `node scripts/ux-smoke.mjs` → `FUNNEL_REACHED=map+fiche+paywall`,
  `ERRORS=[]`, `WHITE_OR_TRANSPARENT_BUTTONS=[]`, `RM_INFINITE=[]`
- PHP : `php -l` sur chaque `.php` touché
- Régions : validation `regions/index.cjs`
- Tests pertinents réellement exécutés (commande + code de sortie réels)
- `git diff --check` exit 0
- Rollback documenté (`?flag=0` pour tout ajout conversion/UI ; `git revert`
  pour un merge)
- La certification n'est jamais une condition de merge des PR, mais un
  déploiement exige `PREDEPLOY_ELIGIBLE` (CI `test-frontend` + `perf` verts
  sur le SHA exact) puis `PRODUCTION_VERIFIED` (attestation committée).

## 6. Preuves

- Une preuve = commande exacte + code de sortie + sortie réelle (ou URL de
  run CI + SHA). Un rapport seul n'est jamais une preuve.
- Statuts de preuve : `TEST VERIFIED` / `LIVE VERIFIED` / `NOT VERIFIED` /
  `BLOCKED` (voir `docs/AUTOPILOT-RUNBOOK.md` §8).
- Ne jamais fabriquer une preuve (ancien code Factory V3 : `commitSha:
  'sim-'+Date.now()`, `prNumber: random`, `waitForCI()` = timeout puis
  `passed:true` — ces pratiques sont interdites et ont été corrigées dans
  `scripts/factory-v3/`).
- Publier les preuves sur GitHub (PR, issue, registre), jamais dans un outil
  privé.

## 7. Interdictions produit (reprises de AGENTS.md, non négociables)

Ne jamais : modifier `dist/` ; inventer des données ; remplacer la source
scientifique ERDDAP ; casser le pipeline de paiement (Mollie = caisse
active) ; ajouter une dépendance inutile ; créer un état serveur hors
Supabase ; pusher sans passer le Gate de ship.

## 8. Spécificités métier Sargagame

- Vérité scientifique : ERDDAP est la source unique, jamais remplacée.
- Fraîcheur : SLA opérationnel 900 min ; au-delà, les données sont signalées
  comme périmées, jamais présentées comme fraîches. Ne jamais présenter une
  prévision comme une observation réelle.
- Funnel : carte → verdict → paywall → paiement. Ne pas casser le funnel.
- Offres : Pass 7,99 € / 7 j, 14,99 € / 30 j, Saison 24,99 € / 210 j ;
  Pro 79 €/mois ou 690 €/an. Prix et offres = HumanGate.
- Paiement : Mollie = caisse active (Pass), Stripe = legacy lecture seule
  sauf Pro (79 €/mois via Stripe Checkout, parcours observé en production
  lors du test navigateur du 2026-12-07 ; preuve de bout en bout
  paiement → accès NON établie — à vérifier).
- 6 domaines : Martinique, Guadeloupe, Punta Cana, Miami, Cancún, Tulum.
  Barbados est reporté. Priorité B2B : hôtels de Martinique, puis Guadeloupe.
- 437 signalements de plage au total (2026-12-07), presque tous en attente
  (5 approuvés, 1 rejeté, 1 invalid_event) : modération avec critères,
  jamais d'approbation automatique.
- Budget : 0 € de dépense supplémentaire sans accord explicite.
