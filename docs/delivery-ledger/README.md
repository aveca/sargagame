# Delivery Ledger — Factory V3

Registre unique et vérifiable de **toute livraison** du dépôt `aveca/sargagame`.

## Pourquoi ce fichier existe

Mission **FACTORY V3 DELIVERY CONTROL** (2026-12-03). Constat de départ : des PR
mergées et des correctifs jamais déployés, aucune preuve de bout en bout. Le
rapport auto-déclaré ✅ « DELIVERY REPORT SG-P1-001 » a été classé **NOT_PROVEN**
par le registre canonique : aucun run Cloudflare Production abouti, aucune
attestation, `--commit` ignoré en mode `deploy`.

Ce registre remplace les déclarations par des **preuves**. Une ligne n'existe
ici que si ses champs de preuve sont remplis. Aucun succès n'y est écrit à la
main : il est issu d'un run de déploiement, d'une vérification LIVE, ou d'un
commit vérifiable.

## Les règles

1. **Une tâche = une entrée.** Identifiant `TASK_ID` stable, jamais réutilisé.
2. **Les états sont une machine à états**, pas des commentaires :

```
QUEUED → CODING → TESTING → PR_OPEN → (BLOCKED ⇄) → MERGED
      → DEPLOYING → VERIFYING → LIVE          (ou ROLLED_BACK)
```

   Transitions autorisées uniquement dans cet ordre (détails dans le script).
   `DONE` n'existe pas : **`LIVE` est le seul état terminal de succès.**
3. **`LIVE` exige ses preuves.** `deployment_run_id` + `deployment_sha` renseignés,
   `ci_status == 'success'`, et `domains_verified` contenant les **6 domaines**
   avec un statut live réel. Sans quoi `verify` refuse l'entrée.
4. **Aucune falsification.** Un champ de preuve non obtenu reste vide ; l'état
   reste `BLOCKED` ou `VERIFYING` avec la raison dans `blocked_reason`.
   `CI verte ≠ production vérifiée` : `ci_status: success` seul ne donne jamais
   `LIVE`.
5. **Rollback traçable.** `rollback_ref` pointe le commit/revert/branche de
   retour arrière. Une entrée passée en `ROLLED_BACK` n'est pas effacée.
6. **Cumulatif.** Les entrées historiques déjà prouvées (mission SG-CRO-B2B-001,
   pipelines aboutis) sont versées ici sans réécriture.

## Fichiers

| Fichier | Rôle |
|---|---|
| `ledger.json` | Le registre. Source de vérité, versionnée dans Git. |
| `ledger.schema.json` | Schéma JSON : champs obligatoires, états, transitions. |
| `../../scripts/automation/delivery-ledger.cjs` | CLI (`add`, `set`, `verify`, `list`, `report`). |
| `../../tests/unit/delivery-ledger.test.cjs` | Verrous de non-regression. |

## Usage

```bash
# Ouvrir une entrée
node scripts/automation/delivery-ledger.cjs add \
  --task-id FACTORY-V3-001 --title "..." --branch "...`

# Faire avancer l'état avec ses preuves
node scripts/automation/delivery-ledger.cjs set --task-id FACTORY-V3-001 \
  --state MERGED --merge-sha <sha> --pr-url https://...
node scripts/automation/delivery-ledger.cjs set --task-id FACTORY-V3-001 \
  --state LIVE --deployment-run-id <id> --deployment-sha <sha> \
  --domain mq=https://sargasses-martinique.com ... (6 domaines, statuts réels)

# Refus explicite, jamais silencieux
node scripts/automation/delivery-ledger.cjs set --task-id X --state BLOCKED \
  --reason "SLA fraîcheur — autorisation fondateur requise"

# Contrôle : toute entrée incomplète ou illégale fait sortir en erreur
node scripts/automation/delivery-ledger.cjs verify

# Rapport compact pour le commandant central
node scripts/automation/delivery-ledger.cjs report
```

`verify` sort en code 1 si : état terminal `LIVE` sans les 6 domaines prouvés,
`ci_status: success` à l'état `LIVE` sans run de déploiement, transition
interdite, entrée `BLOCKED` sans raison. C'est le garde-fou qui empêche
l'écriture d'un faux succès.

## Ce que ce registre ne remplace pas

- `.ai/certification/attestations/<sha>.json` — attestation scellée au SHA, lue
  par `scripts/CHECK_certification_status.cjs` en mode `deploy`.
- `.ai/release-pages-code-only.json` — verrou de publication par périmètre.
- `docs/mission-registry/SG-P1-002.md` — journal d'opérations et journal des
  défauts.

Le ledger est la **vue de livraison** (qui est allé jusqu'en production) ; ces
fichiers sont les **preuves de porte** qui l'autorisent.