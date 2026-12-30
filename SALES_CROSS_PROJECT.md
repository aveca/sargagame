# Connexion Cross-Projets — BOT-WOW × Sargagame

## Synergie commerciale

| Projet | Processeur | Offres | Prix | Canaux |
|--------|-----------|--------|------|--------|
| **BOT-WOW** | Stripe | Planner / Studio | 9€ / 29€ | buy.html, liens directs, pages régionales |
| **Sargagame** | Mollie (UE) / Stripe (US) | Pass 7j/30j/Saison, Premium, Pro | 7,99€ / 14,99€ / 24,99€ / 9,99€/mois / 79€/mois | 6 domaines, /offres/, /pass/, /premium/, /pro/ |

## Points de connexion

1. **Écosystème client commun** : un utilisateur qui achète BOT-WOW peut s'intéresser aux prévisions sargassum (pêche, nautique) et inversement.
2. **Cross-sell** : page de remerciement BOT-WOW → lien vers sargasses-martinique.com (et vice versa).
3. **Email commun** : même expéditeur transactionnel (noreply@sargasses-martinique.com, domaine Resend vérifié).
4. **Monitoring partagé** : live-monitor.yml surveille les 6 domaines Sargagame ; BOT-WOW CI surveille buy.html.

## Garde-fous cross-projets

- Aucun secret partagé en dur dans le code
- Chaque projet garde ses propres clés Stripe/Mollie
- Déploiement de production : validation humaine requise pour chaque projet
- SLA 900 min conservé sur Sargagame (pas d'impact sur les ventes)
- Pas de schtasks / droit admin — automatisation on-demand uniquement via GitHub Actions