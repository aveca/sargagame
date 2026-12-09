# SARGAGAME — état partagé

> **Ce fichier n'est plus un relevé.** L'ancien contenu (relevé du
> 2026-11-07, HEAD `6a9fd7f81`, Worker sg-payments v382) était périmé d'un
> mois et trompait les agents qui le lisaient comme l'état réel. Supprimé
> le 2026-12-07 (PR d'accélération des règles) — ne pas le reconstruire.
>
> **Sources vivantes de l'état :**
>
> - Tête de `NEXT_SESSION.md` + `git log --oneline -10` (session courante)
> - `agents/locks.md` — verrous sensibles (déploiement `sg-payments`, money-path)
> - `agents/deployments.md` — historique des déploiements
> - GitHub : PR ouvertes, checks CI sur le SHA exact, runs
>   `cloudflare-production.yml` / `daily-copernicus.yml`
> - `.ai/current_state.md` — état réel (par grep ciblé, jamais en entier)
> - `docs/delivery-ledger/ledger.json` — preuves de livraison
>
> **Règle de merge (2026-12-07 18:01 + 18:38, permanente) :** merge quand
> tests + CI verts sur le SHA exact (`test-frontend` + `perf`), rollback
> possible, sans redemander — sauf périmètre HumanGate.
