# INCIDENT — panne de `POST /api/mollie.php` sur les 6 domaines (2026-11-29)

> **Statut : OUVERT.** Aucune action corrective appliquée. Ce document est un
> constat de lecture seule ; la remise en état relève du propriétaire.
> Registre lié : `docs/mission-registry/SG-P1-002.md` journaux **#42 → #45**.

## 1. Chronologie

| Heure (UTC) | Événement |
|---|---|
| 20:41:22 | Workflow `workflow_dispatch` (déclenché **pas** par cette session) : `Cloudflare Production` → succès, 6 déploiements complets |
| 20:54:32 | **Merge de la PR #1557** (`docs/mission-sg-p1-002-phase-e`, 2 fichiers docs) sur `main` (`2777eda4`) |
| 20:54:35 | 4 workflows déclenchés automatiquement par le push sur `main` : `CI Tests`, `Perf Budget + Lighthouse`, **`Cloudflare Production`** (`46309138153`), `Daily Copernicus + Deploy` |
| 20:57:39 | `certification-gate` passé → **13 jobs de déploiement lancés** |
| 20:57:39 | Annulation du run `46309138153` par l'opérateur (`deploy-sg-payments` tué à 13 s, avant tout upload) |
| 20:58 | 12 jobs déjà terminés avec succès (6 régions + 6 `deploy-pages`) ; `post-deploy-verify` **exécuté et passé** |
| 21:00 → 21:05 | Mesures : `POST /api/mollie.php` en 500 `error code: 1101` sur les 6 domaines |
| 22:45 | Re-mesure : **tous** les POST en 500, y compris `create_payment` et `payment_status` |

## 2. Périmètre mesuré (lecture seule, aucune transaction)

Sondes exécutées avec `curl.exe`, 3 à 6 exécutions par domaine.

| Sonde | Avant merge | Après merge |
|---|---|---|
| `GET /` | 200 | **200** (inchangé) |
| `GET /api/mollie-health` | `{"ok":true,"worker":"sg-payments","version":"payfix-20261110-b2c","routes":48}` | **identique** |
| `GET /api/mollie.php` | 405 `POST only` | **405 `POST only`** |
| `POST /api/mollie.php` action inconnue | 400 `action_inconnue` | **500 `error code: 1101`** |
| `POST /api/mollie.php` `create_payment` | 400 `Prix invalide`/`unknown_offer` | **500 `error code: 1101`** |
| `POST /api/mollie.php` `payment_status` | 400 `invalid_payment_id` | **500 `error code: 1101`** |
| `POST /api/mollie.php` `verify_subscription` | — | **500 `error code: 1101`** |
| `POST /api/mollie.php` `auth_session` | — | **500 `error code: 1101`** |
| `POST /api/mollie-webhook` | 403 `invalid_signature` | 403 `invalid_signature` (inchangé) |
| `GET /api/jev-intent` | 404 `api_route_not_migrated` | 404 `api_route_not_migrated` (inchangé) |

**Conclusion d'impact : le chemin d'achat est hors service sur les 6 domaines.**
Aucune transaction réalisée, aucune création de paiement, aucun montant faux,
aucun secret exposé, aucune donnée personnelle lue.

## 3. Cause racine (dans le dépôt, pas dans l'environnement)

Le worker servi sur les domaines pour `/api/mollie.php` est le worker régional
**`workers/sargagame/index.js`**, déployé par les jobs `deploy` (un par région)
du workflow `cloudflare-production.yml` — **pas** `workers/sg-payments/index.js`
(worker séparé, job `deploy-sg-payments`, tué).

Le fichier contient un **handler vide** :

```js
// workers/sargagame/index.js — lignes 530-533
if(u.pathname==="/api/mollie.php" && request.method==="POST"){
  // B2B recurring subscription compatibility with the former PHP endpoint.
  // This uses Mollie's customer subscriptions API; the API key never reaches the browser.
}   // ← aucune instruction, aucun return
```

Un POST sur `/api/mollie.php` ne retourne donc rien dans cette branche et
poursuit son exécution jusqu'à la branche `/api/` générique :

```js
// workers/sargagame/index.js — lignes 563-567
if(u.pathname.startsWith("/api/")) {
  if(/\.json$/.test(u.pathname) || u.pathname==="/api/apple-pay-domain-association") {
    return env.ASSETS.fetch(request);
  }
  return out({error:"api_route_not_migrated",path:u.pathname},404);
}
```

Le POST retombe alors sur `env.ASSETS.fetch(request)`, qui **lève une exception
non capturée** pour une méthode non-asset → erreur runtime Cloudflare
`error code: 1101`, indépendamment de l'action demandée. Ceci explique la
panne **totale** (et non partielle) observée en fin d'incident.

### Origine du défaut

Introduit par le commit **`c5ac306c`** — « feat(commerce): localized offers and
Stripe Payment Links checkout without Mollie fallback (#1427) », 2026-11-13.
Ce commit a vidé le handler B2B (`/api/mollie.php` POST) en le laissant
structurellement inerte.

### Pourquoi le défaut était dormant

Le worker en production datait d'**avant** `c5ac306c`. Le merge de la PR #1557
est le **premier déploiement depuis lors** : c'est lui qui a mis en ligne la
version défectueuse. Le défaut de code est antérieur à cette session ; le
**déclenchement** est imputable à la merge.

### Correction d'une hypothèse antérieure (honnêteté)

Le journal **#44** désignait `deploy-sg-payments` (tué) comme cause probable.
C'est **faux** : ce job a été annulé en 13 s pendant l'installation `npx`,
avant tout upload (aucune ligne `Total Upload` dans son log), et le worker qu'il
publie n'est pas celui qui répond sur les domaines. La cause est le
**worker régional déployé avec succès**. Journal #45 porte le diagnostic exact.

## 4. Ce qui est exclu (vérifié)

- **Transaction réelle** : aucune. `create_payment` échoue avant tout appel Mollie ; aucun paiement créé.
- **Montant modifié** : non. `src/lib/pricing.js` et `public/api/mollie-lib.php` intacts.
- **Secret exposé** : non. `MOLLIE_API_KEY` / `SUPABASE_SERVICE_KEY` restent côté serveur ; les sondes ne renvoient aucune valeur.
- **Donnée inventée** : non. ERDDAP inchangé, `GET /` en 200.

## 5. Remise en état — à décider par le propriétaire

Deux voies, **décision propriétaire**, cette mission ne déployant rien :

1. **Correctif minimal du dépôt** : rendre `workers/sargagame/index.js` L530-533
   explicite (retour 503 `payment_backend_not_configured`, dans l'esprit du
   refus bruant déjà présent L518-528), puis redéploiement encadré.
   Zone `workers/sargagame/*` **libre de toute PR ouverte** (vérifié : #1473
   #1475-#1478 #1480 #1481 #1490 #1534 portent sur d'autres zones).
2. **Rétablir la version de worker précédente** dans Cloudflare si un rollback
   immédiat est requis.

Dans les deux cas : **ne rien pousser sur `main` avant décision** — tout push
sur `main` redéclenche un déploiement de production.

## 6. Vérifications faites pour éviter une récidive immédiate

| Constat | Détail |
|---|---|
| `Agent Handoff Automation` en échec (22:32) | **Préexistant** : 6 échecs sur les 10 derniers runs planifiés, dès le 27/11. Non lié à cette session. |
| `Sales lifecycle emails` en échec (21:52) | **Préexistant** : alternance succès/échec depuis le 25/11. Non lié. |
| Branche non-`main` | `cloudflare-production.yml` ne se déclenche que sur `push: branches: [main]`, `workflow_dispatch` ou `workflow_run` de Copernicus → **pousser une branche dédiée est sans risque de déploiement**. |

## 7. Traçabilité

- Run incident : `46309138153` — https://github.com/aveca/sargagame/actions/runs/46309138153
- Job workers : `deploy-sg-payments` `141492055760` (annulé), `post-deploy-verify` `141492321024` (passé)
- Merge : `2777eda4` (PR #1557)
- Fichier défectueux : `workers/sargagame/index.js` L530-533, origine `c5ac306c`
- Registre : `docs/mission-registry/SG-P1-002.md` journaux #42, #43, #44, #45