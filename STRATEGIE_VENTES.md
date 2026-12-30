# Stratégie Ventes — Sargagame

## 1. Offres MVP (Mollie pour l'UE, Stripe pour l'US)

| Offre | Prix | Public cible | Processeur | Domaine principal |
|-------|------|--------------|------------|-------------------|
| Pass 7 jours | 7,99 € | Touristes, court séjour | Mollie (UE) / Stripe (US) | sargasses-martinique.com, sargasses-guadeloupe.com, sargassummiami.com |
| Pass 30 jours | 14,99 € | Séjour 1-4 semaines | Mollie (UE) / Stripe (US) | Tous les 6 domaines |
| Pass Saison 210j | 24,99 € | Résidents, pêcheurs, nautique | Mollie (UE) / Stripe (US) | Tous les 6 domaines |
| Abonnement Premium | 9,99 €/mois | Veilleurs quotidiens | Mollie (UE) / Stripe (US) | Tous les 6 domaines |
| Offre Pro | 79 €/mois ou 690 €/an | Hôtels, clubs, collectivités | Mollie (UE) / Stripe (US) | sargasses-martinique.com, sargasses-guadeloupe.com |

**Justification processeur :**
- **Mollie** : privilégié pour l'UE (Martinique, Guadeloupe, Riviera Maya, Cancun, Tulum) — support EUR, paiements locaux, conformité RGPD
- **Stripe** : pour les marchés US (Miami, Floride) — support USD, coverage US étendu

## 2. Canaux de distribution

1. **6 domaines LIVE** (chacun avec sa page de vente locale via /sales/ et /offres/)
   - sargasses-martinique.com (Martinique, fr_FR, EUR)
   - sargasses-guadeloupe.com (Guadeloupe, fr_FR, EUR)
   - sargassummiami.com (Miami / Floride, en_US, USD)
   - sargassumpuntacana.com (Punta Cana, en_US, USD)
   - sargassumcancun.com (Cancun / Riviera Maya, es_ES, EUR)
   - sargazotulum.com (Tulum, es_ES, EUR)

2. **Worker Cloudflare** déployé : `https://sargagame.m4ngo.workers.dev` (version `14e8174d-...`)

3. **Liens directs** : pages de paiement partageables par email, SMS, réseaux sociaux

4. **Monitoring 24/7** (GitHub Actions cron */30) : si un domaine tombe, alerte issue GitHub → intervention avant perte de ventes

## 3. Tunnel de vente

```
Domaine régional → Page offre (/offres/ ou /sales/) → Paiement (Mollie/Stripe) → /merci/ → Email de confirmation
```

## 4. Livraison et email

- Livraison : accès aux données sargassum (API JSON, niveaux par plage, prévisions 7j)
- Email de confirmation : template dans `sales/emails/` (sans envoi réel sans clés configurées)
- Webhooks de paiement : structure côté Worker (`sales/webhooks/`), clés via wrangler secrets uniquement

## 5. Métriques à suivre

- Taux de conversion par domaine (6 domaines suivis séparément)
- CA par région et par offre
- Taux de churn (résiliation abonnement)
- Uptime des 6 domaines (déjà surveillé par live-monitor.yml)

## 6. Plan d'exécution en 3 étapes

**Semaine 1** : Créer les pages de vente sur chaque domaine (offre locale 7,99€/14,99€/24,99€). Intégrer les liens de paiement Mollie (UE) ou Stripe (US) via variables d'environnement.

**Semaine 2** : Mettre en place les webhooks de paiement côté Worker Cloudflare. Pages succès/échec (`/merci/`). Email de confirmation template (`sales/emails/`).

**Semaine 3+** : Activer les abonnements récurrents (Premium 9,99€/mois). Multiplier les canaux (email, réseaux, partenariats locaux). Suivre conversion par domaine via le monitoring existant.

## 7. Garde-fous

- Aucun secret/API key Mollie ou Stripe en dur → variables d'environnement uniquement (wrangler secrets ou .env)
- Aucun déploiement de production sans validation humaine
- SLA 900 min conservé, seuil stale 2160 min inchangé (pas d'impact sur la fraîcheur des données)
- Aucun déploiement automatique déclenché par le workflow de monitoring