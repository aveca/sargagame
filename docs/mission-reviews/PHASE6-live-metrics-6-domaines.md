# PHASE 6 (suite) — Mesures LIVE des 6 domaines

Date : 2026-11-29 20:12Z · lecture seule · 1 requête GET par domaine

| Domaine | Langue | HTTP | TTFB (s) | Total (s) | Taille HTML (o) | Redirections | TLS |
|---|---|---|---|---|---|---|---|
| sargasses-martinique.com | fr | 200 | 0.229 | 0.234 | 38 606 | 0 | valide |
| sargasses-guadeloupe.com | fr | 200 | 0.217 | 0.221 | 32 172 | 0 | valide |
| sargassummiami.com | en | 200 | 0.204 | 0.210 | 44 001 | 0 | valide |
| sargassumpuntacana.com | en | 200 | 0.196 | 0.203 | 43 134 | 0 | valide |
| sargassumcancun.com | en | 200 | 0.202 | 0.208 | 44 370 | 0 | valide |
| sargazotulum.com | es | 200 | 0.205 | 0.211 | 41 427 | 0 | valide |

Codes HTTP distincts : 200 · vérifications TLS distinctes : 0 (0 = certificat valide)

Domaines avec TTFB > 0,8 s : aucun

## Lecture

Le HTML livré est léger (32–44 Ko) et le TTFB reste sous la seconde sur les 6
domaines : le coût de rendu réel est porté par le bundle JS unique (~610 Ko brut
par domaine, mesuré en Phase 2), pas par le document initial. La qualité de rendu
côté client dépend donc du CWV mesuré en CI — qui est en configuration `warn`
(voir F-P6-01).